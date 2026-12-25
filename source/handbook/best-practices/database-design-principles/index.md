---
title: Database Design Principles
layout: sheet
area: Databases
technologies: [Databases, SQL, PostgreSQL]
updated: 2026-12-25
description: Eight principles for relational schemas that keep data correct, covering keys, normalization, constraints, data types, historical facts, concurrent writes, indexes and safe migrations.
---

A relational schema is the one place where rules hold no matter which service, script or person writes the data. Application code changes every week; the database often outlives several rewrites of it. These principles cover how to model tables and keys, which rules to enforce in the database, how to choose types and indexes, and how to change a schema without downtime.

The examples use PostgreSQL and a library lending system: members borrow physical copies of books, return them and sometimes pay late fees. The ideas apply to any relational database, although syntax for features such as partial indexes varies.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. One meaning and a key per table | Say in one sentence what a row is and what makes it unique. | Mixed tables can't be constrained or queried cleanly. |
| 2. One value per column | Repeating items get their own rows. | Packed lists can't be joined, indexed or checked. |
| 3. Enforce rules with constraints | `NOT NULL`, `CHECK`, `UNIQUE`, foreign keys. | Constraints protect every code path, not just one. |
| 4. Choose precise data types | `timestamptz`, `date`, exact numerics. | Types decide what values are possible and how they sort. |
| 5. Record facts as they were | Copy prices and rates into the record. | Current policy rewrites history otherwise. |
| 6. Prevent conflicting writes in the database | Unique or exclusion constraints, not check-then-insert. | Application checks race. |
| 7. Index for the queries you run | Index filtered foreign keys; confirm with `EXPLAIN`. | Indexes speed reads and slow every write. |
| 8. Change the schema in compatible steps | Expand, migrate, contract. | Old and new code share the database during rollout. |

## 1. Give Every Table One Meaning and a Key

Before adding columns, write one sentence that says what a row represents and what makes it unique. If you can't, the table is probably mixing two things.

✅ **Good:** "A row in `book` is a title, identified by its ISBN. A row in `book_copy` is a physical copy on a shelf, identified by its barcode."

```sql
CREATE TABLE book (
  isbn text PRIMARY KEY CHECK (isbn ~ '^[0-9]{13}$'),
  title text NOT NULL
);

CREATE TABLE book_copy (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  isbn text NOT NULL REFERENCES book (isbn),
  barcode text NOT NULL UNIQUE
);
```

❌ **Bad:** one `books` table where some rows are titles, some are copies and a `type` column tells them apart.

Notice that `book_copy` has a surrogate `id` and a `UNIQUE` barcode. The surrogate key is stable for foreign keys; the unique constraint still stops two rows from claiming the same sticker.

## 2. Store One Value per Column

A list packed into a string can't be joined, indexed or checked by a foreign key. Give each repeating item its own row.

✅ **Good:** a `loan` table with one row per copy borrowed.

❌ **Bad**

```sql
ALTER TABLE member ADD COLUMN borrowed_copies text;  -- '1001,1002,1017'
```

How would you find who has copy `1017`? A `LIKE '%1017%'` search also matches `10170`. And nothing stops `1002` from referring to a copy that was written off last year.

## 3. Enforce Rules With Constraints

Validation in the application protects one code path. A constraint protects every path, including the import script someone writes next year. Use `NOT NULL`, `CHECK`, `UNIQUE` and foreign keys for rules that must always hold.

✅ **Good**

```sql
CREATE TABLE loan (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  copy_id bigint NOT NULL REFERENCES book_copy (id),
  member_id bigint NOT NULL REFERENCES member (id),
  borrowed_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  returned_at timestamptz,
  daily_fine_cents integer NOT NULL CHECK (daily_fine_cents >= 0),
  CHECK (due_at > borrowed_at),
  CHECK (returned_at IS NULL OR returned_at >= borrowed_at)
);
```

Inserting a loan for a copy that doesn't exist now fails with a foreign key violation, and a due date before the borrow date fails the `CHECK`.

❌ **Bad:** every column nullable, no foreign keys and a comment saying "the API validates this".

## 4. Choose Precise Data Types

The type is a constraint too. It decides what values are possible and how they compare and sort.

✅ **Good:** `timestamptz` for instants, `date` for calendar dates, `integer` cents or `numeric` for money, `boolean` for flags.

❌ **Bad:** `due_date varchar(20)` holding both `2026-08-04` and `04/08/2026`, or a `real` fine amount.

Text dates sort alphabetically, so `04/08/2026` comes before `12/01/2025`. Binary floating-point can't represent most decimal fractions exactly, which is why `0.1 + 0.2` isn't `0.3` in many languages. PostgreSQL's `timestamptz` stores an absolute instant and displays it in the session time zone, as the [date/time docs](https://www.postgresql.org/docs/current/datatype-datetime.html) explain.

## 5. Record Facts as They Were at the Time

Some values describe the present; others describe an agreement made in the past. If you look up the past through current data, history changes whenever the current data does.

✅ **Good:** copy the daily fine rate into `loan.daily_fine_cents` when the book is borrowed.

❌ **Bad:** calculating last year's fines from today's `fine_policy` table.

Suppose the library raises the late fee from 25 to 40 cents. A member who returned a book late in March should still see a fine based on 25 cents. The policy table tells you what you'd charge **now**; the loan row records what the member agreed to **then**.

## 6. Prevent Conflicting Writes in the Database

"Check, then insert" in application code races. Two librarians can each see that copy `LIB-0001` is on the shelf and lend it to different members at the same moment.

✅ **Good:** a partial unique index allows only one open loan per copy.

```sql
CREATE UNIQUE INDEX loan_one_open_per_copy
  ON loan (copy_id)
  WHERE returned_at IS NULL;
```

The second insert fails with a unique violation, however close the two requests are. Once the copy is returned, `returned_at` is set and a new loan is allowed. Handle the error by telling the second librarian the copy is already out.

❌ **Bad:** `SELECT` for an open loan, then `INSERT` if there isn't one, with no constraint behind it.

## 7. Index for the Queries You Run

Indexes speed up reads and slow down every write, so add them for real queries and verify the plan. PostgreSQL creates indexes for primary keys and unique constraints, but **not** for the referencing side of a foreign key.

✅ **Good:** the "My loans" page filters by `member_id`, so index it and check the plan on realistic data:

```sql
CREATE INDEX loan_member_id_idx ON loan (member_id);
EXPLAIN SELECT * FROM loan WHERE member_id = 2;
```

You should see `loan_member_id_idx` in an index or bitmap scan. On a tiny table, PostgreSQL may still choose a sequential scan because it's cheaper. See [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html) for reading the output.

❌ **Bad:** an index on every column "just in case", or none on `loan.member_id` until the page times out.

## 8. Change the Schema in Compatible Steps

During a deployment, old and new application versions run against the same database. A change that breaks the old version breaks production for the length of the rollout.

✅ **Good:** to rename `member.email` to `member.contact_email`, expand and contract:

1. Add `contact_email` as nullable and write to both columns.
2. Backfill existing rows in batches and compare counts.
3. Switch reads to `contact_email` and add `NOT NULL`.
4. Stop writing `email`, then drop it in a later release.

❌ **Bad:** `ALTER TABLE member RENAME COLUMN email TO contact_email` in the same release as the code that uses the new name.

For large tables, create indexes with `CREATE INDEX CONCURRENTLY` so writes aren't blocked while the index builds. For how transactions interact while all this runs, see [Isolation Levels](/handbook/concepts/isolation-levels/) and [ACID vs BASE](/handbook/concepts/acid-vs-base/). The [Databases](/handbook/cheat-sheets/databases/) and [SQL](/handbook/cheat-sheets/sql/) cheat sheets summarize the concepts behind these rules.

[PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) · [Partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html) · [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html) · [Date/time types](https://www.postgresql.org/docs/current/datatype-datetime.html)

## Checklist

- Write one sentence describing each table's row and its unique key.
- Replace comma-separated lists with rows in a related table.
- Enforce must-hold rules with `NOT NULL`, `CHECK`, `UNIQUE` and foreign keys.
- Use `timestamptz`, `date` and exact numeric types instead of text and floats.
- Copy prices, rates and terms into the record when the agreement is made.
- Back concurrency rules with unique or exclusion constraints.
- Index foreign keys you filter on and confirm the plan with `EXPLAIN`.
- Ship schema changes in expand-and-contract steps that both versions can run.
