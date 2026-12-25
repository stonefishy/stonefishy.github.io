---
title: REST API Design Guidelines
layout: sheet
area: APIs
technologies: [REST, HTTP, APIs]
updated: 2026-12-25
description: Nine rules for predictable REST APIs, covering resource naming, methods, status codes, RFC 9457 errors, pagination, safe retries, versioning and security.
---

A REST API is a contract. Once a mobile app or a partner integration depends on your URLs, status codes and error bodies, every change costs someone else time. This guide covers the decisions you make on almost every HTTP API: naming, methods, status codes, errors, pagination, retries, versioning and security.

We'll use a clinic booking API as the running example: patients book appointments with clinicians, and receptionists move them around. The rules come from [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) HTTP semantics, so they apply to any framework.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Use nouns for resources | Plural nouns; the method is the verb. | Clients can predict how the API behaves. |
| 2. Use methods for what they mean | `GET` is safe; `PUT` and `DELETE` are idempotent. | Crawlers, caches and retries rely on it. |
| 3. Return meaningful status codes | `201` with `Location`; real error codes. | Clients and tools read the code before the body. |
| 4. Describe errors with problem details | `application/problem+json` with a stable `type`. | Clients branch on a type, not on prose. |
| 5. Paginate, filter and sort | Cap page size; cursors for changing lists. | Offsets skip or repeat rows. |
| 6. Make retries safe with idempotency keys | One key per operation, reused on every retry. | A lost response mustn't create a duplicate. |
| 7. Prevent lost updates | `ETag` plus `If-Match`; `412` when stale. | Otherwise the last write silently wins. |
| 8. Version without breaking clients | Additive changes in place; breaking ones in a new version. | Installed clients can't upgrade on your schedule. |
| 9. Secure every endpoint | Check object-level authorization on every request. | A valid token isn't permission for every record. |

## 1. Use Nouns for Resources

A URL identifies a thing; the HTTP method says what to do with it. Verbs in the path mean a new endpoint for every action, and clients can no longer guess how the API behaves.

✅ **Good**

```http
GET    /clinics/7/appointments
POST   /clinics/7/appointments
GET    /appointments/a-81
PATCH  /appointments/a-81
```

❌ **Bad**

```http
GET  /getAppointments?clinic=7
POST /createAppointment
POST /appointments/a-81/updateTime
```

Use plural, lowercase, hyphenated collection names, and give each resource one canonical URL. What about cancelling? Model it as a state change (`PATCH` with `"status": "cancelled"`) or as a sub-resource such as `POST /appointments/a-81/cancellation`.

## 2. Use HTTP Methods for What They Mean

RFC 9110 defines `GET` and `HEAD` as **safe**: they must not change state. `PUT` and `DELETE` are **idempotent**: sending the same request twice has the same effect as sending it once. `POST` is neither, and `PATCH` isn't guaranteed to be idempotent.

| Method | Use it to | Safe | Idempotent |
| --- | --- | --- | --- |
| `GET` | Read a resource or collection | Yes | Yes |
| `POST` | Create a resource or start processing | No | No |
| `PUT` | Replace a resource at a known URL | No | Yes |
| `PATCH` | Change part of a resource | No | Not necessarily |
| `DELETE` | Remove a resource | No | Yes |

✅ **Good:** `PATCH /appointments/a-81` with `{"status": "cancelled"}`

❌ **Bad:** `GET /appointments/a-81/cancel`

Link previews and crawlers follow `GET` links. Nobody should lose an appointment because a URL was pasted into a chat.

## 3. Return Meaningful Status Codes

Clients, proxies, retry libraries and dashboards read the status code before the body. If a failure returns `200 OK`, all of them count it as a success.

| Code | When to return it |
| --- | --- |
| `201 Created` | A new resource exists; include its URL in `Location` |
| `202 Accepted` | Work was queued; return a URL where the client can check its status |
| `401` / `403` | Not authenticated / authenticated but not allowed |
| `404 Not Found` | No such resource, or the caller mustn't learn that it exists |
| `409 Conflict` | The request conflicts with current state, such as a slot that was just taken |
| `422 Unprocessable Content` | Well-formed but semantically invalid input |
| `429 Too Many Requests` | Rate limit reached; add `Retry-After` |

✅ **Good**

```http
HTTP/1.1 201 Created
Location: /appointments/a-81
```

❌ **Bad**

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"success": false, "error": "SLOT_TAKEN"}
```

## 4. Describe Errors With Problem Details

A status code says what kind of failure happened. The body should say exactly what went wrong and what the client can do about it. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), which replaces RFC 7807, defines a standard JSON format served as `application/problem+json`, with the members `type`, `title`, `status`, `detail` and `instance`. You can add your own extension members.

✅ **Good**

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://api.example.com/problems/slot-unavailable",
  "title": "Slot is no longer available",
  "status": 409,
  "detail": "The 09:30 slot with clinician c-12 on 2026-08-04 was booked a moment ago.",
  "instance": "/clinics/7/appointments",
  "free_slots": "/clinics/7/slots?clinician=c-12&date=2026-08-04"
}
```

❌ **Bad**

```json
{"error": "Something went wrong", "trace": "NullPointerException at BookingService.java:212"}
```

Clients branch on the `type` URI, not on `title` or `detail` text. Keep stack traces in your logs.

## 5. Paginate, Filter and Sort Collections

A clinic accumulates thousands of appointments. Give every collection a default and a maximum page size, and let clients filter and sort with query parameters.

✅ **Good**

```http
GET /clinics/7/appointments?date=2026-08-04&status=booked&sort=start&limit=50
```

```json
{
  "items": [{"id": "a-81", "start": "2026-08-04T09:30:00+01:00", "status": "booked"}],
  "next_cursor": "eyJzdGFydCI6IjA5OjMwIiwiaWQiOiJhLTgxIn0"
}
```

❌ **Bad:** `GET /appointments` returning every appointment ever booked, or `?page=40` over a list that changes while the receptionist pages through it.

Offset pages skip or repeat rows when appointments change between requests. An opaque cursor encoding the last sort key and ID continues exactly where the previous page ended. You can also advertise the next page with a `Link` header and `rel="next"`, as defined in [RFC 8288](https://www.rfc-editor.org/rfc/rfc8288).

## 6. Make Retries Safe With Idempotency Keys

A patient taps **Book**, the phone switches networks and the spinner stops. Was the appointment created? `POST` isn't idempotent, so a blind retry might book two slots. Have the app generate a key once per booking and send it with every attempt:

```http
POST /clinics/7/appointments HTTP/1.1
Content-Type: application/json
Idempotency-Key: 5b3a0e8e-2f4c-4c1e-9d2a-7c1f0e6b9a41

{"clinician_id": "c-12", "start": "2026-08-04T09:30:00+01:00"}
```

On the server, scope the key to the caller and the operation. Save the key, a fingerprint of the request body and the new appointment in the same transaction. A retry with the same key and body then gets the stored `201 Created` and `Location: /appointments/a-81` without booking again.

{% image /assets/images/handbook/rest-idempotent-retry.svg, width=640px, alt="The app posts with key K, the server saves appointment a-81 but the response is lost, and the retry with the same key returns the stored 201 response" %}

Notice that the database never sees a second booking. What if the same key comes back with a different clinician? The [Idempotency-Key draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) suggests `422` for a reused key with a different payload and `409` for a retry that arrives while the original is still being processed. Document how long you keep keys.

✅ **Good:** one key per booking, reused on every retry.

❌ **Bad:** a new random key for every HTTP attempt. The server can't recognize the retry, so the key protects nothing.

## 7. Prevent Lost Updates With Conditional Requests

A receptionist moves `a-81` to 11:00 while the patient moves it to 14:00. Without a check, the last write silently wins. Return an `ETag` with the resource and require `If-Match` on updates.

✅ **Good**

```http
PATCH /appointments/a-81 HTTP/1.1
If-Match: "v7"
Content-Type: application/merge-patch+json

{"start": "2026-08-04T11:00:00+01:00"}
```

If the appointment is no longer at version `v7`, respond with `412 Precondition Failed` and let the client reload it. If you require the header and it's missing, [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585) defines `428 Precondition Required`.

❌ **Bad:** accepting every `PATCH` blindly and overwriting whatever changed in the meantime.

## 8. Version Without Breaking Clients

Adding an optional field or endpoint is safe if clients ignore unknown fields. Removing or renaming a field, changing its type or meaning, or requiring a new input breaks them. Save those for a new major version in one consistent place (path or header), and keep the old version running while clients migrate.

✅ **Good:** serve `/v2/appointments` next to `/v1/appointments` and announce the timeline on `v1` responses:

```http
Deprecation: @1796083200
Sunset: Wed, 30 Jun 2027 23:59:59 GMT
Link: <https://api.example.com/docs/migrate-to-v2>; rel="deprecation"
```

The `Deprecation` header ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)) gives the Unix time when `v1` was deprecated, here December 1, 2026. `Sunset` ([RFC 8594](https://www.rfc-editor.org/rfc/rfc8594)) says when it may stop responding.

❌ **Bad:** renaming `start` to `starts_at` in place. Every installed app that reads `start` stops showing appointment times on the day you deploy.

## 9. Secure Every Endpoint

Serve the API over HTTPS only and authenticate callers with a standard such as OAuth 2.0. Being signed in isn't enough, though. [Broken object level authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) is first on the OWASP API Security Top 10: a caller changes `a-81` to `a-82` in the URL and reads someone else's appointment.

✅ **Good:** check the object against the caller on every request.

```python
def can_view(caller, appointment):
    return (appointment.patient_id == caller.patient_id
            or appointment.clinic_id in caller.staff_clinic_ids)
```

Return `404` when the check fails so callers can't probe which IDs exist. Validate input, rate-limit with `429`, and keep tokens and personal data out of URLs, which end up in access logs.

❌ **Bad:** `GET /patients/p-204/records` that only checks whether the caller has a valid token.

Related: [OAuth 2.0 vs OIDC](/handbook/concepts/oauth2-vs-oidc/), [JWT](/handbook/concepts/jwt/), [REST vs GraphQL vs gRPC](/handbook/comparisons/rest-vs-graphql-vs-grpc/), and the [Networking](/handbook/cheat-sheets/networking/) and [Security](/handbook/cheat-sheets/security/) cheat sheets.

[RFC 9110 HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) · [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457) · [Idempotency-Key draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) · [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)

## Checklist

- Name resources with plural nouns and give each one a canonical URL.
- Keep `GET` and `HEAD` free of side effects.
- Return `201` with `Location` for creation and real error codes for failures.
- Serve errors as `application/problem+json` with a stable `type` URI.
- Cap page sizes and use cursors for collections that change.
- Accept an `Idempotency-Key` on `POST` and test a retry after a dropped response.
- Require `If-Match` on updates and return `412` for stale versions.
- Ship breaking changes as a new version with `Deprecation` and `Sunset` headers.
- Check object-level authorization on every request, including status reads.
