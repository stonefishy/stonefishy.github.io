---
title: Logging Best Practices
layout: sheet
area: Observability
technologies: [Logging, OpenTelemetry, Distributed Systems]
updated: 2026-12-25
description: Eight practices for logs you can query during an incident, covering structured wide events, naming, severity, trace correlation, sensitive data, sampling and retention.
---

Logs are the record you search when something has already gone wrong. Their value depends on whether you can answer a specific question quickly: which requests failed, for whom, on which release and why. This guide covers how to structure log events, what context to include, how to choose levels, how to connect logs to traces, what to keep out and how to manage volume.

Our example is a ride-hailing dispatch service. A rider taps **Request ride**, the service asks a maps provider for travel times and matches a driver. Version `3.2.0` is rolling out to a small share of traffic in Singapore.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Log structured events | JSON with named fields, not sentences. | Fields can be filtered, grouped and counted. |
| 2. One wide event per request | Build it up and write it once, even on failure. | No reassembling a request from fragments. |
| 3. Consistent names, types and units | One shared schema; units in field names. | Queries only work if every service agrees. |
| 4. Choose severity deliberately | `ERROR` only when someone may need to act. | Levels drive alerts and sampling. |
| 5. Correlate with request and trace IDs | Propagate `traceparent`; log `trace_id`. | Lets you follow a request across services. |
| 6. Keep secrets and personal data out | Allowlist fields; log IDs, not details. | Logs are copied widely and kept for a long time. |
| 7. Calculate rates from metrics | Unsampled counters for rates; logs for detail. | Sampled logs distort rates. |
| 8. Control volume, retention and access | Retention per destination, sampling, access limits. | Logs cost money and become a liability. |

## 1. Log Structured Events, Not Sentences

Free-text messages are easy to write and hard to query. A JSON object with named fields can be filtered, grouped and counted without fragile regular expressions.

✅ **Good**

```json
{"event": "ride.requested", "request_id": "req-5d2", "outcome": "failed", "error_type": "maps_timeout"}
```

❌ **Bad**

```text
ride request started
retrying
failed
```

Which ride failed? Did the retry help? Was it running the new version? The text lines can't tell you.

## 2. Emit One Wide Event per Request

Scattered lines force you to reassemble a request from fragments. Instead, build up one event while the request runs and write it once when the request finishes, including when it throws. Stripe calls this a [canonical log line](https://stripe.com/blog/canonical-log-lines).

✅ **Good**

```python
import json
import logging
import sys
import time

logging.basicConfig(stream=sys.stdout, level=logging.INFO, format="%(message)s")
log = logging.getLogger("ride-dispatch")
CONTEXT = {"service": "ride-dispatch", "version": "3.2.0", "region": "ap-southeast-1"}


def handle_ride_request(request_id, city, find_driver):
    event = {**CONTEXT, "event": "ride.requested", "request_id": request_id,
             "route": "POST /rides", "city": city}
    start = time.monotonic()
    try:
        attempts, eta_s = find_driver()
        event.update(outcome="matched", status_code=201, attempts=attempts, driver_eta_s=eta_s)
    except TimeoutError:
        event.update(outcome="failed", status_code=503, error_type="maps_timeout")
        raise
    except Exception as exc:
        event.update(outcome="error", status_code=500, error_type=type(exc).__name__)
        raise
    finally:
        event["duration_ms"] = round((time.monotonic() - start) * 1000)
        log.info(json.dumps(event))


handle_ride_request("req-5d1", "singapore", lambda: (1, 240))
```

Run it with Python 3 and you'll get one line containing the service, version, request ID, outcome, attempts and duration. The `finally` block makes sure a timeout still produces its event. Notice that we measure duration with `time.monotonic()`, which doesn't jump when the system clock is adjusted.

❌ **Bad:** a log line at every step, none of them containing the outcome.

## 3. Use Consistent Field Names, Types and Units

A query only works if every service spells the field the same way. `duration_ms` as a number in one service and `latency` as `"1.8s"` in another can't be compared on one chart.

✅ **Good:** one shared schema: `snake_case` names, units in the name (`duration_ms`, `driver_eta_s`), numbers as numbers and fixed enums for `outcome`.

❌ **Bad:** `requestId`, `request_id` and `reqID` across three services, with `status` meaning an HTTP code in one and a ride state in another.

If you export through OpenTelemetry, map your context to the [semantic conventions](https://opentelemetry.io/docs/specs/semconv/), such as `service.name` and `service.version`, instead of inventing new names.

## 4. Choose Severity Levels Deliberately

Levels decide what wakes someone up and what gets sampled away. Use them for how urgent the event is, not how interesting it felt while writing the code.

✅ **Good**

| Level | Use it for |
| --- | --- |
| `ERROR` | The request failed and someone may need to act |
| `WARN` | Something unexpected that the service handled, such as a fallback provider |
| `INFO` | The wide event for each request and key lifecycle events |
| `DEBUG` | Detail you enable temporarily while investigating |

❌ **Bad:** logging every validation failure from a rider's typo as `ERROR`, so real errors drown in alerts.

The [OpenTelemetry log data model](https://opentelemetry.io/docs/specs/otel/logs/data-model/) maps these to numeric `SeverityNumber` ranges so tools can compare levels across languages.

## 5. Correlate Logs With Request and Trace IDs

A wide event tells you that the request was slow. A trace tells you which downstream call was slow. Put the trace ID in the event and pass the context to the next service with the [W3C Trace Context](https://www.w3.org/TR/trace-context/) `traceparent` header.

✅ **Good**

```http
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
```

The second field is the trace ID. Add it to the event as `trace_id`, and the maps-provider call shows up as a span in the same trace.

❌ **Bad:** each service generates its own request ID and nobody can follow a ride from the app to the maps provider.

## 6. Keep Secrets and Personal Data Out of Logs

Logs are copied to many systems and kept for a long time, often with wider access than the production database. Anything you log, assume someone will read.

✅ **Good:** an allowlist of fields, with IDs instead of personal details: `rider_id`, `city`, `error_type`.

❌ **Bad**

```text
log.info(f"Request body: {request.json()}")
```

That line can capture phone numbers, pickup addresses, payment tokens and authorization headers. The [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) lists data to exclude, mask or hash.

## 7. Calculate Rates From Metrics, Not Sampled Logs

Should you roll back `3.2.0`? Suppose the old version has 20 failed requests out of 10,000 and the new one has 5 out of 100. The old version has more failures, but its failure rate is 0.2% compared with 5% for the new one. Pause the rollout and check whether the failures share an `error_type`.

✅ **Good:** compute rates from unsampled request counters, grouped by `version` and `outcome`, then open individual events to see what went wrong.

❌ **Bad:** keeping one in ten successful events and all failed ones, then dividing raw log counts. When failures are rare, they look roughly ten times more common than they are.

Keep high-cardinality values such as `request_id` in logs, not as metric labels, or you'll create a new time series for every ride.

## 8. Control Volume, Retention and Access

Logging costs money to ship, index and store, and old logs are a liability if they contain sensitive data. Decide up front how much you keep and for how long.

✅ **Good:** a retention period per log group, sampling of successful `DEBUG` and `INFO` events where you have metrics for the rates, alerts on unusual volume and read access limited to the teams who need it.

❌ **Bad:** `DEBUG` enabled in production for months, with logs that never expire.

Before the next rollout, try the investigation above in a test environment. Can you go from a failed request to its trace and its release in two queries? The observability section of the [System Design cheat sheet](/handbook/cheat-sheets/system-design/) shows where logs fit next to metrics and traces.

[OpenTelemetry logs data model](https://opentelemetry.io/docs/specs/otel/logs/data-model/) · [W3C Trace Context](https://www.w3.org/TR/trace-context/) · [Stripe canonical log lines](https://stripe.com/blog/canonical-log-lines) · [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

## Checklist

- Write logs as structured JSON events with named fields.
- Emit one wide event per request, including failures and exceptions.
- Share field names, types and units across services.
- Reserve `ERROR` for failures someone may need to act on.
- Include `trace_id`, `request_id`, service version and region in every event.
- Allowlist logged fields and exclude credentials, tokens and personal data.
- Compute rates from unsampled metrics, not sampled log counts.
- Set retention, access and volume alerts for every log destination.
