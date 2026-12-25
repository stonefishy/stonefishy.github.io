---
title: Kubernetes CrashLoopBackOff and Pending Pods
layout: sheet
area: Containers
technologies: [Kubernetes, kubectl]
flow: ['Get pod status', 'Describe and read events', 'Read previous logs', 'Fix the cause']
updated: 2026-12-25
description: Diagnose pods stuck in CrashLoopBackOff or Pending using kubectl status, events, previous logs and exit codes, and fix the usual configuration, probe, image and scheduling causes.
---

You roll out a new version of `invoice-renderer`, a worker that turns billing events into PDF invoices. Ten minutes later the deployment still isn't available, and `kubectl get pods` shows a mix of `CrashLoopBackOff`, `ImagePullBackOff` and `Pending`. Each status means something different, and each has its own place to look.

The short version: a crashing pod was scheduled and started, so the answer is in its logs and exit code. A pending pod was never placed on a node, so the answer is in the scheduler's events.

## Key Points

- `CrashLoopBackOff` means the container keeps exiting and the kubelet waits longer before each restart: [10s, 20s, 40s and so on, capped at five minutes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/).
- `kubectl logs --previous` shows the output of the container that just died, which is usually what you need.
- The exit code narrows the cause: `1` is an application error, `137` is `SIGKILL` (often OOMKilled or a failed liveness probe), `127` is a missing command.
- `Pending` means the scheduler can't place the pod. `kubectl describe` shows why in the `FailedScheduling` event.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Status and restarts | `kubectl get pods -o wide` | Which pods are failing and on which nodes |
| Events and last state | `kubectl describe pod <pod>` | Exit code, reason, probe failures, scheduler messages |
| Logs of the crashed run | `kubectl logs <pod> --previous` | The error the application printed before exiting |
| Recent namespace events | `kubectl get events --sort-by=.lastTimestamp` | Image pulls, scheduling, quota rejections |
| Node capacity | `kubectl describe node <node>` | Allocated requests, taints, conditions |
| Storage | `kubectl get pvc` | Claims stuck in `Pending` |

## 1. Read the Status and Events

```bash
kubectl get pods -l app=invoice-renderer -o wide
kubectl describe pod invoice-renderer-6f7b9c8d4-qk2lm
```

In `describe`, check three places: the container's **State** and **Last State** (reason and exit code), the **Restart Count**, and the **Events** list at the bottom. An illustrative crash:

```text
Last State:     Terminated
  Reason:       Error
  Exit Code:    1
Restart Count:  6
Warning  BackOff  kubelet  Back-off restarting failed container renderer
```

The status in `get pods` also tells you which branch you're on before the container even starts:

- `ErrImagePull` / `ImagePullBackOff`: the node couldn't pull the image.
- `CreateContainerConfigError`: a referenced ConfigMap, Secret or key doesn't exist.
- `CrashLoopBackOff`: the container starts and then exits.
- `Pending`: no node was chosen yet.

## 2. Debug CrashLoopBackOff

Read the logs of the previous run; the current one may have only just started:

```bash
kubectl logs invoice-renderer-6f7b9c8d4-qk2lm --previous
kubectl logs invoice-renderer-6f7b9c8d4-qk2lm -c renderer --previous
```

Then use the exit code:

| Exit code | Usually means | Look at |
| --- | --- | --- |
| 1 or another small number | The app failed on startup | The log: missing env var, bad config, database unreachable |
| 126 / 127 | Command not executable / not found | `command` and `args` in the spec, the image's entrypoint |
| 137 | Killed with `SIGKILL` | `Reason: OOMKilled`, or liveness probe failures in events |
| 143 | Stopped with `SIGTERM` | A liveness probe restart or a node drain |

**Failing probes.** If the events show `Liveness probe failed` before each restart, the app may be healthy but slow. The kubelet restarts a container that fails its liveness probe, so a renderer that needs 60 seconds to load fonts and templates gets killed every time. Use a `startupProbe` to give slow starts their own budget:

```yaml
startupProbe:
  httpGet:
    path: /healthz
    port: 8080
  periodSeconds: 5
  failureThreshold: 30
livenessProbe:
  httpGet:
    path: /healthz
    port: 8080
  periodSeconds: 10
```

Liveness checks are disabled until the startup probe succeeds. Keep liveness checks shallow: don't fail them because a downstream dependency is down, or one outage restarts every pod.

**Config and secret errors.** A pod stuck in `CreateContainerConfigError` names the missing object in its events. Check it exists in the same namespace and has the expected keys:

```bash
kubectl describe secret invoice-renderer-smtp
kubectl get configmap invoice-renderer-config -o yaml
```

`describe secret` lists key names and sizes without printing the values.

**Image pull errors.** The events show the pull error: a wrong tag returns "not found", a private registry without an `imagePullSecret` returns an authorization error. Check the exact image reference with `kubectl get pod <pod> -o jsonpath='{.spec.containers[*].image}'`.

## 3. Debug Pending Pods

```bash
kubectl describe pod invoice-renderer-6f7b9c8d4-zt8wp
```

The `FailedScheduling` event summarizes every node, for example (illustrative): `0/4 nodes are available: 1 node(s) had untolerated taint {dedicated: gpu}, 3 Insufficient memory.` Read it as a list of reasons:

- **Insufficient cpu/memory.** The scheduler uses **requests**, not actual usage. Compare the pod's requests with `Allocated resources` in `kubectl describe node`. Lower an oversized request, or let the cluster autoscaler add a node.
- **Untolerated taint.** The node is reserved. Add a matching toleration only if the pod belongs there.
- **Node affinity or selector mismatch.** Check `nodeSelector` and `affinity` labels against `kubectl get nodes --show-labels`.
- **Unbound PersistentVolumeClaim.** Run `kubectl get pvc`; a claim stuck in `Pending` usually has a wrong `storageClassName` or no matching volume. Its own `describe` output shows why.

**ResourceQuota** behaves differently: a pod that would exceed the namespace quota isn't created at all, so you won't see a Pending pod. Look for `FailedCreate` and `exceeded quota` in the ReplicaSet's events:

```bash
kubectl describe replicaset -l app=invoice-renderer
kubectl describe resourcequota
```

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Missing env var or bad config | Error in `logs --previous`, exit code 1 | Fix the ConfigMap or Secret, then restart the rollout |
| Missing Secret or ConfigMap | `CreateContainerConfigError` in status | Create it in the same namespace or fix the name |
| Liveness probe too strict | `Liveness probe failed` events, exit 137 or 143 | Add a `startupProbe`; relax thresholds |
| OOMKilled | `Reason: OOMKilled`, exit 137 | See the memory playbook; raise limit or fix the leak |
| Wrong image or no pull secret | `ErrImagePull` with "not found" or "unauthorized" | Fix the tag; add `imagePullSecrets` |
| Requests too large | `Insufficient cpu` / `Insufficient memory` | Right-size requests or add capacity |
| Taint, affinity or PVC | `FailedScheduling` message names it | Fix tolerations, labels or the storage class |
| Quota exceeded | `exceeded quota` on the ReplicaSet | Raise the quota or reduce requests |

## Verify the Fix

```bash
kubectl rollout status deployment/invoice-renderer
kubectl get pods -l app=invoice-renderer
```

All pods should reach `Running` and `READY 1/1`, and `RESTARTS` should stay at the same number for longer than the old crash interval. Process a test billing event and confirm a PDF is produced.

## Prevent It Next Time

- Validate manifests in CI and run the container once with the production config before rollout.
- Make the application fail fast with a clear message when required config is missing.
- Alert on restart counts and on pods pending longer than a few minutes.
- Use rollout settings (`maxUnavailable`, readiness probes) so a bad version doesn't replace healthy pods.

**Related:** [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [Memory Leak and OOMKilled](/handbook/recipes/memory-leak-oomkilled/) · [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/) · [PDB](/handbook/glossary/pdb/)

[Kubernetes: Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes: Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/) · [Kubernetes: Configure Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) · [Kubernetes: Taints and Tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/)
