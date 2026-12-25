---
title: DNS Resolution Failures
layout: sheet
area: Networking
technologies: [DNS, Linux, Kubernetes, CoreDNS]
flow: ['Read the DNS status', 'Query each resolver', 'Check search and ndots', 'Inspect CoreDNS']
updated: 2026-12-25
description: Tell NXDOMAIN, SERVFAIL and timeouts apart, then trace a failing lookup through resolv.conf, CoreDNS and upstream resolvers.
---

The payroll run starts at 02:00 and the job logs fill with `java.net.UnknownHostException: api.bankpartner.example`. A few minutes later a second pod reports `UnknownHostException: tax-rates`, while a third succeeds on retry. Nothing was deployed overnight. Is DNS broken, or just one name?

"DNS failure" covers several different answers. Let's find out which one we're getting, then follow the lookup hop by hop.

## Key Points

- **NXDOMAIN** means an authoritative answer: the name doesn't exist. **SERVFAIL** means a resolver couldn't get an answer. A **timeout** means no answer arrived at all.
- Always test from the same place the application runs, using the same `/etc/resolv.conf`.
- In Kubernetes, `ndots:5` makes short external names go through every search domain first, multiplying queries.
- Intermittent timeouts of about five seconds usually point at dropped UDP packets, not at missing records.
- Negative answers are cached too, so a fixed record can keep failing until the cache expires.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Status code | `dig api.bankpartner.example` | `NOERROR`, `NXDOMAIN`, `SERVFAIL` or timeout |
| Resolver config | `cat /etc/resolv.conf` | Nameserver, search list and `ndots` |
| Bypass the search list | `dig api.bankpartner.example.` | Whether the absolute name resolves |
| Another resolver | `dig @1.1.1.1 api.bankpartner.example` | Whether the problem is local or upstream |
| CoreDNS health | `kubectl -n kube-system get pods -l k8s-app=kube-dns` | Whether cluster DNS is running |

## 1. Read the Status Code

Start with `dig`: Java's `UnknownHostException` looks the same for every cause.

```bash
dig api.bankpartner.example
```

Look at the `status:` field in the header and the query time at the bottom. (If the image lacks `dig`, `nslookup` works too but shows less detail.)

- `NXDOMAIN`: check the spelling, the zone, and whether the record was deleted or never published.
- `NOERROR` with no answer section: the name exists but has no record of that type, for example an AAAA lookup for an IPv4-only host.
- `SERVFAIL`: the resolver tried and failed. Common causes are an unreachable upstream, a broken delegation, or a DNSSEC validation failure. Retry with `dig +cd` (checking disabled); if that works, DNSSEC is the suspect. Newer resolvers may also return an [Extended DNS Error](https://www.rfc-editor.org/rfc/rfc8914) with a reason, which `dig` prints as `EDE`.
- `connection timed out; no servers could be reached`: a network problem between you and the resolver.

## 2. Compare Resolvers

Query the resolver from `/etc/resolv.conf`, then a different one:

```bash
cat /etc/resolv.conf
dig @10.96.0.10 api.bankpartner.example
dig @1.1.1.1 api.bankpartner.example
```

If a public resolver answers and yours doesn't, the fault is on your side: CoreDNS, its upstream, or a firewall. If both fail, the problem is with the domain itself.

Be careful with **split-horizon** names. `ledger.corp.internal` lives in a private zone, so a public resolver *should* return NXDOMAIN for it. Private zones (for example in a cloud VPC) only answer for clients attached to that network. A pod in a new cluster or VPC that isn't associated with the zone, or a CoreDNS without a forwarding rule for `corp.internal`, gets NXDOMAIN even though the record exists.

## 3. Check the Search Path and ndots

Inside a pod, `/etc/resolv.conf` usually looks like this (illustrative):

```text
search payroll.svc.cluster.local svc.cluster.local cluster.local
nameserver 10.96.0.10
options ndots:5
```

`ndots:5` means any name with fewer than five dots is tried with each search domain *before* being tried as-is. `api.bankpartner.example` has two dots, so the resolver first asks for `api.bankpartner.example.payroll.svc.cluster.local`, then the next suffix, and so on. Each attempt usually goes out for both A and AAAA records, so one lookup becomes eight or more queries, most of them NXDOMAIN. Under load this amplification can overload CoreDNS or its upstream.

Short names depend on the search list in the other direction: `tax-rates` only resolves from the `payroll` namespace. From another namespace you need `tax-rates.payroll`.

Two fixes for external names:

```yaml
# Option 1: lower ndots for this workload
spec:
  dnsConfig:
    options:
      - name: ndots
        value: "2"
```

Option 2 is to configure the client with a fully qualified name ending in a dot, `api.bankpartner.example.`, which skips the search list. Check that your HTTP client and TLS hostname verification accept it first.

## 4. Inspect CoreDNS

Follow the Kubernetes [DNS debugging guide](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/):

```bash
kubectl -n kube-system get pods -l k8s-app=kube-dns
kubectl -n kube-system logs -l k8s-app=kube-dns --tail=100
kubectl -n kube-system get configmap coredns -o yaml
```

Look for restarts, upstream `i/o timeout` errors from the `forward` plugin, and CPU throttling. Temporarily adding the `log` plugin to the Corefile shows every query and quickly reveals search-path amplification.

## 5. Look for Dropped UDP Packets

If lookups *sometimes* take about five seconds and then succeed, the first packet was probably lost and the resolver retried after its timeout (five seconds by default, per [resolv.conf(5)](https://man7.org/linux/man-pages/man5/resolv.conf.5.html)). On Kubernetes nodes, DNS traffic passes through NAT and connection tracking. A full conntrack table or races between the parallel A and AAAA queries can drop packets.

```bash
# On the node
conntrack -S
sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

[NodeLocal DNSCache](https://kubernetes.io/docs/tasks/administer-cluster/nodelocaldns/) runs a cache on each node and avoids most of that connection tracking. The glibc `single-request-reopen` option is another targeted workaround for the A/AAAA case.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Record missing or misspelled | `NXDOMAIN` from every resolver | Fix the record or the configured hostname |
| Private zone not reachable | Works from one network, NXDOMAIN from another | Associate the zone, or add a CoreDNS forward block |
| Upstream or DNSSEC failure | `SERVFAIL`; `dig +cd` succeeds | Fix upstream reachability or the zone's DNSSEC |
| Search-path amplification | Many NXDOMAIN queries per lookup in CoreDNS logs | Lower `ndots` or use FQDNs with a trailing dot |
| Dropped UDP | Intermittent ~5 s delays; conntrack near max | NodeLocal DNSCache, raise conntrack limits |
| Stale cache | New record works on `dig @authoritative` only | Wait out the TTL, flush caches, restart long-lived clients |

Caches exist at many layers: CoreDNS's [cache plugin](https://coredns.io/plugins/cache/), node resolvers, and the application. The JVM, for example, caches lookups according to its `networkaddress.cache.ttl` security property. Lower a record's TTL well before a planned migration, not during it.

## Verify the Fix

Run the original lookup from inside an affected pod several times in a loop and check that every answer is `NOERROR` with a low query time. Then confirm the application error stops and CoreDNS query and error rates return to normal.

## Prevent It Next Time

- Scrape CoreDNS metrics and alert on SERVFAIL rate, request latency and restarts.
- Run a synthetic lookup of one internal and one external name from inside the cluster.
- Set `ndots` deliberately for workloads that mostly call external hosts.
- Scale CoreDNS with the cluster, and consider NodeLocal DNSCache for busy nodes.

**Related:** [DNS Resolution](/handbook/concepts/dns-resolution/) · [Networking Cheat Sheet](/handbook/cheat-sheets/networking/) · [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/) · [TLS Certificate Errors](/handbook/recipes/tls-certificate-errors/) · [Load Balancer 502/504](/handbook/recipes/load-balancer-502-504/)

[Kubernetes: Debugging DNS resolution](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/) · [Linux: resolv.conf(5)](https://man7.org/linux/man-pages/man5/resolv.conf.5.html) · [CoreDNS: cache plugin](https://coredns.io/plugins/cache/)
