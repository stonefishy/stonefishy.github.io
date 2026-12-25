---
title: Idempotency
layout: sheet
area: Architecture
technologies: [APIs, HTTP, Distributed Systems]
updated: 2026-12-25
diagram: idempotency
diagramAlt: A client sends the same donation request twice with one idempotency key, the API checks its key store, and only one donation is recorded.
diagramSection: How It Works
description: Learn what makes an operation idempotent, how HTTP methods and idempotency keys let clients retry safely, and how to store keys correctly on the server.
---

A donor taps **Give $25** in a charity app. The request reaches the server, the donation is recorded, and then the mobile connection drops before the response arrives. The app shows a timeout, so the donor taps again. Did they just give $50?

Whether a retry is safe is the question idempotency answers. In this entry we'll define it, look at which HTTP methods are idempotent by design, and build an idempotency-key layer for our running example: a donations API that a charity's app calls to record gifts to its funds.

## Key Points

- An operation is idempotent when doing it twice has the same effect on the server as doing it once.
- In HTTP, `GET`, `HEAD`, `OPTIONS`, `TRACE`, `PUT` and `DELETE` are idempotent by definition; `POST` and `PATCH` aren't.
- For non-idempotent operations, the client sends an idempotency key and the server stores the first result under that key, then replays it for retries.
- The server must reject a reused key with a different payload, and handle a retry that arrives while the first request is still running.

## What Is Idempotency?

In mathematics, a function *f* is idempotent when applying it twice gives the same result as applying it once: *f(f(x)) = f(x)*. Taking an absolute value or rounding a number are classic examples.

In software, the definition shifts from return values to effects. [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) defines an HTTP method as idempotent if "the intended effect on the server of multiple identical requests with that method is the same as the effect for a single such request". The responses may differ. Deleting a fund twice might return `204` and then `404`, but the fund is gone either way.

Idempotency is not the same as safety. A **safe** method is read-only from the client's point of view. Every safe method is idempotent, but not every idempotent method is safe:

| Method | Safe | Idempotent |
| --- | --- | --- |
| `GET`, `HEAD`, `OPTIONS`, `TRACE` | Yes | Yes |
| `PUT`, `DELETE` | No | Yes |
| `POST`, `PATCH` | No | No (unless the API makes them so) |

## Why Do We Need It?

Networks fail in the middle of requests. A client that times out can't tell whether the server never got the request or processed it and lost the response. The only way to make progress is to retry, and retries are only safe if the operation is idempotent.

Retries also happen without anyone tapping twice. HTTP clients, load balancers, service meshes and message brokers all retry on their own. If `POST /donations` isn't idempotent, each of those layers can create a duplicate gift and a duplicate card charge.

Idempotency moves the problem to the server, where it can be solved once, instead of asking every client to guess whether its last attempt worked.

## How It Works

There are two ways to make an operation idempotent.

### Natural idempotency

Design the operation so that repeating it can't change the result. "Set the donor's monthly gift to $25" is idempotent; "add $25 to the donor's total" is not. `PUT /donors/d-381/monthly-gift` with the full new state is a natural fit. So is an upsert keyed by a client-chosen ID, such as `PUT /donations/{uuid}`.

### Idempotency keys

When the operation must create something new, the client generates a unique key, usually a random UUID, and sends it with the request. An [IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) standardizes the header as `Idempotency-Key`, and APIs such as [Stripe's](https://docs.stripe.com/api/idempotent_requests) already work this way.

The diagram above shows the flow. The app sends the donation with key `k-81`, the API records the key, creates the donation, and saves the response under the key. When the retry arrives with the same key, the API finds the stored response and returns it without creating a second donation.

The server side needs a few rules to be correct:

- **Claim the key atomically.** Insert the key with a unique constraint *before* doing the work. Two concurrent retries must not both see "key not found".
- **Store a fingerprint of the request.** If the same key arrives with a different body, that's a client bug. The IETF draft recommends `422 Unprocessable Content`.
- **Handle in-progress requests.** If a retry arrives while the first request is still running, there's no response to replay yet. The draft recommends `409 Conflict`, and the client retries later.
- **Store the outcome with the effect.** Ideally, the key's response and the donation are written in the same database transaction, so a crash can't leave one without the other.
- **Expire keys deliberately.** Stripe, for example, removes keys after they're at least 24 hours old. Document your window so clients know how long retries are safe.

## Example

This Python sketch implements the key store in memory with a lock standing in for a database unique constraint. Save it as `donations.py` and run `python donations.py` with Python 3.8 or later.

```python
import hashlib
import json
import threading
import uuid


class DonationAPI:
    def __init__(self):
        self.lock = threading.Lock()
        self.keys = {}        # idempotency key -> stored record
        self.donations = []

    def post_donation(self, key, body):
        fingerprint = hashlib.sha256(
            json.dumps(body, sort_keys=True).encode()
        ).hexdigest()

        with self.lock:  # in a database: a unique constraint on the key
            record = self.keys.get(key)
            if record is None:
                self.keys[key] = {"fingerprint": fingerprint, "response": None}
            elif record["fingerprint"] != fingerprint:
                return 422, {"error": "key reused with a different body"}
            elif record["response"] is None:
                return 409, {"error": "original request still in progress"}
            else:
                return record["response"]

        donation = {"id": f"don_{len(self.donations) + 1}", **body}
        self.donations.append(donation)
        response = (201, donation)

        with self.lock:
            self.keys[key]["response"] = response
        return response


api = DonationAPI()
key = str(uuid.uuid4())
body = {"donor": "d-381", "amount_cents": 2500, "fund": "river-cleanup"}

print("first attempt:", api.post_donation(key, body))
print("retry:        ", api.post_donation(key, body))
print("changed body: ", api.post_donation(key, {**body, "amount_cents": 5000}))
print("new key:      ", api.post_donation(str(uuid.uuid4()), body)[0])
print("donations stored:", len(api.donations))
```

The output is:

```text
first attempt: (201, {'id': 'don_1', 'donor': 'd-381', 'amount_cents': 2500, 'fund': 'river-cleanup'})
retry:         (201, {'id': 'don_1', 'donor': 'd-381', 'amount_cents': 2500, 'fund': 'river-cleanup'})
changed body:  (422, {'error': 'key reused with a different body'})
new key:       201
donations stored: 2
```

The retry returns the original donation `don_1` rather than creating a new one. Reusing the key with a $50 body is rejected. A new key is a new intent, so it creates a second donation, which is correct if the donor really meant to give twice.

In a real service, `keys` is a table with the key as primary key, plus the fingerprint, status, response and creation time. You insert the row, create the donation and save the response in one transaction, and a scheduled job deletes rows past the expiry window.

## When to Use It

Make every state-changing endpoint either naturally idempotent or key-protected if clients may retry it, which in practice means almost all of them.

| Operation | Approach |
| --- | --- |
| Replace a resource | `PUT` with the full state; naturally idempotent |
| Delete a resource | `DELETE`; treat "already gone" as success |
| Create with a client-chosen ID | `PUT /donations/{uuid}` or upsert on the ID |
| Create with a server-generated ID | `POST` with `Idempotency-Key` |
| Charge a card or call another API | Pass your own key downstream as well |

Pitfalls to watch for:

- **Generating the key on each attempt.** The key belongs to the user's intent. Create it once when the donor taps **Give**, and reuse it for every retry of that tap.
- **Check-then-insert without a constraint.** Two concurrent requests can both pass the check. Let the database enforce uniqueness.
- **Caching only successes.** If you drop failed results, a retry can partially repeat work. Decide which outcomes are final and replay them.
- **Scoping keys globally.** Scope keys per client or account so one caller can't collide with, or probe, another's keys.
- **Assuming idempotent means exactly once.** Idempotency makes retries harmless; the request may still run more than once. See [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/).

## Summary

An idempotent operation has the same effect whether it runs once or many times. HTTP builds this into `PUT`, `DELETE` and the safe methods. For everything else, an idempotency key lets the server recognize a retry and replay the first result.

For our charity app, the donor's second tap carries the same key, the API replays `don_1`, and the river-cleanup fund receives $25, not $50.

**Related:** [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/) · [Resilience](/handbook/best-practices/resilience/) · [Circuit Breaker](/handbook/concepts/circuit-breaker/)

[RFC 9110: HTTP Semantics, idempotent methods](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) · [IETF draft: The Idempotency-Key HTTP Header Field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) · [Stripe API: Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
