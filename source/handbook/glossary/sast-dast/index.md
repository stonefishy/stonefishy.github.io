---
title: SAST vs DAST
expansion: Static / Dynamic Application Security Testing
layout: sheet
area: Security
technologies: [SAST, DAST, Application Security, CI/CD]
updated: 2026-12-25
description: Learn how SAST checks source code and DAST probes a running application, and why you need both.
---

**Static Application Security Testing (SAST)** analyzes source code, bytecode or binaries for security flaws without running them; **Dynamic Application Security Testing (DAST)** attacks a running application from the outside to find flaws it exposes.

SAST is white-box. A tool parses your code and follows data from untrusted inputs to dangerous sinks, so it can point to the exact file and line where a request parameter reaches a SQL string. It runs early, on every pull request, and needs no deployed environment. Its weakness is context: it can't see configuration, the framework's runtime behaviour or how services are wired, so it reports false positives and misses deployment issues.

DAST is black-box. A scanner crawls a test deployment and sends crafted requests, such as injection payloads or requests without a session, and watches the responses. It finds problems that only exist at runtime: a missing security header, a debug endpoint left on, a broken access check. It can't tell you which line caused the issue, and it only tests the paths it manages to reach.

The two are complementary. Run SAST in [CI/CD](/handbook/glossary/ci-cd/) to catch issues before merge, and run DAST against a staging deployment before release. Neither replaces the other, nor a review of your dependencies through an [SBOM](/handbook/glossary/sbom/).

## Example

An insurance-claims portal builds a query by concatenating the `claimId` parameter. SAST flags the concatenation at `ClaimRepository.java` on the pull request. Separately, a DAST scan of staging discovers that `/claims/{id}/documents` returns another customer's files when the session cookie is removed. That's an authorization bug no static rule matched, and it only shows up against the running system.

## Related

- [API Security](/handbook/best-practices/api-security/)
- [Security Cheat Sheet](/handbook/cheat-sheets/security/)
- [Testing Strategy](/handbook/best-practices/testing-strategy/)
- [OWASP: Source Code Analysis Tools](https://owasp.org/www-community/Source_Code_Analysis_Tools)
- [OWASP: Vulnerability Scanning Tools](https://owasp.org/www-community/Vulnerability_Scanning_Tools)
