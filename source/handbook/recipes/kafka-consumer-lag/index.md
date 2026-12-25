---
title: Kafka Consumer Lag
layout: sheet
area: Distributed Systems
technologies: [Kafka, Java]
flow: ['Describe the group', 'Find lagging partitions', 'Check group stability', 'Fix the bottleneck']
updated: 2026-12-25
description: Find out why a Kafka consumer group falls behind and fix slow processing, rebalance storms, poison messages and hot partitions.
---

The alert fires at 21:00, right when evening matches finish: `leaderboard-updater consumer lag > 200000`. Players finish games in a multiplayer title, the `match-events` topic fills up, and the leaderboards stay stale for twenty minutes. The brokers look healthy. So why is the consumer group falling behind?

Lag is the difference between the last offset written to a partition and the last offset the group committed for it. It only tells you *that* the group is behind. Let's work out *why*.

## Key Points

- Read lag **per partition**, not as one total. The shape of the lag tells you which cause you're dealing with.
- Lag on every partition usually means slow processing or too few consumers. Lag on one partition means a hot key or a stuck record.
- Adding consumers only helps up to the partition count. Extra members sit idle.
- A consumer that doesn't call `poll()` within `max.poll.interval.ms` is removed from the group, which triggers a rebalance and makes lag worse.
- Since Kafka 4.0 the new consumer group protocol (`group.protocol=consumer`) is generally available and makes rebalances incremental.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Lag per partition | `kafka-consumer-groups.sh --describe --group leaderboard-updater` | Where the lag is and who owns each partition |
| Group state | `... --describe --group leaderboard-updater --state` | Whether the group is `Stable` or keeps rebalancing |
| Members | `... --describe --group leaderboard-updater --members --verbose` | How many consumers you have and what each one owns |
| Consumer logs | `kubectl logs deploy/leaderboard-updater` | Poll timeouts, deserialization errors, retries |

## 1. Describe the Group

Run the describe command from a host that can reach the brokers:

```bash
bin/kafka-consumer-groups.sh --bootstrap-server kafka-1:9092 \
  --describe --group leaderboard-updater
```

The output looks something like this (illustrative values):

```text
TOPIC          PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG      CONSUMER-ID        HOST         CLIENT-ID
match-events   0          9120400         9124010         3610     updater-a-7f1c...  /10.0.4.11   updater-a
match-events   1          9087700         9091950         4250     updater-b-29de...  /10.0.4.12   updater-b
match-events   2          6410020         8622480         2212460  updater-c-c04a...  /10.0.4.13   updater-c
match-events   3          9101180         9105300         4120     updater-a-7f1c...  /10.0.4.11   updater-a
```

Run it again a minute later. Is `CURRENT-OFFSET` moving on every partition? A partition whose offset doesn't move at all is stuck. A partition that moves but falls further behind is too slow.

Here partition 2 stands out. That pattern points at the partition itself, not at the whole group.

## 2. Check Whether the Group Is Stable

```bash
bin/kafka-consumer-groups.sh --bootstrap-server kafka-1:9092 \
  --describe --group leaderboard-updater --state
```

If the state keeps flipping away from `Stable`, or the `CONSUMER-ID` values change between runs, you have a rebalance storm. Every rebalance pauses some or all partitions, so lag grows even if each consumer is fast.

A common trigger is a batch that takes longer than `max.poll.interval.ms` (default 300000 ms, five minutes) to process. The consumer misses its deadline, leaves the group, rejoins, and the cycle repeats. Look for a warning about the poll interval being exceeded in the consumer logs.

Two knobs control this in the [consumer configs](https://kafka.apache.org/40/configuration/consumer-configs/):

```properties
# Fewer records per poll() means each loop finishes sooner (default 500)
max.poll.records=100
# Allow more time between polls if single records are slow
max.poll.interval.ms=600000
```

Lower `max.poll.records` first. Raising the interval only hides a slow loop and delays detection of a truly dead consumer.

With the Kafka 4.x [consumer rebalance protocol](https://kafka.apache.org/40/operations/consumer-rebalance-protocol/), the broker drives assignment and only moves the partitions that need to move. Enable it on the client with `group.protocol=consumer` (the client default is still `classic`). In that mode `session.timeout.ms`, `heartbeat.interval.ms` and `partition.assignment.strategy` are no longer usable on the client; the broker settings `group.consumer.session.timeout.ms` and `group.consumer.heartbeat.interval.ms` take their place.

## 3. Look at the Slow Partition

For a single lagging partition, ask two questions.

**Is it a hot partition?** Compare log-end offset growth across partitions. If partition 2 receives far more records, the key is skewed. Perhaps every event of one huge tournament uses `tournamentId` as its key. Kafka keeps per-key ordering by sending the same key to the same partition, so one consumer has to handle all of it.

**Is it a poison message?** If `CURRENT-OFFSET` doesn't move at all and the logs show the same exception again and again, one record is failing and being retried forever. Read the record at that offset:

```bash
bin/kafka-console-consumer.sh --bootstrap-server kafka-1:9092 \
  --topic match-events --partition 2 --offset 6410020 --max-messages 1
```

## 4. Check Processing Time and Consumer Count

If lag grows evenly on every partition, the group simply can't keep up. Measure how long one batch takes in your consumer metrics or logs. Typical culprits are a synchronous database call per record, a slow downstream API, or a commit after every single record.

You can scale out, but only up to the partition count. With 12 partitions, a 13th consumer gets nothing:

```bash
kubectl scale deploy/leaderboard-updater --replicas=12
```

If you need more parallelism than that, process records concurrently inside each consumer (keeping order per key), or increase the topic's partition count. Adding partitions changes which partition a key maps to, so plan it rather than doing it mid-incident.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Slow processing | Lag grows evenly; batch duration is high | Batch database writes, add concurrency, remove per-record commits |
| Too few consumers | Fewer members than partitions, all busy | Scale up to the partition count |
| Rebalance storm | State not `Stable`; member IDs keep changing | Lower `max.poll.records`, use `group.protocol=consumer` |
| Poison message | One partition's offset is frozen; repeated exception | Catch the failure, send the record to a dead-letter topic, move on |
| Hot partition | One partition's log-end offset grows much faster | Choose a better key or spread very hot keys over several sub-keys |

A dead-letter topic (DLQ) is just another topic, for example `match-events.dlq`, where you publish the failed record with the error in its headers. Commit past the bad record only after the DLQ write succeeds, then replay it once the bug is fixed. Make the handler idempotent so a replay can't double-count a match.

## Verify the Fix

Run `--describe` every few minutes. Lag should shrink on every partition, `CURRENT-OFFSET` should advance on the previously stuck partition, and the group state should stay `Stable` with the same member IDs.

## Prevent It Next Time

- Alert on lag per partition and on lag *growth*, not just a fixed total. A spike that drains in seconds is fine.
- Prefer time-based lag where your tooling supports it; "five minutes behind" is easier to reason about than an offset count.
- Track rebalance frequency and poll-loop duration in consumer metrics.
- Build the DLQ path before you need it, and alert when records land there.
- Revisit the partition count as peak traffic grows; it is your ceiling for consumer parallelism.

**Related:** [Kafka Cheat Sheet](/handbook/cheat-sheets/kafka/) · [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Idempotency](/handbook/concepts/idempotency/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[Kafka: Managing consumer groups](https://kafka.apache.org/40/operations/basic-kafka-operations/) · [Kafka: Consumer rebalance protocol](https://kafka.apache.org/40/operations/consumer-rebalance-protocol/) · [Kafka: Consumer configs](https://kafka.apache.org/40/configuration/consumer-configs/)
