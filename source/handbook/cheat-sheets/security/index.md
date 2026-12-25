---
title: Security
layout: sheet
technologies: [Security, OAuth, OWASP]
area: Security
updated: 2026-12-25
description: Review authentication, authorization, OAuth 2.0 and OpenID Connect, tokens, cryptography and the OWASP Top 10:2025, with the defences for each and the pairs that are easy to confuse.
---

Is a JWT encrypted? Which OAuth flow should a single-page app use? This sheet explains the security concepts that application developers meet every day, in one line each, with the defence that goes with every common attack.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| CIA triad | Confidentiality, integrity and availability. | Every control protects at least one of them. |
| Authentication (AuthN) | Proving who someone is. | Passwords, passkeys, MFA, certificates. |
| Authorization (AuthZ) | Deciding what they may do. | Check on the server for every request and every object. |
| Least privilege | Grant only the access needed, for only as long as needed. | Limits the damage from a compromised account. |
| Defence in depth | Several independent layers of controls. | One failed control doesn't expose everything. |
| Zero trust | Never trust by network location; verify every request. | Strong identity, device checks and per-request authorization. |
| Threat modelling | Identifying what can go wrong before building. | STRIDE: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege. |
| Attack surface | Every entry point an attacker can reach. | Remove unused endpoints, ports and dependencies. |
| Secure by default | The default configuration is the safe one. | Users shouldn't need to opt in to security. |

## Authentication

| Concept | What it is | Key points |
| --- | --- | --- |
| Password hashing | Store a slow, salted hash, never the password. | Use Argon2id, scrypt or bcrypt. Never MD5 or plain SHA-256. |
| Salt | Random value unique to each password. | Defeats precomputed rainbow tables. |
| Pepper | Secret added to every hash, stored outside the database. | Extra protection if only the database leaks. |
| Multi-factor authentication (MFA) | Two or more of: something you know, have or are. | TOTP apps and hardware keys beat SMS codes. |
| Passkeys (WebAuthn / FIDO2) | Public-key credentials bound to a site. | Phishing-resistant; no shared secret on the server. |
| Session cookie | Server-side session referenced by a random ID. | Mark it `HttpOnly`, `Secure` and `SameSite`; rotate it after login. |
| Single sign-on (SSO) | Log in once with an identity provider for many apps. | OIDC for modern apps, SAML for many enterprise apps. |
| Brute-force protection | Rate limits, lockouts and CAPTCHAs. | Also check passwords against known breached lists. |

## Authorization Models

| Model | How it decides | Example |
| --- | --- | --- |
| RBAC | Permissions attached to roles; users get roles. | `admin`, `editor`, `viewer`. |
| ABAC | Rules over attributes of the user, resource and context. | "Managers may approve expenses in their own department during business hours". |
| ReBAC | Relationships between users and objects. | "Can edit if a member of the document's team" (Google Zanzibar, OpenFGA). |
| ACL | A list of who can access each object. | File-system permissions. |
| Policy as code | Authorization rules in a policy engine. | Open Policy Agent, Cedar. |

## OAuth 2.0 and OpenID Connect

| Concept | What it is | Key points |
| --- | --- | --- |
| OAuth 2.0 | A framework for delegated **authorization**: an app gets limited access to an API on a user's behalf. | It doesn't define user identity by itself. |
| OpenID Connect (OIDC) | An identity layer on top of OAuth 2.0 for **authentication**. | Adds the ID token, the `openid` scope and the UserInfo endpoint. |
| Roles | Resource owner (user), client (app), authorization server, resource server (API). | |
| Access token | Credential the client sends to the API. | Short-lived; opaque or a JWT. The audience is the API. |
| Refresh token | Gets new access tokens without asking the user again. | Long-lived; store securely, rotate on use. |
| ID token | A JWT telling the client who logged in. | The audience is the client; don't send it to APIs as an access token. |
| Scope | The permissions requested, such as `orders:read`. | Request the minimum. |
| Authorization code + PKCE | Browser redirect returns a code that the app exchanges for tokens, proving possession of a code verifier. | Recommended for web, mobile and single-page apps. |
| Client credentials | A service authenticates as itself with no user. | Machine-to-machine calls. |
| Device authorization | The user approves on another device using a code. | TVs and CLIs. |
| Implicit and password grants | Legacy flows that return tokens in URLs or collect user passwords. | Omitted from OAuth 2.1; don't use them for new apps. |
| SAML 2.0 | XML-based SSO protocol. | Common in enterprise; OIDC is preferred for new apps. |

See [OAuth 2.0 vs OpenID Connect](/handbook/concepts/oauth2-vs-oidc/).

## Tokens and JWT

| Concept | What it is | Key points |
| --- | --- | --- |
| JWT | Header, payload and signature, Base64URL-encoded and separated by dots. | Signed, **not encrypted** by default: anyone can read the payload. See [JWT Explained](/handbook/concepts/jwt/). |
| JWS / JWE | Signed JWT; encrypted JWT. | Use JWE only if the payload must be confidential. |
| Signing algorithms | `HS256` (shared secret) or `RS256` / `ES256` (private key signs, public key verifies). | Asymmetric keys let many services verify without being able to issue tokens. |
| Validation | Check signature, `alg`, `iss`, `aud`, `exp` and `nbf`. | Reject `alg: none` and pin the expected algorithm. |
| JWKS | Published set of public keys, identified by `kid`. | Allows key rotation without redeploying services. |
| Revocation | Self-contained tokens stay valid until they expire. | Keep access tokens short-lived; use a deny list or introspection if you must revoke. |
| Storage in the browser | Cookies or memory. | `HttpOnly` cookies resist XSS theft; `localStorage` doesn't. The backend-for-frontend pattern keeps tokens off the browser. |

## Cryptography

| Concept | What it is | Key points |
| --- | --- | --- |
| Symmetric encryption | One key encrypts and decrypts. | AES-256-GCM. Fast; the problem is sharing the key. |
| Asymmetric encryption | Public key encrypts or verifies; private key decrypts or signs. | RSA, elliptic curves. Used for key exchange and signatures. |
| Hashing | One-way fixed-size digest. | SHA-256 for integrity; not for passwords. |
| HMAC | Hash with a secret key. | Proves integrity and origin, such as webhook signatures. |
| Digital signature | Private key signs; anyone with the public key verifies. | Integrity, authenticity and non-repudiation. |
| Encryption in transit | TLS on every connection. | Including internal service traffic. |
| Encryption at rest | Disk, database or field-level encryption. | Managed keys in a KMS; envelope encryption with data keys. |
| Key management | Generate, store, rotate and revoke keys. | Keys belong in a KMS or HSM, never in source code. |
| Secrets management | Central store for passwords, API keys and certificates. | Vault, AWS Secrets Manager, Azure Key Vault. Rotate automatically. |

## OWASP Top 10:2025

| Risk | What it is | Main defences |
| --- | --- | --- |
| A01 Broken Access Control | Users act outside their permissions, including IDOR and SSRF. | Deny by default; check ownership on every object; validate outbound URLs. |
| A02 Security Misconfiguration | Default credentials, verbose errors, open storage, missing headers. | Hardened baselines, infrastructure as code, configuration scanning. |
| A03 Software Supply Chain Failures | Vulnerable or malicious dependencies, build systems and pipelines. | Lock files, SBOMs, dependency scanning, signed artifacts, pinned CI actions. |
| A04 Cryptographic Failures | Weak or missing encryption of sensitive data. | TLS everywhere, strong algorithms, a KMS, no home-made crypto. |
| A05 Injection | Untrusted input interpreted as code: SQL, OS commands, XSS. | Parameterized queries, output encoding, allow-list validation. |
| A06 Insecure Design | Missing security controls in the design itself. | Threat modelling, abuse cases, secure design patterns. |
| A07 Authentication Failures | Credential stuffing, weak passwords, broken session handling. | MFA, rate limiting, breached-password checks, secure sessions. |
| A08 Software or Data Integrity Failures | Trusting unsigned updates, plugins or serialized data. | Verify signatures; avoid deserializing untrusted data. |
| A09 Security Logging and Alerting Failures | Attacks go unnoticed. | Log security events without secrets; alert on them. |
| A10 Mishandling of Exceptional Conditions | Errors that fail open, leak details or leave inconsistent state. | Fail closed, handle errors centrally, return generic messages. |

Source: [OWASP Top 10:2025](https://owasp.org/Top10/2025/).

## Common Attacks

| Attack | How it works | Defence |
| --- | --- | --- |
| SQL injection | Input changes a SQL query. | Parameterized queries or an ORM; least-privilege database users. |
| Cross-site scripting (XSS) | Injected script runs in other users' browsers. | Context-aware output encoding, Content Security Policy, `HttpOnly` cookies. |
| Cross-site request forgery (CSRF) | A malicious site makes the browser send an authenticated request. | `SameSite` cookies, anti-CSRF tokens, checking `Origin`. |
| Server-side request forgery (SSRF) | The server is tricked into fetching internal URLs, such as cloud metadata. | Allow-list destinations, block internal ranges, IMDSv2 on AWS. |
| Insecure direct object reference (IDOR) | Changing an ID in the URL exposes another user's data. | Check ownership on the server for every object. |
| Path traversal | `../` in a file name reads files outside the intended folder. | Normalize paths and allow-list file names. |
| Clickjacking | Your page is framed and users are tricked into clicking. | `Content-Security-Policy: frame-ancestors` or `X-Frame-Options`. |
| Man in the middle | Attacker intercepts traffic. | TLS with certificate validation, HSTS. |
| Credential stuffing | Leaked passwords tried on your site. | MFA, rate limits, breached-password detection. |
| Replay | A captured request is sent again. | Nonces, timestamps and idempotency keys. |
| Denial of service | Exhausts resources. | Rate limits, autoscaling, CDN and DDoS protection. |
| Prompt injection | Untrusted text instructs an LLM to ignore its rules. | Treat model output as untrusted; limit tool permissions. See [AI and LLMs](/handbook/cheat-sheets/ai-llm/). |

## Secure Development Practices

| Practice | What it means |
| --- | --- |
| Validate input | Allow-list types, lengths and formats at the boundary. |
| Encode output | Encode for the context: HTML, attribute, URL or JavaScript. |
| Security headers | `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`. |
| CORS | Allow specific origins; never reflect any origin together with credentials. |
| Dependency scanning | Dependabot, Snyk or OWASP Dependency-Check in CI. |
| SAST / DAST / SCA | Scan source code; test the running app; analyse third-party components. |
| Secret scanning | Block commits that contain keys; rotate anything leaked. |
| Audit logging | Who did what, when and from where. |
| Penetration testing | Experts attack the system to find weaknesses. |

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Authentication / authorization | Who you are; what you may do. |
| OAuth 2.0 / OpenID Connect | Delegated access to APIs; user login on top of OAuth. |
| Access token / ID token / refresh token | For the API; for the client to learn who logged in; for getting new access tokens. |
| OIDC / SAML | JSON and JWT, suited to modern web and mobile; XML, common in enterprise SSO. |
| Session cookie / JWT | Server-side state referenced by an ID, easy to revoke; self-contained token, hard to revoke before expiry. |
| Encryption / hashing / encoding | Reversible with a key; one-way; reversible without a secret. |
| Hashing / HMAC / signature | Integrity only; integrity plus a shared secret; integrity plus public verification. |
| Symmetric / asymmetric | One shared key; a public and private key pair. |
| XSS / CSRF | Runs attacker script in your page; forges requests from another site. |
| CORS / CSRF | A browser relaxation of the same-origin policy; an attack that CORS doesn't prevent. |
| RBAC / ABAC | Permissions by role; rules over attributes. |
| SAST / DAST | Analyses code without running it; tests the running application. |
| Vulnerability / exploit / threat | A weakness; a way to use it; someone or something that might. |
| `HS256` / `RS256` | Shared secret signs and verifies; private key signs, public key verifies. |
