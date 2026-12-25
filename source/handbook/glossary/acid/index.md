---
title: ACID
expansion: Atomicity, Consistency, Isolation, Durability
layout: sheet
area: Databases
technologies: [Databases, SQL, PostgreSQL]
updated: 2026-12-25
description: Learn the four guarantees that make a database transaction behave like one safe, reliable unit of work.
---

**ACID (Atomicity, Consistency, Isolation, Durability)** is the set of four guarantees a database transaction gives you so that a group of changes behaves like one safe, reliable unit.

- **Atomicity**: all or nothing. If any statement fails or you roll back, none of the transaction's changes remain.
- **Consistency**: a transaction moves the database from one valid state to another, so constraints such as `CHECK`, foreign keys and unique indexes still hold. This isn't the C in [CAP](/handbook/glossary/cap/).
- **Isolation**: concurrent transactions don't see each other's half-finished work. How strictly depends on the isolation level; PostgreSQL, for example, [defaults to Read Committed](https://www.postgresql.org/docs/current/transaction-iso.html), not Serializable.
- **Durability**: once a commit succeeds, the change survives a crash, usually because it was written to a log on disk first.

Relational databases such as PostgreSQL and MySQL with InnoDB are built around these guarantees, and many NoSQL stores now offer ACID transactions within limits, such as a single partition. The common counterpart for distributed stores is [BASE](/handbook/glossary/base/), which trades immediate consistency for availability.

## Example

An inventory system moves 40 units of one part from a warehouse in Lyon to one in Gdansk:

```sql
BEGIN;
UPDATE stock SET quantity = quantity - 40 WHERE warehouse = 'LYON' AND sku = 'HX-200';
UPDATE stock SET quantity = quantity + 40 WHERE warehouse = 'GDANSK' AND sku = 'HX-200';
COMMIT;
```

With `CHECK (quantity >= 0)` on the table, if Lyon only holds 30 units the first update fails, the transaction aborts, and neither row changes. If the server crashes right after `COMMIT` returns, both changes are still there after the restart.

## Related

- [ACID vs BASE](/handbook/concepts/acid-vs-base/)
- [Database Isolation Levels](/handbook/concepts/isolation-levels/)
- [MVCC](/handbook/concepts/mvcc/)
- [Distributed Transactions: 2PC vs Saga](/handbook/concepts/distributed-transactions/)
- [PostgreSQL: Transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
