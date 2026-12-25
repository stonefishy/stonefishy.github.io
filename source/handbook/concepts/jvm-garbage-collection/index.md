---
title: JVM Garbage Collection
layout: sheet
area: Programming
technologies: [Java, JVM]
updated: 2026-12-25
diagram: gc
diagramAlt: Readings parsed by the weather ingester start in the young generation; most die there, and the rolling window of recent readings survives and is promoted to the old generation.
diagramSection: How It Works
description: Learn how the JVM decides which objects are garbage, why heaps are split into generations, how G1, ZGC, Parallel and Serial differ, and how to size the heap and read GC logs.
---

Your Java service answers in 5 ms most of the time, but every so often a request takes 200 ms for no obvious reason. Or a container gets killed for using too much memory even though the heap "should" fit. Both symptoms often lead to the same place: the garbage collector.

**Garbage collection** (GC) is how the JVM reclaims memory from objects you no longer use. We'll follow a weather-station ingester that parses millions of sensor readings, keeps a rolling window of recent ones per station and throws the rest away. It's a typical workload: lots of short-lived objects and a smaller set that lives for a while.

## Key Points

- An object is garbage when no chain of references reaches it from a **GC root**, such as a local variable on a thread's stack or a static field.
- Most objects die young, so the heap is split into a young and an old generation; young collections are frequent and cheap.
- Collectors mark live objects, then reclaim the rest by sweeping or by copying and compacting survivors. Some of that work stops application threads.
- **G1** is the default on most machines. **ZGC** targets sub-millisecond pauses and is generational by default since JDK 23. **Parallel** favours throughput; **Serial** suits small heaps.
- Start tuning with heap size and GC logs (`-Xlog:gc`), not with dozens of flags.

## What Is JVM Garbage Collection?

**JVM garbage collection** is the automatic memory management in the Java Virtual Machine: it finds objects that the program can no longer reach and frees the memory they occupy. You allocate with `new`, and you never call `free`.

The collector decides liveness by **reachability**. It starts from the GC roots: local variables and operands on each thread's stack, static fields of loaded classes, JNI references and a few JVM internals. Anything reachable through a chain of references from a root is live. Everything else is garbage, even if it still points at other objects. Two objects that reference only each other are collected together.

GC removes two classic bugs of manual memory management: freeing an object too early and never freeing it. It can't save you from *reachable* leaks, such as a cache that grows forever.

## Why Do We Need It?

Without GC, every Java library would need rules about who frees each object, and every mistake would be a crash or a security bug.

The price is CPU time, extra memory headroom and, for parts of the work, **stop-the-world pauses** while application threads wait at a safepoint. For our ingester, a pause means readings queue up and dashboards lag. Understanding GC lets you choose which cost you'd rather pay.

## How It Works

### The Generational Hypothesis

Most objects die young. In the ingester, each incoming line creates a `String`, an array of fields and a `Reading`. Within microseconds, the line and the array are unreachable. Only the readings kept in the per-station window survive for a while.

HotSpot's collectors exploit this by dividing the heap into generations, as the diagram above shows:

- New objects are allocated in the **young generation** (an *eden* space plus *survivor* spaces).
- A **young collection** copies the few live objects out of eden into a survivor space and treats the rest of eden as free. Its cost depends on the number of *live* objects, not dead ones, which is why it's cheap when most objects are garbage.
- Objects that survive several young collections are **promoted** to the **old generation**, which is collected less often.

### Mark, Sweep and Compact

Every tracing collector does some version of the same three steps:

1. **Mark**: traverse from the roots and flag every reachable object.
2. **Sweep**: treat unmarked memory as free.
3. **Compact** (or copy): move live objects together so free memory is contiguous and allocation stays a fast pointer bump.

Serial and Parallel stop all application threads for this work. G1 marks the old generation concurrently, and ZGC also relocates objects concurrently, leaving only short pauses.

### The Collectors

| Collector | Flag | Design goal | Good fit |
| --- | --- | --- | --- |
| G1 | `-XX:+UseG1GC` | Balance throughput and a pause-time goal (`-XX:MaxGCPauseMillis`) | Default for most services |
| ZGC | `-XX:+UseZGC` | Sub-millisecond pauses, independent of heap size | Latency-sensitive services, large heaps |
| Parallel | `-XX:+UseParallelGC` | Maximum throughput, longer pauses acceptable | Batch jobs |
| Serial | `-XX:+UseSerialGC` | Minimal overhead, single thread | Small heaps, single-CPU containers |

According to Oracle's [GC tuning guide](https://docs.oracle.com/en/java/javase/25/gctuning/ergonomics.html), the JVM picks **G1** on "server-class" machines, those with at least two processors and 1792 MB of memory, and **Serial** otherwise. That catches people out in small containers. G1 divides the heap into equal-sized regions and, after a concurrent mark, runs *mixed* collections that clean the old regions with the most garbage first, hence the name Garbage-First.

**ZGC** became generational in JDK 21 as an option ([JEP 439](https://openjdk.org/jeps/439)), the default ZGC mode in JDK 23 ([JEP 474](https://openjdk.org/jeps/474)), and the only mode in JDK 24 ([JEP 490](https://openjdk.org/jeps/490)). Oracle documents it as providing maximum pauses under a millisecond at some cost in throughput.

## Example

Here's a small version of the ingester. It parses 2 million readings for 500 stations and keeps the latest 200 per station. Save it as `WeatherIngest.java` and run it with JDK 21 or later; the single-file launcher compiles it for you:

```java
import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;

public class WeatherIngest {
    record Reading(String station, long time, double tempC, double windKmh, String raw) {}

    static final int STATIONS = 500;
    static final int WINDOW = 200;   // readings kept per station: these survive and get promoted

    public static void main(String[] args) {
        Map<String, ArrayDeque<Reading>> recent = new HashMap<>();
        long parsed = 0;

        for (long t = 0; t < 4_000; t++) {
            for (int s = 0; s < STATIONS; s++) {
                String station = "WS-" + s;
                // Short-lived garbage: the raw line and the parse buffer die right away.
                String raw = station + "," + t + "," + (15 + s % 10) + ".5," + (t % 40) + ".0";
                String[] fields = raw.split(",");
                Reading r = new Reading(fields[0], t, Double.parseDouble(fields[2]),
                        Double.parseDouble(fields[3]), raw);
                parsed++;

                ArrayDeque<Reading> window = recent.computeIfAbsent(station, k -> new ArrayDeque<>());
                window.addLast(r);
                if (window.size() > WINDOW) {
                    window.removeFirst();   // now unreachable: garbage after it was promoted
                }
            }
        }

        System.out.printf("parsed %,d readings, kept %,d%n", parsed,
                recent.values().stream().mapToInt(ArrayDeque::size).sum());
        for (GarbageCollectorMXBean gc : ManagementFactory.getGarbageCollectorMXBeans()) {
            System.out.printf("%-20s collections=%d time=%dms%n",
                    gc.getName(), gc.getCollectionCount(), gc.getCollectionTime());
        }
    }
}
```

Run it with a deliberately small heap and GC logging:

```bash
java -Xmx64m -Xlog:gc WeatherIngest.java
```

Here's an excerpt from one run on JDK 21 (Temurin, Windows). Timings and counts will differ on your machine:

```text
[0.105s][info][gc] Using G1
[2.755s][info][gc] GC(5) Pause Young (Concurrent Start) (G1 Evacuation Pause) 51M->39M(64M) 16.520ms
[2.755s][info][gc] GC(6) Concurrent Mark Cycle
[2.779s][info][gc] GC(6) Pause Remark 47M->47M(64M) 5.384ms
[2.785s][info][gc] GC(6) Pause Cleanup 52M->52M(64M) 0.147ms
[2.786s][info][gc] GC(6) Concurrent Mark Cycle 31.284ms
[2.801s][info][gc] GC(7) Pause Young (Prepare Mixed) (G1 Evacuation Pause) 53M->43M(64M) 14.257ms
[2.830s][info][gc] GC(8) Pause Young (Mixed) (G1 Evacuation Pause) 54M->39M(64M) 12.782ms
...
parsed 2,000,000 readings, kept 100,000
G1 Young Generation  collections=74 time=1078ms
G1 Concurrent GC     collections=30 time=40ms
G1 Old Generation    collections=0 time=0ms
```

Read a line like `51M->39M(64M) 16.520ms` as: heap used before, heap used after, total heap, pause length. Notice the story it tells:

- **Young pauses** dominate. Each one throws away most of eden because the raw lines are already dead.
- With only 64 MB, the promoted window fills the old generation, so G1 starts a **concurrent mark**. Its pauses (`Remark`, `Cleanup`) are short; the marking itself ran alongside the application.
- **Mixed** collections then clean old regions full of readings that fell out of the window.
- `G1 Old Generation collections=0` means no full, stop-everything compaction was needed.

Now run it with `-Xmx256m`. In our run, there were 10 young collections and no concurrent marks, because the old generation never got close to full. Try `-XX:+UseParallelGC` or `-XX:+UseZGC` and compare the logs.

## When to Use It

You don't choose whether to use GC on the JVM, but you do choose how much attention to give it. Start here:

- **Leave the default collector** unless measurements show a problem.
- **Set the heap size deliberately.** By default, the maximum heap is a quarter of available memory. On Linux, the JVM detects container limits (`UseContainerSupport` is on by default), so in a 2 GB container you get about 512 MB of heap. Use `-XX:MaxRAMPercentage=75` or an explicit `-Xmx`, and leave room for metaspace, thread stacks, direct buffers and native memory.
- **Turn on GC logging in production.** `-Xlog:gc*:file=gc.log` is cheap and gives you evidence when latency spikes.
- **Switch collectors for a measured reason.** Pause times too long on G1: try ZGC. Batch job where only total time matters: try Parallel.

| Symptom | Likely cause | First step |
| --- | --- | --- |
| Frequent young pauses | High allocation rate | Reduce allocation, or give the young generation more room |
| Old generation keeps growing | Reachable leak or undersized heap | Take a heap dump and look for large collections |
| Long full GC pauses | Heap too small for live data | Increase heap, then check for leaks |
| Container OOM-killed | Heap plus native memory exceeds the limit | Lower `MaxRAMPercentage`, check native usage |

Pitfalls:

- **Calling `System.gc()`.** It requests a full collection and usually makes things worse.
- **Copying old tuning flags.** Flags for CMS, which was removed in JDK 14, or for ancient JDKs can hurt or stop the JVM from starting.
- **Confusing leaks with GC problems.** If the live set keeps growing, no collector will fix it.

## Summary

The JVM collects any object it can't reach from a GC root. Because most objects die young, collectors split the heap into generations and spend most effort on cheap young collections, with concurrent marking and short pauses for the old generation. G1 is the sensible default, ZGC trades some throughput for very short pauses, and Parallel and Serial cover throughput and small-heap niches.

For the weather ingester, the lesson was the same as for most services: give the heap realistic headroom, read the GC log, and change collectors only when the log shows a reason.

**Related:** [Java Memory Model](/handbook/concepts/java-memory-model/) · [Containers](/handbook/concepts/containers/) · [Event Loop and Async I/O](/handbook/concepts/event-loop/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)

[Oracle: HotSpot GC Tuning Guide](https://docs.oracle.com/en/java/javase/25/gctuning/) · [Oracle: java command options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html) · [JEP 474: ZGC Generational Mode by Default](https://openjdk.org/jeps/474) · [JEP 439: Generational ZGC](https://openjdk.org/jeps/439)
