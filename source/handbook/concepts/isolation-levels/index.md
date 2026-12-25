---
title: Database Isolation Levels
layout: sheet
area: Databases
technologies: [SQL, PostgreSQL, Databases]
updated: 2026-12-25
diagram: isolation
diagramAlt: Transaction A sees 10 and then 12 because B commits between two Read Committed queries.
diagramSection: How It Works
description: Learn what each SQL isolation level allows, how PostgreSQL snapshots change what a transaction sees, and how to prevent write skew in a library duty roster.
---

You run a `SELECT` statement and get `10`. A few seconds later, you run exactly the same statement and get `12`. Someone else probably updated the row.

But what if you ran both queries inside the same transaction and haven't called `COMMIT` yet? Whether that can happen depends on the transaction's isolation level. Let's look at what the levels are, how PostgreSQL implements them, and try them out on a library's reading-room booking system.

## Key Points

- An isolation level decides how much of concurrent transactions' work your transaction can see.
- In PostgreSQL, Read Committed takes a snapshot per statement, Repeatable Read one per transaction, and Serializable adds dependency tracking.
- Read Committed suits typical CRUD; use Repeatable Read for multi-query reports that must add up.
- For check-then-act rules across rows, use Serializable with a retry of the whole transaction on `40001`, or lock the rows with `SELECT ... FOR UPDATE`.
- The same level names behave differently in MySQL, SQL Server and Oracle, so check your database's documentation.

## What Is an Isolation Level?

An isolation level is the setting that decides how much a transaction can see of other transactions running at the same time. It's the I in [ACID](/handbook/concepts/acid-vs-base/).

The SQL standard defines four levels by the anomalies, or *phenomena*, each one rules out:

| Anomaly | What you observe |
| --- | --- |
| Dirty read | You read a change another transaction hasn't committed yet. |
| Non-repeatable read | You read the same row twice and get different committed values. |
| Phantom read | You run the same `WHERE` query twice and get a different set of rows. |
| Serialization anomaly | The committed result can't be produced by running the transactions one at a time in any order. |

Read Uncommitted is the weakest level, followed by Read Committed and Repeatable Read. Serializable is the strictest: it promises the result of some serial order.

## Why Do We Need It?

Full serializability is the safest option, but it costs throughput: the database has to block or abort transactions that might conflict. Most workloads don't need that for every query. A dashboard can live with a value that changes between two reads. A seat booking that checks a rule across several rows can't.

Isolation levels let you pick that trade-off per transaction. To pick well, you need to know which anomalies your logic is exposed to, and what your database actually does at each level. The standard only sets a minimum, and PostgreSQL is stricter than it requires in several places.

## How It Works

PostgreSQL uses multiversion concurrency control (MVCC). An update creates a new row version instead of overwriting the old one, and every query reads from a *snapshot*: a view of which transactions had committed at a particular moment. The isolation level decides when that snapshot is taken.

The diagram above shows Read Committed. Transaction A reads `10`. Transaction B commits a change to `12`. When A runs the same query again, it takes a fresh snapshot and sees `12`. That's a non-repeatable read.

Here's how the PostgreSQL levels behave for a plain `SELECT`:

| Level | Snapshot | Anomalies still possible in PostgreSQL |
| --- | --- | --- |
| Read Uncommitted | Behaves like Read Committed. | Non-repeatable read, phantom, serialization anomaly |
| Read Committed (default) | New snapshot for each statement. | Non-repeatable read, phantom, serialization anomaly |
| Repeatable Read | One snapshot from the first query in the transaction. | Serialization anomaly, such as write skew |
| Serializable | One snapshot, plus tracking of read/write dependencies. | None. Conflicting transactions abort with SQLSTATE `40001`. |

Notice that PostgreSQL never allows dirty reads, and its Repeatable Read also prevents phantoms, which the standard would allow. The [PostgreSQL documentation](https://www.postgresql.org/docs/current/transaction-iso.html) lists the details.

## Example

You'll need a PostgreSQL test database and two `psql` sessions, A and B. We'll use a regular table, because a temporary table created in session A wouldn't be visible to session B.

### Read Committed

In session A, create a reading room with 10 free seats, then start a transaction:

```sql
CREATE TABLE reading_room (id int PRIMARY KEY, free_seats int NOT NULL);
INSERT INTO reading_room VALUES (1, 10);

BEGIN ISOLATION LEVEL READ COMMITTED;
SELECT free_seats FROM reading_room WHERE id = 1;
```

You should get `10`. Leave the transaction open. In session B, two readers leave and free their seats:

```sql
UPDATE reading_room SET free_seats = free_seats + 2 WHERE id = 1;
```

Back in session A, run the same query and finish:

```sql
SELECT free_seats FROM reading_room WHERE id = 1;
COMMIT;
```

This time you get `12`. A didn't change anything. The second statement simply took a new snapshot that includes B's commit.

### Repeatable Read

Repeat the steps in A, this time starting with `BEGIN ISOLATION LEVEL REPEATABLE READ;`, and run B's update between the two queries again.

You'll get `12` both times. The row already holds `12` from the first run. Did B's update fail? Run the `SELECT` once more in A after `COMMIT`. There's the `14` we expected.

{% image /assets/images/handbook/isolation-levels-snapshots.svg, width=640px, alt="Read Committed takes a new snapshot for each SELECT; Repeatable Read keeps one snapshot until COMMIT" %}

Compare the two rows of the figure. B commits at the same moment in both runs. The only difference is when A takes its snapshot: before every query with Read Committed, and once for the whole transaction with Repeatable Read.

### Write Skew under Repeatable Read

A stable snapshot is enough for a report that reads the room several times. But what about a rule that spans two rows?

The library requires at least one librarian at the help desk. Mei and Raj are both on duty, and each wants to take a break:

```sql
CREATE TABLE desk_duty (librarian text PRIMARY KEY, on_duty boolean NOT NULL);
INSERT INTO desk_duty VALUES ('mei', true), ('raj', true);
```

Each session runs this transaction, with its own name in the `UPDATE`. Run both `SELECT` statements before either session commits:

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM desk_duty WHERE on_duty;          -- 2, so a break is fine
UPDATE desk_duty SET on_duty = false WHERE librarian = 'mei';
COMMIT;
```

{% image /assets/images/handbook/isolation-levels-write-skew.svg, width=640px, alt="Both transactions see two librarians on duty, each updates only its own row, both commit, and nobody is left on duty" %}

Both commits succeed. Each transaction updated a different row, so there's no write conflict to detect, and each check was correct for its snapshot. Yet nobody is at the desk. That's write skew, a serialization anomaly.

Now run the same experiment with `BEGIN ISOLATION LEVEL SERIALIZABLE;`. PostgreSQL notices that each transaction read rows the other one changed. One of them fails with SQLSTATE `40001` and a message like `could not serialize access due to read/write dependencies among transactions`.

## When to Use It

Use this as a starting point:

| Situation | Level |
| --- | --- |
| Single-statement reads and writes, typical CRUD | Read Committed |
| A report or export that runs several queries and must add up | Repeatable Read |
| Check-then-act logic across rows, such as rosters, seat limits or budgets | Serializable, or explicit locks |

Keep these pitfalls in mind:

- **Retrying only the last statement.** When you get `40001`, retry the *whole* transaction, including the check. Retrying only the `UPDATE` would reuse a decision made with old data.
- **Forgetting that `40001` can happen at Repeatable Read too.** If two transactions update the same row, the later one fails with a serialization error instead of overwriting.
- **Assuming other databases match PostgreSQL.** MySQL InnoDB, SQL Server and Oracle implement the same names differently. Check your database's documentation before relying on a level.
- **Using Serializable without the retry loop.** It's correct only if your application handles the aborts.

If you'd rather stay on Read Committed, lock the rows the rule depends on. `SELECT librarian FROM desk_duty WHERE on_duty FOR UPDATE;` makes the second librarian wait until the first commits, then re-checks the condition and returns only one row.

## Summary

Start with the default, move a multi-query report to Repeatable Read, and use Serializable with a full-transaction retry (or row locks) wherever a rule spans more than one row, like keeping someone at the help desk.

**Related:** [MVCC](/handbook/concepts/mvcc/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [Database Indexes](/handbook/concepts/database-indexes/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/) · [Databases](/handbook/cheat-sheets/databases/) · [Database Design Principles](/handbook/best-practices/database-design-principles/)

[PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html) · [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)