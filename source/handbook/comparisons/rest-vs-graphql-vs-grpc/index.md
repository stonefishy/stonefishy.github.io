---
title: REST vs GraphQL vs gRPC
layout: sheet
area: APIs
technologies: [REST, GraphQL, gRPC, HTTP]
updated: 2026-12-25
choices: ['REST', 'GraphQL', 'gRPC']
criteria: ['Cacheable resources', 'Client-selected fields', 'Typed streaming calls']
diagramSection: Which One Should You Choose?
description: Compare REST, GraphQL and gRPC on contracts, caching, streaming and tooling, then serve departures and live bus positions in a public transit app.
---

You're standing at a bus stop and open the transit app. The phone shows the next three departures. The departure board in the station hall shows twelve, with platforms and route colors. Meanwhile, every bus on the road reports its GPS position every few seconds.

That's three API consumers with very different needs. REST, GraphQL and gRPC can each serve all of them, but not equally well. Let's look at what each one is, how they differ, and how they'd handle the same transit feature.

## Key Points

- REST models resources on plain HTTP, so browsers, CDNs and shared caches work with it without extra libraries.
- GraphQL exposes one typed schema and lets each client pick its fields, at the cost of harder caching and resolvers that can fan out into many backend reads.
- gRPC uses Protobuf contracts over HTTP/2 for compact, typed calls and built-in streaming, but browsers need gRPC-Web and a proxy or compatible server.
- You don't have to pick one: REST for public resources, GraphQL for screen-shaped reads, and gRPC between services and devices is a common mix.

## What Is REST?

REST (Representational State Transfer) is an architectural style that Roy Fielding described in his 2000 doctoral dissertation, based on how the web itself works. Its core model is **resources** identified by URLs, such as `/stops/4821/departures`, manipulated through a uniform interface: the HTTP methods `GET`, `POST`, `PUT`, `PATCH` and `DELETE`. Requests are stateless, and responses carry representations (usually JSON) with standard status codes and [cache headers](https://www.rfc-editor.org/rfc/rfc9111). Because it reuses plain HTTP, browsers, CDNs and proxies understand it without extra libraries.

## What Is GraphQL?

[GraphQL](https://graphql.org/learn/) is a query language and runtime that Facebook built in 2012 for its mobile apps and open-sourced in 2015. It's now maintained under the GraphQL Foundation. Its core model is a **typed schema** exposed through a single endpoint: the client sends a query naming exactly the fields it wants, and resolvers on the server fetch each field. Queries read data, mutations change it and subscriptions push updates. The schema doubles as documentation, and tools can validate queries before they ever reach production.

## What Is gRPC?

[gRPC](https://grpc.io/docs/what-is-grpc/core-concepts/) is a remote procedure call framework that Google open-sourced in 2015, based on its internal RPC system, and later donated to the Cloud Native Computing Foundation. Its core model is a **service contract** written in Protocol Buffers: you define methods and messages in a `.proto` file and generate typed clients and servers in many languages. Calls run over HTTP/2 with a compact binary encoding and support four shapes: unary, server streaming, client streaming and bidirectional streaming.

## Key Differences

| Dimension | REST | GraphQL | gRPC |
| --- | --- | --- | --- |
| Contract | Resources and representations; often described with OpenAPI. | One typed schema; the client chooses fields. | Protobuf services and messages with generated code. |
| Transport and payload | HTTP/1.1 or later, usually JSON. | Usually HTTP `POST` (or `GET`) with JSON. | HTTP/2 with binary Protobuf. |
| Performance and scale | Shared caches and CDNs can reuse eligible `GET` responses. | One round trip per screen, but resolvers can fan out into many backend reads. | Small payloads and multiplexed long-lived connections; efficient between services. |
| Streaming | Server-Sent Events or WebSockets alongside the API. | Subscriptions, typically over WebSockets. | Built-in client, server and bidirectional streams. |
| Browser support | Native. | Native over HTTP. | Needs gRPC-Web and a proxy or compatible server; streaming support is limited. |
| Ecosystem | Universal tooling, API gateways, OpenAPI generators. | Apollo, Relay, schema registries and codegen. | Code generators for many languages; a natural fit with service meshes. |
| Operations and cost | Version and evolve endpoints; caching cuts load. | Limit query depth and cost; batch resolver calls. | Manage `.proto` compatibility, deadlines and load balancing of long connections. |

The browser row matters more than it looks. If the consumer is a web page, gRPC usually needs an extra translation layer, while REST and GraphQL work directly.

## A Practical Scenario

{% image /assets/images/handbook/rest-graphql-grpc-transit.svg, width=640px, alt="A browser reads cached REST departures through a CDN, the mobile app sends one GraphQL query for selected fields, and buses stream positions to the tracking service over gRPC" %}

The requirement: **show live departures for stop `4821`, using real-time bus positions.** Let's solve the read side with REST and GraphQL, then the bus side with gRPC.

### REST: Cache the Departures

The departure board and the website ask for the same resource:

```http
GET /stops/4821/departures?limit=12 HTTP/1.1
Host: api.transit.example
```

The server replies with `Cache-Control: public, max-age=15` and an `ETag`. Hundreds of riders at the same stop now hit the CDN instead of your API, and after 15 seconds the CDN can revalidate with `If-None-Match` and get a `304 Not Modified` if nothing changed. Is 15 seconds too stale for a bus that's two minutes away? That's a product decision, but it's an easy one to tune.

### GraphQL: Let Each Screen Pick Its Fields

The phone only needs three departures and route numbers. The station board wants platforms and colors too. With a schema that exposes `stop`, the mobile app sends:

```graphql
query StopBoard($id: ID!) {
  stop(id: $id) {
    name
    departures(limit: 3) {
      route { shortName }
      expectedAt
    }
  }
}
```

The station board sends the same query with `limit: 12` and adds `platform` and `route { color }`. Neither client needs a new endpoint. One detail that's easy to miss: if the `route` resolver loads one route per departure, twelve departures mean twelve database calls. Batch them with a loader and check the query count. Caching is harder too, because every query is a `POST` to `/graphql`.

### gRPC: Stream the Bus Positions

Each bus sends a GPS fix every few seconds. Opening a new HTTP request per fix wastes bandwidth on a mobile data connection. A client-streaming RPC keeps one connection open:

```proto
syntax = "proto3";

package transit.v1;

import "google/protobuf/timestamp.proto";

service VehicleTracking {
  rpc ReportPositions(stream PositionReport) returns (ReportSummary);
}

message PositionReport {
  string vehicle_id = 1;
  double latitude = 2;
  double longitude = 3;
  google.protobuf.Timestamp recorded_at = 4;
}

message ReportSummary {
  uint32 accepted = 1;
  google.protobuf.Timestamp last_recorded_at = 2;
}
```

Generate the client for the on-board computer and the server for the tracking service from this one file. When the bus loses signal in a tunnel, the stream breaks. The `last_recorded_at` in the summary tells the bus where to resume. The tracking service then updates expected arrival times, and the REST and GraphQL reads above pick them up.

## Which One Should You Choose?

Choose **REST** for public, resource-shaped data that many clients read the same way and that benefits from HTTP caching, like departures. Choose **GraphQL** when several clients need different slices of related data and you want them to evolve without new endpoints. Choose **gRPC** for internal service-to-service calls and device streams where typed contracts, low overhead and streaming matter more than browser access.

You don't have to pick one for the whole system. Start with REST for the public API. Add GraphQL when you notice a new endpoint for every new screen, and use gRPC behind the scenes where streams and strict contracts pay off.

**Related:** [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/) · [API Security and Secure Coding](/handbook/best-practices/api-security/) · [Idempotency](/handbook/concepts/idempotency/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Service Mesh](/handbook/concepts/service-mesh/) · [Networking Cheat Sheet](/handbook/cheat-sheets/networking/)

[HTTP caching](https://www.rfc-editor.org/rfc/rfc9111) · [GraphQL queries](https://graphql.org/learn/queries/) · [gRPC core concepts](https://grpc.io/docs/what-is-grpc/core-concepts/)
