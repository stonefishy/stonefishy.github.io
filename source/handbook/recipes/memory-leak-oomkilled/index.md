---
title: Memory Leak and OOMKilled
layout: sheet
area: Reliability
technologies: [Java, JVM, Kubernetes, Linux]
flow: ['Read the exit reason', 'Compare heap and limit', 'Watch heap after GC', 'Check native memory']
updated: 2026-12-25
description: Tell a Kubernetes OOMKilled container apart from a Java OutOfMemoryError, size the heap for the container, and find whether heap or native memory is growing.
---

The `stock-sync` pod restarts every few hours. It's a Java service that syncs warehouse inventory counts from barcode scanners, and `kubectl get pods` shows a rising `RESTARTS` count. The logs end mid-sentence: no stack trace, no `OutOfMemoryError`. What killed it?

Two different things are called "out of memory" here, and they need different fixes. Let's find out which one we have first.

## Key Points

- **OOMKilled** (exit code 137) means the kernel killed the container for going over its memory limit. The JVM gets no chance to log anything.
- **`java.lang.OutOfMemoryError`** means the JVM couldn't allocate inside its own heap or another JVM area. The process usually logs it and may keep running.
- The heap is only part of a Java process's memory. Thread stacks, metaspace, code cache, direct buffers and native libraries all count against the container limit.
- A leak shows as heap usage **after GC** rising over time, not as a high heap peak.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Last exit reason | `kubectl describe pod <pod>` | `OOMKilled` / 137 or an application error |
| Memory limit | `kubectl get pod <pod> -o jsonpath='{.spec.containers[0].resources}'` | The limit the kernel enforces |
| Current usage | `kubectl top pod <pod>` | How close the pod is to the limit |
| Heap settings | `jcmd <pid> VM.flags` | The heap size the JVM chose |
| Heap after GC | `jcmd <pid> GC.heap_info` | Whether live data keeps growing |
| Native memory | `jcmd <pid> VM.native_memory summary` | Memory outside the heap (needs NMT) |

## 1. Read the Exit Reason

```bash
kubectl describe pod stock-sync-7d9c6b5f4-x2kqp
kubectl logs stock-sync-7d9c6b5f4-x2kqp --previous
kubectl get events --sort-by=.lastTimestamp
```

In `describe`, look at the container's **Last State**. This is the shape (illustrative):

```text
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137
```

Exit code 137 is 128 + 9: the process received `SIGKILL`. `Reason: OOMKilled` confirms that the [memory limit was enforced by the kernel](https://kubernetes.io/docs/tasks/configure-pod-container/assign-memory-resource/). If instead `--previous` logs show `java.lang.OutOfMemoryError: Java heap space`, the JVM ran out of heap before the container hit its limit. Go to step 3 and treat it as a heap problem.

Inside the container on a cgroup v2 node, `/sys/fs/cgroup/memory.events` counts `oom_kill` events and `memory.current` shows usage that you can compare with `memory.max`.

## 2. Compare the Heap With the Container Limit

The JVM detects the container memory limit and, by default, sets the maximum heap to [25% of it](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html) (`-XX:MaxRAMPercentage`). Many teams raise that, and that's where trouble starts. Check what the JVM actually chose:

```bash
jcmd 1 VM.flags | tr ' ' '\n' | grep -E 'MaxHeapSize|MaxRAMPercentage'
```

Say the limit is 1 GiB and someone set `-XX:MaxRAMPercentage=90`. The heap may grow to about 920 MiB, leaving roughly 100 MiB for metaspace, a few hundred thread stacks, the JIT's code cache, GC structures and direct buffers. That doesn't fit, so the kernel kills the container even though the heap itself is "fine".

A safer starting point leaves a quarter to a third of the limit for non-heap memory:

```yaml
resources:
  requests:
    memory: 1Gi
  limits:
    memory: 1Gi
env:
  - name: JAVA_TOOL_OPTIONS
    value: "-XX:MaxRAMPercentage=70 -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps"
```

Treat 70% as something to measure, not a rule: a service with many threads or large direct buffers needs more headroom. Mount `/dumps` on a volume that survives restarts.

## 3. Watch Heap Usage After GC

A busy heap that drops back after each collection is healthy. A leak is a floor that keeps rising. Check it a few times, minutes or hours apart:

```bash
jcmd 1 GC.heap_info
jstat -gcutil 1 10000
```

Or enable GC logging with `-Xlog:gc` and compare the heap size after each full or mixed collection. If the after-GC value keeps climbing under steady traffic, take two heap dumps some time apart and compare them, as described in [Analyze a Java Heap Dump](/handbook/recipes/analyze-a-java-heap-dump/):

```bash
jcmd 1 GC.heap_dump /dumps/stock-sync-01.hprof
```

Heap dumps can contain credentials and business data, so keep them in a restricted location.

## 4. Check Native Memory

If the heap floor is flat but the container's memory keeps growing, the growth is outside the heap. Start the JVM with Native Memory Tracking (it adds some overhead), take a baseline, and compare later:

```bash
# JVM option: -XX:NativeMemoryTracking=summary
jcmd 1 VM.native_memory baseline
jcmd 1 VM.native_memory summary.diff
```

The diff shows growth by area, such as `Thread`, `Class` (metaspace), `Code` or `Other` (which includes direct `ByteBuffer`s). A rising `Thread` count often means an unbounded thread pool; rising `Class` often means repeated class loading. NMT doesn't track memory allocated by native libraries outside the JVM, so if the process's RSS grows while NMT stays flat, suspect a native library or the allocator.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Heap too large for the limit | `MaxHeapSize` close to the container limit | Lower `MaxRAMPercentage` or raise the limit |
| Unbounded cache or collection | After-GC heap rising; one owner dominates the dump | Add eviction, size bounds or TTLs |
| Thread leak | NMT `Thread` growing; `Thread.print` count rising | Use a bounded pool; close executors |
| Direct buffer growth | NMT `Other` growing | Set `-XX:MaxDirectMemorySize`; release buffers |
| Classloader leak | Metaspace growing after redeploys or dynamic proxies | Fix the reference that keeps old classloaders alive |
| Limit simply too small | Usage flat but close to the limit at peak | Raise the request and limit together |

## Verify the Fix

Deploy one replica and run it under normal traffic for longer than the old restart interval. `RESTARTS` should stay flat, `memory.current` should level off below `memory.max`, and the heap after GC should settle instead of climbing.

## Prevent It Next Time

- Alert on container memory as a percentage of its limit and on restart counts, not only on heap usage.
- Export JVM heap-after-GC and non-heap metrics, so a slow leak shows up days before the kill.
- Keep `HeapDumpOnOutOfMemoryError` on, with a writable, protected dump path.
- Load test with production-like data for hours, not minutes, before releases that add caches or thread pools.

**Related:** [Analyze a Java Heap Dump](/handbook/recipes/analyze-a-java-heap-dump/) · [High CPU Usage](/handbook/recipes/high-cpu-usage/) · [JVM Garbage Collection](/handbook/concepts/jvm-garbage-collection/) · [Kubernetes CrashLoopBackOff and Pending Pods](/handbook/recipes/kubernetes-crashloopbackoff-pending-pods/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/)

[Kubernetes: Assign Memory Resources](https://kubernetes.io/docs/tasks/configure-pod-container/assign-memory-resource/) · [JDK: java command](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html) · [JDK: jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html) · [Linux: cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
