---
title: mTLS
expansion: Mutual TLS
layout: sheet
area: Security
technologies: [TLS, mTLS, Certificates, Service Mesh]
updated: 2026-12-25
description: Learn how mTLS makes both sides of a TLS connection prove their identity with certificates.
---

**Mutual TLS (mTLS)** is TLS in which the client, not only the server, presents a certificate and proves it holds the matching private key.

In ordinary HTTPS, only the server authenticates. Your browser checks the server's certificate, but the server learns nothing about the client from the handshake; it relies on a password or a token sent later. With mTLS, the server sends a `CertificateRequest` during the [TLS handshake](/handbook/concepts/tls-handshake/), the client answers with its own certificate and signs the handshake with its key, and the server rejects the connection if that certificate doesn't chain to a CA it trusts. TLS 1.3 defines this in [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446).

You'll mostly meet mTLS between services, not between people and websites. It fits a [zero trust](/handbook/concepts/zero-trust/) network: being inside the VPC proves nothing, so each workload proves who it is on every connection. A [service mesh](/handbook/concepts/service-mesh/) usually automates the hard part, which is issuing short-lived certificates and rotating them before they expire.

mTLS answers "which workload is calling?", not "is it allowed to do this?". You still need authorization, for example a rule that only the payroll service may call the tax-filing API.

## Example

A payroll service calls an internal tax-filing API. With `curl`, the client side of mTLS looks like this:

```bash
curl https://tax-filing.internal:8443/v1/filings \
  --cacert internal-ca.pem \
  --cert payroll-client.pem \
  --key payroll-client.key
```

`--cacert` lets the client verify the server, and `--cert`/`--key` let the server verify the client. Leave out `--cert` and a server that requires client certificates ends the handshake with an error before any HTTP request is sent.

## Related

- [TLS Handshake](/handbook/concepts/tls-handshake/)
- [Zero Trust](/handbook/concepts/zero-trust/)
- [Service Mesh](/handbook/concepts/service-mesh/)
- [TLS Certificate Errors](/handbook/recipes/tls-certificate-errors/)
- [RFC 8446: TLS 1.3](https://www.rfc-editor.org/rfc/rfc8446)
