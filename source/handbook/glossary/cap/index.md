---
title: CAP
expansion: Consistency, Availability, Partition tolerance
layout: sheet
area: Databases
technologies: [Distributed Systems, Databases, CAP]
updated: 2026-12-25
description: Learn what the CAP theorem says about consistency and availability during a network partition.
---

**CAP (Consistency, Availability, Partition tolerance)** is the theorem that a distributed data store can't guarantee both consistency and availability while a network partition is happening.

- **Consistency**: every read sees the most recent write, as if there were a single copy of the data (linearizability). This isn't the C in [ACID](/handbook/glossary/acid/).
- **Availability**: every request to a node that hasn't failed gets a non-error response.
- **Partition tolerance**: the system keeps operating when messages between nodes are lost or delayed.

Eric Brewer stated it as a conjecture in 2000, and Seth Gilbert and Nancy Lynch proved a formal version in 2002. The popular "pick two of three" summary is misleading: partitions happen on real networks whether you like it or not, so the real choice is what you give up *during* one. A CP system refuses or delays some requests to stay consistent; an AP system answers with possibly stale data and reconciles later. When there's no partition, you can have both, a point Brewer makes in his twelve-years-later article.

The PACELC extension adds the other half: else, when there's no partition, you trade latency against consistency.

## Example

A multiplayer game keeps its leaderboard in two data centres, and the link between them drops.

- **CP**: the side without a majority rejects new scores until the link heals, so nobody sees conflicting rankings.
- **AP**: both sides accept scores and show local rankings. After the link heals, they merge by keeping each player's highest score.

AP is fine for a leaderboard. For claiming unique player names, CP is the safer choice, because two players must never get the same name.

## Related

- [CAP Theorem](/handbook/concepts/cap-theorem/)
- [Consistency Models](/handbook/concepts/consistency-models/)
- [Consensus and Raft](/handbook/concepts/consensus-and-raft/)
- [BASE](/handbook/glossary/base/)
- [InfoQ: CAP Twelve Years Later, by Eric Brewer](https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/)
