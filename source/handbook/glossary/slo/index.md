---
title: SLO
expansion: Service Level Objective
layout: sheet
area: Reliability
technologies: [SRE, Monitoring, SLO]
updated: 2025-02-19
description: Learn how an SLO sets a measurable reliability target for a user journey over a defined window.
---

**Service Level Objective (SLO)** is a measurable reliability target for a service, stated as the share of events that must be good over a time window.

An SLO has three parts: a **Service Level Indicator (SLI)** that defines a good event, a target percentage and a window. For example: 99.9% of valid upload requests succeed within two seconds over the last 28 days. The SLI is what you measure; the SLO is the line you commit to. Choose events that reflect what users experience, and decide which requests are valid before you start counting.

The gap between 100% and the target is the **error budget**. It tells you how many bad events you can absorb before users are let down, so you can spend it on releases and experiments instead of treating every failure as an emergency.

How fast you spend the budget matters more than any single failure. The **burn rate** is the observed share of bad events divided by the share the SLO allows. A burn rate of 1 uses the budget exactly at the end of the window; a high burn rate over a short window is a good reason to alert.

## Example

A photo-sharing app's upload API serves 200,000 valid requests in 28 days. With a 99.9% target, the error budget is 200 bad requests. If 150 uploads timed out and 30 succeeded too slowly, 90% of the budget is gone. Count timeouts where you can see them, such as at the load balancer, and count each request only once.

If 2% of uploads miss the target in the last hour, the burn rate is 2% ÷ 0.1% = 20. At that pace, the 28-day budget lasts 28 ÷ 20 = 1.4 days.

## Related

- [RPO](/handbook/glossary/rpo/)
- [RTO](/handbook/glossary/rto/)
- [Google SRE Workbook: Implementing SLOs](https://sre.google/workbook/implementing-slos/)
- [Google SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
