---
title: CQRS
layout: sheet
area: Architecture
technologies: [CQRS, DDD, System Design]
updated: 2026-12-25
diagram: cqrs
diagramAlt: A command updates the write model, which emits an event that updates the read model used by queries.
diagramSection: How It Works
description: Learn what Command Query Responsibility Segregation is, how separate write and read models stay in sync through events, and when the extra moving parts are worth it.
---

Picture a clinic's appointment system. The front desk books, moves and cancels appointments, and every booking has to respect rules: one patient per doctor per slot, no bookings outside opening hours. Meanwhile, hundreds of patients open the portal to see which slots are still free.

Those two jobs pull a single data model in opposite directions. Command Query Responsibility Segregation (CQRS) splits them. Let's see what CQRS is, how the two sides stay in sync, and build a small version of the clinic in Java.

## Key Points

- CQRS separates the write model that accepts commands and enforces rules from one or more read models shaped for queries.
- Events keep the read models up to date, so reads are eventually consistent with writes.
- Use it where reads and writes have very different shapes or loads, or where several views come from the same data; keep plain CRUD elsewhere.
- Enforce rules in the write model, never against the read model, and show users the command's result rather than a fresh read.
- Make projectors idempotent and keep a way to rebuild read models.

## What Is CQRS?

CQRS is an architectural pattern that uses one model to *change* data and a separate model to *read* it.

- A **command** expresses an intention to change something, such as `BookAppointment`. It can be rejected, and it returns little more than success or a reason for failure.
- A **query** asks a question, such as `GetOpenSlots`. It never changes state, and it returns data shaped for the screen that asked.

The idea grew out of Bertrand Meyer's Command-Query Separation principle, which says a method should either change state or return data, not both. Greg Young applied it at the level of whole models around 2010 and gave it the CQRS name. Martin Fowler's [CQRS article](https://martinfowler.com/bliki/CQRS.html) is a good short introduction.

For a one-paragraph definition, see the [CQRS glossary entry](/handbook/glossary/cqrs/).

## Why Do We Need It?

In a classic CRUD design, the same entity serves both sides. An `Appointment` class validates bookings *and* feeds the portal's slot list. That works until the two sides want different things:

- **Different shapes.** The write side thinks in appointments and rules. The portal wants "free slots per doctor for next week", which means joining schedules, appointments and holidays on every request.
- **Different load.** Patients browse far more often than the front desk books. You may want to scale or cache the read side without touching the write side.
- **Different change rates.** Adding a new portal screen shouldn't risk breaking booking rules.

CQRS lets each side have the model that suits it. The write model stays small and focused on invariants. The read model is denormalized, precomputed and cheap to query.

## How It Works

The diagram above shows the core loop. A command goes to the write model. When the write model accepts the change, it publishes an *event* describing what happened. Something listens for that event and updates the read model. Queries go only to the read model.

Here's the same flow for our clinic:

{% image /assets/images/handbook/cqrs-clinic-flow.svg, width=640px, alt="The front desk sends BookAppointment to the write model, which records an event in the same commit; a projector updates the open_slots read model that the patient portal queries" %}

1. **The front desk** sends `BookAppointment`. The write model checks that the slot exists and isn't taken, then stores the appointment. The front desk gets `booked` or `slot taken` back immediately.
2. **In the same commit**, the write model records an `AppointmentBooked` event. Writing both together means we never store a booking without its event. That's the transactional outbox described in [ACID vs BASE](/handbook/concepts/acid-vs-base/).
3. **A projector** reads new events and updates `open_slots`, a table with one row per free slot.
4. **The patient portal** runs `GetOpenSlots`, which is a simple lookup on `open_slots`.

Notice the dashed arrow labeled "async, may lag". Between steps 2 and 3, the portal can still show a slot that was just booked. The read model is eventually consistent. That's the main cost of CQRS, and the reason the write model, not the read model, must enforce the rules.

The two models don't need separate databases. They can be two sets of tables in one database, or the read model can be a view. Separate stores, such as a relational write side and a search index for reads, are an option, not a requirement. Likewise, CQRS doesn't require event sourcing. Event sourcing stores the events as the source of truth, but our write model here stores the appointments themselves.

## Example

This Java 21 program keeps everything in memory so you can run it as a single file. It uses records for commands and events, a sealed interface so the projector's `switch` covers every event type, and a projector that remembers how far it has read. Save it as `ClinicBooking.java` and run `java ClinicBooking.java`.

```java
import java.util.*;

public class ClinicBooking {

    // Events: the only thing the write side shares with the read side.
    sealed interface Event permits SlotOpened, AppointmentBooked {}
    record SlotOpened(String doctor, String slot) implements Event {}
    record AppointmentBooked(String doctor, String slot, String patient) implements Event {}

    // Commands: intentions that may be rejected.
    record OpenSlot(String doctor, String slot) {}
    record BookAppointment(String doctor, String slot, String patient) {}

    // Write model: enforces "one patient per doctor per slot".
    static class Schedule {
        private final Map<String, String> bookings = new HashMap<>();
        private final Set<String> scheduledSlots = new HashSet<>();
        final List<Event> log = new ArrayList<>();

        void handle(OpenSlot c) {
            if (scheduledSlots.add(c.doctor() + "@" + c.slot())) {
                log.add(new SlotOpened(c.doctor(), c.slot()));
            }
        }

        String handle(BookAppointment c) {
            String key = c.doctor() + "@" + c.slot();
            if (!scheduledSlots.contains(key)) return "rejected: no such slot";
            if (bookings.putIfAbsent(key, c.patient()) != null) return "rejected: slot taken";
            log.add(new AppointmentBooked(c.doctor(), c.slot(), c.patient()));
            return "booked";
        }
    }

    // Read model: a list per doctor, shaped for the patient portal.
    static class OpenSlotsView {
        private final Map<String, SortedSet<String>> byDoctor = new HashMap<>();
        private int position = 0;

        void catchUp(List<Event> log) {
            for (; position < log.size(); position++) {
                switch (log.get(position)) {
                    case SlotOpened e ->
                        byDoctor.computeIfAbsent(e.doctor(), d -> new TreeSet<>()).add(e.slot());
                    case AppointmentBooked e ->
                        byDoctor.getOrDefault(e.doctor(), new TreeSet<>()).remove(e.slot());
                }
            }
        }

        SortedSet<String> query(String doctor) {
            return byDoctor.getOrDefault(doctor, new TreeSet<>());
        }
    }

    public static void main(String[] args) {
        var schedule = new Schedule();
        var view = new OpenSlotsView();

        for (String slot : List.of("09:00", "09:30", "10:00")) {
            schedule.handle(new OpenSlot("dr-okafor", slot));
        }
        view.catchUp(schedule.log);
        System.out.println("Portal shows:     " + view.query("dr-okafor"));

        System.out.println("P-104 at 09:30:   " + schedule.handle(new BookAppointment("dr-okafor", "09:30", "P-104")));
        System.out.println("P-221 at 09:30:   " + schedule.handle(new BookAppointment("dr-okafor", "09:30", "P-221")));
        System.out.println("Before catch-up:  " + view.query("dr-okafor"));

        view.catchUp(schedule.log);
        System.out.println("After catch-up:   " + view.query("dr-okafor"));
    }
}
```

You should see:

```text
Portal shows:     [09:00, 09:30, 10:00]
P-104 at 09:30:   booked
P-221 at 09:30:   rejected: slot taken
Before catch-up:  [09:00, 09:30, 10:00]
After catch-up:   [09:00, 10:00]
```

Let's walk through it:

- Both patients try to book 09:30. The write model's `putIfAbsent` lets only the first one through, so `P-221` is rejected at the moment of booking. In a database, a unique constraint on `(doctor, slot)` plays this role.
- `Before catch-up` still lists 09:30. The event is in the log, but the projector hasn't processed it. That's the lag from the diagram.
- After `catchUp`, the read model drops 09:30. Because the projector stores its `position`, calling it again won't apply the same event twice.

In production, the log would be an outbox table or a broker such as Kafka. See [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) if you're choosing one. The projector would run as a background worker that saves its position together with its updates.

## When to Use It

CQRS is a good fit when:

- Reads and writes have very different shapes, such as a booking workflow versus a searchable timetable.
- Read traffic is much heavier than write traffic and needs its own scaling or caching.
- The domain has rich rules worth isolating in a focused write model. CQRS pairs naturally with [Domain-Driven Design](/handbook/concepts/domain-driven-design/), where commands map to aggregate operations.
- Several read models are needed from the same data, such as a portal view, a doctor's daily list and a reporting export.

It's a poor fit when:

- The screens edit and display the same few fields. Plain CRUD is simpler and immediately consistent.
- Users must see their own change instantly everywhere, and you can't design the UI around the lag.
- The team doesn't have a reason to operate projectors, event delivery and replays.

Watch out for these pitfalls:

- **Validating against the read model.** If `BookAppointment` checks `open_slots` before booking, two requests can both see 09:30 free. Enforce rules in the write model.
- **Re-querying after a command.** Show the front desk the command's result, not a fresh read that may not include the change yet.
- **Non-idempotent projectors.** Events are usually delivered at least once. Track the last processed position or event ID.
- **No way to rebuild.** Keep enough events, or a full rebuild query, to recreate a read model after a bug fix.
- **Applying CQRS everywhere.** Use it for the parts of the system that need it. The clinic's staff settings page can stay CRUD.

## Summary

You gain focused models and independent scaling, and you pay with eventual consistency and extra moving parts.

Start with one screen where reads and writes clearly disagree, like the clinic's open-slot list. Keep the booking rules in the write model, project the list from events, and tell the front desk the result of the command rather than what the portal shows.

**Related:** [Event Sourcing](/handbook/concepts/event-sourcing/) · [Domain-Driven Design](/handbook/concepts/domain-driven-design/) · [Idempotency](/handbook/concepts/idempotency/) · [CQRS glossary entry](/handbook/glossary/cqrs/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/)

[Martin Fowler on CQRS](https://martinfowler.com/bliki/CQRS.html) · [Azure CQRS pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs)