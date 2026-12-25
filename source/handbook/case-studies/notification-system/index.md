---
title: Design a Notification System
layout: sheet
area: Distributed Systems
technologies: [System Design, Kafka, Redis, PostgreSQL]
updated: 2026-12-25
description: Learn to design a multi-channel notification system covering user preferences and quiet hours, templating, per-channel queues and provider adapters, retries with idempotency and deduplication, rate limits, priority lanes and delivery tracking.
---

"Design a service that every team in the company can call to notify users. It must support push, SMS, email and an in-app inbox, respect each user's preferences, and never send the same message twice." That's the prompt. Our running example is a food delivery app: order updates ("your rider is two minutes away"), one-time login codes, weekly promotions and account security alerts.

We'll cover requirements, estimates, the API, the architecture and the hard parts: idempotency and deduplication, priority lanes, rate limits and quiet hours, and tracking delivery through provider webhooks.

## Key Points

- Accept a notification once, durably, and process everything after that asynchronously. The caller gets a `202 Accepted`, not a delivery promise.
- Split work into a queue per channel and per priority, so a slow email provider or a promotion blast can't delay a login code.
- Make every step idempotent: a client-supplied key on the request, a deterministic ID per notification and channel, and a "send once" check before calling a provider.
- Keep preferences, quiet hours and rate limits in one place, evaluated before anything is queued for a channel.
- Treat providers (APNs, FCM, an SMS gateway, an email service) as unreliable adapters with their own retry rules, and record their delivery callbacks as status events.

## Requirements

### Functional

- Internal services send a notification for a user (or a list of users) with a template name, data and a category such as `transactional`, `security` or `marketing`.
- Deliver over push (iOS and Android), SMS, email and an in-app inbox the app reads.
- Users choose channels per category and set quiet hours in their own time zone. Security alerts and login codes ignore quiet hours.
- Render localized templates owned by product teams.
- Expose delivery status per notification and per channel, including provider callbacks.

Out of scope: building the providers themselves, campaign authoring tools and audience segmentation. Marketing systems call us with a resolved list of users.

### Non-Functional

- Login codes and security alerts leave our system within 1-2 seconds at p99.
- At-least-once processing internally, but at most one delivery per notification per channel as seen by the user, as far as providers allow.
- High availability for intake (99.95%); a single provider outage must only affect its channel.
- Respect provider quotas and per-user frequency caps.

## Capacity Estimates

All numbers are assumptions for the example.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Users | 50 M registered, 10 M daily active | |
| Notifications per day | 10 M DAU × 5 transactional + 50 M × 1 marketing per week ÷ 7 ≈ 50 M + 7 M | ≈ 60 M/day |
| Average intake rate | 60 M ÷ 10^5 s | ≈ 600/s |
| Peak intake | Dinner rush plus a promotion blast, 10× average | ≈ 6,000/s |
| Channel sends | About 1.5 channels per notification | ≈ 9,000 sends/s at peak |
| Status storage | 60 M × 1.5 sends × 4 status events × 200 B | ≈ 72 GB/day, keep 30 days ≈ 2.2 TB |
| Inbox storage | 20 M in-app items/day × 1 KB, keep 90 days | ≈ 1.8 TB |

The write load is modest per second but bursty, so queues absorb the peaks. Status events are the largest data set, which suggests a write-friendly store with a TTL.

## API and Data Model

Senders call one endpoint and get an ID back immediately:

```http
POST /v1/notifications
Idempotency-Key: order-81723-rider-nearby
Content-Type: application/json

{
  "userId": "u_5521",
  "category": "transactional",
  "template": "rider_nearby",
  "data": { "minutes": 2, "orderId": "81723" },
  "priority": "high",
  "channels": ["push", "inapp"],
  "expiresAt": "2026-12-25T18:40:00Z"
}

202 Accepted
{ "notificationId": "ntf_01JG8K...", "status": "accepted" }
```

Providers report back through webhooks, which we normalize into status events:

```json
{ "notificationId": "ntf_01JG8K...", "channel": "sms", "providerMessageId": "SM9f...",
  "status": "delivered", "occurredAt": "2026-12-25T18:31:04Z" }
```

Core data:

| Store | Key | Contents |
| --- | --- | --- |
| `notifications` (PostgreSQL) | `id`, unique `(sender, idempotency_key)` | user, category, template, data, priority, expiry |
| `preferences` (PostgreSQL, cached in Redis) | `user_id` | channel opt-ins per category, quiet hours, time zone, locale |
| `devices` | `(user_id, device_token)` | platform, app version, last seen, invalid flag |
| `deliveries` (partitioned table or wide-column store) | `(notification_id, channel)` | state, attempts, provider message ID, timestamps |
| `inbox` | `(user_id, created_at)` | rendered title and body, read flag |

## High-Level Design

{% image /assets/images/handbook/case-notification-system.svg, width=720px, alt="Notification system architecture where the API stores requests and a dispatcher applies preferences and limits before routing to per-channel priority queues and provider adapters with webhooks updating delivery status" %}

**Follow a write.** The order service calls `POST /v1/notifications`. The API validates the payload, inserts the row with the unique idempotency key and publishes a `notification.accepted` event to Kafka through a transactional outbox, so the row and the event can't disagree. It returns `202`. If the same key arrives again, the insert conflicts and the API returns the original ID.

**Follow the dispatch.** A dispatcher consumes accepted events. It loads preferences and devices from a Redis cache backed by PostgreSQL, drops channels the user disabled, checks frequency caps, applies quiet hours (deferring marketing until the window ends) and writes one `deliveries` row per channel. It then publishes a job to the channel's queue for the right priority lane, such as `push.high` or `email.low`.

**Follow a send.** A push worker takes the job, renders the localized template, calls APNs or FCM through an adapter and records `sent` with the provider's message ID. In-app notifications are written straight to the inbox, and the app fetches them or receives a hint over an existing WebSocket. Later, the SMS or email provider calls our webhook with `delivered`, `bounced` or `failed`, and the status service updates the delivery row.

## Deep Dives

### Idempotency and Deduplication

Duplicates can appear at three points: the sender retries the API call, a worker crashes after calling the provider but before recording success, or two upstream events describe the same thing.

| Layer | Technique |
| --- | --- |
| Intake | Unique `(sender, idempotency_key)`; a retry returns the existing notification. |
| Dispatch | Delivery ID derived from `notification_id + channel`, inserted with `ON CONFLICT DO NOTHING`. |
| Send | Before calling a provider, atomically move the delivery from `queued` to `sending` (a conditional update). A redelivered job that finds `sending` or `sent` stops. |
| Content | A short-lived Redis key on `user + template + hash(data)` suppresses identical messages within, say, 10 minutes. |

There's still a gap: if a worker calls the provider and dies before writing `sent`, a retry may send again. You can narrow it with provider features, such as the APNs `apns-collapse-id` header that makes a later notification replace an earlier one on the device, but you can't close it completely over a network. Accept a rare duplicate for push and email; for SMS login codes, a duplicate is harmless as long as both codes are valid. A stale `sending` row older than a timeout goes back to `queued` for a retry. See [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/).

### Priority Lanes and Per-Channel Queues

One shared queue is simple, but a marketing blast of 5 million emails would sit in front of every login code. Options:

- **Priority field in one queue:** Kafka doesn't reorder by priority, so this doesn't help there; RabbitMQ priority queues do, within limits.
- **Separate topics per channel and priority:** `push.high`, `push.low`, `sms.high`, `email.low`, each with its own consumer group and capacity.
- **Weighted fair queuing in workers:** workers read from several lanes with weights.

We choose separate topics with dedicated consumers for high priority. A provider outage then backs up only that channel's topics, and high-priority consumers are never starved by low-priority work. Jobs carry `expiresAt`; a "rider is nearby" push that's 20 minutes late is dropped rather than sent.

### Rate Limits, Preferences and Quiet Hours

There are two kinds of limits. **Per-user caps** protect users: no more than, for example, three marketing messages a day. **Per-provider limits** protect us from throttling: an SMS account or sender number has a send rate. We keep both as token buckets in Redis (see [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/)). A worker that can't take a provider token leaves the job in the queue and backs off instead of failing it.

Quiet hours are evaluated in the user's time zone at dispatch time. Marketing is deferred to a delay queue (or a scheduled-job table polled by time) until the window ends; order updates still go to the in-app inbox but not to push; security categories bypass the rule. Putting these rules in the dispatcher, not in each sender, keeps them consistent.

### Retries and Delivery Tracking

Each adapter classifies provider responses:

| Response | Action |
| --- | --- |
| Timeout, 5xx, 429 | Retry with exponential backoff and jitter, honouring `Retry-After`; give up at the expiry time. |
| Invalid or unregistered device token | Mark the token invalid; don't retry. |
| Hard email bounce, SMS to an invalid number | Mark the address undeliverable and suppress future sends. |
| Payload or template error | Send to a dead-letter topic and alert the owning team. |

"Accepted by the provider" isn't "delivered". Apple describes APNs as best effort: it may reorder notifications and, while a device is offline, stores only one notification per app. SMS and email providers report the outcome later through callbacks. The status service verifies webhook signatures, maps provider IDs back to deliveries and only moves statuses forward (`delivered` never goes back to `sent`), because callbacks can arrive late or out of order.

## Scaling and Reliability

**At 10x** (60,000 notifications/s at peak) the bottlenecks are preference lookups, the deliveries table and provider quotas. Cache preferences with explicit invalidation, partition deliveries by notification ID and expire them after 30 days, add Kafka partitions and workers per channel, and spread SMS across several sender numbers or providers. Provider quotas are a contract question as much as an engineering one.

**Failure modes:**

| Failure | Mitigation |
| --- | --- |
| Provider outage | Circuit breaker per provider; fail over to a second provider for SMS and email; let push lanes back up. |
| Redis unavailable | Read preferences from PostgreSQL with a short timeout; skip frequency caps for security, defer marketing. |
| Worker crash mid-send | Conditional state update plus queue redelivery; rare duplicates accepted. |
| Poison message | Bounded retries, then dead-letter topic. |
| Webhook flood after an outage | Queue webhooks before processing; status updates are idempotent. |

**Monitoring:** intake-to-provider latency per priority lane (the main [SLI](/handbook/glossary/sli/)), queue lag per topic, provider error and throttle rates, delivery rate from callbacks, invalid-token rate, and duplicates caught by the send-once check. Alert on high-priority lag and on a channel's delivery rate dropping, not on single failures.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Intake | Async `202` with outbox | Synchronous send | Senders shouldn't depend on provider latency or availability. |
| Queues | Topic per channel and priority | One shared queue | Isolates slow providers and protects urgent messages. |
| Delivery semantics | At-least-once with send-once checks | Exactly-once | Not achievable across an external provider; dedup narrows the gap. |
| Preference checks | Central dispatcher | Each sender filters | One consistent place for opt-outs, quiet hours and caps. |
| Status store | Partitioned table with TTL | Same table as notifications | Status volume is several times higher and short-lived. |
| Broker | Kafka | RabbitMQ or a cloud queue | Replay and high throughput; per-message delay and priority are easier in RabbitMQ. See [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/). |

**Related:** [Idempotency](/handbook/concepts/idempotency/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Resilience](/handbook/best-practices/resilience/) · [Kafka Consumer Lag](/handbook/recipes/kafka-consumer-lag/) · [System Design](/handbook/cheat-sheets/system-design/)

[Apple: Sending notification requests to APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns) · [Twilio: Track outbound message status](https://www.twilio.com/docs/messaging/guides/track-outbound-message-status) · [RFC 8030 Generic Event Delivery Using HTTP Push](https://www.rfc-editor.org/rfc/rfc8030)
