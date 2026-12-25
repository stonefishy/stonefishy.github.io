---
title: Exactly-Once Delivery
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Kafka, Messaging]
updated: 2026-12-25
diagram: exactlyonce
diagramAlt: A meter reading flows from the meter through the broker to a consumer, the broker redelivers it, and the consumer records the reading ID and the kWh total in one transaction.
diagramSection: How It Works
description: Learn why exactly-once delivery is impossible over an unreliable network, and how idempotency, deduplication and transactions give you exactly-once processing in Kafka and beyond.
---

Your consumer crashed, restarted, and now a customer's electricity bill shows the same reading twice. Or the opposite: the consumer committed its position before it finished, crashed, and a reading vanished. Every message pipeline eventually hits one of these two bugs.

The fix people ask for is "exactly-once delivery". In this entry we'll see why that guarantee can't exist in its literal form, what systems such as Kafka actually provide, and how to get the effect you want. Our running example is a utility that collects smart electricity meter readings and adds them to each meter's monthly kWh total.

## Key Points

- Over a network that can lose messages or crash nodes, a sender can't know whether a message arrived, so it must choose between possibly losing it and possibly sending it twice.
- At-least-once delivery plus idempotent or deduplicated processing gives you **exactly-once processing**: the *effect* happens once, even if the message arrives twice.
- Kafka's idempotent producer and transactions make read-process-write pipelines inside Kafka exactly-once; consumers must read with `isolation.level=read_committed`.
- Once a side effect leaves the broker (a database, an email, a payment), you need your own dedup key, usually stored in the same transaction as the effect.

## What Is Exactly-Once Delivery?

Message systems describe their guarantees in three levels:

| Guarantee | What can happen | How it's built |
| --- | --- | --- |
| At-most-once | Messages can be lost, never duplicated | Send or commit progress first, then process; never retry |
| At-least-once | Messages are never lost, can be duplicated | Retry until acknowledged; commit progress after processing |
| Exactly-once | Each message affects the result once | At-least-once plus deduplication or atomic commits |

"Exactly-once delivery" literally means the receiver gets each message exactly one time. The problem it promises to solve is simple to state: no lost meter readings and no double-counted ones.

## Why Do We Need It?

Retries are everywhere. Producers retry when an acknowledgement times out, brokers redeliver when a consumer doesn't commit, and Kubernetes restarts crashed pods mid-batch. Each retry is reasonable on its own, and each can turn one reading into two.

The literal guarantee is impossible, though. Picture the meter gateway sending reading `r-2` and waiting for an acknowledgement that never comes. Either the reading was lost, or it arrived and the acknowledgement was lost. The sender can't tell those cases apart. If it resends, it might duplicate; if it doesn't, it might lose. This is the same uncertainty as the classic Two Generals problem, and no protocol on top of an unreliable network removes it.

So we stop asking for exactly-once *delivery* and ask for exactly-once *processing*, sometimes called "effectively once": deliver at least once, and make the second arrival harmless.

## How It Works

The diagram above shows the pipeline. The meter sends readings to a broker, and a consumer applies them to a usage table. When the consumer crashes after updating the total but before committing its offset, the broker redelivers `r-2`. The consumer survives that because it writes two things in **one transaction**: the reading ID into a "seen IDs" table and the new kWh total. If the ID is already there, the transaction skips the update.

Three building blocks make this work, alone or combined.

### Idempotent operations

Some updates are naturally safe to repeat. "Set meter M-7's reading for 10:00 to 2.0 kWh" can run twice with the same result. "Add 2.0 kWh to the total" can't. Where you can, model the effect as an idempotent write keyed by a stable ID. The [Idempotency](/handbook/concepts/idempotency/) entry covers this in depth.

### Deduplication

When the operation isn't idempotent, remember what you've already processed. Store the message ID with a unique constraint, and check it in the same transaction as the side effect. If the dedup record and the side effect commit separately, a crash between them brings the duplicate back.

### Transactions in Kafka

Kafka added exactly-once semantics in [KIP-98](https://cwiki.apache.org/confluence/display/KAFKA/KIP-98+-+Exactly+Once+Delivery+and+Transactional+Messaging) with two features:

- **Idempotent producer.** The broker gives each producer an ID and tracks sequence numbers per partition, so a retried send is written once. Kafka 3.0 changed the producer defaults to `enable.idempotence=true` and `acks=all` ([KIP-679](https://cwiki.apache.org/confluence/display/KAFKA/KIP-679%3A+Producer+will+enable+the+strongest+delivery+guarantee+by+default)); set them explicitly so older clients and overridden configs don't surprise you.
- **Transactions.** A producer with a `transactional.id` can write to several partitions *and* commit the consumer's offsets in one atomic transaction. Either the output records and the offset move together, or neither does. Consumers that set `isolation.level=read_committed` only see committed transactions; the default, `read_uncommitted`, can also return records from aborted ones.

Kafka Streams wraps this up as `processing.guarantee=exactly_once_v2`. Note the scope: it's exactly-once for data that starts and ends in Kafka. As soon as the consumer writes to PostgreSQL or calls an email API, Kafka's transaction doesn't cover that write.

## Example

Here's the meter consumer in Python, using SQLite from the standard library so it runs anywhere. It simulates a broker that redelivers `r-2` after a crash. Save it as `meters.py` and run `python meters.py` with Python 3.8 or later.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE usage (meter_id TEXT PRIMARY KEY, kwh REAL NOT NULL);
CREATE TABLE processed (reading_id TEXT PRIMARY KEY);
""")

def apply_naive(reading):
    with db:
        db.execute(
            "INSERT INTO usage VALUES (?, ?) "
            "ON CONFLICT(meter_id) DO UPDATE SET kwh = kwh + excluded.kwh",
            (reading["meter"], reading["kwh"]),
        )

def apply_once(reading):
    with db:  # one transaction: dedup record and side effect commit together
        inserted = db.execute(
            "INSERT OR IGNORE INTO processed VALUES (?)", (reading["id"],)
        ).rowcount
        if inserted == 0:
            return "duplicate, skipped"
        db.execute(
            "INSERT INTO usage VALUES (?, ?) "
            "ON CONFLICT(meter_id) DO UPDATE SET kwh = kwh + excluded.kwh",
            (reading["meter"], reading["kwh"]),
        )
        return "applied"

# The broker redelivers r-2 because the consumer crashed before committing its offset.
deliveries = [
    {"id": "r-1", "meter": "M-7", "kwh": 1.5},
    {"id": "r-2", "meter": "M-7", "kwh": 2.0},
    {"id": "r-2", "meter": "M-7", "kwh": 2.0},
]

for handler in (apply_naive, apply_once):
    db.execute("DELETE FROM usage")
    db.execute("DELETE FROM processed")
    db.commit()
    for reading in deliveries:
        result = handler(reading)
        if result:
            print(f"{handler.__name__} {reading['id']}: {result}")
    total = db.execute("SELECT kwh FROM usage WHERE meter_id = 'M-7'").fetchone()[0]
    print(f"{handler.__name__} total for M-7: {total} kWh")
```

You should see:

```text
apply_naive total for M-7: 5.5 kWh
apply_once r-1: applied
apply_once r-2: applied
apply_once r-2: duplicate, skipped
apply_once total for M-7: 3.5 kWh
```

The naive handler bills 5.5 kWh for 3.5 kWh of usage. The deduplicating handler gets the right total because the `processed` row and the usage update commit or roll back together. In production, the same pattern works with a `processed_readings` table in PostgreSQL next to the usage table, and you commit the Kafka offset after the database transaction. If the offset commit fails, the redelivered message hits the unique constraint and is skipped.

## When to Use It

Reach for exactly-once processing when a duplicate or a loss changes money, inventory, or other state people rely on. Billing totals, ledger entries and stock levels are good fits. Metrics dashboards and log shipping usually aren't worth the cost; a duplicate log line rarely hurts.

| Situation | Recommended approach |
| --- | --- |
| Kafka topic → Kafka topic | Kafka transactions or Kafka Streams `exactly_once_v2` |
| Kafka → your database | At-least-once consumer, dedup table or upsert in the same DB transaction |
| Kafka → external API (payments, email) | Send an idempotency key the API honours; store your own outcome |
| Lossy telemetry | At-most-once or at-least-once is often fine |

Pitfalls to watch for:

- **Trusting "exactly-once" on a product page.** Ask what the boundary is. Most guarantees end at the broker.
- **Dedup records with no expiry plan.** A `processed` table grows forever. Keep IDs at least as long as redelivery is possible, for example the topic's retention period, then prune.
- **Unstable message IDs.** If the producer generates a new ID on each retry, deduplication can't match them. Derive the ID from the source, such as meter ID plus reading timestamp.
- **Forgetting `read_committed`.** Transactional producers don't help consumers that read aborted records.

## Summary

Exactly-once *delivery* can't be guaranteed over an unreliable network, because a sender can never be sure whether a message arrived. What you can build is exactly-once *processing*: deliver at least once, then make repeats harmless with idempotent writes, deduplication, or atomic transactions.

For our meters, the consumer stores each reading ID and the updated total in one transaction, so a redelivered reading is skipped instead of billed twice. Kafka transactions do the same within Kafka; outside it, the dedup key is your job.

**Related:** [Idempotency](/handbook/concepts/idempotency/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) · [Kafka Cheat Sheet](/handbook/cheat-sheets/kafka/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[KIP-98: Exactly Once Delivery and Transactional Messaging](https://cwiki.apache.org/confluence/display/KAFKA/KIP-98+-+Exactly+Once+Delivery+and+Transactional+Messaging) · [KIP-679: Producer defaults](https://cwiki.apache.org/confluence/display/KAFKA/KIP-679%3A+Producer+will+enable+the+strongest+delivery+guarantee+by+default) · [Apache Kafka documentation: message delivery semantics](https://kafka.apache.org/documentation/#semantics)
