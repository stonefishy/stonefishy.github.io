---
title: Monolith vs Microservices
layout: sheet
area: Architecture
technologies: [Architecture, Microservices, Distributed Systems]
updated: 2026-12-25
choices: ['Monolith', 'Microservices']
criteria: ['Shared transactions', 'Independent releases']
diagramSection: Which One Should You Choose?
description: Compare a modular monolith with microservices on releases, consistency, scaling and operations, then book a veterinary appointment with a deposit in each.
---

A veterinary clinic chain lets pet owners book appointments online. Booking reserves a vet's time slot and holds a small deposit on the owner's card. A day before the visit, the system sends an SMS reminder.

Now the SMS provider changes its API, and the reminder fix has to wait for next week's release because the billing team is still testing a new payment option. Would splitting the system into microservices help? Let's look at what each architecture is, where they differ, and how each one handles the same booking.

## Key Points

- A monolith builds and deploys as one unit. A modular monolith keeps that, but gives each module its own tables and a small interface.
- Microservices let teams release and scale their parts independently, in exchange for network calls, separate databases and more to operate.
- Consistency is the real cost of a split: every transaction that crosses services becomes a saga with an outbox, retries and compensation.
- Start with a modular monolith, and extract parts that only need events, not a shared transaction, when release coupling really slows teams down.

## What Is a Monolith?

A monolith is an application built and deployed as **one unit**. All modules run in the same process, call each other in memory and usually share one database. It's the default way most applications start, and nothing about it is outdated. A **modular monolith** keeps that single deployment but draws firm boundaries inside it: each module owns its tables and exposes a small interface, so scheduling code can't reach into billing's internals. You get local transactions, simple debugging and one pipeline to run.

## What Is a Microservices Architecture?

[Microservices](https://martinfowler.com/articles/microservices.html) are an architectural style in which an application is split into small services, each organized around a business capability, **deployed independently** and owning its own data. The term was discussed by software architects in 2011 and popularized by James Lewis and Martin Fowler's 2014 article. Services talk over the network, through synchronous calls such as HTTP or gRPC or through events on a message broker. The goal is to let separate teams change, release and scale their parts without coordinating with everyone else.

## Key Differences

| Dimension | Modular monolith | Microservices |
| --- | --- | --- |
| Deployment and release | One deployable unit; every change ships together. | Each service ships on its own schedule if contracts stay compatible. |
| Data consistency | One database transaction can cover several modules. | Each service owns its data; cross-service changes need sagas, outbox and compensation. |
| Performance | In-process calls take nanoseconds. | Network calls add latency, serialization and partial failures. |
| Scaling | Scale the whole application, or move hot work to background workers. | Scale each service separately to its own load. |
| Failure isolation | A memory leak or exhausted pool can affect every module. | A crashing service stays contained, unless synchronous calls spread the overload. |
| Diagnosis | A stack trace often covers the whole operation. | Distributed tracing, correlation IDs and centralized logs become necessary. |
| Team structure | Works well for one or a few teams sharing a codebase. | Fits several teams that each own a capability end to end. |
| Operations and cost | One runtime, one database, one pipeline to monitor. | Many pipelines, a container platform, a broker and more on-call surface. |

Notice the consistency row. It's the one that decides how hard the split will be, because every transaction you break apart becomes a workflow you have to design and support. [ACID vs BASE](/handbook/concepts/acid-vs-base/) covers that trade-off in more detail.

## A Practical Scenario

{% image /assets/images/handbook/monolith-vs-microservices-clinic.svg, width=640px, alt="A modular monolith with scheduling, billing and reminder modules sharing one database, compared with three services that each own a database and exchange events through a broker" %}

The requirement: **when an owner books a slot, hold the slot and the deposit together, then send a reminder 24 hours before the visit.**

### Modular Monolith

Scheduling and billing live in the same application and the same database, so one transaction covers both. Here's a Spring sketch:

```java
@Transactional
public Appointment book(BookingRequest request) {
    Slot slot = slots.lockAvailable(request.vetId(), request.startsAt());
    Appointment appointment = appointments.save(Appointment.pending(request, slot));
    deposits.hold(appointment.id(), request.paymentToken());
    events.publishEvent(new AppointmentBooked(appointment.id(), slot.startsAt()));
    return appointment.confirm();
}
```

If the deposit hold throws a runtime exception, Spring rolls back the transaction and the slot is free again. There's no half-booked appointment to clean up. Notice that the hold is the last call that can fail: the payment provider isn't part of the database transaction, so anything after it would leave a hold behind on rollback. The reminders module listens with `@TransactionalEventListener`, which by default runs only after the commit succeeds, and schedules the SMS.

What about the SMS provider fix? Keep the provider client inside the reminders module, behind its own interface. The change still ships with the next release, but it only touches reminder code and tests. If the real delay is a slow shared test suite, splitting the deployment won't fix that on its own.

### Microservices

Now scheduling, billing and reminders are separate services with their own databases. The single transaction is gone, so the booking becomes a small saga:

1. Scheduling marks the slot `PENDING` and writes `SlotHeld` to an outbox table in the same local transaction.
2. Billing consumes `SlotHeld`, holds the deposit and publishes `DepositHeld` or `DepositFailed`.
3. Scheduling confirms the appointment, or releases the slot after a failure or a timeout.
4. Reminders consumes `AppointmentConfirmed` and schedules the SMS.

You may be wondering what the owner sees during step 2. A **Pending** badge, usually for a second or two. Decide what happens if billing is down for ten minutes: release the slot, or keep it held and retry? Make every consumer idempotent, because the broker may deliver the same event twice.

In return, the reminders team can switch SMS providers tonight, deploy only their service and roll back without touching billing.

## Which One Should You Choose?

Choose a **monolith**, ideally a modular one, when related changes must commit together, when one or two teams own the product and when you'd rather spend operations effort on features than on platform. Choose **microservices** when separate teams are regularly blocked by each other's releases, when parts of the system have very different scaling or availability needs, and when you can staff the tracing, messaging and on-call work they require.

For the clinic, start with the modular monolith and its single booking transaction. Extract reminders first if provider changes keep waiting on unrelated releases. It's a good candidate because it only needs events, not a share in the booking transaction. Measure release wait times before and after the split.

**Related:** [Domain-Driven Design](/handbook/concepts/domain-driven-design/) · [Distributed Transactions: 2PC vs Saga](/handbook/concepts/distributed-transactions/) · [Idempotency](/handbook/concepts/idempotency/) · [Microservices Design Principles](/handbook/best-practices/microservices-design-principles/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[Microsoft architecture styles](https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/) · [Microservices by Lewis and Fowler](https://martinfowler.com/articles/microservices.html) · [Transactional outbox pattern](https://microservices.io/patterns/data/transactional-outbox.html)
