---
title: CNI
expansion: Container Network Interface
layout: sheet
area: Containers
technologies: [Kubernetes, CNI, Container Networking]
updated: 2026-12-25
description: Learn how CNI plugins give containers and Kubernetes Pods their network connectivity.
---

**Container Network Interface (CNI)** is a specification and set of libraries for plugins that configure network interfaces for Linux containers, plus the contract a container runtime uses to call them.

The [CNI specification](https://www.cni.dev/docs/spec/) keeps the interface deliberately small. A plugin is an executable. The runtime runs it with an operation in an environment variable, mainly `ADD` when a container's network namespace is created and `DEL` when it is torn down, and passes a JSON network configuration on standard input. The plugin creates the interface, assigns an address, often by delegating to an IPAM plugin, and returns the result as JSON. Later spec versions add `CHECK`, `STATUS` and `GC`.

In Kubernetes, the container runtime (containerd or CRI-O), not the kubelet, loads and calls CNI plugins. Kubernetes requires a plugin that implements its [network model](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/): every Pod gets its own IP and can reach every other Pod without NAT. Without a working CNI plugin, nodes stay `NotReady` and Pods can't start.

Choosing a plugin such as Calico, Cilium or Flannel decides more than connectivity: whether NetworkPolicy is enforced, whether traffic is encapsulated, how Pod IPs relate to your VPC and what observability you get.

## Example

A minimal configuration in the spirit of the spec's examples, which a runtime might read from `/etc/cni/net.d/` for a lab cluster (illustrative):

```json
{
  "cniVersion": "1.0.0",
  "name": "lab-net",
  "plugins": [
    {
      "type": "bridge",
      "bridge": "cni0",
      "isGateway": true,
      "ipMasq": true,
      "ipam": {
        "type": "host-local",
        "subnet": "10.22.0.0/16"
      }
    }
  ]
}
```

On `ADD`, the `bridge` plugin attaches the Pod's interface to `cni0`, and the `host-local` IPAM plugin hands it the next free address from `10.22.0.0/16`.

## Related

- [Containers](/handbook/concepts/containers/)
- [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/)
- [Networking Cheat Sheet](/handbook/cheat-sheets/networking/)
- [Service Mesh](/handbook/concepts/service-mesh/)
- [Kubernetes: Network Plugins](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/)
