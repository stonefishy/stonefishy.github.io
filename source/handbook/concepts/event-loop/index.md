---
title: Event Loop and Async I/O
layout: sheet
area: Programming
technologies: [JavaScript, Node.js, Concurrency]
updated: 2026-12-25
diagram: eventloop
diagramAlt: The podcast aggregator's call stack runs one callback at a time; after each one it drains the microtask queue, then takes the next task from the timer, I/O and check phases.
diagramSection: How It Works
description: Learn how an event loop runs many I/O operations on one thread, in what order Node.js runs sync code, microtasks, timers and I/O callbacks, and why CPU-bound work blocks it.
---

A single Node.js process can keep thousands of HTTP connections open, yet one badly placed `JSON.parse` on a huge payload makes every request wait. Or you add a `setTimeout(fn, 0)` and are surprised that a promise callback still runs first. Both come down to how the event loop works.

We'll use a podcast aggregator as the running example. Every few minutes it refreshes hundreds of RSS feeds, reads cached files, parses the results and queues new episodes. Almost all of that time is spent *waiting* on the network and the disk, which is exactly what an event loop is good at.

## Key Points

- With **non-blocking I/O**, a thread starts an operation and moves on; the system tells it later when the result is ready.
- An **event loop** is a single thread that repeatedly takes the next ready callback and runs it to completion.
- After every callback, Node.js drains `process.nextTick` callbacks and then the **microtask queue** (promises, `await`) before moving to the next task, such as a timer or I/O callback.
- `async`/`await` is syntax over promises: code after `await` runs later as a microtask, on the same thread.
- CPU-bound work blocks the loop for everyone. Move it to **worker threads** or another process.

## What Is an Event Loop?

An **event loop** is a programming model in which one thread waits for events, such as a socket becoming readable, a timer expiring or a file read completing, and dispatches each event to its callback, one at a time. The callback runs until it returns, then the loop picks the next event.

It pairs with **non-blocking I/O**. With blocking I/O, `read()` parks the thread until the data arrives, so serving 500 feeds at once needs 500 threads. With non-blocking I/O, the thread asks the operating system to start the work and to report when it's done. Mechanisms such as epoll on Linux, kqueue on macOS and IOCP on Windows let one thread watch many sockets.

Node.js implements its event loop with the libuv library. Browsers have their own event loop defined by the HTML standard. Python's `asyncio`, Netty in Java and nginx follow the same idea. This entry uses Node.js, as described in the official guide [The Node.js Event Loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick).

## Why Do We Need It?

The classic server model is **thread-per-request**: each connection gets a thread that blocks while waiting. It's simple to write, but each platform thread costs memory for its stack and time for context switches. When most of a request is waiting on I/O, most of those threads are idle.

For our aggregator, refreshing 500 feeds means 500 slow HTTP requests in flight. With an event loop, one thread starts all 500, then handles each response as it arrives. No locks are needed for the in-memory episode list, because only one callback runs at a time.

## How It Works

The diagram above shows the moving parts. Your JavaScript runs on the **call stack**. When the stack is empty, the loop looks for the next thing to run.

### Tasks and Phases

Node.js groups callbacks into phases that the loop cycles through. At a high level:

| Phase | Runs |
| --- | --- |
| timers | Callbacks from `setTimeout` and `setInterval` whose time has come |
| pending callbacks | Some deferred system callbacks, such as certain TCP errors |
| poll | New I/O events: completed reads, incoming data, new connections; the loop waits here when idle |
| check | `setImmediate` callbacks |
| close callbacks | `close` events, such as a destroyed socket |

The Node.js docs note that since libuv 1.45.0 (Node.js 20), timers run after the poll phase in each iteration, so don't build logic on exact phase timing. A timer's delay is a *minimum*, not a guarantee.

### Microtasks

Promise reactions and the code after an `await` go into the **microtask queue**. Node.js runs all queued `process.nextTick` callbacks, then all microtasks, after the current callback finishes and before the loop moves on. That's why a resolved promise always beats `setTimeout(fn, 0)`.

### Where the Waiting Happens

Network I/O uses the operating system's non-blocking APIs directly. Some operations that don't have a good non-blocking API, such as most file system calls, DNS lookups with `dns.lookup` and some crypto functions, run on libuv's small **worker pool**, and their callbacks come back through the loop. Either way, your JavaScript never waits; it's simply called again later.

### Blocking the Loop

The flip side of one thread is that a long-running callback stops everything. If parsing a feed takes 200 ms of pure CPU, no other response, timer or request is handled for those 200 ms. The Node.js guide [Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop) also points out the security angle: an input that triggers slow processing becomes a denial-of-service vector.

## Example

This script prints its steps in the order Node.js actually runs them, including what happens when CPU work blocks the loop. Save it as `order.js` and run `node order.js`. We tested it with Node.js 26; the ordering shown is long-standing behaviour.

```javascript
const { readFile } = require('node:fs');

console.log('1. sync: refresh started');

setTimeout(() => console.log('7. timer: retry the slow feed'), 0);
Promise.resolve().then(() => console.log('5. promise: feed list parsed'));
process.nextTick(() => console.log('4. nextTick: log the refresh'));

readFile(__filename, () => {
  console.log('9. I/O callback: cached feed loaded');
  setTimeout(() => console.log('11. timer scheduled from I/O'), 0);
  setImmediate(() => console.log('10. immediate scheduled from I/O'));
});

(async () => {
  await null;
  console.log('6. after await: first episode queued');
})();

console.log('2. sync: refresh scheduled');

// A CPU-bound step blocks everything above until it finishes.
const start = Date.now();
setTimeout(() => {
  const late = Date.now() - start;
  console.log(`8. 10 ms timer fired after ${late >= 200 ? 'at least 200' : late} ms`);
}, 10);
while (Date.now() - start < 200) {} // pretend to compute audio fingerprints
console.log('3. sync: CPU work done');
```

Here's the output:

```text
1. sync: refresh started
2. sync: refresh scheduled
3. sync: CPU work done
4. nextTick: log the refresh
5. promise: feed list parsed
6. after await: first episode queued
7. timer: retry the slow feed
8. 10 ms timer fired after at least 200 ms
9. I/O callback: cached feed loaded
10. immediate scheduled from I/O
11. timer scheduled from I/O
```

Let's walk through it:

- **Lines 1–3**: all synchronous code runs first, including the 200 ms busy loop. Nothing else can run while the call stack is busy.
- **Lines 4–6**: once the script finishes, Node.js drains `nextTick`, then the microtasks: the promise reaction and the code after `await`.
- **Lines 7–8**: both timers have expired, so they run in the timers phase. The 10 ms timer fired after at least 200 ms, because the busy loop held the thread.
- **Lines 9–11**: the file read completes on the worker pool and its callback runs. Inside an I/O callback, `setImmediate` always runs before a new `setTimeout(fn, 0)`, because the check phase comes right after poll.

Outside an I/O callback, the order of `setTimeout(fn, 0)` and `setImmediate` isn't deterministic, which is why the script only compares them inside `readFile`.

To keep the loop responsive in the real aggregator, move the fingerprinting into a worker thread with `node:worker_threads`, or split it into small chunks. The loop then only receives the finished result as a message.

## When to Use It

An event loop fits workloads that spend most of their time waiting: API gateways, proxies, chat and WebSocket servers, crawlers like our feed refresher, and services that mainly call other services.

It's a poor fit for CPU-heavy work such as image processing, compression, large JSON transformations or machine-learning inference, unless you push that work off the loop.

| Model | How waiting works | Strengths | Watch out for |
| --- | --- | --- | --- |
| Event loop (Node.js) | One thread, callbacks and promises | Very many connections, no locks for shared state | Any slow callback stalls everyone |
| Thread-per-request (platform threads) | Each request blocks its own OS thread | Simple sequential code, uses all cores | Memory and context-switch cost at high concurrency |
| Virtual threads (Java 21+) | Blocking code; the JVM parks cheap virtual threads | Sequential code with high concurrency | Still need locks; CPU-bound work still needs cores |

[Virtual threads](https://openjdk.org/jeps/444) are interesting here: they let you keep writing blocking, thread-per-request code while the JVM does the multiplexing that an event loop would otherwise make you write by hand.

Pitfalls:

- **Synchronous APIs in request handlers.** `fs.readFileSync`, `crypto.pbkdf2Sync` and big `JSON.parse` calls block the loop.
- **Unbounded concurrency.** Starting 10,000 requests at once can exhaust sockets or upstream rate limits. Limit concurrency.
- **Forgotten promises.** A rejected promise with no handler can crash the process in current Node.js versions. Always `await` or attach `.catch`.
- **Recursive `nextTick` or microtasks.** They run before I/O, so an endless chain starves the loop.

## Summary

An event loop runs one callback at a time on a single thread and relies on non-blocking I/O to keep many operations in flight. In Node.js, synchronous code runs first, then `nextTick` and promise microtasks, then tasks from the timers, poll and check phases. `async`/`await` makes this look sequential, but it's the same loop underneath.

For the podcast aggregator, that means hundreds of feeds can refresh concurrently on one thread, as long as no single callback hogs it. Keep callbacks short, push CPU work to worker threads, and treat timer delays as minimums.

**Related:** [JVM Garbage Collection](/handbook/concepts/jvm-garbage-collection/) · [Java Memory Model](/handbook/concepts/java-memory-model/) · [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) · [Circuit Breaker](/handbook/concepts/circuit-breaker/) · [Resilience](/handbook/best-practices/resilience/)

[Node.js: The Node.js Event Loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick) · [Node.js: Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop) · [HTML Standard: Event loops](https://html.spec.whatwg.org/multipage/webappapis.html#event-loops) · [JEP 444: Virtual Threads](https://openjdk.org/jeps/444)
