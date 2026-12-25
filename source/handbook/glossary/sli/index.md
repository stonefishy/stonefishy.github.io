---
title: SLI
expansion: Service Level Indicator
layout: sheet
area: Reliability
technologies: [SRE, Monitoring, Prometheus]
updated: 2026-12-25
description: Learn how an SLI measures one aspect of the service users experience, usually as a ratio of good events to valid events.
---

**Service Level Indicator (SLI)** is a quantitative measure of one aspect of the service your users experience, such as the share of requests that succeed or that respond fast enough.

The most useful form is a ratio: good events divided by valid events, as a percentage. That shape makes 100% the best value and 0% the worst, and it maps directly onto an [SLO](/handbook/glossary/slo/) target. Common SLIs are availability (successful requests out of valid requests), latency (requests faster than a threshold), freshness for data pipelines and correctness for computed results.

The SLI is the measurement, the SLO is the target for it, and the [SLA](/handbook/glossary/sla/) is the external promise built on top. If the SLI measures the wrong thing, the other two are wrong with it.

Where you measure matters. Application logs miss requests that never reached the application; a load balancer sees more; client-side or synthetic probes come closest to what users see but are noisier. Pick the closest point you can measure reliably, and define "valid" up front so that, for example, 4xx errors caused by bad client input don't count against you.

## Example

A weather forecast API defines its latency SLI as "the share of valid `GET /forecast` requests that return within 300 ms, measured at the load balancer". In one hour it serves 120,000 valid requests and 118,800 return within 300 ms, so the SLI is 118,800 / 120,000 = 99.0%.

With a Prometheus histogram that has a 0.3-second bucket, the query looks like this (illustrative metric names):

```promql
sum(rate(http_request_duration_seconds_bucket{route="/forecast", le="0.3"}[1h]))
/
sum(rate(http_request_duration_seconds_count{route="/forecast"}[1h]))
```

## Related

- [SLO](/handbook/glossary/slo/)
- [SLA](/handbook/glossary/sla/)
- [p99](/handbook/glossary/p99/)
- [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)
- [Google SRE Book: Service Level Objectives](https://sre.google/sre-book/service-level-objectives/)
