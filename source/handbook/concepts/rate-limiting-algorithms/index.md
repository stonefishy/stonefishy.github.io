---
title: Rate Limiting Algorithms
layout: sheet
area: Architecture
technologies: [APIs, HTTP, Redis, System Design]
updated: 2026-12-25
diagram: ratelimit
diagramAlt: Requests for a weather API key take tokens from a bucket that refills at one token per second; with tokens left the API returns 200 OK, otherwise 429 with Retry-After.
diagramSection: How It Works
description: Learn how fixed window, sliding log, sliding window counter, token bucket and leaky bucket limiters differ in burst handling and memory, and how to enforce one across servers with Redis.
---

Your API is humming along until one client starts a loop that calls it five hundred times a second. Latency climbs for everyone, the database gets busy, and the paying customers can't get through.

Rate limiting is how an API says "not so fast" before that happens. In this entry we'll look at the five common algorithms through a **public weather-data API** that gives each free API key a quota, and see how they differ when a client sends a burst.

## Key Points

- A rate limiter counts requests per key (API key, user, IP) and rejects requests over the limit, usually with **HTTP 429 Too Many Requests**.
- **Fixed window** is simplest but allows up to twice the limit around a window boundary.
- **Sliding log** is exact but stores one timestamp per request; **sliding window counter** approximates it with two counters.
- **Token bucket** allows controlled bursts up to a capacity and then a steady refill rate; **leaky bucket** smooths traffic to a constant rate.
- With several API servers, keep the counter in a shared store such as Redis and update it **atomically**, for example in a Lua script.

## What Are Rate Limiting Algorithms?

A rate limiting algorithm decides, for each incoming request, whether the caller has exceeded an allowed number of requests in some period. It needs two things: a **key** that identifies the caller and a **rule** such as "60 requests per minute".

The algorithms differ in how they remember past requests. That choice decides how fair the limit is at window boundaries, how much burst traffic gets through, and how much memory each key costs.

HTTP has a standard way to report the outcome. [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585#section-4) defines status `429 Too Many Requests`, which may include a `Retry-After` header saying how long to wait. [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110#field.retry-after) defines `Retry-After` as either a number of seconds or an HTTP date.

## Why Do We Need It?

Without a limit, one misbehaving or malicious client can use capacity meant for everyone. For our weather API, rate limiting does several jobs:

- **Protects shared resources** such as the database and upstream forecast models from overload.
- **Enforces plans**: a free key gets less than a paid key.
- **Slows abuse** such as credential stuffing or scraping.
- **Controls cost** when each request triggers paid work downstream.

A clear 429 with `Retry-After` also tells well-behaved clients when to come back, which beats timeouts or random 500 errors.

## How It Works

The diagram above shows a token bucket for one weather API key, the algorithm we'll run in the example. Let's compare it with the alternatives, using a limit of 60 requests per minute.

### Fixed window

Keep one counter per key per calendar window, for example `key:12:00`. Increment it on each request; reject once it passes 60. The counter resets at `12:01`.

It's cheap — one integer per key — but the boundary is a problem. A client can send 60 requests at `12:00:59` and 60 more at `12:01:00`, which is 120 requests in two seconds while never breaking the rule.

### Sliding log

Store the timestamp of every accepted request. On each new request, drop timestamps older than 60 seconds and count what's left. This is exact for any 60-second interval, but memory grows with the limit: a key allowed 10,000 requests per hour needs up to 10,000 timestamps.

### Sliding window counter

Keep the counts for the current and previous fixed windows and weight the previous one by how much of it still overlaps the sliding window. Cloudflare described this approach in [Counting things, a lot of different things](https://blog.cloudflare.com/counting-things-a-lot-of-different-things/):

```text
estimate = previous_count * (1 - elapsed_in_current / window) + current_count
```

If the previous minute had 42 requests, the current minute has 18, and we're 15 seconds in, the estimate is `42 * 0.75 + 18 = 49.5`. It assumes the previous window's requests were evenly spread, so it's an approximation, but it fixes most of the boundary burst with only two counters.

### Token bucket

Each key has a bucket holding up to `capacity` tokens. Tokens are added at a steady `rate`, and each request takes one. If the bucket is empty, the request is rejected. You don't need a timer: store the token count and the last update time, and add `elapsed * rate` tokens whenever a request arrives.

The capacity controls the **burst**, the rate controls the **long-term average**. A weather widget that refreshes five cities at once can do so, but it can't sustain more than one request per second.

### Leaky bucket

Picture a bucket with a hole: requests pour in, and they leak out at a constant rate. Used as a **queue**, it delays requests and forwards them evenly, dropping them when the queue is full. That's ideal for protecting a downstream system that can't handle bursts at all. Used as a **meter** (no queue), it's equivalent to a token bucket. NGINX's [`limit_req`](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html) module uses the leaky bucket method, with an optional `burst` queue.

### Comparing them

| Algorithm | Burst behaviour | Memory per key | Accuracy |
| --- | --- | --- | --- |
| Fixed window | Up to 2× limit across a boundary | 1 counter | Coarse |
| Sliding log | No boundary burst | 1 timestamp per request | Exact |
| Sliding window counter | Small boundary error | 2 counters | Approximate |
| Token bucket | Bursts up to capacity, then steady | Token count + timestamp | Exact for its model |
| Leaky bucket (queue) | Smoothed to constant output | Queue of waiting requests | Exact for its model |

### Distributed rate limiting

Our weather API runs on several servers behind a load balancer. If each server keeps its own counters, a client gets the limit multiplied by the number of servers. The usual fix is a shared store such as Redis.

The read-modify-write must be atomic, or two servers can both read "1 token left" and both accept. [Redis runs a Lua script atomically](https://redis.io/docs/latest/develop/programmability/eval-intro/), so the whole token bucket update fits in one script. Here's an illustrative version (not run as part of this entry):

```lua
-- KEYS[1] = bucket key, ARGV[1] = capacity, ARGV[2] = tokens per second
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local t = redis.call('TIME')
local now = tonumber(t[1]) + tonumber(t[2]) / 1000000

local state = redis.call('HMGET', KEYS[1], 'tokens', 'updated')
local tokens = tonumber(state[1]) or capacity
local updated = tonumber(state[2]) or now

tokens = math.min(capacity, tokens + (now - updated) * rate)
local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end

redis.call('HSET', KEYS[1], 'tokens', tokens, 'updated', now)
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) + 1)
return allowed
```

Using the Redis clock avoids skew between API servers, and the expiry cleans up idle keys. Each request now costs a round trip; some systems instead sync approximate local counters periodically, trading accuracy for latency.

## Example

This Python 3 token bucket uses explicit timestamps so the output is repeatable. Save it as `bucket.py` and run `python bucket.py`.

```python
import math


class TokenBucket:
    def __init__(self, capacity, refill_per_second, now=0.0):
        self.capacity = capacity
        self.rate = refill_per_second
        self.tokens = float(capacity)
        self.updated = now

    def allow(self, now):
        elapsed = now - self.updated
        self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)
        self.updated = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True, 0
        retry_after = math.ceil((1 - self.tokens) / self.rate)
        return False, retry_after


# Free API key: bursts of up to 5 requests, 1 new request per second on average.
bucket = TokenBucket(capacity=5, refill_per_second=1.0)

for t in [0, 0, 0, 0, 0, 0, 0.5, 2, 2, 2, 10]:
    allowed, retry = bucket.allow(t)
    status = "200 OK" if allowed else f"429 Too Many Requests, Retry-After: {retry}"
    print(f"t={t:<4} {status:<40} tokens left={bucket.tokens:.1f}")
```

Output:

```text
t=0    200 OK                                   tokens left=4.0
t=0    200 OK                                   tokens left=3.0
t=0    200 OK                                   tokens left=2.0
t=0    200 OK                                   tokens left=1.0
t=0    200 OK                                   tokens left=0.0
t=0    429 Too Many Requests, Retry-After: 1    tokens left=0.0
t=0.5  429 Too Many Requests, Retry-After: 1    tokens left=0.5
t=2    200 OK                                   tokens left=1.0
t=2    200 OK                                   tokens left=0.0
t=2    429 Too Many Requests, Retry-After: 1    tokens left=0.0
t=10   200 OK                                   tokens left=4.0
```

The first five requests drain the burst capacity. The sixth gets a 429 with `Retry-After: 1` (rounded up, because the header takes whole seconds). By `t=2`, two tokens have come back, so two requests succeed. After a quiet period the bucket refills to its capacity of five and no further: the `t=10` request leaves four tokens, not eight.

## When to Use It

Pick the algorithm by the behaviour you want clients to see:

| Requirement | Good fit |
| --- | --- |
| Simple daily or monthly quota | Fixed window |
| Exact limit, low request volume per key | Sliding log |
| Smooth per-minute limit at high scale | Sliding window counter |
| Allow short bursts, cap the average | Token bucket |
| Protect a backend that needs an even flow | Leaky bucket as a queue |

Rate limiting is the wrong tool when the problem is a slow dependency rather than too many callers; use timeouts and a [circuit breaker](/handbook/concepts/circuit-breaker/) there. It's also not a substitute for authentication: limits keyed only by IP are easy to dodge and can block many users behind one NAT.

Common pitfalls:

- **Per-server counters** behind a load balancer, which multiply the real limit.
- **Non-atomic updates** in a shared store, which let concurrent requests slip through.
- **No `Retry-After`**, so clients retry immediately and make the overload worse.
- **One global limit** for cheap and expensive endpoints. Weight expensive calls with more tokens, or give them their own bucket.
- **No plan for a limiter outage.** Decide in advance whether the API allows or rejects requests when Redis is unavailable.

## Summary

Rate limiting algorithms trade accuracy, burst tolerance and memory. Fixed windows are cheap but leaky at boundaries, sliding logs are exact but heavy, sliding window counters are a practical middle ground, token buckets allow bursts with a steady average, and leaky buckets smooth traffic.

For our weather API, a token bucket per key in Redis gives free clients a small burst, a fair average and a clear 429 with `Retry-After` when they go over.

**Related:** [Circuit Breaker](/handbook/concepts/circuit-breaker/) · [API Security Best Practices](/handbook/best-practices/api-security/) · [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/) · [Redis Cheat Sheet](/handbook/cheat-sheets/redis/) · [System Design Cheat Sheet](/handbook/cheat-sheets/system-design/)

[RFC 6585: 429 Too Many Requests](https://www.rfc-editor.org/rfc/rfc6585#section-4) · [RFC 9110: Retry-After](https://www.rfc-editor.org/rfc/rfc9110#field.retry-after) · [Redis: Scripting with Lua](https://redis.io/docs/latest/develop/programmability/eval-intro/) · [Cloudflare: Counting things, a lot of different things](https://blog.cloudflare.com/counting-things-a-lot-of-different-things/)
