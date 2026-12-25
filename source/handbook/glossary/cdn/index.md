---
title: CDN
expansion: Content Delivery Network
layout: sheet
area: Networking
technologies: [CDN, HTTP Caching, Networking, Edge]
updated: 2026-12-25
description: Learn how a CDN caches content at edge locations close to users and what controls the cache.
---

**Content Delivery Network (CDN)** is a geographically distributed set of servers that caches and serves content from locations close to users, so requests don't all travel to your origin.

When a user requests a file, [DNS](/handbook/concepts/dns-resolution/) or anycast routing sends them to a nearby **edge** location. If the edge has a fresh copy (a cache hit), it answers directly. If not (a miss), it fetches the object from your **origin**, such as a web server or object storage bucket, stores it and returns it. Shorter round trips lower latency, and every hit is a request your origin never sees.

What gets cached, and for how long, is mostly decided by standard [HTTP caching](https://www.rfc-editor.org/rfc/rfc9111) headers. `Cache-Control: public, max-age=86400` lets shared caches keep a response for a day; `private` or `no-store` keeps it out. The **cache key**, usually the host and path plus selected query parameters or headers, decides which requests share an entry. Getting the key wrong either fragments the cache or, worse, serves one user's response to another.

Modern CDNs also terminate TLS, absorb traffic spikes and DDoS attacks, and can run small functions at the edge. They work best for static or public content; personalized responses need care.

## Example

A thermostat maker publishes firmware files that thousands of devices download after each release. Each file name includes the version, so its content never changes:

```http
GET /firmware/t300-4.12.0.bin HTTP/1.1
Host: downloads.example-thermo.com

HTTP/1.1 200 OK
Cache-Control: public, max-age=31536000, immutable
Content-Type: application/octet-stream
```

The edges can keep each file for a year. A new release gets a new URL instead of a cache purge, so devices never receive a stale image.

## Related

- [Caching Best Practices](/handbook/best-practices/caching/)
- [Networking Cheat Sheet](/handbook/cheat-sheets/networking/)
- [DNS Resolution](/handbook/concepts/dns-resolution/)
- [MDN: CDN](https://developer.mozilla.org/en-US/docs/Glossary/CDN)
