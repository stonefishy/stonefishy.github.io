---
title: Design a Web Crawler
layout: sheet
area: Distributed Systems
technologies: [System Design, Distributed Systems, HTTP, DNS]
updated: 2026-12-25
description: Learn to design a polite, large-scale web crawler with a priority URL frontier and per-host queues, robots.txt handling, DNS caching, URL and content deduplication, recrawl scheduling and trap defences.
---

"Design a web crawler that downloads about a billion pages a month for a search index. It should keep pages reasonably fresh, avoid downloading the same content twice and never overload the sites it visits."

A crawler looks like a simple loop: take a URL, download it, extract links, repeat. At scale, almost every step of that loop hides a design decision. We'll cover the URL frontier with priority and per-host politeness queues, robots.txt as standardized in RFC 9309, DNS caching, fetching and parsing, URL normalization and Bloom-filter deduplication, content fingerprints, recrawl scheduling and crawler traps.

## Key Points

- The **URL frontier** is the heart of the crawler: priority decides *what* to fetch next, per-host queues decide *when* it's polite to fetch it.
- **Politeness** is a hard requirement: one connection per host at a time, a delay between requests, and robots.txt rules applied before every fetch.
- **Normalize URLs before deduplicating** them; then a Bloom filter answers "seen before?" in memory, at the cost of rarely skipping a new URL.
- **Content fingerprints** catch the same page served under different URLs, including near-duplicates.
- **Recrawl scheduling** adapts to how often each page actually changes, and **trap defences** cap how deep the crawler goes into any one site.

## Requirements

### Functional

- Start from seed URLs and discover new pages by following links in HTML.
- Download and store page content and metadata for an indexing system downstream.
- Obey robots.txt and never send more than a modest request rate to any host.
- Skip duplicate URLs and duplicate content.
- Revisit pages periodically, more often for pages that change often.

Out of scope: rendering JavaScript-heavy pages, building the search index and ranking, crawling content behind logins, and non-HTML formats beyond storing them.

### Non-Functional

- **Scalable:** about a billion pages per month, scaling out by adding workers.
- **Polite:** at most one in-flight request per host, with a delay between requests.
- **Robust:** malformed HTML, slow servers, huge responses and traps must not stall the system.
- **Extensible:** new content processors (for example a PDF extractor) plug in without changing the core.
- Freshness is best effort; losing a small number of URLs is acceptable, but the frontier must survive restarts.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Fetch rate | 1 billion pages ÷ (30 × 86,400 s) | About 400 pages/s average, 800/s peak |
| Download bandwidth | 400 pages/s × 100 KB average page | About 40 MB/s, roughly 320 Mbps |
| Raw content storage | 1B pages × 100 KB | 100 TB per month; about 25 TB at 4:1 compression |
| Known URLs | 10 billion discovered URLs × 100 bytes | About 1 TB of URL records |
| URL-seen Bloom filter | 10B URLs × 10 bits per URL for about 1% false positives | About 12.5 GB of memory |
| Hosts | 50 million distinct hosts | DNS and robots.txt caches with millions of hot entries |
| Links extracted | 400 pages/s × 50 links per page | About 20,000 candidate URLs/s to deduplicate |

The fetch rate is modest; the challenge is the deduplication rate (tens of thousands of lookups per second against billions of URLs) and spreading 400 requests per second across millions of hosts without hitting any one of them hard.

## API and Data Model

The crawler has no public API, but its internal interfaces are worth stating. The frontier accepts discovered URLs and hands fetchers work in batches for hosts that are ready:

```http
POST /frontier/urls
{"urls": [{"url": "https://example.org/docs/a", "priority": 0.7, "discoveredFrom": "https://example.org/"}]}

POST /frontier/lease
{"workerId": "fetch-17", "maxHosts": 50}

200 OK
{"leaseId": "l_901", "expiresInSec": 120,
 "batches": [{"host": "example.org", "urls": ["https://example.org/docs/a"]}]}
```

Each fetch result is published as an event for parsing and storage:

```json
{"urlHash": "9c1f0a7e44d2b381", "url": "https://example.org/docs/a", "status": 200,
 "contentType": "text/html", "etag": "\"5f2b\"", "fetchedAt": "2026-12-25T08:00:00Z",
 "contentKey": "raw/2026/12/25/9c1f0a7e44d2b381.gz", "simhash": "a3f09c11d2e47b60"}
```

| Store | Key | Main fields |
| --- | --- | --- |
| `urls` (wide-column or sharded SQL) | `url_hash` | `url`, `host`, `status`, `last_fetched_at`, `next_fetch_at`, `etag`, `last_modified`, `content_hash`, `change_count` |
| `hosts` | `host` | `robots_rules`, `robots_fetched_at`, `crawl_delay_ms`, `next_allowed_at`, `error_count`, `pages_this_cycle` |
| `dns_cache` (in memory) | `host` | `ip_addresses`, `expires_at` |
| `fingerprints` | `simhash` bands | `url_hash` of the first page seen with that content |
| Object storage | `contentKey` | Compressed raw response body |

## High-Level Design

{% image /assets/images/handbook/case-web-crawler.svg, width=720px, alt="Web crawler architecture with a URL frontier feeding fetchers and a parser that sends links back through normalization and a URL-seen filter" %}

**Follow a URL forward.** The URL frontier receives seeds and URLs that are due for a recrawl. A fetcher leases a batch of URLs for hosts whose politeness delay has passed. Before each request it resolves the host through the DNS cache and checks the cached robots.txt rules. It downloads the page with a timeout and a size cap, writes the raw body to object storage and emits a fetch event.

**Follow the links back.** The parser extracts text and links. The text goes to the content dedup step, which computes a fingerprint and either stores the document or marks it as a duplicate. The links are resolved against the page's base URL, normalized, and checked against the URL-seen filter. Only URLs that have never been seen enter the frontier, closing the loop.

Every component is stateless except the frontier, the URL store and the caches, so fetchers and parsers scale independently.

## Deep Dives

### URL Frontier and Politeness

The frontier has two jobs that pull in different directions: fetch important pages first, and never hammer a host. The Mercator crawler treated both as pluggable frontier policies: priority-biased dequeueing, and politeness that limits requests to each server. A common way to combine them is two layers of queues.

- **Front queues (priority).** A prioritizer assigns each URL a score, for example from link-based importance, how often it changes and how long since it was fetched, and places it in one of *F* priority queues. A selector pulls from higher-priority queues more often.
- **Back queues (politeness).** Each back queue holds URLs for exactly one host. A heap orders back queues by `next_allowed_at`, the earliest time that host may be contacted again. A fetcher takes the host at the top of the heap, fetches one URL, then reinserts the host with `next_allowed_at = now + delay`.

The delay is often a multiple of the last fetch's duration, with a floor, so slow servers get fewer requests. An empty back queue is refilled from the front queues.

The frontier won't fit in one machine's memory. Partition it by **host hash**, so each host lives on one node and politeness stays local. Keep queue heads in memory and spill tails to disk or a log, so a restart loses nothing.

### Robots.txt, Crawl-Delay and DNS

RFC 9309 standardized the Robots Exclusion Protocol in 2022. The details that affect our design:

- The crawler fetches `/robots.txt` from the top of each host (per scheme, host and port) and obeys the group whose `user-agent` matches its product token, falling back to the `*` group. Multiple matching groups are merged.
- Within a group, the **most specific (longest) matching rule wins**, and if an `allow` and `disallow` rule are equally specific, `allow` should win. `*` and `$` wildcards must be supported.
- A 4xx response means robots.txt is **unavailable**, and the crawler may access anything. A 5xx or network error means it is **unreachable**, and the crawler must assume **complete disallow**.
- Crawlers should follow at least five redirects for robots.txt, must parse at least 500 KiB, and should not use a cached copy for more than 24 hours unless the file is unreachable.

**Crawl-delay** isn't part of RFC 9309. The RFC allows crawlers to interpret other records, and many site owners use `crawl-delay`, so we honour it as a lower bound on the host's delay, capped so a huge value can't pin a frontier slot forever.

We cache parsed robots rules per host in the `hosts` table with a 24-hour expiry and refetch lazily before the next request after expiry.

**DNS** is easy to overlook: public resolvers can become a bottleneck or rate-limit us. Run a local caching resolver tier, cache answers in the fetcher honouring their TTLs, and resolve hosts asynchronously while their URLs wait in the back queue.

### Fetching and Parsing

Fetchers are I/O-bound, so each runs many concurrent connections with asynchronous I/O. Every request has a connect timeout, a total timeout and a maximum body size. Send a descriptive `User-Agent` with a contact URL, and record redirects as links instead of following long chains inline.

Parsing must tolerate broken HTML. Extract `<a href>` links, respect `<base href>`, and read `<link rel="canonical">` and robots `<meta>` tags, because they change what we store and follow.

### URL Normalization and Deduplication

The same page has many spellings: `HTTP://Example.org:80/a/./b/../c?` and `http://example.org/a/c` are the same resource. Before checking "seen", normalize:

1. Lowercase the scheme and host, and remove the default port.
2. Remove dot segments and decode percent-encoding of unreserved characters, as described in RFC 3986.
3. Drop the fragment (`#section`), which is never sent to the server.
4. Optionally remove known tracking parameters and sort query parameters. This is a policy choice; some sites depend on parameter order.

Then hash the normalized URL to 64 bits and check the **Bloom filter**. A Bloom filter never says "not seen" for a URL it has seen, but it can say "seen" for a URL it hasn't. With about 10 bits per URL and 7 hash functions, the false-positive rate is about 1%, so roughly one in a hundred new URLs is skipped. For a crawler that's acceptable; important pages are linked from many places and will be rediscovered. For "possibly seen" answers on high-priority URLs, you can confirm against the `urls` store. Partition the filter by host hash alongside the frontier so lookups stay local.

**Content deduplication** catches different URLs serving the same page: mirrors, print views and session parameters. An exact hash such as SHA-256 of the normalized body catches identical copies. For near-duplicates that differ only in a timestamp or an ad, use a locality-sensitive fingerprint such as SimHash, where similar documents produce fingerprints that differ in only a few bits. Store fingerprints split into bands so a lookup only scans candidates that share a band, then compare the Hamming distance.

### Recrawl Scheduling and Crawler Traps

Pages change at very different rates: a news homepage changes many times a day, an archived article almost never. A fixed recrawl interval wastes fetches on the second and misses changes on the first. Instead:

- **Use conditional requests.** Send `If-None-Match` with the stored ETag or `If-Modified-Since` with the stored date. A `304 Not Modified` costs almost no bandwidth.
- **Adapt the interval.** If a page changed since the last fetch, shorten its interval (for example halve it); if not, lengthen it (for example double it), within bounds such as one hour to 60 days.
- **Use hints.** Sitemaps with `lastmod` dates and links from frequently changing pages raise priority.

The recrawl scheduler scans `urls` by `next_fetch_at` and feeds due URLs back into the front queues with their priority.

**Crawler traps** are URL spaces that never end: calendars with a "next month" link forever, session IDs added to every link, or relative links that create `/a/b/a/b/a/b/...`. Defences:

- Cap URL length and path depth.
- Detect repeating path segments.
- Strip known session parameters during normalization.
- Give each host a **page budget per crawl cycle**, scaled by its importance, so a trap can only waste that host's budget.
- Watch for hosts whose new-URL count grows while content fingerprints keep repeating.

## Scaling and Reliability

**At 10x scale** (10 billion pages per month, about 4,000 pages per second):

- **Frontier and Bloom filter** grow with the URL space; add partitions by host hash and size filters per partition.
- **Bandwidth** rises to about 3.2 Gbps; spread fetchers across regions close to the hosts they crawl.
- **Hot hosts** with millions of pages are limited by politeness, not by our capacity; their important pages must win in the front queues.
- **DNS** volume grows with host count; add caching resolver capacity before it becomes the bottleneck.

**Failure modes and mitigations:**

| Failure | Mitigation |
| --- | --- |
| Fetcher crashes holding a lease | Lease expires; URLs return to their back queue |
| Frontier node restarts | Rebuild queue heads from the persisted log; the host-to-node mapping is deterministic |
| Host returns 5xx or times out repeatedly | Exponential backoff per host; pause the host after repeated errors |
| robots.txt unreachable | Treat the host as fully disallowed, as RFC 9309 requires |
| Parser hits pathological HTML | Per-document time and memory limits; skip and record the error |

**Monitoring.** Track pages fetched per second, success rate by status class, frontier size and oldest due URL, politeness violations (should be zero), robots.txt failures, DNS cache hit rate, duplicate rates and freshness (sampled pages that changed before we refetched them). Alert on politeness violations immediately, and on throughput or freshness drops over hours.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Frontier structure | Priority front queues plus per-host back queues | Single global priority queue | Separates importance from politeness cleanly |
| Frontier partitioning | By host hash | By URL hash | Politeness becomes a local decision per node |
| URL dedup | Bloom filter, confirmed in the store for important URLs | Exact lookup for every URL | Memory-speed checks; about 1% missed URLs is acceptable |
| Content dedup | Exact hash plus SimHash | Exact hash only | Catches near-duplicates such as pages with changing ads |
| Recrawl policy | Adaptive interval with conditional GET | Fixed interval | Spends fetches where pages actually change |
| Crawl-delay | Honoured, with a cap | Ignored, since it's not in RFC 9309 | Respects site owners without letting one host block a slot |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [DNS Resolution](/handbook/concepts/dns-resolution/) · [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Networking cheat sheet](/handbook/cheat-sheets/networking/) · [Design a Search Autocomplete System](/handbook/case-studies/search-autocomplete/)

[RFC 9309 Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309) · [Heydon and Najork, Mercator: A Scalable, Extensible Web Crawler (1999)](https://www.cs.cornell.edu/courses/cs685/2002fa/mercator.pdf) · [RFC 3986 URI Generic Syntax](https://www.rfc-editor.org/rfc/rfc3986) · [Bloom, Space/Time Trade-offs in Hash Coding with Allowable Errors (1970)](https://dl.acm.org/doi/10.1145/362686.362692)
