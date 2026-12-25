---
title: Consensus and Raft
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Kubernetes, Kafka]
updated: 2026-12-25
diagram: raft
diagramAlt: A network partition cuts nodes n1 and n2 off, while n3 leads term 2 and replicates to n4 and n5 as the majority.
diagramSection: How It Works
description: Learn what distributed consensus solves, how Raft elects a leader and replicates a log with majorities, and why it prevents split brain.
---

You run three copies of a service so one can fail. Then the network between them hiccups, two copies each decide the other is dead, and both start accepting writes. When the network recovers you have two histories and no way to know which one is right.

That's split brain, and preventing it is the job of a **consensus** algorithm. Let's look at what consensus means, how **Raft** implements it, and walk through a five-node feature-flag store that decides whether features such as dark mode are on.

## Key Points

- Consensus lets a group of nodes agree on one ordered log of commands, even when some nodes crash or the network splits.
- Raft and Paxos both rely on majorities: any two majorities overlap, so two conflicting decisions can't both win.
- Raft elects one leader per term; the leader appends entries and commits them once a majority has stored them.
- A cluster of `2f + 1` nodes tolerates `f` failures. The minority side of a partition stops accepting writes.
- You rarely implement Raft yourself. You use it through etcd, Consul, Kafka KRaft and similar systems.

## What Is Consensus?

Consensus is the problem of getting several processes to agree on a single value, so that every non-faulty process decides the same value and that value was actually proposed by someone. Practical systems repeat this for every slot in a log. If every replica applies the same commands in the same order, they all end up in the same state. This is called **state machine replication**.

Leslie Lamport's **Paxos** was the classic solution, but it is notoriously hard to understand and to turn into a complete system. Diego Ongaro and John Ousterhout designed [Raft](https://raft.github.io/raft.pdf) in 2014 with understandability as an explicit goal. It provides the same safety under the same failure assumptions: nodes may crash and messages may be delayed, lost or reordered, but nodes don't lie.

## Why Do We Need It?

Many things in a distributed system need one authoritative answer:

- Which node is the current leader or lock holder?
- What's the cluster membership and configuration?
- What's the next offset, ID or version?

You can't get that from "whoever answers first" or from timestamps, because clocks drift and a node can't tell a slow peer from a dead one. A consensus log gives you a linearizable source of truth, the strongest of the [consistency models](/handbook/concepts/consistency-models/). In [CAP](/handbook/concepts/cap-theorem/) terms it's a CP design: during a partition, the minority side becomes unavailable rather than inconsistent.

That's why coordination services are built on it. [etcd](https://etcd.io/docs/v3.5/faq/) uses Raft and stores all Kubernetes cluster state. [Consul servers](https://developer.hashicorp.com/consul/docs/concept/consensus) use Raft for their catalog and key-value data. Kafka's KRaft mode uses a Raft-based quorum of controllers for metadata, and [Kafka 4.0 removed ZooKeeper mode](https://kafka.apache.org/40/getting-started/upgrade/) entirely.

## How It Works

Raft splits the problem into leader election, log replication and safety.

### Terms and leader election

Time is divided into **terms**, numbered 1, 2, 3 and so on. Each term starts with an election and has at most one leader. Every node is a follower, a candidate or a leader.

A follower expects regular heartbeats from the leader. If none arrives within its **election timeout**, it becomes a candidate, increments the term, votes for itself and asks the others for votes. Each node votes for at most one candidate per term, and only for a candidate whose log is at least as up to date as its own. A candidate with votes from a majority becomes leader. Timeouts are randomized (the paper uses 150–300 ms as an example) so that nodes rarely start elections at the same moment.

Any message carrying a higher term makes a node update its term and step back to follower. That's how an old leader finds out it has been replaced.

### Log replication and the commit index

Clients send commands to the leader. The leader appends each command to its log with the current term, then sends `AppendEntries` to the followers. Once a majority, counting the leader, has stored an entry, the entry is **committed**. The leader advances its **commit index**, applies the entry to its state machine and replies to the client. Followers learn the commit index from later messages and apply the same entries in the same order.

Each `AppendEntries` also carries the index and term of the entry just before the new ones. A follower rejects the request if its log doesn't match there, and the leader backs up until it finds the point where the logs agree, then overwrites the follower's conflicting suffix.

### Safety and split brain

The diagram above shows a partition in our five-node feature-flag store. n1 and n2 can't reach the other three. n3, n4 and n5 form a majority, so n3 wins the election for term 2 and keeps committing changes.

On the other side, even if n1 still believes it leads term 1, it can only reach two of five nodes. Its writes never reach a majority, so they're never committed and the clients never get a success. That's how Raft avoids split brain: two leaders may briefly exist in different terms, but only one of them can commit.

The voting rule adds the final guarantee. A committed entry is on a majority, and a candidate needs votes from a majority, so at least one voter has the entry and refuses to vote for a candidate missing it. Every new leader therefore holds every committed entry.

| Cluster size | Majority | Failures tolerated |
| --- | --- | --- |
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Notice that four nodes tolerate no more failures than three. That's why you'll see odd cluster sizes.

## Example

This Python script is a simplified model, not a full Raft implementation: replication copies the leader's log in one step and there are no timers. It's enough to show majorities, terms and what happens to an uncommitted write. Save it as `raft.py` and run `python raft.py`.

```python
class Node:
    def __init__(self, name):
        self.name = name
        self.log = []          # list of (term, command)
        self.current_term = 0
        self.voted_for = None

    def request_vote(self, term, candidate, last_index, last_term):
        if term < self.current_term:
            return False
        if term > self.current_term:
            self.current_term, self.voted_for = term, None
        my_last_term = self.log[-1][0] if self.log else 0
        up_to_date = (last_term, last_index) >= (my_last_term, len(self.log))
        if self.voted_for in (None, candidate) and up_to_date:
            self.voted_for = candidate
            return True
        return False


class Cluster:
    def __init__(self, names):
        self.nodes = {n: Node(n) for n in names}
        self.majority = len(names) // 2 + 1
        self.reachable = set(names)

    def elect(self, candidate_name):
        candidate = self.nodes[candidate_name]
        candidate.current_term += 1
        candidate.voted_for = candidate_name
        last_term = candidate.log[-1][0] if candidate.log else 0
        votes = 1 + sum(
            node.request_vote(candidate.current_term, candidate_name,
                              len(candidate.log), last_term)
            for name, node in self.nodes.items()
            if name != candidate_name and name in self.reachable)
        won = votes >= self.majority
        print(f"{candidate_name} term {candidate.current_term}: "
              f"{votes} votes -> {'leader' if won else 'not leader'}")
        return won

    def append(self, leader_name, command):
        leader = self.nodes[leader_name]
        leader.log.append((leader.current_term, command))
        acks = 1
        for name, node in self.nodes.items():
            if name != leader_name and name in self.reachable:
                node.log = list(leader.log)
                node.current_term = leader.current_term
                acks += 1
        committed = acks >= self.majority
        print(f"  append {command!r}: {acks}/{len(self.nodes)} acks -> "
              f"{'committed' if committed else 'NOT committed'}")


cluster = Cluster(["n1", "n2", "n3", "n4", "n5"])
cluster.elect("n1")
cluster.append("n1", "dark-mode=on")

cluster.reachable = {"n1", "n2"}        # n1 and n2 are cut off from the rest
cluster.append("n1", "dark-mode=off")

cluster.reachable = {"n3", "n4", "n5"}  # the majority side elects a new leader
cluster.elect("n3")
cluster.append("n3", "beta-banner=on")

cluster.reachable = set(cluster.nodes)  # the partition heals
cluster.append("n3", "beta-banner=off")
print("n1 log:", [command for _, command in cluster.nodes["n1"].log])
```

Output:

```text
n1 term 1: 5 votes -> leader
  append 'dark-mode=on': 5/5 acks -> committed
  append 'dark-mode=off': 2/5 acks -> NOT committed
n3 term 2: 3 votes -> leader
  append 'beta-banner=on': 3/5 acks -> committed
  append 'beta-banner=off': 5/5 acks -> committed
n1 log: ['dark-mode=on', 'beta-banner=on', 'beta-banner=off']
```

The `dark-mode=off` write on the minority side never commits, and after the partition heals n1's log is overwritten by the term-2 leader. The client that sent it must have seen a timeout, never a success, so nothing it was told is lost.

## When to Use It

Use a consensus system when you need a single source of truth that survives node failures:

- Leader election and distributed locks with fencing tokens.
- Cluster membership, configuration and service discovery.
- Metadata for larger systems, such as Kafka's controllers or Kubernetes' API state.

It's a poor fit when:

- **You need high write throughput across regions.** Every commit waits for a majority round trip, so latency follows the distance between nodes.
- **The data is large.** etcd, for example, is designed for small amounts of data that fit in memory. Keep bulk data elsewhere and store only pointers or metadata.
- **Stale reads are fine.** A cache or eventually consistent store is cheaper.

Pitfalls to watch for:

- **Even cluster sizes and spreading nodes across two zones.** With 2 + 2 across two zones, losing either zone loses the majority. Use three zones.
- **Reading from followers.** Follower reads can be stale. etcd and Consul offer linearizable reads through the leader; check which mode your client uses.
- **Locks without fencing.** A paused process may still think it holds a lock after its lease expired. Pass the term or revision as a fencing token and have the protected resource reject older tokens.

## Summary

Consensus lets a group of nodes agree on one ordered log despite crashes and partitions. Raft does it with terms, a single elected leader per term, and majority commits, and the overlap between majorities is what makes it safe.

You'll mostly meet Raft inside etcd, Consul and Kafka KRaft. Size clusters with odd numbers across three failure domains, and remember that the minority side stops writing by design.

**Related:** [Consistency Models](/handbook/concepts/consistency-models/) · [CAP Theorem](/handbook/concepts/cap-theorem/) · [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/) · [Kafka vs RabbitMQ](/handbook/comparisons/kafka-vs-rabbitmq/) · [Kafka Cheat Sheet](/handbook/cheat-sheets/kafka/)

[Ongaro and Ousterhout: In Search of an Understandable Consensus Algorithm](https://raft.github.io/raft.pdf) · [Lamport: Paxos Made Simple](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf) · [etcd FAQ](https://etcd.io/docs/v3.5/faq/) · [Consul: Consensus](https://developer.hashicorp.com/consul/docs/concept/consensus)
