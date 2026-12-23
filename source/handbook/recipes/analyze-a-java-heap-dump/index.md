---
title: Analyze a Java Heap Dump
layout: sheet
area: Programming
technologies: [Java, JVM, Eclipse MAT]
flow: ['Dump the heap', 'Rank by retained heap', 'Trace GC roots', 'Compare two dumps']
updated: 2025-07-03
description: Trace retained Java objects to their owners with jcmd and the Eclipse Memory Analyzer dominator tree.
---

Let's say you run a batch of requests against an order API. All the requests have finished, but the JVM is still using most of its heap. You open the class histogram and find millions of `byte[]` objects. Where would you start looking in your Java code?

We could be looking at orders in a cache, or the application might still be processing a queue of requests. Let's use Eclipse Memory Analyzer (MAT) to find out what's keeping those arrays in memory.

## 1. Capture a representative snapshot

If you already have an HPROF file, open it in MAT and go to step 2. Otherwise, we'll use `jcmd` from the same JDK as the application. For this example, use a local HotSpot JDK 17+ test instance you control and run the commands as the user running the JVM.

Taking a dump can trigger a full garbage collection and pause the application. Allow several gigabytes if needed for the dump and MAT's indexes. Use a restricted directory since the dump can include credentials and customer data.

Run `jcmd -l` first. Find your application's process ID in the list and use it in place of `12345` below. Choose a new absolute filename in a directory the JVM can write to.

```bash
jcmd -l
jcmd 12345 help GC.heap_dump
jcmd 12345 GC.heap_dump /private/diagnostics/orders-01.hprof
```

The `help` command shows the dump options for that JVM. Wait for `jcmd` to confirm that it created the file before opening it. The output looks something like this (illustrative values):

```text
12345:
Heap dump file created [734003200 bytes in 4.217 secs]
```

If it can't attach, check the user, PID namespace and JVM attach settings.

## 2. Find the largest owner

In MAT, choose **File → Open Heap Dump**, select `orders-01.hprof` and open **Dominator Tree**. Sort by **Retained Heap** with the largest value first.

Why sort by retained heap? Take a look at the two size columns for a `HashMap`:

- **Shallow heap** measures the object itself.
- **Retained heap** estimates the memory that could be reclaimed if that object became unreachable, including the objects reachable only through it.

{% image /assets/images/handbook/java-retained-heap.svg, width=640px, alt="A small HashMap retains the order arrays reachable only through it, but not an array a worker thread also holds" %}

The map itself may be quite small, while its entries keep hundreds of megabytes of order data alive. Notice order 3 in the picture. A worker thread still points to it, so removing the map wouldn't free it, and MAT leaves it out of the map's retained heap. Expand the large branches until you recognize a class from your application. The map's retained size already includes its children in the tree, so don't add those numbers together.

## 3. Explain why the objects survive

Select one of the arrays and run **Path To GC Roots**, excluding weak and soft references. Suppose you find a path like `OrderCache → map → entry → byte[]`. Now we have something specific to look for in the code. What do we use as the cache key? When do we remove an order from the map?

If the path leads to a worker thread instead, check whether it's still processing an order. A response from the API doesn't necessarily mean the background work has finished.

Run the same batch again, wait for the work to finish and take another dump as `orders-02.hprof`. Compare the entry count and retained heap for the same cache. If we requested the same orders twice, would you expect twice as many keys? Check that against the cache's eviction policy before calling it a leak. A single large dump can't tell you whether the cache keeps growing, and a heap dump doesn't cover all native memory.

[JDK: jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html) · [Eclipse MAT: Dominator tree](https://help.eclipse.org/latest/topic/org.eclipse.mat.ui.help/concepts/dominatortree.html)
