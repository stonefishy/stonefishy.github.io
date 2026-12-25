---
title: Learning Roadmaps
layout: sheet
area: Learning
technologies: [Web, Java, SQL, Kubernetes]
updated: 2026-12-25
description: A staged list of free, official learning paths for web, Java, SQL and container skills, and how to pick your starting point.
flow: ['Web foundations', 'A backend language', 'Data and SQL', 'Containers and Kubernetes']
diagramSection: Roadmap Overviews
---

A learning roadmap answers two questions: what to learn next, and where to learn it properly. This entry covers a path from web basics to a backend language, a database and container deployment, with one or two resources for each stage.

Everything here is free and maintained by the project or vendor that owns the technology, or by a long-running community site. I preferred resources with exercises or a working result at the end of each lesson over video playlists, because you only know you've learned something when you can build it without the tutorial open.

## Roadmap Overviews

### roadmap.sh

[roadmap.sh](https://roadmap.sh/) is a community-maintained collection of visual learning paths for developer roles and technologies.

**Best for:** seeing the whole landscape of a role before you choose what to study.

**Why I recommend it:** Each roadmap separates core topics from optional ones, which helps you avoid spending a month on something you won't need yet. Use it as a map, then go to the official resources below for the actual learning.

**Start with:** the [Backend roadmap](https://roadmap.sh/backend) or the [Java roadmap](https://roadmap.sh/java), depending on your goal.

The four stages in the diagram follow the order most backend and full-stack paths use. Skip any stage you can already do without help.

## Stage 1: Web Foundations

### MDN Learn Web Development

[MDN Learn Web Development](https://developer.mozilla.org/en-US/docs/Learn_web_development) is Mozilla's structured curriculum for HTML, CSS and JavaScript.

**Best for:** beginners and backend developers who never learned the browser side properly.

**Why I recommend it:** It's written by the same team that maintains the MDN reference, so the lessons and the documentation you'll use later agree with each other. Modules end with skill tests you can check yourself against.

**Start with:** **Your first website** in the getting started modules, then the [Core modules](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core).

### The Modern JavaScript Tutorial

[The Modern JavaScript Tutorial](https://javascript.info/) is an open-source, community-maintained course on the JavaScript language and browser APIs.

**Best for:** going deeper on JavaScript after MDN's core modules, especially closures, promises and the event loop.

**Why I recommend it:** Most chapters end with small tasks and solutions, and the language part is separate from the browser part, so backend developers can stop where they need to.

**Start with:** **Promises, async/await**, then compare what you learned with the [Event Loop](/handbook/concepts/event-loop/) entry.

## Stage 2: A Backend Language

### Dev.java Learn

[Dev.java Learn](https://dev.java/learn/) is the official Java learning site from the Java team at Oracle.

**Best for:** learning modern Java from the language owner, including recent features.

**Why I recommend it:** The tutorials are organized from first steps through the language, the core APIs and the JVM, and they're updated for current Java releases rather than Java 8-era idioms.

**Start with:** **Your First Steps in Java**, then **Getting to Know the Language**. The **Mastering the API** section includes a tutorial on virtual threads once you're comfortable with the basics.

### Spring Guides

[Spring Guides](https://spring.io/guides) are short, task-focused tutorials from the Spring team.

**Best for:** turning Java knowledge into a working web service.

**Why I recommend it:** Each guide produces a small running application, often in about 15 minutes, with complete source code you can compare against when something doesn't work.

**Start with:** [Building a RESTful Web Service](https://spring.io/guides/gs/rest-service).

## Stage 3: Data and SQL

### PostgreSQL Tutorial

The [PostgreSQL tutorial](https://www.postgresql.org/docs/current/tutorial.html) is the introductory part of the official PostgreSQL documentation.

**Best for:** learning SQL against a real database you install yourself.

**Why I recommend it:** It's short, accurate and walks from creating a database to joins, aggregates, transactions and window functions, using the same terminology as the rest of the manual.

**Start with:** [2.6. Joins Between Tables](https://www.postgresql.org/docs/current/tutorial-join.html), including the outer join examples. Keep the [SQL Cheat Sheet](/handbook/cheat-sheets/sql/) open alongside it.

### SQLBolt

[SQLBolt](https://sqlbolt.com/) is a set of interactive SQL lessons with exercises that run in the browser.

**Best for:** practicing queries before you've installed a database.

**Why I recommend it:** Every lesson ends with exercises checked immediately, so you get quick feedback on `WHERE`, `JOIN` and `GROUP BY` without any setup.

**Start with:** the first lesson, then the lessons on joins.

## Stage 4: Containers and Kubernetes

### Get Started with Docker Containers

Docker's [Get started with Docker containers](https://docs.docker.com/learn/paths/get-started-with-docker-containers/) learning path introduces images, containers and running applications with Docker.

**Best for:** packaging the application you built in the earlier stages.

**Why I recommend it:** It explains what a container and an image are before asking you to build one, and each guide ends with questions you can use to check your understanding.

**Start with:** the first guide in the path, which explains what a container is. The [Docker Cheat Sheet](/handbook/cheat-sheets/docker/) covers the commands you'll repeat.

### Kubernetes Basics

[Learn Kubernetes Basics](https://kubernetes.io/docs/tutorials/kubernetes-basics/) is the official introductory tutorial from the Kubernetes project.

**Best for:** your first deployment, scaling and rolling update on a cluster.

**Why I recommend it:** Its modules follow the lifecycle of one application, from creating a cluster to deploying, exposing, scaling and updating it, so each step builds on the last.

**Start with:** [Using Minikube to Create a Cluster](https://kubernetes.io/docs/tutorials/kubernetes-basics/create-cluster/cluster-intro/), with the [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/) for `kubectl` commands.

## How to Choose

Find your starting stage with a small project rather than a quiz. Build a task list with a form, a Java API and a database table, then package it in a container. Wherever you get stuck is where you start.

Stay with one primary resource per stage until you finish it. Use roadmap.sh to decide what comes next, and the official documentation to learn it. When a tutorial ends, change one requirement, such as allowing a task without an owner, and make it work without the tutorial open. That's the clearest sign you're ready for the next stage.

**Related:** [Containers](/handbook/concepts/containers/) ? [Event Loop](/handbook/concepts/event-loop/) ? [Database Indexes](/handbook/concepts/database-indexes/) ? [Kubernetes](/handbook/cheat-sheets/kubernetes/) ? [Interview Preparation Resources](/handbook/resources/interview-preparation/)
