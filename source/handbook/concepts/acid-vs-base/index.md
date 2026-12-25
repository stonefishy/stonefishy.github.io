---
title: ACID vs BASE
layout: sheet
area: Databases
technologies: [Databases, SQL, Distributed Systems]
updated: 2026-12-25
diagram: acid
diagramAlt: A transfer commits both the debit and credit or rolls back both operations.
diagramSection: How It Works
description: Learn what the ACID and BASE guarantees promise, and how a bank transfer can use an ACID transaction while its report stays eventually consistent.
---

Suppose you transfer $20 from your checking account to a savings account in a banking app. As soon as you get the confirmation, you'd expect to see $20 less in one account and $20 more in the other.

Now open the monthly transfer report. If it takes a few seconds for the transfer to show up there, would you be as concerned? Probably not. Those two reactions map to two sets of guarantees, ACID and BASE. Let's see what each one promises and how one application can use both.

## Key Points

- ACID makes a transaction all-or-nothing, keeps constraints true, isolates it from concurrent work and makes it survive crashes.
- BASE trades that immediacy for availability: copies may be stale for a while and converge over time.
- Use ACID when several rows must change together, a constraint must always hold, or a user acts on the result right away.
- Use BASE-style read models for derived data such as reports, search indexes and dashboards, and show when they were last refreshed.
- Most applications use both: write the change and its event in one ACID commit (an outbox), and let idempotent consumers update the views.

## What Are ACID and BASE?

**ACID** describes the guarantees of a database transaction. Theo Härder and Andreas Reuter coined the acronym in 1983:

| Property | What it guarantees in a transfer |
| --- | --- |
| Atomicity | The debit and the credit both happen, or neither does. |
| Consistency | Constraints and transaction logic keep invariants, such as "a balance can't go negative". |
| Isolation | Concurrent transactions interact only as allowed by the chosen [isolation level](/handbook/concepts/isolation-levels/). |
| Durability | Once the commit is acknowledged, it survives crashes covered by the storage configuration. |

**BASE** describes a looser model that many distributed systems adopt instead. Dan Pritchett's article [BASE: An Acid Alternative](https://doi.org/10.1145/1394127.1394128) popularized it in 2008:

- **Basically Available**: the system keeps answering, even if part of the data is out of date.
- **Soft state**: a value may change without new input, because updates are still arriving.
- **Eventual consistency**: once updates stop and all of them are delivered, every copy converges to the same value.

ACID gives you one correct answer right now. BASE gives you an answer right now and a correct one soon.

## Why Do We Need It?

A single database can wrap related changes in one transaction cheaply. Once data spreads across services or regions, a transaction that spans all of them needs coordination, such as two-phase commit. That coordination adds latency, and if one participant is unreachable, everyone waits. The [CAP theorem](/handbook/concepts/cap-theorem/) explains why you can't avoid that choice during a partition.

So the useful question isn't "ACID or BASE?" for the whole system. It's which data needs a strict guarantee and which data can catch up. Money moving between accounts needs ACID. A monthly total that someone glances at can be BASE, as long as it doesn't lose or double-count transfers.

## How It Works

The diagram above shows the ACID part: one transaction contains the debit and the credit. If anything fails before `COMMIT`, the database rolls back both.

There's a catch. What if the destination account doesn't exist? An SQL `UPDATE` that matches zero rows still completes successfully. If we commit at this point, the debit goes through on its own. We need to check the affected row counts and roll back when either account is missing.

The report is the BASE part. Instead of summing every transfer each time you open it, we keep a separate total and update it whenever a transfer event arrives. To make sure we never move money without producing the event, we save the event in an *outbox* table inside the same transaction as the transfer.

{% image /assets/images/handbook/acid-outbox-report.svg, width=640px, alt="The transfer and outbox event e-17 commit together; the report adds $20 for e-17 once and skips the redelivery" %}

Notice where each guarantee sits. The left box is the ACID part: the debit, the credit and event `e-17` either all commit or none of them do. The arrows on the right can be delayed or repeated. That's fine, because the report saves `e-17` in the same transaction as its new total. When the event comes in a second time, the ID is already there and the report skips it.

## Example

Let's run the whole flow with SQLite, which ships with Python. Save this as `transfer.py` and run `python transfer.py`.

```python
import sqlite3

db = sqlite3.connect(":memory:", isolation_level=None)  # we issue BEGIN/COMMIT ourselves
db.executescript("""
CREATE TABLE accounts (
    id      TEXT PRIMARY KEY,
    balance INTEGER NOT NULL CHECK (balance >= 0)
);
CREATE TABLE outbox    (event_id TEXT PRIMARY KEY, amount INTEGER NOT NULL);
CREATE TABLE report    (id INTEGER PRIMARY KEY CHECK (id = 1), total INTEGER NOT NULL);
CREATE TABLE processed (event_id TEXT PRIMARY KEY);
INSERT INTO accounts VALUES ('checking', 100), ('savings', 0);
INSERT INTO report VALUES (1, 0);
""")


def transfer(event_id, source, target, amount):
    db.execute("BEGIN")
    try:
        debit = db.execute(
            "UPDATE accounts SET balance = balance - ? WHERE id = ?", (amount, source))
        credit = db.execute(
            "UPDATE accounts SET balance = balance + ? WHERE id = ?", (amount, target))
        if debit.rowcount != 1 or credit.rowcount != 1:
            raise ValueError("unknown account")
        db.execute("INSERT INTO outbox VALUES (?, ?)", (event_id, amount))
        db.execute("COMMIT")
        return "committed"
    except (ValueError, sqlite3.IntegrityError) as error:
        db.execute("ROLLBACK")
        return f"rolled back ({error})"


def apply_to_report(event_id, amount):
    db.execute("BEGIN")
    first_time = db.execute(
        "INSERT OR IGNORE INTO processed VALUES (?)", (event_id,)).rowcount == 1
    if first_time:
        db.execute("UPDATE report SET total = total + ? WHERE id = 1", (amount,))
    db.execute("COMMIT")
    return "applied" if first_time else "skipped duplicate"


def balances():
    return dict(db.execute("SELECT id, balance FROM accounts ORDER BY id"))


def report_total():
    return db.execute("SELECT total FROM report").fetchone()[0]


print("e-17:", transfer("e-17", "checking", "savings", 20))
print("e-18:", transfer("e-18", "checking", "savngs", 20))
print("e-19:", transfer("e-19", "checking", "savings", 500))
print("balances:", balances())
print("report before delivery:", report_total())

for event_id, amount in db.execute("SELECT event_id, amount FROM outbox").fetchall() * 2:
    print(f"deliver {event_id}:", apply_to_report(event_id, amount))
print("report after delivery:", report_total())
```

Here's the output with Python 3.13. Older SQLite versions word the `CHECK` message slightly differently.

```text
e-17: committed
e-18: rolled back (unknown account)
e-19: rolled back (CHECK constraint failed: balance >= 0)
balances: {'checking': 80, 'savings': 20}
report before delivery: 0
deliver e-17: applied
deliver e-17: skipped duplicate
report after delivery: 20
```

Let's take a look at what each line proves:

- `e-18` has a typo in the target account. The debit had already run, but the row-count check rolled it back, so `checking` didn't lose $20.
- `e-19` tries to move more than the balance. The `CHECK` constraint fails and the whole transaction rolls back. That's ACID consistency enforced by the database.
- `report before delivery: 0` is the soft state. The money has moved, but the report hasn't heard about it yet.
- The loop delivers every outbox event twice to simulate a retry. The `processed` table turns the duplicate into a no-op, and the total converges to `20`.

To keep the example short, everything lives in one SQLite file. In a real system, a relay process would read the outbox and publish to a broker, and the report would live in its own database. The idempotency check stays the same.

## When to Use It

Reach for an ACID transaction when:

- Several rows must change together, such as a debit and a credit.
- A constraint must hold at every moment, such as a non-negative balance or a unique seat.
- A user acts on the result immediately, such as approving a withdrawal.

A BASE-style read model fits when:

- The data is derived from other data, such as reports, search indexes and dashboards.
- A short delay is acceptable and you can show when the data was last refreshed.
- You want the reader to stay available while the writer is busy or unreachable.

Watch out for these pitfalls:

- **Missing row-count checks.** A transaction only rolls back when you tell it to. An `UPDATE` that touches zero rows isn't an error.
- **Publishing events outside the transaction.** If you commit and then publish, a crash in between loses the event. The outbox closes that gap.
- **Non-idempotent consumers.** Most brokers deliver at least once. Without a processed-ID check, a retry double-counts.
- **"Eventually" without a number.** Eventual consistency doesn't say how long it takes. If the report must catch up within five seconds, measure the lag and alert on it.

The same split shows up in [CQRS](/handbook/concepts/cqrs/), where the command side is transactional and the read side catches up from events.

## Summary

Keep the money movement in one ACID transaction, write the event in the same commit, and let derived views like the report catch up idempotently. Then show the report's last refresh time and check the ledger, not the report, before approving a withdrawal.

**Related:** [Database Isolation Levels](/handbook/concepts/isolation-levels/) · [CAP Theorem](/handbook/concepts/cap-theorem/) · [Consistency Models](/handbook/concepts/consistency-models/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [Databases](/handbook/cheat-sheets/databases/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[PostgreSQL transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html) · [BASE: An Acid Alternative](https://doi.org/10.1145/1394127.1394128)