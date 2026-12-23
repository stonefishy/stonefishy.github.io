---
title: CQRS
expansion: Command Query Responsibility Segregation
layout: sheet
area: Architecture
technologies: [CQRS, Databases, System Design]
updated: 2025-09-10
description: Learn how CQRS uses one model to enforce changes and another to answer queries.
---

**Command Query Responsibility Segregation (CQRS)** is a pattern that uses one model to change data and a separate model to read it.

A command such as `ReserveSeat` expresses an intent to change state. Its model loads only what it needs to enforce the business rules, such as "a seat has at most one active reservation", and then commits the change or rejects it. A query such as `GetSeatMap` changes nothing. Its model returns data already shaped for the screen that displays it.

Splitting the two lets each side evolve on its own. You can add a denormalized view, a cache or a search index for reads without touching the code that protects your rules, and you can scale reads and writes separately. The cost is more code and, if the read model is updated asynchronously, a window in which queries return stale data.

CQRS doesn't require two databases, event sourcing or a message broker. Both models can read the same tables. If your screens just edit and display the same few fields, a single model is usually simpler.

## Example

Two passengers see seat 12A in green on an airline seat map and click **Reserve** at the same moment. The seat map is a query model, so it can't decide who gets the seat. The `ReserveSeat` command does, backed by a PostgreSQL partial unique index:

```sql
CREATE UNIQUE INDEX one_active_seat
    ON reservations (flight_id, seat)
    WHERE status = 'active';
```

The second insert fails with SQLSTATE `23505` (`unique_violation`), and the command turns it into a **Seat taken** message.

{% image /assets/images/handbook/cqrs-seat-reservation.svg, width=640px, alt="Both reservations hit the unique index in the command model; one is confirmed, the other gets Seat taken, and the seat map view refreshes later" %}

Notice that the map may keep showing 12A in green until its view refreshes. Show the passenger the confirmation from the command instead of reading the map again.

## Related

- [CQRS concept guide](/handbook/concepts/cqrs/)
- [DDD](/handbook/glossary/ddd/)
- [Martin Fowler: CQRS](https://martinfowler.com/bliki/CQRS.html)
- [Azure Architecture Center: CQRS pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs)
