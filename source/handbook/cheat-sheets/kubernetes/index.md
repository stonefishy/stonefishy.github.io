---
title: Kubernetes
layout: sheet
technologies: [Kubernetes]
legacy: true
area: Containers
updated: 2026-07-09
description: Check kubectl context, trace a Service to Pods and diagnose failed rollouts.
---

All three Pods are `Running`, but you still can't reach your application through the Service. Let's check which Pods the Service actually sends traffic to.

## Confirm the target

```bash
kubectl config current-context
kubectl get namespaces
kubectl get deploy,svc,pods -n demo -o wide
```

Check that you're connected to the right cluster. Replace `demo` with your namespace and `web` with the names of your Deployment and Service.

{% image /assets/images/handbook/service-endpoints.svg, width=580px, alt="Deployment and Service paths to matching Pods" %}

Notice that the Deployment and the Service can both be called `web` and still have no Pods in common. The Deployment maintains replicas. The Service finds its endpoints by matching labels on the Pods.

## Follow a failed request

| Check | Command |
| --- | --- |
| Service ports and selector | `kubectl describe svc web -n demo` |
| Matching Pods and readiness | `kubectl get pods -n demo -l app=web --show-labels` |
| Endpoint addresses | `kubectl get endpointslices -n demo -l kubernetes.io/service-name=web` |
| Recent events | `kubectl get events -n demo --sort-by=.metadata.creationTimestamp` |
| Logs from one selected Pod | `kubectl logs deployment/web -n demo --tail=50` |
| Last terminated container | `kubectl logs POD -c CONTAINER -n demo --previous` |

If the Service selects `app=web` but your Pods have `app=api`, the label query above won't return any Pods. Compare the selector with `kubectl get pods -n demo --show-labels`. If the labels match but the `READY` column shows `0/1`, check the readiness probe events with `kubectl describe pod POD -n demo`.

## Review a rollout

```bash
kubectl diff -n demo -f deployment.yaml
kubectl rollout history deployment/web -n demo
kubectl rollout status deployment/web -n demo --timeout=90s
```

`diff` exits with 1 for differences and greater than 1 for errors. A status timeout stops the local wait, not the rollout.

[kubectl quick reference](https://kubernetes.io/docs/reference/kubectl/quick-reference/)
