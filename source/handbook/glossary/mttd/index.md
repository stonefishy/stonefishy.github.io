---
title: MTTD
expansion: Mean Time to Detect
layout: sheet
area: Reliability
technologies: [SRE, Monitoring, Incident Management]
updated: 2026-12-25
description: Learn how MTTD measures the delay between an incident starting and your team knowing about it.
---

**Mean Time to Detect (MTTD)** is the average time between the start of an incident and the moment your team knows about it, whether through an alert, a dashboard or a customer report.

Detection is the first part of every outage. Nobody can mitigate a problem they haven't noticed, so a long detection time pushes up [MTTR](/handbook/glossary/mttr/) and burns more of your error budget. Security teams use the same term for the time it takes to spot a breach or an intruder.

The start time is the hard part. You often learn when an incident really began only afterwards, by reading back through metrics and logs. Record both timestamps in the incident review, define them the same way every time, and keep detection separate from MTTA (mean time to acknowledge), which runs from the alert to a person picking it up.

To lower MTTD, alert on symptoms users feel, such as a fast [SLO](/handbook/glossary/slo/) burn rate, rather than on every possible cause. Add synthetic probes for paths with little traffic, where real errors are too rare to trigger an alert. Watch the trade-off: alerts that are too sensitive cut MTTD but cause noise and alert fatigue, and tired on-call engineers react more slowly.

## Example

A DNS hosting provider pushes a bad configuration at 09:00 that breaks resolution for some zones in one region. A burn-rate alert fires at 09:07, so detection took seven minutes.

Over the month there are three incidents, detected after 7, 3 and 26 minutes, so MTTD = (7 + 3 + 26) / 3 = 12 minutes. The 26-minute one happened in a quiet region with no synthetic check, and adding one becomes an action item from the review.

## Related

- [MTTR](/handbook/glossary/mttr/)
- [SLO](/handbook/glossary/slo/)
- [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)
- [Atlassian: MTBF, MTTR, MTTA and MTTF](https://www.atlassian.com/incident-management/kpis/common-metrics)
