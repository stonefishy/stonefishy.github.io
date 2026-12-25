---
title: p99
expansion: 99th Percentile Latency
layout: sheet
area: Reliability
technologies: [Monitoring, Performance, Prometheus]
updated: 2026-12-25
description: Learn what p99 latency tells you about the slowest requests and why averages hide them.
---

**99th Percentile Latency (p99)** is the response time that 99% of requests meet or beat; the slowest 1% take longer.

Latency is rarely spread evenly. Most requests are fast, while a few are very slow because of garbage collection pauses, cache misses, retries or queueing. The mean blends them into a number nobody actually experiences. The median (p50) describes the typical request, and p99 and p99.9 describe the tail.

The tail matters more than it seems because requests fan out. If one page load calls 100 backends and each has a 1% chance of a slow response, the chance that at least one call is slow is 1 - 0.99^100, about 63%. A slow p99 on a backend becomes a common experience for users.

Measure percentiles carefully. You can't average percentiles across instances or time windows; combine the raw histograms first and compute the percentile from the result. Prometheus estimates percentiles from histogram buckets, so the accuracy depends on where the bucket boundaries are, as its histograms guide explains. You also need enough samples: the p99 of 50 requests is essentially the slowest one.

## Example

A search-autocomplete service handles 1,000 requests in a minute. 980 return in 20 ms and 20 take 1,000 ms.

- Mean: (980 x 20 + 20 x 1,000) / 1,000 = 39.6 ms
- p50: 20 ms
- p99: 1,000 ms, because the 990th fastest request is one of the slow ones

The mean suggests everything is fine; the p99 shows that one user in fifty waits a full second for suggestions. In Prometheus you would chart it like this (illustrative metric name):

```promql
histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

## Related

- [SLI](/handbook/glossary/sli/)
- [SLO](/handbook/glossary/slo/)
- [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)
- [Prometheus: Histograms and summaries](https://prometheus.io/docs/practices/histograms/)
