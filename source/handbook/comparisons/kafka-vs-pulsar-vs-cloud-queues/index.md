---
title: Kafka vs Pulsar vs Cloud Queues
layout: sheet
area: Distributed Systems
technologies: [Kafka, Apache Pulsar, Amazon SQS, Amazon SNS, Google Pub/Sub, Azure Service Bus]
updated: 2026-12-25
choices: ['Kafka', 'Pulsar', 'Cloud queues']
criteria: ['High-volume replayable log', 'Many tenants, long retention', 'Low ops, task delivery']
diagramSection: Which One Should You Choose?
description: Compare Apache Kafka 4.x, Apache Pulsar and managed cloud queues such as Amazon SQS/SNS, Google Pub/Sub and Azure Service Bus on ordering, retention and replay, throughput, operations and cost, using match results from an online game.
---

An online multiplayer game finishes thousands of matches a minute. Each `MatchFinished` event must update the player's rating and the leaderboards, feed the anti-cheat service, and land in the analytics warehouse. Ratings must be applied **in order per player**, and when the anti-cheat team ships a new detection model, they want to rerun it over the last week of matches.

Apache Kafka, Apache Pulsar and managed cloud queues can all carry these events. They differ in what they keep, who runs them, and how far back you can go. Let's look at each option and then wire up the same match feed three ways.

## Key Points

- **Kafka** is a partitioned, replicated log. Consumers track offsets, so many teams read the same events and replay them within retention. Kafka 4.x runs without ZooKeeper.
- **Pulsar** separates stateless brokers from storage in Apache BookKeeper, with tenants and namespaces built in and tiered storage to object stores.
- **Cloud queues** (Amazon SQS/SNS, Google Pub/Sub, Azure Service Bus) remove the cluster from your on-call rota, but retention and replay are limited and ordering is opt-in.
- Ordering is always **per key**: a Kafka partition, a Pulsar key, an SQS message group, a Pub/Sub ordering key or a Service Bus session.

## What Is Kafka?

[Apache Kafka](https://kafka.apache.org/documentation/#design) is a distributed event streaming platform, created at LinkedIn and open-sourced in 2011. Its core model is a topic split into partitions, each an append-only log replicated across brokers. Producers choose a partition by key, and each consumer group commits its own offset, so reading doesn't delete anything; time- or size-based retention, or compaction by key, does. Since 4.0, Kafka runs only in KRaft mode with no ZooKeeper, 4.2 made [share groups](https://kafka.apache.org/blog/2026/02/17/apache-kafka-4.2.0-release-announcement/) (queue-style consumption) production-ready, and tiered storage can move older segments to object storage. The latest release at the time of writing is [4.4.0](https://kafka.apache.org/community/downloads/) (October 2026).

## What Is Pulsar?

[Apache Pulsar](https://pulsar.apache.org/docs/next/concepts-architecture-overview/) started at Yahoo and became an Apache top-level project in 2018. Its core model splits serving from storage: **brokers** handle producers and consumers but hold no durable state, **bookies** in an Apache BookKeeper cluster store the log segments, and a metadata store (Oxia or ZooKeeper) coordinates the cluster. Topics live in `tenant/namespace/topic`, so quotas, retention and authorization are set per tenant or namespace. Subscriptions can be exclusive, failover, shared or key-shared, which gives you both streaming and queue behaviour, and [tiered storage](https://pulsar.apache.org/docs/next/tiered-storage-overview/) offloads sealed segments to S3, GCS or Azure Blob Storage while consumers keep reading them transparently. Pulsar 5.0 was released in October 2026.

## What Are Cloud Queues?

Cloud queues are managed messaging services you consume through an API, with no brokers to size or patch. **Amazon SQS** offers standard queues with best-effort ordering and [FIFO queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-fifo-queues.html) that order by message group; Amazon SNS fans one message out to several queues. **Google Cloud Pub/Sub** delivers topic messages to subscriptions, with ordering keys and seek to a timestamp or snapshot. **Azure Service Bus** provides queues and topics with dead-lettering, transactions and [sessions](https://learn.microsoft.com/en-us/azure/service-bus-messaging/message-sessions) for FIFO processing. Most of them remove a message once it is acknowledged; SQS keeps an unconsumed message for at most [14 days](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html).

## Key Differences

| Dimension | Kafka | Pulsar | Cloud queues |
| --- | --- | --- | --- |
| Core model | Partitioned log with consumer offsets | Topics on BookKeeper ledgers with subscriptions and cursors | Managed queues and pub/sub topics with per-message acknowledgement |
| Ordering | Per partition, chosen by key | Per partition; per key with Key_Shared subscriptions | Opt-in: SQS FIFO message groups, Pub/Sub ordering keys, Service Bus sessions |
| Retention and replay | Days to forever; tiered storage; reset offsets to replay | Namespace retention policies; tiered storage; reset cursors | Short windows; Pub/Sub seek covers its retention window, SQS and Service Bus don't replay acknowledged messages |
| Throughput | Very high; scale by adding partitions and brokers | Very high; scale brokers and bookies separately | Scales automatically; FIFO modes have lower per-group or per-queue limits |
| Multi-tenancy | Topics, ACLs and quotas; tenants are a convention | Tenants and namespaces built in | One queue or topic per use case, isolated by cloud accounts and IAM |
| Operations burden | Brokers and KRaft controllers, or a managed service (MSK, Confluent Cloud, Event Hubs Kafka API) | Brokers, bookies and the metadata store, or a managed service | None for infrastructure; you manage quotas, IAM and dead-letter queues |
| Cost model | Provisioned brokers and storage | Provisioned brokers, bookies and storage | Per request or per throughput unit; cheap at low volume, grows with traffic |

Retention is the row that decides our replay requirement. Kafka and Pulsar keep events after they are consumed; most cloud queues don't.

## A Practical Scenario

The requirement: **deliver each `MatchFinished` event, keyed by player, to the rating, anti-cheat and analytics services, in order per player, and let anti-cheat replay the last 7 days.**

### Kafka: One Topic, Three Consumer Groups

```bash
kafka-topics.sh --bootstrap-server broker1:9092 --create \
  --topic match-finished --partitions 48 --replication-factor 3 \
  --config retention.ms=604800000 --config min.insync.replicas=2
```

The producer uses `player_id` as the key, so all events for player 8812 go to one partition, in order. Rating, anti-cheat and analytics each use their own consumer group. To replay, anti-cheat resets its group to a timestamp:

```bash
kafka-consumer-groups.sh --bootstrap-server broker1:9092 --group anti-cheat \
  --topic match-finished --reset-offsets --to-datetime 2026-12-18T00:00:00.000 --execute
```

### Pulsar: A Namespace per Game, Key_Shared Consumers

```bash
pulsar-admin tenants create arena-games
pulsar-admin namespaces create arena-games/matches
pulsar-admin namespaces set-retention arena-games/matches --time 7d --size -1
pulsar-admin namespaces set-offload-threshold arena-games/matches --size 10G
```

Each service has its own subscription on `persistent://arena-games/matches/match-finished`. The rating service uses a **Key_Shared** subscription, so it can run many consumers while each player's events still go to one consumer in order. Retention keeps acknowledged messages for 7 days, older segments move to object storage, and anti-cheat replays by resetting its subscription cursor to a timestamp.

### Cloud Queues: SNS FIFO Fan-Out to SQS FIFO

```bash
aws sns create-topic --name match-finished.fifo \
  --attributes FifoTopic=true,ContentBasedDeduplication=true

aws sns publish --topic-arn arn:aws:sns:eu-west-1:123456789012:match-finished.fifo \
  --message file://match-551.json --message-group-id player-8812
```

Subscribe three SQS FIFO queues, one per service. The message group keeps each player's events in order. Replay is the gap: once the rating service deletes a message, it's gone. You'd add an archive, for example a fourth queue drained by a small job that writes every event to S3, and replay from there. On Google Cloud, a Pub/Sub topic with ordering keys and topic retention lets anti-cheat seek back instead; on Azure, Service Bus sessions keyed by player give ordering but not replay.

## Which One Should You Choose?

Choose **Kafka** when events are a shared, replayable history: high volume, many consuming teams, stream processing with Kafka Streams or Flink, and the large connector ecosystem. A managed Kafka service removes most of the cluster work.

Choose **Pulsar** when you serve many tenants or games from one platform, need retention that outgrows local disks, or want streaming and work-queue subscriptions on the same topic. Plan for operating three components, or use a managed offering.

Choose **cloud queues** when each message is a task, volumes are moderate, and you'd rather pay per request than run brokers. They fit background jobs, notifications and service-to-service commands well, and FIFO modes cover per-key ordering.

For our game, the 7-day replay points to Kafka or Pulsar. If the team is small and already all-in on one cloud, use its queues for the rating and analytics feeds and keep an S3 archive for anti-cheat replays. Test both paths: kill a consumer mid-batch and replay a day of matches before launch.

**Related:** [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Idempotency](/handbook/concepts/idempotency/) · [Kafka Consumer Lag](/handbook/recipes/kafka-consumer-lag/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Kafka Cheat Sheet](/handbook/cheat-sheets/kafka/)

[Kafka design](https://kafka.apache.org/documentation/#design) · [Pulsar architecture](https://pulsar.apache.org/docs/next/concepts-architecture-overview/) · [Amazon SQS FIFO queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-fifo-queues.html) · [Service Bus sessions](https://learn.microsoft.com/en-us/azure/service-bus-messaging/message-sessions)
