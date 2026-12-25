---
title: Event Sourcing
layout: sheet
area: Architecture
technologies: [Event-Driven Architecture, CQRS, Databases, System Design]
updated: 2026-12-25
diagram: eventsourcing
diagramAlt: Warehouse stock events are appended to a log, and both the current stock level and a shipping report are rebuilt by replaying them.
diagramSection: How It Works
description: Learn how event sourcing stores every change as an immutable event, rebuilds state by replay, and uses snapshots, projections and event versioning in practice.
---

A warehouse system says SKU 7731 has 103 units on the shelf. An auditor asks a simple follow-up: how did it get to 103? If your database holds a single `quantity` column that each update overwrote, the honest answer is "we don't know". The history was thrown away one `UPDATE` at a time.

Event sourcing keeps that history as the primary data. In this entry we'll see what it is, how it works and where it fits, using stock movements in a warehouse as the running example.

## Key Points

- In event sourcing, the **events are the source of truth**. Current state is derived from them, not stored as the master copy.
- Events go into an **append-only** store, one ordered stream per entity, and are never updated or deleted.
- You rebuild state by **replaying** a stream; **snapshots** keep that fast for long streams.
- **Projections** turn the same events into read models shaped for specific queries, which is why event sourcing pairs naturally with CQRS.
- Old events live forever, so you need a plan for **schema evolution** from day one.

## What Is Event Sourcing?

Event sourcing is a persistence pattern where every change to an entity is recorded as an immutable event, such as `ItemsReceived` or `ItemsShipped`, and the entity's state is computed by applying those events in order. Martin Fowler [described the pattern](https://martinfowler.com/eaaDev/EventSourcing.html) in 2005, and Greg Young popularized it alongside CQRS in the late 2000s.

The idea is much older than software. An accountant's ledger never erases an entry; a correction is a new entry. The balance is just the sum of the ledger.

The problem it solves is lost intent and history. A row that says `quantity = 103` tells you the *what*. A stream of events tells you the *what*, the *why* and the *when*, and lets you answer questions you didn't think of when you designed the schema.

## Why Do We Need It?

For our warehouse, the history matters for several reasons:

- **Audit.** Every unit received, shipped or corrected by a cycle count is recorded with its reason.
- **Debugging.** You can replay a stream up to any point and see exactly what state the system was in.
- **New questions.** "How many units did we ship last quarter?" can be answered from existing events, even if nobody built that report before.
- **Integration.** Other services can subscribe to the same events, which fits [event-driven designs](/handbook/best-practices/event-driven-design/).

The cost is that reading current state is no longer a single row lookup, and the stored data is harder to change. The rest of this entry is mostly about managing that cost.

## How It Works

The diagram above shows the flow: commands produce events, events are appended to the store, and state is rebuilt by replaying them into the current stock level or into other read models.

### Commands, events and streams

A **command** is a request that might be rejected, such as "ship 10 units". The domain logic loads current state, checks the rules (you can't ship stock you don't have) and, if the command is valid, emits one or more **events** in the past tense. Each entity, here each SKU in a warehouse, has its own **stream** with versions 1, 2, 3 and so on.

### The append-only event store

The event store has two essential operations: append events to a stream and read a stream in order. Appends use **optimistic concurrency**: the writer says "I expect this stream to be at version 4". If another writer got there first, the append fails, and the command is retried against fresh state. That's how two pickers can't both ship the last 10 units.

You can use a purpose-built store such as EventStoreDB, or a table in a relational database with a unique key on `(stream_id, version)`. Kafka is often used to *distribute* events, but it lacks per-entity optimistic concurrency, so it's a weak fit as the event store itself.

### Replay and snapshots

To get current state, start from an empty state and fold every event into it. For a stream with thousands of events, that gets slow, so you periodically save a **snapshot**: the state plus the version it reflects. Loading then means "read the snapshot, then replay only newer events". Snapshots are a cache. You can delete them and rebuild from events at any time.

### Projections and read models

A **projection** subscribes to events and maintains a **read model** for a specific query, such as a table of shipments per month. Because the write side (events) and the read side (projections) are separate, this is [CQRS](/handbook/concepts/cqrs/) by construction. Read models are usually updated asynchronously, so they are eventually consistent with the event store.

### Schema evolution

Events are immutable, but your understanding of the domain isn't. Common techniques:

| Technique | How it works |
| --- | --- |
| Tolerant reader | Add optional fields; old consumers ignore unknown ones. |
| Upcasting | Convert old event versions to the new shape when reading. |
| New event type | Introduce `ItemsShippedV2` and handle both. |
| Copy-and-transform | Rewrite a stream into a new store; a last resort. |

## Example

This runnable Python example models stock for one SKU. It covers optimistic concurrency, replay, a snapshot, upcasting an old event schema and a projection. Save it as `stock_events.py` and run `python stock_events.py` with Python 3.8 or later:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Event:
    stream: str      # one stream per SKU in one warehouse
    version: int     # position in the stream, starting at 1
    type: str
    data: dict


class EventStore:
    def __init__(self):
        self.events = []                 # append-only; never updated or deleted

    def append(self, stream, expected_version, type, data):
        current = len(self.read(stream))
        if current != expected_version:  # optimistic concurrency check
            raise RuntimeError(f"conflict: {stream} is at v{current}")
        event = Event(stream, current + 1, type, data)
        self.events.append(event)
        return event

    def read(self, stream, after=0):
        return [e for e in self.events if e.stream == stream and e.version > after]


def upcast(event):
    # Schema evolution: v1 "ItemsShipped" had "count"; v2 renamed it "qty"
    if event.type == "ItemsShipped" and "count" in event.data:
        return Event(event.stream, event.version, event.type, {"qty": event.data["count"]})
    return event


def apply(stock, event):
    event = upcast(event)
    if event.type == "ItemsReceived":
        return stock + event.data["qty"]
    if event.type == "ItemsShipped":
        return stock - event.data["qty"]
    if event.type == "StockCounted":       # a cycle count corrects the balance
        return event.data["qty"]
    return stock


def current_stock(store, stream, snapshot=(0, 0)):
    stock, version = snapshot
    for event in store.read(stream, after=version):
        stock = apply(stock, event)
    return stock


store = EventStore()
sku = "WH1-SKU-7731"
store.append(sku, 0, "ItemsReceived", {"qty": 120})
store.append(sku, 1, "ItemsShipped", {"count": 30})   # old schema, still readable
store.append(sku, 2, "ItemsShipped", {"qty": 25})
snapshot = (current_stock(store, sku), 3)             # save state at version 3
store.append(sku, 3, "StockCounted", {"qty": 63})
store.append(sku, 4, "ItemsReceived", {"qty": 40})

print("Replay from start:", current_stock(store, sku))
print("From snapshot v3: ", current_stock(store, sku, snapshot))

try:
    store.append(sku, 4, "ItemsShipped", {"qty": 10})  # stale writer
except RuntimeError as error:
    print("Rejected:", error)

# A projection: a read model built from the same events for another question
shipped = sum(upcast(e).data["qty"] for e in store.events if e.type == "ItemsShipped")
print("Total shipped:", shipped)
print("History:", [f"v{e.version} {e.type}" for e in store.read(sku)])
```

Output:

```text
Replay from start: 103
From snapshot v3:  103
Rejected: conflict: WH1-SKU-7731 is at v5
Total shipped: 55
History: ['v1 ItemsReceived', 'v2 ItemsShipped', 'v3 ItemsShipped', 'v4 StockCounted', 'v5 ItemsReceived']
```

Notice what the history explains: 120 received, 55 shipped, a cycle count that found 63 instead of the expected 65, then 40 more received. A plain `quantity` column would only have said 103. The snapshot gives the same answer with fewer events replayed, and the stale writer is rejected instead of silently overwriting.

## When to Use It

Event sourcing fits domains where history is valuable in itself: inventory and ledgers, compliance-heavy workflows, and complex domains modeled with [DDD](/handbook/concepts/domain-driven-design/) aggregates. It's a poor fit for simple CRUD data, such as user profile settings, where nobody needs the history and the extra machinery only adds cost.

| Question | Leans toward event sourcing if... |
| --- | --- |
| Do we need a full audit trail? | Yes, and it must be trustworthy. |
| Do we ask questions about the past? | Often, and new ones keep appearing. |
| Can readers tolerate eventual consistency? | Yes, or reads can go to the stream directly. |
| Does the team know the pattern? | Yes, or has time to learn it. |

Pitfalls to watch for:

- **Using it everywhere.** Apply it to the parts of the system that benefit, not to every table.
- **Events that mirror CRUD.** `StockUpdated {qty: 103}` loses the intent. Name events after business facts.
- **Deleting personal data.** Immutable logs conflict with erasure requests. Keep personal data out of events, or encrypt it per subject and discard the key.
- **Non-idempotent projections.** Projections may see an event twice after a restart; track the last processed position.
- **Ignoring versioning.** Every event you write today must still be readable years from now.

## Summary

Event sourcing stores every change as an immutable event and derives current state by replaying them. Snapshots keep replay fast, projections build query-friendly read models, and versioning keeps old events readable.

For our warehouse, the payoff is that 103 units on the shelf comes with the full story of how it got there. Use it where that story matters, and keep plain state storage for the rest.

**Related:** [CQRS](/handbook/concepts/cqrs/) · [Domain-Driven Design](/handbook/concepts/domain-driven-design/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Idempotency](/handbook/concepts/idempotency/)

[Martin Fowler: Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html) · [Microsoft Azure Architecture Center: Event Sourcing pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing) · [Greg Young: Versioning in an Event Sourced System](https://leanpub.com/esversioning)
