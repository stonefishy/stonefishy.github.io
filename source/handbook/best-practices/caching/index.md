---
title: Caching Best Practices
layout: sheet
area: Architecture
technologies: [Caching, Redis, HTTP, CDN]
updated: 2026-12-25
description: Eight practices for caches that make systems faster without serving wrong data, covering what to cache, key design, TTLs, invalidation, stampede protection, HTTP caching, failure handling and monitoring.
---

A cache keeps a copy of data closer to where it's needed so that repeated reads are faster and cheaper. Every cache trades freshness for speed, and the hard part is deciding how much staleness you can tolerate and what happens when the cache is wrong, cold or down. This guide covers deciding what to cache, naming keys, choosing lifetimes, invalidating, protecting the origin, using HTTP caches and running the cache in production.

Our example is a public transit app. Riders look up timetables, live departure boards and their saved journeys. Timetables change a few times a year, live departures change every 30 seconds, and saved journeys belong to one rider.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Cache what's expensive and tolerates staleness | Decide freshness per kind of data. | Caching the wrong data adds bugs without speed. |
| 2. Put everything that changes the result in the key | Include version, locale and user scope. | Incomplete keys serve one user's data to another. |
| 3. Match TTLs to how stale data may be | Per data type, with jitter. | One global TTL is wrong for most data. |
| 4. Invalidate on write | Update the source, then delete or version the key. | Otherwise readers see old data until expiry. |
| 5. Protect the origin from stampedes | Single-flight rebuilds, serve stale while refreshing. | A popular key expiring can flood the database. |
| 6. Use HTTP caching deliberately | `Cache-Control`, `ETag`, `private` vs `public`, `Vary`. | Browsers and CDNs cache for free when told how. |
| 7. Treat the cache as optional | Short timeouts and fallback; never the only copy. | A cache outage shouldn't become a full outage. |
| 8. Measure and bound the cache | Hit ratio, latency, evictions, memory, value size. | A cache with a 10% hit ratio is just extra latency. |

## 1. Cache What's Expensive and Tolerates Staleness

Start from a measured problem: a slow query, an expensive upstream call or a hot read path. Then decide, for each kind of data, how old an answer may be before it's wrong.

✅ **Good**

| Data | Acceptable staleness | Cache? |
| --- | --- | --- |
| Timetables | Hours; invalidate on publish | Yes, in a CDN and Redis |
| Live departures | About 30 seconds | Yes, short TTL |
| Saved journeys | None after an edit | Per rider, invalidated on write |
| Ticket balance | None | No: read from the source |

❌ **Bad:** caching every API response for five minutes because "Redis is fast", including the rider's ticket balance right after a top-up.

If a stale value could cost someone money or access, don't cache it, or cache it only with explicit invalidation.

## 2. Put Everything That Changes the Result in the Key

The key must identify exactly one answer. Anything that changes the response, such as language, filters, API version or the user, belongs in the key.

✅ **Good:** `timetable:v3:line-42:2026-03-02:en`, `departures:stop-1187`, and `journeys:rider-5521`. The `v3` prefix lets a deployment that changes the cached format start with fresh keys.

❌ **Bad:** `journeys` as the key for "my saved journeys". The first rider's list is cached and returned to everyone.

User-specific data in a shared key is a privacy incident, not just a bug. Keep keys short but readable, and use a consistent `type:id:qualifier` pattern.

## 3. Match TTLs to How Stale Data May Be

The time to live is a promise about the maximum staleness. Set it per kind of data, and add a little randomness so keys created together don't expire together.

✅ **Good:** departures for 30 seconds, timetables for 6 hours plus invalidation on publish, and a random ±10% jitter on long TTLs.

```python
ttl = int(6 * 3600 * random.uniform(0.9, 1.1))
redis.set(key, payload, ex=ttl)
```

❌ **Bad:** one TTL of 24 hours for everything, warmed by a job at 03:00, so every key expires at 03:00 the next day and the database takes the full load at once.

Every cached value should have a TTL, even when you also invalidate explicitly. It limits the damage of a missed invalidation.

## 4. Invalidate on Write

With the cache-aside pattern, the application reads the cache, falls back to the database on a miss and fills the cache. When data changes, update the database first, then delete the key.

✅ **Good**

```python
def rename_saved_journey(rider_id, journey_id, name):
    db.update_journey_name(rider_id, journey_id, name)
    redis.delete(f"journeys:{rider_id}")
```

The next read rebuilds the list from the database. For data published in bulk, such as a new timetable, bump a version (`timetable:v4:...`) instead of deleting thousands of keys.

❌ **Bad:** writing the new value into the cache and then updating the database. If the database write fails, or two writers interleave, the cache holds a value the database never had.

When many services write the same data, publish change events (or use change data capture) and let a consumer invalidate keys, rather than expecting every writer to remember.

## 5. Protect the Origin From Stampedes

When a popular key expires, every request that misses at that moment goes to the database together. For a busy departure board, that can be hundreds of identical queries in the same second.

✅ **Good:** let one request rebuild while the others wait briefly or get the previous value:

```python
def get_departures(stop_id):
    key = f"departures:{stop_id}"
    cached = redis.get(key)
    if cached:
        return json.loads(cached)
    if redis.set(f"lock:{key}", "1", nx=True, ex=5):
        try:
            fresh = load_departures(stop_id)
            redis.set(key, json.dumps(fresh), ex=30)
            return fresh
        finally:
            redis.delete(f"lock:{key}")
    time.sleep(0.05)
    return json.loads(redis.get(key) or "null") or load_departures(stop_id)
```

For very hot keys, refresh in the background before expiry, or keep a "soft" expiry inside the value and serve the stale copy while one worker refreshes it.

❌ **Bad:** no protection, and a cold start after a deployment that sends the full read load to a database sized for the cache-hit case.

The [Redis cheat sheet](/handbook/cheat-sheets/redis/) lists the related failure modes: penetration, breakdown and avalanche.

## 6. Use HTTP Caching Deliberately

Browsers, CDNs and proxies will cache for you, for free, if your responses say what's safe. [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111) defines the rules.

✅ **Good**

```http
# Timetable for a line and date: the same for everyone
Cache-Control: public, max-age=3600, stale-while-revalidate=60
ETag: "tt-42-20260302-v3"

# A rider's saved journeys
Cache-Control: private, no-cache
ETag: "j-5521-17"
```

The timetable can be cached by the CDN and served slightly stale while it revalidates. Saved journeys are cached only by the rider's browser, which revalidates with `If-None-Match` and gets a cheap `304 Not Modified` when nothing changed. Add `Vary: Accept-Language` when the response depends on language.

❌ **Bad:** no cache headers on static timetables, so every request reaches your servers, or `public` on a response that contains a rider's name.

Fingerprint static assets (`app.3f9c1.js`) and cache them for a year with `immutable`; a new release gets a new file name.

## 7. Treat the Cache as Optional

The cache will be cold after a restart, partly unavailable during a failover and occasionally wrong. The system must stay correct, and ideally available, without it.

✅ **Good:** a short timeout on cache calls (tens of milliseconds), falling back to the database when the cache doesn't answer, with a circuit breaker so a dead cache isn't retried on every request. The database stays the source of truth.

❌ **Bad:** the only copy of a rider's in-progress ticket purchase stored in Redis with eviction enabled, or a 5-second cache timeout that makes every request 5 seconds slower when Redis is down.

Load-test the origin with the cache disabled at least once, so you know what a cold start or cache outage really does.

## 8. Measure and Bound the Cache

You can only tell whether a cache helps by measuring it. Watch both the cache and the effect on the origin.

✅ **Good:** dashboards for hit ratio per key prefix, cache latency, evictions, memory use and origin query rate. A `maxmemory` limit with an eviction policy such as `allkeys-lru`, and a maximum size for cached values.

❌ **Bad:** caching an entire 20 MB timetable bundle under one key that every request fetches, or a cache that's full and evicting constantly while everyone assumes it's working.

A low hit ratio usually means keys are too specific (a timestamp in the key) or TTLs are too short. Rising evictions mean the cache is too small for the working set.

Try it before your next release: restart the cache in a test environment under realistic load and watch the database. If it falls over, rule 5 and rule 7 need work. See also [Redis vs Memcached](/handbook/comparisons/redis-vs-memcached/) and the caching section of the [System Design cheat sheet](/handbook/cheat-sheets/system-design/).

[RFC 9111 HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111) · [MDN HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching) · [Redis eviction policies](https://redis.io/docs/latest/develop/reference/eviction/)

## Checklist

- Decide the acceptable staleness for each kind of data before caching it.
- Include version, locale, filters and user scope in every cache key.
- Set a TTL on every key, matched to the data and with jitter.
- Update the source first, then delete or version the cache key.
- Ensure only one request rebuilds a hot key, or serve stale while refreshing.
- Send correct `Cache-Control`, `ETag` and `Vary` headers, using `private` for personal data.
- Keep cache timeouts short and fall back to the source when the cache fails.
- Monitor hit ratio, evictions, memory and origin load, and cap value sizes.
