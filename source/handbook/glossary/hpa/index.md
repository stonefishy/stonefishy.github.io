---
title: HPA
expansion: Horizontal Pod Autoscaler
layout: sheet
area: Containers
technologies: [Kubernetes, HPA, Autoscaling]
updated: 2026-12-25
description: Learn how the HPA changes a workload's replica count from observed metrics.
---

**Horizontal Pod Autoscaler (HPA)** is a Kubernetes resource and controller that adjusts the number of replicas of a workload, such as a Deployment, to keep a metric close to a target.

"Horizontal" means it adds or removes Pods; it doesn't give existing Pods more CPU or memory. The controller runs as a periodic loop, every 15 seconds by default. Each time, it reads metrics for the target's Pods, usually CPU or memory from the Metrics Server or custom metrics from another adapter, and calculates:

```text
desiredReplicas = ceil(currentReplicas * currentMetricValue / desiredMetricValue)
```

If the ratio is within a tolerance of 1.0 (0.1 by default), it does nothing. It then clamps the result to the `minReplicas` and `maxReplicas` you set. CPU utilization is measured as a percentage of the Pods' resource **requests**, so a container without a CPU request gives the HPA nothing to work with. See the [algorithm details](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/#algorithm-details) on kubernetes.io.

The HPA reacts to load; it doesn't create nodes. If new Pods don't fit, they stay `Pending` until a cluster autoscaler adds capacity. Don't also set `replicas` in the Deployment manifest you apply, or every deploy resets the count the HPA chose.

## Example

A PDF invoice renderer runs 4 replicas, targets 60% average CPU and currently averages 90%:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: invoice-renderer
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: invoice-renderer
  minReplicas: 2
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60
```

The HPA computes `ceil(4 * 90 / 60) = 6` and scales the Deployment to 6 replicas, which brings the average back toward 60%.

## Related

- [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/)
- [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/)
- [PDB](/handbook/glossary/pdb/)
- [Kubernetes: Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)
