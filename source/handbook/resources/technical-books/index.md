---
title: Technical Books
layout: sheet
area: Engineering
technologies: [System Design, Refactoring, SRE, SQL]
updated: 2026-12-25
description: A curated list of books on data systems, code design, architecture and reliability, with who each one suits and which chapter to read first.
---

Documentation tells you how to use a tool. A good technical book explains the ideas that outlast the tool: why replicas disagree, how to change code you're afraid to touch, or what makes a service fail at 3 am. This list collects books in four areas: data systems, code design, architecture and reliability.

I chose books that are still relevant years after publication, written by practitioners or researchers who built or studied the systems they describe, and practical enough that you can apply a chapter at work the following week. Where a free online edition exists, I've linked to it.

## Data Systems

### Designing Data-Intensive Applications

[Designing Data-Intensive Applications](https://martin.kleppmann.com/2026/03/24/designing-data-intensive-applications-2e.html) by Martin Kleppmann, with Chris Riccomini as co-author of the second edition (O'Reilly, March 2026), explains how databases, replication, partitioning and stream processing work under the hood.

**Best for:** backend developers who choose or operate databases, queues and caches.

**Why I recommend it:** It compares designs instead of teaching one product, so you learn why a replica can return stale data or why a distributed transaction is expensive. That's the knowledge you need when a vendor's documentation glosses over a trade-off. The second edition updates the material for cloud services and newer data systems; the [book website](https://dataintensive.net/) has buying links. If you already own the 2017 first edition, it still covers the core ideas.

**Start with:** the chapter on replication, especially reading your own writes and monotonic reads. The [Isolation Levels](/handbook/concepts/isolation-levels/) entry is a good companion.

### Use The Index, Luke!

[Use The Index, Luke!](https://use-the-index-luke.com/) by Markus Winand is the free web edition of his book *SQL Performance Explained*.

**Best for:** application developers who write SQL and want to understand why a query is slow.

**Why I recommend it:** It explains indexing from the developer's side, with examples for several databases. After reading it you'll know why the column order in a composite index matters and when `ORDER BY ... LIMIT` can stop early.

**Start with:** [Concatenated Keys](https://use-the-index-luke.com/sql/where-clause/the-equals-operator/concatenated-keys), then [Top-N queries](https://use-the-index-luke.com/sql/partial-results/top-n-queries). See also [Database Design Principles](/handbook/best-practices/database-design-principles/).

## Code Design and Maintenance

### Refactoring

[Refactoring: Improving the Design of Existing Code](https://martinfowler.com/books/refactoring.html) by Martin Fowler, with Kent Beck (2nd edition, 2018), is the reference catalog of small, behavior-preserving code changes.

**Best for:** anyone who maintains code they didn't write.

**Why I recommend it:** Each refactoring comes with its motivation, step-by-step mechanics and an example, so you can make a structural change in safe steps instead of one risky rewrite. The second edition uses JavaScript for its examples.

**Start with:** the opening example chapter, then browse the [online catalog](https://refactoring.com/catalog/) for Extract Function and Split Phase.

### Working Effectively with Legacy Code

[Working Effectively with Legacy Code](https://www.informit.com/store/working-effectively-with-legacy-code-9780131177055) by Michael Feathers (Pearson, 2004) is a guide to changing large codebases that have no tests.

**Best for:** getting untested code under test before you change it.

**Why I recommend it:** It's organized around the situations you actually face, such as a class you can't instantiate in a test harness, and gives specific dependency-breaking techniques for each. The examples are mostly in Java and C++, but the techniques carry over.

**Start with:** the chapter on dependency-breaking techniques, then the problem-oriented chapter that matches your situation.

### A Philosophy of Software Design

[A Philosophy of Software Design](https://web.stanford.edu/~ouster/cgi-bin/book.php) by John Ousterhout (2nd edition, 2021) is a short book on managing complexity through module and interface design.

**Best for:** developers who want a vocabulary for "this code is hard to change".

**Why I recommend it:** Its idea of deep modules, simple interfaces hiding substantial functionality, is easy to apply in code review. The second edition also compares its views with *Clean Code*, which helps when the two books disagree.

**Start with:** the chapter "Modules Should Be Deep".

## Architecture

### Fundamentals of Software Architecture

[Fundamentals of Software Architecture](https://fundamentalsofsoftwarearchitecture.com/) by Mark Richards and Neal Ford (O'Reilly, second edition) is a broad introduction to architecture characteristics, styles and the architect's role.

**Best for:** senior developers moving into architecture decisions.

**Why I recommend it:** It treats architecture as a set of trade-offs and gives you a consistent way to compare styles such as layered, event-driven and microservices against characteristics like scalability and testability.

**Start with:** the chapters on architecture characteristics, then one architecture style you're considering. The book site also hosts free [architecture katas](https://fundamentalsofsoftwarearchitecture.com/katas/) for group practice.

### Clean Architecture

[Clean Architecture: A Craftsman's Guide to Software Structure and Design](https://www.informit.com/store/clean-architecture-a-craftsmans-guide-to-software-structure-9780134494166) by Robert C. Martin (Pearson, 2017) presents design principles and a layered approach that keeps business rules independent of frameworks.

**Best for:** teams discussing how to keep domain logic separate from databases and web frameworks.

**Why I recommend it:** The dependency rule, which says source code dependencies point inward toward the business rules, is a useful lens even if you don't adopt the full structure. Read it critically; it's opinionated, and some advice suits small services less well.

**Start with:** the part on architecture and the dependency rule.

## Reliability and Operations

### Release It!

[Release It! Second Edition](https://pragprog.com/titles/mnee2/release-it-second-edition/) by Michael Nygard (Pragmatic Bookshelf, 2018) is about designing software that survives production.

**Best for:** developers who write services that call other services.

**Why I recommend it:** It catalogs how systems fail, such as integration points without timeouts, and pairs those antipatterns with stability patterns like Circuit Breaker and Bulkheads. You can apply most of them in client code today.

**Start with:** the **Stability Antipatterns** and **Stability Patterns** chapters.

### The Site Reliability Workbook

[The Site Reliability Workbook](https://sre.google/workbook/table-of-contents/) (Google, 2018, free online) is the practical companion to Google's *Site Reliability Engineering* book.

**Best for:** teams setting up SLOs and alerts for the first time.

**Why I recommend it:** It turns SRE ideas into worked procedures with example numbers, such as choosing an SLO and building burn-rate alerts. That's more actionable than the principles in the first book.

**Start with:** [Implementing SLOs](https://sre.google/workbook/implementing-slos/), then [Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/). The [SLO](/handbook/glossary/slo/) glossary entry covers the terms.

## How to Choose

Pick the book that matches the problem you're facing now. A slow query points to Use The Index, Luke!; stale reads or a database decision point to DDIA. Code you're afraid to change calls for Working Effectively with Legacy Code first and Refactoring second. A service that falls over when a dependency slows down needs Release It!.

If you're building a reading list rather than solving a problem, start with DDIA and A Philosophy of Software Design: one for systems, one for code. Read a chapter, then try the idea on your own code before moving on. For free online material on the same topics, see [System Design Resources](/handbook/resources/system-design-resources/).

**Related:** [Database Design Principles](/handbook/best-practices/database-design-principles/) ? [Consistency Models](/handbook/concepts/consistency-models/) ? [Resilience](/handbook/best-practices/resilience/) ? [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/) ? [Interview Preparation Resources](/handbook/resources/interview-preparation/)
