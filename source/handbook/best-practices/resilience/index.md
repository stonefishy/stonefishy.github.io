---
title: Resilience Patterns in Practice
layout: sheet
area: Reliability
technologies: [Resilience, Distributed Systems, Resilience4j]
updated: 2026-12-25
description: Eight practices for services that keep working when dependencies fail, covering timeouts, retries, circuit breakers, bulkheads, graceful degradation, load shedding, redundancy and failure testing.
---

Resilience is a system's ability to keep serving users, perhaps in a reduced form, when parts of it fail. In a distributed system something is always failing: a dependency is slow, a node restarts, a network link drops packets. The question isn't whether failures happen but whether one slow dependency can take everything else down with it. This guide covers the patterns that contain failures and how to check that they work.

Our example is a travel booking site. A search calls five airline partner APIs and a hotel inventory service; booking calls the chosen airline and a payment provider. One airline's API sometimes takes 30 seconds to answer.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Put a timeout on every remote call | Derive it from an end-to-end deadline. | A call without a timeout can wait forever. |
| 2. Retry only what's safe and transient | Idempotent operations, backoff with jitter, a retry budget. | Blind retries multiply load during outages. |
| 3. Stop calling dependencies that are failing | Circuit breaker: fail fast, probe for recovery. | Waiting on a dead service wastes threads and time. |
| 4. Isolate dependencies with bulkheads | Separate pools and limits per dependency. | One slow partner shouldn't exhaust every thread. |
| 5. Degrade gracefully | Partial results, cached data, reduced features. | Something useful beats an error page. |
| 6. Shed load before you fall over | Limit concurrency, reject early, prioritize. | An overloaded service slows down for everyone. |
| 7. Remove single points of failure | Redundant instances across zones, health checks, failover. | One instance or one zone shouldn't be the whole service. |
| 8. Test failure deliberately | Fault injection, load tests and game days. | Untested fallbacks fail when you need them. |

## 1. Put a Timeout on Every Remote Call

A call without a timeout waits as long as the other side does, holding a thread, a connection and the user. Many HTTP clients have no timeout, or a very long one, by default.

✅ **Good:** the search page has a 3-second budget. Each airline call gets a 2-second timeout, and the remaining deadline is passed down so inner calls never outlive the request that started them. Set connection and read timeouts separately.

❌ **Bad:** the default client settings, so the slow airline holds a worker for 30 seconds while the user has long since given up and refreshed, starting another 30-second call.

Base timeouts on measured latency, such as a little above the dependency's p99, not on a round number someone picked.

## 2. Retry Only What's Safe and Transient

Retries help with brief glitches: a dropped connection, a `503` during a deployment. They hurt when the dependency is overloaded, because every client retrying at once makes the overload worse.

✅ **Good:** retry idempotent calls, such as a flight search, at most twice, with exponential backoff and full jitter:

```python
import random, time

def call_with_retry(fn, attempts=3, base=0.1, cap=2.0):
    for attempt in range(attempts):
        try:
            return fn()
        except TransientError:
            if attempt == attempts - 1:
                raise
            time.sleep(random.uniform(0, min(cap, base * 2 ** attempt)))
```

Retry `503`, `429` (respecting `Retry-After`) and connection resets. Don't retry `400` or `401`. Retry in one layer only, and cap retries as a share of total traffic.

❌ **Bad:** retrying the payment `POST` without an idempotency key, or the browser, API gateway and booking service each retrying three times, turning one failure into 27 calls.

The [Amazon Builders' Library article on timeouts, retries and backoff](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) explains why jitter matters.

## 3. Stop Calling Dependencies That Are Failing

When an airline API is down, every call to it fails slowly. A circuit breaker notices the failure rate and fails fast for a while, then lets a few test calls through to see whether it has recovered.

✅ **Good:** a breaker per airline, configured from real traffic. With Resilience4j in Spring Boot:

```yaml
resilience4j:
  circuitbreaker:
    instances:
      airlineSkyways:
        slidingWindowSize: 50
        failureRateThreshold: 50
        slowCallDurationThreshold: 2s
        slowCallRateThreshold: 50
        waitDurationInOpenState: 30s
        permittedNumberOfCallsInHalfOpenState: 5
```

Counting slow calls as failures matters here: the problem airline is slow, not erroring.

❌ **Bad:** one breaker for all airlines, so one bad partner hides results from all of them, or no breaker, so search keeps queueing calls to a partner that's been down for an hour.

See the [circuit breaker pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) for the closed, open and half-open states.

## 4. Isolate Dependencies With Bulkheads

On a ship, bulkheads stop one flooded compartment from sinking the whole vessel. In a service, they stop one slow dependency from using up every thread or connection.

✅ **Good:** a separate connection pool and concurrency limit for each airline and for the payment provider. If Skyways is slow, its 20 slots fill up and further Skyways calls fail fast, while the other airlines and checkout keep their own capacity.

❌ **Bad:** one shared pool of 200 worker threads. The slow airline holds all 200 within a minute, and checkout, which doesn't even call that airline, starts timing out too.

Apply the same idea at larger scale: separate instance pools for search and booking, so a search traffic spike can't starve payments.

## 5. Degrade Gracefully

Decide in advance what the user sees when a dependency is unavailable. A partial answer is usually better than an error.

✅ **Good:** search returns results from the four airlines that answered within the deadline, with a note that "some airlines didn't respond". Hotel recommendations fall back to a cached list. Price alerts are paused while the pricing service is down, and checkout keeps working.

❌ **Bad:** search waits for all five airlines and returns an error if any one fails, so the slowest partner decides your availability.

Some operations must not degrade silently. If the payment provider is down, say so clearly and don't confirm the booking.

## 6. Shed Load Before You Fall Over

Past a certain load, a service gets slower for every request, until all of them time out. It's better to reject some requests quickly and serve the rest well.

✅ **Good:** cap concurrent requests per instance, reject the excess immediately with `503` and `Retry-After`, and prioritize: booking and payment requests are admitted before searches, and searches before price-alert checks. Queues have a maximum length and drop requests that have waited longer than the client will.

❌ **Bad:** an unbounded queue in front of the search service. Under a flash sale it grows to 50,000 requests, each processed long after the user left.

Autoscaling helps, but it takes minutes. Load shedding protects the service in the meantime.

## 7. Remove Single Points of Failure

Every component that exists once is a scheduled outage. Look for them in compute, data, networking and configuration.

✅ **Good:** at least two instances of each service across availability zones behind a load balancer with health checks, a database with a standby in another zone and automatic failover, and DNS and secrets from managed, redundant services. Readiness checks take an instance out of rotation when it can't serve.

❌ **Bad:** a single scheduler instance that sends every booking confirmation, or all instances in one zone because "the other zone was more expensive that month".

Redundancy only helps if failover works, so rule 8 applies. For recovery targets across regions, see [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/).

## 8. Test Failure Deliberately

A fallback that has never run is a guess. Inject the failures you designed for, and check that the system behaves as intended.

✅ **Good:** in a staging environment under realistic load, add 5 seconds of latency to one airline, kill a database primary and drop the payment provider's DNS. Check that the breaker opens, search returns partial results, failover completes within the target and alerts fire. Then hold a game day in production with a small, controlled blast radius.

❌ **Bad:** discovering during a real outage that the circuit breaker was configured on a different client from the one actually used.

Write down what you expect before each experiment. A surprise is a finding, not a failure.

The [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) and [System Design](/handbook/cheat-sheets/system-design/) cheat sheets summarize these patterns, and [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/) covers knowing when they're needed.

[Timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) · [Azure circuit breaker pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) · [Resilience4j](https://resilience4j.readme.io/) · [Principles of Chaos Engineering](https://principlesofchaos.org/)

## Checklist

- Set connection and read timeouts on every remote call from an end-to-end budget.
- Retry only idempotent, transient failures, in one layer, with backoff and jitter.
- Add a circuit breaker per dependency that counts slow calls as failures.
- Give each dependency its own pool and concurrency limit.
- Define the degraded experience for each dependency outage.
- Cap concurrency and queue length, reject early and prioritize critical work.
- Run redundant instances across zones with health checks and tested failover.
- Inject latency and failures regularly and verify fallbacks and alerts.
