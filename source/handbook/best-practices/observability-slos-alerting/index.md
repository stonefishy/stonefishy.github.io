---
title: Observability, SLOs and Alerting
layout: sheet
area: Observability
technologies: [Observability, SRE, OpenTelemetry, Prometheus]
updated: 2026-12-25
description: Eight practices for knowing when users are affected and why, covering user-centred SLIs, SLOs and error budgets, OpenTelemetry instrumentation, dashboards, burn-rate alerts, actionable pages, telemetry cost and learning from incidents.
---

Observability is how well you can understand what a system is doing from the outside, using its metrics, traces and logs. Service level objectives turn that data into a shared definition of "working well enough", and alerting decides when a person needs to act. Together they answer two questions during an incident: are users affected, and where is the problem? This guide covers measuring what users experience, setting targets, instrumenting services and paging only when it matters.

Our example is a mobile wallet. Users top up their balance from a bank card; the top-up service calls a card processor and a ledger service. Last month, a top-up outage lasted 50 minutes before anyone noticed, while the on-call engineer was paged 30 times that week for CPU spikes.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Measure what users experience | SLIs for success and latency at the edge. | CPU graphs don't tell you whether top-ups work. |
| 2. Set SLOs with an error budget | A target per SLI and a policy for spending the budget. | Turns reliability into a decision, not a feeling. |
| 3. Instrument consistently with OpenTelemetry | Metrics, traces and logs sharing context and names. | Signals you can't join can't explain an incident. |
| 4. Build dashboards that answer questions | Golden signals per service, linked to traces. | Forty unlabelled graphs slow everyone down. |
| 5. Page on symptoms with burn-rate alerts | Alert when the error budget burns fast. | Catches real impact early and ignores harmless blips. |
| 6. Make every page actionable | Owner, severity, runbook and context. | An alert nobody can act on trains people to ignore alerts. |
| 7. Control telemetry cardinality and cost | Bounded labels, sampling, retention. | Telemetry can cost more than the service. |
| 8. Learn from every incident | Blameless reviews with tracked actions. | The same outage shouldn't happen twice. |

## 1. Measure What Users Experience

A service level indicator (SLI) is a ratio of good events to total events, measured as close to the user as you can. Choose SLIs that match what the user is trying to do.

✅ **Good:** "the share of top-up requests that complete successfully", and "the share of top-up requests that complete within 2 seconds", both measured at the API gateway, excluding requests rejected for the user's own error such as an expired card.

❌ **Bad:** CPU utilization, pod restarts and "the top-up service health check returns 200". All three can look fine while every top-up fails because the card processor's certificate expired.

Infrastructure metrics are still useful for diagnosis. They just don't define whether users are happy.

## 2. Set SLOs With an Error Budget

A service level objective (SLO) is a target for an SLI over a window, such as 99.9% of top-ups succeed over 30 days. The remaining 0.1% is the error budget: the unreliability you've agreed you can afford.

✅ **Good**

| SLI | SLO (30 days) | Error budget |
| --- | --- | --- |
| Top-up success | 99.9% | About 43 minutes of full outage, or 0.1% of requests |
| Top-up latency under 2 s | 99% | 1% of requests may be slower |

Agree on a policy with the product owner: while budget remains, the team ships features; when it's exhausted, reliability work takes priority until it recovers.

❌ **Bad:** "100% availability", which no system meets and which leaves no room to deploy, or an SLO in a document that no dashboard or alert uses.

Set the SLO a little tighter than any external SLA, so you're warned before you owe customers anything. See the [SLO glossary entry](/handbook/glossary/slo/) and Google's [SRE book chapter on SLOs](https://sre.google/sre-book/service-level-objectives/).

## 3. Instrument Consistently With OpenTelemetry

Metrics tell you that something is wrong, traces tell you where, and logs tell you why. They're only useful together if they share context and naming.

✅ **Good:** instrument services with [OpenTelemetry](https://opentelemetry.io/), propagate W3C trace context through HTTP and messages, and use semantic convention names such as `http.response.status_code` and `service.name`. Record the trace ID on each log event, and attach exemplars to latency metrics so a slow bucket links to a trace.

❌ **Bad:** each team picks its own metric names and libraries; the gateway's request ID is lost at the ledger service; and nobody can follow a failed top-up from the app to the card processor.

The [Logging Best Practices](/handbook/best-practices/logging-best-practices/) entry covers the log side in detail.

## 4. Build Dashboards That Answer Questions

A dashboard should answer a specific question quickly, such as "is the top-up service healthy, and if not, which dependency is it?"

✅ **Good:** one service dashboard with SLO status and remaining error budget at the top, then rate, errors and duration (the RED method) for incoming requests, then the same for each dependency: card processor, ledger and database. For infrastructure, show utilization, saturation and errors (the USE method). Every panel has a title that says what good looks like.

❌ **Bad:** a 40-panel dashboard copied from a template, with averages instead of percentiles, and no way to tell which panel matters.

Show latency as percentiles (p50, p95, p99). An average of 300 ms can hide 5% of users waiting 8 seconds.

## 5. Page on Symptoms With Burn-Rate Alerts

Page a person when users are affected and it's urgent, not whenever a number crosses a line. Burn rate is how fast you're spending the error budget compared with spending it evenly over the window.

✅ **Good:** multi-window burn-rate alerts, as described in the [SRE workbook on alerting on SLOs](https://sre.google/workbook/alerting-on-slos/). A burn rate of 14.4 sustained for one hour spends 2% of a 30-day budget, so it pages; a slower burn opens a ticket instead.

```yaml
- alert: TopUpErrorBudgetFastBurn
  expr: |
    (
      sum(rate(topup_requests_total{outcome="error"}[1h]))
        / sum(rate(topup_requests_total[1h]))
    ) > (14.4 * 0.001)
    and
    (
      sum(rate(topup_requests_total{outcome="error"}[5m]))
        / sum(rate(topup_requests_total[5m]))
    ) > (14.4 * 0.001)
  labels:
    severity: page
```

The long window proves the problem is significant; the short window makes the alert stop soon after recovery.

❌ **Bad:** paging on CPU above 80%, on a single failed request, or on "error rate above 1% for one minute", which fires on blips and misses a slow, steady leak.

Cause-based alerts, such as a disk filling up, are fine when they predict user impact you can still prevent. Route them as tickets unless they're urgent.

## 6. Make Every Page Actionable

Every page interrupts someone, possibly at 3 a.m. It should tell them what's wrong, how bad it is and where to start.

✅ **Good:** each alert has an owning team, a severity, a summary with the current value and SLO, a link to the dashboard filtered to the right service, and a runbook that starts with "check the card processor status page and the `processor_errors` panel". Review alerts monthly: delete or fix any that fired without needing action.

❌ **Bad:** "HighErrorRate on prod" with no service name and no link, sent to a shared channel that 50 people mute.

Track pages per on-call shift. If it's regularly more than a couple, the alerts need work before the people do.

## 7. Control Telemetry Cardinality and Cost

Each unique combination of metric labels creates a separate time series. Telemetry volume grows quietly until the observability bill rivals the infrastructure bill.

✅ **Good:** metric labels with a small, fixed set of values: `route`, `status_class`, `processor`. High-cardinality values such as `user_id` or `top_up_id` go in traces and logs, not metric labels. Sample traces (keeping all errors and slow requests), set retention per signal and review the biggest series monthly.

❌ **Bad:** `topup_requests_total{user_id="..."}`, creating a time series for every wallet, or keeping debug-level traces for a year.

Agree on telemetry budgets per team, the same way you budget for compute.

## 8. Learn From Every Incident

An incident is expensive information. Make sure you collect it and act on it.

✅ **Good:** after the 50-minute outage, a blameless review records the timeline, the impact against the SLO, why detection took so long and what made recovery hard. Actions have owners and dates: add the success-rate SLI at the gateway, alert on burn rate, and add a runbook for certificate expiry. The team reviews SLOs and alerts quarterly against what users actually complained about.

❌ **Bad:** a review that concludes "human error" and an action to "be more careful", or action items that are never tracked.

Measure detection and recovery times across incidents. If users report problems before your alerts do, your SLIs aren't measuring what users experience.

Try it on your own service: pick one user journey, write its SLI and SLO, and check whether last month's incidents would have paged under a burn-rate alert. The [System Design cheat sheet](/handbook/cheat-sheets/system-design/) summarizes the terms, and [Resilience Patterns in Practice](/handbook/best-practices/resilience/) covers containing the failures these alerts detect.

[SRE book: Service Level Objectives](https://sre.google/sre-book/service-level-objectives/) · [SRE workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/) · [OpenTelemetry](https://opentelemetry.io/docs/) · [Prometheus alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/)

## Checklist

- Define SLIs as good events over total events, measured close to the user.
- Set an SLO for each critical journey and agree on an error budget policy.
- Instrument with OpenTelemetry and propagate trace context everywhere.
- Show SLO status, RED metrics and dependencies on one dashboard per service.
- Page on multi-window error budget burn rates and ticket slower burns.
- Give every alert an owner, severity, dashboard link and runbook.
- Keep metric labels low-cardinality and sample and expire telemetry deliberately.
- Run blameless reviews after incidents and track actions to completion.
