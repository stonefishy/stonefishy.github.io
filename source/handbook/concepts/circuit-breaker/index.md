---
title: Circuit Breaker
layout: sheet
area: Architecture
technologies: [Resilience, Distributed Systems, Resilience4j, Microservices]
updated: 2026-12-25
diagram: breaker
diagramAlt: The achievements API breaker moves from Closed to Open when half the calls fail, waits, then probes in Half-open and returns to Closed when the probes succeed.
diagramSection: How It Works
description: Learn how a circuit breaker's closed, open and half-open states, thresholds and sliding windows stop a failing dependency from dragging down the services that call it.
---

You've probably seen it happen: one downstream service slows to a crawl, and a few minutes later every service that calls it is out of threads, its own health checks time out, and the outage has spread far beyond the original fault.

A circuit breaker is the pattern that stops this chain reaction. In this entry we'll follow a multiplayer game backend that calls an **achievements service** every time a player finishes a match, and see how a breaker keeps matches ending smoothly while that service is down.

## Key Points

- A circuit breaker wraps calls to one dependency and **stops calling it** once recent calls fail or run slowly too often.
- It has three states: **Closed** (calls pass), **Open** (calls fail fast) and **Half-open** (a few trial calls decide whether to close again).
- Decisions use a **sliding window** of recent outcomes and a **minimum number of calls**, so one bad request doesn't trip it.
- A breaker needs a **timeout** to detect slowness and a **fallback** so callers get something useful when it's open.
- Use **one breaker per dependency** (or per endpoint), and combine it with retries carefully so they don't defeat it.

## What Is a Circuit Breaker?

A circuit breaker is a proxy around a remote call that tracks recent failures and, once they cross a threshold, rejects further calls immediately for a while instead of letting them reach the struggling dependency. After a cool-down it lets a few calls through to test whether the dependency has recovered.

The name comes from the electrical device that cuts the current when a circuit overloads. Michael Nygard popularized the software pattern in his book *Release It!*, and Martin Fowler's [CircuitBreaker article](https://martinfowler.com/bliki/CircuitBreaker.html) describes the classic implementation.

The problem it solves is **cascading failure**. When a dependency hangs, every caller waits on it, holding threads, connections and memory. A breaker turns a slow failure into a fast one, which protects the caller and gives the dependency room to recover.

## Why Do We Need It?

Timeouts alone aren't enough. Suppose the achievements call has a 300 ms timeout and the service is completely down. Every match result still waits 300 ms before giving up, and if many matches end every second, you tie up request threads just to learn the same bad news again and again.

Retries make it worse. If each caller retries three times, a struggling service receives up to four times its normal traffic at exactly the moment it can least handle it.

A breaker remembers what recent calls already told it. Once it knows the achievements service is down, it stops asking for a while. Match results return almost instantly with a fallback, and the achievements service isn't flooded while it restarts.

## How It Works

The diagram above shows the three states for our achievements breaker.

**Closed** is the normal state. Calls pass through, and the breaker records each outcome — success, failure or slow call — in a sliding window. When the failure rate or the slow-call rate in that window reaches its threshold, the breaker trips to **Open**.

**Open** rejects every call immediately without touching the network. In [Resilience4j](https://resilience4j.readme.io/docs/circuitbreaker) this is a `CallNotPermittedException`. The caller catches it and uses its fallback. After a configured wait, the breaker moves to **Half-open**.

**Half-open** permits a small, fixed number of trial calls. If they stay below the thresholds, the breaker returns to Closed. If they don't, it goes back to Open and the wait starts again. Libraries differ in the details: some reopen on the first failed probe, while Resilience4j evaluates the rates across all permitted probes.

### Thresholds and sliding windows

| Setting | What it controls |
| --- | --- |
| Failure rate threshold | Percentage of failed calls that trips the breaker (Resilience4j default: 50%). |
| Slow-call duration and rate | A call slower than the duration counts as slow; too many slow calls also trip it. |
| Sliding window | The last *N* calls (count-based) or the last *N* seconds (time-based). |
| Minimum number of calls | No rate is computed until this many calls are recorded, so 3 failures out of 3 at startup don't trip it. |
| Wait duration in Open | How long to fail fast before probing. |
| Permitted calls in Half-open | How many trial calls decide the outcome. |

The slow-call threshold matters because a dependency rarely fails cleanly. It usually gets slow first. Counting slow calls lets the breaker open before the service is fully unresponsive.

### Fallbacks, timeouts and retries

A breaker doesn't decide what the user sees; your fallback does. For achievements, the fallback queues the unlock so a background job can grant it later. For other calls it might return a cached value, a default, or an honest error.

Order matters when you combine patterns. A common arrangement — and the default [aspect order](https://resilience4j.readme.io/docs/getting-started-3) in Resilience4j's Spring Boot integration — is **retry outside, breaker inside, timeout further in**. Each attempt has a time limit, the breaker records each attempt, and the retry stops once the breaker reports Open. Keep retry counts low, back off between attempts, and only retry operations that are safe to repeat (see [Idempotency](/handbook/concepts/idempotency/)).

### One breaker per dependency

Give each downstream dependency its own breaker, and split by endpoint if one endpoint can fail while others work. If the achievements service and the matchmaking service shared one breaker, an achievements outage would also block matchmaking. A breaker also isn't a concurrency limit; pair it with a bulkhead if you need to cap in-flight calls.

## Example

Here's a minimal breaker in Python 3.8 or later. It uses a count-based window and an injectable clock so we can move time forward without sleeping. Save it as `breaker.py` and run `python breaker.py`.

```python
import time
from collections import deque


class CircuitOpenError(Exception):
    pass


class CircuitBreaker:
    def __init__(self, window=5, min_calls=4, failure_rate=0.5,
                 open_seconds=10.0, half_open_calls=2, clock=time.monotonic):
        self.window = deque(maxlen=window)   # True = failed call
        self.min_calls = min_calls
        self.failure_rate = failure_rate
        self.open_seconds = open_seconds
        self.half_open_calls = half_open_calls
        self.clock = clock
        self.state = "CLOSED"
        self.opened_at = 0.0
        self.trial_results = []

    def call(self, fn, *args):
        if self.state == "OPEN":
            if self.clock() - self.opened_at < self.open_seconds:
                raise CircuitOpenError("achievements service is open-circuited")
            self.state, self.trial_results = "HALF_OPEN", []
        try:
            result = fn(*args)
        except Exception:
            self._record(failed=True)
            raise
        self._record(failed=False)
        return result

    def _record(self, failed):
        if self.state == "HALF_OPEN":
            self.trial_results.append(failed)
            if failed:
                self._trip()
            elif len(self.trial_results) >= self.half_open_calls:
                self.state = "CLOSED"
                self.window.clear()
            return
        self.window.append(failed)
        if len(self.window) >= self.min_calls:
            rate = sum(self.window) / len(self.window)
            if rate >= self.failure_rate:
                self._trip()

    def _trip(self):
        self.state = "OPEN"
        self.opened_at = self.clock()


now = [0.0]
service_up = [True]


def unlock_achievement(player):
    if not service_up[0]:
        raise TimeoutError("no response within 300 ms")
    return f"badge unlocked for {player}"


def unlock_with_fallback(breaker, player):
    try:
        return breaker.call(unlock_achievement, player)
    except CircuitOpenError:
        return "queued for later (fast fallback)"
    except TimeoutError:
        return "queued for later (after timeout)"


breaker = CircuitBreaker(clock=lambda: now[0])
print(f"t=0  {unlock_with_fallback(breaker, 'p1')} [{breaker.state}]")

service_up[0] = False
for i in range(2, 6):
    print(f"t=0  {unlock_with_fallback(breaker, f'p{i}')} [{breaker.state}]")

now[0] = 5
print(f"t=5  {unlock_with_fallback(breaker, 'p6')} [{breaker.state}]")

service_up[0] = True
now[0] = 11
for i in (7, 8):
    print(f"t=11 {unlock_with_fallback(breaker, f'p{i}')} [{breaker.state}]")
```

Output:

```text
t=0  badge unlocked for p1 [CLOSED]
t=0  queued for later (after timeout) [CLOSED]
t=0  queued for later (after timeout) [CLOSED]
t=0  queued for later (after timeout) [OPEN]
t=0  queued for later (fast fallback) [OPEN]
t=5  queued for later (fast fallback) [OPEN]
t=11 badge unlocked for p7 [HALF_OPEN]
t=11 badge unlocked for p8 [CLOSED]
```

The fourth call brings the window to the minimum of four calls with three failures (75%), so the breaker trips. From then on, players `p5` and `p6` get the fallback without waiting for a timeout. At `t=11` the wait has passed, two probes succeed, and the breaker closes.

This sketch isn't thread-safe and has no slow-call tracking. In production, use a tested library such as Resilience4j for Java or Polly for .NET, which add thread safety, time-based windows and metrics.

## When to Use It

Use a breaker around any remote dependency whose failure shouldn't take your service down with it:

- Calls to other services, third-party APIs, or a data store you can do without for a while.
- Calls on a hot path where waiting for timeouts would exhaust threads or connections.
- Dependencies for which you have a meaningful fallback.

It fits poorly in a few cases:

- **In-process calls or local CPU work.** There's no remote failure to isolate.
- **Low-volume operations with no acceptable fallback.** A plain timeout and a clear error may be simpler.
- **Writes that must not be lost**, unless the fallback durably queues them as our achievements example does.

Pitfalls to watch for:

| Pitfall | Effect |
| --- | --- |
| No timeout on the wrapped call | The breaker never sees a hung call as a failure. |
| Counting client errors (400, 404) as failures | Bad input from one caller opens the breaker for everyone. |
| One breaker for many dependencies | An outage in one blocks all of them. |
| Aggressive retries around the breaker | Extra load and longer latency before it opens. |
| No metrics or alerts on state changes | The breaker hides an outage instead of reporting it. |

Expose breaker state as a metric and alert on it. An open breaker means a degraded feature, and someone should know about it.

## Summary

A circuit breaker watches recent calls to one dependency and, once failures or slow calls cross a threshold, fails fast for a while instead of waiting on a service that can't answer. Half-open probes let it recover automatically.

For our game backend, that means a down achievements service costs players a delayed badge, not a frozen match screen. Pair each breaker with a timeout, a fallback, careful retries and an alert.

**Related:** [Idempotency](/handbook/concepts/idempotency/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Resilience Best Practices](/handbook/best-practices/resilience/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) · [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)

[Martin Fowler: CircuitBreaker](https://martinfowler.com/bliki/CircuitBreaker.html) · [Resilience4j CircuitBreaker documentation](https://resilience4j.readme.io/docs/circuitbreaker) · [Microsoft: Circuit Breaker pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker)
