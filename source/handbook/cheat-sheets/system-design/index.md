---
title: System Design
layout: sheet
technologies: [System Design, Architecture]
area: Architecture
updated: 2026-12-25
description: Review the building blocks of system design, from requirements and estimation to load balancing, caching, data, messaging and reliability, with the trade-offs that are easy to confuse.
---

How do you go from "design a URL shortener" to a defensible architecture in 45 minutes? This sheet collects the building blocks, the numbers worth remembering and the trade-offs that come up in design discussions. Each row is one line so you can review it quickly; follow the links for depth.

## A Design Process

| Step | What to do | Output |
| --- | --- | --- |
| 1. Clarify requirements | Ask about users, core features and what is out of scope. | Three to five functional requirements. |
| 2. Non-functional requirements | Agree on scale, latency, availability, consistency and durability. | Targets such as "p99 under 200 ms, 99.9% availability". |
| 3. Estimate | Rough requests per second, storage and bandwidth. | Numbers that justify the design choices. |
| 4. Define the API and data model | Main endpoints or events and the core entities. | `POST /urls`, `GET /{code}`; a `urls` table. |
| 5. High-level design | Clients, load balancer, services, data stores, cache and queues. | A box-and-arrow diagram covering every requirement. |
| 6. Deep dives | Bottlenecks, scaling the hot path, failure modes. | Sharding key, cache strategy, retries and idempotency. |
| 7. Trade-offs | What you chose, what you gave up and what you'd change at 10x scale. | |

## Non-Functional Requirements

| Quality | Question to ask | Typical techniques |
| --- | --- | --- |
| Scalability | How many users and requests at peak? Read- or write-heavy? | Stateless services, horizontal scaling, caching, sharding. |
| Availability | How much downtime is acceptable? | Redundancy, multi-AZ, failover, health checks. |
| Latency | What response time do users need? | Caches, CDNs, data near users, asynchronous work. |
| Consistency | Must every read see the latest write? | Strong vs eventual consistency, quorums, read-your-writes. |
| Durability | Can we ever lose data? | Replication, backups, write-ahead logs. |
| Fault tolerance | What happens when a component fails? | Timeouts, retries, circuit breakers, bulkheads. |
| Security | Who can access what? | Authentication, authorization, encryption, rate limits. |
| Cost | What's the budget at this scale? | Right-sizing, tiered storage, autoscaling. |

## Numbers to Remember

| Availability | Downtime per year | Downtime per month |
| --- | --- | --- |
| 99% | 3.65 days | 7.3 hours |
| 99.9% | 8.77 hours | 43.8 minutes |
| 99.99% | 52.6 minutes | 4.4 minutes |
| 99.999% | 5.26 minutes | 26.3 seconds |

| Rough latency (order of magnitude) | Time |
| --- | --- |
| Main memory reference | 100 ns |
| SSD random read | 100 µs |
| Round trip within a data centre | 0.5 ms |
| Disk seek (HDD) | 10 ms |
| Round trip between continents | 150 ms |

| Estimation shortcut | Value |
| --- | --- |
| Seconds per day | About 86,400, so round to 10^5 |
| 1 million requests per day | About 12 requests per second |
| Peak traffic | Often 2–3x the average |
| Storage per year | Records per day × record size × 365 |

Two services each at 99.9% in series give about 99.8%. Redundant copies in parallel raise availability; dependencies in series lower it. See [SLO](/handbook/glossary/slo/).

## Scaling Building Blocks

| Block | What it does | Key points |
| --- | --- | --- |
| Vertical scaling | Bigger machines. | Simple; has a ceiling and a single point of failure. |
| Horizontal scaling | More machines behind a load balancer. | Needs stateless services; keep sessions in a shared store or token. |
| Load balancer | Spreads requests across healthy servers. | L4 (TCP/UDP) or L7 (HTTP routing, TLS termination). |
| Reverse proxy | Sits in front of servers: TLS, compression, caching, routing. | Nginx, Envoy, HAProxy. |
| API gateway | Single entry point: authentication, rate limiting, routing, aggregation. | Watch it doesn't become a bottleneck or a monolith. |
| CDN | Caches static and cacheable content at edge locations. | Cuts latency and origin load; use cache headers and versioned file names. |
| Cache | Keeps hot data in memory. | See the [Redis cheat sheet](/handbook/cheat-sheets/redis/) for patterns and failure modes. |
| Message queue | Decouples producers from consumers and absorbs spikes. | See the [Kafka cheat sheet](/handbook/cheat-sheets/kafka/). |
| Object storage | Cheap, durable storage for files and blobs. | Upload directly with pre-signed URLs; serve through a CDN. |
| Database replicas | Copies for reads and failover. | Replication lag; read your own writes from the primary. |
| Sharding | Splits data across databases by key. | Choose a key that spreads load; avoid cross-shard queries. See [Databases](/handbook/cheat-sheets/databases/). |
| Search index | Inverted index for text search. | Elasticsearch or OpenSearch, fed by CDC or events. |

## Load Balancing Algorithms

| Algorithm | How it picks a server | Good for |
| --- | --- | --- |
| Round robin | Next server in turn. | Similar servers and requests. |
| Weighted round robin | More requests to bigger servers. | Mixed instance sizes, canary releases. |
| Least connections | Server with the fewest active connections. | Long or uneven requests. |
| Least response time | Fastest healthy server. | Latency-sensitive services. |
| IP hash / consistent hashing | Same client or key to the same server. | Sticky sessions, cache locality. |
| Random with two choices | Pick two at random, use the less loaded. | Large fleets; simple and effective. |

## Data and Consistency

| Concept | What it is | Key points |
| --- | --- | --- |
| CAP theorem | During a network partition, choose consistency or availability. | See [CAP Theorem](/handbook/concepts/cap-theorem/). |
| PACELC | If Partitioned, choose A or C; Else choose Latency or Consistency. | Explains trade-offs even when the network is healthy. |
| Strong consistency | Every read sees the latest committed write. | Simpler to reason about; costs latency and availability. |
| Eventual consistency | Replicas converge if writes stop. | Higher availability; clients may see stale data. |
| Read-your-writes | A user always sees their own updates. | Route that user's reads to the primary for a short time. |
| Quorum | With N replicas, write to W and read from R. | `W + R > N` guarantees overlap with the latest write. |
| Consistent hashing | Keys and nodes on a ring; virtual nodes balance load. | Adding a node moves about 1/N of the keys. |
| Unique ID generation | Database sequences, UUIDs, or Snowflake-style IDs (timestamp + machine + sequence). | Snowflake IDs are sortable and need no coordination. |
| Distributed transactions | Two-phase commit, or sagas with compensating actions. | Prefer sagas across services. See [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/). |
| SQL vs NoSQL | Relations and transactions, or flexible schemas and horizontal scale. | Choose by access patterns and consistency needs, not fashion. |

## Communication

| Style | How it works | Use it for |
| --- | --- | --- |
| REST over HTTP | Resource-oriented request and response. | Public APIs and CRUD. |
| gRPC | Binary Protobuf over HTTP/2 with generated clients. | Low-latency service-to-service calls and streaming. |
| GraphQL | Clients ask for exactly the fields they need. | Varied front-end data needs. |
| WebSocket | Full-duplex connection kept open. | Chat, live collaboration and games. |
| Server-Sent Events | Server pushes events over HTTP. | One-way live updates, such as notifications or LLM tokens. |
| Long polling | Client waits on a request until data arrives. | Fallback when WebSockets aren't possible. |
| Webhook | The server calls your URL when something happens. | Integrations between systems. Verify signatures. |
| Message queue / pub-sub | Asynchronous messages through a broker. | Decoupling, buffering and fan-out. |

See [REST vs GraphQL vs gRPC](/handbook/comparisons/rest-vs-graphql-vs-grpc/) and [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/).

## Reliability Patterns

| Pattern | What it does | Key points |
| --- | --- | --- |
| Timeout | Stops waiting after a deadline. | Every remote call needs one; propagate deadlines downstream. |
| Retry with exponential backoff and jitter | Retries transient failures with growing, randomized delays. | Only retry idempotent operations; cap attempts. |
| Idempotency key | Client sends a unique key so repeated requests have one effect. | Essential for payments and order creation. |
| Circuit breaker | Stops calling a failing dependency for a while. | Fail fast instead of piling up threads. |
| Bulkhead | Isolates resources per dependency or tenant. | One slow dependency can't exhaust every thread. |
| Rate limiting | Caps requests per client. | Token bucket, leaky bucket, fixed or sliding window. Return HTTP 429. |
| Load shedding | Rejects low-priority work under overload. | Protects the core path. |
| Graceful degradation | Serves a reduced experience when parts fail. | Show cached recommendations instead of an error. |
| Health checks | Liveness and readiness endpoints. | Load balancers and orchestrators route around failures. |
| Redundancy and failover | Multiple instances, AZs or regions. | Active-passive or active-active. See [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/). |

## Rate Limiting Algorithms

| Algorithm | How it works | Trade-off |
| --- | --- | --- |
| Token bucket | Tokens refill at a fixed rate; each request takes one. | Allows bursts up to the bucket size. The most common choice. |
| Leaky bucket | Requests queue and leave at a fixed rate. | Smooth output; adds latency. |
| Fixed window | Count per time window. | Simple; allows double bursts at window edges. |
| Sliding window log | Store each request timestamp. | Accurate; uses more memory. |
| Sliding window counter | Weighted mix of current and previous windows. | Good accuracy at low cost. |

## Observability

| Signal | What it tells you | Tools |
| --- | --- | --- |
| Metrics | Aggregated numbers over time: rate, errors, duration (RED) or utilization, saturation, errors (USE). | Prometheus, CloudWatch. |
| Logs | Discrete events with context. | Structured JSON with request IDs. See [Logging Best Practices](/handbook/best-practices/logging-best-practices/). |
| Traces | One request's path across services. | OpenTelemetry, Jaeger, X-Ray. |
| SLI / SLO / SLA | What you measure; your target; your contractual promise. | Alert on error-budget burn, not on every spike. |

## Classic Problems

Each of these has a full walkthrough in [Case Studies](/handbook/case-studies/), from requirements and estimates to deep dives and trade-offs.

| Problem | Key ideas |
| --- | --- |
| URL shortener | Base62 IDs from a counter or hash, read-heavy cache, 301 vs 302 redirects, analytics through a queue. |
| Rate limiter | Token bucket in Redis with Lua for atomicity, per-user and per-IP keys. |
| News feed | Fan-out on write for normal users, fan-out on read for celebrities, feed cache per user. |
| Chat | WebSockets, connection gateway, per-conversation message ordering, offline delivery, read receipts. |
| Notification system | Queue per channel (push, SMS, email), retries, deduplication, user preferences. |
| Search autocomplete | Trie or prefix index, top-k per prefix, precomputed and cached. |
| File storage (Dropbox) | Chunking, deduplication by hash, metadata database, sync with change notifications. |
| Video streaming | Transcode to several bitrates, adaptive streaming (HLS or DASH), CDN delivery. |
| Ride hailing | Geospatial index (geohash or quadtree), frequent location updates, matching service. |
| Payment system | Idempotency keys, double-entry ledger, reconciliation, exactly-once processing. |
| Distributed cache | Consistent hashing, replication, eviction policy, hot keys. |
| Web crawler | URL frontier with politeness per host, deduplication, robots.txt, distributed workers. |

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Scalability / performance | Handles more load by adding resources; fast for a single request. |
| Latency / throughput | Time per request; requests per unit of time. |
| Availability / durability | The system answers; the data survives. |
| Vertical / horizontal scaling | Bigger machine; more machines. |
| L4 / L7 load balancer | Routes by IP and port; routes by HTTP content such as path or header. |
| Reverse proxy / API gateway / load balancer | Fronts servers generically; adds API concerns such as auth and quotas; distributes traffic. |
| Forward proxy / reverse proxy | Acts for clients going out; acts for servers coming in. |
| Cache / CDN | In-memory store near the application; edge cache near users. |
| Queue / pub-sub | Each message to one consumer; each message to every subscriber. |
| Strong / eventual consistency | Always the latest write; latest write eventually. |
| Push / pull model | Server sends data as it happens; client asks when it wants it. |
| Fan-out on write / on read | Precompute feeds when posting; build them when reading. |
| Stateless / stateful service | Any instance can serve any request; requests depend on data held by one instance. |
| SLA / SLO / SLI | Contract; target; measurement. |
| Monolith / microservices | One deployable unit; many independently deployable services. See [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/). |

For books and courses, see [System Design Resources](/handbook/resources/system-design-resources/).
