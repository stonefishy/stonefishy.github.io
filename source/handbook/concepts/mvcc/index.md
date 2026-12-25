---
title: MVCC
layout: sheet
area: Databases
technologies: [Databases, PostgreSQL, MySQL, SQL]
updated: 2026-12-25
diagram: mvcc
diagramAlt: A stock row has two versions, quantity 40 and quantity 37; a reader's snapshot still sees 40 while the writer that picked three bolts created the 37 version.
diagramSection: How It Works
description: Learn how multi-version concurrency control keeps several versions of a row, how PostgreSQL and InnoDB decide which version a transaction sees, and why readers don't block writers.
---

A long stock report is running against the warehouse database while pickers scan items out of bins. Neither side freezes the other, and the report's totals still add up. How can both work on the same rows without waiting?

The answer in PostgreSQL, MySQL InnoDB, Oracle and most modern databases is MVCC. We'll see what it is, how PostgreSQL and InnoDB implement it, and what happens when two transactions update the same row. Our running example is a warehouse `stock` table that tracks how many of each part sit in each bin.

## Key Points

- MVCC keeps several versions of a row; an update creates a new version instead of overwriting the old one in place.
- Each transaction or statement reads from a **snapshot**, and visibility rules pick the one version that was committed as of that snapshot.
- Readers never wait for writers and writers never wait for readers; two writers on the same row still conflict.
- Old versions must be cleaned up: `VACUUM` in PostgreSQL, the purge of undo logs in InnoDB. Long-running transactions delay that cleanup.

## What Is MVCC?

Multi-version concurrency control (MVCC) is a concurrency control method in which the database keeps multiple versions of each row and gives every transaction a consistent snapshot of the data, instead of locking rows against concurrent readers. The idea goes back to David Reed's 1978 MIT thesis and was formalized in Bernstein and Goodman's work on multiversion concurrency control in the early 1980s.

It solves a basic conflict. With plain locking, a reader waits for an uncommitted writer, and a writer waits for readers to release shared locks. Under MVCC, the reader looks at an older committed version instead. In the words of the [PostgreSQL documentation](https://www.postgresql.org/docs/current/mvcc-intro.html), each statement sees a snapshot of data as it was some time ago.

## Why Do We Need It?

Most workloads mix short writes with reads that touch many rows. A picker's update to bin `A-14` takes milliseconds; the end-of-day stock report scans every bin. With lock-based reads, the report would either block pickers throughout or see a mix of before and after values.

MVCC gives you both: the report sees one point in time, and pickers keep working. It also makes [isolation levels](/handbook/concepts/isolation-levels/) such as Repeatable Read cheap to provide.

## How It Works

The diagram above shows one row in two versions. The stock row for part `BOLT-M8` held quantity `40`. A picker's transaction, the writer, took three bolts and created a new version with `37`. A report that started earlier still reads `40` from its snapshot. Both versions exist at the same time until no transaction needs the old one.

### Snapshots and visibility

A snapshot records which transactions had committed when it was taken. A read returns the newest version whose creating transaction is committed and visible to the snapshot, and whose deleting transaction, if any, isn't.

In PostgreSQL, Read Committed takes a new snapshot for every statement, so two `SELECT`s in one transaction can see different values. Repeatable Read takes one snapshot at the first statement and keeps it.

### PostgreSQL: versions in the table

PostgreSQL stores every version as a separate tuple in the table itself. Each tuple carries two hidden system columns:

- `xmin`: the ID of the transaction that created this version.
- `xmax`: the ID of the transaction that deleted or replaced it, or `0` if none has.

An `UPDATE` writes a new tuple and sets `xmax` on the old one. Old tuples that no snapshot can see anymore are **dead**, and [`VACUUM`](https://www.postgresql.org/docs/current/routine-vacuuming.html), usually run by autovacuum, reclaims their space. VACUUM also freezes old transaction IDs to prevent transaction ID wraparound.

### InnoDB: latest version plus undo log

MySQL's InnoDB keeps only the newest version in the table's clustered index. Each row has hidden fields for the ID of the last transaction that modified it and a roll pointer into the **undo log**. When a transaction needs an older version, InnoDB follows the roll pointer and rebuilds it from undo records. A background **purge** thread discards undo records once no read view needs them. See the [MySQL documentation on InnoDB multi-versioning](https://dev.mysql.com/doc/refman/8.4/en/innodb-multi-versioning.html).

| Aspect | PostgreSQL | MySQL InnoDB |
| --- | --- | --- |
| Where old versions live | In the table, as dead tuples | In undo logs |
| Version metadata | `xmin`, `xmax` per tuple | Transaction ID and roll pointer per row |
| Cleanup | `VACUUM` / autovacuum | Purge thread |
| Cost of a long transaction | Table and index bloat | Growing undo history |

### Write conflicts

Two writers still can't change the same row at once: the second waits for the first one's row lock. Then, in PostgreSQL's Read Committed, the waiting update re-checks its `WHERE` clause against the newly committed version and proceeds. In Repeatable Read, it fails with a serialization error, because its snapshot is out of date.

## Example

This script runs two PostgreSQL sessions against our `stock` table: a Repeatable Read report (session A) and a picker (session B). Save it as `mvcc.sh` and run it with `bash mvcc.sh` on a machine where `psql` can connect to a scratch database as `postgres`, for example inside a `postgres` Docker container.

```bash
#!/bin/bash
psql -U postgres -q -c "CREATE TABLE stock (sku text PRIMARY KEY, bin text, qty int);
                        INSERT INTO stock VALUES ('BOLT-M8', 'A-14', 40);"
echo "== initial row versions"
psql -U postgres -c "SELECT ctid, xmin, xmax, sku, qty FROM stock;"

( psql -U postgres <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT 'A first read' AS step, qty FROM stock WHERE sku = 'BOLT-M8';
SELECT pg_sleep(3);
SELECT 'A second read' AS step, qty FROM stock WHERE sku = 'BOLT-M8';
UPDATE stock SET qty = qty - 5 WHERE sku = 'BOLT-M8';
ROLLBACK;
SQL
) > a.out 2>&1 &

sleep 1
echo "== B picks 3 bolts while A is reading"
psql -U postgres -c "UPDATE stock SET qty = qty - 3 WHERE sku = 'BOLT-M8';"
psql -U postgres -c "SELECT ctid, xmin, xmax, sku, qty FROM stock;"
wait
echo "== session A output"
cat a.out
```

On PostgreSQL 17 we got the following (trimmed; your transaction IDs will differ):

```text
== initial row versions
 ctid  | xmin | xmax |   sku   | qty
-------+------+------+---------+-----
 (0,1) |  749 |    0 | BOLT-M8 |  40

== B picks 3 bolts while A is reading
UPDATE 1
 ctid  | xmin | xmax |   sku   | qty
-------+------+------+---------+-----
 (0,2) |  750 |    0 | BOLT-M8 |  37

== session A output
     step     | qty
--------------+-----
 A first read |  40

     step      | qty
---------------+-----
 A second read |  40

ERROR:  could not serialize access due to concurrent update
```

Notice three things. B's update returned immediately even though A was reading the same row: readers don't block writers. The row moved from `ctid (0,1)` to `(0,2)` with a new `xmin`, because the update wrote a new tuple; the old one still exists for A's snapshot. And A kept reading `40` after B committed `37`; when A tried to update from its stale snapshot, PostgreSQL refused rather than lose B's change, so the application should retry A.

InnoDB differs here: under its default Repeatable Read, `SELECT` reads the snapshot but `UPDATE` reads the latest committed version, so A's update would apply to `37`.

## When to Use It

Your database already uses MVCC; what you choose is how to work with it.

| Situation | Recommendation |
| --- | --- |
| Reports that must add up | Run them in one Repeatable Read transaction for a consistent snapshot |
| Read-modify-write on hot rows | Use `UPDATE ... SET qty = qty - 3`, `SELECT ... FOR UPDATE`, or retry on serialization errors |
| Heavy update workloads in PostgreSQL | Tune autovacuum and monitor dead tuples in `pg_stat_user_tables` |
| Invariants across rows | Use Serializable isolation or explicit locks; snapshots alone allow write skew |

Pitfalls to watch for:

- **Long-running or idle transactions.** An open snapshot keeps newer dead versions alive: bloat in PostgreSQL, undo growth in InnoDB. Set `idle_in_transaction_session_timeout`.
- **Assuming snapshot means serializable.** Snapshots still allow write skew.
- **Ignoring serialization errors.** Retry the whole transaction.

## Summary

MVCC keeps multiple versions of each row and lets each transaction read from a snapshot, so readers and writers don't block each other. PostgreSQL stores versions in the table with `xmin` and `xmax` and cleans them with `VACUUM`; InnoDB keeps the latest version in place and rebuilds older ones from undo logs.

In our warehouse, the stock report saw a steady `40` while the picker committed `37`, and PostgreSQL stopped the report's stale update instead of losing the pick.

**Related:** [Database Isolation Levels](/handbook/concepts/isolation-levels/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [Database Indexes: B-Tree and LSM](/handbook/concepts/database-indexes/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/)

[PostgreSQL: Concurrency Control](https://www.postgresql.org/docs/current/mvcc.html) · [PostgreSQL: Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html) · [MySQL: InnoDB Multi-Versioning](https://dev.mysql.com/doc/refman/8.4/en/innodb-multi-versioning.html) · [Bernstein and Goodman: Multiversion Concurrency Control](https://doi.org/10.1145/319996.319998)
