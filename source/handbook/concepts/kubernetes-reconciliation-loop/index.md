---
title: Kubernetes Reconciliation Loop
layout: sheet
area: Containers
technologies: [Kubernetes, Containers, Distributed Systems]
updated: 2026-12-25
diagram: reconcile
diagramAlt: A controller watches the desired replica count, compares it with the running shortlink pods, and acts to close the gap.
diagramSection: How It Works
description: Learn how Kubernetes controllers turn declared desired state into running workloads through a watch, compare and act loop, and how Deployments, ReplicaSets, Pods and operators cooperate.
---

You delete a Pod by hand, and a few seconds later a new one with a different name appears. You never asked for it. Or you edit `replicas: 3` to `replicas: 5`, and Kubernetes quietly creates two more. Who is doing this, and how does it know?

The answer is the reconciliation loop, the pattern behind almost everything Kubernetes does. In this entry we'll follow a small URL shortener service called `shortlink` through it, and see how controllers keep the cluster matching what you declared.

## Key Points

- You declare **desired state** in an object's `spec`; controllers report **observed state** in its `status`.
- A controller runs a loop: watch for changes, compare desired with actual, act to close the gap, repeat.
- Reconciliation is **level-triggered**. Controllers react to the current state, not to the exact sequence of events, so a missed event is repaired on the next pass.
- Controllers cooperate through the API server, not by calling each other: a Deployment manages ReplicaSets, which manage Pods.
- Operators apply the same loop to your own Custom Resource Definitions (CRDs).

## What Is the Reconciliation Loop?

The reconciliation loop is a control loop that continually drives the actual state of the cluster toward the desired state stored in the API server. The [Kubernetes controller documentation](https://kubernetes.io/docs/concepts/architecture/controller/) compares it to a thermostat: you set a temperature, and the thermostat turns heating on or off until the room matches.

The idea comes from control theory. The paper [Borg, Omega, and Kubernetes](https://queue.acm.org/detail.cfm?id=2898444) describes how Kubernetes built on Google's earlier cluster managers and made independent reconciling controllers the core of its design.

The problem it solves is drift. Nodes fail, processes crash, and people change things. A one-off script that "creates three Pods" is correct only at the moment it runs. A loop that keeps checking "are there three Pods?" stays correct.

## Why Do We Need It?

Imagine running `shortlink` imperatively. You start three containers, and one node reboots overnight. Nothing restarts the lost container, and nobody notices until latency climbs. Fixing it needs someone to compare what should run with what does run.

A declarative API with controllers moves that comparison into the platform. You state *what* you want: three replicas of this image, with these labels. Each controller owns one kind of gap and keeps closing it, whether the cause was a crash, a node failure or your own edit. It also makes changes safe to retry. Applying the same manifest twice is harmless, because the second pass finds nothing to do.

## How It Works

The diagram above shows a controller between the desired state (`spec.replicas: 3`) and the running `shortlink` Pods. It cycles through three steps.

### Watch, compare, act

1. **Watch.** The controller uses an **informer**, which lists objects once and then watches the API server for changes. The informer keeps a local cache and pushes the keys of changed objects, such as `default/shortlink`, into a work queue. The queue deduplicates keys, so ten rapid changes become one reconcile.
2. **Compare.** A worker takes a key, reads the object from the cache, and compares its `spec` with what exists: how many Pods match the selector right now?
3. **Act.** It creates, updates or deletes objects through the API server to close the gap, then writes what it saw to `status`. If something fails, the key goes back on the queue with a backoff.

### Level-triggered, not edge-triggered

An edge-triggered system reacts to events: "Pod deleted, so create one". If it misses that event, during a restart for example, the Pod is never replaced. A level-triggered controller reacts to state: "the selector matches two Pods and I want three". It doesn't matter which events it missed or how many happened. Informers also resync periodically, so every object gets reconsidered even without new events.

### Spec, status and ownership

`spec` belongs to you; `status` belongs to the controller. Every change to `spec` increments `metadata.generation`, and controllers record `status.observedGeneration` so you can tell whether your latest change has been processed.

Objects a controller creates carry an **owner reference** back to their parent. That lets the controller find its children and lets the garbage collector delete them when the parent is deleted.

### Deployment, ReplicaSet and Pod

Built-in controllers in `kube-controller-manager` cooperate only through the API server:

| Controller | Watches | Creates or updates |
| --- | --- | --- |
| Deployment controller | Deployments, ReplicaSets | One ReplicaSet per Pod template version; scales new up and old down during a rollout |
| ReplicaSet controller | ReplicaSets, Pods | Pods until the count matches `replicas` |
| Scheduler | Unscheduled Pods | `spec.nodeName` on each Pod |
| kubelet | Pods bound to its node | Running containers, plus Pod `status` |

When you change the `shortlink` image, the Deployment controller creates a new ReplicaSet and shifts replicas between the old and new ones within `maxSurge` and `maxUnavailable`. Neither controller knows about the other's internals. Each just reconciles its own objects.

### Operators and CRDs

A [Custom Resource Definition](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/) adds a new object type to the API. An [operator](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/) is a controller that reconciles it. For example, a `ShortlinkCache` resource could declare a Redis cluster size, and its operator would create the StatefulSet, Service and backups. Frameworks such as controller-runtime and Kubebuilder provide the informers, queue and retries, so you write only the reconcile function.

## Example

This Deployment declares the desired state for `shortlink`. The image name is a placeholder:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: shortlink
spec:
  replicas: 3
  selector:
    matchLabels:
      app: shortlink
  template:
    metadata:
      labels:
        app: shortlink
    spec:
      containers:
        - name: api
          image: registry.example.com/shortlink:1.4.0
          ports:
            - containerPort: 8080
```

After `kubectl apply -f shortlink.yaml`, deleting one Pod with `kubectl delete pod <name>` triggers the ReplicaSet controller to create a replacement, and `kubectl get pod <name> -o jsonpath='{.metadata.ownerReferences[0].kind}'` on any of the Pods prints `ReplicaSet`.

To see the level-triggered idea without a cluster, here's a tiny simulation of a ReplicaSet controller. Save it as `reconcile.py` and run `python reconcile.py` with Python 3.8 or later:

```python
import itertools

ids = itertools.count(1)


class Cluster:
    def __init__(self):
        self.spec = {"replicas": 3}      # desired state, written by you
        self.pods = []                   # actual state, observed by the controller
        self.status = {}                 # what the controller reports back

    def reconcile(self):
        desired = self.spec["replicas"]
        actual = len(self.pods)
        if actual < desired:
            for _ in range(desired - actual):
                self.pods.append(f"shortlink-{next(ids)}")
            action = f"created {desired - actual}"
        elif actual > desired:
            removed = self.pods[desired:]
            self.pods = self.pods[:desired]
            action = f"deleted {', '.join(removed)}"
        else:
            action = "nothing to do"
        self.status = {"readyReplicas": len(self.pods)}
        return action


cluster = Cluster()
print("1:", cluster.reconcile(), cluster.pods)

cluster.pods.remove("shortlink-2")       # a node dies; we never saw the event
cluster.pods.remove("shortlink-3")       # a second pod is lost as well
print("2:", cluster.reconcile(), cluster.pods)

cluster.spec["replicas"] = 2             # you scale down
print("3:", cluster.reconcile(), cluster.pods)
print("4:", cluster.reconcile(), cluster.status)
```

Output:

```text
1: created 3 ['shortlink-1', 'shortlink-2', 'shortlink-3']
2: created 2 ['shortlink-1', 'shortlink-4', 'shortlink-5']
3: deleted shortlink-5 ['shortlink-1', 'shortlink-4']
4: nothing to do {'readyReplicas': 2}
```

Step 2 is the point: the controller never saw the two deletions, yet it recovers by comparing counts. Step 4 shows that reconciling a converged state does nothing.

## When to Use It

Use the pattern whenever you manage something that can drift from a declared target: workloads, DNS records, cloud resources or certificates. Write your own operator when a system needs domain-specific operational steps, such as ordered failover or backups, that built-in resources don't capture.

Think twice when:

- A one-off task fits a Job or a pipeline step better than a long-running controller.
- The external system has no reliable way to read its current state; you can't reconcile what you can't observe.
- A Helm chart or plain manifests already express the desired state; an operator adds code you must maintain.

Pitfalls when writing controllers:

- **Acting on events instead of state.** Always recompute from the current objects.
- **Non-idempotent actions.** Reconcile may run many times for the same state; creating "one more" each time leaks resources.
- **Writing `spec` from the controller.** Report through `status` and leave `spec` to users.
- **Forgetting owner references or finalizers.** Children leak, or external resources outlive their parent.
- **Hot loops.** Updating `status` on every pass can trigger another reconcile. Only write when something changed.

## Summary

Kubernetes works by storing desired state and running many small controllers that compare it with reality and act. Because they're level-triggered, they recover from missed events, crashes and manual edits by simply looking again.

For `shortlink`, you declare three replicas once. The Deployment, ReplicaSet, scheduler and kubelet loops then keep three Pods running, each controller reconciling only its own part of the chain.

**Related:** [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [Containers: Namespaces and cgroups](/handbook/concepts/containers/) · [Idempotency](/handbook/concepts/idempotency/) · [Service Mesh](/handbook/concepts/service-mesh/)

[Kubernetes: Controllers](https://kubernetes.io/docs/concepts/architecture/controller/) · [Kubernetes: Operator pattern](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/) · [Kubernetes: Owners and dependents](https://kubernetes.io/docs/concepts/overview/working-with-objects/owners-dependents/)
