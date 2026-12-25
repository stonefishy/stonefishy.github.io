---
title: Design a Ride-Hailing Service
layout: sheet
area: Distributed Systems
technologies: [System Design, Distributed Systems, Redis, Kafka]
updated: 2026-12-25
description: Learn to design a ride-hailing backend that ingests frequent driver locations, finds nearby drivers with a geospatial index such as H3, assigns exactly one driver per trip and streams live updates to riders.
---

"Design the backend for a ride-hailing app. Riders request a ride from where they stand, nearby drivers get an offer, one accepts, and the rider watches the car approach on a map. Cover pricing and ETA at a high level."

The problem combines a very high write rate (every online driver reports a position every few seconds), fast spatial queries ("who is near this point?") and a strict rule: a trip gets exactly one driver, and a driver serves one trip at a time. We'll cover location ingestion, geospatial indexing with geohash, quadtrees and H3, matching, the trip state machine and real-time updates.

## Key Points

- Driver locations are **high-volume, short-lived data**: keep only the latest position in memory, overwrite it on each ping, and stream history to a log for analytics.
- A **geospatial index** turns "drivers within 2 km" into "drivers in these few cells". H3 hexagonal cells give uniform neighbor distances and a clean hierarchy.
- **Matching** ranks candidates by estimated time to pickup, not straight-line distance, and offers the trip to one driver at a time with a timeout.
- **Exactly one driver per trip** comes from conditional writes: a short lease on the driver and a compare-and-set on the trip row.
- The **trip state machine** in a durable database is the source of truth; WebSocket pushes are fast hints that clients can always reconcile.

## Requirements

### Functional

- Drivers go online and offline and send their location every few seconds while online.
- A rider sees a price quote and an ETA, then requests a ride.
- The system finds nearby available drivers and offers the trip; one driver accepts.
- Rider and driver both see live trip status and the other party's position until drop-off.
- Either side can cancel before pickup.

Out of scope: payments (see the payment system case study), ratings, ride pooling, scheduled rides, driver onboarding and turn-by-turn navigation.

### Non-Functional

- Matching should complete within a few seconds; location updates should be visible to the rider within about one ping interval.
- A trip is never assigned to two drivers, and a driver never holds two active trips.
- Location data can be slightly stale or occasionally lost; trip state cannot.
- Highly available per city: a failure in one region should not stop rides elsewhere.

## Capacity Estimates

All numbers are assumptions for the exercise.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Online drivers at peak | 1 million | 1M open driver connections |
| Location writes | 1M drivers ÷ 4 s ping interval | 250,000 writes/s at peak |
| Location ingress | 250k/s × 100 bytes per ping | About 25 MB/s |
| Trips | 10 million per day ÷ 86,400 s; × 3 for peak | About 115/s average, 350/s peak |
| Concurrent trips | 10M × 20 min ÷ 1,440 min per day = 139k; × 3 for peak | About 420k at peak |
| Rider pushes | 420k riders watching a driver, one update per 4 s | About 105,000 pushes/s |
| Live location store | 1M drivers × 200 bytes (position, status, cell) | About 200 MB, fits in memory |
| Location history | 100k/s average × 100 bytes × 86,400 s | About 860 GB per day |
| Trip records | 10M × 2 KB | About 20 GB per day |

The location path is write-heavy and disposable; the trip path is low-volume but must be correct. So the two paths use different storage with different guarantees.

## API and Data Model

Drivers and riders keep a WebSocket open to a gateway. Driver pings are small messages with a sequence number so stale updates can be dropped:

```json
{"type": "location", "driverId": "d_812", "lat": 52.5201, "lng": 13.4049,
 "heading": 90, "speedKmh": 31, "seq": 40211, "ts": "2026-12-25T08:00:04Z"}
```

Riders use HTTP for actions and receive state changes over the socket:

```http
POST /v1/quotes
{"pickup": {"lat": 52.5201, "lng": 13.4049}, "dropoff": {"lat": 52.5163, "lng": 13.3777}, "product": "standard"}

200 OK
{"quoteId": "q_55a", "fare": {"amount": "14.20", "currency": "EUR"}, "pickupEtaSec": 240, "expiresAt": "2026-12-25T08:02:00Z"}

POST /v1/trips
Idempotency-Key: 8f0e-41c2
{"quoteId": "q_55a"}

201 Created
{"tripId": "t_3001", "status": "MATCHING"}
```

The driver answers an offer over the socket:

```json
{"type": "offer_response", "offerId": "o_77", "tripId": "t_3001", "accept": true}
```

Live data lives in Redis, partitioned by city:

| Key | Value | Purpose |
| --- | --- | --- |
| `driver:{id}` | Hash: `lat`, `lng`, `status`, `cell`, `seq`, `ts`; TTL 30 s | Latest position; expires if the driver goes silent |
| `cell:{h3}` | Set of available driver IDs | Spatial lookup |
| `lease:driver:{id}` | Trip ID; set with `NX` and a 15 s expiry | Holds a driver while an offer is pending |

Trips live in PostgreSQL, sharded by city or `trip_id`:

| Table | Key | Main columns |
| --- | --- | --- |
| `trips` | `trip_id` | `rider_id`, `driver_id`, `status`, `version`, `pickup`, `dropoff`, `quote_id`, `fare`, timestamps |
| `trip_events` | `(trip_id, seq)` | `from_status`, `to_status`, `actor`, `at` (audit and outbox) |

## High-Level Design

{% image /assets/images/handbook/case-ride-hailing.svg, width=720px, alt="Ride-hailing architecture with driver pings through a WebSocket gateway into an H3 geo index and a trip service that uses matching and pricing" %}

**Follow a write.** A driver app sends a ping over its WebSocket. The gateway forwards it to the location service, which drops it if `seq` is older than the stored one, converts the coordinates to an H3 cell, and updates `driver:{id}`. If the driver has moved to a new cell, it also removes them from the old `cell:` set and adds them to the new one. The same ping is published to Kafka for history, ETA models and surge calculation.

**Follow a ride request.** The rider app calls the trip service with a quote. The trip service writes a `trips` row in `MATCHING` state and calls the matching service. Matching reads the cells around the pickup from the geo index, ranks the candidates by ETA, takes a lease on the best driver and sends an offer through the gateway. When the driver accepts, the trip service moves the trip to `DRIVER_ASSIGNED` with a conditional update, and the gateway pushes the change and then the driver's position to the rider.

Only the gateway holds connections; everything behind it keeps its state in Redis or PostgreSQL.

## Deep Dives

### Driver Location Updates

At 250,000 writes per second, the rule is to store as little as possible on the hot path.

- **Overwrite, don't append.** Matching only needs the latest position: one Redis hash write per ping. History goes to Kafka and is batched into cheap storage.
- **Partition by geography.** Each city or region gets its own Redis shard, so one busy city can't slow another.
- **Drop stale data.** Mobile networks reorder messages, so ignore pings with an older `seq`.
- **Let silence mean offline.** A TTL on `driver:{id}` removes drivers whose app crashed; matching checks that a candidate's hash still exists.
- **Throttle on the device.** Send at once on a big move or status change, otherwise every few seconds.

### Geospatial Indexing

The query is "available drivers near this point". Scanning a million positions per request is out, so we need an index. Three common options:

- **Geohash** encodes latitude and longitude into a base-32 string, where a longer shared prefix usually means closer points. It's easy to store in any key-value store, and Redis's `GEOADD` and `GEOSEARCH` keep points in a sorted set for exactly this kind of radius query. Its weaknesses are edges (two points a meter apart can fall in cells with different prefixes, so you must also query the neighboring cells) and rectangular cells whose shape changes with latitude.
- **Quadtree** recursively splits a region into four until each leaf holds at most N points, so it adapts to density. But it's an in-memory tree that must be rebalanced as drivers move, which is awkward at hundreds of thousands of updates per second.
- **H3** is a hierarchical hexagonal grid. It has 16 resolutions (0 to 15); each step divides a cell's area by about seven, and at resolution 9 an average hexagon covers about 0.1 km². Every hexagon's neighbors are at the same distance from its centre, which makes "k rings around this cell" (`gridDisk`) a good approximation of a circle. Cell IDs are 64-bit integers, and a cell's parent at a coarser resolution is computed with a few bit operations.

We choose **H3 at resolution 8 or 9**, stored as `cell:{h3}` sets. To search, compute the pickup cell, read the sets for `gridDisk(cell, 1)` and widen to `k = 2` or `3` if there are too few candidates. A coarse parent cell doubles as the shard key, so nearby cells share a shard. Geohash in Redis works fine for a smaller system; what matters most is querying neighbors and keeping each cell's set short.

### Matching, Dispatch and Assigning One Driver

Candidates from the index are ranked by **ETA to pickup**, because a driver 500 m away on the other side of a river can be further than one 1 km away on the same road. Computing road ETAs is expensive, so rank by straight-line distance first, then compute routed ETAs only for the top few.

Two dispatch styles:

- **Greedy, one offer at a time.** Offer to the best driver, wait up to a timeout (for example 15 seconds), then move on. Simple and easy to reason about.
- **Batch matching.** Collect requests and free drivers for a second or two, then solve an assignment problem for the whole area. Better overall pickup times in dense areas, but more complex and adds a small delay.

We start greedy. The hard part either way is correctness when two requests want the same driver, or a driver taps "accept" as the offer times out. We use two guards:

1. **A lease on the driver.** Before offering, matching runs `SET lease:driver:{id} {tripId} NX PX 15000`. Only one trip can hold the lease, and it expires on its own if matching crashes.
2. **A compare-and-set on the trip.** Acceptance is applied with a conditional update:

```sql
UPDATE trips
SET driver_id = 'd_812', status = 'DRIVER_ASSIGNED', version = version + 1
WHERE trip_id = 't_3001' AND status = 'MATCHING' AND version = 7;
```

If zero rows change, the trip was cancelled or already assigned, and the driver sees "offer expired". The lease keeps a driver from receiving two offers; the database condition is the final word on the trip. A database constraint (one active trip per driver, for example a partial unique index on `driver_id` where the status is active) closes the remaining gap if a lease expires early.

### Trip State Machine

Making states explicit prevents a whole class of bugs, such as charging for a trip that never started.

```text
REQUESTED → MATCHING → DRIVER_ASSIGNED → DRIVER_ARRIVED → IN_PROGRESS → COMPLETED
MATCHING → NO_DRIVERS_FOUND
REQUESTED | MATCHING | DRIVER_ASSIGNED | DRIVER_ARRIVED → CANCELLED
```

Every transition is a conditional update on `(status, version)` plus an insert into `trip_events` in the same transaction. A relay publishes those events to Kafka (the outbox pattern), so billing, notifications and analytics react to committed changes only. Rider retries use the `Idempotency-Key` on `POST /v1/trips`, so a flaky network can't create two trips.

### ETA and Pricing at a High Level

**ETA** comes from a routing engine over a road graph, with edge speeds from historical data adjusted by recent driver pings. Matching can use an approximate ETA; the rider's screen refreshes it as the driver moves.

**Pricing** is a base fare plus distance and time, multiplied by a demand factor computed per H3 cell from open requests versus available drivers over the last few minutes. The quote has an ID and an expiry, so the rider pays the price they saw.

### Real-Time Updates to Riders

Riders and drivers each keep one WebSocket to a gateway node, and a registry maps `user_id → gateway node`. When a trip changes state or the assigned driver moves, the service publishes to a channel keyed by `trip_id`, and the node holding the rider's socket forwards it.

Mobile sockets drop often. On reconnect, the client calls `GET /v1/trips/{id}` to read the current state, then resumes listening. Because the database is the source of truth, a missed push costs a few seconds of stale screen, never a wrong trip. Apps in the background get push notifications for key transitions such as "driver arrived".

## Scaling and Reliability

**At 10x scale** (10 million online drivers, 2.5 million pings per second):

- **Location writes** grow linearly; add Redis shards per region and Kafka partitions keyed by driver ID.
- **Gateways** scale horizontally, but deploys must drain connections gradually to avoid reconnect storms.
- **Hot cells** at airports and stadiums hold many drivers; cap the candidates read per cell.
- **Matching** follows trips, not pings, so it scales gently; batch matching pays off in dense areas.

**Failure modes and mitigations:**

| Failure | Mitigation |
| --- | --- |
| Redis shard lost | Rebuilt within one ping interval as drivers keep sending; matching pauses briefly in that region |
| Gateway node crashes | Clients reconnect to another node and re-read trip state |
| Matching crashes mid-offer | Leases expire; the trip is still `MATCHING` and another instance resumes it |
| Database primary fails | Failover to a replica; trip writes pause for seconds; locations are unaffected |
| Kafka lag | History and surge data lag; dispatch keeps working on live Redis data |

**Monitoring.** Track time to match (p50 and p99), match rate, offer acceptance rate, location ping lag, WebSocket reconnect rate and conditional-update conflicts on `trips`. Alert on match time and match rate per city, where a regional outage shows first.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Live location store | Redis hash per driver, latest only | Append every ping to a database | 250k writes/s of disposable data; history goes to Kafka |
| Spatial index | H3 cells at resolution 8 or 9 | Geohash or quadtree | Uniform neighbor distance and cheap hierarchy; geohash is fine at smaller scale |
| Dispatch | Greedy offer with timeout | Batch assignment | Simple first; batch later for dense areas |
| One driver per trip | Driver lease plus trip compare-and-set | Distributed lock only | The database condition stays correct even if a lease expires |
| Rider updates | WebSocket push plus state re-read | Client polling | Lower latency and load; re-read covers missed pushes |
| Partitioning | By city or region | Global cluster | Rides are local; failures stay contained |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [Redis cheat sheet](/handbook/cheat-sheets/redis/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Idempotency](/handbook/concepts/idempotency/) · [Consistency Models](/handbook/concepts/consistency-models/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Design a Chat System](/handbook/case-studies/chat-system/) · [Design a Payment System](/handbook/case-studies/payment-system/)

[H3 overview of the geospatial indexing system](https://h3geo.org/docs/core-library/overview) · [H3 cell statistics by resolution](https://h3geo.org/docs/core-library/restable) · [Redis GEOSEARCH command](https://redis.io/docs/latest/commands/geosearch/) · [Redis SET command with NX and PX](https://redis.io/docs/latest/commands/set/)
