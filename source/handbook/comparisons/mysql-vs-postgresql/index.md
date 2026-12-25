---
title: MySQL vs PostgreSQL
layout: sheet
area: Databases
technologies: [MySQL, PostgreSQL, SQL]
updated: 2026-12-25
choices: ['MySQL', 'PostgreSQL']
criteria: ['Existing InnoDB platform', 'Specialized constraints']
diagramSection: Which One Should You Choose?
description: Compare MySQL and PostgreSQL on concurrency, data types, constraints and operations, then prevent double-booked meeting rooms in each.
---

You book a meeting room from 10:00 to 11:00. A colleague books the same room from 10:15 to 10:45. Both of you get a confirmation email.

Didn't we add a unique key on `(room_id, starts_at)`? We did, but 10:00 and 10:15 are different values. MySQL and PostgreSQL can both store the bookings. They differ in how much of this rule the database can enforce for you. Let's see what each one is, where they differ, and how we'd stop the double booking in both.

## Key Points

- Both are mature open-source relational databases with MVCC. The differences that bite are defaults, data types and how many rules the database can enforce.
- InnoDB defaults to Repeatable Read and PostgreSQL to Read Committed, so the same "read, check, then insert" code can behave differently.
- PostgreSQL has range types, exclusion constraints and, since version 18, `WITHOUT OVERLAPS` keys. In MySQL you usually model such rules as rows and keys.
- Stay on MySQL when your team already runs InnoDB well and the rules fit keys. Pick PostgreSQL when the database should enforce richer rules or you need extensions such as PostGIS.

## What Is MySQL?

[MySQL](https://dev.mysql.com/doc/refman/8.4/en/) is an open-source relational database first released by MySQL AB in 1995, acquired by Sun in 2008 and maintained by Oracle since 2010. Its core model is a SQL server with pluggable storage engines. InnoDB, the default engine since MySQL 5.5, provides transactions, row-level locking, multi-version concurrency control (MVCC) and foreign keys. MySQL is known for simple setup, fast primary-key lookups and mature replication. Oracle now ships long-term support releases such as 8.4 alongside shorter-lived Innovation releases.

## What Is PostgreSQL?

[PostgreSQL](https://www.postgresql.org/about/) grew out of the POSTGRES project at the University of California, Berkeley, started in 1986. SQL support arrived with Postgres95, and the project took its current name in 1996. It's developed by a community rather than a single vendor. Its core model is an extensible object-relational database: you can add data types, operators, index methods and extensions. It also uses MVCC, keeping old row versions until `VACUUM` reclaims them. PostgreSQL 18, released in September 2025, added asynchronous I/O and temporal constraints.

## Key Differences

| Dimension | MySQL (InnoDB) | PostgreSQL |
| --- | --- | --- |
| Concurrency model | MVCC with undo logs; default isolation is Repeatable Read, with gap and next-key locks for locking reads. | MVCC with row versions in the table; default isolation is Read Committed. |
| Data types | Standard SQL types plus `JSON`; index JSON fields through generated columns. | Rich built-in types: ranges, arrays, `jsonb`, network types, plus custom types. |
| Constraints | Primary, unique, foreign key and `CHECK` (enforced since 8.0.16). | All of those plus exclusion constraints and, since 18, `WITHOUT OVERLAPS` keys. |
| Indexing | B-tree, full-text and spatial; functional indexes on expressions. | B-tree, hash, GiST, SP-GiST, GIN and BRIN; partial and expression indexes. |
| Performance and scale | Thread per connection; strong for simple, high-volume OLTP reads and writes. | Process per connection, so pooling (such as PgBouncer) matters; strong planner for complex queries. |
| Replication | Binary log replication, Group Replication and InnoDB Cluster. | Streaming (physical) and logical replication. |
| Ecosystem | Huge hosting footprint; Aurora MySQL, Cloud SQL, Azure Database for MySQL. | Large extension ecosystem (PostGIS, pgvector); Aurora PostgreSQL, Cloud SQL, Azure Database for PostgreSQL. |
| Operations and cost | Tune the InnoDB buffer pool and redo log; existing backup tooling often carries over. | Monitor autovacuum and table bloat; check extension availability on your managed service. |

The isolation row is the one that surprises people moving between the two. The same "read, check, then insert" code can behave differently under each default. If you want a refresher, see [Isolation Levels](/handbook/concepts/isolation-levels/).

## A Practical Scenario

The requirement: **no two bookings for the same room may overlap**, even when two people click **Book** at the same moment.

### MySQL: Turn Time Into Rows

If the calendar only lets you pick 15-minute blocks, store each block as a row. Your 10:00–11:00 booking takes four rows, and a primary key on `(room_id, block_start)` does exactly what we want:

```sql
CREATE TABLE room_block (
  room_id     INT      NOT NULL,
  block_start DATETIME NOT NULL,
  booking_id  BIGINT   NOT NULL,
  PRIMARY KEY (room_id, block_start),
  CHECK (MINUTE(block_start) % 15 = 0 AND SECOND(block_start) = 0)
);

START TRANSACTION;
INSERT INTO room_block (room_id, block_start, booking_id) VALUES
  (7, '2026-12-22 10:00:00', 501), (7, '2026-12-22 10:15:00', 501),
  (7, '2026-12-22 10:30:00', 501), (7, '2026-12-22 10:45:00', 501);
COMMIT;
```

Now your colleague tries 10:15–10:45. The first insert fails with `ERROR 1062 (23000): Duplicate entry '7-2026-12-22 10:15:00' for key 'room_block.PRIMARY'`. One detail that's easy to miss: if a booking from 9:45 succeeds on its first row and fails on the second, roll back the **whole transaction**, or you'll hold a room for a meeting that was never booked.

### PostgreSQL: Store the Interval

What if the meeting starts at 10:07? Rounding to blocks could give the room away before the meeting ends. In PostgreSQL we can store the real interval as a `tstzrange` and let an exclusion constraint compare it with every other booking for that room. The `btree_gist` extension lets the GiST index handle the plain `room_id` column:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE booking (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id integer NOT NULL,
  slot tstzrange NOT NULL CHECK (NOT isempty(slot)),
  EXCLUDE USING gist (room_id WITH =, slot WITH &&)
);

INSERT INTO booking (room_id, slot) VALUES
  (7, '[2026-12-22 10:00+00,2026-12-22 11:00+00)'),
  (7, '[2026-12-22 11:00+00,2026-12-22 11:30+00)');
```

The last line of the table checks two things together: are the room IDs equal (`=`), and do the ranges overlap (`&&`)? Notice the `)` at the end of each range. The first meeting doesn't include 11:00, so the second one can start then. Now try your colleague's booking:

```sql
INSERT INTO booking (room_id, slot) VALUES
  (7, '[2026-12-22 10:15+00,2026-12-22 10:45+00)');
```

PostgreSQL rejects it with `conflicting key value violates exclusion constraint "booking_room_id_slot_excl"` (SQLSTATE `23P01`). Have the application turn that error into a "room already booked" message.

{% image /assets/images/handbook/booking-ranges.svg, width=640px, alt="A 10:00 to 11:00 booking blocks 10:15 to 10:45 but allows 11:00 to 11:30" %}

On PostgreSQL 18 you can express the same rule as a [temporal primary key](https://www.postgresql.org/docs/18/sql-createtable.html): `PRIMARY KEY (room_id, slot WITHOUT OVERLAPS)`. It still needs `btree_gist` for `room_id`, and it rejects the overlap with the same `23P01` error, this time naming the `booking_pkey` constraint. Check that your managed database service allows the extension before relying on either form.

## Which One Should You Choose?

Choose **MySQL** when you already run InnoDB with working backups, replication and on-call knowledge, and your rules fit well into keys and rows, like fixed booking blocks. Choose **PostgreSQL** when the database itself should enforce richer rules (overlapping ranges, partial uniqueness, custom types) or when you expect complex reporting queries and extensions such as PostGIS.

For fixed slots in an existing MySQL application, keep MySQL and use the block table. For arbitrary intervals in a new application, the exclusion constraint is a strong reason to start on PostgreSQL. Either way, run the overlapping bookings from two connections at once, check the calendar query plan and restore a backup before you switch engines.

**Related:** [Database Isolation Levels](/handbook/concepts/isolation-levels/) · [MVCC](/handbook/concepts/mvcc/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [SQL vs NoSQL](/handbook/comparisons/sql-vs-nosql/) · [Database Design Principles](/handbook/best-practices/database-design-principles/) · [SQL Cheat Sheet](/handbook/cheat-sheets/sql/)

[InnoDB isolation](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [PostgreSQL range constraints](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT) · [PostgreSQL CREATE TABLE](https://www.postgresql.org/docs/18/sql-createtable.html)
