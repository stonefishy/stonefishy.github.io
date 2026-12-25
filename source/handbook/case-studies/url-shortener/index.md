---
title: Design a URL Shortener
layout: sheet
area: Architecture
technologies: [System Design, Redis, Databases, Caching]
updated: 2026-12-25
description: Design a URL shortener that turns long links into short codes and serves billions of redirects, covering ID generation, Base62 encoding, 301 versus 302 redirects, caching, custom aliases, expiry and abuse handling.
---

"Design a link shortener. A user pastes a long URL and gets back something like `sho.rt/aZ3kQ9x`. Anyone who opens the short link is redirected to the original. Assume it's popular." It's a favourite interview prompt because it looks trivial and isn't. The redirect path is a read-heavy key lookup, while the create path hides a real distributed systems question: how do you hand out billions of short, unique codes without a bottleneck?

We'll work through requirements and estimates, define the API and data model, draw the architecture, and then go deep on ID generation, redirect semantics and analytics, caching, and abuse.

## Key Points

- Generate codes from pre-allocated counter ranges and encode them in Base62; seven characters give about 3.5 trillion codes with no collision checks on the hot path.
- Treat the redirect as a cache lookup: Redis in front of a key-value store, and optionally the CDN in front of both.
- Choose `302` (or `307`) when you need click analytics or editable links; `301` is cached by browsers and you lose control.
- Record clicks asynchronously through a queue, never inside the redirect request.
- Custom aliases, expiry and abuse checks share one rule: the code is a unique key, and the store enforces it.

## Requirements

### Functional

- Create a short link for a long URL, optionally with a custom alias and an expiry time.
- Redirect `GET /{code}` to the original URL.
- Show the owner basic click analytics: counts per day, referrer and country.
- Let the owner disable or delete a link; let anyone report a malicious one.

### Non-Functional

- Redirects are fast: p99 under 50 ms at the server, excluding the client's network.
- Redirects are highly available (99.99%); creating links can tolerate slightly lower availability.
- Codes are short, unique and not trivially enumerable.
- Links are durable for years unless they expire or are removed.
- Analytics may lag by a few minutes.

**Out of scope:** user accounts and billing, link-in-bio pages, QR codes, and changing the destination of an existing link (we'll note what it would affect).

## Capacity Estimates

All numbers are assumptions chosen to make the arithmetic concrete.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| New links | 100 million per month ÷ 2.6 million seconds | ~40 writes/s, ~120/s at 3x peak |
| Redirects | 100 reads per write × 40/s | ~4,000 reads/s, ~12,000/s at peak |
| Records over 5 years | 100 million × 12 × 5 | 6 billion links |
| Storage | 6 billion × 500 bytes (URL, code, metadata) | ~3 TB, ~9 TB with three replicas |
| Redirect bandwidth | 4,000/s × ~500-byte response | ~2 MB/s outgoing |
| Hot cache | 20 million most-clicked links × 500 bytes | ~10 GB of Redis |
| Code space | 62^7 = 3,521,614,606,208 | ~580x more codes than we need |

The shape matters more than the exact figures: writes are tiny, reads are 100 times larger, and the whole dataset is a few terabytes. Hot data fits comfortably in memory.

## API and Data Model

```http
POST /api/v1/links
Authorization: Bearer <token>
Content-Type: application/json

{"url": "https://example.org/reports/2026/q4?ref=newsletter",
 "alias": "q4-report", "expiresAt": "2027-06-30T00:00:00Z"}

201 Created
{"code": "q4-report", "shortUrl": "https://sho.rt/q4-report",
 "expiresAt": "2027-06-30T00:00:00Z"}
```

```http
GET /aZ3kQ9x

302 Found
Location: https://example.org/reports/2026/q4?ref=newsletter
Cache-Control: private, max-age=90
```

Other endpoints are `GET /api/v1/links/{code}/stats`, `DELETE /api/v1/links/{code}` and `POST /api/v1/reports`. A missing code returns `404`; a disabled or expired one returns `410 Gone`.

The core table is keyed by the code:

| Table | Key | Columns |
| --- | --- | --- |
| `links` | `code` (primary key) | `long_url`, `owner_id`, `created_at`, `expires_at`, `status` (active, disabled, flagged), `is_custom` |
| `links_by_owner` | `owner_id`, `created_at` | `code`, for the owner's dashboard |
| `click_daily` | `code`, `day` | `clicks`, top referrers and countries |

Every redirect is a point lookup by `code`, so any store with fast primary-key reads and conditional inserts works: PostgreSQL partitioned by a hash of the code, or a key-value store such as DynamoDB or Cassandra. We'll use sharded PostgreSQL because 3 TB is modest and a unique constraint gives us "insert if absent" for free.

## High-Level Design

{% image /assets/images/handbook/case-url-shortener.svg, width=720px, alt="URL shortener architecture with a read path through the CDN edge and redirect service to Redis and the URL store and a write path through the API gateway and create service" %}

There are two paths, and they scale independently.

**Follow a write.** The client calls `POST /api/v1/links` through the API gateway, which authenticates and rate-limits creation per account and IP. The create service validates the URL (scheme, length, a reputation check), then takes the next number from a block of IDs it leased from the ID range allocator. It encodes the number in Base62 and inserts the row with a conditional insert. If a custom alias was requested, it inserts the alias instead and returns `409 Conflict` if it's taken.

**Follow a read.** A browser opens `sho.rt/aZ3kQ9x`. DNS points the domain at the CDN, which forwards to the redirect service unless it holds a cached response. The redirect service checks Redis, falls back to the URL store on a miss and fills the cache. It checks `status` and `expires_at`, returns the redirect, and publishes a click event to Kafka without waiting for it. A consumer aggregates events into `click_daily`.

The redirect service is stateless and holds no write logic, so you can run many copies close to users.

## Deep Dives

### ID Generation

We need unique, short codes at around 120 per second at peak. There are three common approaches.

**Hash the URL.** Take SHA-256 of the long URL, encode it in Base62 and keep the first seven characters. The same URL always produces the same code, which deduplicates for free. But truncation means collisions: on a conflict you append a salt and try again, so every write needs a read-before-write. Deduplication is also usually wrong, because two users shortening the same URL each want their own analytics and their own ability to delete.

**Random codes.** Generate seven random Base62 characters and insert with a uniqueness constraint. With 6 billion codes used out of 3.5 trillion, the chance that a new code collides is about 6 × 10^9 ÷ 3.5 × 10^12 ≈ 0.17%. Retries are rare but never zero, and the rate grows as the space fills.

**Counter with range allocation.** A small allocator service, backed by a database sequence or a single row updated in a transaction, hands each create-service instance a block of, say, 1,000 numbers. The instance uses them from memory and asks for a new block when it runs out. The allocator sees one request per 1,000 links, so it's never the bottleneck, and codes never collide. A crashed instance wastes the rest of its block, which is fine with 580x headroom.

```python
ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

def base62(n: int, width: int = 7) -> str:
    chars = []
    while n:
        n, r = divmod(n, 62)
        chars.append(ALPHABET[r])
    return "".join(reversed(chars)).rjust(width, "0")
```

Sequential numbers produce guessable codes (`0000aZ3`, `0000aZ4`), which lets anyone crawl every link, including ones shared privately. Before encoding, pass the counter through a keyed, reversible permutation of the range `[0, 62^7)`, such as a small Feistel network with cycle-walking. The result is still unique, because a permutation is a bijection, but neighbouring counters produce unrelated codes. This obscures; it doesn't make links secret. Tell users that a short link is not access control.

**Choice:** range allocation plus a permutation. It avoids collision handling on the hot path and keeps the allocator off the critical path. Generated codes and custom aliases share the `code` key, so the insert still uses the unique constraint; if a generated code happens to equal an existing alias, skip that number and take the next.

### Redirects and Analytics

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) defines `301 Moved Permanently` as heuristically cacheable, so browsers and proxies may cache it without explicit headers and stop asking you. That's cheap, but you no longer see repeat clicks and can't disable a link that a browser has cached. `302 Found` and `307 Temporary Redirect` aren't cached unless you say so.

- Use `302` with a short `Cache-Control: private, max-age` when you need analytics, expiry or the ability to remove malicious links. This is our default.
- Use `301` only for links the owner marks permanent and where analytics don't matter.

Never write analytics synchronously. The redirect handler publishes `{code, ts, referrer, country, userAgentClass}` to Kafka and returns. If Kafka is slow, buffer events locally and then drop them rather than delaying the redirect: losing a few clicks is better than slowing every user.

### Caching and the CDN

With a 100:1 read ratio and a skewed popularity curve, a few percent of links take most of the traffic. Cache-aside in Redis with a TTL of a few hours handles that. Two details matter:

- **Cache negative results** for a short time (`code → NOT_FOUND` for 60 seconds), or bots scanning random codes hit the database on every miss.
- **Bound the TTL by expiry:** `ttl = min(6h, expires_at - now)`, so the cache never redirects after a link expires. On disable or delete, delete the key and purge the CDN.

The CDN can cache `302` responses when you send `Cache-Control: public, s-maxage=60`. That cuts origin load further for viral links, but the CDN then answers without you seeing the click. If you need exact counts, feed analytics from CDN logs, or keep edge caching off. See [Caching Best Practices](/handbook/best-practices/caching/) for stampede protection when a viral link's key expires.

### Custom Aliases, Expiry and Abuse

**Aliases** go through the same conditional insert. Restrict them to a character set and length (say 4–32 characters of `[A-Za-z0-9-]`), reserve words such as `api`, `admin` and `login`, and rate-limit alias creation, because short aliases are a scarce resource people will squat.

**Expiry** is checked on every read, so the background sweeper that deletes expired rows can run lazily. Don't recycle expired codes for a long time, if ever: an old code printed on a poster should not suddenly send people to someone else's page.

**Abuse** is the biggest operational cost of a public shortener. Check destinations against a URL reputation service at creation and again later, because a page can turn malicious after the link is made. Rate-limit creation per account and IP, block known-bad domains and offer a report endpoint. Flagged links return an interstitial warning page or `410`, and because the redirect service checks `status` on every lookup, a takedown is effective as soon as the cache key is deleted.

## Scaling and Reliability

**At 10x** (40,000 redirects/s, 30 TB over five years), the redirect service and Redis scale horizontally; shard Redis by code with consistent hashing. The URL store needs more shards, and because every access is by code, resharding is mechanical. The ID allocator still sees only a handful of lease requests per second, so it doesn't change.

| Failure | Effect | Mitigation |
| --- | --- | --- |
| Redis down | Every read hits the database | Short cache timeouts, fall back to the store, size the store for a cold cache |
| A store shard down | Some codes fail to resolve | Replicas with automatic failover; serve from cache meanwhile |
| ID allocator down | No new blocks | Instances keep their current blocks; lease the next block early |
| Kafka down | Clicks not recorded | Bounded local buffer, then drop; never block the redirect |
| Hot link | One Redis key and shard overloaded | In-process cache for top codes, CDN edge caching |

**Monitor** redirect [p99](/handbook/glossary/p99/) latency and error rate as the main [SLIs](/handbook/glossary/sli/), plus cache hit ratio, 404 rate (a spike suggests scanning), allocator lease rate, Kafka consumer lag for analytics and the number of flagged links. Alert on error-budget burn for redirects rather than on single spikes.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Code generation | Counter ranges + permutation + Base62 | Hash or random with collision checks | No collisions on the hot path; allocator is off the critical path |
| Code length | 7 characters | 6 (56.8 billion codes) | 6 billion links would fill over 10% of a 6-character space |
| Redirect status | `302` with short `max-age` | `301` | Keeps analytics, expiry and takedowns working |
| Click recording | Async via Kafka | Synchronous database write | Redirect latency stays independent of analytics |
| Store | Sharded PostgreSQL | DynamoDB or Cassandra | Small dataset, point reads and a unique constraint; either works |
| Duplicate URLs | New code per request | Return the existing code | Each owner gets separate analytics and control |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Redis cheat sheet](/handbook/cheat-sheets/redis/) · [Design a Rate Limiter](/handbook/case-studies/rate-limiter/) · [CDN](/handbook/glossary/cdn/)

[RFC 9110 HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) · [RFC 9111 HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111) · [Redis cluster specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)
