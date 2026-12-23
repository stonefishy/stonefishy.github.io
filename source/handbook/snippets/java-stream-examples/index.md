---
title: Java Stream Examples
layout: sheet
flow: ['4 orders, 1 unpaid', '3 paid orders', 'Ada: 350 + 250 = 600', '[Ada=600, Ben=600]']
area: Programming
technologies: [Java, Streams]
language: Java
updated: 2025-06-24
description: Sum each customer's paid orders with Collectors.toMap, then rank the totals with a tie-breaking comparator.
---

This Java Streams snippet adds up each customer's paid orders and ranks customers by total spend. Sorting individual orders and calling `limit(3)` gives the wrong answer: two smaller orders can add up to more than one large order, and unpaid orders shouldn't count at all.

{% image /assets/images/handbook/stream-orders.svg, width=600px, alt="Filter out Cy's unpaid order. Merge Ada's 350 and 250 cents. Ada and Ben each paid 600 cents." %}

## Sum by Customer

Open `jshell` with JDK 17 or later and paste the following. Amounts are in cents so we can add them as integers.

```java
import java.util.*;
import java.util.stream.Collectors;

record Order(String customer, long cents, boolean paid) {}
var orders = List.of(
    new Order("Ada", 350, true),
    new Order("Ben", 600, true),
    new Order("Ada", 250, true),
    new Order("Cy", 900, false)
);

var totals = orders.stream().filter(Order::paid).collect(
    Collectors.toMap(Order::customer, Order::cents, Math::addExact));
System.out.println(totals.get("Ada"));
```

You should see `600`.

## Rank the Totals

Paste this into the same session:

```java
var ranking = totals.entrySet().stream().sorted(
    Map.Entry.<String, Long>comparingByValue().reversed()
        .thenComparing(Map.Entry.comparingByKey())
).limit(3).map(entry -> entry.getKey() + "=" + entry.getValue()).toList();
System.out.println(ranking);
```

```text
[Ada=600, Ben=600]
```

## How It Works

- **The merge function.** The first time the stream meets Ada, `toMap()` puts `350` in the map. At her second order, the key already exists. The two-argument `toMap()` would throw an `IllegalStateException`; with the third argument, Java calls `Math.addExact(350L, 250L)` and stores `600`. `addExact` also throws if the sum overflows a `long`.
- **Where `reversed()` goes.** It applies only to the value comparator, so larger totals come first while equal totals still sort by name, Ada before Ben. Move `reversed()` after `thenComparing()` and the names are reversed too.
- **Unpaid orders.** Change Cy's `paid` flag to `true` and run both blocks again. Cy moves to the top with `900`.
- **No sales.** If no orders are paid, `ranking` is empty. Use `ranking.stream().findFirst().orElse("No sales")` if your dashboard displays only the winner.

[Java API: Collectors](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Collectors.html)
