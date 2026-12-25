---
title: Zero Trust
layout: sheet
area: Security
technologies: [Security, Networking, Kubernetes]
updated: 2026-12-25
diagram: zerotrust
diagramAlt: A lawyer's laptop reaches the case files only through an enforcement proxy that asks a policy decision point about identity and device posture on every request, then forwards over mTLS.
diagramSection: How It Works
description: Learn what zero trust means according to NIST SP 800-207, how policy decision and enforcement points evaluate each request, and how to migrate from a VPN-based perimeter step by step.
---

A laptop on the office Wi-Fi is quietly infected. Because it's "inside", it can reach the file server, the HR database and the build machines. The firewall at the edge never saw anything unusual, because the attack never crossed the edge.

That's the weakness zero trust addresses. Let's look at what it means, using a law firm as the running example: lawyers open confidential case files from the office, from home and from courthouses, and the firm wants every one of those requests checked the same way.

## Key Points

- **Zero trust** removes implicit trust based on network location. Being on the office LAN or VPN grants nothing by itself.
- Every request is evaluated on **identity, device posture and context**, at the time of the request, against the specific resource.
- A **policy decision point (PDP)** decides; a **policy enforcement point (PEP)** in front of the resource enforces.
- **Microsegmentation** and **mutual TLS** extend the same idea to service-to-service traffic.
- It's a migration, not a product: move one application at a time behind an identity-aware proxy and shrink the VPN.

## What Is Zero Trust?

[NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) (August 2020) defines zero trust as "an evolving set of cybersecurity paradigms that move defenses from static, network-based perimeters to focus on users, assets, and resources." It assumes there is no implicit trust granted to assets or user accounts based solely on their physical or network location, or on asset ownership.

A zero trust architecture applies those principles to real systems. The idea was popularised earlier by Google's [BeyondCorp](https://www.usenix.org/publications/login/dec14/ward) work, which moved employee access from a privileged corporate network to per-request checks of user and device.

The problem it solves is the "castle and moat" model, where the perimeter is the main control and everything inside is trusted. Once an attacker or a compromised device is inside, it can move laterally with few obstacles.

## Why Do We Need It?

The perimeter has dissolved. Our lawyers work from anywhere, the document system runs partly in the cloud, and contractors need access to a single matter for a few weeks. A VPN answers only one question, "can you join the network?", and then lets the connection reach far more than the user needs.

Zero trust asks a narrower question on every request: should *this* user, on *this* device, in *this* situation, perform *this* action on *this* resource? That gives least privilege, limits the blast radius of a stolen password or an infected laptop, and produces an audit trail of decisions.

## How It Works

The diagram above shows the core flow. The lawyer's laptop never talks to the case-file service directly.

### Policy Decision and Enforcement Points

NIST describes three logical components:

- The **policy engine** makes the access decision using policy and input signals.
- The **policy administrator** carries out the decision, for example by issuing a short-lived session or credential. Together, these two form the **policy decision point**.
- The **policy enforcement point** sits in the data path, such as a reverse proxy, gateway or sidecar. It allows, blocks and terminates connections as instructed.

### Signals per Request

| Signal | Examples |
| --- | --- |
| Identity | SSO user, group membership, MFA strength |
| Device posture | Managed by the firm, disk encrypted, OS patched, EDR running |
| Context | Time, geolocation, unusual behaviour, risk score |
| Resource | Sensitivity of the matter, requested action |

The network location is logged but isn't a reason to grant access. A request from the office LAN with an unmanaged laptop is denied just like the same request from a café.

### Identity-Aware Proxy vs VPN

| | VPN | Identity-aware proxy |
| --- | --- | --- |
| Grants | Network reach to a subnet | Access to one application |
| Checked | Once, at connect | Every request or session |
| Device posture | Often only at connect | Part of each decision |
| Lateral movement | Easy once connected | Limited to allowed apps |

### Microsegmentation and mTLS

Zero trust applies between services too. Microsegmentation replaces flat internal networks with fine-grained rules, such as "only the search indexer may call the case-file API". Mutual TLS gives each workload a cryptographic identity, so the case-file service can verify *which* service is calling, not just which IP address. In Kubernetes, a [service mesh](/handbook/concepts/service-mesh/) commonly issues those workload certificates and enforces the rules.

## Example

This Python 3 script is a toy policy decision point for the law firm. It uses only the standard library. Save it as `zt.py` and run `python zt.py`.

```python
from dataclasses import dataclass


@dataclass
class Request:
    user: str
    groups: set
    mfa: bool
    device_managed: bool
    disk_encrypted: bool
    network: str          # logged, but never used to grant access
    resource: str
    action: str


POLICY = {
    # resource: (group allowed, actions, needs a healthy managed device)
    "case-files/merger-2027": ("merger-team", {"read", "edit"}, True),
    "billing/timesheets": ("all-staff", {"read", "edit"}, False),
}


def decide(req):
    """Policy decision point: evaluate every request on its own merits."""
    rule = POLICY.get(req.resource)
    if rule is None:
        return "deny: unknown resource"
    group, actions, needs_device = rule
    if not req.mfa:
        return "deny: step-up MFA required"
    if group not in req.groups or req.action not in actions:
        return "deny: not entitled"
    if needs_device and not (req.device_managed and req.disk_encrypted):
        return "deny: device posture"
    return "allow"


requests = [
    Request("priya", {"all-staff", "merger-team"}, True, True, True, "home-wifi",
            "case-files/merger-2027", "edit"),
    Request("priya", {"all-staff", "merger-team"}, True, False, False, "office-lan",
            "case-files/merger-2027", "read"),
    Request("tomas", {"all-staff"}, True, True, True, "office-lan",
            "case-files/merger-2027", "read"),
    Request("tomas", {"all-staff"}, False, True, True, "office-lan",
            "billing/timesheets", "edit"),
]
for r in requests:
    print(f"{r.user:<6} {r.network:<10} {r.action:<4} {r.resource:<24} -> {decide(r)}")
```

Output:

```text
priya  home-wifi  edit case-files/merger-2027   -> allow
priya  office-lan read case-files/merger-2027   -> deny: device posture
tomas  office-lan read case-files/merger-2027   -> deny: not entitled
tomas  office-lan edit billing/timesheets       -> deny: step-up MFA required
```

Notice the second line. Priya is entitled and on the office LAN, but she's using an unmanaged, unencrypted laptop, so she's denied. The first line shows the reverse: home Wi-Fi is fine when identity and device check out. In a real deployment, an identity-aware proxy would call a decision like this, and an identity provider and device-management system would supply the signals.

## When to Use It

Zero trust fits organisations with remote or hybrid staff, cloud and SaaS applications, contractors, or sensitive data where lateral movement is the main worry. It's less urgent for a small, isolated system with no remote access, although strong identity and MFA still pay off.

A practical migration path:

1. **Inventory** users, devices, applications and data flows, and rank resources by sensitivity.
2. **Strengthen identity**: single sign-on and phishing-resistant MFA for everyone.
3. **Track devices**: enrol managed devices and report their posture.
4. **Put one application behind an identity-aware proxy**, starting with a high-value, web-based one such as the case files.
5. **Write and test policies** in a monitor-only mode, then enforce.
6. **Segment services** and add mTLS between them.
7. **Shrink the VPN** to the systems that can't move yet, and retire it over time.

Pitfalls to watch for:

- **Buying "zero trust" as a single product** without changing how access is decided.
- **Checking only at login** and then issuing long-lived sessions.
- **Leaving a flat network behind the proxy**, so a compromised service can still reach everything.
- **Ignoring user experience**; constant prompts push people towards workarounds.

The [CISA Zero Trust Maturity Model](https://www.cisa.gov/zero-trust-maturity-model) offers a staged view across identity, devices, networks, applications and workloads, and data, which helps you plan this incrementally.

## Summary

Zero trust replaces "inside means trusted" with an explicit decision for every request, based on identity, device posture and context, enforced as close to the resource as possible. Services prove their identity to each other with mTLS, and segments limit what any single compromise can reach.

For the law firm, that means case files behind an identity-aware proxy, decisions that check the laptop as well as the lawyer, and a VPN that gets smaller every quarter.

**Related:** [OAuth 2.0 vs OIDC](/handbook/concepts/oauth2-vs-oidc/) · [JWT](/handbook/concepts/jwt/) · [TLS Handshake](/handbook/concepts/tls-handshake/) · [Service Mesh](/handbook/concepts/service-mesh/) · [API Security](/handbook/best-practices/api-security/) · [Security Cheat Sheet](/handbook/cheat-sheets/security/)

[NIST SP 800-207: Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final) · [Ward and Beyer: BeyondCorp (2014)](https://www.usenix.org/publications/login/dec14/ward) · [CISA: Zero Trust Maturity Model](https://www.cisa.gov/zero-trust-maturity-model)
