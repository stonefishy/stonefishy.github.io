---
title: Sharding and Partitioning
layout: sheet
area: Databases
technologies: [Databases, PostgreSQL, Distributed Systems]
updated: 2026-12-25
diagram: sharding
diagramAlt: A router hashes each meter_id and sends the reading to one of three database shards.
diagramSection: How It Works
description: Learn how partitioning splits a table inside one database, how sharding spreads data across servers, and how shard keys, hot spots and resharding shape the design.
---

Your `readings` table has grown to billions of rows. Vacuum runs for hours, the nightly delete of old data drags on, and the primary's disk and write throughput are close to their limits.

Someone suggests partitioning, someone else says sharding. They're related but solve different problems. Let's look at both through one running example: an electricity utility that collects a reading from every smart meter every 15 minutes.

## Key Points

- **Partitioning** splits one logical table into smaller pieces. **Table partitioning** keeps those pieces inside one database server; **sharding** puts them on different servers.
- The **shard key** decides where each row lives. It should spread load evenly and appear in most queries.
- **Range**, **hash** and **directory** strategies trade query locality against even distribution and flexibility.
- Queries and transactions that span shards are slower and harder to keep correct, so design the key around your main access paths.
- Plan **resharding** from day one; naive `hash % N` moves most rows when N changes.

## What Is Sharding and Partitioning?

Partitioning means dividing a dataset into disjoint subsets, so each row belongs to exactly one partition. There are two directions:

- **Vertical partitioning** splits columns. You might move a large `firmware_log` column out of the `meters` table into its own table, so the hot columns fit in fewer pages.
- **Horizontal partitioning** splits rows. Readings from January go in one partition and February in another, but every partition has the same columns.

**Table partitioning** is horizontal partitioning inside one database. [PostgreSQL's declarative partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html), for example, supports range, list and hash partitions behind a single parent table. The planner can skip partitions that can't match a query, and you can remove a whole month by detaching or dropping its partition instead of running a slow `DELETE`.

**Sharding** is horizontal partitioning across database servers. Each shard is a separate database with its own CPU, memory, disk and failure domain. Something above the shards, such as a router, a driver library or the database itself, has to know which shard holds which rows.

Both solve a size problem: partitioning keeps a large table manageable on one machine, and sharding helps when one machine can no longer hold the data or absorb the writes.

## Why Do We Need It?

A single database server has hard ceilings: disk capacity, write throughput, memory for the working set, and connections. Read replicas help with reads, but every write still lands on the primary.

Our utility has two different pains. Retention is the first: dropping readings older than three years should be cheap. Table partitioning by month fixes that without any new servers. The second is write volume. When the meter fleet grows past what one primary can ingest, only sharding helps, because it multiplies the number of machines accepting writes.

So start with table partitioning when the issue is maintenance, and move to sharding when the issue is capacity.

## How It Works

The diagram above shows the sharded setup. Every reading carries a `meter_id`, the router hashes it, and the result picks one of three shards. All readings for one meter end up on the same shard, so "show the last week for meter 42" touches one server.

### Choosing a Shard Key

A good shard key has three properties:

1. **High cardinality**, so data can be split finely. `meter_id` has millions of values; `region` has five.
2. **Even load**. No single key value should attract a large share of reads or writes.
3. **Present in hot queries**, so most requests go to one shard instead of all of them.

### Strategies

| Strategy | How a row is placed | Good at | Watch out for |
| --- | --- | --- | --- |
| Range | Contiguous key ranges per shard | Range scans, time-based retention | Hot spots on the newest range |
| Hash | `hash(key)` decides the shard | Even spread of writes | Range scans hit every shard |
| Directory | A lookup table maps key to shard | Moving single tenants, uneven sizes | The directory is a critical dependency |

[MongoDB](https://www.mongodb.com/docs/manual/sharding/) supports ranged and hashed shard keys. [Vitess](https://vitess.io/docs/reference/features/sharding/) uses "vindexes", which can be hash functions or lookup tables.

### Hot Spots

A hot spot is a shard that receives far more traffic than the others. Range-sharding readings by timestamp is the classic mistake: every new reading belongs to "now", so one shard takes all the writes while the rest sit idle. Monotonically increasing IDs cause the same problem. One huge customer on a tenant key is the hash-sharding version.

### Resharding

Eventually you add shards. With `hash(key) % N`, changing N reassigns most keys, which means copying most of your data. Systems avoid this with [consistent hashing](/handbook/concepts/consistent-hashing/), with many small virtual partitions that move between servers as whole units, or with a directory that can move keys one at a time.

### Cross-Shard Queries and Transactions

A query that doesn't include the shard key, such as "all meters in district 3", has to scatter to every shard and gather the results. Fine for a nightly report, not for a request path. Writes that touch two shards need a [distributed transaction](/handbook/concepts/distributed-transactions/), such as two-phase commit or a saga, or a design that avoids them.

## Example

This Python 3 script compares range and hash placement for 10,000 meters, measures resharding cost and runs a scatter-gather query. Save it as `sharding.py` and run `python sharding.py`.

```python
import zlib
from collections import Counter

METERS = [f"meter-{n:05d}" for n in range(10_000)]


def hash_shard(meter_id, shards):
    return zlib.crc32(meter_id.encode()) % shards


def range_shard(meter_id, bounds):
    number = int(meter_id.split("-")[1])
    for shard, upper in enumerate(bounds):
        if number < upper:
            return shard
    return len(bounds)


# Range strategy: the newest meters (installed this year) all live on shard 3.
bounds = [2_500, 5_000, 7_500]
new_meters = METERS[9_000:]
print("Range, readings from new meters:", dict(sorted(Counter(range_shard(m, bounds) for m in new_meters).items())))
print("Hash,  readings from new meters:", dict(sorted(Counter(hash_shard(m, 4) for m in new_meters).items())))

# Resharding with modulo: how many meters change shard going from 4 to 5 shards?
moved = sum(hash_shard(m, 4) != hash_shard(m, 5) for m in METERS)
print(f"Modulo 4 -> 5 shards: {moved / len(METERS):.0%} of meters move")

# A query without the shard key must ask every shard (scatter-gather).
shards = {s: [] for s in range(4)}
for m in METERS:
    shards[hash_shard(m, 4)].append({"meter": m, "district": int(m.split("-")[1]) % 7})
hits = [r for rows in shards.values() for r in rows if r["district"] == 3]
print(f"District 3 query touched {len(shards)} shards, found {len(hits)} meters")
```

Output:

```text
Range, readings from new meters: {3: 1000}
Hash,  readings from new meters: {0: 250, 1: 250, 2: 250, 3: 250}
Modulo 4 -> 5 shards: 80% of meters move
District 3 query touched 4 shards, found 1429 meters
```

Range sharding sends every new meter to one shard, a hot spot; hashing spreads them evenly. Plain modulo moves 80% of the meters when a fifth shard arrives, and the district query can't be routed, so it asks every shard.

## When to Use It

Use table partitioning when a single table is hard to maintain: time-based retention, huge indexes, or queries that naturally filter on one column. It's cheap and mostly invisible to applications.

Use sharding when one primary can't hold the data or the write rate, and when most requests can be answered by one shard. Multi-tenant SaaS, per-user data and per-device telemetry fit well.

Avoid sharding when the data still fits on one tuned server, when most queries join across entities with no common key, or when you need frequent multi-row transactions across arbitrary keys.

Checklist before you shard:

| Question | Why it matters |
| --- | --- |
| Which key appears in nearly every hot query? | That's your shard key candidate. |
| Can any single key value become huge or busy? | Predicts hot spots. |
| How will you add shards later? | Avoids a full data reshuffle. |
| Which operations must span shards? | They need scatter-gather or distributed transactions. |

Common pitfalls:

- **Sharding by time or a sequence** and creating a permanent write hot spot.
- **Choosing a low-cardinality key** that can't be split further.
- **Forgetting unique constraints and foreign keys**, which usually only hold within a shard.

## Summary

Partitioning splits a table into pieces. Inside one database it makes maintenance and pruning cheaper; across servers, as sharding, it multiplies write and storage capacity at the cost of routing, resharding and cross-shard work.

For our meter readings, monthly table partitions handle retention, and hash sharding by `meter_id` handles fleet growth while keeping each meter's history on one shard.

**Related:** [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [Database Indexes](/handbook/concepts/database-indexes/) · [CAP Theorem](/handbook/concepts/cap-theorem/) · [Database Design Principles](/handbook/best-practices/database-design-principles/) · [System Design Cheat Sheet](/handbook/cheat-sheets/system-design/)

[PostgreSQL: Table Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html) · [MongoDB: Sharding](https://www.mongodb.com/docs/manual/sharding/) · [Vitess: Sharding](https://vitess.io/docs/reference/features/sharding/)
