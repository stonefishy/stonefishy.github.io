---
title: High CPU Usage
layout: sheet
area: Reliability
technologies: [Linux, Java, JVM, Kubernetes]
flow: ['Find the hot process', 'Find the hot thread', 'Map it to a stack', 'Profile and fix']
updated: 2026-12-25
description: Trace high CPU from the busy process to the exact thread and code path, and tell real saturation apart from GC work and Kubernetes throttling.
---

The alert says `quote-engine CPU > 90% for 10 minutes`. The quote engine is a Java service that prices insurance quotes, and p99 latency has doubled. Is the code stuck in a loop, is the garbage collector working overtime, or is Kubernetes simply not giving the pod enough CPU?

High CPU is a symptom, not a diagnosis. Let's narrow it down from the process to the thread to the line of code.

## Key Points

- Find the busiest thread, not just the busiest process. One spinning thread looks very different from every thread being busy.
- For the JVM, match the OS thread ID from `top -H` to the `nid` in a `jcmd Thread.print` dump.
- A profiler (async-profiler or JDK Flight Recorder) shows where CPU time goes over a period; a single thread dump only shows a moment.
- In Kubernetes, check throttling in `cpu.stat` before you blame the code. A throttled pod is slow but may not be saturating any CPU.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Busiest processes | `top -o %CPU` | Which process is using the CPU |
| Busiest threads | `top -H -p <pid>` | One hot thread or many |
| Per-thread history | `pidstat -t -p <pid> 5` | Whether the hot thread stays hot |
| JVM stacks | `jcmd <pid> Thread.print` | What each Java thread is running |
| GC activity | `jstat -gcutil <pid> 1000` | Whether GC time keeps climbing |
| Pod throttling | `cat /sys/fs/cgroup/cpu.stat` | Whether the CPU limit is the bottleneck |

## 1. Find the Process and Thread

Start on the node or inside the container. `top` sorted by CPU shows the process; `top -H` with a PID shows its threads, each with its own thread ID in the `PID` column.

```bash
top -o %CPU
top -H -p 4127
pidstat -t -p 4127 5 3
```

`pidstat` (from the sysstat package) prints usage per thread over several intervals, so you can tell a thread that is permanently busy from one that spiked once. Note whether the time is mostly `%usr` (your code) or `%system` (kernel work such as syscalls or page faults).

Write down the IDs of the hottest threads. If dozens of threads share the load evenly, you're probably looking at more traffic or a hot code path used by every request. If one thread is pinned near 100%, suspect a loop.

## 2. Map the Thread to a Java Stack

Take two or three thread dumps a few seconds apart:

```bash
jcmd 4127 Thread.print > /private/diagnostics/quote-threads-1.txt
```

Every thread in the dump has an `nid`, the native thread ID that `top -H` shows. Here's a real line from a JDK 21 test program with one spinning thread:

```text
"quote-pricer-1" #21 [33676] prio=5 os_prio=0 cpu=4578.12ms elapsed=6.41s tid=0x000001a3e769f950 nid=33676 runnable
   java.lang.Thread.State: RUNNABLE
	at Spin.lambda$main$0(Spin.java:1)
```

JDK 21 prints the `nid` in decimal, so it matches `top -H` directly. Older JDKs such as 8 and 11 print it in hex (`nid=0x...`), so convert the ID first with `printf '%x\n' 33676`. Notice the `cpu=` field as well: it's the total CPU time that thread has used so far.

If the same thread shows the same frames in every dump, you've found the hot path. If the hot threads are named like `GC Thread#0` or `G1 Conc#0`, go to step 4 instead.

## 3. Profile Where the Time Goes

Thread dumps are snapshots. To see which methods use CPU over a whole interval, use a sampling profiler. With [async-profiler](https://github.com/async-profiler/async-profiler):

```bash
asprof -d 30 -f /private/diagnostics/quote-cpu.html 4127
```

It writes a flame graph: the widest frames are where the CPU time went. If you can't install anything, JDK Flight Recorder is built into the JDK:

```bash
jcmd 4127 JFR.start duration=60s filename=/private/diagnostics/quote.jfr
```

Open the recording in JDK Mission Control and check the method profiling view. Both tools are designed for low overhead, but try them on a test instance before you attach to production.

## 4. Rule Out GC and Throttling

**GC-driven CPU.** When the heap is nearly full, the collector runs again and again and burns CPU while freeing little memory. Watch the old generation (`O`) and total GC time (`GCT`) columns:

```bash
jstat -gcutil 4127 1000 10
```

If `O` stays near 100% and `GCT` climbs every second, the real problem is memory. Continue with [Memory Leak and OOMKilled](/handbook/recipes/memory-leak-oomkilled/).

**Kubernetes CPU throttling.** [Kubernetes enforces a CPU limit by throttling](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/): once the container uses its quota for the period, its threads wait. On a cgroup v2 node, read the counters inside the container:

```bash
cat /sys/fs/cgroup/cpu.max
cat /sys/fs/cgroup/cpu.stat
```

`cpu.max` shows the quota and period (for example `200000 100000` means two CPUs). In `cpu.stat`, compare `nr_throttled` with `nr_periods` and check whether `throttled_usec` keeps growing. A pod that is throttled in many periods while the node still has idle CPU isn't saturating the hardware; it's hitting its limit. That's a sizing decision, not a code bug. See the [cgroup v2 documentation](https://docs.kernel.org/admin-guide/cgroup-v2.html) for the field definitions.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Runaway loop | One thread pinned near 100% with the same frames in every dump | Fix the exit condition; add a bound or timeout |
| Catastrophic regex backtracking | Hot frames in `java.util.regex.Pattern` on certain inputs | Rewrite the pattern without nested quantifiers; limit input length |
| GC pressure | `GCT` climbing, old generation near full | Find the leak or size the heap; see the memory playbook |
| CPU limit too low | `nr_throttled` rising, idle CPU on the node | Raise or remove the limit; keep a realistic request |
| Genuine load | Many threads busy, request rate up | Scale out, cache, or optimize the widest flame graph frames |
| Busy spin or retry storm | Hot frames in a retry or polling loop | Add backoff with jitter; use blocking waits |

## Verify the Fix

Deploy to one instance first and compare it with the others. Per-thread CPU in `pidstat` should drop, the suspicious frames should disappear from a new flame graph, and p99 latency should return to its usual range. For a throttling fix, `nr_throttled` should stop growing as fast as before.

## Prevent It Next Time

- Alert on container CPU throttling as well as CPU usage, so a too-small limit shows up before latency suffers.
- Keep async-profiler or JFR available in your images, so you can profile without a redeploy.
- Add input length limits and timeouts around regex matching and other user-controlled computation.
- Load test pricing changes with realistic data before release.

**Related:** [JVM Garbage Collection](/handbook/concepts/jvm-garbage-collection/) · [Memory Leak and OOMKilled](/handbook/recipes/memory-leak-oomkilled/) · [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)

[JDK: jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html) · [async-profiler](https://github.com/async-profiler/async-profiler) · [Linux: cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html) · [Kubernetes: Resource Management](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
