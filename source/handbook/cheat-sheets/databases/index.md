---
title: Databases
layout: sheet
technologies: [Databases, PostgreSQL, MySQL]
area: Databases
updated: 2026-12-25
description: Review database types, indexes, transactions, isolation levels, locking, replication, sharding and backups, with the pairs that are easy to confuse.
---

Why is a query slow even though the column has an index? What actually happens when two transactions update the same row? This sheet covers how databases store, protect and scale data. The [SQL cheat sheet](/handbook/cheat-sheets/sql/) covers the query language itself.

## Database Types

| Type | Data model | Examples | Good for |
| --- | --- | --- | --- |
| Relational | Tables with a fixed schema, joins and transactions. | PostgreSQL, MySQL, SQL Server, Oracle | Business data with relationships and strong consistency. |
| Document | JSON-like documents with flexible fields. | MongoDB, Couchbase, Firestore | Aggregates read and written together, evolving schemas. |
| Key-value | A value looked up by a key. | Redis, DynamoDB, etcd | Caches, sessions, very high throughput by key. |
| Wide-column | Rows with many sparse columns, partitioned by key. | Cassandra, HBase, Bigtable | Huge write volumes and time-ordered data. |
| Graph | Nodes and edges with properties. | Neo4j, Neptune | Relationship-heavy queries such as recommendations and fraud rings. |
| Time-series | Timestamped measurements with retention and downsampling. | TimescaleDB, InfluxDB, Prometheus | Metrics, IoT and monitoring data. |
| Search engine | Inverted indexes for full-text search. | Elasticsearch, OpenSearch | Text search, log analytics and faceted filtering. |
| Columnar (OLAP) | Stores each column together for fast scans and aggregation. | Redshift, BigQuery, ClickHouse, Snowflake | Analytics over billions of rows. |
| Vector | Embeddings with approximate nearest-neighbour search. | pgvector, Pinecone, Milvus | Semantic search and RAG. See [Vector Database](/handbook/concepts/vector-database/). |
| Distributed SQL | Relational and transactional, but horizontally scalable. | Spanner, CockroachDB, TiDB, YugabyteDB | Global relational data that outgrows one primary. |

## Storage Engines

| Concept | What it is | Key points |
| --- | --- | --- |
| Page | Fixed-size block (8 KB in PostgreSQL, 16 KB in InnoDB) that the database reads and writes. | I/O is counted in pages, not rows. |
| Buffer pool / shared buffers | In-memory cache of pages. | A high hit ratio means most reads avoid disk. |
| Write-ahead log (WAL / redo log) | Changes are appended to a log before data pages are updated. | Gives durability and crash recovery; also feeds replication and CDC. |
| B-tree engine | Updates pages in place; balanced tree indexes. | Fast reads and range scans. Used by PostgreSQL and InnoDB. |
| LSM tree | Buffers writes in memory, flushes sorted files, then compacts them. | Very fast writes, extra read and compaction cost. Used by RocksDB, Cassandra and many key-value stores. |
| Row store vs column store | Stores whole rows together, or each column together. | Row stores suit OLTP; column stores suit OLAP. |
| MVCC | Multi-version concurrency control: writers create new row versions; readers see a snapshot. | Readers don't block writers. Old versions need cleanup (PostgreSQL `VACUUM`, InnoDB purge). |

## Indexes

| Index type | What it is | When to use it |
| --- | --- | --- |
| B-tree | Sorted, balanced tree; the default index. | Equality, ranges, sorting and prefix `LIKE 'abc%'`. |
| Hash | Hash table on the key. | Equality only. |
| Composite | Index on several columns, such as `(customer_id, created_at)`. | Follows the leftmost-prefix rule: helps `customer_id` alone, not `created_at` alone. Put equality columns first. |
| Covering | Contains every column a query needs (`INCLUDE` in PostgreSQL). | Enables index-only scans without reading the table. |
| Clustered | The table itself is stored in index order. | InnoDB clusters by primary key; random UUID keys cause page splits. |
| Secondary | Any index other than the clustered one. | In InnoDB it stores the primary key, so lookups go through two trees. |
| Unique | Rejects duplicate values. | Enforces rules such as one account per email. |
| Partial | Indexes only rows matching a condition. | `WHERE status = 'active'` on a mostly inactive table. |
| Expression | Indexes the result of an expression. | `LOWER(email)` for case-insensitive lookups. |
| GIN / inverted | Maps each element to the rows that contain it. | Full-text search, JSONB and arrays. |
| GiST, SP-GiST, BRIN | Spatial and range indexes; BRIN stores block summaries. | Geospatial data; BRIN for huge append-only tables ordered by time. |

**Why an index isn't used:** low selectivity (a full scan is cheaper), a function or implicit type cast on the column, a leading wildcard (`LIKE '%abc'`), a composite index whose first column isn't filtered, stale statistics, or `OR` across different columns. Check with `EXPLAIN ANALYZE`.

**Cost of indexes:** every insert, update and delete must also update each index, and indexes use memory and disk. Index for your real queries, not every column.

## Transactions and Isolation

| Property | Meaning |
| --- | --- |
| Atomicity | All statements in a transaction succeed, or none do. |
| Consistency | Each transaction moves the database from one valid state to another, respecting constraints. |
| Isolation | Concurrent transactions don't see each other's partial work, to the degree the isolation level promises. |
| Durability | A committed transaction survives a crash, thanks to the WAL. |

| Anomaly | What happens |
| --- | --- |
| Dirty read | Reading another transaction's uncommitted change. |
| Non-repeatable read | Reading the same row twice and getting different values. |
| Phantom read | Running the same query twice and getting a different set of rows. |
| Lost update | Two transactions read, modify and write the same row; one change is overwritten. |
| Write skew | Two transactions read overlapping data and write different rows, together breaking a rule, such as both on-call doctors going off duty. |

| Isolation level | Prevents | Notes |
| --- | --- | --- |
| Read uncommitted | Nothing guaranteed | PostgreSQL treats it as read committed. |
| Read committed | Dirty reads | Default in PostgreSQL, SQL Server and Oracle. |
| Repeatable read | Dirty and non-repeatable reads | Default in MySQL InnoDB. PostgreSQL's snapshot implementation also prevents phantoms. |
| Serializable | All of the above, including write skew | Transactions may fail with serialization errors; retry them. |

See [Database Isolation Levels](/handbook/concepts/isolation-levels/) and [ACID vs BASE](/handbook/concepts/acid-vs-base/) for worked examples.

## Locking and Concurrency

| Concept | What it is | Key points |
| --- | --- | --- |
| Shared (S) lock | Allows other readers, blocks writers. | |
| Exclusive (X) lock | Blocks other locking readers and all writers. | Taken by `UPDATE` and `DELETE`. |
| Row vs table lock | Locks one row, or the whole table. | DDL such as `ALTER TABLE` may need a table lock; plan migrations carefully. |
| `SELECT ... FOR UPDATE` | Locks the selected rows until commit. | Pessimistic locking for read-modify-write. |
| `SKIP LOCKED` | Skips rows already locked. | Builds a simple job queue on a table. |
| Gap and next-key locks | InnoDB locks the gaps between index records. | Prevent phantoms in repeatable read; can cause surprising blocking. |
| Pessimistic locking | Lock first, then change. | Suits high contention and short transactions. |
| Optimistic locking | Check a version column on update: `WHERE id = ? AND version = ?`. | No locks held; retry on conflict. Suits low contention. |
| Deadlock | Two transactions each wait for a lock the other holds. | The database aborts one. Lock rows in a consistent order and keep transactions short. |
| Advisory lock | Application-defined lock managed by the database. | Ensures only one instance runs a scheduled job. |

## Replication

| Concept | What it is | Key points |
| --- | --- | --- |
| Primary-replica (leader-follower) | One node accepts writes; replicas copy its log. | Scales reads and provides failover. |
| Synchronous replication | Commit waits for a replica to confirm. | No data loss on failover, but higher latency. |
| Asynchronous replication | Commit returns before replicas apply the change. | Fast, but a failover can lose recent writes. |
| Replication lag | The delay before a replica sees a write. | Users may not see their own update; read your own writes from the primary. |
| Physical vs logical replication | Copies WAL bytes, or copies row changes. | Logical allows different versions, subsets of tables and CDC. |
| Multi-primary | Several nodes accept writes. | Needs conflict resolution, such as last-writer-wins. |
| Leaderless with quorums | Any replica accepts writes; reads and writes use quorums. | With N replicas, `W + R > N` makes reads overlap the latest write. Used by Cassandra-style systems. |
| Failover | Promoting a replica when the primary fails. | Beware split brain: two nodes both acting as primary. |

## Scaling and Partitioning

| Technique | What it is | Key points |
| --- | --- | --- |
| Vertical scaling | A bigger machine. | Simple, but has a ceiling and a single point of failure. |
| Read replicas | Send reads to replicas. | Doesn't help write throughput. |
| Connection pooling | Reuse a small set of database connections. | PgBouncer, RDS Proxy or HikariCP. Each PostgreSQL connection is a separate process. |
| Caching | Keep hot data in memory in front of the database. | See the [Redis cheat sheet](/handbook/cheat-sheets/redis/). |
| Partitioning | Splits one table into parts inside one database. | By range (date), list (region) or hash. Old partitions can be dropped instantly. |
| Sharding | Splits data across several databases by a shard key. | Choose a key with even distribution that most queries include. Cross-shard joins and transactions are hard. |
| Range vs hash sharding | Contiguous key ranges, or a hash of the key. | Range allows range scans but risks hot spots; hash spreads load but scatters ranges. |
| Consistent hashing | Maps keys and nodes onto a ring. | Adding a node moves only a fraction of keys. |
| CQRS | Separate models or stores for writes and reads. | See [CQRS](/handbook/concepts/cqrs/). |

## Backup and Recovery

| Concept | What it is | Key points |
| --- | --- | --- |
| Logical backup | SQL or data export, such as `pg_dump` or `mysqldump`. | Portable and selective; slow for large databases. |
| Physical backup | Copy of data files, such as `pg_basebackup` or storage snapshots. | Fast to restore a whole instance. |
| Point-in-time recovery (PITR) | Base backup plus archived WAL replayed up to a chosen moment. | Recovers from "someone dropped a table at 14:03". |
| RPO and RTO | How much data you can lose, and how long recovery can take. | See [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/). |
| Restore testing | Regularly restoring a backup to prove it works. | A backup you've never restored is unproven. |

## Schema Design

| Concept | What it is |
| --- | --- |
| First normal form (1NF) | Atomic values; no repeating groups. |
| Second normal form (2NF) | 1NF, and every non-key column depends on the whole key. |
| Third normal form (3NF) | 2NF, and no column depends on another non-key column. |
| Denormalization | Deliberately duplicating data to avoid joins on hot read paths. |
| Surrogate vs natural key | A generated ID, or a real-world identifier such as an email. Surrogate keys don't change when business data does. |
| UUID vs sequence | Globally unique without coordination, or compact and ordered. UUIDv7 is time-ordered and avoids random index inserts. |
| Soft delete | Marking rows as deleted instead of removing them. Every query must filter them out. |

[Database Design Principles](/handbook/best-practices/database-design-principles/) expands on these rules.

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| OLTP / OLAP | Many small, concurrent transactions; few large analytical scans. |
| Clustered / non-clustered index | The table data itself in index order; a separate structure pointing to rows. |
| Partitioning / sharding | Split inside one database; split across several servers. |
| Replication / sharding | Copies the same data for availability and reads; divides different data for write scale. |
| Synchronous / asynchronous replication | No loss but slower commits; fast commits with possible loss on failover. |
| Optimistic / pessimistic locking | Detect conflicts at write time; prevent them by locking first. |
| Repeatable read / serializable | Stable reads of rows you've seen; transactions behave as if run one after another. |
| Isolation (ACID) / consistency (CAP) | How concurrent transactions see each other; whether every node returns the latest write. See [CAP Theorem](/handbook/concepts/cap-theorem/). |
| ACID / BASE | Strong transactional guarantees; basically available, soft state, eventually consistent. |
| B-tree / LSM tree | Read-optimized, updates in place; write-optimized, appends and compacts. |
| Index scan / index-only scan / sequential scan | Index then table; index alone; whole table. |
| Logical / physical backup | Portable export of data; fast copy of data files. |
| MySQL / PostgreSQL | See [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/). |
