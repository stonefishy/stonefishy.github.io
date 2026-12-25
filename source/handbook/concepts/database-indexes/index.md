---
title: "Database Indexes: B-Tree and LSM"
layout: sheet
area: Databases
technologies: [Databases, PostgreSQL, SQL]
updated: 2026-12-25
diagram: btree
diagramAlt: A B-tree root page points to three sorted leaf pages of repository IDs, and each leaf links to the next for range scans.
diagramSection: How It Works
description: Learn how B-tree and LSM-tree indexes find rows, how composite and covering indexes speed up queries, and which structure suits read-heavy or write-heavy workloads.
---

The CI dashboard was fast when the team had a few hundred builds. Now the `builds` table has millions of rows, and the "last 10 builds for this repository" panel takes seconds. The query didn't change; the table grew.

That's when you need an index. We'll look at how the B-tree behind most relational indexes answers lookups and range scans, how LSM trees trade read speed for write speed, and how to confirm with `EXPLAIN` that PostgreSQL uses your index. Our running example is the build history of a CI service.

## Key Points

- An index is a sorted structure mapping column values to row locations, so the database avoids reading the whole table.
- B-trees keep keys sorted in shallow, balanced pages; they serve equality lookups, range scans and `ORDER BY` with few page reads, at the cost of extra work on every write.
- A composite index on `(a, b)` helps queries that filter on `a`, or on `a` and `b`; a covering index lets the database answer from the index alone.
- LSM trees buffer writes in memory and flush sorted, immutable files, which makes writes cheap and reads more expensive; bloom filters and compaction keep reads manageable.

## What Is a Database Index?

A database index is an auxiliary structure that lets the database find rows by the value of one or more columns without scanning the table. It's the same idea as the index at the back of a book: sorted terms with page numbers.

Without an index, `WHERE repo_id = 42` forces a **sequential scan**: read every row, keep the matches. With an index on `repo_id`, the database searches the index and then fetches only the matching rows.

Two structures dominate. The **B-tree**, published by Bayer and McCreight in 1972, is the default index in PostgreSQL, MySQL InnoDB, SQL Server and Oracle. The **log-structured merge tree (LSM tree)**, described by O'Neil and colleagues in 1996, underpins RocksDB, LevelDB, Cassandra and many other write-heavy stores.

## Why Do We Need It?

A sequential scan costs time proportional to the table's size: fine for a thousand builds, painful for fifty million. An index lookup costs roughly the depth of the tree, which grows very slowly.

Indexes aren't free. Every write must update each index, and each index uses disk and memory. The goal is to speed up the queries that matter without slowing writes too much.

## How It Works

### B-trees

The diagram above shows a small B-tree on `repo_id`. Each box is a **page**, a fixed-size block (8 kB by default in PostgreSQL). The root page holds separator keys, `250` and `400`, that say which child to follow. Leaf pages hold sorted keys and pointers to table rows. Real pages hold hundreds of keys, so even huge tables need only a few levels.

A lookup for `repo_id = 42` reads the root, follows the left pointer and reads one leaf. A range query such as `repo_id BETWEEN 240 AND 260` finds the first key and then walks the leaf links, the arrows in the diagram, in sorted order. That's why a B-tree can return rows already sorted for `ORDER BY`, or scan backwards for `DESC`.

When an insert fills a page, the page splits and pushes a separator key up to the parent, so every leaf stays the same distance from the root.

### Composite and covering indexes

A **composite index** on `(repo_id, started_at)` sorts by `repo_id` first, then by `started_at` within each repository. It serves:

- `WHERE repo_id = 42`
- `WHERE repo_id = 42 ORDER BY started_at DESC`
- `WHERE repo_id = 42 AND started_at > '2026-03-01'`

It's much less useful for `WHERE started_at > ...` alone, because matching rows are spread across every repository. This is the "leftmost prefix" rule. PostgreSQL 18 added [skip scan](https://www.postgresql.org/docs/18/release-18.html) for multicolumn B-trees, which helps in some of these cases, but column order still matters.

A **covering index** contains every column the query needs. PostgreSQL's `INCLUDE` clause adds non-key columns to the leaves, so an **index-only scan** can answer without visiting the table.

### LSM trees

An LSM tree is built for write-heavy workloads:

1. A write goes to a write-ahead log for durability and into an in-memory sorted structure, the **memtable**.
2. When the memtable is full, it's flushed to disk as an immutable, sorted file, an **SSTable**.
3. Background **compaction** merges SSTables, discards overwritten and deleted values, and keeps the number of files under control.

Writes are sequential and never modify files in place, which makes them fast. Reads pay for it: a key might be in the memtable or in any SSTable. Each SSTable therefore keeps a **bloom filter**, a compact structure that says "definitely not here" or "maybe here", so most files can be skipped.

| Property | B-tree | LSM tree |
| --- | --- | --- |
| Writes | Update pages in place; random I/O | Append and flush; mostly sequential I/O |
| Point reads | Predictable, a few page reads | May check several levels; bloom filters help |
| Range scans | Excellent, walk sorted leaves | Good, but merges several sorted files |
| Background work | Page splits, vacuum or purge | Compaction, which can cause latency spikes |
| Typical systems | PostgreSQL, MySQL InnoDB | RocksDB, Cassandra, LevelDB |

## Example

Let's index the build history. Save this as `builds.sql` and run `psql -f builds.sql` against a scratch PostgreSQL database.

```sql
CREATE TABLE builds (
  id          bigserial PRIMARY KEY,
  repo_id     int         NOT NULL,
  status      text        NOT NULL,
  started_at  timestamptz NOT NULL,
  duration_ms int         NOT NULL
);

INSERT INTO builds (repo_id, status, started_at, duration_ms)
SELECT g % 500,
       CASE WHEN g % 10 = 0 THEN 'failed' ELSE 'passed' END,
       timestamptz '2026-01-01' + g * interval '1 minute',
       60000 + g % 240000
FROM generate_series(1, 200000) AS g;
ANALYZE builds;

EXPLAIN (COSTS OFF)
SELECT started_at, status FROM builds
WHERE repo_id = 42 ORDER BY started_at DESC LIMIT 10;

CREATE INDEX builds_repo_started ON builds (repo_id, started_at);

EXPLAIN (COSTS OFF)
SELECT started_at, status FROM builds
WHERE repo_id = 42 ORDER BY started_at DESC LIMIT 10;

CREATE INDEX builds_repo_started_cov ON builds (repo_id, started_at) INCLUDE (status);
VACUUM ANALYZE builds;

EXPLAIN (COSTS OFF)
SELECT started_at, status FROM builds
WHERE repo_id = 42 ORDER BY started_at DESC LIMIT 10;
```

On PostgreSQL 17 the three plans were:

```text
 Limit
   ->  Sort
         Sort Key: started_at DESC
         ->  Seq Scan on builds
               Filter: (repo_id = 42)

 Limit
   ->  Index Scan Backward using builds_repo_started on builds
         Index Cond: (repo_id = 42)

 Limit
   ->  Index Only Scan Backward using builds_repo_started_cov on builds
         Index Cond: (repo_id = 42)
```

Without an index, PostgreSQL reads all 200,000 rows, filters and sorts. With the composite index, it jumps to `repo_id = 42` and walks the leaves backwards, already in `started_at DESC` order, stopping after ten rows. The covering index keeps `status` in the leaves, so the table isn't touched; `VACUUM` matters because index-only scans rely on the visibility map.

A one-hour `started_at` range without `repo_id` still got a sequential scan on PostgreSQL 17: the leftmost prefix rule in action. Plans vary with version and statistics, so check yours with `EXPLAIN ANALYZE`.

## When to Use It

Add an index when a frequent or latency-sensitive query filters, joins or sorts on a column and reads a small fraction of the table.

- **Index** foreign keys used in joins, columns in frequent `WHERE` clauses, and `ORDER BY ... LIMIT` patterns like our dashboard.
- **Skip** indexes on tiny tables, on columns where most rows match, and on write-heavy tables that are rarely queried.
- **Prefer an LSM-based store** when the workload is dominated by inserts, such as event logs or metrics, and reads are mostly by key or recent time ranges.

Pitfalls to watch for:

- **Wrong column order.** Put equality columns first, then range or sort columns.
- **Functions on indexed columns.** `WHERE date(started_at) = ...` can't use a plain index on `started_at`; use a range or an expression index.
- **Too many indexes.** Each one slows writes. Drop indexes that `pg_stat_user_indexes` shows are never scanned.
- **Testing on toy data.** On a small table the planner rightly prefers a sequential scan.

## Summary

An index is a sorted structure that lets the database find rows without scanning the table. B-trees serve lookups, ranges and sorted output with a few page reads and are the default in relational databases. LSM trees make writes cheap by buffering and merging sorted files, and pay for it with compaction and more work per read.

For our CI dashboard, one composite index on `(repo_id, started_at)` turned a full scan and sort into a short backward walk through the index.

**Related:** [MVCC](/handbook/concepts/mvcc/) · [Database Isolation Levels](/handbook/concepts/isolation-levels/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Database Design Principles](/handbook/best-practices/database-design-principles/) · [SQL Cheat Sheet](/handbook/cheat-sheets/sql/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/)

[PostgreSQL: Indexes](https://www.postgresql.org/docs/current/indexes.html) · [PostgreSQL: Index-Only Scans and Covering Indexes](https://www.postgresql.org/docs/current/indexes-index-only-scans.html) · [O'Neil et al.: The Log-Structured Merge-Tree](https://doi.org/10.1007/s002360050048) · [Bayer and McCreight: Organization and Maintenance of Large Ordered Indices](https://doi.org/10.1007/BF00288683)
