---
title: Service Mesh
layout: sheet
area: Networking
technologies: [Kubernetes, Microservices, Networking, Security]
updated: 2026-12-25
diagram: mesh
diagramAlt: A control plane configures the proxies beside the player and playlist services, and the proxies carry their traffic over mTLS.
diagramSection: How It Works
description: Learn how a service mesh splits a data plane of proxies from a control plane, what it gives you for mTLS, traffic management and telemetry, and when its cost isn't worth paying.
---

Your microservices each have their own retry logic, timeouts written in three languages, TLS certificates someone renews by hand, and metrics that don't line up. When the security team asks "is every call between services encrypted and authenticated?", nobody can answer with confidence.

A service mesh moves those concerns out of application code and into the infrastructure. In this entry we'll look at what a mesh is and how it works, using a music streaming backend where a `player` service calls `playlist` and `catalog` services.

## Key Points

- A service mesh is a dedicated infrastructure layer for service-to-service traffic, made of a **data plane** (proxies) and a **control plane** (configuration and identity).
- Proxies run as a **sidecar** next to each workload, or in a **sidecarless** (ambient) model with shared per-node proxies.
- The mesh gives you **mutual TLS** with workload identities, **traffic management** such as retries, timeouts and canary splits, and uniform **telemetry**, without changing application code.
- It costs extra latency, memory and operational complexity. A handful of services often don't need one.

## What Is a Service Mesh?

A service mesh is a layer of network proxies that sits in the path of every request between services, plus a control plane that programs those proxies. Applications keep making plain calls such as `http://playlist:8080/playlists/42`; the proxies intercept the traffic and apply security, routing and observability policies.

The idea grew out of libraries such as Twitter's Finagle and Netflix's Hystrix, which put resilience logic inside each service. Linkerd, launched in 2016, moved that logic into a separate proxy so it would work for any language. Istio, built around the Envoy proxy, followed in 2017. Today both are graduated projects of the Cloud Native Computing Foundation.

The problem a mesh solves is consistency. Every service gets the same encryption, the same retry semantics and the same metrics, whoever wrote it and in whatever language.

## Why Do We Need It?

In our streaming backend, `player` is written in Go, `playlist` in Java and `catalog` in Node.js. Without a mesh, each team implements its own timeouts and retries, and they rarely agree. Certificates for internal TLS are often skipped because they're painful to rotate. When a request is slow, you have three different metric formats to correlate.

There's also a security reason. In a [zero trust](/handbook/concepts/zero-trust/) model, being inside the cluster network doesn't grant trust. Each call should prove *which workload* is calling. A mesh issues every workload a cryptographic identity and checks it on every connection, which is very hard to do consistently by hand.

## How It Works

The diagram above shows the two halves: a control plane at the top and proxies beside the `player` and `playlist` services, carrying their traffic over mTLS.

### Data plane and control plane

The **data plane** is the set of proxies that actually handle bytes. Istio uses Envoy; Linkerd uses its own Rust proxy, `linkerd2-proxy`. Traffic is redirected into the proxy, usually with iptables rules or an eBPF program, so the application doesn't know it's there.

The **control plane** (`istiod` in Istio; the destination and identity components in Linkerd) watches Kubernetes for services and endpoints, turns your routing and security resources into proxy configuration, and pushes it to every proxy. It also acts as a certificate authority, issuing short-lived certificates tied to each workload's service account.

### Sidecar and sidecarless models

| Model | Where proxies run | Trade-off |
| --- | --- | --- |
| Sidecar | One proxy container in every Pod | Full Layer 7 features per Pod, but every Pod pays proxy memory and CPU, and upgrades need Pod restarts. |
| Sidecarless (ambient) | A shared Layer 4 proxy per node, plus optional Layer 7 proxies per namespace or service | Lower per-Pod overhead and no Pod restarts for mesh upgrades; Layer 7 features need an extra hop. |

In [Istio's ambient mode](https://istio.io/latest/docs/ambient/overview/), a per-node `ztunnel` handles mTLS, L4 authorization and telemetry, and you deploy Envoy-based **waypoint** proxies only where you need HTTP-level routing. Linkerd uses the sidecar model.

### What the proxies do

- **mTLS.** Both sides present certificates, so the `playlist` proxy knows the caller really is `player`. Authorization policies can then allow `player → playlist` and deny everything else. [Linkerd enables mTLS by default](https://linkerd.io/docs/features/automatic-mtls/) between meshed Pods; Istio starts in permissive mode and can be switched to strict.
- **Traffic management.** Timeouts, retries with budgets, circuit breaking, and weighted routing for canary releases.
- **Telemetry.** Request rate, error rate and latency for every hop in a uniform format, plus trace headers propagated for distributed tracing. Your services still need to forward trace headers for traces to join up.

## Example

Let's ship `playlist` v2 as a canary to 10% of traffic, with a timeout and retries, and require strict mTLS. This is illustrative Istio configuration (`networking.istio.io/v1` and `security.istio.io/v1`); it wasn't applied to a cluster for this entry. It assumes `playlist` Pods are labeled `version: v1` or `version: v2`.

```yaml
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: playlist
spec:
  host: playlist
  subsets:
    - name: v1
      labels:
        version: v1
    - name: v2
      labels:
        version: v2
---
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: playlist
spec:
  hosts:
    - playlist
  http:
    - timeout: 2s
      retries:
        attempts: 2
        perTryTimeout: 800ms
        retryOn: 5xx,connect-failure,reset
      route:
        - destination:
            host: playlist
            subset: v1
          weight: 90
        - destination:
            host: playlist
            subset: v2
          weight: 10
---
apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: default
  namespace: streaming
spec:
  mtls:
    mode: STRICT
```

Apply it with `kubectl apply -n streaming -f playlist-mesh.yaml`. The `player` code doesn't change: it still calls `http://playlist:8080`. Its proxy now sends about one request in ten to v2, gives up after 2 seconds overall, and retries up to twice on server errors or reset connections. The `PeerAuthentication` makes proxies in the namespace reject plaintext connections. If v2's error rate rises in the mesh dashboards, you set its weight back to 0.

Retries are only safe for [idempotent](/handbook/concepts/idempotency/) operations. Reading a playlist is fine; for "add track" requests, scope retries to connection failures or make the operation idempotent.

## When to Use It

A mesh tends to pay off when:

- You run many services in several languages and want uniform security and telemetry.
- Compliance or a zero trust policy requires authenticated, encrypted service-to-service traffic.
- You do frequent progressive delivery (canaries, traffic mirroring) at the network layer.

It's usually not worth it when:

| Situation | Better option |
| --- | --- |
| A few services in one language | A resilience library and an [API gateway](/handbook/cheat-sheets/microservice-patterns/) |
| Only need encryption in transit | Cluster network encryption from your CNI |
| Small team without platform capacity | Managed tracing and plain Kubernetes Services |
| Latency-critical hot paths measured in microseconds | Direct connections, measured carefully |

Pitfalls to watch for:

- **Retry storms.** Retries at the client, the mesh and the gateway multiply. Retry in one layer and set budgets.
- **Hidden overhead.** Every hop adds proxy processing, and sidecars add memory per Pod. Measure before and after.
- **Permissive mode forever.** If you never switch to strict mTLS, plaintext traffic still works and the security benefit is partial.
- **Treating the mesh as authorization for users.** It authenticates workloads, not end users; you still validate tokens such as [JWTs](/handbook/concepts/jwt/).

## Summary

A service mesh puts proxies in the path of every service call and gives them a central control plane. You get mTLS with workload identity, consistent retries, timeouts and canaries, and uniform telemetry, without touching application code.

For our streaming backend, that means `player` keeps calling `playlist` as before while the mesh encrypts the call, routes 10% to v2 and records latency. Weigh that against the extra proxies you have to run and upgrade, and start without a mesh if you only have a few services.

**Related:** [Zero Trust](/handbook/concepts/zero-trust/) · [TLS Handshake](/handbook/concepts/tls-handshake/) · [Circuit Breaker](/handbook/concepts/circuit-breaker/) · [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/) · [Microservices Design Principles](/handbook/best-practices/microservices-design-principles/) · [Resilience](/handbook/best-practices/resilience/)

[Istio: Ambient mode overview](https://istio.io/latest/docs/ambient/overview/) · [Istio: VirtualService reference](https://istio.io/latest/docs/reference/config/networking/virtual-service/) · [Linkerd: Automatic mTLS](https://linkerd.io/docs/features/automatic-mtls/)
