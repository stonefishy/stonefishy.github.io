---
title: DNS Resolution
layout: sheet
area: Networking
technologies: [Networking, DNS]
updated: 2026-12-25
diagram: dns
diagramAlt: A stub resolver asks a recursive resolver, which walks from the root to the .org TLD to the authoritative server and caches each answer for its TTL.
diagramSection: How It Works
description: Learn how a hostname becomes an IP address, from the stub resolver through recursive, root, TLD and authoritative servers, and how caching, TTLs and CNAME chains affect changes and failures.
---

You moved a website to a CDN an hour ago. Your laptop shows the new site, a colleague's phone still shows the old one, and a monitoring probe reports `NXDOMAIN`. Nothing is broken; each client is getting a different, perfectly valid, cached DNS answer.

Let's follow a lookup from start to finish. Our running example is a charity that moves its donation page, `donate.example.org`, from a single web server to a CDN.

## Key Points

- DNS resolution turns a name into records by asking a chain of servers: **stub resolver → recursive resolver → root → TLD → authoritative**.
- Every answer carries a **TTL**, and resolvers cache it for that long. Changes take effect only as old cache entries expire.
- "No such name" is cached too (**negative caching**), so querying a record before you create it can delay its visibility.
- A **CNAME** makes one name an alias of another; the resolver follows the chain, and each link has its own TTL.
- Most DNS incidents come from stale caches, wrong delegation, or a CNAME where it isn't allowed.

## What Is DNS Resolution?

The Domain Name System is a distributed, hierarchical database that maps names to resource records, defined in [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034) and [RFC 1035](https://www.rfc-editor.org/rfc/rfc1035) in 1987. Resolution is the process of finding the records for a name and type, such as the `A` record for `donate.example.org`.

No single server knows every name. Each zone, such as `example.org`, is served by its own authoritative servers, and parent zones delegate to children with `NS` records. Resolution walks them from the root down.

## Why Do We Need It?

People and configuration use names; networks route IP addresses. DNS lets the charity repoint `donate.example.org` without updating every link to it.

It also shapes change: the TTLs you set before the CDN migration decide how long the old server keeps getting traffic afterwards.

## How It Works

The diagram above shows the parts involved in one uncached lookup.

### The Resolvers

- **Stub resolver**: a small library in the operating system. It doesn't walk the tree; it sends one recursive query to a configured resolver and waits.
- **Recursive resolver**: run by your ISP, company network or a public service. It does the real work, follows referrals, and caches everything it learns.

### The Servers

1. The recursive resolver asks a **root server** for `donate.example.org`. The root doesn't know the answer but refers it to the `org` servers. The root zone is served by 13 named server identities (`a` to `m.root-servers.net`), each run as many anycast instances.
2. A **TLD server** for `org` refers it to the `NS` records for `example.org`.
3. The **authoritative server** for `example.org` returns the actual answer.

The resolver caches each referral, so later lookups under `.org` skip the root.

### Common Record Types

| Type | Holds | Example use |
| --- | --- | --- |
| `A` / `AAAA` | IPv4 / IPv6 address | Web server address |
| `CNAME` | Alias to another name | Point to a CDN hostname |
| `NS` | Authoritative servers for a zone | Delegation |
| `SOA` | Zone metadata, negative-cache TTL | Zone apex |
| `TXT` | Free text | Domain verification, SPF |
| `CAA` | Allowed certificate authorities | Restricting issuance |

### Caching and TTL

Every record has a TTL in seconds. A resolver that cached `donate.example.org A 203.0.113.10` with a TTL of 86400 may keep returning it for up to a day after you change it. The usual migration step is to lower the TTL to a few minutes, wait at least one old TTL, make the change, and raise the TTL again afterwards.

### Negative Caching

When a name doesn't exist, the authoritative server returns `NXDOMAIN` with the zone's `SOA` record. Per [RFC 2308](https://www.rfc-editor.org/rfc/rfc2308), resolvers cache that negative answer for the lower of the SOA record's TTL and its `MINIMUM` field. If a monitoring probe asked for `donate.example.org` before the record existed, it may keep seeing `NXDOMAIN` for that long.

### CNAME Chains

For the CDN, the charity points `donate.example.org` to `example-org.cdn.example.net` with a CNAME. The resolver follows the alias, possibly through several CDN names, and returns the whole chain plus the final addresses. A name with a CNAME can't have other records, so you can't put a CNAME at the zone apex (`example.org`), which needs `SOA` and `NS`. Providers offer non-standard ALIAS or "CNAME flattening" features instead.

## Example

`dig +trace` performs the walk itself instead of asking a resolver to recurse, so you see each referral:

```bash
dig +trace donate.example.org
```

Illustrative, trimmed output (our charity's records are fictional):

```text
.                     518400  IN  NS     a.root-servers.net.
;; Received 239 bytes from 127.0.0.53#53(127.0.0.53) in 3 ms

org.                  172800  IN  NS     a0.org.afilias-nst.info.
;; Received 781 bytes from 198.41.0.4#53(a.root-servers.net) in 18 ms

example.org.          86400   IN  NS     ns1.dns-host.example.
;; Received 412 bytes from 199.19.56.1#53(a0.org.afilias-nst.info) in 27 ms

donate.example.org.   300     IN  CNAME  example-org.cdn.example.net.
;; Received 96 bytes from 192.0.2.53#53(ns1.dns-host.example) in 22 ms
```

The root refers to `org`, `org` refers to the charity's DNS host, and that server returns the CNAME.

To see caching and a real CNAME chain, this standard-library Python 3 script sends a raw query to a public recursive resolver and prints the answer and authority records. Save it as `dns_lookup.py` and run `python dns_lookup.py`. It needs outbound UDP port 53.

```python
import random
import socket
import struct
import sys

RCODES = {0: "NOERROR", 2: "SERVFAIL", 3: "NXDOMAIN"}
TYPES = {1: "A", 5: "CNAME", 6: "SOA"}


def read_name(msg, pos):
    labels = []
    while msg[pos]:
        if msg[pos] >= 0xC0:  # compression pointer to an earlier name
            pointer = struct.unpack("!H", msg[pos:pos + 2])[0] & 0x3FFF
            return ".".join(labels + [read_name(msg, pointer)[0]]), pos + 2
        labels.append(msg[pos + 1:pos + 1 + msg[pos]].decode())
        pos += 1 + msg[pos]
    return ".".join(labels), pos + 1


def lookup(name, server="1.1.1.1"):
    qname = b"".join(bytes([len(p)]) + p.encode() for p in name.split(".")) + b"\0"
    query = struct.pack("!HHHHHH", random.getrandbits(16), 0x0100, 1, 0, 0, 0)  # RD=1
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(3)
        sock.sendto(query + qname + struct.pack("!HH", 1, 1), (server, 53))  # type A, class IN
        msg = sock.recv(4096)
    flags, _, ancount, nscount = struct.unpack("!HHHH", msg[2:10])
    print(f"{name}: {RCODES.get(flags & 0xF, flags & 0xF)}")
    pos = read_name(msg, 12)[1] + 4
    for _ in range(ancount + nscount):
        owner, pos = read_name(msg, pos)
        rtype, _, ttl, rdlen = struct.unpack("!HHIH", msg[pos:pos + 10])
        pos += 10
        if rtype == 1:
            data = socket.inet_ntoa(msg[pos:pos + 4])
        else:
            data = read_name(msg, pos)[0]
        print(f"  {owner:<32} TTL {ttl:>6}  {TYPES.get(rtype, rtype):<5} {data}")
        pos += rdlen


for name in sys.argv[1:] or ["www.python.org", "no-such-host.python.org"]:
    lookup(name)
```

Output captured on 25 December 2026 (addresses and remaining TTLs will differ):

```text
www.python.org: NOERROR
  www.python.org                   TTL 604779  CNAME dualstack.python.map.fastly.net
  dualstack.python.map.fastly.net  TTL     39  A     151.101.0.223
  dualstack.python.map.fastly.net  TTL     39  A     151.101.64.223
  dualstack.python.map.fastly.net  TTL     39  A     151.101.128.223
  dualstack.python.map.fastly.net  TTL     39  A     151.101.192.223
no-such-host.python.org: NXDOMAIN
  python.org                       TTL    900  SOA   ns-2046.awsdns-63.co.uk
```

The first lookup has the same shape as our charity's: a long-lived CNAME to a CDN name whose short-TTL `A` records let the CDN shift traffic quickly. The TTLs shown are what's left in the resolver's cache. The second lookup shows negative caching: `NXDOMAIN` plus the `SOA` record that limits how long the "no" is cached.

## When to Use It

You don't choose whether to use DNS, but you do choose how to operate it. Reach for these checks when a name behaves differently for different clients:

| Symptom | Likely cause | Check |
| --- | --- | --- |
| Old IP for some users | Cached record, long TTL | TTL on the old record |
| `NXDOMAIN` for a new name | Negative cache | SOA TTL and `MINIMUM` |
| `SERVFAIL` | Broken delegation or DNSSEC failure | `dig +trace`, `dig +cd` |
| Works on one network only | Split-horizon DNS or a different resolver | Query several resolvers |
| Short names fail in containers | Search domains and `ndots` | `/etc/resolv.conf` |

Pitfalls to avoid:

- **Changing a record with a one-day TTL** and expecting instant cutover.
- **Putting a CNAME at the apex** or next to other records.
- **Testing a name before creating it**, which seeds negative caches.
- **Hard-coding resolved IPs** in long-running clients that never re-resolve.

## Summary

DNS resolution is a walk down a delegation tree, done by a recursive resolver on behalf of a stub, with every answer cached for its TTL. Positive answers, negative answers and every CNAME link age independently.

For the charity's migration: lower the TTL a day ahead, create the CNAME before anyone probes it, keep the apex on an `A` or ALIAS record, and verify with `dig +trace` from more than one network.

**Related:** [TCP Handshake](/handbook/concepts/tcp-handshake/) · [TLS Handshake](/handbook/concepts/tls-handshake/) · [Networking Cheat Sheet](/handbook/cheat-sheets/networking/) · [Caching Best Practices](/handbook/best-practices/caching/) · [System Design Cheat Sheet](/handbook/cheat-sheets/system-design/)

[RFC 1034: Domain Concepts](https://www.rfc-editor.org/rfc/rfc1034) · [RFC 1035: Implementation](https://www.rfc-editor.org/rfc/rfc1035) · [RFC 2308: Negative Caching](https://www.rfc-editor.org/rfc/rfc2308) · [RFC 9499: DNS Terminology](https://www.rfc-editor.org/rfc/rfc9499)
