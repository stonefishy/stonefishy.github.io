---
title: Kubernetes Production Readiness
layout: sheet
area: Containers
technologies: [Kubernetes, Containers, DevOps]
updated: 2026-12-25
description: Eight practices for running workloads safely on Kubernetes, covering resource requests and limits, probes, replicas and disruption budgets, graceful shutdown, least privilege, configuration, safe rollouts and network policies.
---

A Deployment that runs on your laptop's cluster isn't necessarily ready for production. Production adds node failures, rolling upgrades, noisy neighbours, autoscaling and attackers. Production readiness is the set of settings that let Kubernetes keep your workload healthy through all of that. This guide covers what to configure for each Deployment before it takes real traffic.

Our example is the article API for a news website. It serves headlines to the web and mobile apps, and traffic jumps tenfold within minutes when a big story breaks. It runs as a Deployment behind an Ingress on a managed cluster across three availability zones.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Set requests and limits from measurements | Requests for scheduling; a memory limit; careful CPU limits. | Without them, Pods are evicted first or starve neighbours. |
| 2. Configure probes for what they mean | Readiness for traffic, liveness for deadlocks, startup for slow boots. | Wrong probes cause restart loops or traffic to broken Pods. |
| 3. Spread replicas and budget disruptions | Several replicas across zones plus a PodDisruptionBudget. | Node drains and zone failures shouldn't take you down. |
| 4. Shut down gracefully | Handle `SIGTERM`, drain connections, set the grace period. | Rolling updates otherwise drop in-flight requests. |
| 5. Run with least privilege | Non-root, read-only filesystem, no extra capabilities, minimal RBAC. | Limits what an attacker can do from a compromised Pod. |
| 6. Keep configuration and secrets out of images | ConfigMaps, external secrets, immutable image references. | The same image must run in every environment. |
| 7. Roll out and scale safely | Surge-only rolling updates, autoscaling, quick rollback. | Deployments and traffic spikes are the riskiest moments. |
| 8. Restrict network traffic | Default-deny NetworkPolicies, then allow what's needed. | By default, every Pod can reach every other Pod. |

## 1. Set Requests and Limits From Measurements

Requests tell the scheduler how much CPU and memory a Pod needs; limits cap what it may use. Pods without requests are the first to be evicted when a node runs short.

✅ **Good:** set requests from observed usage under normal load, and a memory limit equal to the memory request. The container can then never use more memory than the scheduler reserved for it, and Pods using more than their request are the first to be evicted when a node runs short of memory.

```yaml
resources:
  requests:
    cpu: "500m"
    memory: "512Mi"
  limits:
    memory: "512Mi"
```

CPU limits cause throttling even when the node has spare CPU, so many teams set CPU requests but no CPU limit for latency-sensitive services. Follow your platform's policy.

❌ **Bad:** no requests at all, or a 4 Gi memory request copied from another service "to be safe", which wastes a node per few Pods.

For JVM services, size the heap from the container limit, for example with `-XX:MaxRAMPercentage=75`. See [resource management](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/).

## 2. Configure Probes for What They Mean

Each probe answers a different question. Confusing them is one of the most common causes of outages on Kubernetes.

✅ **Good**

```yaml
startupProbe:
  httpGet: { path: /healthz/live, port: 8080 }
  periodSeconds: 5
  failureThreshold: 30
readinessProbe:
  httpGet: { path: /healthz/ready, port: 8080 }
  periodSeconds: 5
livenessProbe:
  httpGet: { path: /healthz/live, port: 8080 }
  periodSeconds: 10
  failureThreshold: 3
```

The startup probe gives the service up to 150 seconds to warm its caches. Readiness checks whether this Pod can serve right now and removes it from Service endpoints if not. Liveness only checks that the process isn't stuck, so a restart would help.

❌ **Bad:** a liveness probe that checks the database. When the database has a blip, every Pod fails liveness and restarts at once, turning a short dependency problem into a full outage.

See [configuring probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).

## 3. Spread Replicas and Budget Disruptions

Nodes are drained for upgrades, and zones occasionally fail. Several replicas only help if they're not all on the same node or in the same zone.

✅ **Good:** at least three replicas spread across zones, and a PodDisruptionBudget so voluntary disruptions such as node drains keep enough Pods running:

```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels: { app: article-api }
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: article-api
spec:
  minAvailable: 2
  selector:
    matchLabels: { app: article-api }
```

❌ **Bad:** one replica, or three replicas the scheduler happened to place on the same node, which a routine node upgrade then drains all at once.

A PodDisruptionBudget doesn't protect against node crashes; it only limits voluntary evictions. Make sure `minAvailable` is lower than the replica count, or drains will block.

## 4. Shut Down Gracefully

During a rolling update or scale-down, Kubernetes sends `SIGTERM`, waits for the grace period, then sends `SIGKILL`. Removing the Pod from load balancers happens in parallel, so for a few seconds new requests can still arrive.

✅ **Good:** the app handles `SIGTERM` by failing readiness, finishing in-flight requests and closing connections. A short `preStop` delay lets endpoints update before the app stops accepting connections:

```yaml
terminationGracePeriodSeconds: 45
containers:
  - name: article-api
    lifecycle:
      preStop:
        sleep:
          seconds: 10
```

The `sleep` action is built into recent Kubernetes versions; on older clusters, use `exec` with `sleep 10` if the image has a shell.

❌ **Bad:** an entrypoint script that runs the app as a child process and doesn't forward signals, so every deployment drops requests until `SIGKILL` arrives 30 seconds later.

Run the app as PID 1 using the exec form of `ENTRYPOINT`, or use a small init such as `tini`. See [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/).

## 5. Run With Least Privilege

If an attacker gets code execution in the article API, the Pod's settings decide what they can do next.

✅ **Good:** apply the restricted [Pod Security Standard](https://kubernetes.io/docs/concepts/security/pod-security-standards/) to the namespace, and set a matching security context:

```yaml
securityContext:
  runAsNonRoot: true
  seccompProfile: { type: RuntimeDefault }
containers:
  - name: article-api
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities: { drop: ["ALL"] }
```

Give the Pod its own ServiceAccount with no RBAC permissions it doesn't use, and set `automountServiceAccountToken: false` if it never calls the Kubernetes API. Use workload identity for cloud access instead of static keys.

❌ **Bad:** running as root, `privileged: true` "to fix a permission error", or the default ServiceAccount bound to `cluster-admin`.

## 6. Keep Configuration and Secrets Out of Images

The same image should move unchanged from staging to production. Everything that differs belongs outside it.

✅ **Good:** settings in a ConfigMap, credentials synced from a cloud secrets manager (for example with the External Secrets Operator or a CSI driver), and images referenced by an immutable tag or digest, such as `article-api:2026.03.02-4f1c9e2`. Enable encryption at rest for Secrets in etcd, and restrict who can read them.

❌ **Bad:** `article-api:latest`, which changes under you, or a database password baked into the image or committed in a manifest.

Remember that Kubernetes Secrets are only base64-encoded by default. Anyone who can read them in the namespace can decode them.

## 7. Roll Out and Scale Safely

Deployments and traffic spikes are when things go wrong. Configure both so a bad release can be stopped and a breaking story doesn't take the site down.

✅ **Good:** a rolling update that adds new Pods before removing old ones, a HorizontalPodAutoscaler with headroom, and a fast rollback:

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxSurge: 25%
    maxUnavailable: 0
```

```bash
kubectl rollout status deploy/article-api -n news --timeout=5m
kubectl rollout undo deploy/article-api -n news
```

Scale on CPU or a request-rate metric, with a minimum replica count that covers normal peaks, because new Pods and new nodes take time to start. For riskier changes, use a canary or progressive delivery tool.

❌ **Bad:** `maxUnavailable: 50%` on a service already running near capacity, or an autoscaler with `minReplicas: 1` that has to triple the fleet while a story is breaking.

## 8. Restrict Network Traffic

By default, every Pod in the cluster can connect to every other Pod. A compromised Pod can then reach databases and internal services it never needed.

✅ **Good:** a default-deny policy in the namespace, then explicit allows: the Ingress controller may reach the article API on port 8080, and the article API may reach PostgreSQL and the cache.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: news
spec:
  podSelector: {}
  policyTypes: ["Ingress", "Egress"]
```

Remember to allow DNS egress to CoreDNS, or every lookup will fail.

❌ **Bad:** no NetworkPolicies, or policies written for a cluster whose network plugin doesn't enforce them.

Check with your platform team that the CNI plugin enforces NetworkPolicy, then test that blocked traffic really is blocked.

Before going live, run a drain on one node and a rolling deployment under load, and watch for failed requests. The [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/) explains each object used here, and [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/) covers knowing whether users are affected.

[Resource management](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) · [Pod disruption budgets](https://kubernetes.io/docs/tasks/run-application/configure-pdb/) · [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/) · [Network policies](https://kubernetes.io/docs/concepts/services-networking/network-policies/)

## Checklist

- Set CPU and memory requests from measurements and a memory limit on every container.
- Use readiness for traffic, liveness only for stuck processes and startup for slow boots.
- Run at least three replicas spread across zones with a PodDisruptionBudget.
- Handle `SIGTERM`, add a short `preStop` delay and set the grace period.
- Run as non-root with a read-only filesystem, no capabilities and minimal RBAC.
- Keep configuration and secrets out of images and use immutable image references.
- Roll out with `maxUnavailable: 0`, autoscale with headroom and practise rollback.
- Apply default-deny NetworkPolicies and allow only required traffic, including DNS.
