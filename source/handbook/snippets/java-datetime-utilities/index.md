---
title: Java DateTime Utilities
layout: sheet
flow: ['Mar 9, 03:30 UTC', 'Mar 8, 23:30 in New York', '05:00 UTC to 04:00 UTC next day', '23 hours of sales']
area: Programming
technologies: [Java, Date and Time]
language: Java
updated: 2026-11-12
description: Convert an instant to a local date and calculate the exact UTC bounds of a reporting day.
---

This `java.time` snippet converts a stored UTC instant to a store's local date and returns the exact UTC start and end of that reporting day. It matters when the two disagree: an order stored at `03:30 UTC` on March 9, 2026 was placed at 11:30 p.m. on March 8 in New York, on the day daylight saving time started.

## Day Bounds in a Time Zone

Start `jshell` with JDK 17 or later and paste the following code. `dayWindow` gets the start of a date and the start of the next date in the given zone, then converts each one to an `Instant` for a database query.

```java
import java.time.*;
import java.time.format.DateTimeFormatter;

record Window(Instant start, Instant end) {
    boolean contains(Instant value) {
        return !value.isBefore(start) && value.isBefore(end);
    }
}

Window dayWindow(LocalDate date, ZoneId zone) {
    return new Window(date.atStartOfDay(zone).toInstant(),
                      date.plusDays(1).atStartOfDay(zone).toInstant());
}
```

## Run It

Paste this into the same session:

```java
var zone = ZoneId.of("America/New_York");
var order = Instant.parse("2026-03-09T03:30:00Z");
var local = order.atZone(zone);
var day = dayWindow(local.toLocalDate(), zone);
System.out.println(local.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME));
System.out.println(day.start() + " to " + day.end());
System.out.println(Duration.between(day.start(), day.end()).toHours());
System.out.println(day.contains(order) + " " + day.contains(day.end()));
```

```text
2026-03-08T23:30:00-04:00
2026-03-08T05:00:00Z to 2026-03-09T04:00:00Z
23
true false
```

The `true` tells us the order belongs to March 8. The `false` matters just as much: an order placed exactly at the following midnight belongs to March 9.

## How It Works

At midnight on March 8, New York was five hours behind UTC. By the next midnight, it was four hours behind. That's why the day lasts `23` hours.

{% image /assets/images/handbook/dst-reporting-day.svg, width=640px, alt="The March 8 reporting day runs from 05:00 UTC to 04:00 UTC the next day, 23 hours, because clocks jump from 2 a.m. to 3 a.m. Adding 24 hours to the start overshoots to 1 a.m. on March 9." %}

Notice where we call `plusDays(1)`: on the calendar date, not on the `Instant`. Follow the long arrow at the bottom of the diagram. Adding 24 hours to the start lands at `05:00Z`, an hour past the end of the window. Run `day.start().plus(Duration.ofHours(24)).atZone(zone)` in the same session and you'll get `2026-03-09T01:00-04:00[America/New_York]`. A 24-hour query would also pick up orders placed between midnight and 1 a.m. on March 9.

A few points to keep in mind when you use the bounds:

- **Half-open ranges.** For a column that stores instants, bind `day.start()` and `day.end()` to `created_at >= ? AND created_at < ?`. The next report starts exactly where this one ends, even if your database stores fractions of a millisecond.
- **Testing "today".** If your report uses the current date, call `LocalDate.now(Clock.fixed(order, zone))`. You can reproduce March 8 in a test without changing the clock or time zone on your machine.

[Java API: LocalDate.atStartOfDay](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/time/LocalDate.html#atStartOfDay(java.time.ZoneId))
