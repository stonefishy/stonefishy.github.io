---
title: Design a Distributed Cache
layout: sheet
area: Distributed Systems
technologies: [System Design, Redis, Distributed Systems]
updated: 2026-12-25
description: Learn to design a distributed in-memory cache covering the get, set, delete and TTL API, partitioning with consistent hashing and virtual nodes, replication and failover, LRU and LFU eviction, hot keys, client-side versus proxy routing, consistency with the database and memory management.
---

"Design a distributed cache, something like Memcached or Redis Cluster, that sits in front of our databases. It must serve a million reads per second with sub-millisecond latency, survive node failures and grow without downtime." That's the prompt. Our running example is a music streaming app that caches artist pages, track metadata and user library summaries in front of its databases.

We'll cover the API, how keys are spread across nodes, replication and failover, eviction, hot keys, how clients find the right node, and how to keep cached data consistent with the source of truth.

## Key Points

- Partition keys with consistent hashing (or a fixed number of hash slots) so adding a node moves only a small share of the keys.
- Use virtual nodes or many slots per node to even out load and to rebalance in small steps.
- Replicate each partition asynchronously to one or two replicas, and accept a small window of lost writes on failover: it's a cache, not the source of truth.
- Bound memory with `maxmemory` and an eviction policy (approximate LRU or LFU), and cap value sizes.
- Detect hot keys and spread them with local caching or key replication; one celebrity artist page shouldn't melt one node.
- Keep the database authoritative: update it first, then delete the cache key, with TTLs as a safety net.

## Requirements

### Functional

- `get(key)`, `set(key, value, ttl)`, `delete(key)` and batch `mget`.
- Per-key TTL; expired keys are never returned.
- Optional conditional write (`set if not exists`) for locks and leases.
- Add and remove nodes while serving traffic.

Out of scope: persistence as a database, rich data structures (sorted sets, streams), cross-region replication and multi-key transactions.

### Non-Functional

- p99 latency under 1 ms inside a data centre for small values.
- 99.99% availability for reads; a node failure costs a few seconds of misses on that shard at most.
- Linear scaling by adding nodes.
- Eventual consistency with the database, with staleness bounded by the TTL.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Read QPS | 1 M/s at peak, 90% hit ratio | 100 K/s reach the databases |
| Write and delete QPS | 10% of reads | 100 K/s |
| Hot data set | 2 B keys × 1 KB average (key, value and overhead) | ≈ 2 TB |
| Usable memory per node | 64 GB machine, about 50 GB for data after overhead and replication buffers | |
| Primary nodes | 2 TB ÷ 50 GB | 40 primaries |
| With one replica each | 40 × 2 | 80 nodes |
| Bandwidth | 1 M reads/s × 1 KB | ≈ 1 GB/s ≈ 8 Gbit/s cluster-wide, ≈ 200 Mbit/s per node |
| QPS per primary | 1.1 M ÷ 40 | ≈ 28 K/s, well within one node's capacity |

Memory, not CPU or network, decides the node count here. That changes if one key gets a large share of the traffic, which is why hot keys get their own deep dive.

## API and Data Model

Clients use a small binary or text protocol over TCP. Expressed as calls:

```text
GET    artist:v2:4821                       -> value | MISS
SET    artist:v2:4821 <bytes> TTL 3600      -> OK
SET    lock:artist:4821 1 NX TTL 5           -> OK | EXISTS
DELETE artist:v2:4821                        -> OK
MGET   track:v1:91 track:v1:92 track:v1:93  -> [value, MISS, value]
```

Cluster metadata lives in a small, strongly consistent store (etcd or ZooKeeper, or a gossip protocol with configuration epochs as in Redis Cluster):

```json
{ "epoch": 42,
  "slots": [ { "range": [0, 409], "primary": "cache-07:6379", "replicas": ["cache-31:6379"] } ] }
```

On each node, entries hold the key, value, expiry timestamp and the metadata the eviction policy needs (a last-access clock for LRU or a small frequency counter for LFU).

## High-Level Design

{% image /assets/images/handbook/case-distributed-cache.svg, width=720px, alt="Distributed cache architecture where application servers with a cache client hash keys to slots and send requests to primary shards that replicate to replicas while a cluster manager tracks membership and the database remains the source of truth" %}

**Follow a read.** The track service asks its cache client for `track:v1:91`. The client hashes the key to a slot, looks up the slot's primary in its cached copy of the cluster map and sends `GET` over a pooled connection. On a hit, the value returns in well under a millisecond. On a miss, the service reads the database and calls `SET` with a TTL (cache-aside).

**Follow a write.** When an artist updates their bio, the artist service writes the database, then sends `DELETE artist:v2:4821`. The next read repopulates the key. The primary applies the delete and streams it asynchronously to its replica.

**Follow a failure.** The cluster manager health-checks every node. When a primary stops answering, it promotes the replica, bumps the epoch and publishes the new map. Clients that hit the old node get a connection error or a redirect, refresh the map and retry.

## Deep Dives

### Partitioning: Consistent Hashing and Slots

With `hash(key) mod N`, changing `N` from 40 to 41 remaps almost every key, which empties the cache at once. Consistent hashing, introduced by Karger and colleagues, places nodes and keys on a ring; a key belongs to the next node clockwise, so adding a node moves only about 1/N of the keys.

With one point per node, the ring's arcs are uneven and a failed node dumps its whole load on one neighbour. **Virtual nodes** fix this: each physical node owns many points (say 100–200), so load evens out and a failed node's keys spread across many survivors. Amazon's Dynamo paper describes this approach.

Redis Cluster uses a variant: a fixed space of 16,384 hash slots, `CRC16(key) mod 16384`, with slots assigned to nodes. Rebalancing moves whole slots, and hash tags (`{user:5521}:profile`) force related keys into the same slot. We choose fixed slots: the map is small and explicit, migrations move one slot at a time, and operators can reason about "who owns slot 409". See [Consistent Hashing](/handbook/concepts/consistent-hashing/).

### Routing: Client-Side or Proxy

| Option | How it works | Pros | Cons |
| --- | --- | --- | --- |
| Smart client | The client library holds the slot map and talks to nodes directly. | One network hop; no extra tier. | Every language needs a correct client; map updates reach many processes. |
| Proxy tier | Clients talk to stateless proxies (for example Twemproxy or mcrouter) that route. | Thin clients; central control of routing, pooling and failover. | An extra hop and a tier to run and scale. |
| Server redirect | Any node answers "this slot is on node X" (`MOVED` in Redis Cluster). | Self-correcting clients. | An extra round trip after topology changes. |

We use smart clients with server redirects as the fallback, because the 1 ms budget leaves little room for an extra hop. Organizations with many languages or very large connection counts often prefer a proxy; it's a valid choice. During a slot migration, Redis Cluster's `ASK` redirect tells a client to try the target node for one request without updating its map yet.

### Replication, Failover and Consistency

Each primary streams writes asynchronously to its replicas. Synchronous replication would double write latency for data that can be rebuilt from the database. The cost is that an acknowledged write can be lost if the primary dies before the replica receives it; the Redis Cluster specification documents exactly this window. For a cache, the consequence is a stale value or an extra miss, which TTLs and invalidation absorb.

Failover needs a majority view to avoid split-brain: either the external coordinator decides, or (as in Redis Cluster) a majority of primaries agree that a node has failed before its replica is promoted with a new epoch.

Consistency with the database is the subtle part. Cache-aside has a known race: reader A misses, reads the old row; writer B updates the row and deletes the key; A then writes the old value into the cache. Mitigations:

- Short TTLs bound how long a stale value survives.
- A **lease** or version: the cache hands a token to the first missing reader and rejects its `SET` if the key was deleted in between. Facebook's memcache paper describes leases for both stale sets and thundering herds.
- Delete via change data capture from the database log, so every write path invalidates, not just the ones that remember to. See [CDC](/handbook/glossary/cdc/).

### Eviction and Memory Management

When memory hits the limit, the node must evict. Exact LRU needs a linked list across all keys, which costs memory and locking. Redis approximates it: it samples a few keys and evicts the best candidate among them, and offers LFU policies based on a decaying access counter. Options:

| Policy | Good for | Weak spot |
| --- | --- | --- |
| LRU (approximate) | Recency-driven workloads | A one-off scan pushes out popular keys. |
| LFU | Stable popular sets, such as top artists | Slow to adapt when popularity shifts, unless counters decay. |
| TTL-first (`volatile-ttl`) | Mixed persistent and cache keys | Ignores access patterns. |

We default to LFU with decay for catalog data and LRU for per-user data, configured per pool. Memory management also means: reserving headroom for replication buffers and fragmentation, capping values (say 1 MB) so one huge object can't evict thousands of small ones, and watching fragmentation. Memcached avoids fragmentation with slab classes of fixed-size chunks, at the cost of wasted space inside chunks. Expired keys are removed lazily on access plus by a background sampler.

### Hot Keys

When a famous artist releases an album, one key may get 200,000 reads/s, far more than one node's share. Options:

- **Local in-process cache** for a second or two on each app server. Cheap and very effective for read-mostly keys; adds a little staleness.
- **Replicate the hot key** under several names (`artist:v2:4821#0` … `#7`) and pick one at random; writes must update or delete all copies.
- **Read from replicas** for that slot, accepting replication lag.

We detect hot keys with client-side sampling of request counts and turn on local caching automatically above a threshold. See the [Redis cheat sheet](/handbook/cheat-sheets/redis/) for related failure modes such as cache breakdown and avalanche.

## Scaling and Reliability

**At 10x** (10 M reads/s, 20 TB) we need about 400 primaries. Bottlenecks shift to connection counts (each app process connecting to hundreds of nodes), cluster-map propagation and rebalancing time. Add a proxy tier or connection multiplexing, split the cluster into pools by data type, and migrate slots in the background with throughput limits.

| Failure | Mitigation |
| --- | --- |
| Node crash | Promote replica; clients refresh the map; brief miss spike on that shard. |
| Whole cache cold (restart, region failover) | Warm from a snapshot or gradually admit traffic; protect the database with request coalescing and rate limits. |
| Network partition | Majority-based failover; minority-side primaries stop accepting writes after a timeout. |
| Memory full of large values | Value size limits and per-prefix metrics. |
| Slow node | Tight client timeouts, circuit breaker, treat as a miss. |

**Monitoring:** hit ratio per key prefix, p99 latency per node, evictions per second, memory and fragmentation ratio, replication lag, per-key request rate for hot-key detection, and database QPS as the real measure of cache health. Alert on hit-ratio drops and on database load rising, not only on node health.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Partitioning | Fixed hash slots | Ring with virtual nodes | Explicit ownership and simple incremental migration; both move few keys. |
| Routing | Smart client with redirects | Proxy tier | Lowest latency; switch to a proxy when clients or connections multiply. |
| Replication | Asynchronous, one replica | Synchronous or quorum | Cache data can be rebuilt; latency matters more. |
| Eviction | LFU for catalog, LRU for users | One global LRU | Matches each pool's access pattern. |
| Consistency | Delete on write, TTL, leases | Write-through to cache | Avoids caching values the database never committed. |
| Hot keys | Local cache plus detection | Bigger nodes | Spreads load instead of moving the bottleneck. |

**Related:** [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Consistency Models](/handbook/concepts/consistency-models/) · [CAP Theorem](/handbook/concepts/cap-theorem/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Redis vs Memcached](/handbook/comparisons/redis-vs-memcached/) · [Redis](/handbook/cheat-sheets/redis/)

[Karger et al., Consistent Hashing and Random Trees (STOC 1997)](https://dl.acm.org/doi/10.1145/258533.258660) · [Dynamo: Amazon's Highly Available Key-value Store](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf) · [Redis Cluster specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/) · [Scaling Memcache at Facebook (NSDI 2013)](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala)
