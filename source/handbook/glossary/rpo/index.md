---
title: RPO
expansion: Recovery Point Objective
layout: sheet
area: Reliability
technologies: [Disaster Recovery, RPO, Databases]
updated: 2025-10-16
description: Learn how RPO limits the time span of recent changes a business can afford to lose.
---

**Recovery Point Objective (RPO)** is the maximum amount of recent data, measured in time, that a business can afford to lose when a system fails.

An RPO looks backward from the moment of failure. With a five-minute RPO, a failure at 2:00 pm means you must be able to restore data up to at least 1:55 pm. Everything written in the gap between the last recoverable point and the failure is lost or has to be re-entered by hand.

Your backup design decides which RPO you can meet. Nightly snapshots alone give you an RPO of up to a day. Snapshots plus continuously archived transaction logs can bring it down to minutes, and synchronous replication can bring it close to zero, at the cost of write latency.

RPO says nothing about how long the restore takes. That's the [RTO](/handbook/glossary/rto/). The diagram shows the two side by side: RPO covers the data gap before the disruption, RTO the downtime after it.

{% image /assets/images/handbook/recovery-objectives.svg, width=640px, alt="RPO limits the data gap before disruption; RTO limits downtime afterward" %}

## Example

A ride-hailing company's trip database fails at 2:00 pm, and the RPO is five minutes. The latest snapshot is from 1:00 pm. That isn't a miss yet: if you can replay the archived logs through 1:56 pm, the gap is four minutes. If a missing log file stops the replay at 1:48 pm, the gap is twelve minutes, and the target is missed.

To measure the gap in a drill, write a numbered test record every minute and check which ones come back after the restore.

## Related

- [RTO](/handbook/glossary/rto/)
- [SLO](/handbook/glossary/slo/)
- [NIST: Recovery point objective](https://csrc.nist.gov/glossary/term/recovery_point_objective)
- [PostgreSQL: Continuous archiving](https://www.postgresql.org/docs/current/continuous-archiving.html)
