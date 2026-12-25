---
title: Redis vs Memcached
layout: sheet
area: Databases
technologies: [Redis, Memcached, Caching]
updated: 2026-12-25
choices: ['Redis', 'Memcached']
criteria: ['Update structured values', 'Cache disposable blobs']
diagramSection: Which One Should You Choose?
description: Compare Redis and Memcached on data model, threading, persistence and eviction, then cache article pages and a live "Most read" list on a news site.
---

A story breaks and thousands of readers open the same article on a news site. Rendering the page means loading the article, its author and its related links from the database, so you cache the rendered HTML. So far, Redis and Memcached will both do the job.

Now the editors want a **Most read in the last hour** box beside every article, updated as people read. Can we cache that the same way? Let's look at what each cache is, where they differ, and how they handle both parts of the page.

## Key Points

- Redis stores typed values such as hashes, sorted sets, streams and JSON, with atomic commands that change part of a value. Memcached stores opaque blobs.
- Memcached is multithreaded and deliberately small: no replication and no durable persistence, with each node independent of the others.
- Redis adds optional persistence, replication and clustering. Redis 8 is available under AGPLv3 as well as two source-available licenses, and Valkey is the BSD-licensed fork.
- Use Redis when you count, rank or update data inside the cache. Use Memcached for disposable blobs such as rendered pages.

## What Is Redis?

[Redis](https://redis.io/docs/latest/) is an in-memory data structure server created by Salvatore Sanfilippo in 2009. Its core model is a key-value store where values can be [data types](https://redis.io/docs/latest/develop/data-types/) such as strings, hashes, lists, sets, sorted sets and streams, each with its own atomic commands. Commands execute on a single main thread, which is why each one is atomic; optional I/O threads, reworked in Redis 8, take over socket reads, writes and command parsing. Redis can optionally persist data with snapshots or an append-only file, replicate to replicas and shard with Redis Cluster. [Redis 8](https://redis.io/blog/redis-8-ga/), released in May 2025, folded the former Redis Stack modules into Redis Open Source, so JSON, time series, probabilistic structures and the Redis Query Engine are built in, and it added vector sets. Licensing changed over time: 7.4 moved to source-available licenses only (RSALv2 and SSPLv1), and Redis 8 added [AGPLv3 as a third option](https://redis.io/legal/licenses/). [Valkey](https://valkey.io/), the BSD-licensed fork created after that license change and hosted by the Linux Foundation, is the common alternative; managed services such as [Amazon ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html) offer it next to Redis OSS and Memcached.

## What Is Memcached?

[Memcached](https://memcached.org/about) is a distributed memory caching system written by Brad Fitzpatrick for LiveJournal in 2003. Its core model is deliberately small: a key maps to an opaque blob of bytes with an expiration time. The server is multithreaded, stores items in a slab allocator and evicts the least recently used items when memory runs out. There's no server-side replication or durable persistence. [Warm restart](https://docs.memcached.org/features/restart/) can keep the cache across a clean, planned restart, and extstore can extend it onto flash, but a crashed node comes back empty. Clients spread keys across a pool of independent servers, usually with consistent hashing, or connect to the [built-in proxy](https://docs.memcached.org/features/proxy/) added in 1.6.23, which routes requests to pools of backend servers. Memcached is still actively released in the 1.6 series; the meta protocol has replaced the deprecated binary protocol. It's BSD-licensed, and the default maximum item size is 1 MB.

## Key Differences

| Dimension | Redis | Memcached |
| --- | --- | --- |
| Data model | Strings, hashes, lists, sets, sorted sets, streams and more. | Opaque values, plus counters (`incr`/`decr`) and compare-and-swap. |
| Threading and performance | Single-threaded command execution, optional I/O threads (`io-threads`, reworked in Redis 8); very low latency per command. | Multithreaded; scales well on many cores for simple get/set traffic. |
| Updates | Change part of a value atomically, for example `ZINCRBY` or `HINCRBY`. | Read, modify and write back the whole value, retrying with CAS on conflict. |
| Durability | Optional RDB snapshots and AOF; replicas can take over. | None; a crashed node starts empty, though warm restart survives a planned restart. |
| Scaling | Replication, Sentinel for failover, Redis Cluster for sharding. | Client-side sharding across independent nodes, or the built-in proxy. |
| Memory pressure | `maxmemory` plus an [eviction policy](https://redis.io/docs/latest/develop/reference/eviction/), or reject writes. | LRU eviction per slab class; an item can disappear before its TTL. |
| Ecosystem | Pub/sub, Lua scripting, streams; JSON, the query engine, time series and vector sets built into Redis 8. | Focused cache; widely supported by client libraries and frameworks. |
| Operations and cost | More features to configure: persistence, failover and a license choice, or Valkey instead. | Few settings; memory sizing is most of the work. |

If you're wondering how a single thread keeps up, [this earlier post on Redis's single-threaded design](/2024/01/25/why-redis-choose-single-thread/) (in Chinese) explains the trade-off.

## A Practical Scenario

The requirement for article `8812`:

1. Cache the rendered article body for five minutes.
2. Count every view and show the ten most-read articles of the current hour.

### Memcached

Caching the article body is what Memcached is built for. With the Python `pymemcache` client:

```python
from pymemcache.client.base import Client

cache = Client(("localhost", 11211))
html = cache.get("article:8812:html")
if html is None:
    html = render_article(8812)  # your rendering code
    cache.set("article:8812:html", html, expire=300)
```

The view count works too: `cache.add("views:8812", "0")` followed by `cache.incr("views:8812", 1)` is atomic on the server. But which ten articles are on top? Memcached can't list or sort its keys. You'd write the views to the database or an analytics pipeline, rank them there every minute and cache the finished list under a key such as `most-read:html`. That's fine if the editors accept a list that's a minute old.

### Redis

The article body looks almost the same: `SET article:8812:html "<html>" EX 300`. For the ranking, keep one sorted set per hour, with the article ID as the member and the views as the score:

```text
ZINCRBY most-read:2026-12-22T10 1 article:8812
EXPIRE most-read:2026-12-22T10 7200
ZRANGE most-read:2026-12-22T10 0 9 REV WITHSCORES
```

`ZINCRBY` returns the new score and creates the member if it's missing, so two readers can't overwrite each other's view. `ZRANGE ... REV` returns the top ten with the highest score first; it needs Redis 6.2 or later, and older servers use `ZREVRANGE`. The `EXPIRE` keeps old hours from piling up. Notice that the hour is part of the key, so at 11:00 the box starts again from zero. If you'd rather have a rolling 60 minutes, combine the last few buckets with `ZUNIONSTORE`.

There's one more thing to check. What if the cache loses this data? For a "Most read" box, rebuilding from the next hour of traffic is acceptable. If the scores decided something important, such as paying authors per view, record each view in durable storage first and treat Redis as a fast copy.

## Which One Should You Choose?

Choose **Redis** when you need to update part of a value, rank, count or expire items individually, or when the cache should survive a restart. The live "Most read" box is a typical case. Choose **Memcached** when you're caching disposable blobs such as rendered pages, fragments or query results, and you want a simple, multithreaded cache that's easy to size and replace.

If you already run Redis for something else, there's little reason to add Memcached just for the article HTML. If you only need the HTML cache, Memcached keeps the moving parts to a minimum. If the license matters to you or your cloud provider, Redis 8 under AGPLv3 and Valkey under BSD both run the sorted-set commands above. Either way, empty the cache in a test environment while a story is trending and watch database load until it warms up again.

**Related:** [Caching Best Practices](/handbook/best-practices/caching/) · [Redis Cheat Sheet](/handbook/cheat-sheets/redis/) · [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/)

[Redis data types](https://redis.io/docs/latest/develop/data-types/) · [Redis 8 release announcement](https://redis.io/blog/redis-8-ga/) · [Valkey](https://valkey.io/) · [Memcached protocol](https://docs.memcached.org/protocols/basic/)
