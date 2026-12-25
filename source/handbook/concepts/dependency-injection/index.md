---
title: Dependency Injection
layout: sheet
area: Programming
technologies: [Java, Spring, Testing]
updated: 2026-12-25
diagram: di
diagramAlt: ReminderService depends on a MessageSender interface. A test supplies a recording sender and production supplies an SMTP sender.
diagramSection: How It Works
description: Learn what dependency injection is, how constructor injection and a composition root work, and how to test a clinic reminder service without sending real email.
---

Let's say you're working on a clinic's reminder service. Every morning it emails patients who have an appointment tomorrow. You'd like a unit test that checks one thing: only tomorrow's patients get a reminder.

So why does the test need an SMTP server, and why does it pass on Monday and fail on Friday? Both problems have the same cause, and dependency injection is the usual fix. Let's take a look at what it is and how it works in plain Java and in Spring.

## Key Points

- Dependency injection moves the choice of *which* implementation a class uses out of the class and into a composition root.
- Prefer constructor injection: it makes dependencies visible and lets tests pass in fakes without a framework.
- Inject anything that talks to the outside world or varies by environment, including clocks and random number generators.
- A framework like Spring is optional; it automates wiring you could write by hand in `main`.
- Avoid field injection, service locators and interfaces for plain values; a long constructor signals a class that does too much.

## What Is Dependency Injection?

Dependency injection (DI) means an object receives the collaborators it needs from the outside instead of creating or looking them up itself. The collaborator is the *dependency*; passing it in, usually through the constructor, is the *injection*.

Martin Fowler named the pattern in his 2004 article [Inversion of Control Containers and the Dependency Injection pattern](https://martinfowler.com/articles/injection.html), at a time when containers such as Spring and PicoContainer were popularizing it. The idea is older and simpler than any framework: a class says *what* it needs, and someone else decides *which* implementation it gets.

The problem it solves is hidden, hard-wired dependencies. A class that calls `new SmtpClient()` or `LocalDate.now()` internally can't be tested or reconfigured without changing its code.

## Why Do We Need It?

Here's the version without DI:

```java
class ReminderService {
    private final SmtpClient smtp = new SmtpClient("mail.clinic.internal", 587);

    int remindTomorrow(List<Appointment> appointments) {
        LocalDate tomorrow = LocalDate.now().plusDays(1);
        // filter and call smtp.send(...)
    }
}
```

It looks tidy, but two decisions are buried inside it. The class picks the mail server, so every test sends real email or fails when the server is unreachable. It also reads the system clock, so the result depends on the day you run the test.

With DI, `ReminderService` asks for a `MessageSender` and a `Clock`. Production code passes the SMTP sender and the system clock. A test passes a sender that records messages in a list and a clock fixed to a known date. The business rule doesn't change at all.

## How It Works

Take a look at the diagram above. `ReminderService` only knows about `MessageSender`. Whoever creates the service decides whether that's a test recorder or the SMTP sender. DI has three parts:

- **The consumer** is the class doing the work: `ReminderService`. It declares its dependencies as constructor parameters and never calls `new` on them.
- **The abstraction** is what the consumer depends on: the `MessageSender` interface and `java.time.Clock`. Keep it small and shaped around what the consumer needs.
- **The composition root** is the one place that creates the real objects and wires them together. In a plain Java program, that's `main`. In a Spring application, it's the container.

{% image /assets/images/handbook/dependency-injection-composition-root.svg, width=640px, alt="Spring wires SmtpMessageSender and the system clock; a unit test wires RecordingSender and a fixed clock into the same ReminderService constructor" %}

Notice that both sides end at the same constructor call. Only the composition root knows about SMTP or the real clock; `ReminderService` never imports either.

You can inject through a constructor, a setter or a field. Prefer the constructor for required dependencies. The object is complete as soon as it's created, the fields can be `final`, and a test can see everything it has to provide just by reading the constructor.

## Example

Let's put the whole reminder service in one file. Save it as `ReminderDemo.java` and run `java ReminderDemo.java` with JDK 17 or later.

```java
import java.time.*;
import java.util.ArrayList;
import java.util.List;

class ReminderDemo {
    interface MessageSender {
        void send(String to, String subject, String body);
    }

    record Appointment(String patientEmail, String doctor, LocalDateTime startsAt) {}

    static final class ReminderService {
        private final MessageSender sender;
        private final Clock clock;

        ReminderService(MessageSender sender, Clock clock) {
            this.sender = sender;
            this.clock = clock;
        }

        int remindTomorrow(List<Appointment> appointments) {
            LocalDate tomorrow = LocalDate.now(clock).plusDays(1);
            int sent = 0;
            for (Appointment a : appointments) {
                if (a.startsAt().toLocalDate().equals(tomorrow)) {
                    sender.send(a.patientEmail(), "Appointment reminder",
                            "See " + a.doctor() + " at " + a.startsAt().toLocalTime());
                    sent++;
                }
            }
            return sent;
        }
    }

    static final class RecordingSender implements MessageSender {
        final List<String> outbox = new ArrayList<>();

        public void send(String to, String subject, String body) {
            outbox.add(to + " | " + subject + " | " + body);
        }
    }

    public static void main(String[] args) {
        Clock monday8am = Clock.fixed(Instant.parse("2026-03-09T07:00:00Z"), ZoneId.of("Europe/Berlin"));
        RecordingSender sender = new RecordingSender();
        ReminderService service = new ReminderService(sender, monday8am);

        List<Appointment> appointments = List.of(
                new Appointment("p1@example.com", "Dr. Okafor", LocalDateTime.of(2026, 3, 10, 9, 30)),
                new Appointment("p2@example.com", "Dr. Lindqvist", LocalDateTime.of(2026, 3, 12, 14, 0)));

        System.out.println("Sent: " + service.remindTomorrow(appointments));
        sender.outbox.forEach(System.out::println);
    }
}
```

```text
Sent: 1
p1@example.com | Appointment reminder | See Dr. Okafor at 09:30
```

Only the Tuesday appointment gets a reminder, and nothing left your machine. Notice that `main` is our composition root: it's the only place that decides which sender and which clock to use. The fixed clock means this output is the same on any day you run it.

In Spring, the same class needs no changes. With a single constructor, Spring injects its parameters automatically, so you don't need `@Autowired`:

```java
@Component
class SmtpMessageSender implements MessageSender {
    private final JavaMailSender mail;

    SmtpMessageSender(JavaMailSender mail) { this.mail = mail; }

    public void send(String to, String subject, String body) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        mail.send(message);
    }
}

@Configuration
class ClockConfig {
    @Bean
    Clock clock() { return Clock.systemDefaultZone(); }
}
```

Mark `ReminderService` with `@Service`, and the container creates `SmtpMessageSender` and the `Clock` bean and passes them in. You'd still want one integration test that checks the real sender against a test mail server.

## When to Use It

DI fits any dependency that talks to the outside world or changes between environments: email and SMS gateways, HTTP clients, repositories, message queues, clocks and random number generators. It also fits when you expect to swap an implementation, for example moving from SMTP to a transactional email API.

It's a poor fit for plain values and stable helpers. You don't need to inject `ArrayList`, a `record` or a pure function like a date formatter. Wrapping those in interfaces only adds indirection.

Watch out for these pitfalls:

- **Field injection** with `@Autowired` on private fields hides dependencies and forces tests to use reflection or a Spring context.
- **Service locators**, such as calling `context.getBean()` inside a class, bring the hidden dependency back.
- **Long constructors** are a design signal. If a class needs eight collaborators, it probably does too much.
- **Interfaces for everything** aren't required. Introduce one when you have a second implementation or a test double that needs it.

## Summary

Next time a unit test needs a network connection or depends on today's date, look for a `new` or a `now()` inside the class and turn it into a constructor parameter.

**Related:** [Domain-Driven Design](/handbook/concepts/domain-driven-design/) · [Java Memory Model](/handbook/concepts/java-memory-model/) · [Design Patterns](/handbook/cheat-sheets/design-patterns/) · [Testing Strategy](/handbook/best-practices/testing-strategy/) · [Code Review Checklist](/handbook/best-practices/code-review-checklist/)

[Spring Framework: Dependency injection](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html)
