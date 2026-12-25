---
title: Microservice Patterns
layout: sheet
technologies: [Microservices, Architecture, DDD]
area: Architecture
updated: 2026-12-25
description: Review microservice patterns for decomposition, data management, communication, resilience, deployment, observability and testing, with the problem each solves and the pairs that are easy to confuse.
---

How do two services keep data consistent without a shared transaction? Where should authentication happen when a request crosses ten services? This sheet lists the common microservice patterns, each with the problem it solves and its main trade-off, so you can review them quickly. Names follow Chris Richardson's [Microservice Architecture patterns](https://microservices.io/patterns/) where possible.

## Decomposition

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Decompose by business capability | How to split a system into services. | One service per capability such as Ordering, Billing or Shipping. |
| Decompose by subdomain (bounded context) | Where the model boundaries are. | Use DDD bounded contexts; each service owns its own model. See [Domain-Driven Design](/handbook/concepts/domain-driven-design/). |
| Strangler fig | Migrating a monolith without a big-bang rewrite. | Route features one at a time to new services behind a proxy until the monolith can be retired. |
| Anti-corruption layer | Integrating with a legacy or external model without polluting yours. | A translation layer at the boundary. |
| Modular monolith | Gaining modularity without distributed-system costs. | Clear modules in one deployable; split later if needed. See [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/). |

## Data Management

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Database per service | Services coupled through a shared schema. | Each service owns its data; others access it only through its API or events. |
| Shared database | Quick integration between services. | An anti-pattern for independent services: schema changes break others. |
| Saga | Business transactions that span several services without distributed locks. | A sequence of local transactions with compensating actions on failure. |
| Choreography saga | Coordinating a saga without a central controller. | Each service reacts to events. Loosely coupled, but the flow is hard to follow. |
| Orchestration saga | Making a saga's flow explicit. | An orchestrator tells each service what to do. Easier to track; a central component to maintain. |
| Transactional outbox | Updating the database and publishing an event atomically (the dual-write problem). | Write the event to an outbox table in the same transaction; a relay or CDC publishes it. |
| Change data capture (CDC) | Publishing changes without touching application code. | Debezium reads the database log and emits events. |
| CQRS | Queries that need data from several services or a different shape. | Separate write and read models; the read model is updated from events. See [CQRS](/handbook/concepts/cqrs/). |
| Event sourcing | Needing a complete history or rebuilding state. | Store events as the source of truth; derive current state. Pairs naturally with CQRS. |
| API composition | Querying data owned by several services. | A composer calls each service and joins the results in memory. Simple, but adds latency. |
| Idempotent consumer | At-least-once delivery producing duplicate effects. | Record processed message IDs or use natural idempotent operations. |

## Communication

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Synchronous request/response | A caller needs an immediate answer. | REST or gRPC. Creates temporal coupling: the callee must be up. |
| Asynchronous messaging | Decoupling services in time and absorbing load. | Commands or events through a broker such as Kafka or RabbitMQ. |
| Domain events | Telling other services that something happened. | Past-tense facts such as `OrderPlaced`; owners don't know who listens. |
| API gateway | Clients calling many services directly. | One entry point for routing, authentication, rate limiting and aggregation. |
| Backend for Frontend (BFF) | Web and mobile clients needing different APIs. | A gateway per client type, owned by that client's team. |
| Service discovery | Finding instances whose addresses change. | Client-side (the client queries a registry such as Eureka) or server-side (a load balancer or Kubernetes Service does it). |
| Service mesh | Retries, mTLS and telemetry in every service. | Sidecar or node proxies (Istio, Linkerd) handle networking outside the app code. |
| Sidecar | Adding cross-cutting capabilities without changing the app. | A helper container in the same Pod, such as a proxy or log shipper. |
| Consumer-driven contracts | Breaking API changes discovered too late. | Consumers publish expectations; providers verify them in CI (Pact). |

## Resilience

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Timeout | Waiting forever on a slow dependency. | Set one on every remote call, shorter than the caller's own timeout. |
| Retry with backoff and jitter | Transient failures. | Retry only idempotent operations; limit attempts to avoid retry storms. |
| Circuit breaker | Repeated calls to a failing service exhausting resources. | Closed → open after failures → half-open to test recovery. Resilience4j, Polly. |
| Bulkhead | One slow dependency consuming every thread or connection. | Separate pools per dependency. |
| Rate limiter | Callers overwhelming a service. | Limit at the gateway and in the service; return 429. |
| Fallback | Failures surfacing directly to users. | Cached data, default values or reduced features. |
| Dead-letter queue | Poison messages blocking a consumer. | Move repeatedly failing messages aside for inspection. |
| Health check API | Routing traffic to broken instances. | Liveness and readiness endpoints for the orchestrator and load balancer. |

## Deployment

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Service per container | Packaging services consistently. | One image per service; orchestrated by Kubernetes. See the [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/). |
| Serverless deployment | Running event-driven services without servers. | Lambda, Azure Functions, Cloud Run; mind cold starts and limits. |
| Rolling deployment | Updating without downtime. | Replace instances gradually; both versions run together for a while. |
| Blue-green deployment | Instant switch and rollback. | Two full environments; switch traffic at the load balancer. Costs double capacity briefly. |
| Canary release | Limiting the blast radius of a bad release. | Send a small share of traffic to the new version and watch metrics. |
| Feature flags | Separating deployment from release. | Turn features on per user or percentage; clean up old flags. |
| Externalized configuration | Different settings per environment without rebuilding. | Environment variables, ConfigMaps, a config server; secrets in a secrets manager. |
| Database migrations | Schema changes during rolling deploys. | Expand and contract: add new columns first, switch code, remove old columns later. |

## Observability

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Log aggregation | Logs scattered across instances. | Ship structured logs to one place. See [Logging Best Practices](/handbook/best-practices/logging-best-practices/). |
| Correlation ID | Following one request across services in logs. | Generate at the edge, propagate in headers, log everywhere. |
| Distributed tracing | Finding which service made a request slow. | OpenTelemetry traces with spans per hop. |
| Application metrics | Knowing whether services are healthy. | RED metrics per service; SLOs with error budgets. |
| Audit logging | Recording who did what for compliance. | Separate from debugging logs; tamper-evident storage. |

## Security

| Pattern | Problem it solves | Key points |
| --- | --- | --- |
| Access token at the gateway | Authenticating once at the edge. | The gateway validates the user token and forwards identity, often as a JWT. |
| Token propagation or exchange | Downstream services need the caller's identity. | Pass the token on, or exchange it for a narrower one (OAuth token exchange). |
| Service-to-service authentication | Trusting calls inside the network. | mTLS through a service mesh, or client-credentials tokens. |
| Per-service authorization | The gateway can't know every business rule. | Each service checks permissions on its own data. |

See the [Security cheat sheet](/handbook/cheat-sheets/security/) for OAuth flows and token validation.

## Testing

| Level | What it covers | Key points |
| --- | --- | --- |
| Unit tests | One class or function. | Fast, many of them. |
| Component tests | One service with its dependencies stubbed. | Testcontainers for real databases and brokers. |
| Contract tests | The API agreement between consumer and provider. | Replaces many slow end-to-end tests. |
| Integration tests | A service with real infrastructure. | |
| End-to-end tests | Several services together. | Slow and brittle; keep a few for critical journeys. |

## Anti-Patterns

| Anti-pattern | What goes wrong |
| --- | --- |
| Distributed monolith | Services must be deployed together because they're tightly coupled. |
| Shared database | Schema changes ripple across teams. |
| Chatty services | Many fine-grained synchronous calls per request add latency and failure points. |
| Nano-services | Services too small to justify their operational cost. |
| Synchronous call chains | A → B → C → D: availability multiplies down and latency adds up. |
| Dual writes | Writing to the database and a broker separately; one can fail. |
| No ownership | Services without a clear owning team decay. |

## Commonly Confused Patterns

| Patterns | Key difference |
| --- | --- |
| Choreography / orchestration | Services react to each other's events; a central orchestrator directs each step. |
| Saga / two-phase commit | Local transactions with compensation, eventually consistent; atomic commit with locks across participants. |
| Event / command | A fact that happened, for anyone; a request for one recipient to do something. |
| Event sourcing / CQRS | Store state as events; separate read and write models. They're often combined but independent. |
| Outbox / CDC | The application writes events to a table; a tool reads the database log. Often combined: CDC relays the outbox. |
| API gateway / service mesh | North-south traffic from clients; east-west traffic between services. |
| API gateway / BFF | One shared entry point; one entry point per client type. |
| Client-side / server-side discovery | The client picks an instance from a registry; a load balancer picks it. |
| Circuit breaker / retry | Stops calling a failing service; tries the call again. Use them together carefully. |
| Blue-green / canary | Switch all traffic at once; shift a small share first. |
| Rolling / blue-green | Gradually replace instances; switch between two complete environments. |
| Orchestration (Kubernetes) / orchestration (saga) | Scheduling containers; coordinating a business transaction. |
| Microservices / SOA | Small, independently deployable services with their own data; larger services often integrated through an enterprise service bus. |

[Microservices Design Principles](/handbook/best-practices/microservices-design-principles/) turns these patterns into design rules.
