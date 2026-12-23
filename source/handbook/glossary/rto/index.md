---
title: RTO
expansion: Recovery Time Objective
layout: sheet
area: Reliability
technologies: [Disaster Recovery, RTO, SRE]
updated: 2026-02-02
description: Learn how RTO sets the longest acceptable interruption before a service must be usable again.
---

**Recovery Time Objective (RTO)** is the longest a service can stay unavailable after a disruption before the business impact becomes unacceptable.

An RTO looks forward from the moment of failure. The clock starts when users lose the service, not when someone notices, and it stops when you've verified that users can complete the task again. A database that's back online doesn't count if the application in front of it still returns errors.

The RTO shapes your recovery plan. A target of a few hours may allow restoring from backups onto new servers. A target of minutes usually needs a warm standby, automated failover and an alert that fires quickly, because detection time counts against the budget too.

RTO measures downtime, not data loss. How much recent data you can lose is the [RPO](/handbook/glossary/rpo/). The diagram shows both on one timeline.

{% image /assets/images/handbook/recovery-objectives.svg, width=640px, alt="Compare downtime from disruption to verified recovery with RTO, and the preceding data gap with RPO" %}

## Example

A clinic's appointment booking service has a 30-minute RTO. Bookings stop working at 10:00. The alert arrives at 10:06, the standby database takes over at 10:18, traffic reaches the application at 10:25, and the team confirms a test booking at 10:33.

Timing from the alert gives 27 minutes, which looks like a pass. Patients had already been unable to book for six minutes by then, so the real figure is 33 minutes, three over the target. The eight minutes between restored traffic and a verified booking are worth investigating before tuning the database failover.

## Related

- [RPO](/handbook/glossary/rpo/)
- [SLO](/handbook/glossary/slo/)
- [AWS: Disaster recovery objectives](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-objectives.html)
- [NIST: Recovery time objective](https://csrc.nist.gov/glossary/term/recovery_time_objective)
