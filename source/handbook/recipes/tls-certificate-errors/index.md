---
title: TLS Certificate Errors
layout: sheet
area: Security
technologies: [TLS, OpenSSL, Java, curl]
flow: ['Reproduce with curl', 'Inspect the chain', 'Match the error class', 'Fix and monitor']
updated: 2026-12-25
description: Diagnose expired, mismatched, incomplete and untrusted TLS certificates with openssl, curl and keytool, then automate renewal.
---

Every build in the CI pipeline fails at the same step. The Gradle job that downloads dependencies from the internal artifact repository prints `PKIX path building failed: unable to find valid certification path to requested target`, while a `curl` on a developer laptop says `SSL certificate problem: unable to get local issuer certificate`. The repository at `artifacts.build.example` hasn't changed. What has?

Certificate errors look alike but come from a small set of causes. Let's identify which one we have, using the exact certificate the server presents.

## Key Points

- Reproduce with `curl -v` and `openssl s_client` from the **failing** machine; a browser may hide chain problems by fetching missing intermediates itself.
- Most failures fall into five classes: expired, wrong hostname, incomplete chain, untrusted issuer, or a client clock that's wrong.
- Always send SNI (`-servername`), or you may be looking at a different certificate than the client sees.
- Java uses its own truststore, not the operating system's, so `curl` can succeed where the JVM fails.
- Public certificate lifetimes are getting shorter, so manual renewal is no longer a realistic plan.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Client view | `curl -v https://artifacts.build.example/` | The exact verification error |
| Served chain | `openssl s_client -connect artifacts.build.example:443 -servername artifacts.build.example -showcerts` | Every certificate the server sends, plus the verify result |
| Leaf details | `openssl x509 -noout -dates -subject -issuer -ext subjectAltName` | Validity dates and the names it covers |
| Client clock | `date -u` | Whether "expired" or "not yet valid" is really a clock problem |
| Java trust | `keytool -list -cacerts` | Whether the JVM trusts the issuing CA |

## 1. Reproduce with curl

```bash
curl -v https://artifacts.build.example/ -o /dev/null
```

The interesting lines are the TLS handshake and the final error. Typical messages map to causes like this:

- `certificate has expired`: expiry or clock skew.
- `no alternative certificate subject name matches target host name`: hostname mismatch.
- `unable to get local issuer certificate`: incomplete chain or untrusted issuer.
- `self-signed certificate in certificate chain`: often a corporate proxy re-signing traffic.

## 2. Inspect the Served Chain

```bash
openssl s_client -connect artifacts.build.example:443 \
  -servername artifacts.build.example -showcerts </dev/null
```

Look at the `Certificate chain` section. Each entry shows `s:` (subject) and `i:` (issuer). A healthy chain has the leaf first, then intermediates, each issued by the next. At the end, `Verify return code: 0 (ok)` means OpenSSL trusts it. Common non-zero codes are `10 (certificate has expired)`, `20 (unable to get local issuer certificate)` and `21 (unable to verify the first certificate)`, which usually means the server sends only its leaf.

Save the leaf and read its details:

```bash
openssl s_client -connect artifacts.build.example:443 \
  -servername artifacts.build.example </dev/null 2>/dev/null \
  | openssl x509 -noout -dates -subject -issuer -ext subjectAltName
```

Check `notBefore`/`notAfter` against the current UTC time and check that the hostname appears in the Subject Alternative Name list. Clients match against the SAN, not the subject's common name.

Now repeat without `-servername`. If you get a different certificate, the server picks certificates by SNI, and any client or health check that doesn't send SNI gets the default one.

## 3. Match the Error Class

**Expired.** `notAfter` is in the past. Renew and reload the server; many servers keep the old certificate in memory until reloaded.

**Hostname mismatch.** The SAN lists `repo.build.example` but clients call `artifacts.build.example`. Reissue the certificate with every name clients use, or point clients at a covered name.

**Incomplete chain.** The server sends only the leaf. Browsers often cope; `curl`, Java and Go clients don't. Configure the server with the full chain file (leaf plus intermediates), not the leaf alone.

**Untrusted CA or corporate proxy.** The chain ends at an issuer the client doesn't trust: an internal CA, or a TLS-inspecting proxy that re-signs traffic. If the issuer in `s_client` is your proxy vendor rather than the real CA, that's the cause. Add the organisation's root to the client's trust store rather than disabling verification.

**Clock skew.** A build agent restored from an old snapshot thinks it's last year, so a fresh certificate is "not yet valid". Fix time synchronisation; don't touch the certificate.

## 4. Fix Java Trust

The JVM reads its own `cacerts` file. Check whether the issuing root is there:

```bash
keytool -list -cacerts -storepass changeit | grep -i build-root
```

`changeit` is the well-known default password of the JDK's bundled `cacerts`. Rather than editing the JDK's file, which a JDK upgrade replaces, create a separate truststore and point the JVM at it:

```bash
keytool -importcert -alias build-root -file build-root.pem \
  -keystore ci-truststore.p12 -storetype PKCS12 -storepass "$TRUSTSTORE_PASS" -noprompt
java -Djavax.net.ssl.trustStore=ci-truststore.p12 \
     -Djavax.net.ssl.trustStorePassword="$TRUSTSTORE_PASS" -jar app.jar
```

Note that a custom truststore *replaces* the default one for that JVM, so it must contain every CA the application needs, not just the new root.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Expired certificate | `notAfter` in the past; verify code 10 | Renew, then reload the server |
| Hostname mismatch | Name missing from `subjectAltName` | Reissue with all client-facing names |
| Incomplete chain | Only one certificate in `-showcerts`; code 21 | Serve the full chain file |
| Untrusted CA / proxy | Issuer is an internal CA or proxy; code 20 | Add the root to the client truststore |
| Clock skew | `date -u` is wrong; "not yet valid" | Fix NTP on the client |
| Wrong certificate via SNI | Result changes without `-servername` | Send SNI; fix the default certificate |

Never "fix" these with `curl -k` or a trust-all `TrustManager` in production code. That removes the protection TLS exists to provide.

## Verify the Fix

Run the `s_client` command again and expect `Verify return code: 0 (ok)`, the new `notAfter`, and the right SAN. Then rerun the failing Gradle job from a real build agent, not from your laptop.

## Prevent It Next Time

- Automate issuance and renewal with ACME or your internal PKI, and reload servers automatically after renewal.
- Plan for short lifetimes: Let's Encrypt has [announced a move from 90-day to 45-day certificates](https://letsencrypt.org/2025/12/02/from-90-to-45) by 2028, in line with the CA/Browser Forum requirements. A fixed 60-day renewal cron will stop working.
- Monitor expiry from outside, for example with `openssl x509 -checkend 1209600`, which fails when the certificate expires within 14 days.
- Add a CI check that the served chain verifies with a strict client such as `curl` or Java.
- Keep every host's clock synchronised and alert on drift.

**Related:** [TLS Handshake](/handbook/concepts/tls-handshake/) · [mTLS](/handbook/glossary/mtls/) · [Security Cheat Sheet](/handbook/cheat-sheets/security/) · [API Security](/handbook/best-practices/api-security/) · [DNS Resolution Failures](/handbook/recipes/dns-resolution-failures/)

[OpenSSL: s_client](https://docs.openssl.org/3.0/man1/openssl-s_client/) · [OpenSSL: x509](https://docs.openssl.org/3.0/man1/openssl-x509/) · [JDK: keytool](https://docs.oracle.com/en/java/javase/21/docs/specs/man/keytool.html) · [Let's Encrypt: 45-day certificates](https://letsencrypt.org/2025/12/02/from-90-to-45)
