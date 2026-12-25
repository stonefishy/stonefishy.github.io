---
title: TLS Handshake
layout: sheet
area: Security
technologies: [Security, Networking]
updated: 2026-12-25
diagram: tls
diagramAlt: In TLS 1.3 the client sends ClientHello with a key share, the server replies with ServerHello, certificate and Finished, and the client finishes and sends data.
diagramSection: How It Works
description: Learn what happens in a TLS 1.3 handshake, how the client validates the server's certificate chain, and what forward secrecy, SNI and 0-RTT resumption mean in practice.
---

A podcast app shows "Cannot establish a secure connection" when it refreshes a feed. The server is up, the port is open and `curl` without `-k` fails too. Somewhere between the TCP connection and the first HTTP byte, the TLS handshake went wrong.

Let's open up that handshake. Our running example is a podcast hosting service: listener apps fetch RSS feeds and audio from `feeds.podcasthost.example`, a name served by many shows from the same pool of servers.

## Key Points

- The TLS handshake agrees on a protocol version and cipher suite, authenticates the server with a certificate, and derives fresh session keys.
- TLS 1.3 does this in **one round trip**: the client sends a key share in its first message, and everything after ServerHello is encrypted.
- The client trusts the server only after validating the **certificate chain** to a trusted root and matching the hostname, then checking **CertificateVerify** and **Finished**.
- Ephemeral key exchange gives **forward secrecy**: stealing the server's private key later doesn't decrypt recorded sessions.
- **0-RTT** resumption saves a round trip but its early data can be **replayed**, so only send idempotent requests in it.

## What Is the TLS Handshake?

Transport Layer Security (TLS) is the protocol that gives a connection confidentiality, integrity and server authentication. HTTPS is HTTP over TLS. The handshake is the opening exchange in which the two sides negotiate parameters, authenticate, and derive the keys that protect the rest of the connection.

The current version is TLS 1.3, defined in [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446) (2018). It replaced TLS 1.2 ([RFC 5246](https://www.rfc-editor.org/rfc/rfc5246)), removing legacy options such as static RSA key exchange and reducing the full handshake from two round trips to one.

The problem it solves: the network between a listener's phone and our servers is untrusted. Without TLS, anyone on the path could read which episodes someone downloads or inject a modified feed.

## Why Do We Need It?

Encryption alone isn't enough. If the app encrypted traffic to whoever answered, an attacker in the middle could simply answer. The handshake binds the keys to an authenticated identity: the server proves it holds the private key for a certificate that a trusted authority issued for `feeds.podcasthost.example`.

Understanding the steps also helps you debug. "Handshake failure", "unknown CA", "hostname mismatch" and "protocol version" errors each point to a specific step.

## How It Works

TLS runs on top of an established [TCP connection](/handbook/concepts/tcp-handshake/). The diagram above shows the three flights of a full TLS 1.3 handshake.

### 1. ClientHello

The client sends its supported versions, cipher suites and signature algorithms, a random value, and a **key share**: an ephemeral Diffie-Hellman public key for a group it guesses the server supports, such as X25519. It also sends **Server Name Indication (SNI)**, the hostname it wants, so a server hosting many names can pick the right certificate. SNI is sent in the clear; the newer Encrypted Client Hello extension addresses that.

### 2. ServerHello and the Encrypted Server Flight

The server picks a version and cipher suite and returns its own key share in **ServerHello**. Both sides can now compute the same shared secret, so everything after this point is encrypted:

- **EncryptedExtensions**: other negotiated settings, such as the ALPN protocol (`h2`).
- **Certificate**: the server's certificate and intermediate certificates.
- **CertificateVerify**: a signature over the handshake transcript with the certificate's private key. This proves the server holds the key, not just a copy of the public certificate.
- **Finished**: a MAC over the whole transcript, so tampering with any earlier message is detected.

If the client guessed the wrong group, the server sends a HelloRetryRequest and the handshake costs an extra round trip.

### 3. Client Finished

The client validates the certificate chain, checks CertificateVerify and the server's Finished, then sends its own **Finished**. It can send application data, such as `GET /shows/42/feed.xml`, right after. That's one round trip before the first request.

### Certificate Chain Validation

The client builds a path from the server's leaf certificate through intermediates to a root in its trust store. It checks each signature, the validity dates, that the leaf's Subject Alternative Name matches the requested hostname, and that the key usage allows server authentication. Clients may also check revocation. A missing intermediate on the server is a common cause of "works in the browser, fails in the app", because some clients fetch or cache missing intermediates and others don't.

### Forward Secrecy

Because the shared secret comes from ephemeral key shares that are discarded after the handshake, an attacker who records traffic today and steals the server's private key next year still can't decrypt it. In TLS 1.2, static RSA key exchange encrypted the secret with the server's long-term key, so a key leak exposed every recorded session. TLS 1.3 removed it.

### Resumption and 0-RTT

After the handshake, the server can send a **NewSessionTicket**. On the next connection, the client presents it as a pre-shared key (PSK), usually combined with a fresh key share, and skips certificate validation.

With **0-RTT**, the client also sends early application data in its first flight, encrypted under a key derived from the PSK. It saves a round trip, but [RFC 8446 section 8](https://www.rfc-editor.org/rfc/rfc8446#section-8) warns that early data isn't protected against replay across connections and doesn't have forward secrecy. An attacker can resend a captured `POST /shows/42/episodes`. Allow 0-RTT only for idempotent requests, or disable it.

| | TLS 1.2 | TLS 1.3 |
| --- | --- | --- |
| Full handshake | 2 round trips | 1 round trip |
| Certificate | Sent in the clear | Encrypted |
| Key exchange | RSA or (EC)DHE | (EC)DHE or PSK only |
| Resumption | Session IDs or tickets | PSK, optional 0-RTT |

## Example

You can inspect a handshake with OpenSSL. `-servername` sets SNI and `-brief` prints a summary:

```bash
openssl s_client -connect feeds.podcasthost.example:443 \
  -servername feeds.podcasthost.example -tls1_3 -brief
```

Illustrative output (our hostname is fictional, and fields vary by OpenSSL version):

```text
CONNECTION ESTABLISHED
Protocol version: TLSv1.3
Ciphersuite: TLS_AES_256_GCM_SHA384
Peer certificate: CN = feeds.podcasthost.example
Hash used: SHA256
Signature type: ECDSA
Verification: OK
Server Temp Key: X25519, 253 bits
```

`Server Temp Key` is the ephemeral key share. Add `-showcerts` to print the chain the server sends.

The same check in Python 3, using only the standard library, is handy in CI. Save it as `tls_check.py`, then run `python tls_check.py www.python.org`:

```python
import socket
import ssl
import sys

host = sys.argv[1] if len(sys.argv) > 1 else "www.python.org"

context = ssl.create_default_context()          # system CA store, hostname checks on
context.minimum_version = ssl.TLSVersion.TLSv1_2

with socket.create_connection((host, 443), timeout=5) as raw:
    # server_hostname sets SNI and is the name the certificate must match
    with context.wrap_socket(raw, server_hostname=host) as tls:
        cert = tls.getpeercert()
        subject = dict(item[0] for item in cert["subject"])
        issuer = dict(item[0] for item in cert["issuer"])
        print("Protocol:", tls.version())
        print("Cipher:  ", tls.cipher()[0])
        print("Subject: ", subject.get("commonName"))
        print("Issuer:  ", issuer.get("organizationName"), "/", issuer.get("commonName"))
        print("Expires: ", cert["notAfter"])
```

Output captured on 25 December 2026 (yours will show the current certificate):

```text
Protocol: TLSv1.3
Cipher:   TLS_AES_128_GCM_SHA256
Subject:  www.python.org
Issuer:   GlobalSign nv-sa / GlobalSign Atlas R3 DV TLS CA 2025 Q4
Expires:  Feb 14 13:03:45 2027 GMT
```

Point it at `expired.badssl.com` and the handshake fails with `ssl.SSLCertVerificationError: ... certificate has expired`, because chain validation runs inside the handshake.

## When to Use It

Use TLS for every connection that crosses a network you don't fully control, which today means nearly all of them, including service-to-service traffic.

Configuration checklist:

| Setting | Recommendation |
| --- | --- |
| Versions | TLS 1.3, with TLS 1.2 only for clients that need it |
| Certificate | Serve the full chain, automate renewal |
| 0-RTT | Off, or limited to idempotent requests |
| Clients | Keep hostname verification on |

Common pitfalls:

- **Disabling verification** (`verify=False`, `-k`) to "fix" an error, which removes authentication entirely.
- **Missing intermediates**, which break some clients but not others.
- **Expired certificates** because renewal was manual.
- **Assuming SNI is private**; without ECH, observers can see the hostname.

## Summary

The TLS 1.3 handshake exchanges key shares in the first flight, authenticates the server with a validated certificate chain and a transcript signature, and confirms everything with Finished messages, all in one round trip. Ephemeral keys give forward secrecy.

For our podcast feeds, serve the full chain, prefer TLS 1.3, keep client verification on, and leave 0-RTT off unless the endpoints are idempotent.

**Related:** [TCP Handshake](/handbook/concepts/tcp-handshake/) · [DNS Resolution](/handbook/concepts/dns-resolution/) · [Zero Trust](/handbook/concepts/zero-trust/) · [Service Mesh](/handbook/concepts/service-mesh/) · [Security Cheat Sheet](/handbook/cheat-sheets/security/) · [Networking Cheat Sheet](/handbook/cheat-sheets/networking/)

[RFC 8446: TLS 1.3](https://www.rfc-editor.org/rfc/rfc8446) · [RFC 5246: TLS 1.2](https://www.rfc-editor.org/rfc/rfc5246) · [RFC 6066: TLS Extensions (SNI)](https://www.rfc-editor.org/rfc/rfc6066) · [OpenSSL s_client](https://docs.openssl.org/master/man1/openssl-s_client/)
