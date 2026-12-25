---
title: Networking
layout: sheet
technologies: [Networking, HTTP, TCP/IP]
area: Networking
updated: 2026-12-25
description: Review network layers, IP addressing, TCP and UDP, HTTP versions, TLS and DNS, with the commands for debugging each and the pairs that are easy to confuse.
---

What actually happens between typing a URL and seeing the page? Why does HTTP/3 run over UDP? This sheet explains each networking concept in one line, gives the command to inspect it, and collects the pairs that are easy to mix up.

## Network Layers

| OSI layer | TCP/IP layer | What it does | Examples |
| --- | --- | --- | --- |
| 7 Application | Application | Protocols that applications speak. | HTTP, DNS, SMTP, SSH, gRPC |
| 6 Presentation | Application | Encoding, compression and encryption. | TLS, JSON, UTF-8 |
| 5 Session | Application | Opening and managing sessions. | TLS sessions, RPC sessions |
| 4 Transport | Transport | End-to-end delivery between processes, using ports. | TCP, UDP, QUIC |
| 3 Network | Internet | Addressing and routing between networks. | IP, ICMP, routers |
| 2 Data link | Link | Delivery within one local network, using MAC addresses. | Ethernet, Wi-Fi, ARP, switches |
| 1 Physical | Link | Bits on a medium. | Cables, radio, fibre |

Each layer wraps the one above it: an HTTP message goes inside a TCP segment, inside an IP packet, inside an Ethernet frame.

## IP Addressing

| Concept | What it is | Key points |
| --- | --- | --- |
| IPv4 address | 32-bit address such as `203.0.113.10`. | About 4.3 billion addresses; exhausted, hence NAT. |
| IPv6 address | 128-bit address such as `2001:db8::1`. | Huge address space; no NAT needed. |
| CIDR | Address plus prefix length, such as `10.0.0.0/16`. | `/16` = 65,536 addresses, `/24` = 256, `/32` = one address. |
| Private ranges | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` (RFC 1918). | Not routed on the internet. Avoid overlaps between VPCs you may connect. |
| Loopback | `127.0.0.1` and `::1`. | Traffic never leaves the host. |
| NAT | Rewrites private source addresses to a public one. | Lets many hosts share one public IP; inbound connections need port forwarding. |
| Default gateway | The router a host sends traffic to for other networks. | |
| Subnet | A range of addresses on one network segment. | Cloud providers reserve a few addresses in each subnet. |
| Port | 16-bit number identifying a process: 0–65535. | Well-known: 22 SSH, 53 DNS, 80 HTTP, 443 HTTPS, 5432 PostgreSQL, 6379 Redis. |
| MAC address | 48-bit hardware address on the local network. | ARP maps IPv4 addresses to MAC addresses. |
| DHCP | Hands out IP addresses, gateway and DNS servers automatically. | |
| ICMP | Control and error messages. | Used by `ping` and `traceroute`. |

## TCP and UDP

| Concept | What it is | Key points |
| --- | --- | --- |
| TCP | Connection-oriented, reliable, ordered byte stream. | Retransmits lost segments; used by HTTP/1.1, HTTP/2, databases. |
| UDP | Connectionless datagrams with no delivery guarantee. | Low overhead; used by DNS, video, games and QUIC. |
| Three-way handshake | `SYN`, `SYN-ACK`, `ACK`. | One round trip before data flows. See [TCP Three-Way Handshake](/handbook/concepts/tcp-handshake/). |
| Connection teardown | `FIN` and `ACK` in each direction. | The side that closes first enters `TIME_WAIT` for 2×MSL. |
| Sequence numbers and ACKs | Track every byte sent and received. | Detect loss, reorder segments. |
| Flow control | The receive window stops a sender overwhelming a receiver. | |
| Congestion control | Slow start and congestion avoidance adapt to the network. | Algorithms include CUBIC and BBR. |
| Head-of-line blocking | One lost packet delays everything behind it in the stream. | Why HTTP/2 over TCP still stalls on loss, and why QUIC exists. |
| Keep-alive and pooling | Reuse connections for many requests. | Saves handshakes; essential for latency. |
| QUIC | Transport over UDP with built-in TLS 1.3 and independent streams. | Faster setup and no TCP head-of-line blocking; survives IP changes. |

## HTTP

| Version | Key features |
| --- | --- |
| HTTP/1.1 | Text protocol, persistent connections, one request at a time per connection. Browsers open several connections per host. |
| HTTP/2 | Binary framing, many streams multiplexed on one TCP connection, header compression (HPACK). |
| HTTP/3 | HTTP over QUIC (UDP), header compression (QPACK), no transport-level head-of-line blocking. |

| Method | Purpose | Safe | Idempotent |
| --- | --- | --- | --- |
| `GET` | Read a resource. | Yes | Yes |
| `HEAD` | Headers only. | Yes | Yes |
| `POST` | Create or run a process. | No | No |
| `PUT` | Replace a resource. | No | Yes |
| `PATCH` | Partially update a resource. | No | Not necessarily |
| `DELETE` | Remove a resource. | No | Yes |
| `OPTIONS` | Ask what is allowed; used by CORS preflight. | Yes | Yes |

| Status class | Meaning | Common codes |
| --- | --- | --- |
| 1xx | Informational | 101 Switching Protocols (WebSocket upgrade) |
| 2xx | Success | 200 OK, 201 Created, 204 No Content |
| 3xx | Redirection | 301 Moved Permanently, 302 Found, 304 Not Modified, 307/308 keep the method |
| 4xx | Client error | 400 Bad Request, 401 Unauthorized (not authenticated), 403 Forbidden (not allowed), 404 Not Found, 409 Conflict, 429 Too Many Requests |
| 5xx | Server error | 500 Internal Server Error, 502 Bad Gateway, 503 Service Unavailable, 504 Gateway Timeout |

| Header | Purpose |
| --- | --- |
| `Cache-Control` | `max-age`, `no-store`, `no-cache` (revalidate), `public`, `private`. |
| `ETag` / `If-None-Match` | Conditional requests that return 304 when unchanged. |
| `Authorization` | Credentials such as `Bearer <token>`. |
| `Content-Type` / `Accept` | Format of the body; formats the client accepts. |
| `Set-Cookie` | Cookies with `HttpOnly`, `Secure`, `SameSite`. |
| `Access-Control-Allow-Origin` | CORS: which origins a browser may let read the response. |
| `X-Forwarded-For` / `Forwarded` | Original client IP behind proxies. |

## TLS and HTTPS

| Concept | What it is | Key points |
| --- | --- | --- |
| TLS | Encrypts and authenticates a connection. | Use TLS 1.2 or 1.3; older versions are deprecated. |
| TLS 1.3 handshake | Key exchange and server authentication in one round trip. | Resumption can send data with 0-RTT, at a replay risk. |
| Certificate | Binds a public key to a domain name, signed by a certificate authority. | Browsers verify the chain up to a trusted root and the hostname. |
| SNI | Client sends the hostname in the handshake. | Lets one IP serve certificates for many domains. |
| Symmetric vs asymmetric encryption | One shared key, or a public/private key pair. | Asymmetric crypto agrees on a key; symmetric crypto encrypts the data. |
| Forward secrecy | Ephemeral keys per session. | A stolen server key can't decrypt past traffic. |
| mTLS | Both client and server present certificates. | Service-to-service authentication in zero-trust networks and service meshes. |
| TLS termination | Decrypting at a load balancer or proxy. | Re-encrypt to backends when policy requires end-to-end encryption. |
| HSTS | Tells browsers to use HTTPS only for a domain. | Prevents downgrade attacks. |

## DNS

| Record | Purpose |
| --- | --- |
| `A` / `AAAA` | Name to IPv4 or IPv6 address. |
| `CNAME` | Alias to another name. Not allowed at the zone apex. |
| `ALIAS` / `ANAME` | Provider-specific apex alias, such as Route 53 alias records. |
| `MX` | Mail servers for the domain. |
| `TXT` | Text, such as SPF, DKIM or domain verification. |
| `NS` | Authoritative name servers for the zone. |
| `SOA` | Zone metadata and negative-caching TTL. |
| `SRV` | Service host and port. |
| `CAA` | Which certificate authorities may issue certificates. |
| `PTR` | Reverse lookup from IP to name. |

**Resolution:** the client asks a recursive resolver, which checks its cache, then asks a root server, the TLD servers (`.com`) and the domain's authoritative servers. Each answer is cached for its TTL, so lower TTLs before a migration.

## What Happens When You Open a URL

| Step | What happens |
| --- | --- |
| 1. Parse | The browser parses the URL and checks HSTS and its caches. |
| 2. DNS | Resolves the hostname to an IP address. |
| 3. Connect | TCP handshake (or QUIC) to port 443. |
| 4. TLS | Handshake, certificate validation and key agreement. |
| 5. Request | Sends an HTTP request with headers and cookies. |
| 6. Edge and server | CDN, load balancer, reverse proxy and application handle it. |
| 7. Response | Status, headers and body, possibly compressed. |
| 8. Render | The browser parses HTML, fetches CSS, JavaScript and images, then renders. |

## Debugging Commands

| Task | Command |
| --- | --- |
| Is the host reachable? | `ping example.com` |
| Which route do packets take? | `traceroute example.com` (Windows: `tracert`) |
| Resolve DNS | `dig example.com A +short` or `nslookup example.com` |
| Trace DNS delegation | `dig +trace example.com` |
| Inspect an HTTP exchange | `curl -v https://example.com` |
| Timing breakdown | `curl -o /dev/null -s -w "dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} total %{time_total}\n" https://example.com` |
| Check a TLS certificate | `openssl s_client -connect example.com:443 -servername example.com` |
| Is a port open? | `nc -zv example.com 443` |
| Listening sockets | `ss -tlnp` (Linux) or `netstat -ano` (Windows) |
| Capture packets | `sudo tcpdump -i any port 443` |
| Interfaces and routes | `ip addr` and `ip route` |

For step-by-step diagnosis, see the [DNS Resolution Failures](/handbook/recipes/dns-resolution-failures/), [TLS Certificate Errors](/handbook/recipes/tls-certificate-errors/) and [502 and 504 Errors From a Load Balancer](/handbook/recipes/load-balancer-502-504/) playbooks.

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| TCP / UDP | Reliable, ordered, connection-oriented; fast, connectionless, no guarantees. |
| HTTP/2 / HTTP/3 | Multiplexed over TCP; multiplexed over QUIC on UDP. |
| HTTP / HTTPS | Plain text; HTTP inside TLS. |
| 401 / 403 | Not authenticated; authenticated but not allowed. |
| 301 / 302 / 307 / 308 | Permanent; temporary; temporary keeping the method; permanent keeping the method. |
| 502 / 503 / 504 | Bad response from upstream; service unavailable or overloaded; upstream timed out. |
| `PUT` / `PATCH` | Replace the whole resource; change part of it. |
| `no-cache` / `no-store` | Cache but revalidate before use; never store. |
| Switch / router | Forwards frames within a network by MAC; routes packets between networks by IP. |
| Public / private IP | Routable on the internet; used inside private networks behind NAT. |
| NAT / proxy | Rewrites addresses at the network layer; terminates and re-creates connections at the application layer. |
| Forward / reverse proxy | Represents clients; represents servers. |
| DNS `A` / `CNAME` | Points to an IP; points to another name. |
| TLS / mTLS | Server proves its identity; both sides prove their identities. |
| Encryption / hashing / encoding | Reversible with a key; one-way; reversible with no secret (Base64). |
| Latency / bandwidth | How long one trip takes; how much data fits through per second. |
| WebSocket / SSE / long polling | Two-way persistent connection; one-way server push over HTTP; repeated held requests. |
| CORS / CSRF | Browser rule for reading cross-origin responses; attack that forges a user's requests. See the [Security cheat sheet](/handbook/cheat-sheets/security/). |
