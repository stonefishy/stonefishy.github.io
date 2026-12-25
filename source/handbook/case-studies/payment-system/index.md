---
title: Design a Payment System
layout: sheet
area: Distributed Systems
technologies: [System Design, PostgreSQL, Kafka, Distributed Systems]
updated: 2026-12-25
description: Learn to design a card payment system covering the payment intent state machine, idempotency keys, PSP integration and webhooks, a double-entry ledger, reconciliation, exactly-once effects with an outbox, refunds and PCI DSS scope reduction through tokenization.
---

"Design the payment system for an event ticketing marketplace. Fans buy tickets by card, organizers get paid out after the event, and we keep a fee. Make sure nobody is charged twice and the books always balance." That's the prompt. Unlike most systems, the hard part isn't throughput. It's correctness when networks time out, webhooks arrive twice and a card network is slow.

We'll cover the payment lifecycle, idempotency, integrating a payment service provider (PSP), a double-entry ledger, reconciliation, refunds and how to keep card data out of our systems.

## Key Points

- Model each payment as a state machine stored in a relational database, and only allow transitions the machine defines.
- Require an idempotency key on every request that moves money, both from our clients to us and from us to the PSP.
- Record money movements in an append-only, double-entry ledger where every transaction's debits equal its credits.
- Use a transactional outbox and idempotent consumers so side effects (issuing tickets, ledger postings) happen once in effect, even though messages are delivered at least once.
- Reconcile our ledger against the PSP's settlement reports daily; treat any mismatch as an incident.
- Never let raw card numbers touch our servers: use the PSP's hosted fields and keep only tokens.

## Requirements

### Functional

- Create a payment for an order, authorize and capture the card, including 3-D Secure challenges.
- Handle asynchronous outcomes through PSP webhooks.
- Full and partial refunds.
- Record every movement in a ledger: fan payments, platform fees, PSP fees, organizer payables and payouts.
- Daily reconciliation with the PSP and the bank.

Out of scope: building the PSP or acquiring bank, fraud scoring models, currency conversion and the payout banking integration itself (we produce payout instructions).

### Non-Functional

- Correctness over availability for money movement: a double charge or a lost payment is worse than a failed checkout.
- Strong consistency for payment state and ledger writes; eventual consistency is fine for reporting.
- Checkout API p99 under 500 ms excluding PSP and 3-D Secure time.
- Durability: no acknowledged payment is ever lost (RPO zero for the payment database).
- Full audit trail; data retained for the legally required period.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Payments per day | 2 M ticket orders/day | ≈ 23/s average |
| Peak | Big on-sale moments at 50× average | ≈ 1,200/s |
| PSP calls | About 3 per payment (create, confirm, capture) | ≈ 3,600/s at peak |
| Ledger entries | About 6 entry lines per payment (payment, fee, settlement) | 12 M lines/day |
| Ledger storage | 12 M × 200 B × 365 | ≈ 0.9 TB/year |
| Payment rows | 2 M × 1 KB × 365 | ≈ 0.7 TB/year |

These volumes fit a well-tuned PostgreSQL primary with replicas for a long time. The peak is the design driver: on-sale spikes need a queue in front of fulfillment and protection against PSP rate limits.

## API and Data Model

The client creates a payment with an idempotency key, then confirms it with a PSP token produced in the browser:

```http
POST /v1/payments
Idempotency-Key: 7f1c2c7e-4f4b-4c55-9d7e-2b1f0a9c51e2

{ "orderId": "ord_9134", "amount": 12000, "currency": "EUR" }

201 Created
{ "paymentId": "pay_01JG9Q...", "status": "requires_payment_method" }
```

```http
POST /v1/payments/pay_01JG9Q.../confirm
Idempotency-Key: 4b0c8d55-0f0e-4f43-9d55-61b9a5a2c0de

{ "paymentMethodToken": "pm_tok_3x..." }

200 OK
{ "status": "requires_action", "nextAction": { "type": "3ds_redirect", "url": "https://..." } }
```

Amounts are integers in minor units (cents); never use floating point for money.

| Table | Key | Contents |
| --- | --- | --- |
| `payments` | `id` | order, amount, currency, `status`, PSP reference, version |
| `payment_events` | `(payment_id, seq)` | every state transition with cause (API call, webhook) |
| `idempotency_keys` | `(client_id, key)` | request hash, status, stored response, expiry |
| `ledger_transactions` | `id`, unique `(source_type, source_id)` | description, effective date |
| `ledger_entries` | `id` | transaction, account, direction (debit or credit), amount, currency |
| `outbox` | `id` | event type, payload, published flag |
| `psp_webhooks` | unique `psp_event_id` | raw payload, processed flag |

## High-Level Design

{% image /assets/images/handbook/case-payment-system.svg, width=720px, alt="Payment system architecture where checkout calls the payment service which stores state and an outbox in PostgreSQL and calls the PSP while webhooks and an outbox relay feed the ledger and fulfillment and a reconciliation job compares settlement files with the ledger" %}

**Follow a payment.** The browser loads the PSP's hosted card fields, so the card number goes straight to the PSP, which returns a token. Our checkout calls `POST /payments` and then `confirm`. The payment service checks the idempotency key, locks the payment row, validates the transition (`requires_payment_method` → `processing`), calls the PSP with its own idempotency key derived from the payment ID and attempt, and stores the result. If the bank needs 3-D Secure, the state becomes `requires_action` and the browser completes the challenge.

**Follow a webhook.** The PSP later sends `payment.captured` (or `failed`). The webhook handler verifies the signature, inserts the raw event keyed by the PSP event ID (a duplicate insert means "already seen"), and applies the transition in the same transaction that writes an outbox row `PaymentCaptured`.

**Follow the effects.** An outbox relay publishes `PaymentCaptured` to Kafka. The ledger service posts a balanced transaction; the order service issues tickets. Both consumers are idempotent. Every night, a reconciliation job loads the PSP settlement report and the bank statement and matches them against the ledger.

## Deep Dives

### The Payment State Machine

A payment moves through a small set of states:

```text
requires_payment_method → processing → requires_action → processing
processing → authorized → captured → partially_refunded → refunded
processing → failed        authorized → canceled (void)
```

Each transition is a conditional update, such as `UPDATE payments SET status='captured', version=version+1 WHERE id=$1 AND status='authorized' AND version=$2`. If zero rows change, someone else won the race, and we reload and decide again. Because a webhook and our own API response can report the same outcome, both paths run the same transition function, and "already in the target state" is a success, not an error.

The unknown outcome is the case to design for. If the PSP call times out, we don't know whether the card was charged. Don't mark the payment failed. Leave it in `processing`, retry with the same PSP idempotency key or query the PSP by our reference, and let the webhook settle it. A sweeper picks up payments stuck in `processing` for too long.

### Idempotency Keys

The client sends a unique key per logical operation. On arrival we insert `(client_id, key, request_hash, status='in_progress')`:

| Situation | Response |
| --- | --- |
| New key | Process, then store the final response with the key. |
| Same key, same request, finished | Return the stored response; do nothing else. |
| Same key, still in progress | `409 Conflict`; the client retries later. |
| Same key, different body | `422`; the key was reused by mistake. |

We use the same idea toward the PSP. Stripe's API, for example, stores the result of the first request with a given key and returns it for retries, compares parameters, and removes keys after at least 24 hours, so a retry window must be shorter than the PSP's retention. See [Idempotency](/handbook/concepts/idempotency/).

### Double-Entry Ledger

Every movement is a transaction with at least two entries, and the sum of debits equals the sum of credits. Entries are never updated or deleted; a correction is a new, reversing transaction. For a €120 ticket with a €6 platform fee:

| Account | Debit | Credit |
| --- | --- | --- |
| PSP receivable | 120.00 | |
| Organizer payable | | 114.00 |
| Platform fee revenue | | 6.00 |

When the PSP settles €116.40 after its €3.60 fee, a second transaction debits bank cash 116.40 and PSP fees 3.60, and credits PSP receivable 120.00. Balances are sums of entries, so they can always be rebuilt, and the invariant "every transaction sums to zero" is a cheap integrity check.

The ledger lives in a relational database with serializable or carefully locked transactions, because money moves here and we want strong consistency. A unique constraint on `(source_type, source_id)` makes postings idempotent: processing `PaymentCaptured` twice violates the constraint instead of booking the money twice.

### Exactly-Once Effects With an Outbox

Kafka and webhooks deliver at least once. We get exactly-once *effects* by combining two things. First, the transactional outbox: the state change and the event to publish are written in one database transaction, so we never capture a payment without eventually announcing it, and never announce a capture that didn't commit. Second, idempotent consumers: each consumer records the event ID (or relies on a natural unique key, as the ledger does) in the same transaction as its effect. See [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) and [Distributed Transactions](/handbook/concepts/distributed-transactions/).

The alternative, a two-phase commit across the payment database, Kafka and the ledger, couples availability to every participant and isn't possible with an external PSP anyway.

### Refunds

A refund is its own object with its own idempotency key and states (`pending` → `succeeded` or `failed`). We check that the sum of refunds can't exceed the captured amount by locking the payment row while creating the refund. The ledger posts the reverse movement only when the PSP confirms the refund, and the fee treatment (whether the platform fee is returned) is a business rule recorded in the transaction.

### Reconciliation

Our records, the PSP's and the bank's can disagree: a webhook was lost, a payment was captured manually in the PSP dashboard, or a fee changed. A daily job matches the PSP settlement report line by line against ledger transactions by PSP reference, and the bank payout against the expected settlement. Unmatched or mismatched items go to a queue for finance and engineering. Reconciliation is the final safety net that makes the rest of the design trustworthy.

### PCI DSS Scope Reduction

The PCI DSS applies to systems that store, process or transmit cardholder data, and to systems connected to them. The PCI Security Standards Council notes that encrypting card data is not, on its own, enough to take it out of scope. The practical route is to never receive card numbers: the PSP's hosted payment page or embedded iframe fields collect the card and return a token, and we store only the token, the last four digits and the brand. A merchant using an embedded PSP form can then be eligible for the shortest self-assessment questionnaire, SAQ A, but it still has obligations, such as protecting the checkout page from malicious scripts and quarterly external vulnerability scans by an approved vendor. Check the current SAQ eligibility criteria with your PSP and assessor rather than assuming.

## Scaling and Reliability

**At 10x** (12,000 payments/s at on-sale peaks), the PSP's rate limit and the payment database become the limits. Queue confirmations during on-sales with a per-event admission control, shard payments by merchant or order ID if one primary isn't enough, and move ledger reads (balances, reports) to replicas or a separate reporting store fed by CDC. Keep the write path on a synchronously replicated primary so failover loses nothing.

| Failure | Mitigation |
| --- | --- |
| PSP timeout | Keep `processing`; retry with the same idempotency key; query status; let webhooks settle. |
| PSP outage | Circuit breaker; show a clear checkout error; optional second PSP for new payments only. |
| Duplicate or out-of-order webhooks | Dedupe by event ID; transitions are conditional and idempotent. |
| Outbox relay down | Events accumulate in the table and publish when it recovers; alert on outbox age. |
| Ledger imbalance | Constraint and periodic check that all transactions sum to zero; halt payouts on failure. |

**Monitoring:** authorization success rate by PSP, card brand and issuer country; p99 checkout latency; payments stuck in `processing`; webhook processing lag; outbox age; reconciliation mismatches (target zero); refund rate. Alert on a drop in success rate, which often signals a PSP or issuer problem before errors do.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Payment store | PostgreSQL with conditional updates | NoSQL document store | Transactions, constraints and strong consistency where money moves. |
| Duplicate protection | Idempotency keys end to end | Client-side "disable the button" | Networks retry; only the server can guarantee one effect. |
| Accounting | Append-only double-entry ledger | Balance columns updated in place | Auditable, rebuildable and self-checking. |
| Cross-system consistency | Outbox plus idempotent consumers | Two-phase commit | Works with external systems and keeps services independent. |
| Card data | PSP hosted fields and tokens | Collect cards ourselves | Shrinks PCI DSS scope and risk dramatically. |
| Unknown PSP outcome | Stay in `processing` and resolve | Mark failed and let the user retry | Avoids double charges. |

**Related:** [Idempotency](/handbook/concepts/idempotency/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Distributed Transactions](/handbook/concepts/distributed-transactions/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [Isolation Levels](/handbook/concepts/isolation-levels/) · [API Security](/handbook/best-practices/api-security/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/)

[Stripe API: Idempotent requests](https://docs.stripe.com/api/idempotent_requests) · [PCI SSC FAQ 1086: Encrypted cardholder data and scope](https://www.pcisecuritystandards.org/faqs/1086/) · [PCI SSC FAQ 1588: SAQ A eligibility for scripts](https://www.pcisecuritystandards.org/faqs/1588/) · [PCI SSC Document Library](https://www.pcisecuritystandards.org/document_library/)
