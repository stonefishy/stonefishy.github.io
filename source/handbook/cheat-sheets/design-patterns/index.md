---
title: Design Patterns
layout: sheet
technologies: [Design Patterns, Java, OOP]
area: Programming
updated: 2026-12-25
description: Review SOLID and other design principles, all 23 Gang of Four patterns and common enterprise patterns, with where you meet each one and the pairs that are easy to confuse.
---

Is that wrapper a Decorator, a Proxy or an Adapter? Which SOLID principle does a 2,000-line service class break? This sheet gives each design principle and pattern in one line, with the intent, a place you've probably already seen it, and the pairs that are easy to mix up. Examples refer to Java and Spring, but the ideas apply to any object-oriented language.

## SOLID Principles

| Principle | What it says | Sign you're breaking it |
| --- | --- | --- |
| Single Responsibility (SRP) | A class should have one reason to change. | A class that handles HTTP parsing, business rules and SQL. |
| Open/Closed (OCP) | Open for extension, closed for modification. | Adding a payment type means editing a long `switch`. |
| Liskov Substitution (LSP) | Subtypes must work wherever the base type is expected. | A subclass throws `UnsupportedOperationException` for an inherited method. |
| Interface Segregation (ISP) | Clients shouldn't depend on methods they don't use. | One huge interface that every implementer stubs out partly. |
| Dependency Inversion (DIP) | Depend on abstractions; high-level code shouldn't depend on low-level details. | A service creates its own `new MySqlRepository()`. See [Dependency Injection](/handbook/concepts/dependency-injection/). |

## Other Principles

| Principle | What it says |
| --- | --- |
| DRY | Don't repeat yourself: each piece of knowledge has one authoritative home. |
| KISS | Keep it simple; prefer the plainest design that works. |
| YAGNI | You aren't gonna need it: don't build for imagined requirements. |
| Composition over inheritance | Combine small objects instead of building deep class hierarchies. |
| Law of Demeter | Talk only to your immediate collaborators: avoid `a.getB().getC().doIt()`. |
| High cohesion, low coupling | Related code together; few dependencies between modules. |
| Separation of concerns | Different responsibilities in different modules or layers. |
| Program to an interface | Depend on what something does, not how it's implemented. |
| Tell, don't ask | Ask objects to do work instead of pulling their data out and deciding for them. |

## Creational Patterns

These control how objects are created.

| Pattern | Intent | Where you've seen it |
| --- | --- | --- |
| Singleton | Exactly one instance with a global access point. | Spring beans are singleton-scoped by default. Prefer DI over hand-written singletons; in Java an `enum` singleton is the safest form. |
| Factory Method | A method that subclasses override to decide which class to create. | `Collection.iterator()`, `Calendar.getInstance()`. |
| Abstract Factory | Creates families of related objects without naming their classes. | UI toolkits with Windows and macOS widget families; `DocumentBuilderFactory`. |
| Builder | Constructs a complex object step by step. | `StringBuilder`, Lombok `@Builder`, `HttpRequest.newBuilder()`. |
| Prototype | Creates objects by copying an existing instance. | `clone()`, copying a configured template object. |

## Structural Patterns

These compose classes and objects into larger structures.

| Pattern | Intent | Where you've seen it |
| --- | --- | --- |
| Adapter | Converts one interface into another that clients expect. | `Arrays.asList()`, `InputStreamReader` (bytes to characters), wrappers around third-party SDKs. |
| Bridge | Separates an abstraction from its implementation so both can vary. | JDBC: the `DriverManager` API with vendor drivers; logging facades such as SLF4J. |
| Composite | Treats individual objects and groups of objects the same way. | File system trees, UI component trees, nested menu items. |
| Decorator | Adds behaviour by wrapping an object with the same interface. | `BufferedInputStream(new FileInputStream(...))`, `Collections.unmodifiableList()`. |
| Facade | A simple interface over a complex subsystem. | A `CheckoutService` hiding inventory, payment and shipping calls; SLF4J. |
| Flyweight | Shares common state among many small objects. | `Integer.valueOf()` cache, string interning, glyphs in a text editor. |
| Proxy | A stand-in that controls access to another object. | Spring AOP for `@Transactional`, Hibernate lazy loading, remote stubs. |

## Behavioural Patterns

These define how objects communicate and share responsibility.

| Pattern | Intent | Where you've seen it |
| --- | --- | --- |
| Chain of Responsibility | Passes a request along handlers until one handles it. | Servlet filters, Spring Security filter chain, middleware. |
| Command | Wraps a request as an object. | `Runnable` tasks in an executor, undo and redo, job queues. |
| Interpreter | Evaluates sentences of a small language. | Regex engines, SpEL, rule engines. |
| Iterator | Traverses a collection without exposing its structure. | `Iterator`, `for-each`, streams. |
| Mediator | Centralizes communication between objects. | A chat room object, MediatR-style request dispatchers, an air-traffic controller. |
| Memento | Captures and restores an object's state without exposing it. | Undo history, editor snapshots. |
| Observer | Notifies dependants when state changes. | Event listeners, Spring `ApplicationEvent`, reactive streams. |
| State | Changes behaviour when internal state changes, with one class per state. | Order lifecycle (`Pending`, `Paid`, `Shipped`), TCP connection states. |
| Strategy | Swaps interchangeable algorithms behind an interface. | `Comparator`, payment or pricing strategies selected at runtime. |
| Template Method | Defines an algorithm's skeleton; subclasses fill in steps. | `AbstractList`, Spring `JdbcTemplate` callbacks, test lifecycle hooks. |
| Visitor | Adds operations to an object structure without changing its classes. | Compiler AST passes, `FileVisitor` in `java.nio.file`. |

## Enterprise and Architectural Patterns

| Pattern | Intent | Where you've seen it |
| --- | --- | --- |
| Dependency Injection | Objects receive their dependencies instead of creating them. | Spring, Guice. Constructor injection makes dependencies explicit. |
| Repository | A collection-like interface over persistence. | Spring Data `JpaRepository`. A DDD building block; see [Domain-Driven Design](/handbook/concepts/domain-driven-design/). |
| Unit of Work | Tracks changes and commits them together. | JPA persistence context, EF Core `DbContext`. |
| Data Transfer Object (DTO) | A simple object for moving data across boundaries. | API request and response classes, Java records. |
| MVC | Separates model, view and controller. | Spring MVC, Rails. |
| Layered architecture | Presentation, business and data layers with one-way dependencies. | Classic controller, service, repository structure. |
| Hexagonal (ports and adapters) | Core domain logic with adapters for databases, APIs and UIs. | Testable core independent of frameworks; similar to Clean and Onion architecture. |
| Specification | Encapsulates a business rule that can be combined with others. | Spring Data JPA `Specification`. |
| Null Object | A do-nothing implementation instead of `null`. | `Collections.emptyList()`, a no-op logger. |
| Event sourcing and CQRS | Store events; separate reads from writes. | See [CQRS](/handbook/concepts/cqrs/) and [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/). |

## Anti-Patterns

| Anti-pattern | What goes wrong |
| --- | --- |
| God object | One class knows and does too much. |
| Anaemic domain model | Entities are only getters and setters; all logic sits in services. |
| Spaghetti code | Tangled control flow with no clear structure. |
| Golden hammer | Using one familiar tool or pattern for every problem. |
| Premature optimization | Complicating code for speed before measuring. |
| Service locator overuse | Hidden dependencies fetched from a global registry. |
| Pattern overuse | Factories, strategies and interfaces with only one implementation and no expected change. |

## Commonly Confused Patterns

| Patterns | Key difference |
| --- | --- |
| Factory Method / Abstract Factory | One method creating one product, chosen by subclass; an object creating a family of related products. |
| Factory / Builder | Picks which object to create in one call; assembles one complex object step by step. |
| Adapter / Facade | Makes one interface fit another; simplifies a whole subsystem. |
| Adapter / Decorator / Proxy | Changes the interface; keeps the interface and adds behaviour; keeps the interface and controls access. |
| Decorator / Composite | Wraps one object to add behaviour; groups many objects into a tree. |
| Bridge / Adapter | Designed up front so abstraction and implementation vary independently; added later to make existing classes work together. |
| Strategy / State | Client chooses the algorithm; the object switches its own behaviour as its state changes. |
| Strategy / Template Method | Composition: swap a whole algorithm object; inheritance: override steps of a fixed algorithm. |
| Command / Strategy | Wraps a request to queue, log or undo; wraps how something is computed. |
| Observer / pub-sub | Subjects know their observers directly; publishers and subscribers are decoupled by a broker or channel. |
| Mediator / Observer | Central object coordinates peers; subjects broadcast changes to listeners. |
| Chain of Responsibility / Decorator | Any handler may stop the chain; every decorator usually runs and delegates. |
| Singleton / static class | An instance that can implement interfaces and be injected or mocked; a holder of static members with no instance. |
| Repository / DAO | Domain-centric collection of aggregates; table-centric data access operations. |
| DI / service locator | Dependencies are pushed in and visible; dependencies are pulled from a registry and hidden. |

[Refactoring.Guru](https://refactoring.guru/design-patterns) illustrates each pattern with diagrams and code in several languages.
