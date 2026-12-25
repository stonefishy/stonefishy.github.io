---
title: Java Memory Model
layout: sheet
area: Programming
technologies: [Java, Concurrency]
updated: 2026-12-25
diagram: jmm
diagramAlt: A write to value precedes a volatile write to ready. A reader that observes ready can see the earlier value.
diagramSection: How It Works
description: Learn what the Java Memory Model guarantees, how happens-before makes one thread's writes visible to another, and when a volatile flag is enough.
---

Let's say your server reloads its configuration when someone edits a file. A background thread reads the new limits, changes `maxConnections` from 100 to 250 and sets a `reloaded` flag. Request threads check the flag and pick up the new limit.

Will a request thread see 250, or could it still read 100 after it has seen the flag? The answer doesn't depend on your CPU or on luck. It's defined by the Java Memory Model, and that's what we'll look at here.

## Key Points

- The Java Memory Model (JMM) defines which writes a thread is allowed to see; visibility comes from happens-before edges, not from timing.
- A `volatile` write followed by a read that sees it is the simplest edge, and it also publishes the plain writes made before it.
- Use a `volatile` flag for one-way signals and a `volatile` reference to an immutable snapshot for related values.
- `volatile` doesn't make read-modify-write steps atomic; use atomics, locks or `java.util.concurrent` classes.
- Passing tests prove little about races, and the same rules apply to virtual threads.

## What Is the Java Memory Model?

The Java Memory Model (JMM) is the part of the Java Language Specification, [Chapter 17.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4), that defines which values a read of a shared variable is allowed to return when several threads access it. The current model arrived in Java 5 through JSR-133, which replaced an original model that was hard to reason about and too weak in places such as `final` fields.

The problem it solves is portability. Compilers, the JIT and processors all reorder and cache memory operations to run faster. Without a contract, the same multithreaded program could behave differently on every JVM and CPU. The JMM gives you that contract: if your program has no *data races*, it behaves as if all threads' actions ran in one interleaved order.

A data race is two accesses to the same variable from different threads, where at least one is a write and nothing orders them. That's the situation the JMM asks you to avoid.

## Why Do We Need It?

You may be wondering why the reload flag needs special treatment at all. The variable is in memory, and the other thread just reads it. Let's try it without any synchronization:

```java
class StaleFlag {
    static boolean reloaded;

    public static void main(String[] args) throws InterruptedException {
        Thread worker = new Thread(() -> {
            long spins = 0;
            while (!reloaded) {
                spins++;
            }
            System.out.println("Saw the reload after " + spins + " spins");
        });
        worker.start();
        Thread.sleep(500);
        reloaded = true;
        System.out.println("Reload flag set");
        worker.join(2000);
        System.out.println(worker.isAlive() ? "Worker is still spinning" : "Worker stopped");
        System.exit(0);
    }
}
```

Run it with `java StaleFlag.java`. On a HotSpot JDK 21 you'll likely see this:

```text
Reload flag set
Worker is still spinning
```

The main thread set the flag, but the worker never noticed. Nothing in the program orders the write and the read, so the JIT compiler is allowed to read `reloaded` once and reuse that value forever. The JMM permits this result, so it isn't a JVM bug. Without the model, you'd have no way to tell which outcomes are bugs and which are allowed.

## How It Works

The diagram above shows the pattern this entry is about: a plain write, then a write to a `volatile` flag in one thread, and a read of that flag followed by a read of the value in another. The JMM explains why that works with a few building blocks:

- **Actions**: reads and writes of shared variables, locks, unlocks, and starting or joining threads.
- **Program order**: inside one thread, each action comes before the next one in your source code.
- **Synchronizes-with**: certain pairs of actions in different threads. A write to a `volatile` variable synchronizes-with every later read of that variable that sees the write. Unlocking a monitor synchronizes-with the next lock of the same monitor. `Thread.start()` synchronizes-with the first action of the new thread, and the last action of a thread synchronizes-with another thread's successful `join()`.
- **Happens-before**: the combination of program order and synchronizes-with, and it's transitive. If write A happens-before read B, B is guaranteed to see A, unless another write to the same variable gets in between.

Let's follow the chain for our reload flag:

{% image /assets/images/handbook/java-memory-model-happens-before.svg, width=640px, alt="Program order, then synchronizes-with, then program order connect the write of 250 to the read in the request thread" %}

Notice that the two threads are connected only by the `volatile` edge in the middle. The write of `250` comes before it in the reloader thread, and the read of `maxConnections` comes after it in the request thread. Since happens-before is transitive, the request thread must see 250. The plain field doesn't need to be `volatile` itself.

## Example

Here's the reload flag done right. Save it as `ConfigReload.java` and run `java ConfigReload.java` with JDK 11 or later.

```java
class ConfigReload {
    static int maxConnections = 100;
    static volatile boolean reloaded;

    public static void main(String[] args) throws InterruptedException {
        Thread reloader = new Thread(() -> {
            maxConnections = 250;
            reloaded = true;
        }, "config-reloader");
        reloader.start();

        while (!reloaded) {
            Thread.onSpinWait();
        }
        System.out.println("maxConnections = " + maxConnections);
        reloader.join();
    }
}
```

```text
maxConnections = 250
```

You'll always get 250, never 100. The loop finishes because the `volatile` read can't be cached across iterations, and the value is correct because of the chain in the figure. `Thread.onSpinWait()` is only a hint to the CPU that we're busy-waiting; it isn't what makes the program correct.

Two details are easy to miss. First, the order of the two assignments matters. If you swap them, the reader can see `reloaded == true` before the worker writes 250, and printing 100 becomes a legal result. Second, `reloader.join()` doesn't help here, because we print before calling it.

## When to Use It

You use the JMM every time you share data between threads, usually through higher-level tools. Here's how to choose:

- **A `volatile` flag** fits one-way signals: stop, reloaded, initialized. One thread writes, others read.
- **A `volatile` reference to an immutable object** fits a configuration snapshot with several fields. Readers get either the old object or the new one, never a mix.
- **Atomics or locks** fit read-modify-write steps. `count++` on a `volatile int` is still a race; use `AtomicInteger.incrementAndGet()` or `synchronized`.
- **`java.util.concurrent`** classes such as `ConcurrentHashMap` and `CountDownLatch` document their own [memory consistency effects](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/package-summary.html#MemoryVisibility), so you rarely need to build these chains yourself.

For a real server, the snapshot approach is the one to reach for. A Java record keeps it short:

```java
record Limits(int maxConnections, int requestTimeoutSeconds) {}

private static volatile Limits current = new Limits(100, 30);

static void reload(Limits next) { current = next; }
static Limits limits() { return current; }
```

A request thread calls `limits()` once and uses that snapshot for the whole request, so it can't combine the new connection limit with the old timeout.

A few pitfalls to keep in mind:

- **Passing tests prove little.** A racy program can work for months on one machine and fail on another JVM version or architecture.
- **Double-checked locking needs `volatile`.** Without it, another thread can see a non-null reference to a partly constructed object.
- **Virtual threads follow the same rules.** The JMM applies to all threads, including the [virtual threads in Java 21](/2025/12/06/exploring-java-21-new-features/).

## Summary

Next time a request thread acts on a flag, trace the chain back to the write you care about. If you can't draw it, use a `volatile` snapshot or a `java.util.concurrent` class.

**Related:** [JVM Garbage Collection](/handbook/concepts/jvm-garbage-collection/) · [Event Loop](/handbook/concepts/event-loop/) · [Dependency Injection](/handbook/concepts/dependency-injection/) · [Design Patterns](/handbook/cheat-sheets/design-patterns/) · [Code Review Checklist](/handbook/best-practices/code-review-checklist/)

[JLS: Happens-before order](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5) · [JSR-133 FAQ](https://www.cs.umd.edu/~pugh/java/memoryModel/jsr-133-faq.html)
