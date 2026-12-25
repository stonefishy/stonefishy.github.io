---
title: Event-Driven Design
layout: sheet
area: Distributed Systems
technologies: [Event-Driven Architecture, Kafka, Messaging]
updated: 2026-12-25
description: Eight practices for event-driven systems, covering event naming, payload design, schema evolution, partition keys, reliable publishing, idempotent consumers, failure handling and observability.
---

In an event-driven system, services announce what happened as events, and other services react to them without the publisher knowing who is listening. That loose coupling makes it easy to add consumers, but it moves complexity into the events themselves: their names, their contents, their order and what happens when one is delivered twice or not processed at all. This guide covers designing events, publishing them reliably and consuming them safely.

Our example is a food delivery platform. When a customer places an order, the kitchen app shows it to the restaurant, the dispatch service finds a courier, the loyalty service awards points and the notifications service sends updates. Orders flow through Kafka.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Name events as past-tense business facts | `OrderPlaced`, not `SendToKitchen`. | Publishers state facts; consumers decide what to do. |
| 2. Design the payload deliberately | Standard envelope plus the data consumers need. | Thin events cause call-backs; fat events leak internals. |
| 3. Evolve schemas compatibly | Registered schemas, additive changes, compatibility checks. | Producers and consumers deploy independently. |
| 4. Choose keys for the ordering you need | Key by the entity whose order matters. | Ordering only holds within a partition. |
| 5. Publish only what was committed | Outbox or CDC, never a separate publish after commit. | Otherwise events and data disagree after a crash. |
| 6. Make consumers idempotent and order-aware | Deduplicate by event ID; ignore stale versions. | Delivery is at least once and sometimes out of order. |
| 7. Plan for poison events and replay | Bounded retries, dead-letter topic, safe reprocessing. | One bad event shouldn't stop a partition. |
| 8. Make flows observable and documented | Correlation IDs, lag alerts, AsyncAPI catalogue. | Nobody can see an event flow by reading one service. |

## 1. Name Events as Past-Tense Business Facts

An event records something that has already happened in the business. It isn't an instruction to a particular consumer.

✅ **Good:** `OrderPlaced`, `OrderAcceptedByRestaurant`, `CourierAssigned`, `OrderDelivered`.

❌ **Bad:** `SendOrderToKitchen`, `NotifyCustomer`, or a generic `OrderUpdated` with a `type` field that every consumer has to inspect.

A command names one recipient and expects it to act; an event lets anyone react. If the ordering service publishes `NotifyCustomer`, it now owns the notification decision, and adding the loyalty service means changing the publisher. With `OrderPlaced`, the loyalty team just subscribes.

## 2. Design the Payload Deliberately

Every event needs the same envelope so it can be routed, traced and deduplicated. The [CloudEvents](https://cloudevents.io/) specification defines common attributes you can reuse. The body then carries the business data.

✅ **Good**

```json
{
  "specversion": "1.0",
  "id": "evt-01HZX4K7Q9",
  "source": "/ordering",
  "type": "com.fooddash.order.placed.v1",
  "time": "2026-03-02T18:04:11Z",
  "subject": "order-88213",
  "data": {
    "order_id": "order-88213",
    "restaurant_id": "rest-412",
    "customer_id": "cust-9035",
    "items": [{"sku": "pad-thai", "qty": 2}],
    "total_cents": 3180,
    "currency": "SGD",
    "order_version": 1
  }
}
```

❌ **Bad:** `{"order_id": "order-88213"}` and nothing else, so the kitchen, dispatch and loyalty services all call the ordering API to find out what was ordered. That's tight coupling with extra steps, and a load spike on the ordering service at dinner time.

The opposite mistake is publishing the whole internal `Order` entity, including columns other teams should never depend on. Include what consumers need to act, and leave out personal data they don't need, such as the customer's phone number.

## 3. Evolve Schemas Compatibly

Producers and consumers deploy on their own schedules. An event written today may be read by a consumer deployed last month, or replayed next year.

✅ **Good:** register the schema (Avro, Protobuf or JSON Schema) in a schema registry with backward compatibility enforced. Add new fields as optional with defaults; never reuse a field name for a different meaning. For a breaking change, publish `order.placed.v2` alongside `v1` until every consumer has moved.

❌ **Bad:** renaming `total_cents` to `amount` in place. The loyalty service reads `null`, awards zero points and logs nothing, because the JSON still parses.

Write consumers as tolerant readers: ignore fields you don't know, and treat missing optional fields as their defaults.

## 4. Choose Keys for the Ordering You Need

Kafka keeps order only within a partition, and records with the same key go to the same partition. The key decides which events are guaranteed to arrive in order.

✅ **Good:** key every order event by `order_id`. `OrderPlaced`, `OrderAcceptedByRestaurant` and `OrderDelivered` for one order are always consumed in that order, while different orders are processed in parallel.

❌ **Bad:** no key, so events for one order are spread across partitions and dispatch can see `OrderCancelled` before `OrderPlaced`; or keying by `restaurant_id`, so one popular restaurant's partition becomes a hot spot.

If you need ordering across different entities, rethink the design before reaching for a single partition. A single partition caps your throughput at one consumer.

## 5. Publish Only What Was Committed

The ordering service saves the order and publishes `OrderPlaced`. Those are two separate systems, and the service can crash between them.

✅ **Good:** write the event to an outbox table in the same database transaction as the order. A relay, or change data capture with a tool such as Debezium, publishes outbox rows to Kafka. The event exists if and only if the order does.

❌ **Bad:** `db.commit()` followed by `producer.send()`. A crash in between leaves an order that the kitchen never sees; sending first and committing second creates a kitchen ticket for an order that doesn't exist.

The relay may publish the same row twice after a restart, which is fine if rule 6 holds. [Microservices Design Principles](/handbook/best-practices/microservices-design-principles/) walks through the outbox in more detail.

## 6. Make Consumers Idempotent and Order-Aware

Most brokers deliver at least once. A consumer that crashes after processing but before committing its offset will see the same event again.

✅ **Good:** record each processed event ID in the same transaction as the consumer's own change, and skip IDs already seen. Use `order_version` to ignore stale updates:

```sql
INSERT INTO loyalty_award (event_id, customer_id, points)
VALUES ('evt-01HZX4K7Q9', 'cust-9035', 31)
ON CONFLICT (event_id) DO NOTHING;
```

❌ **Bad:** `UPDATE customer SET points = points + 31` on every delivery, so a redelivered event awards double points.

Natural idempotency is even better when it's available: "set status to Delivered" is safe to repeat; "add 31 points" isn't.

## 7. Plan for Poison Events and Replay

Some events will fail every time: a malformed payload, an unknown restaurant, a bug in a new consumer version. With ordered partitions, one stuck event blocks everything behind it.

✅ **Good:** retry transient errors a bounded number of times with backoff, then move the event to a dead-letter topic with the error and original offset in headers. Alert on dead-letter volume, fix the cause, and replay the dead letters. Keep enough retention on the main topic to reprocess from a known offset after a consumer bug.

❌ **Bad:** retrying forever on the main partition, so a single bad order stops every courier assignment in that partition; or logging the error and committing the offset, so the order silently disappears.

Make sure replays are safe before you need them: that's what rule 6 buys you.

## 8. Make Flows Observable and Documented

In a request/response system you can read the call chain. In an event-driven system, the flow exists only in the topics and subscriptions, so you have to make it visible.

✅ **Good:** propagate a correlation or trace ID in event headers and log it in every consumer. Alert on consumer lag and on the age of the oldest unprocessed event, not just on errors. Document topics, schemas, producers and consumers in a catalogue, for example with [AsyncAPI](https://www.asyncapi.com/).

❌ **Bad:** a customer asks why their order was never assigned a courier, and nobody can tell whether dispatch received the event, failed on it or is still 40 minutes behind.

Monitor business outcomes too: "orders placed but not accepted within 10 minutes" catches failures that no single service sees.

Try it in a test environment: stop the dispatch consumer, place ten orders, restart it with one deliberately malformed event in the batch. Every valid order should get exactly one courier, and the bad one should land in the dead-letter topic with an alert. The [Kafka](/handbook/cheat-sheets/kafka/) and [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) cheat sheets summarize the concepts used here.

[CloudEvents specification](https://cloudevents.io/) · [AsyncAPI](https://www.asyncapi.com/) · [Apache Kafka documentation](https://kafka.apache.org/documentation/) · [Debezium outbox event router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)

## Checklist

- Name events as past-tense business facts, one type per meaningful change.
- Use a standard envelope with event ID, type, source, time and subject.
- Include the data consumers need, and leave out internals and unneeded personal data.
- Register schemas, enforce compatibility and version breaking changes.
- Key events by the entity whose order matters, and watch for hot keys.
- Publish through an outbox or CDC in the same transaction as the change.
- Deduplicate by event ID and ignore stale versions in every consumer.
- Use bounded retries, a dead-letter topic and tested replay.
- Propagate trace IDs, alert on lag and document flows in a catalogue.
