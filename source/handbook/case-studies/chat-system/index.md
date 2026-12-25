---
title: Design a Chat System
layout: sheet
area: Distributed Systems
technologies: [System Design, WebSocket, Kafka, Distributed Systems]
updated: 2026-12-25
description: Design a chat system for one-to-one and group messaging, covering WebSocket gateways and a connection registry, per-conversation ordering and message IDs, message storage, delivery and read receipts, offline push, presence and fan-out for large groups.
---

"Design a chat app. Users send messages one-to-one and in groups, see when messages are delivered and read, and get a notification when they're offline. It should work on phones and the web." That's the prompt. Unlike most request-response systems, chat keeps millions of long-lived connections open, and the server has to push to the right one. The hard parts are knowing where each user is connected, keeping messages in order, never losing one, and not melting when a message goes to a group of 50,000.

We'll cover requirements and estimates, the event API and data model, the architecture, and deep dives into ordering and IDs, storage, receipts and offline delivery, presence, and large-group fan-out.

## Key Points

- Clients hold a WebSocket to a stateless-ish gateway tier; a connection registry maps each user's devices to gateways so any server can reach them.
- Order messages per conversation with a sequence number assigned by a single writer, not by timestamps; clients use it to detect gaps and resync.
- Store history in a wide-column store partitioned by conversation and time bucket, because the access pattern is "append, then read the latest page".
- Track receipts as one "read up to sequence N" cursor per member, not as a flag on every message.
- Fan out per member for small groups, but switch to per-conversation pub/sub and pull-based unread counts for large groups.

## Requirements

### Functional

- Send and receive text messages in one-to-one chats and groups of up to 1,000 members; support broadcast-style channels with up to 100,000 members.
- Persist history and sync it across a user's devices (phone, tablet, web).
- Show sent, delivered and read states.
- Notify offline users through mobile and web push.
- Show online and last-seen presence for contacts.

### Non-Functional

- Message delivery to an online recipient within about 500 ms at p99 in the same region.
- No message loss once the sender sees "sent"; duplicates are filtered on the client.
- Messages appear in the same order for every member of a conversation.
- High availability for sending; presence may be stale by tens of seconds.

**Out of scope:** voice and video calls, attachment processing (media uploads go to object storage through pre-signed URLs and the message carries a reference), message search, and end-to-end encryption, which we discuss as a scope note at the end of the deep dives.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Messages sent | 50 million DAU × 40 messages/day = 2 billion/day ÷ 86,400 | ~23,000/s, ~70,000/s at 3x peak |
| Deliveries | Average 3 recipient devices per message | ~210,000 pushes/s at peak |
| Concurrent connections | 20% of DAU online at peak | 10 million WebSockets |
| Gateway hosts | Assume 100,000 connections per host; load-test yours | 100 hosts, ~150 with headroom |
| Storage | 2 billion × 300 bytes (body + metadata) | ~600 GB/day, ~220 TB/year before replication |
| Bandwidth in | 70,000/s × ~300 bytes | ~21 MB/s at peak, about 3x that outbound |

Storage and connection count, not request rate, drive this design.

## API and Data Model

Clients talk over a WebSocket ([RFC 6455](https://www.rfc-editor.org/rfc/rfc6455)) with JSON events, and use HTTP for history and device registration.

```json
{"type": "send", "clientMsgId": "0193f6c1-7a2e-7c41-9d1e-5b2f0a9c3e11",
 "conversationId": "conv_8812", "body": "Train is 10 minutes late"}

{"type": "accepted", "clientMsgId": "0193f6c1-7a2e-7c41-9d1e-5b2f0a9c3e11"}

{"type": "message", "conversationId": "conv_8812", "seq": 1042,
 "messageId": "0193f6c1-7b90-7f02-a1c4-3e6d8b2f9a07", "senderId": "u_17",
 "body": "Train is 10 minutes late", "sentAt": "2026-12-25T08:14:03.120Z"}

{"type": "read", "conversationId": "conv_8812", "upToSeq": 1042}
```

```http
GET /v1/conversations/conv_8812/messages?afterSeq=1000&limit=50
GET /v1/sync?since=<cursor>
POST /v1/devices        {"platform": "ios", "pushToken": "..."}
```

| Data | Store | Key | Columns |
| --- | --- | --- | --- |
| Messages | Cassandra | Partition `(conversation_id, month)`, clustering `seq DESC` | `message_id`, `sender_id`, `body`, `type`, `created_at` |
| Conversations and members | PostgreSQL | `conversation_id`; `(conversation_id, user_id)` | type, title, role, `joined_at` |
| Inbox | Cassandra | Partition `user_id`, clustering `last_activity DESC` | `conversation_id`, `last_seq`, preview |
| Read state | Cassandra | `(conversation_id, user_id)` | `delivered_seq`, `read_seq` |
| Connection registry | Redis | `conn:{user_id}` | set of `device_id → gateway_id`, short TTL |
| Presence | Redis | `presence:{user_id}` | status, `last_seen`, TTL 60 s |

## High-Level Design

{% image /assets/images/handbook/case-chat-system.svg, width=720px, alt="Chat system architecture with WebSocket gateways and a connection registry and a chat service writing to Kafka and a message store with delivery to online devices and push for offline devices" %}

**Follow a message.** The sender's app sends a `send` event on its WebSocket. The gateway authenticates the connection once at handshake, so it only forwards the event to the chat service. The chat service checks membership and publishes the message to Kafka, keyed by `conversation_id`. Once Kafka acknowledges the write, the sender gets `accepted` (one tick): from now on the message won't be lost.

A message processor consumes the partition, assigns the conversation's next `seq`, writes the message to the store, updates members' inbox rows and hands the message to delivery. The sender's devices receive the same `message` event with its final `seq`.

**Follow a delivery.** For each member, delivery looks up `conn:{user_id}` in the registry and sends the event to each gateway holding one of that user's devices, batched per gateway. The gateway writes it to the socket; the device replies with a delivered receipt. Members with no live connection go to the push service, which calls APNs, FCM or Web Push ([RFC 8030](https://www.rfc-editor.org/rfc/rfc8030)).

**Follow a reconnect.** A phone that was offline opens a WebSocket, registers in the registry, and calls `/v1/sync`. It gets the conversations whose `last_seq` is above its local cursor and fetches the missing ranges with `afterSeq`. Push notifications are only hints; sync is how messages actually arrive.

## Deep Dives

### Ordering and Message IDs

Timestamps can't order messages: phones have wrong clocks, and two servers receiving messages in the same millisecond can't agree which came first. A single global sequencer would order everything but becomes a bottleneck at 70,000 messages per second.

We only need order **within a conversation**, so we give each conversation its own sequence. Kafka keeps messages with the same key in order within a partition, and each partition has exactly one active consumer in the group, so the processor for that partition is the single writer for its conversations. It keeps the latest `seq` per conversation in memory, loads it from the store when it takes over a partition after a rebalance, and writes the message and the new `seq` together.

Each message carries three identifiers, each with one job:

| ID | Created by | Purpose |
| --- | --- | --- |
| `clientMsgId` | Sending device, before the first attempt | Idempotency: retries after a dropped connection are recognised and not stored twice |
| `messageId` | Server, time-ordered (UUIDv7 from [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562) or a Snowflake-style ID) | Globally unique reference for edits, reactions and deletes |
| `seq` | Message processor | Order inside the conversation; gaps tell a client to resync |

Delivery is at least once, so clients deduplicate by `messageId` and sort by `seq`. If a client sees 1040 then 1042, it fetches 1041 rather than waiting.

### Storing Message History

The access pattern decides the store: writes are append-only and heavy (70,000/s at peak), and reads are almost always "the latest 50 messages of this conversation" or "everything after `seq` N".

- **Sharded PostgreSQL or MySQL** works at smaller scale and gives transactions, but 220 TB a year of append-heavy data means many shards and constant rebalancing.
- **A wide-column store** such as Cassandra is designed for this shape: a partition key routes all of a conversation's messages to the same replicas, and the clustering key keeps them sorted on disk, so a page is one sequential read. Writes are cheap appends.

We choose the wide-column store and model the table around the query, as the [Cassandra data modeling guide](https://cassandra.apache.org/doc/latest/cassandra/developing/data-modeling/index.html) recommends. The month in the partition key keeps a busy group's partition from growing without limit; reading across a month boundary means querying two partitions. Membership and conversation metadata stay in PostgreSQL, where you want transactions and constraints.

### Receipts, Offline Push and Presence

**Receipts.** Storing "read by user X" on every message multiplies writes by group size. Instead, each member has one row with `delivered_seq` and `read_seq`. "Read up to 1042" is a single write, and it implies every earlier message. For one-to-one chats, the sender is told immediately; for groups, clients ask for "read by 14 of 20" on demand rather than receiving every member's update.

**Offline push.** When the registry has no connection for a member, delivery hands the event to the push service, which stores device tokens and respects mute settings. Collapse notifications per conversation (one "5 new messages" rather than five pushes) and drop invalid tokens when the provider reports them.

**Presence.** Each connected device refreshes `presence:{user_id}` every 30 seconds with a 60-second TTL; expiry means offline. Publish changes only to contacts who are online and have the user visible, and debounce flapping connections for a few seconds. Never fan presence out to large groups: show "312 online" from an approximate count on request.

### Fan-Out for Large Groups

For a 20-member group, per-member delivery is fine: 20 registry lookups and a handful of gateway calls. For a 100,000-member channel, one message becomes 100,000 lookups, inbox writes and pushes, and a busy channel does this many times a minute.

| Group size | Delivery | Unread counts | Push |
| --- | --- | --- | --- |
| Up to ~1,000 (assumption) | Per member, batched per gateway | Inbox row per member | Per member, collapsed |
| Large channels | Gateways subscribe to the channel's pub/sub topic for connected members who have it open | Computed on read: `last_seq - read_seq` | Digest or mentions only |

Write the message once, and let readers pull. Gateways that hold a connection with the channel open subscribe to its topic, so the cost is per gateway, not per member. Everyone else sees the channel's new `last_seq` when they next sync.

### Scope Note: End-to-End Encryption

With end-to-end encryption, devices encrypt for each recipient device and the server only stores and routes ciphertext. One-to-one chats commonly use a double-ratchet protocol, and [RFC 9420 Messaging Layer Security](https://www.rfc-editor.org/rfc/rfc9420) standardizes group key agreement. It changes the design: the server can't search, moderate or render previews, push payloads carry no plaintext, every device needs its own keys, and multi-device sync and history for new devices become key-management problems. Our routing, ordering and storage stay the same, but treat encryption as a separate design.

## Scaling and Reliability

**At 10x** (100 million connections), the gateway fleet grows linearly; spread connections with a load balancer and drain gateways slowly during deploys so millions of clients don't reconnect at once. Add Kafka partitions and processors; the registry and presence keys shard by user. Message storage grows to petabytes, so add tiered retention policies.

| Failure | Effect | Mitigation |
| --- | --- | --- |
| Gateway crash | Its connections drop | Clients reconnect with jittered backoff and sync by `seq` |
| Stale registry entry | Delivery to a dead gateway | Short TTL plus heartbeats; on failure treat as offline and push |
| Processor rebalance | Brief pause for some conversations | Reload last `seq` from the store; Kafka retains unprocessed messages |
| Store degraded | Processing slows | Kafka buffers; senders still get `accepted` |
| Reconnect storm | Gateways and auth overloaded | Jittered reconnects, connection rate limits, autoscaling ahead of drains |

**Monitor** send-to-deliver latency (p99), `accepted` latency, Kafka consumer lag per partition, connections per gateway, reconnect rate, push success rate and the share of deliveries that fall back to push. Consumer lag is the earliest sign that messages are arriving late.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Transport | WebSocket | Long polling or SSE | Two-way, low overhead per message on mobile |
| Ordering | Per-conversation `seq` from a single writer | Timestamps or a global sequencer | Correct order without a global bottleneck |
| Durability point | Kafka write before `accepted` | Store write before ack | Lower send latency; Kafka is durable and replays |
| History store | Wide-column, partition by conversation and month | Sharded SQL | Append-heavy writes and range reads by conversation |
| Receipts | Per-member `read_seq` cursor | Per-message flags | One write per read action, regardless of group size |
| Large groups | Write once, pub/sub per gateway, pull unread | Per-member fan-out | Cost grows with gateways, not members |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [Kafka cheat sheet](/handbook/cheat-sheets/kafka/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Idempotency](/handbook/concepts/idempotency/) · [SQL vs NoSQL](/handbook/comparisons/sql-vs-nosql/) · [Design a Notification System](/handbook/case-studies/notification-system/) · [Design a News Feed](/handbook/case-studies/news-feed/)

[RFC 6455 The WebSocket Protocol](https://www.rfc-editor.org/rfc/rfc6455) · [RFC 9420 Messaging Layer Security](https://www.rfc-editor.org/rfc/rfc9420) · [RFC 8030 Web Push](https://www.rfc-editor.org/rfc/rfc8030) · [Cassandra data modeling](https://cassandra.apache.org/doc/latest/cassandra/developing/data-modeling/index.html)
