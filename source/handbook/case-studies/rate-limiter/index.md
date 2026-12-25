---
title: Design a Rate Limiter
layout: sheet
area: Distributed Systems
technologies: [System Design, Redis, Distributed Systems, HTTP]
updated: 2026-12-25
description: Design a distributed rate limiter for a public API, covering where to enforce limits, choosing an algorithm, atomic counters in Redis with Lua, per-key and per-tier rules, 429 responses with Retry-After and RateLimit headers, failure modes and multi-region limits.
---

"We run a public API used by thousands of customers. Design a rate limiter so one customer can't hurt the others or overload us. Free and paid plans get different limits." That's the prompt. The algorithm is the part everyone remembers, but the interesting decisions are elsewhere: where the limiter sits, how many servers share one counter without races, what clients are told when they're limited, and what happens when the counter store is down.

We'll cover requirements and estimates, the rule model and the response contract, the architecture, and deep dives into placement, algorithms, atomic Redis counters and failure handling, ending with multi-region limits.

## Key Points

- Enforce tenant limits at the API gateway, operation-specific limits in the service, and treat client-side throttling as a courtesy, not a control.
- Use a token bucket per key for request rates and a window counter for daily quotas; both fit in a few bytes of Redis per key.
- Do the read, compute and write in one Lua script so concurrent gateways can't race past the limit.
- Return `429 Too Many Requests` with `Retry-After`, and describe quotas with the IETF `RateLimit` and `RateLimit-Policy` fields, which are still a draft.
- Decide explicitly whether to fail open or closed when Redis is unavailable, and fall back to a local limiter either way.

## Requirements

### Functional

- Limit requests per API key, per authenticated user and per client IP for anonymous traffic.
- Support plans (free, pro, enterprise) with different rates, bursts and daily quotas, plus per-customer overrides.
- Allow different costs per operation: a search might cost 1 unit, a bulk export 50.
- Tell clients when they're limited, when to retry and how much quota is left.
- Change rules without redeploying the gateway.

### Non-Functional

- Add under 2 ms at p99 to each request.
- Accuracy within a few percent is fine; exact global counting is not required for request-rate limits.
- The limiter must not become a single point of failure for the API.
- Work across several gateway instances and, later, several regions.

**Out of scope:** DDoS protection at the network layer (that belongs to the CDN or cloud edge), billing and usage invoicing, and bot detection.

## Capacity Estimates

These are assumptions to size the counter store, not measurements.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Gateway traffic | 200,000 requests/s at peak | 200,000 checks/s per limit |
| Limits per request | API key rate + per-user or IP rate | ~400,000 Redis script calls/s |
| Redis shards | Assume ~100,000 script calls/s per shard; benchmark your own | 4 shards minimum, 8 for headroom |
| Active keys | 5 million keys × 2 limits × ~100 bytes | ~1 GB of memory |
| Added latency | One same-zone round trip, ~0.5 ms | Fits the 2 ms budget |
| Rule set | 20,000 customers × ~200 bytes | ~4 MB, cached in every gateway |

The counter store is small in memory but busy in operations, so we size it by throughput, not by data.

## API and Data Model

Rules live in a configuration store and are pushed to gateways:

```yaml
plans:
  free:
    - { name: burst, key: api_key, algorithm: token_bucket, rate_per_sec: 10, capacity: 20 }
    - { name: daily, key: api_key, algorithm: fixed_window, limit: 10000, window_sec: 86400 }
  pro:
    - { name: burst, key: api_key, algorithm: token_bucket, rate_per_sec: 100, capacity: 200 }
anonymous:
  - { name: per-ip, key: client_ip, algorithm: token_bucket, rate_per_sec: 2, capacity: 10 }
operation_costs:
  "POST /v1/exports": 50
overrides:
  cust_8812: { plan: pro, burst: { rate_per_sec: 300, capacity: 600 } }
```

When a request is limited, the response looks like this:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 1
RateLimit-Policy: "burst";q=20;w=1, "daily";q=10000;w=86400
RateLimit: "burst";a=0;w=1
Content-Type: application/problem+json

{"type": "https://api.example.com/problems/rate-limited",
 "title": "Too many requests", "detail": "Burst limit of 20 requests exceeded."}
```

In Redis, each limit is one hash keyed by policy and subject, with a hash tag so related keys land on the same cluster slot:

| Key | Fields | TTL |
| --- | --- | --- |
| `rl:{key:ak_93f1}:burst` | `tokens`, `ts` (ms) | Time to refill a full bucket |
| `rl:{key:ak_93f1}:daily:20261225` | counter | Until the window ends |
| `rl:{ip:203.0.113.7}:per-ip` | `tokens`, `ts` | Time to refill |

## High-Level Design

{% image /assets/images/handbook/case-rate-limiter.svg, width=720px, alt="Rate limiter architecture with clients calling an API gateway that checks Redis counters and cached rules before forwarding to backend services" %}

**Follow an allowed request.** The client calls the API with its key. The gateway authenticates it, resolves the plan from its in-memory rule cache and builds the limit keys. It calls one Lua script per limit (or one script for all limits of the same subject) on the Redis shard that owns the key. The script refills the bucket, subtracts the request's cost and returns the remaining tokens. If every limit allows it, the gateway forwards the request and adds `RateLimit` fields to the response.

**Follow a rejected request.** If any limit denies, the gateway stops there and returns `429` with `Retry-After`, without touching the backend. Rejections are counted in metrics per customer and policy.

**Follow a rule change.** An operator raises a customer's limit in the rules service. The new rule set is versioned and pushed to gateways (or polled every few seconds), so no request path ever reads the rules store directly.

Backend services keep their own limiters for operation-specific protection, such as limiting expensive exports per customer or concurrent calls to a slow dependency.

## Deep Dives

### Where to Enforce

| Place | Good for | Limits |
| --- | --- | --- |
| Client SDK | Smoothing bursts, honouring `Retry-After` | Can't be trusted; attackers don't use your SDK |
| CDN or edge | Coarse per-IP limits, volumetric abuse | Doesn't know plans or operation costs |
| API gateway | Per-key and per-plan limits, one place for every service | Shared counters needed across instances |
| Service | Per-operation cost, protecting its own database | Each team re-implements; work already reached the service |

We put tenant limits in the gateway, because that's where identity is known and the backend hasn't spent anything yet. Services add a second layer for their own capacity, often a concurrency limit rather than a rate. Load shedding under overload is separate from customer limits: it protects the system even when every customer is within quota.

### Choosing an Algorithm

The [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) entry compares them in detail. For this design:

- **Token bucket** for request rates. It allows short bursts up to the capacity while enforcing the average rate, which matches how real clients behave, and stores only two numbers per key.
- **Fixed window counter** for daily quotas. Customers understand "10,000 per day, resetting at midnight UTC", and the edge burst problem doesn't matter at a day's scale.
- **Sliding window counter** is the alternative when you need per-minute limits without the double burst at window edges.

Avoid the sliding window log at this scale: storing every timestamp for 5 million keys costs far more memory for little extra accuracy.

### Atomic Counters in Redis

With 50 gateway instances, a naive "read tokens, compute, write tokens" sequence races: two instances read 1 token, both allow, and the customer gets two requests through. A Lua script fixes this, because Redis runs a script atomically: no other command runs on that shard until the script finishes, as the [Redis scripting documentation](https://redis.io/docs/latest/develop/programmability/eval-intro/) describes.

```lua
-- KEYS[1] = bucket key; ARGV = capacity, refill per second, cost
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local cost = tonumber(ARGV[3])
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(b[1]) or capacity
local ts = tonumber(b[2]) or now
tokens = math.min(capacity, tokens + (now - ts) / 1000 * rate)

local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(capacity / rate * 1000))
-- Return a string: Redis truncates Lua numbers to integers
return { allowed, tostring(tokens) }
```

A few details make it production-ready:

- **Use the Redis clock** (`TIME`), not each gateway's, so clock skew between gateways can't create or destroy tokens. Since Redis 7, scripts are replicated by their effects, so calling `TIME` inside a script is safe.
- **Load once, call by hash** with `SCRIPT LOAD` and `EVALSHA` (or Redis Functions) to avoid sending the script every time.
- **Keep keys for one call on one slot.** In Redis Cluster, a script's keys must hash to the same slot; the `{key:ak_93f1}` hash tag guarantees it.
- **Expire idle keys** so memory tracks active clients, not every client ever seen.

**Hot keys.** One large customer at 20,000 requests/s puts all its calls on one shard. For such keys, let each gateway lease a batch of tokens (say 100) from Redis and spend them locally, returning to Redis only when the batch runs out. You trade a little accuracy for a hundredfold drop in calls.

### Responses and Headers

`429 Too Many Requests` is defined in [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585), which allows a `Retry-After` header saying how long to wait. Send it as delta-seconds, computed from the bucket's refill time, and add jitter on the client side so limited clients don't retry in lockstep.

For quota information, many APIs send non-standard `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` headers. The IETF HTTPAPI working group is standardizing `RateLimit-Policy` (the quota `q` over window `w`) and `RateLimit` (available quota `a` and effective window `w`). As of December 2026 it's [draft-ietf-httpapi-ratelimit-headers-12](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/), a working group draft and not an RFC. The parameter names have changed between versions, so pin the version you implement, document it, and keep `Retry-After` as the authoritative signal: the draft itself says `Retry-After` takes precedence when both are present.

### When Redis Is Down

The limiter must never take the API down with it. Call Redis with a tight timeout (a few milliseconds) behind a [circuit breaker](/handbook/concepts/circuit-breaker/), then choose per policy:

- **Fail open** for request-rate limits: allow the request, but switch to a local in-memory token bucket with the limit divided by the number of gateway instances. Customers keep working, and the backend is still roughly protected.
- **Fail closed** for limits that guard real money or third parties, such as SMS sends or paid upstream calls, where over-admitting costs more than a short outage.

Alert on the fallback being active, because during that window limits are approximate.

## Scaling and Reliability

**At 10x** (2 million requests/s), add Redis shards; keys spread by hash, so scaling is linear until a single customer dominates, which the token-leasing approach handles. Rule caches don't grow with traffic.

**Multi-region.** A global counter needs a cross-region round trip per request, which breaks the latency budget. Instead, enforce locally in each region with its own Redis, and split each customer's limit across regions in proportion to their recent traffic. Daily quotas can be reconciled asynchronously: regions publish usage every few seconds and each region subtracts the others' consumption. A customer can briefly exceed a global quota by a small margin; agree that this is acceptable.

| Failure | Effect | Mitigation |
| --- | --- | --- |
| Redis shard down | Limits for its keys unavailable | Replica failover; local fallback limiter; fail open or closed per policy |
| Rules service down | No rule updates | Gateways keep the last good version |
| Gateway clock or deploy skew | Inconsistent limits | Redis `TIME`; versioned rule sets |
| One customer floods | Hot shard | Token leasing; per-customer shard placement |

**Monitor** limiter latency (p99), Redis errors and timeouts, fallback activation, `429` rate per customer and policy, and the share of traffic rejected overall. A sudden jump in `429`s across many customers usually means a bad rule push, not abuse.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Placement | Gateway, plus service-level limits | Only in services | Rejects early, one implementation for tenant limits |
| Rate algorithm | Token bucket | Sliding window counter | Allows natural bursts; two fields per key |
| Atomicity | Lua script | `MULTI`/`WATCH` or locks | One round trip, no retries under contention |
| Redis failure | Fail open with local fallback | Fail closed | Availability for most limits; closed only where cost demands it |
| Multi-region | Local enforcement with split quotas | Global counter | Keeps latency low; small overage accepted |
| Quota headers | `RateLimit` draft plus `Retry-After` | `X-RateLimit-*` only | Moves toward a standard while `Retry-After` stays authoritative |

**Related:** [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Circuit Breaker](/handbook/concepts/circuit-breaker/) · [Redis cheat sheet](/handbook/cheat-sheets/redis/) · [Resilience Best Practices](/handbook/best-practices/resilience/) · [API Security Best Practices](/handbook/best-practices/api-security/) · [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/) · [System Design cheat sheet](/handbook/cheat-sheets/system-design/)

[RFC 6585 (429 Too Many Requests)](https://www.rfc-editor.org/rfc/rfc6585) · [draft-ietf-httpapi-ratelimit-headers](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/) · [Redis scripting with Lua](https://redis.io/docs/latest/develop/programmability/eval-intro/)
