---
title: BASE
expansion: Basically Available, Soft state, Eventually consistent
layout: sheet
area: Databases
technologies: [Databases, NoSQL, Distributed Systems]
updated: 2026-12-25
description: Learn how BASE trades immediate consistency for availability in distributed data stores.
---

**BASE (Basically Available, Soft state, Eventually consistent)** is a design approach for distributed data stores that favours availability over immediate consistency, accepting that replicas may disagree for a while.

- **Basically available**: the system keeps answering reads and writes when some nodes or network links fail, even if the answer is stale or partial.
- **Soft state**: state can change without new input while replicas sync, so a value you read may change on its own.
- **Eventually consistent**: if writes stop, all replicas converge on the same value.

The name is a deliberate contrast to [ACID](/handbook/glossary/acid/). It follows from the [CAP](/handbook/glossary/cap/) trade-off: when a network partition happens, a BASE system keeps serving requests rather than refusing them. Many key-value and wide-column stores work this way, often letting you ask for stronger consistency on individual reads.

BASE pushes work into your application. Updates should be idempotent because they may be applied more than once, concurrent writes need a conflict rule such as last writer wins or a CRDT, and the UI has to tolerate a stale read. It also isn't all or nothing: one system can keep account balances in an ACID database and counters in a BASE store.

## Example

A video platform counts views in three regions. A viewer in Sydney sees 10,412 views while Frankfurt still shows 10,398 for a few seconds, until replication catches up. Nobody is harmed by the gap, and every region keeps accepting views during a network split between regions.

You wouldn't run creator payouts this way. The payout calculation reads from a transactional store once the counts have settled.

## Related

- [ACID vs BASE](/handbook/concepts/acid-vs-base/)
- [Consistency Models](/handbook/concepts/consistency-models/)
- [CAP Theorem](/handbook/concepts/cap-theorem/)
- [ACID](/handbook/glossary/acid/)
- [ACM Queue: BASE, an ACID alternative](https://queue.acm.org/detail.cfm?id=1394128)
