---
title: PDB
expansion: Pod Disruption Budget
layout: sheet
area: Containers
technologies: [Kubernetes, PDB, High Availability]
updated: 2026-12-25
description: Learn how a PDB limits how many Pods voluntary disruptions such as node drains can take down at once.
---

**Pod Disruption Budget (PDB)** is a Kubernetes object that limits how many Pods of a replicated application can be down at the same time because of voluntary disruptions.

Kubernetes separates two kinds of disruption. **Involuntary** ones, such as a node's hardware failing or a kernel panic, can't be prevented. **Voluntary** ones are actions someone chose: draining a node for an upgrade, or a cluster autoscaler removing a node. A PDB protects against the second kind. Tools that respect it, such as `kubectl drain`, evict Pods through the Eviction API, and the API server refuses an eviction that would break the budget. The drain then retries until enough replacement Pods are ready elsewhere.

You select the Pods with a label selector and set either `minAvailable` or `maxUnavailable`, as a number or a percentage. Involuntary disruptions can't be blocked by a PDB, but they do count against the budget. A Deployment's own rolling update isn't limited by the PDB either; that's controlled by the Deployment's update strategy. See the [disruptions page](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/) on kubernetes.io for the details.

Watch for budgets that can never be satisfied, such as `minAvailable: 1` on a single-replica Deployment. They block every drain and stall node upgrades.

## Example

A configuration service runs as a three-replica Raft cluster and needs two members up to keep a quorum:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: config-store
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: config-store
```

When an operator drains two nodes that each host a member, the first eviction succeeds. The second is refused until the first member has been rescheduled and is ready, so the cluster never drops below quorum during maintenance.

## Related

- [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/)
- [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/)
- [Consensus and Raft](/handbook/concepts/consensus-and-raft/)
- [HPA](/handbook/glossary/hpa/)
- [Kubernetes: Disruptions](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/)
