---
title: Redis
layout: sheet
technologies: [Redis]
area: Databases
updated: 2026-12-25
description: Review Redis data types, persistence, eviction, replication, Cluster, caching patterns and common cache failures, with the commands that go with each.
---

Why is Redis fast if it runs commands on a single thread? What happens to a cache when thousands of requests miss the same key at once? This sheet explains each Redis concept in one line, lists the commands that go with it, and covers the caching problems that come up in design reviews.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| In-memory data store | Keeps the whole dataset in RAM, with optional persistence to disk. | Sub-millisecond latency; memory size limits the dataset. |
| Data structure server | Values are typed structures (lists, sets, hashes ...), not just strings. | Operations run on the server, such as `ZINCRBY` on a leaderboard. |
| Single-threaded execution | Commands execute one at a time on the main thread. | Every command is atomic. A slow command (`KEYS *`, a huge `DEL`) blocks everyone. I/O threads (6.0+) only handle network reads and writes. |
| Keyspace | All keys in a logical database. | Use `prefix:id:field` naming, such as `user:42:profile`. Cluster supports only database 0. |
| TTL | Time to live on a key. | `EXPIRE`, `SET ... EX`. Expired keys are removed lazily on access and by a background sampler. |
| RESP | The Redis serialization protocol. | Simple enough to debug with `redis-cli --verbose` or telnet. |
| Licensing and forks | Redis 8 is available under AGPLv3 as well as source-available licences. Valkey is the Linux Foundation fork of Redis 7.2. | AWS and Google Cloud managed services offer Valkey. Commands are largely compatible. |

## Data Types

| Type | What it stores | Common commands | Typical use |
| --- | --- | --- | --- |
| String | Text, numbers or bytes up to 512 MB. | `SET`, `GET`, `INCR`, `SETNX`, `MGET` | Cache values, counters, locks. |
| Hash | Field-value pairs under one key. | `HSET`, `HGET`, `HGETALL`, `HINCRBY` | Objects such as a user profile. |
| List | Ordered sequence; push and pop at both ends. | `LPUSH`, `RPOP`, `LRANGE`, `BLPOP` | Simple queues, recent-items lists. |
| Set | Unordered unique members. | `SADD`, `SISMEMBER`, `SINTER`, `SCARD` | Tags, unique visitors, mutual friends. |
| Sorted set (ZSet) | Unique members ordered by a score. | `ZADD`, `ZRANGE`, `ZREVRANK`, `ZINCRBY` | Leaderboards, priority queues, sliding-window rate limits. |
| Stream | Append-only log with IDs and consumer groups. | `XADD`, `XREADGROUP`, `XACK`, `XPENDING` | Event logs and reliable work queues. |
| Bitmap | Bit operations on a string. | `SETBIT`, `GETBIT`, `BITCOUNT` | Daily active users, feature flags per user ID. |
| HyperLogLog | Approximate unique count in about 12 KB. | `PFADD`, `PFCOUNT`, `PFMERGE` | Unique visitors, with about 0.81% standard error. |
| Geospatial | Longitude and latitude in a sorted set. | `GEOADD`, `GEOSEARCH` | Nearby drivers or stores. |
| JSON | Nested JSON documents. | `JSON.SET`, `JSON.GET` | Documents updated by path. Built into Redis 8. |
| Probabilistic | Bloom and cuckoo filters, count-min sketch, top-k. | `BF.ADD`, `BF.EXISTS` | "Definitely not present" checks before hitting the database. |
| Vector set | Vectors with similarity search. | `VADD`, `VSIM` | Semantic search; new in Redis 8. |

The Redis Query Engine (`FT.CREATE`, `FT.SEARCH`) adds secondary indexes, full-text and vector search over hashes and JSON.

## Persistence

| Option | How it works | Trade-off |
| --- | --- | --- |
| RDB snapshots | Forks and writes a point-in-time dump periodically (`SAVE`, `BGSAVE`). | Compact and fast to restore; lose writes since the last snapshot. |
| AOF | Appends every write command to a log; `appendfsync everysec` is the usual setting. | Lose at most about one second; larger files that need rewriting (`BGREWRITEAOF`). |
| RDB + AOF | AOF with an RDB preamble. | The common production choice. |
| No persistence | Pure cache. | Restarts empty; the database must absorb the warm-up load. |

`BGSAVE` uses fork and copy-on-write, so a busy instance can briefly need much more memory.

## Memory and Eviction

`maxmemory` sets the limit; `maxmemory-policy` decides what happens when it's reached:

| Policy | Evicts |
| --- | --- |
| `noeviction` | Nothing; writes fail with an error. The default. |
| `allkeys-lru` | Least recently used keys from all keys. The usual cache setting. |
| `allkeys-lfu` | Least frequently used keys from all keys. |
| `volatile-lru` / `volatile-lfu` | LRU or LFU among keys with a TTL. |
| `volatile-ttl` | Keys with the shortest remaining TTL. |
| `allkeys-random` / `volatile-random` | Random keys. |

LRU and LFU are approximated by sampling keys, not exact.

## High Availability and Scaling

| Concept | What it is | Key points |
| --- | --- | --- |
| Replication | Replicas copy the primary asynchronously. | Scales reads; acknowledged writes can be lost on failover. `WAIT` blocks until N replicas acknowledge. |
| Sentinel | Monitors primaries, elects a new one on failure and tells clients. | Run at least three Sentinels. High availability without sharding. |
| Redis Cluster | Shards data across primaries using 16,384 hash slots, each with replicas. | Slot = `CRC16(key) mod 16384`. Clients follow `MOVED` and `ASK` redirects. |
| Hash tags | Only the part inside `{...}` is hashed. | `cart:{42}` and `orders:{42}` land in the same slot, so multi-key commands work. |
| Multi-key limits | Cross-slot commands fail in Cluster mode. | Design keys so related data shares a hash tag. |
| Managed services | ElastiCache and MemoryDB, Azure Managed Redis, Memorystore. | MemoryDB adds a durable multi-AZ transaction log. |

## Atomicity and Scripting

| Feature | What it does | Key points |
| --- | --- | --- |
| Single commands | Each command is atomic. | `INCR` is safe for counters without locks. |
| `MULTI` / `EXEC` | Queues commands and runs them together. | No rollback: if one command fails at runtime, the others still run. |
| `WATCH` | Aborts `EXEC` if a watched key changed. | Optimistic locking (check-and-set). |
| Lua scripts | `EVAL` runs a script atomically on the server. | Keep scripts short; they block the server. |
| Functions | Named, stored Lua libraries (`FUNCTION LOAD`, `FCALL`), Redis 7+. | Survive restarts and replicate with the data. |
| Pipelining | Sends many commands without waiting for each reply. | Cuts round trips, but isn't atomic. |

## Messaging

| Feature | Delivery | Use it for |
| --- | --- | --- |
| Pub/Sub | Fire-and-forget to connected subscribers; nothing is stored. | Live notifications where missed messages don't matter. |
| Sharded Pub/Sub | `SPUBLISH` to the shard that owns the channel's slot (7.0+). | Pub/Sub that scales with Cluster. |
| Lists (`BLPOP`) | One consumer takes each item; no acknowledgement. | Simple job queues. |
| Streams | Stored log, consumer groups, pending-entries list and `XACK`. | At-least-once processing with replay. For large-scale streaming see the [Kafka cheat sheet](/handbook/cheat-sheets/kafka/). |

## Caching Patterns

| Pattern | How it works | Key points |
| --- | --- | --- |
| Cache-aside (lazy loading) | App reads the cache; on a miss it reads the database and fills the cache. | The most common pattern. On update, write the database, then delete the cache key. |
| Read-through | The cache layer loads from the database itself on a miss. | Simpler app code; needs a library or proxy. |
| Write-through | Writes go to the cache and the database together. | Cache is always fresh; every write pays both costs. |
| Write-behind (write-back) | Writes go to the cache; the database is updated later in batches. | Fast writes; risk of data loss. |
| Refresh-ahead | Refreshes hot keys before they expire. | Avoids latency spikes on popular keys. |
| TTL with jitter | Adds a random offset to TTLs. | Prevents many keys expiring together. |

Deleting the cache key after updating the database is safer than updating it, because two concurrent writers can otherwise leave an old value in the cache. Some teams delete it again after a short delay ("delayed double delete").

## Cache Problems

| Problem | What happens | Fixes |
| --- | --- | --- |
| Cache penetration | Requests for keys that exist nowhere always miss and hit the database. | Cache empty results with a short TTL; Bloom filter of valid IDs; validate input. |
| Cache breakdown (hot key expiry) | One popular key expires and many requests rebuild it at once. | Mutex so one request rebuilds; logical expiry with background refresh; never expire very hot keys. |
| Cache avalanche | Many keys expire together, or the cache goes down. | TTL jitter, replicas or Cluster, circuit breakers and rate limits on the database. |
| Thundering herd | Many clients retry or reload at the same moment. | Request coalescing, backoff with jitter. |
| Big key | One key holds megabytes or millions of elements. | Split it; delete with `UNLINK`; find with `redis-cli --bigkeys`. |
| Hot key | One key receives a large share of traffic, overloading one shard. | Local in-process cache, or replicate it under several keys. |
| Inconsistency | Cache and database disagree after a write. | Delete-after-write, short TTLs, or CDC-driven invalidation. |

## Distributed Locks and Rate Limiting

| Technique | Command or approach | Key points |
| --- | --- | --- |
| Simple lock | `SET lock:order:42 <token> NX PX 30000` | `NX` only if absent; always set an expiry. |
| Safe unlock | Lua script: delete only if the value equals your token. | Prevents releasing someone else's lock after yours expired. |
| Lock renewal | Extend the TTL while work continues (Redisson's watchdog). | Long work can outlive the lock otherwise. |
| Redlock | Acquire the lock on a majority of independent instances. | Debated: clock drift and process pauses can still break mutual exclusion. Use fencing tokens, or a consensus store such as etcd, for correctness-critical locks. |
| Fixed-window rate limit | `INCR` a key per window, `EXPIRE` it. | Simple; allows bursts at window edges. |
| Sliding-window rate limit | Sorted set of timestamps; remove old entries and count. | Accurate; more memory per user. |
| Token bucket | Lua script refilling tokens over time. | Smooth limits with allowed bursts. |

## Operations

| Task | Command | Key points |
| --- | --- | --- |
| Connect | `redis-cli -h HOST -p 6379 --tls` | Use `AUTH` or ACL users; never expose Redis to the internet. |
| Server stats | `INFO memory`, `INFO stats` | Watch `used_memory`, `evicted_keys` and hit ratio (`keyspace_hits` vs `keyspace_misses`). |
| Iterate keys | `SCAN 0 MATCH user:* COUNT 100` | Never use `KEYS *` in production; it blocks. |
| Delete large keys | `UNLINK key` | Frees memory in the background, unlike `DEL`. |
| Slow commands | `SLOWLOG GET 10` | |
| Key memory | `MEMORY USAGE key` | |
| Find big keys | `redis-cli --bigkeys` | Samples the keyspace with `SCAN`. |
| Watch commands live | `MONITOR` | Very expensive; only briefly in development. |
| Access control | `ACL SETUSER app on >PASSWORD ~app:* +@read +@write` | Least-privilege users per application. |

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Redis / Memcached | Rich data types, persistence and replication; simple multi-threaded string cache. See [Redis vs Memcached](/handbook/comparisons/redis-vs-memcached/). |
| RDB / AOF | Periodic snapshots; log of every write. |
| Sentinel / Cluster | Failover for one primary; sharding plus failover across many. |
| `DEL` / `UNLINK` | Frees memory synchronously; frees it in a background thread. |
| `KEYS` / `SCAN` | Blocks while scanning everything; iterates incrementally with a cursor. |
| `MULTI` / Lua script | Queued commands without conditional logic or rollback; atomic script with logic. |
| Pipelining / transaction | Fewer round trips, not atomic; atomic execution. |
| Pub/Sub / Streams | Not stored, lost if no one listens; stored, acknowledged and replayable. |
| LRU / LFU | Evicts what was used least recently; evicts what is used least often. |
| Cache penetration / breakdown / avalanche | Keys that don't exist; one hot key expiring; many keys expiring or the cache failing. |
| Cache-aside / write-through | App loads on miss; every write updates the cache too. |
| Redis / Valkey | Redis Ltd.'s project; the Linux Foundation fork used by many cloud providers. |
