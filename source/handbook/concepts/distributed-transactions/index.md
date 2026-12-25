---
title: "Distributed Transactions: 2PC vs Saga"
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Databases, PostgreSQL, Kafka]
updated: 2026-12-25
diagram: saga
diagramAlt: A gym signup saga creates an account and charges the card, then the badge step fails and compensations refund the charge and close the account.
diagramSection: How It Works
description: Learn how two-phase commit and sagas keep data consistent across services, why 2PC can block, how compensations and the outbox pattern work, and when to use each.
---

A new member signs up at your gym chain. The members service creates the account, the payments service charges the first month, and the access service issues a door badge. The badge printer is offline. Now someone has paid for a membership they can't use.

Inside one database you'd wrap all three steps in a transaction and roll back. Across three services with three databases there's no shared `ROLLBACK`. That's the **distributed transaction** problem, and the two classic answers are **two-phase commit (2PC)** and the **saga**. Let's compare them on this signup flow.

## Key Points

- 2PC makes several resources commit or abort together, but participants hold locks while waiting and can block if the coordinator fails.
- A saga is a sequence of local transactions; if a step fails, earlier steps are undone with compensating transactions.
- Sagas give up isolation: other requests can see intermediate states such as "charged but no badge yet".
- Use the transactional outbox so each local commit and its message are never out of sync.
- Prefer 2PC inside one trusted system with short transactions; prefer sagas across independent services.

## What Is a Distributed Transaction?

A distributed transaction is a unit of work that changes data in more than one independent resource, such as two databases or a database and a message broker, and must leave them in a consistent combined state.

**Two-phase commit** is the atomic answer, formalized in Jim Gray's 1978 work on database operating systems. One **coordinator** drives several **participants** through a prepare phase and a commit phase, so they all commit or all abort. The X/Open XA standard and database features such as PostgreSQL's [`PREPARE TRANSACTION`](https://www.postgresql.org/docs/current/sql-prepare-transaction.html) implement it.

**Sagas** were described by [Garcia-Molina and Salem](https://doi.org/10.1145/38713.38742) in 1987 for long-lived transactions. A saga is a series of local transactions `T1 … Tn`, each with a compensating transaction `C1 … Cn`. Either all `T`s complete, or the completed ones are compensated in reverse order. The result is eventually consistent rather than atomic at every moment.

## Why Do We Need It?

Once each service owns its data, which [microservices](/handbook/comparisons/monolith-vs-microservices/) encourage, a business operation crosses boundaries. Without a plan, a crash between steps leaves partial results: an account without payment, or a payment without a badge.

You also can't simply "call the next service, then commit". A network timeout doesn't tell you whether the remote side did the work. You need a protocol that defines what happens after every possible failure, and retries that are safe; see [Idempotency](/handbook/concepts/idempotency/).

## How It Works

### Two-phase commit

1. **Prepare.** The coordinator asks every participant to prepare. Each participant does the work, writes it durably, keeps its locks and votes *yes*, or votes *no*.
2. **Commit or abort.** If every vote is *yes*, the coordinator logs *commit* and tells everyone to commit. Any *no* or timeout means *abort*.

The weakness is between the phases. A participant that voted *yes* has promised to commit if told to, so it can't decide alone. If the coordinator crashes then, the participant is **in doubt**: it holds its locks until the coordinator recovers. PostgreSQL's documentation warns that prepared transactions keep their locks and interfere with `VACUUM` if left open, and recommends keeping the feature disabled unless an external transaction manager tracks them. Paxos Commit by [Gray and Lamport](https://doi.org/10.1145/1132863.1132867) removes the single blocking coordinator by replicating the decision, at the cost of more messages.

2PC also needs every participant to support the protocol. Most REST APIs and many message brokers and NoSQL stores don't.

### Sagas and compensation

The diagram above shows our signup saga. Create account and charge card both commit locally. The badge step fails, so the saga runs the compensations backward: refund the charge, then close the account.

A compensation is a new forward transaction that semantically undoes the earlier one. A refund doesn't erase the charge; both appear on the statement. Some steps can't be compensated, such as sending an email. Put those last, after the **pivot** step beyond which the saga only moves forward and retries.

### Choreography vs orchestration

| | Choreography | Orchestration |
| --- | --- | --- |
| Control | Each service reacts to events and emits the next one | A central orchestrator sends commands and tracks state |
| Coupling | No central component; flow is implicit across services | Flow is explicit in one place |
| Good for | Two or three steps | Longer flows, branching, timeouts |
| Risk | Hard to see the whole flow or add steps | Orchestrator becomes a bottleneck if it absorbs business logic |

Workflow engines such as Temporal, Camunda and AWS Step Functions are common orchestrators.

### The transactional outbox

Each saga step must both change its database and publish a message. Doing those as two separate operations reintroduces the original problem: the commit can succeed and the publish fail. The [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html) writes the business row and an `outbox` row in the same local transaction. A relay then reads the outbox, by polling or change data capture, and publishes to a broker such as Kafka. Because the relay may publish twice, consumers must be idempotent; see [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/).

## Example

This Python script is a minimal orchestrator for the signup saga. Each completed step registers its compensation; on failure, the orchestrator runs them in reverse. A real orchestrator would persist its state and retry compensations until they succeed. Save it as `saga.py` and run `python saga.py`.

```python
class StepFailed(Exception):
    pass


class GymSignup:
    """Orchestrator for one membership signup saga."""

    def __init__(self, badge_printer_online):
        self.badge_printer_online = badge_printer_online
        self.done = []  # compensations for completed steps, newest last

    def create_member(self, email):
        print(f"members:  created account for {email}")
        self.done.append(lambda: print(f"members:  closed account for {email}"))

    def charge_first_month(self, amount):
        print(f"payments: charged {amount:.2f}")
        self.done.append(lambda: print(f"payments: refunded {amount:.2f}"))

    def issue_badge(self):
        if not self.badge_printer_online:
            raise StepFailed("access service: badge printer offline")
        print("access:   issued door badge")
        self.done.append(lambda: print("access:   revoked door badge"))

    def run(self, email, amount):
        try:
            self.create_member(email)
            self.charge_first_month(amount)
            self.issue_badge()
            print("saga:     COMPLETED")
        except StepFailed as error:
            print(f"saga:     step failed ({error}), compensating")
            for compensate in reversed(self.done):
                compensate()
            print("saga:     COMPENSATED")


GymSignup(badge_printer_online=True).run("sam@example.com", 39.00)
print()
GymSignup(badge_printer_online=False).run("lee@example.com", 39.00)
```

Output:

```text
members:  created account for sam@example.com
payments: charged 39.00
access:   issued door badge
saga:     COMPLETED

members:  created account for lee@example.com
payments: charged 39.00
saga:     step failed (access service: badge printer offline), compensating
payments: refunded 39.00
members:  closed account for lee@example.com
saga:     COMPENSATED
```

For the outbox, each service's local transaction looks like this PostgreSQL sketch (illustrative; table names are examples):

```sql
BEGIN;
INSERT INTO payments (signup_id, amount, status) VALUES ('s-1042', 39.00, 'CHARGED');
INSERT INTO outbox (aggregate_id, event_type, payload)
VALUES ('s-1042', 'PaymentCharged', '{"amount": 39.00}');
COMMIT;
```

## When to Use It

| Situation | Choose |
| --- | --- |
| Several databases you control, short transactions, a transaction manager available | 2PC / XA |
| Independent services, third-party APIs, long-running steps | Saga |
| Steps that need human approval or wait for hours | Saga with an orchestrator |
| Updates that must never be seen half-done by anyone | Redesign so the data lives in one database |

Pitfalls to watch for:

- **Forgetting isolation.** During a saga, another request can see the charged-but-badgeless member. Use semantic locks such as a `PENDING` status, and design reads that tolerate it.
- **Compensations that can fail.** A refund call can time out too. Make compensations idempotent and retry them until they succeed.
- **Dual writes.** Committing to the database and then publishing to Kafka without an outbox will eventually lose or duplicate an event.
- **Hidden choreography.** If no one can draw the event chain, switch to an orchestrator.

## Summary

Two-phase commit gives you atomic commits across resources, but it holds locks across the network and blocks if the coordinator fails, so it suits a few trusted databases with short transactions. A saga trades atomicity and isolation for availability: local commits, compensations on failure and eventual consistency.

For the gym signup, a saga with an orchestrator, idempotent steps and an outbox in each service turns "paid but no badge" into a short-lived state that ends in either a working badge or a refund.

**Related:** [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [Idempotency](/handbook/concepts/idempotency/) · [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/) · [Event Sourcing](/handbook/concepts/event-sourcing/) · [Microservice Patterns](/handbook/cheat-sheets/microservice-patterns/) · [Consensus and Raft](/handbook/concepts/consensus-and-raft/)

[Garcia-Molina and Salem: Sagas](https://doi.org/10.1145/38713.38742) · [Gray and Lamport: Consensus on Transaction Commit](https://doi.org/10.1145/1132863.1132867) · [PostgreSQL: PREPARE TRANSACTION](https://www.postgresql.org/docs/current/sql-prepare-transaction.html) · [microservices.io: Saga pattern](https://microservices.io/patterns/data/saga.html)
