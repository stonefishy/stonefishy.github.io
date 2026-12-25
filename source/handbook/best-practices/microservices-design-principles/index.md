---
title: Microservices Design Principles
layout: sheet
area: Architecture
technologies: [Microservices, Distributed Systems, APIs]
updated: 2026-12-25
description: Eight principles for microservices that stay correct under timeouts, duplicate messages and rolling deployments, from service boundaries and data ownership to outboxes and reconciliation.
---

Microservices split one application into independently deployable services that talk over the network. You gain independent releases and team ownership; you also inherit partial failures, duplicate messages and versions that run side by side. This guide covers where to draw service boundaries, who owns which data, and how to design calls and events so the system stays correct when the network doesn't cooperate.

Our example is a conference ticketing platform. The **Registration** service handles attendees and their registrations. The **Ticketing** service owns how many seats remain in each ticket tier. The early-bird tier has one seat left.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Boundaries around business capabilities | One capability, one team, one service. | Layer-shaped services make every feature cross several. |
| 2. One owner per business fact | Only one service writes each piece of data. | Shared writes race and freeze schemas. |
| 3. Make commands idempotent | Caller-chosen IDs; return the recorded result on retry. | Responses get lost; retries must be safe. |
| 4. Bound timeouts and retries | One deadline end to end; retry in one layer with jitter. | Layered retries multiply load during outages. |
| 5. Publish events with an outbox | Write the event in the same transaction as the change. | Database write and publish can't fail separately. |
| 6. Tolerate duplicates and reordering | Deduplicate by event ID; ignore stale events. | Brokers deliver at least once. |
| 7. Evolve contracts compatibly | Tolerant readers first, writers second, removals last. | Old and new versions run together. |
| 8. Make stuck work visible and recoverable | Alert on stuck business state; reconcile. | Healthy processes can still lose work. |

## 1. Draw Boundaries Around Business Capabilities

A service should own a business capability that one team can change without coordinating with others. Boundaries cut along technical layers force every feature to touch several services.

✅ **Good:** Registration, Ticketing, Payments and Badge Printing, each with its own API, data and team.

❌ **Bad:** a "database service", a "validation service" and a "notification service" that every feature must change together.

If two services always deploy together, they're one service split in the wrong place. The [Azure guide to microservice boundaries](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/microservice-boundaries) starts from domain analysis for the same reason. If you're not sure you need several services yet, read [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/) first.

## 2. Give Each Business Fact One Owner

Each piece of data should have exactly one service that writes it. Others ask that service or listen to its events.

✅ **Good:** only Ticketing changes `remaining` seats. Registration asks Ticketing for a hold and stores the result against the attendee's registration.

❌ **Bad:** Registration reads `remaining = 1` from Ticketing's database and writes back `0`.

Now imagine two attendees whose requests both read `1` before either writes. Both get a confirmation for the last early-bird seat. Shared tables also mean Ticketing can't change its schema without breaking Registration.

## 3. Make Commands Idempotent

Over a network, a request can succeed while its response is lost. The caller must be able to send it again without doing the work twice. Give each command a caller-chosen ID and let the owner apply it atomically.

✅ **Good:** Registration sends a hold with a stable ID:

```json
{"hold_id": "reg-81-line-1", "tier_id": "early-bird", "quantity": 1}
```

Ticketing decrements only if enough seats remain and records the hold in the same transaction, with a unique constraint on `hold_id`:

```sql
UPDATE ticket_tier
SET remaining = remaining - 1
WHERE tier_id = 'early-bird' AND remaining >= 1;
```

If the update affects no rows, the tier is sold out. If `hold_id` already exists, Ticketing returns the recorded result instead of subtracting again. A request that reuses the ID with a different quantity is rejected as a conflict.

{% image /assets/images/handbook/microservices-hold-retry.svg, width=640px, alt="Registration requests hold reg-81-line-1, the response times out, and the retry with the same hold ID returns the recorded hold while remaining seats stay at zero" %}

Notice that `remaining` stays at `0` after the retry in the picture.

❌ **Bad:** generating a new hold ID on every retry. The second request sees zero seats and tells the attendee the tier is sold out, while their seat sits in an orphaned hold.

## 4. Bound Timeouts and Retries Across the Call Chain

Every hop that retries on its own multiplies load during an outage. Three layers retrying three times each turn one request into 27 calls to a struggling service.

✅ **Good:** one overall deadline for the attendee's request, passed down to each call; one layer that retries, with exponential backoff and jitter; holds that expire after a stated time, such as 15 minutes to pay.

❌ **Bad:** the client, the API gateway and Registration each retrying the hold with no deadline.

The [Amazon Builders' Library article on timeouts and retries](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) explains why jitter matters: without it, clients that failed together retry together.

## 5. Publish Events With a Transactional Outbox

When Ticketing confirms a hold, Registration needs to know. Writing to the database and then publishing to a broker are two separate operations, and the service can crash between them.

✅ **Good:** insert the event into an `outbox` table in the same transaction as the hold. A separate relay reads the table and publishes to the broker, marking rows as sent.

❌ **Bad:** commit the hold, then call `broker.publish()`. If the process dies in between, the hold exists and nobody is told.

The relay may publish an event more than once, which leads to the next principle. See the [AWS transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) for implementation options.

## 6. Make Consumers Tolerate Duplicates and Reordering

Most brokers deliver at least once, and events from different partitions can arrive out of order. A consumer must reach the same state however many copies arrive.

✅ **Good:** Registration records each processed `event_id` with the registration update in one transaction and skips IDs it has seen. It ignores a `HoldConfirmed` for a registration that's already cancelled.

❌ **Bad:** incrementing `tickets_issued` on every `HoldConfirmed` message, so a redelivery issues a second badge.

## 7. Evolve Contracts Compatibly

During a rolling deployment, old and new versions of a service run at the same time, and consumers upgrade on their own schedules.

✅ **Good:** add an optional `seat_section` field to `HoldConfirmed`. Deploy readers that tolerate it first, then writers that send it. Remove a field only after no consumer reads it.

❌ **Bad:** renaming `quantity` to `seat_count` in one release. Old Registration instances read `null` and issue zero tickets until the rollout finishes.

## 8. Make Stuck Work Visible and Recoverable

Every service can pass its health check while an attendee still doesn't know whether they have a seat. Monitor business state, not just processes.

✅ **Good:** alert on the age of the oldest pending hold and outbox row, give support a way to look up a hold by `hold_id`, and run a reconciliation job that compares Ticketing holds with registrations and releases expired ones.

❌ **Bad:** dashboards that show CPU and HTTP 200s, while holds stay pending forever after a broker outage.

Try it in a test environment: stop the outbox relay, register an attendee, then restart it with an older Registration instance still running. The attendee should end up with exactly one ticket. The [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) and [Kafka](/handbook/cheat-sheets/kafka/) cheat sheets summarize the patterns used here.

[Azure microservice boundaries](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/microservice-boundaries) · [AWS transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) · [Timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)

## Checklist

- Align each service with a business capability owned by one team.
- Give every business fact exactly one writing service.
- Accept a caller-chosen ID on commands and return the recorded result on retries.
- Set one end-to-end deadline and retry in one layer with backoff and jitter.
- Write outgoing events to an outbox in the same transaction as the change.
- Deduplicate consumed events by ID and handle out-of-order delivery.
- Deploy tolerant readers before writers, and remove fields last.
- Alert on stuck business state and provide a reconciliation path.
