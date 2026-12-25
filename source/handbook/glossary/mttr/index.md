---
title: MTTR
expansion: Mean Time to Recovery
layout: sheet
area: Reliability
technologies: [SRE, Incident Management, MTTR]
updated: 2026-12-25
description: Learn what MTTR measures, why its R can mean four different things, and how it relates to detection and availability.
---

**Mean Time to Recovery (MTTR)** is the average time it takes to restore a service after a failure, usually measured from the start of an incident until users are served normally again.

Be careful with the letter R. Depending on who you ask, MTTR stands for recovery, repair, resolve or respond, and [Atlassian's incident metrics guide](https://www.atlassian.com/incident-management/kpis/common-metrics) lists all four. They measure different things: *respond* stops when someone starts working on the problem, *recover* when users are fine again, *repair* when the broken part is fixed, and *resolve* when the root cause is dealt with and the incident is closed. Agree on one definition, write it down, and use the same start and end timestamps for every incident.

The formula is total downtime divided by the number of incidents. Recovery time includes the time to notice the problem, so a slow [MTTD](/handbook/glossary/mttd/) inflates MTTR. Together with the mean time between failures, it drives availability: availability = MTBF / (MTBF + MTTR).

An average hides the shape of the data. One six-hour outage and nine five-minute blips average 40.5 minutes, which describes none of them, so look at the median and the worst cases too. DORA has also moved from MTTR to [failed deployment recovery time](https://dora.dev/guides/dora-metrics/), which only counts failures caused by deployments.

## Example

An email delivery service has three incidents in a quarter. Mail flows normally again after 12, 45 and 18 minutes, so the mean time to recovery is (12 + 45 + 18) / 3 = 25 minutes.

If the same team measured mean time to *resolve*, the clock would keep running until each root cause was fixed and the follow-up actions were closed, which could take days. Neither number is wrong; mixing them in one chart is.

## Related

- [MTTD](/handbook/glossary/mttd/)
- [RTO](/handbook/glossary/rto/)
- [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)
- [Resilience Patterns in Practice](/handbook/best-practices/resilience/)
- [Atlassian: MTBF, MTTR, MTTA and MTTF](https://www.atlassian.com/incident-management/kpis/common-metrics)
