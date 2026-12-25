---
title: SLA
expansion: Service Level Agreement
layout: sheet
area: Reliability
technologies: [SRE, SLA, Monitoring]
updated: 2026-12-25
description: Learn how an SLA turns a reliability target into a contractual promise with consequences when the provider misses it.
---

**Service Level Agreement (SLA)** is a contract between a service provider and its customers that states the level of service promised and what happens when the provider falls short.

An SLA usually names a metric, a target and a remedy. "Monthly uptime of at least 99.9%, or you get a 10% service credit" is a typical shape. The metric comes from an [SLI](/handbook/glossary/sli/), the target looks like an [SLO](/handbook/glossary/slo/), and the remedy is what turns it into an agreement rather than an internal goal. Remedies are usually service credits, sometimes the right to end the contract.

Because missing an SLA costs money and trust, you set it looser than your internal SLO. If the team aims for 99.95% internally, it can promise 99.9% externally and still have room to notice a bad month and react before the contract is breached.

Read an SLA's definitions as carefully as its numbers. They decide what counts as downtime, which requests are excluded (planned maintenance, client errors, the customer's own misconfiguration), how the measurement window is aligned and whether the customer has to claim the credit. Two SLAs that both say 99.9% can promise very different things.

## Example

A payroll SaaS promises 99.9% monthly availability for its API, measured in one-minute intervals. A 30-day month has 43,200 minutes, so 99.9% allows 43.2 minutes of downtime. The internal SLO is 99.95%, about 21.6 minutes.

A single 30-minute outage spends the whole internal budget and should trigger a review and a release freeze. Customers aren't owed credits yet, though: that only happens once downtime in the month passes 43.2 minutes.

## Related

- [SLO](/handbook/glossary/slo/)
- [SLI](/handbook/glossary/sli/)
- [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)
- [NIST: Service level agreement](https://csrc.nist.gov/glossary/term/service_level_agreement)
