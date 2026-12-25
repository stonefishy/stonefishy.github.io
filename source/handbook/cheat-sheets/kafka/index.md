---
title: Kafka
layout: sheet
technologies: [Kafka]
area: Distributed Systems
updated: 2026-12-25
description: Review Kafka topics, partitions, replication, producers, consumer groups, delivery semantics and the surrounding ecosystem, with the settings and commands that go with each.
---

Why does adding consumers stop helping once you reach a certain number? How can Kafka promise exactly-once processing when networks drop acknowledgements? This sheet explains each Kafka concept in one line, the settings that control it, and the pairs that are easy to mix up. It reflects Apache Kafka 4.x, where KRaft has replaced ZooKeeper.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| Event (record) | A key, value, timestamp and optional headers. | The key decides the partition; the value is opaque bytes. |
| Topic | A named, append-only log of events. | Consumers read without deleting; many independent consumers can read the same topic. |
| Partition | An ordered, immutable sequence within a topic. | The unit of parallelism and ordering. Order is guaranteed only within a partition. |
| Offset | The position of a record in a partition. | Consumers track their own offsets, so they can rewind and replay. |
| Segment | A partition is stored as a series of log files. | Retention deletes or compacts whole segments. |
| Broker | A Kafka server that stores partitions and serves clients. | A cluster has several brokers; each partition lives on several of them. |
| KRaft controller | Brokers that manage cluster metadata with the Raft protocol. | Replaced ZooKeeper; Kafka 4.0 removed ZooKeeper support completely. |
| Producer | A client that writes records. | Batches and compresses records per partition. |
| Consumer | A client that reads records by polling. | Pull-based, so slow consumers don't overload the broker. |
| Consumer group | Consumers sharing a `group.id` that split a topic's partitions. | Each partition goes to one consumer in the group. Different groups each receive every record. |
| Retention | How long or how much data a topic keeps. | `retention.ms` (7 days by default) or `retention.bytes`. Independent of whether anyone has read it. |
| Log compaction | Keeps at least the latest record for each key. | `cleanup.policy=compact`. A record with a null value (tombstone) deletes the key. Used for changelogs and state. |

## Replication and Durability

| Concept | What it is | Key points |
| --- | --- | --- |
| Replication factor | Number of copies of each partition. | 3 in production. |
| Leader | The replica that handles writes (and, by default, reads) for a partition. | Leaders are spread across brokers to share load. |
| Follower | A replica that copies the leader. | Consumers can fetch from the nearest follower with rack awareness. |
| In-sync replicas (ISR) | Replicas fully caught up with the leader. | Only ISR members can become leader with no data loss. |
| `min.insync.replicas` | Minimum ISR size for an `acks=all` write to succeed. | With replication factor 3, set 2: survive one broker loss without losing acknowledged data. |
| High watermark | The highest offset replicated to all ISR members. | Consumers only see records up to it. |
| Unclean leader election | Letting an out-of-sync replica become leader. | Disabled by default; enabling it trades data loss for availability. |
| Tiered storage | Moves older segments to object storage such as S3. | Long retention without large broker disks. |

## Producers

| Setting or concept | What it does | Key points |
| --- | --- | --- |
| `acks=0` | Don't wait for any acknowledgement. | Fastest; records can be lost. |
| `acks=1` | Wait for the leader only. | Lost if the leader fails before followers copy it. |
| `acks=all` | Wait for all in-sync replicas. | The default since Kafka 3.0. Combine with `min.insync.replicas=2`. |
| Idempotent producer | The broker discards duplicates from producer retries. | Enabled by default since 3.0. Keeps order with up to 5 in-flight requests. |
| Transactions | Write to several partitions and commit consumer offsets atomically. | Requires `transactional.id`. Consumers use `isolation.level=read_committed`. |
| Partitioner | Chooses the partition. | Same key, same partition. Without a key, the sticky partitioner fills one batch at a time. |
| `linger.ms` and `batch.size` | Wait a little to fill bigger batches. | Higher throughput for slightly more latency. |
| `compression.type` | Compresses batches: `zstd`, `lz4`, `snappy` or `gzip`. | Saves network and disk; compression is per batch. |
| Retries and `delivery.timeout.ms` | Producer retries transient failures until the timeout. | Without idempotence, retries can duplicate records. |

## Consumers and Groups

| Setting or concept | What it does | Key points |
| --- | --- | --- |
| Partition assignment | Spreads partitions across the group's consumers. | Consumers beyond the partition count sit idle. Plan partitions for peak parallelism. |
| Rebalance | Reassigns partitions when consumers join, leave or fail. | Kafka 4.0 made the new consumer group protocol (KIP-848) generally available: the broker coordinates incremental rebalances. |
| Static membership | A fixed `group.instance.id` per consumer. | A restart within the session timeout doesn't trigger a rebalance. |
| Offset commit | Stores the group's position in the `__consumer_offsets` topic. | Commit after processing for at-least-once. |
| `enable.auto.commit` | Commits offsets periodically in the background. | Can commit records you haven't finished processing; commit manually for control. |
| `auto.offset.reset` | Where to start with no committed offset: `earliest` or `latest`. | `latest` is the default, so a new group skips existing data. |
| `max.poll.interval.ms` | Maximum time between `poll()` calls. | Exceed it and the consumer is removed from the group. Process faster or poll fewer records. |
| Consumer lag | Latest offset minus committed offset. | The key health metric; alert on it. |
| Share groups | Queue-style consumption (KIP-932): records are acknowledged individually and several consumers can share a partition. | Added in Kafka 4.x; Kafka 4.4 adds dead-letter queues for them. Check your version's status before relying on them. |

## Delivery Semantics

| Guarantee | How you get it | Risk |
| --- | --- | --- |
| At most once | Commit offsets before processing. | A crash loses records. |
| At least once | Process, then commit offsets. | A crash redelivers records, so consumers must be idempotent. |
| Exactly once (within Kafka) | Idempotent producer + transactions + `read_committed`, or Kafka Streams with `processing.guarantee=exactly_once_v2`. | Covers Kafka-to-Kafka processing only. |
| Effectively once (to external systems) | At least once plus idempotent writes: upsert by key, or store offsets with the data. | External side effects such as emails still need deduplication. |

## Ecosystem

| Component | What it does | Key points |
| --- | --- | --- |
| Kafka Connect | Framework for source and sink connectors. | Moves data between Kafka and databases, S3 or Elasticsearch without custom code. Supports single message transforms and dead-letter topics. |
| Debezium | CDC source connectors reading database logs. | Streams row changes into Kafka; often used with the outbox pattern. |
| Kafka Streams | Java library for stream processing inside your application. | Stateful joins, windows and aggregations backed by changelog topics. No separate cluster. |
| Apache Flink | Distributed stream processing engine. | Larger stateful pipelines, event time and SQL. |
| Schema Registry | Stores Avro, Protobuf or JSON schemas and checks compatibility. | Producers and consumers evolve independently with backward or forward compatibility. A Confluent component, not part of Apache Kafka. |
| MirrorMaker 2 | Replicates topics between clusters. | Disaster recovery and cross-region aggregation. |
| Managed services | Amazon MSK, Confluent Cloud, Azure Event Hubs (Kafka API), Google Cloud Managed Service for Apache Kafka. | |

## Design Patterns

| Pattern | How it works | Key points |
| --- | --- | --- |
| Choosing a key | Records with the same key go to the same partition. | Key by the entity whose order matters, such as `orderId`. A skewed key creates a hot partition. |
| Partition count | Upper bound on consumer parallelism. | Easy to add, impossible to reduce; adding partitions changes key-to-partition mapping. |
| Dead-letter topic | Send records that repeatedly fail to a separate topic. | Prevents one bad record blocking a partition. |
| Retry topics | Delayed retry topics before the dead-letter topic. | Retries without blocking the main topic. |
| Transactional outbox | Write the event to an outbox table in the same database transaction, then publish it with CDC. | Avoids the dual-write problem between the database and Kafka. |
| Event sourcing | Store state changes as events and rebuild state from them. | Compacted topics or a dedicated event store. |
| Idempotent consumer | Track processed event IDs or use upserts. | Makes at-least-once delivery safe. |

## Commands

| Task | Command |
| --- | --- |
| Create a topic | `kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders --partitions 6 --replication-factor 3` |
| Describe a topic | `kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic orders` |
| Change topic config | `kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics --entity-name orders --add-config retention.ms=86400000` |
| Produce from the console | `kafka-console-producer.sh --bootstrap-server localhost:9092 --topic orders --property parse.key=true --property key.separator=:` |
| Consume from the start | `kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --from-beginning --property print.key=true` |
| Show group lag | `kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing` |
| Reset group offsets | `kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group billing --topic orders --reset-offsets --to-earliest --execute` |
| Check the KRaft quorum | `kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status` |

Stop the group's consumers before resetting offsets; the command fails while the group is active. Use `--dry-run` first.

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Kafka / RabbitMQ | Durable, replayable log with consumer-tracked offsets; broker that routes messages and removes them once acknowledged. See [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/). |
| Topic / partition | Logical stream; physical ordered shard of it. |
| Consumer group / consumer | Logical subscriber that receives every record once; one member processing some of its partitions. |
| Partition count / replication factor | Parallelism; copies for durability. |
| Leader / ISR | The replica handling writes; replicas caught up enough to take over. |
| `acks=all` / `min.insync.replicas` | Producer waits for all current ISR; broker refuses the write if the ISR is too small. |
| Retention / compaction | Deletes by age or size; keeps the latest value for each key. |
| At least once / exactly once | Possible duplicates, handled by idempotent consumers; transactions within Kafka. |
| Auto commit / manual commit | Periodic, can commit unprocessed records; explicit after processing. |
| Kafka Streams / Kafka Connect | Process and transform data in your app; move data in and out of Kafka with connectors. |
| Kafka Streams / Flink | Library embedded in a Java app; separate distributed processing engine. |
| ZooKeeper / KRaft | External metadata service, removed in 4.0; built-in Raft metadata quorum. |
| Consumer group / share group | Exclusive partition ownership and ordered offsets; queue-style sharing with per-record acknowledgement. |

The [Apache Kafka documentation](https://kafka.apache.org/documentation/) covers every configuration in detail.
