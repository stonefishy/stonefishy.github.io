---
title: Kafka vs RabbitMQ
layout: sheet
area: Distributed Systems
technologies: [Kafka, RabbitMQ, Distributed Systems]
updated: 2026-12-25
choices: ['Kafka', 'RabbitMQ']
criteria: ['Replay retained events', 'Route work to workers']
diagramSection: Which One Should You Choose?
description: Learn how Kafka's retained log and RabbitMQ's acknowledged queues differ, and which one fits trip events and driver dispatch jobs in a ride-hailing app.
---

A ride-hailing app sends two very different kinds of messages. Trip events such as `TripRequested`, `DriverAssigned` and `TripCompleted` describe what happened, and pricing, fraud detection and analytics all want to read them. Dispatch jobs such as "offer trip `t-9031` to driver `512`" describe work that exactly one dispatcher should do, quickly, and then forget.

Both Apache Kafka and RabbitMQ can carry these messages. The question is what should happen to a message after someone has processed it. Let's take a look at how each broker answers that, then solve the same requirement with both.

## Key Points

- Kafka keeps records in a partitioned log after they're read, so independent consumer groups can each read, and replay, the same history.
- RabbitMQ routes messages to queues and removes each one when a consumer acknowledges it. TTL, dead-lettering and delivery limits are broker features.
- The two now overlap: Kafka share groups add queue-style consumption, and RabbitMQ streams add a replayable log.
- Kafka 4.x runs only in KRaft mode without ZooKeeper, and RabbitMQ 4.x replicates data only through quorum queues and streams.
- Choose by what should happen to a message after it's processed. Many systems run both.

## What Is Kafka?

[Apache Kafka](https://kafka.apache.org/documentation/#design) is a distributed event streaming platform. It was built at LinkedIn to move activity data, open-sourced in 2011 and later became a top-level Apache project. Its core model is a **partitioned, append-only log**: producers append records to a topic, the topic is split into partitions, and each consumer group keeps its own offset in each partition. Reading a record doesn't remove it. Retention by time or size, or log compaction by key, decides how long records stay. [Kafka 4.0](https://kafka.apache.org/blog/2025/03/18/apache-kafka-4.0.0-release-announcement/), released in March 2025, removed ZooKeeper, so clusters now run only in KRaft mode, where Kafka's own controllers manage metadata. The same release brought early access to share groups ([KIP-932](https://cwiki.apache.org/confluence/x/4hA0Dw), "Queues for Kafka"): several consumers work through the same partitions, acknowledge records individually and have their deliveries counted. Share groups became production-ready in [Kafka 4.2](https://kafka.apache.org/blog/2026/02/17/apache-kafka-4.2.0-release-announcement/), and [Kafka 4.4](https://kafka.apache.org/blog/2026/10/22/apache-kafka-4.4.0-release-announcement/) added dead-letter queues for them.

## What Is RabbitMQ?

[RabbitMQ](https://www.rabbitmq.com/docs) is a message broker written in Erlang and first released in 2007. It started as an implementation of AMQP 0-9-1 and also speaks MQTT and STOMP. Since RabbitMQ 4.0, [AMQP 1.0](https://www.rabbitmq.com/docs/amqp) is supported natively, without a plugin, and is the recommended protocol for new applications. Its core model is **routing to queues**: producers publish to an exchange, bindings route each message to one or more queues, and consumers receive deliveries and acknowledge them. Once a consumer [acknowledges](https://www.rabbitmq.com/docs/confirms) a message, it leaves the queue. [Quorum queues](https://www.rabbitmq.com/docs/quorum-queues) replicate data with Raft and are the default choice for a highly available queue. Classic queue mirroring was removed in RabbitMQ 4.0, so quorum queues and [streams](https://www.rabbitmq.com/docs/streams), an append-only, replayable log, are now the only replicated types.

## Key Differences

| Dimension | Kafka | RabbitMQ |
| --- | --- | --- |
| Core model | Partitioned log; records stay until retention or compaction removes them. | Exchanges route messages to queues; acknowledged messages are removed. |
| Consumer progress | Each consumer group commits an offset per partition. | Each delivery is acknowledged, rejected or requeued individually. |
| Ordering | Ordered within a partition; choose the key carefully. | FIFO per queue, but several consumers and redeliveries change completion order. |
| Routing | Topic and key choose the partition; filtering happens in consumers. | Direct, topic, fanout and headers exchanges route on the broker. |
| Performance and scale | Built for high sustained throughput with batching and sequential disk writes; scale by adding partitions and brokers. | Low-latency delivery of individual messages; scale with more queues and consumers, and `prefetch` limits. |
| Per-message features | Share groups count deliveries and, since 4.4, can dead-letter records; otherwise retries and delays are built in the consumer or with extra topics. | TTL, dead-lettering, priorities and delivery limits are broker features. |
| Ecosystem | Kafka Connect, Kafka Streams and a large stream-processing ecosystem. | Many client libraries, plugins and protocols; Shovel and Federation link brokers. |
| Operations and cost | Plan partitions, retention storage and consumer lag monitoring; KRaft controllers replace ZooKeeper. | Watch queue depth, unacknowledged counts and memory alarms. |

Notice the "Consumer progress" row. In Kafka, progress belongs to the reader. In RabbitMQ, progress changes the queue itself. Most of the other rows follow from that difference. If you're curious why Kafka handles high volumes so well, [this earlier post on Kafka's throughput and latency](/2019/02/16/kafka-high-throughput-low-latency/) (in Chinese) walks through the design.

## A Practical Scenario

Here's the requirement. When a rider requests a trip in city `17`:

1. Offer the trip to a nearby driver. One dispatcher must handle each offer, an offer older than 15 seconds is useless, and a crashed dispatcher shouldn't lose it.
2. Record every trip event so pricing can recalculate last week's surge multipliers after a bug fix, without disturbing the fraud model reading the same events.

{% image /assets/images/handbook/kafka-trip-log-vs-dispatch-queue.svg, width=640px, alt="Kafka keeps trip events in a log read by pricing and fraud groups at different offsets, while RabbitMQ routes a dispatch job to one worker and removes it after acknowledgement" %}

Let's start with the trip events in Kafka. Produce them to a `trip-events` topic keyed by trip ID, so every event for one trip lands in the same partition and stays in order. The fraud model and pricing use different consumer groups. After fixing the surge calculation, start a new group at last Monday and write the results to a separate table:

```bash
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
  --group surge-backfill --topic trip-events \
  --reset-offsets --to-datetime 2026-12-14T00:00:00.000 --execute
```

The group must have no active members when you reset it. Did this touch the fraud model's position? No. Each group moves only its own offsets. One detail that's easy to miss: if `retention.ms` keeps only three days of events, resetting to last Monday can't bring the older records back. Check the topic settings before you promise a backfill.

Now the dispatch jobs in RabbitMQ. A topic exchange routes `dispatch.city.17` to a quorum queue for that city. The broker can drop stale offers and stop endlessly retrying a job that keeps crashing workers. Here's a consumer using the Python `pika` client:

```python
import pika

connection = pika.BlockingConnection(pika.ConnectionParameters("localhost"))
channel = connection.channel()
channel.queue_declare(
    queue="dispatch.city-17",
    durable=True,
    arguments={"x-queue-type": "quorum", "x-message-ttl": 15000, "x-delivery-limit": 3},
)
channel.basic_qos(prefetch_count=1)

def on_offer(ch, method, properties, body):
    send_offer_to_driver(body)  # your dispatch logic
    ch.basic_ack(delivery_tag=method.delivery_tag)

channel.basic_consume(queue="dispatch.city-17", on_message_callback=on_offer)
channel.start_consuming()
```

`prefetch_count=1` means a dispatcher holds one unacknowledged offer at a time, so a slow worker doesn't hoard jobs. If the worker dies before `basic_ack`, RabbitMQ redelivers the offer to another dispatcher. Quorum queues have defaulted to a delivery limit of 20 since RabbitMQ 4.0; we lower it to 3 so an offer that keeps crashing workers stops quickly. Configure a dead-letter exchange as well, or the broker simply drops the offer when it reaches the limit. Could the same driver then get the offer twice? Yes, so make `send_offer_to_driver` check whether the trip already has an open offer.

What if we swapped the brokers? Dispatch in Kafka would need a timeout and retry design in the consumer, or a share group. A share group gives you per-record acknowledgement, a delivery limit and, on 4.4, a dead-letter topic, but Kafka has no per-message TTL, so the dispatcher would still have to skip offers older than 15 seconds itself. Trip history in RabbitMQ would use a stream rather than a classic or quorum queue. Both are possible, just with more of the work on your side.

## Which One Should You Choose?

Choose **Kafka** when several independent consumers need the same history and you'll want to replay it, as with trip events, audit trails and analytics pipelines. Choose **RabbitMQ** when each message is a task for one worker and you want the broker to handle routing, acknowledgements, TTL and dead-lettering, as with dispatch offers, notifications and background jobs.

Many ride-hailing-sized systems run both. If you already operate one of them, try the other workload on it first: a RabbitMQ stream for trip history, or a Kafka share group for dispatch. Rebuild a week of surge pricing while new trips arrive, then kill a dispatcher mid-offer. Add a second broker only if the first one can't pass both tests at a reasonable operating cost.

**Related:** [Idempotency](/handbook/concepts/idempotency/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Kafka Cheat Sheet](/handbook/cheat-sheets/kafka/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Kafka vs Pulsar vs Cloud Queues](/handbook/comparisons/kafka-vs-pulsar-vs-cloud-queues/) · [Kafka Consumer Lag](/handbook/recipes/kafka-consumer-lag/)

[Kafka design](https://kafka.apache.org/documentation/#design) · [Kafka 4.0 release announcement](https://kafka.apache.org/blog/2025/03/18/apache-kafka-4.0.0-release-announcement/) · [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues) · [RabbitMQ AMQP 1.0](https://www.rabbitmq.com/docs/amqp)
