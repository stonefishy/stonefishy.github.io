---
title: Interview Preparation Resources
layout: sheet
area: Learning
technologies: [System Design, Algorithms, AWS, Azure, Google Cloud]
updated: 2026-12-25
description: A curated list of free and official resources for system design, algorithm, behavioural and cloud architect certification preparation, plus a study path through this Handbook.
---

Technical interviews and architect certifications test different things, but the preparation overlaps: you need a mental catalog of patterns, the habit of explaining trade-offs out loud, and enough practice that the format stops being a distraction. This entry covers system design, data structures and algorithm patterns, behavioural interviews, the three main cloud architect exams, and practice tools.

I picked resources that are free (or have a substantial free core), maintained by the exam owner or an active community, and updated in 2026. For certifications I link only the official exam pages and guides, because exam versions change and third-party summaries lag behind. Most items teach a pattern and then make you apply it; reading alone won't get you through a whiteboard session.

## System Design

### System Design Primer

The [System Design Primer](https://github.com/donnemartin/system-design-primer) is a large open-source study guide covering scalability topics and worked interview questions.

**Best for:** a broad map of the topics before you go deep.

**Why I recommend it:** It covers caching, load balancing, databases and asynchronism in one place, and its exercises include sample solutions you can compare against after you've tried your own.

**Start with:** **Performance vs scalability** and **Latency vs throughput**, then one design question with a timer running.

### System Design in a Hurry

Hello Interview's [System Design in a Hurry](https://www.hellointerview.com/learn/system-design/in-a-hurry/introduction) is a free course built around what interviewers actually assess, with premium deep dives on top.

**Best for:** a short, structured refresher when the interview is weeks away rather than months.

**Why I recommend it:** It works backwards from the interview: a delivery framework, the core concepts and the patterns that come up repeatedly. That keeps you from going deeper than an interview can reward.

**Start with:** the introduction, then **Delivery** and **Core Concepts**, and practice the delivery steps on one question end to end.

## Data Structures and Algorithm Patterns

### Tech Interview Handbook Algorithms and Grind 75

The [Tech Interview Handbook](https://www.techinterviewhandbook.org/algorithms/study-cheatsheet/) has topic-by-topic algorithm guides, and its [Grind 75](https://www.techinterviewhandbook.org/grind75/) tool builds a weekly problem plan.

**Best for:** turning "I should practice LeetCode" into a schedule that fits your available hours.

**Why I recommend it:** Each topic guide lists techniques and corner cases to watch for, and Grind 75 orders problems by priority so a short preparation window still covers the essentials.

**Start with:** the **Array** and **String** guides, then a Grind 75 plan sized to your weeks.

### NeetCode Roadmap

The [NeetCode Roadmap](https://neetcode.io/roadmap) groups common interview problems into patterns such as two pointers, sliding window, graphs and dynamic programming.

**Best for:** learning to recognize which pattern a new problem belongs to.

**Why I recommend it:** The roadmap is a dependency graph, so you meet binary search before the problems that build on it. The roadmap is free; some NeetCode courses are paid.

**Start with:** **Arrays & Hashing**, then **Two Pointers**.

### VisuAlgo

[VisuAlgo](https://visualgo.net/en) animates data structures and algorithms step by step; it was created at the National University of Singapore.

**Best for:** building intuition for heaps, graph traversals and balanced trees before you code them.

**Why I recommend it:** You can enter your own input and watch each step, which makes it easy to check a dry run you'd otherwise do on paper.

**Start with:** the binary heap and graph traversal visualizations.

## Behavioural Interviews

### Tech Interview Handbook Behavioral Chapter

The [behavioral interview chapter](https://www.techinterviewhandbook.org/behavioral-interview/) explains what these rounds assess and how to structure answers.

**Best for:** engineers who prepare hard for coding rounds and improvise the behavioural one.

**Why I recommend it:** It walks through the STAR format (Situation, Task, Action, Result), common question types and how answers signal seniority.

**Start with:** **How to prepare for behavioral interviews**, then write five STAR stories from your own work.

### Amazon Leadership Principles

Amazon's [Leadership Principles](https://www.amazon.jobs/content/en/our-workplace/leadership-principles) are the values its behavioural questions are built around.

**Best for:** any Amazon interview, and as a checklist of traits that most companies probe.

**Why I recommend it:** Each principle is a short paragraph, so you can map your stories to them and spot gaps, such as having no example for **Ownership** or **Have Backbone; Disagree and Commit**.

**Start with:** **Customer Obsession** and **Ownership**, and one story for each.

## Cloud Architect Certification Guides

### AWS Certified Solutions Architect - Professional

The [official certification page](https://aws.amazon.com/certification/certified-solutions-architect-professional/) lists a 180-minute exam with 75 multiple-choice or multiple-response questions, at 300 USD.

**Best for:** engineers designing multi-account AWS workloads.

**Why I recommend it:** The [exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html) now describes SAP-C03 and includes a comparison with SAP-C02, so you study the version you'll actually sit. Its five domains read like a design review checklist.

**Start with:** the exam guide's content outline, then the official practice question set.

### Microsoft Azure Solutions Architect Expert (AZ-305)

The [Azure Solutions Architect Expert](https://learn.microsoft.com/en-us/credentials/certifications/azure-solutions-architect/) certification requires exam AZ-305 plus the Azure Administrator Associate certification.

**Best for:** architects designing identity, data, continuity and infrastructure solutions on Azure.

**Why I recommend it:** The [AZ-305 study guide](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-305) lists the skills measured as of April 17, 2026 with their weights; infrastructure design is the largest at 30 to 35 percent.

**Start with:** **Skills at a glance**, then the free practice assessment linked from the guide.

### Google Cloud Professional Cloud Architect

The [Professional Cloud Architect](https://cloud.google.com/learn/certification/cloud-architect) page is Google Cloud's official entry point for the exam, its guide and sample questions.

**Best for:** architects working on Google Cloud or in multicloud teams.

**Why I recommend it:** The exam has historically used published case studies, which is good practice for reading requirements under time pressure.

**Start with:** the exam guide, and check which case studies the current version lists.

## Practice

### Excalidraw

[Excalidraw](https://excalidraw.com/) is an open-source virtual whiteboard with a hand-drawn style.

**Best for:** rehearsing system design answers the way remote interviews run them.

**Why I recommend it:** Remote design rounds often use a shared whiteboard. Drawing boxes and arrows while talking is a separate skill from knowing the answer, and it needs practice.

**Start with:** a 45-minute mock: requirements, estimates, high-level design, then one deep dive.

### Coding Interview University

[Coding Interview University](https://github.com/jwasham/coding-interview-university) is a multi-month self-study plan for computer science fundamentals.

**Best for:** engineers without a CS degree, or with a long runway before interviews.

**Why I recommend it:** It's a checklist you work through in order, which helps when the hard part is knowing what you haven't studied yet.

**Start with:** **Don't feel you aren't smart enough**, then **Choose a Programming Language** and the **Data Structures** section.

## Study Path Through This Handbook

Use the Handbook to review what the resources above teach:

1. **Refresh fundamentals:** the [System Design](/handbook/cheat-sheets/system-design/), [Networking](/handbook/cheat-sheets/networking/) and [SQL](/handbook/cheat-sheets/sql/) cheat sheets.
2. **Learn the recurring concepts:** [CAP Theorem](/handbook/concepts/cap-theorem/), [Consistent Hashing](/handbook/concepts/consistent-hashing/), [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/), [Rate Limiting Algorithms](/handbook/concepts/rate-limiting-algorithms/) and [Idempotency](/handbook/concepts/idempotency/).
3. **Practice trade-off language:** [SQL vs NoSQL](/handbook/comparisons/sql-vs-nosql/), [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) and [Monolith vs Microservices](/handbook/comparisons/monolith-vs-microservices/).
4. **Back answers with practices:** [Caching](/handbook/best-practices/caching/), [Resilience](/handbook/best-practices/resilience/) and [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/).
5. **For a cloud exam:** the [AWS](/handbook/cheat-sheets/aws-services/), [Azure](/handbook/cheat-sheets/azure-services/) or [GCP](/handbook/cheat-sheets/gcp-services/) services cheat sheet, plus [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/).

## How to Choose

Start with the round you're weakest at, not the one you enjoy. If coding rounds worry you, follow Grind 75 or the NeetCode Roadmap and use VisuAlgo when a structure doesn't click. For design rounds, read System Design in a Hurry, then use the Primer's questions on Excalidraw with a timer.

Don't leave behavioural preparation for the last evening: five written STAR stories cover most questions. For a certification, the official exam guide is the syllabus; everything else is supporting material.
