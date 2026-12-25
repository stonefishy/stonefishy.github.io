---
title: CI/CD
expansion: Continuous Integration and Continuous Delivery/Deployment
layout: sheet
area: Infrastructure
technologies: [CI/CD, GitHub Actions, DevOps, Testing]
updated: 2026-12-25
description: Learn what continuous integration, continuous delivery and continuous deployment each mean.
---

**Continuous Integration and Continuous Delivery/Deployment (CI/CD)** is the practice of merging small changes often, verifying each one automatically and keeping the software ready to release at any time.

**Continuous integration** means every developer integrates into the main branch at least daily, and each push triggers an automated build and test run. The point is to find integration problems while the change is small and fresh in your head. A broken main build is the team's top priority, because everyone builds on it.

**Continuous delivery** extends that: every change that passes the pipeline produces an artifact that *could* go to production, and releasing it is a business decision made with one click. **Continuous deployment** removes the click, so every passing change goes to production automatically. The "CD" in CI/CD can mean either, so check which one a team actually means.

A pipeline usually runs stages from fast to slow: compile and unit tests, then static checks such as [SAST](/handbook/glossary/sast-dast/), then building an image and an [SBOM](/handbook/glossary/sbom/), then deployment to staging and integration tests. The same artifact moves through every stage; you never rebuild it for production.

## Example

A game studio's leaderboard service runs this GitHub Actions workflow on every push to `main`:

```yaml
name: leaderboard-ci
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '21'
      - run: ./mvnw --batch-mode verify
```

That's CI. Adding a job that pushes the image and deploys it to staging, with a manual approval before production, makes it continuous delivery.

## Related

- [Testing Strategy](/handbook/best-practices/testing-strategy/)
- [IaC](/handbook/glossary/iac/)
- [Code Review Checklist](/handbook/best-practices/code-review-checklist/)
- [Martin Fowler: Continuous Integration](https://martinfowler.com/articles/continuousIntegration.html)
- [Martin Fowler: Continuous Delivery](https://martinfowler.com/bliki/ContinuousDelivery.html)
