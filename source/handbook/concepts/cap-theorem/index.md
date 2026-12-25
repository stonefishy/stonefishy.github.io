---
title: CAP Theorem
layout: sheet
area: Distributed Systems
technologies: [Distributed Systems, Databases]
updated: 2026-12-25
diagram: cap
diagramAlt: After the last item sells in one region, a disconnected replica still shows one item.
diagramSection: How It Works
description: Learn what consistency, availability and partition tolerance mean in the CAP theorem, and how to choose per operation what a replica does when the network splits.
---

You've probably seen a booking site display **Only 1 ticket left**. You select the ticket, click **Book now**, and the next page tells you it's sold out.

There are several ways this can happen. One of them is a trade-off every replicated system has to make, and it has a name: the CAP theorem. Let's see what it says, why it matters for a concert ticketing service running in two regions, and how to decide what each replica does when the regions can't talk to each other.

## Key Points

- During a network partition, a replicated system must choose between returning the latest data (consistency) and always returning a response (availability).
- Partitions aren't optional, so the real choice is CP or AP, and it's made per operation, not per database.
- Ask what a stale answer costs: browsing can show a timestamped, slightly stale value; a booking or payment should refuse rather than double-sell.
- AP needs a strategy to merge divergent copies; CP needs timeouts and clear errors.
- CAP isn't a performance model: it says nothing about how often partitions happen or how long data stays stale.

## What Is the CAP Theorem?

The CAP theorem says that when a network partition separates the nodes of a replicated data store, the store can't guarantee both consistency and availability for every request. It has to give up one of them until the partition heals.

Eric Brewer presented the idea as a conjecture in 2000. Seth Gilbert and Nancy Lynch [proved a formal version](https://doi.org/10.1145/564585.564601) in 2002. In that proof, the three letters have precise meanings:

- **Consistency** means linearizability. Once a write completes, every read that starts afterwards must see it, no matter which node answers.
- **Availability** means every request that reaches a working node eventually gets a non-error response. An error or a request that hangs forever doesn't count.
- **Partition tolerance** means the system keeps working even when the network drops or delays messages between nodes.

Notice that "consistency" here is not the C in ACID. ACID consistency is about rules such as "a balance can't go negative". If you're comparing the two, see [ACID vs BASE](/handbook/concepts/acid-vs-base/).

## Why Do We Need It?

As soon as you keep copies of the same data in more than one place, you have to decide what a copy should do when it can't reach the others. Networks between data centers do fail, and a node can't tell a slow peer from an unreachable one.

The CAP theorem gives us a vocabulary for that decision. It also clears up a common misreading. You'll often hear "pick two out of three", as if you could choose consistency and availability and simply skip partition tolerance. In a distributed system you don't get to choose whether partitions happen. The real choice is what to give up *while* one is happening.

That's useful in design reviews. Instead of asking "is this database CP or AP?", you can ask a more concrete question: when Sydney can't reach London, what should this particular request return?

## How It Works

Let's put the definitions on our ticketing service. We run it in London and Sydney, and every sale goes through London so the same seat can't be sold twice. Sydney keeps a replica of the remaining count so nearby fans can browse quickly.

The last ticket has just been sold in London, and the buyer has already received a confirmation. Before the update reaches Sydney, the link between the two regions goes down. The diagram above shows the state: London holds `0`, Sydney still holds `1`.

The Sydney service is still running. A fan refreshes the event page. From Sydney's point of view, "London didn't sell the ticket" and "London sold it but the update never arrived" look exactly the same. So Sydney has two options:

{% image /assets/images/handbook/cap-theorem-partition-choices.svg, width=640px, alt="During a partition, Sydney either refuses the read to stay consistent or answers 1 left from its local copy to stay available" %}

Follow the two branches under Sydney:

- **CP choice**: Sydney refuses the read or waits for London. It never shows a count that contradicts a confirmed sale, but the fan gets an error or a spinner.
- **AP choice**: Sydney answers from its local copy. The fan gets a response right away, but it says `1 left` after the last ticket is gone.

There's no third option that gives both. If the partition can last indefinitely, any answer Sydney gives without London might be stale, and any answer that waits for London might never arrive.

One detail that's easy to miss is that CAP only describes behavior *during* a partition. When the network is healthy, a system can be both consistent and available. It still pays a price, though: a consistent read has to coordinate with other nodes, which takes time. The PACELC formulation by Daniel Abadi adds that second trade-off: else (no partition), latency or consistency.

## Example

Here's a small Python simulation of our two regions. It isn't a database, but it makes the two choices easy to compare. Save it as `cap.py` and run `python cap.py` with Python 3.8 or later.

```python
class Unavailable(Exception):
    pass


class TicketCluster:
    def __init__(self, tickets):
        self.london = tickets   # primary copy: every sale goes through London
        self.sydney = tickets   # replica that serves nearby readers
        self.link_up = True

    def sell_in_london(self):
        if self.london == 0:
            return "sold out"
        self.london -= 1
        if self.link_up:
            self.sydney = self.london
        return "confirmed"

    def read_in_sydney(self, mode):
        if mode == "AP":
            return f"{self.sydney} left"
        if not self.link_up:
            raise Unavailable("London unreachable, try again")
        return f"{self.london} left"

    def heal(self):
        self.link_up = True
        self.sydney = self.london


cluster = TicketCluster(tickets=1)
cluster.link_up = False
print("London sale:", cluster.sell_in_london())

for mode in ("AP", "CP"):
    try:
        print(f"Sydney {mode} read:", cluster.read_in_sydney(mode))
    except Unavailable as error:
        print(f"Sydney {mode} read: error -", error)

cluster.heal()
print("After the link heals:", cluster.read_in_sydney("AP"))
```

You should see this output:

```text
London sale: confirmed
Sydney AP read: 1 left
Sydney CP read: error - London unreachable, try again
After the link heals: 0 left
```

The AP read answers immediately but contradicts the confirmed sale. The CP read refuses rather than guess. Once the link heals, the replica catches up and both modes agree on `0`.

Real systems implement the CP side with quorums or a leader. A write or read must reach a majority of replicas, so a minority partition stops answering. The AP side usually adds a way to reconcile divergent copies later, such as last-writer-wins, version vectors or application-level merges.

## When to Use It

Apply CAP thinking to each operation, not to the whole product. The figure's left corner shows how we'd split our ticketing service:

- **Browsing the event page** can be AP. Show the cached count with the time it was last updated. A slightly stale "1 left" is annoying, not harmful.
- **Book now** should be CP. Reserve the seat on the authoritative copy before accepting payment. If we can't reach it, we can't confirm the booking, and an honest error beats a double sale.

Here's how to check a design against CAP:

| Question | Why it matters |
| --- | --- |
| What happens to this request during a partition? | Forces a CP or AP decision per operation. |
| What does a stale answer cost here? | Decides whether availability is worth it. |
| How do divergent copies merge afterwards? | AP without a merge strategy loses data. |
| What does the client see while waiting? | CP needs timeouts and clear errors, not endless spinners. |

A few pitfalls to watch for:

- **Labeling a database instead of a request.** Many databases let you tune this per query, for example with read and write consistency levels or by reading from the primary instead of a replica.
- **Assuming asynchronous replicas are consistent.** A read replica in the same region can lag behind the primary even without a partition. The [MySQL master-slave replication](/2020/01/31/mysql-master-slave/) post shows such a setup.
- **Treating CAP as a performance model.** It says nothing about how often partitions happen or how long the stale window lasts. Measure those separately.

## Summary

Next time a design review labels a system "AP", pick one request, cut the network in your head, and ask what Sydney should return. For our tickets, browsing shows a timestamped count and booking waits for London.

**Related:** [Consistency Models](/handbook/concepts/consistency-models/) · [Consensus and Raft](/handbook/concepts/consensus-and-raft/) · [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [System Design](/handbook/cheat-sheets/system-design/) · [Databases](/handbook/cheat-sheets/databases/) · [Resilience Patterns in Practice](/handbook/best-practices/resilience/)

[Gilbert and Lynch: Brewer's conjecture](https://doi.org/10.1145/564585.564601) · [Brewer: CAP twelve years later](https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/)