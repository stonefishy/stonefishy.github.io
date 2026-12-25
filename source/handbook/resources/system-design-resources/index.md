---
title: System Design Resources
layout: sheet
area: Architecture
technologies: [System Design, SRE, Distributed Systems]
updated: 2026-12-25
description: A curated list of pattern catalogs, operations guides, papers and practice material for designing systems that hold up in production.
---

System design is the work of deciding how components, data and traffic fit together so a system stays fast, available and affordable as it grows. Good resources help in two ways: they give you named patterns to reach for, and they show you how those patterns fail in production.

This list covers architecture pattern catalogs, reliability and operations guides, foundational distributed systems material and one practice resource. I picked free resources written by people who run large systems or study them for a living, that explain trade-offs rather than prescribe one answer, and that you can return to as a reference. For books on the same topics, see [Technical Books](/handbook/resources/technical-books/).

## Architecture Patterns

### Azure Architecture Center Cloud Design Patterns

The [Cloud Design Patterns catalog](https://learn.microsoft.com/en-us/azure/architecture/patterns/) in the Azure Architecture Center describes common patterns for building reliable, scalable cloud applications.

**Best for:** finding a named pattern for a problem you already have, such as a traffic spike or a flaky dependency.

**Why I recommend it:** Every pattern follows the same layout: context and problem, solution, problems and considerations, and when to use it, including when it might not be suitable. That last part is what makes it useful for decisions. Most of the guidance applies outside Azure too.

**Start with:** [Queue-Based Load Leveling](https://learn.microsoft.com/en-us/azure/architecture/patterns/queue-based-load-leveling), then Circuit Breaker and Retry.

### AWS Well-Architected Framework

The [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/framework.html) is AWS's set of design principles and review questions grouped into pillars such as reliability, security and cost optimization.

**Best for:** reviewing an existing design for gaps before a launch.

**Why I recommend it:** It's written as questions you can answer about your own system, like how you handle a component failure. That turns a vague "is this design good?" into a checklist you can work through with your team.

**Start with:** the Reliability pillar's questions on workload architecture and failure management.

### Microservices.io

[Microservices.io](https://microservices.io/patterns/) is Chris Richardson's pattern language for microservice architectures.

**Best for:** data management and communication problems that appear once a system is split into services.

**Why I recommend it:** It connects the patterns to each other, so you can see that choosing database-per-service leads directly to needing sagas or API composition. Read it alongside [Microservices Design Principles](/handbook/best-practices/microservices-design-principles/).

**Start with:** the [Saga](https://microservices.io/patterns/data/saga.html) pattern.

## Reliability and Operations

### Google SRE Book

[Site Reliability Engineering](https://sre.google/sre-book/table-of-contents/) is Google's free book on how it runs production systems.

**Best for:** understanding overload, cascading failures and how to set reliability targets.

**Why I recommend it:** The chapters on failure are concrete about mechanisms: why retries amplify load, why queues hide problems, and when to shed traffic. Those ideas apply to systems far smaller than Google's.

**Start with:** [Handling Overload](https://sre.google/sre-book/handling-overload/), then **Addressing Cascading Failures**. For the vocabulary, see the [SLO](/handbook/glossary/slo/) entry.

### Amazon Builders' Library

The [Amazon Builders' Library](https://builder.aws.com/learn/topics/builders-library) is a collection of articles by Amazon engineers on how they build and operate services.

**Best for:** detailed operational techniques such as retries, timeouts, caching and deployments.

**Why I recommend it:** Each article describes a specific practice in depth, including the trade-offs that shaped it and the lessons from running it in production. They're short enough to read in one sitting and specific enough to change how you write a client.

**Start with:** [Timeouts, retries, and backoff with jitter](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter), then [Fairness in multi-tenant systems](https://builder.aws.com/content/3Eupj3d2bo4fEvlzYbICMZNhQ3B/fairness-in-multi-tenant-systems).

## Distributed Systems Foundations

### Dynamo Paper

[Dynamo: Amazon's Highly Available Key-value Store](https://www.amazon.science/publications/dynamo-amazons-highly-available-key-value-store) is the 2007 paper describing the storage system behind parts of Amazon's shopping cart.

**Best for:** understanding the techniques behind leaderless, eventually consistent databases.

**Why I recommend it:** It combines consistent hashing, quorums, vector clocks and hinted handoff in one system and explains why each was needed. Many later databases borrowed from it, so the paper gives you the vocabulary to read their docs. Pair it with the [CAP Theorem](/handbook/concepts/cap-theorem/) entry.

**Start with:** the sections on partitioning and replication, then the discussion of conflict reconciliation.

### Jepsen Analyses

[Jepsen](https://jepsen.io/analyses) publishes detailed tests of distributed databases and queues under network partitions and other faults.

**Best for:** checking what a database's consistency guarantees mean in practice.

**Why I recommend it:** The analyses test vendors' documented claims and report where they didn't hold, with the exact scenarios. The [consistency models](https://jepsen.io/consistency) map is a clear reference for terms like serializable and snapshot isolation.

**Start with:** the analysis for a database you already run, then the consistency models page.

## Practice

### System Design Primer

The [System Design Primer](https://github.com/donnemartin/system-design-primer) is a large open source study guide for system design topics and interview questions.

**Best for:** structured practice and a broad overview before going deep elsewhere.

**Why I recommend it:** It covers the core topics in one place and includes worked design exercises with sample solutions you can compare against. Treat it as a map, and use the sources above for depth.

**Start with:** the **Performance vs scalability** and **Latency vs throughput** sections, then one practice question.

## How to Choose

Start with the problem in front of you. If you're designing something new, read the matching pattern in the Azure catalog or Microservices.io and pay attention to when *not* to use it. If you're reviewing a design, walk through the Well-Architected questions. If something is already failing under load, go to the SRE book and the Builders' Library.

Save the Dynamo paper and Jepsen for questions about data consistency across replicas, and use the System Design Primer when you want breadth. If you're preparing for a design interview rather than a real system, [Interview Preparation Resources](/handbook/resources/interview-preparation/) adds timed practice. When you're weighing a larger structural change, [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/) helps frame the decision.

**Related:** [System Design](/handbook/cheat-sheets/system-design/) ? [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) ? [Consistency Models](/handbook/concepts/consistency-models/) ? [Consistent Hashing](/handbook/concepts/consistent-hashing/) ? [Resilience](/handbook/best-practices/resilience/)
