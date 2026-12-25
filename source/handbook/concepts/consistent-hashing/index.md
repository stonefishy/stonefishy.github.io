---
title: Consistent Hashing
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Databases]
updated: 2026-12-25
diagram: hashring
diagramAlt: Four cache nodes sit on a hash ring, a key walks clockwise to the next node, and a new node 5 takes over only the keys just before it.
diagramSection: How It Works
description: Learn why modulo hashing reshuffles almost every key when a node joins, how a hash ring with virtual nodes moves only a small share, and when rendezvous hashing is a simpler alternative.
---

Your URL shortener caches the target of each short link across four cache servers. Traffic grows, you add a fifth server, and the database load spikes: almost every lookup is suddenly a cache miss.

The cache wasn't wiped. The keys simply moved, because the formula that picked a server for each key changed for most keys. **Consistent hashing** is the technique that stops that from happening. Let's see how it works and measure the difference with a short script.

## Key Points

- `hash(key) % N` remaps most keys whenever `N` changes; with 4 to 5 nodes, roughly 80% move.
- Consistent hashing places nodes and keys on the same ring; a key belongs to the first node clockwise from it.
- Adding or removing a node moves only the keys in its neighboring range, about `1/N` of the total.
- Virtual nodes spread each server over many ring points for even load; replicas go to the next distinct nodes along the ring.
- Rendezvous (highest random weight) hashing achieves the same goal without a ring.

## What Is Consistent Hashing?

Consistent hashing is a way to assign keys to a changing set of nodes so that when a node joins or leaves, only the keys that must move do move. [Karger et al.](https://doi.org/10.1145/258533.258660) introduced it in 1997 to distribute web caches. [Amazon's Dynamo paper](https://doi.org/10.1145/1294261.1294281) later made it the standard partitioning scheme for leaderless key-value stores, and Cassandra and Riak followed.

The problem it solves is simple. The naive placement `server = hash(key) % N` is perfectly balanced, but `N` appears in every key's calculation. Change `N` and nearly every key gets a new answer.

## Why Do We Need It?

Clusters change size all the time: autoscaling, maintenance, a crashed node. With modulo placement, each change costs you:

- **Caches**: a mass miss storm that hits the backing database exactly when you're adding capacity.
- **Data stores**: rebalancing that copies most of the dataset across the network instead of a slice of it.
- **Sticky routing**: clients, sessions or tenants pinned to a node all get reassigned.

Consistent hashing bounds the damage. When the fifth cache joins, it should take about a fifth of the keys, and those keys should come from the existing caches, not be shuffled among them.

## How It Works

### The ring

Hash every node name onto a large circular space, for example `0` to `2^128 - 1` with MD5, and wrap the end back to the start. Hash each key onto the same circle. A key belongs to the first node you meet walking clockwise from the key's position.

The diagram above shows our four caches as points on the ring and a cached key walking clockwise to its owner. When cache 5 joins, it lands between two existing nodes and takes over only the keys in the arc just before it. Every other key keeps its owner. Removing a node works the same way in reverse: its arc goes to the next node clockwise.

### Virtual nodes

With one point per server, arcs are uneven by chance and one server can own a much larger share. When a node leaves, its whole arc lands on a single neighbor. The fix is **virtual nodes**: each server is hashed onto the ring many times (`cache-1#0`, `cache-1#1`, …). Its load becomes the sum of many small arcs, which evens out, and a departing node's keys spread over many neighbors. You can also give bigger machines more virtual nodes.

### Replication

To store `R` copies, walk clockwise from the key and take the first `R` *distinct physical* nodes, skipping extra virtual nodes of a server you've already chosen. Dynamo calls this list the preference list. It's also why replication and partitioning in these systems are tightly linked; see [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/).

### Rendezvous hashing

[Rendezvous or highest-random-weight hashing](https://doi.org/10.1109/90.663936), from Thaler and Ravishankar, skips the ring. For each key, compute `hash(key, node)` for every node and pick the node with the highest score. When a node joins, it wins only the keys where it scores highest, again about `1/N`. Lookups cost `O(N)` per key instead of a binary search, which is fine for tens of nodes, and there are no virtual nodes to tune.

| Scheme | Keys moved on resize | Lookup cost | Balance |
| --- | --- | --- | --- |
| Modulo | Most keys | `O(1)` | Even |
| Ring with virtual nodes | About `1/N` | `O(log V)` binary search | Even with enough virtual nodes |
| Rendezvous | About `1/N` | `O(N)` | Even |

## Example

This Python script places 10,000 short-link keys on four caches, adds a fifth, and counts how many keys change owner with each scheme. It uses MD5 only as a stable, well-distributed hash, not for security. Save it as `hashring.py` and run `python hashring.py` with Python 3.8 or later.

```python
import bisect
import hashlib


def h(value):
    return int(hashlib.md5(value.encode()).hexdigest(), 16)


def modulo_owner(key, nodes):
    return nodes[h(key) % len(nodes)]


class HashRing:
    def __init__(self, nodes, vnodes=100):
        self.points = sorted(
            (h(f"{node}#{i}"), node) for node in nodes for i in range(vnodes))
        self.hashes = [point for point, _ in self.points]

    def owner(self, key):
        index = bisect.bisect(self.hashes, h(key)) % len(self.points)
        return self.points[index][1]


keys = [f"short:{i:05d}" for i in range(10_000)]
before = ["cache-1", "cache-2", "cache-3", "cache-4"]
after = before + ["cache-5"]

moved = sum(modulo_owner(k, before) != modulo_owner(k, after) for k in keys)
print(f"Modulo: {moved} of {len(keys)} keys moved ({moved / len(keys):.0%})")

old_ring, new_ring = HashRing(before), HashRing(after)
moved = sum(old_ring.owner(k) != new_ring.owner(k) for k in keys)
print(f"Ring:   {moved} of {len(keys)} keys moved ({moved / len(keys):.0%})")

landed = {new_ring.owner(k) for k in keys if old_ring.owner(k) != new_ring.owner(k)}
print("Moved keys now live on:", sorted(landed))
```

Output:

```text
Modulo: 8006 of 10000 keys moved (80%)
Ring:   2066 of 10000 keys moved (21%)
Moved keys now live on: ['cache-5']
```

Modulo moved 80% of the keys, matching the theory: a key keeps its server only when `hash % 4` and `hash % 5` agree, which happens for 1 in 5 keys. The ring moved about a fifth, close to the ideal 20%, and every moved key went to the new cache. No key was shuffled between the old caches, so their hit rates stay intact.

## When to Use It

Consistent hashing fits when:

- Clients or a proxy route keys to a set of cache or storage nodes that grows and shrinks, as with Memcached client libraries that use the ketama scheme; see [Redis vs Memcached](/handbook/comparisons/redis-vs-memcached/).
- You build a Dynamo-style store that needs replicas placed without a central directory.
- A load balancer must keep the same user or tenant on the same backend most of the time.

It's less useful when:

- **The node count never changes.** Modulo or a fixed slot table is simpler.
- **You need range scans.** Hashing scatters adjacent keys. Range partitioning keeps them together.
- **A central coordinator already exists.** Redis Cluster, for example, uses 16,384 fixed hash slots assigned explicitly to nodes, which gives similar movement with simpler reasoning.

Pitfalls to watch for:

- **Too few virtual nodes.** With one point per node, the load spread can be badly uneven. Measure the distribution with your real node count.
- **Hot keys.** Consistent hashing balances key counts, not traffic. One viral short link still lands on one node; add local caching or key splitting.
- **Different hash functions or node names across clients.** Every client must build an identical ring, or they disagree about owners.

## Summary

Modulo hashing ties every key to the node count, so resizing reshuffles nearly everything. A hash ring ties each key to its neighboring node instead, so adding a node moves only about `1/N` of the keys, and virtual nodes keep the load even.

For our URL shortener, adding a fifth cache now costs a fifth of the cache rather than most of it. If you'd rather avoid ring maintenance with a small cluster, rendezvous hashing gives the same property with less code.

**Related:** [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Redis vs Memcached](/handbook/comparisons/redis-vs-memcached/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Consistency Models](/handbook/concepts/consistency-models/) · [System Design Cheat Sheet](/handbook/cheat-sheets/system-design/)

[Karger et al.: Consistent Hashing and Random Trees](https://doi.org/10.1145/258533.258660) · [DeCandia et al.: Dynamo](https://doi.org/10.1145/1294261.1294281) · [Thaler and Ravishankar: Using Name-Based Mappings to Increase Hit Rates](https://doi.org/10.1109/90.663936) · [Redis Cluster Specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)
