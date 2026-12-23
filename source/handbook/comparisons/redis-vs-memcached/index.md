---
title: Redis vs Memcached
layout: sheet
area: Databases
technologies: [Redis, Memcached, Caching]
updated: 2025-07-14
choices: ['Redis', 'Memcached']
criteria: ['Update structured values', 'Cache disposable blobs']
diagramSection: Which One Should You Choose?
description: Compare Redis and Memcached on data model, threading, persistence and eviction, then cache article pages and a live "Most read" list on a news site.
---

A story breaks and thousands of readers open the same article on a news site. Rendering the page means loading the article, its author and its related links from the database, so you cache the rendered HTML. So far, Redis and Memcached will both do the job.

Now the editors want a **Most read in the last hour** box beside every article, updated as people read. Can we cache that the same way? Let's look at what each cache is, where they differ, and how they handle both parts of the page.

## What Is Redis?

[Redis](https://redis.io/docs/latest/) is an in-memory data structure server created by Salvatore Sanfilippo in 2009. Its core model is a key-value store where values can be [data types](https://redis.io/docs/latest/develop/data-types/) such as strings, hashes, lists, sets, sorted sets and streams, each with its own atomic commands. Commands execute on a single main thread, which is why each one is atomic. Redis can optionally persist data with snapshots or an append-only file, replicate to replicas and shard with Redis Cluster. Licensing changed over time: 7.4 was source-available only, and Redis 8 added [AGPLv3 as an option](https://redis.io/legal/licenses/). The BSD-licensed fork Valkey, hosted by the Linux Foundation, is a common alternative.

## What Is Memcached?

[Memcached](https://memcached.org/about) is a distributed memory caching system written by Brad Fitzpatrick for LiveJournal in 2003. Its core model is deliberately small: a key maps to an opaque blob of bytes with an expiration time. The server is multithreaded, stores items in a slab allocator and evicts the least recently used items when memory runs out. There's no persistence or server-side replication. Clients spread keys across a pool of independent servers, usually with consistent hashing. It's BSD-licensed, and the default maximum item size is 1 MB.

## Key Differences

| Dimension | Redis | Memcached |
| --- | --- | --- |
| Data model | Strings, hashes, lists, sets, sorted sets, streams and more. | Opaque values, plus counters (`incr`/`decr`) and compare-and-swap. |
| Threading and performance | Single-threaded command execution, optional I/O threads; very low latency per command. | Multithreaded; scales well on many cores for simple get/set traffic. |
| Updates | Change part of a value atomically, for example `ZINCRBY` or `HINCRBY`. | Read, modify and write back the whole value, retrying with CAS on conflict. |
| Durability | Optional RDB snapshots and AOF; replicas can take over. | None; a restarted node starts empty. |
| Scaling | Replication, Sentinel for failover, Redis Cluster for sharding. | Client-side sharding across independent nodes. |
| Memory pressure | `maxmemory` plus an [eviction policy](https://redis.io/docs/latest/develop/reference/eviction/), or reject writes. | LRU eviction per slab class; an item can disappear before its TTL. |
| Ecosystem | Pub/sub, Lua scripting, streams, search and JSON in Redis 8. | Focused cache; widely supported by client libraries and frameworks. |
| Operations and cost | More features to configure: persistence, failover and licensing choice. | Few settings; memory sizing is most of the work. |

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

If you already run Redis for something else, there's little reason to add Memcached just for the article HTML. If you only need the HTML cache, Memcached keeps the moving parts to a minimum. Either way, empty the cache in a test environment while a story is trending and watch database load until it warms up again.

[Redis data types](https://redis.io/docs/latest/develop/data-types/) · [Redis eviction](https://redis.io/docs/latest/develop/reference/eviction/) · [Memcached protocol](https://docs.memcached.org/protocols/basic/)
