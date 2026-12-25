---
title: Consistency Models
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Databases]
updated: 2026-12-25
diagram: consistency
diagramAlt: A phone writes 22 to the leader; replica B has caught up while replica A still returns the old 19.
diagramSection: How It Works
description: Learn what linearizable, sequential, causal, session and eventual consistency guarantee, and how to pick the model each read in a replicated system needs.
---

You change your smart thermostat from 19 to 22 degrees in the phone app. The app confirms the change, you pull to refresh, and the screen shows 19 again. A second refresh shows 22.

Nothing was lost. The write landed on one server and the refresh was answered by a copy that hadn't heard about it yet. Whether that's a bug or expected behavior depends on the **consistency model** the system promises. Let's look at the common models, using a thermostat service that keeps a leader and two read replicas.

## Key Points

- A consistency model is a contract: it states which values a read is allowed to return after concurrent writes.
- Linearizability is the strongest single-object model; eventual consistency is the weakest useful one. Everything else sits in between.
- Session guarantees such as read-your-writes and monotonic reads fix the most visible anomalies cheaply, per client.
- Stronger models cost coordination: latency in normal operation and availability during a partition.
- Choose the model per operation, not per database.

## What Is a Consistency Model?

A consistency model is a set of rules that defines which results a replicated or concurrent system may return. [Jepsen describes it](https://jepsen.io/consistency) as a safety property: it declares the set of histories the system may legally produce. If a read returns a value the model forbids, the system has a bug.

The models you'll meet most often, from strongest to weakest:

- **Linearizability** (often called strong consistency). Every operation appears to take effect at a single instant between its start and its finish, and that order respects real time. Once a write completes, every later read sees it. Defined by [Herlihy and Wing](https://doi.org/10.1145/78969.78972) in 1990.
- **Sequential consistency**. All clients see operations in one total order that respects each client's own program order, but that order doesn't have to match real time. Defined by Lamport in 1979.
- **Causal consistency**. Writes that are causally related, such as a reply and the message it answers, are seen in the same order by everyone. Concurrent writes may be seen in different orders.
- **Session guarantees**. Per-client promises from [Terry et al.](https://doi.org/10.1109/PDIS.1994.331722): *read-your-writes* (you see your own writes), *monotonic reads* (you never go back in time), plus monotonic writes and writes-follow-reads.
- **Eventual consistency**. If writes stop, all replicas eventually converge. Until then, a read can return any recent value.

These models describe operations on individual objects or replicas. Transaction [isolation levels](/handbook/concepts/isolation-levels/) such as serializable and read committed describe groups of operations. Strict serializability combines both: serializable transactions in real-time order.

## Why Do We Need It?

Once data has copies, "the current value" stops being obvious. Replication is asynchronous in many systems, so for a short window different replicas hold different values. Developers who assume linearizability on top of an eventually consistent store write code that breaks only under load or failure, which is the hardest kind of bug to reproduce.

Naming the model gives you two things. First, you can read a database's documentation and know what a "consistent read" really promises. Second, you can state what each feature needs. The thermostat's history graph can be eventually consistent; the "your heating is on" confirmation should at least show the user their own write.

There's also a cost argument. The [CAP theorem](/handbook/concepts/cap-theorem/) says a linearizable system must refuse some requests during a partition. PACELC adds that even without a partition, stronger models pay in latency. Causal and session guarantees can stay available during partitions while still removing the anomalies users notice most.

## How It Works

The diagram above shows the moment after the phone writes 22 to the leader. Replica B has received the update. Replica A is lagging and still holds 19. Now look at what each model lets a read return:

| Model | Read from A right after the write | How systems usually provide it |
| --- | --- | --- |
| Linearizable | Must return 22 | Read from the leader, or a quorum read after confirming leadership |
| Sequential | 22 for the phone; 19 is allowed for others because the order needn't match real time | Single ordered log, replicas apply in order |
| Causal | 22 if the reader already saw something that depended on it | Track dependencies with version vectors or timestamps |
| Read-your-writes | 22 for the phone that wrote it; 19 is fine for others | Client carries a session token or version |
| Monotonic reads | Not older than the last value this client saw | Pin the client to a replica or carry a version |
| Eventual | 19 or 22 | Any replica; background replication and anti-entropy |

The session-guarantee trick is simple. Every write returns a version number. The client remembers the highest version it has written or read, and sends it with the next read. A replica that hasn't reached that version either waits, forwards the request to the leader, or tells the client to retry elsewhere.

Quorum systems take a different route. With `N` replicas, writing to `W` and reading from `R` such that `R + W > N` means every read set overlaps every write set. That overlap alone doesn't guarantee linearizability (concurrent operations and repair still matter), but it's the basis of the tunable consistency levels you see in Dynamo-style stores.

## Example

This Python script models the thermostat store from the diagram. Each write gets a version; the client passes the highest version it has seen as `min_version`. Save it as `consistency.py` and run `python consistency.py` with Python 3.8 or later.

```python
class Replica:
    def __init__(self, name):
        self.name = name
        self.version = 0
        self.setpoint = 19

    def apply(self, version, setpoint):
        if version > self.version:
            self.version, self.setpoint = version, setpoint


class ThermostatStore:
    def __init__(self):
        self.leader = Replica("leader")
        self.a = Replica("replica-a")
        self.b = Replica("replica-b")
        self.log = []   # every write, in order

    def write(self, setpoint):
        version = self.leader.version + 1
        self.leader.apply(version, setpoint)
        self.log.append((version, setpoint))
        return version  # the client keeps this as its session token

    def replicate_to(self, replica):
        for version, setpoint in self.log:
            replica.apply(version, setpoint)

    def read(self, replica, min_version=0):
        # Session guarantee: fall back to the leader if the replica is too old.
        source = replica if replica.version >= min_version else self.leader
        return source.setpoint, source.name, source.version


store = ThermostatStore()
token = store.write(22)                  # phone sets the living room to 22

value, source, _ = store.read(store.a)
print(f"Eventual read: {value} from {source}")

value, source, _ = store.read(store.a, min_version=token)
print(f"Read-your-writes: {value} from {source}")

store.replicate_to(store.b)              # B catches up, A still lags
seen = 0
for replica in (store.b, store.a):
    value, source, seen = store.read(replica, min_version=seen)
    print(f"Monotonic read: {value} from {source}")

store.replicate_to(store.a)
value, source, _ = store.read(store.a)
print(f"After A catches up: {value} from {source}")
```

Output:

```text
Eventual read: 19 from replica-a
Read-your-writes: 22 from leader
Monotonic read: 22 from replica-b
Monotonic read: 22 from leader
After A catches up: 22 from replica-a
```

The plain read from A shows the refresh bug from the introduction. Passing the token fixes it for the phone that wrote. The monotonic loop reads B first, then refuses to let lagging A take the client back to 19. Once replication finishes, every read agrees.

## When to Use It

Pick the weakest model that keeps each feature correct, because weaker models are cheaper and stay available longer.

| Use | When |
| --- | --- |
| Linearizable | Uniqueness, locks, leader election, balances, "only one may succeed" checks |
| Causal | Comments and replies, collaborative edits, anything where order between related writes matters |
| Read-your-writes and monotonic reads | User-facing settings and profiles; the default for most interactive apps |
| Eventual | Counters, analytics, caches, history graphs, search indexes |

Pitfalls to watch for:

- **Trusting the word "consistent".** Vendors use it for very different guarantees. Look for the formal model in the documentation, or for a Jepsen analysis.
- **Losing the session across devices.** Read-your-writes is per session. If the user writes on the phone and reads on a tablet, the tablet has no token unless you share it through the account.
- **Load balancers breaking monotonic reads.** Round-robin across replicas with different lag sends a client back and forth in time. Pin sessions or carry versions.
- **Confusing models with isolation.** A linearizable key-value store doesn't make a multi-key update atomic. That's a transaction problem; see [ACID vs BASE](/handbook/concepts/acid-vs-base/).

## Summary

A consistency model tells you which values a read may return while replicas disagree. Linearizability behaves like a single copy, eventual consistency only promises convergence, and causal and session guarantees cover the useful middle ground.

For the thermostat, the confirmation screen needs read-your-writes and the history graph can be eventual. Make that choice explicitly for each read, and check that your database actually provides it.

**Related:** [CAP Theorem](/handbook/concepts/cap-theorem/) · [Isolation Levels](/handbook/concepts/isolation-levels/) · [Consensus and Raft](/handbook/concepts/consensus-and-raft/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [MVCC](/handbook/concepts/mvcc/)

[Jepsen: Consistency Models](https://jepsen.io/consistency) · [Herlihy and Wing: Linearizability](https://doi.org/10.1145/78969.78972) · [Terry et al.: Session Guarantees](https://doi.org/10.1109/PDIS.1994.331722) · [Abadi: Consistency Tradeoffs in Modern Distributed Database System Design](https://doi.org/10.1109/MC.2012.33)
