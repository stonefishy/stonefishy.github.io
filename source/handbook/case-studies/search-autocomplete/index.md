---
title: Design Search Autocomplete
layout: sheet
area: Architecture
technologies: [System Design, Kafka, Redis, Distributed Systems]
updated: 2026-12-25
description: Learn to design search autocomplete covering trie versus precomputed prefix lists, top-k suggestions per prefix built from query logs, an offline aggregation pipeline with periodic rebuilds, a tight serving latency budget with caching, personalization, filtering of inappropriate suggestions and typo tolerance.
---

"As a user types into the search box, show the ten most relevant completions for what they've typed so far. Suggestions should reflect what people actually search for, appear instantly and never include anything offensive." That's the prompt. Our running example is a recipe and grocery app, where typing `chi` might suggest "chicken curry", "chili con carne" and "chickpea salad".

We'll cover how to store prefixes, where the rankings come from, how the index is rebuilt, how to answer within a few milliseconds, and how to personalize, filter and tolerate typos.

## Key Points

- Separate the system into an offline pipeline that computes suggestions and an online service that only looks them up.
- Precompute the top-k completions for every prefix up to a length limit, so a request is a single in-memory lookup rather than a tree walk and sort.
- Rank by a time-decayed count of past queries, and rebuild the index on a schedule, with a faster path for trending terms.
- Spend the latency budget carefully: debounce in the client, cache short prefixes at the edge, and keep the serving index in memory.
- Filter suggestions before they're published, and treat personalization as a small, separate re-ranking step.
- Add typo tolerance as an extension, with a cap on edit distance so it doesn't blow the latency budget.

## Requirements

### Functional

- Return up to 10 completions for a prefix, ranked by popularity.
- Support multi-word queries and normalized matching (case, accents, extra spaces).
- Reflect new trends within an hour; long-term popularity updates daily.
- Blend in the user's own recent searches when they're signed in.
- Never suggest terms on a blocklist (offensive, unsafe or legally removed).

Out of scope: the search results page itself, spelling correction of full queries, and ads in suggestions.

### Non-Functional

- Server p99 under 20 ms; the whole round trip should feel instant, so roughly 100 ms end to end.
- High availability: if autocomplete fails, the search box must still work.
- Eventual consistency is fine: suggestions may lag real behaviour by minutes or hours.
- Suggestions must not reveal rare queries that could identify a person.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Daily active users | 50 M | |
| Searches per day | 50 M × 4 | 200 M |
| Autocomplete requests | About 5 per search after debouncing (not one per keystroke) | 1 B/day |
| Average QPS | 1 B ÷ 10^5 s | ≈ 10,000/s |
| Peak QPS | 3× average around dinner time | ≈ 30,000/s |
| Unique queries kept | Queries seen at least 20 times in 30 days | ≈ 20 M |
| Unique prefixes (up to 20 chars) | Shared heavily between queries | ≈ 100 M |
| Index size | 100 M prefixes × (12 B prefix + 10 × 8 B entries) + 20 M × 30 B query strings | ≈ 9.8 GB |
| Query log ingest | 200 M × 200 B | ≈ 40 GB/day |

About 10 GB fits comfortably in memory on one server, so we can replicate the whole index instead of sharding it at first. Reads dominate completely; writes happen only in the offline pipeline.

## API and Data Model

```http
GET /v1/suggest?q=chi&locale=en-GB&limit=10
Authorization: Bearer <token>        (optional, enables personal results)

200 OK
Cache-Control: public, max-age=300   (only for anonymous responses)
{
  "prefix": "chi",
  "suggestions": [
    { "text": "chicken curry", "source": "popular" },
    { "text": "chili con carne", "source": "popular" },
    { "text": "chickpea salad", "source": "recent" }
  ],
  "indexVersion": "2026-12-25T03:00Z"
}
```

The client sends a search event when the user submits a query, which feeds the pipeline:

```json
{ "query": "Chicken  Curry", "locale": "en-GB", "userId": "u_77", "ts": "2026-12-25T18:02:11Z", "selectedSuggestion": true }
```

| Data | Key | Value |
| --- | --- | --- |
| Query counts (offline) | `(locale, normalized_query, day)` | count |
| Query dictionary | `query_id` | normalized text, display text |
| Prefix index (serving) | `(locale, prefix)` | top-10 list of `(query_id, score)` |
| Blocklist | normalized term or pattern | reason, added by |
| Recent searches (Redis) | `recent:{user_id}` | last 20 queries, capped list with TTL |

## High-Level Design

{% image /assets/images/handbook/case-search-autocomplete.svg, width=720px, alt="Search autocomplete architecture where clients query a suggestion service through a CDN cache and the service serves an in-memory prefix index while query logs flow through Kafka into an aggregation and filtering pipeline that builds versioned index snapshots" %}

**Follow a read.** The user types `chi`. The client waits about 100 ms after the last keystroke, then calls `/suggest`. For anonymous users and short prefixes, the CDN often has the answer. Otherwise the request reaches a suggestion server, which normalizes the prefix, looks up `(en-GB, "chi")` in its in-memory index, and gets ten query IDs with scores. For a signed-in user it also reads the user's recent searches from Redis, merges matching ones in, and returns the list.

**Follow the data.** Every submitted search goes to Kafka. A daily batch job (and an hourly streaming job for trends) normalizes queries, counts them per locale, applies time decay, removes blocklisted and rare queries, and computes the top-k for every prefix. It writes a versioned snapshot to object storage. Suggestion servers download the new version, load it alongside the old one, and swap a pointer once it's ready.

## Deep Dives

### Prefix Index: Trie or Precomputed Lists

| Option | Lookup | Memory | Notes |
| --- | --- | --- | --- |
| Trie, compute top-k at query time | Walk to the prefix node, then traverse the whole subtree and sort | Small | Short prefixes like `c` have huge subtrees, so latency is unpredictable. |
| Trie with top-k cached in each node | Walk the prefix, read the node's list | Medium | Fast; updates must refresh lists along the path. |
| Hash map `prefix → top-k` | One hash lookup | Larger (every prefix stored) | Simplest to serve and to shard; built entirely offline. |
| Sorted array of queries, binary search for the prefix range | Range scan plus top-k | Small | Good for long prefixes with few matches. |
| Finite-state transducer | Walk a compact automaton | Smallest | Shares prefixes and suffixes; complex to build by hand, so you'd usually get it from a library or search engine. |

We choose the precomputed hash map for prefixes up to 20 characters and a sorted array of query strings as the fallback for longer prefixes, where the matching range is tiny. Precomputing moves all the sorting work to the offline job, which is exactly where we have time. The cost is memory, which our estimate shows is acceptable. Bast and Weber's "Type less, find more" paper is a good reference for more compact index structures if memory becomes the constraint.

### Ranking and the Offline Pipeline

The score for a query is a decayed count: each day's count is multiplied by a decay factor, such as 0.9 per day, so a query popular last year doesn't stay on top forever. Steps in the daily job:

1. Normalize: lowercase, trim, collapse whitespace, unify accents per locale.
2. Aggregate counts per `(locale, query)` and add them to the decayed history.
3. Drop queries below a minimum count and those that match the blocklist.
4. For each query, emit `(prefix, query, score)` for each prefix up to 20 characters.
5. Group by prefix, keep the top 10, and write the snapshot with a version.

Step 4 multiplies the data by the average query length, so it's a classic large shuffle; MapReduce-style frameworks handle it well. Trends ("pumpkin soup" in October) can't wait a day, so an hourly streaming job computes a small delta index of fast-rising queries, which servers merge with the daily snapshot at lookup time.

Rebuilding the whole index on a schedule is much simpler than updating a live trie in place: the serving path stays read-only, a bad build can be rolled back by switching versions, and every replica serves exactly the same data.

### Latency Budget and Caching

A rough budget for 100 ms end to end:

| Step | Budget |
| --- | --- |
| Client debounce | Not counted; avoids requests while typing fast |
| Network to edge | 20–50 ms, depends on the user |
| CDN hit | A few ms |
| Edge to origin and back | 20–40 ms |
| Suggestion server lookup and merge | Under 5 ms, p99 under 20 ms |

Caching happens at three layers. The browser caches responses per prefix, so backspacing is free. The CDN caches anonymous responses for a few minutes; short prefixes (one to three characters) are few and extremely popular, so they hit almost always. The server itself is the cache: the index is in memory, so there's no database call on the hot path. The client also cancels in-flight requests when a newer prefix is sent, and can filter the previous response locally while waiting.

### Personalization and Filtering

Personalization is a re-ranking step, not a different index. The server takes the global top-10 for the prefix, adds the user's recent searches that match it, and orders them with a simple rule (for example, up to two recent searches first). Responses that include personal data must use `Cache-Control: private` and never be stored by the CDN.

Filtering happens mainly offline, before a suggestion can appear: a maintained blocklist of terms and patterns, a classifier for new candidates, a minimum count so rare (possibly personal) queries never surface, and a manual review path. A runtime blocklist check on the server lets you remove a term within minutes without waiting for a rebuild. Blocking a whole word can over-filter innocent completions, so keep a reviewed allowlist for false positives.

### Typo Tolerance as an Extension

Users type `chikcen`. Options include fuzzy prefix matching within an edit distance, as Elasticsearch's completion suggester supports with `max_edits` limited to 1 or 2 and a `prefix_length` of characters that must match exactly, or precomputing common misspellings from logs (queries that users corrected right after typing). Fuzzy matching expands the search space quickly, so cap the edit distance at 1 for short prefixes, require the first character to match, and only fall back to fuzzy lookup when the exact prefix returns too few results.

## Scaling and Reliability

**At 10x** (300,000 QPS at peak, 100 GB index from more locales and longer history), the CDN absorbs most short-prefix traffic. Add replicas for throughput, and shard the index by locale (natural) or by prefix range when one locale outgrows a server's memory. The offline job grows linearly with log volume; partitioning by locale keeps it parallel.

| Failure | Mitigation |
| --- | --- |
| Suggestion service down | Client hides suggestions after a short timeout; search still works. |
| Bad index build (empty, offensive entries) | Validation step before publishing (size, top queries, blocklist check); keep the previous version for instant rollback. |
| Pipeline delayed | Servers keep serving the last good snapshot. |
| Redis down for recent searches | Return popular suggestions only. |
| Offensive term reported | Runtime blocklist update, then remove at the next build. |

**Monitoring:** server and client-perceived p99 latency, CDN hit ratio, suggestion click-through rate, share of searches that started from a suggestion, empty-result rate per prefix length, index version age, build duration and blocklist hits. A falling click-through rate is often the first sign of a bad build.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Index structure | Precomputed `prefix → top-k` map | Trie with query-time ranking | Predictable, single-lookup latency; memory is affordable. |
| Freshness | Daily rebuild plus hourly trend delta | Real-time counters | Simpler, rollback-friendly; trends still appear within an hour. |
| Storage | In-memory on every replica | Redis or a database lookup | Removes a network hop from a 20 ms budget. |
| Personalization | Re-rank global list with recent searches | Per-user indexes | Much cheaper, and keeps global responses cacheable. |
| Filtering | Offline filter plus runtime blocklist | Runtime classifier on every request | Keeps latency low while allowing fast removals. |
| Off-the-shelf option | Custom service | Search engine suggester (for example Elasticsearch completion) | A search engine is a fine start; custom wins at high QPS with log-driven ranking. |

**Related:** [System Design](/handbook/cheat-sheets/system-design/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Database Indexes](/handbook/concepts/database-indexes/) · [CDN](/handbook/glossary/cdn/) · [Kafka](/handbook/cheat-sheets/kafka/) · [p99](/handbook/glossary/p99/)

[Bast and Weber, Type Less, Find More (SIGIR 2006)](https://doi.org/10.1145/1148170.1148234) · [Elasticsearch suggesters reference](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-suggesters) · [RFC 9111 HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
