---
title: Threads vs Async vs Virtual Threads
layout: sheet
area: Programming
technologies: [Java, Concurrency, Virtual Threads, CompletableFuture]
updated: 2026-12-25
choices: ['Platform threads', 'Async', 'Virtual threads']
criteria: ['Few, CPU-heavy requests', 'Streams and backpressure', 'Many blocking I/O calls']
diagramSection: Which One Should You Choose?
description: Compare thread-per-request platform threads, async non-blocking code and Java virtual threads on throughput, memory, debugging and blocking libraries, using an insurance quote service.
---

An insurance comparison site shows you car insurance prices from three insurers. For every search, our quote service calls three partner APIs, waits roughly 300 ms for each, and returns the cheapest offer. On a busy Monday morning, thousands of searches arrive at once.

The work is almost all waiting. The question is what your server does while it waits: park an operating system thread, hand the wait to an event loop, or park a cheap JDK-managed thread. Let's look at each model, compare them, and then write the quote call three ways.

## Key Points

- **Platform threads** map one-to-one to OS threads. They're simple to write and debug, but each one is expensive, so a pool caps how many requests can wait at once.
- **Async** code never blocks a thread; callbacks, futures or `async`/`await` resume the work when I/O completes. It scales well but spreads one request across many stack fragments.
- **Virtual threads** (Java 21+) keep the blocking style while the JDK parks the thread cheaply during I/O. JDK 24 removed most `synchronized` pinning.
- None of the three makes CPU-bound work faster. They differ in how cheaply they **wait**.

## What Is Platform Threads?

A platform thread is a `java.lang.Thread` backed by an operating system thread. The classic server model is **thread-per-request**: Tomcat or a similar container takes a thread from a pool, runs your handler on it, and returns the thread when the response is written. Blocking calls such as JDBC queries or `HttpClient.send` simply stop that thread until the answer arrives. Code reads top to bottom, stack traces are complete, and debuggers and profilers understand it. The cost is that each OS thread reserves its own stack and kernel resources, so you can't have hundreds of thousands of them. The pool size becomes your concurrency limit.

## What Is Async?

Async, or non-blocking, code separates the request from the thread. A small number of threads run an [event loop](/handbook/concepts/event-loop/): they start an I/O operation, register what to do when it finishes, and move on to other work. In Java that looks like `CompletableFuture` chains or reactive libraries such as Project Reactor (used by Spring WebFlux) on Netty. Node.js, Python `asyncio`, C# and Kotlin coroutines hide the callbacks behind `async`/`await` or `suspend`. Async scales to very many concurrent connections and gives you composition tools such as timeouts, retries and backpressure on streams. The price is that every library on the path must be non-blocking, and one blocking call on an event-loop thread stalls everybody sharing it.

## What Is Virtual Threads?

[Virtual threads](https://openjdk.org/jeps/444) became a final Java feature in JDK 21 through JEP 444. They are `Thread` objects scheduled by the JDK rather than the OS. The JDK **mounts** a virtual thread on a small pool of carrier platform threads, and when the code blocks on I/O, it **unmounts** it so the carrier can run another one. You keep writing blocking, thread-per-request code, but you can create one virtual thread per task, even millions of them.

The main caveat was **pinning**: in JDK 21, a virtual thread blocking inside `synchronized` couldn't unmount and held its carrier. [JEP 491](https://openjdk.org/jeps/491), delivered in JDK 24, lets virtual threads acquire, hold and release monitors independently of their carriers. Pinning remains when native code (a `native` method or the Foreign Function & Memory API) calls back into Java code that blocks, and JDK Flight Recorder still reports it as a `jdk.VirtualThreadPinned` event.

## Key Differences

| Dimension | Platform threads | Async / non-blocking | Virtual threads |
| --- | --- | --- | --- |
| Programming model | Blocking, sequential code | Callbacks, future chains, reactive operators or `async`/`await` | Blocking, sequential code |
| Concurrency limit | Size of the thread pool | Memory and connection limits, not threads | Memory and downstream limits, not threads |
| Memory per waiting request | An OS thread and its stack | A small callback or continuation object | A small stack stored on the heap that grows as needed |
| Debugging and profiling | Full stack traces, familiar tools | Stack traces show the event loop, not your request | Full stack traces; thread dumps can be huge |
| Blocking libraries (JDBC, SDKs) | Work as is | Must be wrapped in a separate pool or replaced | Work as is; watch for native-code pinning |
| CPU-bound work | Fine; size the pool to cores | Must move off the event loop | No gain; use a bounded platform pool |
| Backpressure and streaming | Manual | Built in (Reactive Streams, async iterators) | Manual, for example with a `Semaphore` |
| Availability | Every Java version | Every version, plus most other languages | JDK 21+; JDK 24+ for `synchronized` without pinning |

The memory row is the one that matters for our Monday-morning traffic. A waiting request costs a full OS thread in the first model and a small object in the other two.

## A Practical Scenario

The requirement: **for each search, call three insurer APIs in parallel and return the cheapest quote**, without running out of threads when thousands of searches wait at the same time. The three versions below compile on JDK 21 and share these helpers:

```java
record Quote(String insurer, long premiumCents) {}

static final HttpClient http = HttpClient.newHttpClient();
static final List<String> INSURERS = List.of("acme", "harbor", "summit");

static Quote fetch(String insurer) throws Exception {   // blocking call
    String body = http.send(requestFor(insurer), BodyHandlers.ofString()).body();
    return parse(insurer, body);
}
```

### Platform Threads: A Bounded Pool

```java
static final ExecutorService pool = Executors.newFixedThreadPool(200);

static Quote cheapestPlatform() throws Exception {
    List<Future<Quote>> futures = INSURERS.stream()
        .map(name -> pool.submit(() -> fetch(name)))
        .toList();
    return cheapest(futures);   // waits on each Future, keeps the lowest premium
}
```

It's easy to read, but 200 threads means at most 200 insurer calls in flight. With three calls per search, about 66 searches can wait at once. Everything else queues, and raising the pool size raises memory use.

### Async: CompletableFuture Chains

```java
static CompletableFuture<Quote> cheapestAsync() {
    List<CompletableFuture<Quote>> calls = INSURERS.stream()
        .map(name -> http.sendAsync(requestFor(name), BodyHandlers.ofString())
            .thenApply(resp -> parse(name, resp.body())))
        .toList();
    return CompletableFuture.allOf(calls.toArray(CompletableFuture[]::new))
        .thenApply(done -> calls.stream()
            .map(CompletableFuture::join)
            .min(Comparator.comparingLong(Quote::premiumCents))
            .orElseThrow());
}
```

No thread waits for the insurers. The catch is everything around it: if `parse` later needs a blocking database lookup, you must move it to another executor, and an exception in the chain arrives wrapped in a `CompletionException` with a stack trace that starts inside the HTTP client.

### Virtual Threads: One Thread per Call

```java
static Quote cheapestVirtual() throws Exception {
    try (ExecutorService perTask = Executors.newVirtualThreadPerTaskExecutor()) {
        List<Future<Quote>> futures = INSURERS.stream()
            .map(name -> perTask.submit(() -> fetch(name)))
            .toList();
        return cheapest(futures);
    }
}
```

This is the platform version with one line changed. Each blocking `send` unmounts its virtual thread, so thousands of searches can wait without thousands of OS threads. In Spring Boot 3.2 or later, `spring.threads.virtual.enabled=true` runs request handling on virtual threads too. Don't pool virtual threads; if an insurer only accepts 50 concurrent calls, guard `fetch` with a `Semaphore` instead.

## Which One Should You Choose?

Choose **platform threads** when concurrency is modest or the work is CPU-heavy, such as premium calculations, image processing or batch jobs. Size the pool to your cores and keep it simple.

Choose **async** when you're already on a reactive stack, stream data with backpressure, or work in a language where `async`/`await` is the norm, such as Node.js, Python or C#. It also fits a small number of threads holding a very large number of long-lived connections, such as WebSockets.

Choose **virtual threads** for Java services that spend most of their time waiting on HTTP calls, databases and message brokers, like our quote service. Run JDK 24 or later if your libraries use `synchronized` around I/O, record a JFR session to look for `jdk.VirtualThreadPinned` events, and remember that the database connection pool, not the thread count, now becomes your limit.

Whatever you pick, load test the Monday-morning peak and watch latency percentiles, active task counts and connection pool waits.

**Related:** [Event Loop](/handbook/concepts/event-loop/) · [Java Memory Model](/handbook/concepts/java-memory-model/) · [JVM Garbage Collection](/handbook/concepts/jvm-garbage-collection/) · [Connection Pool Exhaustion](/handbook/recipes/connection-pool-exhaustion/) · [High CPU Usage](/handbook/recipes/high-cpu-usage/) · [Resilience](/handbook/best-practices/resilience/)

[JEP 444: Virtual Threads](https://openjdk.org/jeps/444) · [JEP 491: Synchronize Virtual Threads without Pinning](https://openjdk.org/jeps/491) · [CompletableFuture API](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html)
