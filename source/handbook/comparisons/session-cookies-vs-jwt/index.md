---
title: Session Cookies vs JWT
layout: sheet
area: Security
technologies: [HTTP, JWT, OAuth 2.0, Redis]
updated: 2026-12-25
choices: ['Session cookies', 'JWT']
criteria: ['Browser app, instant logout', 'APIs, services, mobile clients']
diagramSection: Which One Should You Choose?
description: Compare server-side sessions with self-contained JWTs on storage, revocation, scaling, XSS and CSRF exposure and mobile use, then revoke a coworking member's access with each.
---

A coworking space runs a member portal on the web and a mobile app for opening doors and booking desks. A member reports a stolen phone, and the front desk clicks **Remove access**. The requirement: **the stolen phone must stop working on its very next request**.

Whether that's a one-line delete or a design problem depends on how you represent a logged-in user. With a session cookie, the server holds the state. With a JWT, the token carries it. Let's look at what each one is, where they differ and how we'd meet the requirement with both.

## Key Points

- A session cookie holds only a random ID; the user's data and login state live on the server.
- A JWT is a signed token that carries claims, so any service with the key can verify it without a lookup.
- Sessions make revocation trivial and keep tokens away from JavaScript. JWTs make verification stateless but hard to revoke before they expire.
- Cookies and JWTs are not opposites: a JWT can travel in a cookie, and the backend-for-frontend pattern combines both.

## What Is a Session Cookie?

A server-side session is the classic web login model. After you sign in, the server creates a session record (user ID, roles, expiry) in memory, a database or Redis, and sends the browser a cookie containing only a long random session ID. The browser returns the cookie automatically on every request to that site, and the server looks the ID up. The cookie can be marked `HttpOnly` so scripts can't read it, `Secure` so it only travels over HTTPS and `SameSite` to limit cross-site sending. Logging out, or being removed, means deleting the record.

## What Is a JWT?

A JSON Web Token, standardized in [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519) in 2015, is a compact string of three Base64url parts: a header, a JSON claims payload (`sub`, `exp`, `scope` and so on) and a signature. Any party holding the verification key can check the signature and expiry and trust the claims without calling back to the issuer. JWTs are the usual format for OAuth 2.0 access tokens and OpenID Connect ID tokens, and they're sent in the `Authorization: Bearer` header. The catch: once issued, a JWT stays valid until `exp`, unless every verifier checks some extra shared state. For the structure in more depth, see [JWT](/handbook/concepts/jwt/).

## Key Differences

| Dimension | Session cookies | JWT |
| --- | --- | --- |
| Storage | Server-side store; the client holds an opaque ID. | Client holds the whole token; the server stores nothing per token. |
| Revocation | Delete the session record; effective on the next request. | Wait for `exp`, or add a denylist or token-version check, which reintroduces state. |
| Scaling | Every node needs the shared session store (Redis, database) or sticky sessions. | Any node or service verifies locally with a public key. |
| XSS exposure | `HttpOnly` cookies can't be read by injected scripts, though scripts can still send requests as the user. | Tokens stored in `localStorage` can be stolen by any injected script and used elsewhere. |
| CSRF exposure | The browser sends cookies automatically, so you need `SameSite` and CSRF tokens for state-changing requests. | Bearer headers aren't sent automatically, so classic CSRF doesn't apply; a JWT in a cookie brings it back. |
| Size | A short ID, well under the 4096-byte minimum browsers must support per cookie. | Grows with claims; often several hundred bytes to a few KB on every request. |
| Mobile and API use | Works, but native apps and third-party clients handle cookie jars awkwardly. | Natural fit for mobile apps, service-to-service calls and third-party API clients. |

## A Practical Scenario

The requirement: **when the front desk removes a member, every client they're signed in on is rejected on its next request**.

### Session Cookies: Delete the Records

The portal sets the session cookie with the `__Host-` prefix, which requires `Secure`, `Path=/` and no `Domain` attribute:

```http
Set-Cookie: __Host-sid=8xK2...q9; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=28800
```

We store each session in Redis and keep a set of session IDs per member, so **Remove access** is a few deletes:

```bash
# Illustrative: session:<id> holds the session, member:4711:sessions lists the IDs
redis-cli SMEMBERS member:4711:sessions
redis-cli DEL session:8xK2...q9 session:Pw7a...m3 member:4711:sessions
```

The stolen phone's next request carries a session ID that no longer exists, so the server answers `401` and the app shows the login screen. Done.

### JWT: Short Lifetimes Plus a Check

With JWTs, the phone holds a signed access token that stays valid until `exp`. To meet "next request", we need state after all. A common approach is a per-member token version that we bump on removal and compare on every request. This Node.js middleware sketch uses the `jsonwebtoken` package (illustrative, not run here):

```javascript
const jwt = require('jsonwebtoken');

async function requireMember(req, res, next) {
  try {
    const token = req.get('authorization')?.replace(/^Bearer /, '');
    const claims = jwt.verify(token, publicKey, {
      algorithms: ['ES256'], issuer: 'https://auth.cowork.example', audience: 'member-api',
    });
    const current = await redis.get(`member:${claims.sub}:token_version`);
    if (String(claims.ver) !== current) return res.sendStatus(401);
    req.member = claims;
    next();
  } catch {
    res.sendStatus(401);
  }
}
```

Removing the member is `INCR member:4711:token_version` plus revoking their refresh tokens at the authorization server. Notice that every API now reads Redis on each request, which is the lookup JWTs were meant to avoid. If you can accept a delay, drop the check and rely on short access tokens (say five minutes) with refresh-token revocation; the phone then works until its current token expires.

### Backend for Frontend: Both at Once

For the web portal, [RFC 10017, OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017), describes a backend-for-frontend (BFF). The browser gets only an `HttpOnly` session cookie for the BFF. The BFF keeps the OAuth access and refresh tokens server-side and attaches the JWT when it calls the booking and door APIs. Removing the member deletes the BFF session and revokes the refresh token; the browser never sees a token that scripts could steal.

## Which One Should You Choose?

Choose **session cookies** for browser applications served from your own domain, especially when you need immediate logout or role changes. They're simple, small and keep credentials out of JavaScript; just add `SameSite` and CSRF protection.

Choose **JWT** for APIs consumed by mobile apps, third parties or many internal services, where local verification and standard OAuth flows matter more than instant revocation. Keep access tokens short-lived, validate `alg`, `iss`, `aud` and `exp`, and don't store them in `localStorage` in a browser.

For the coworking space, use a BFF with session cookies for the web portal and short-lived JWTs with revocable refresh tokens for the mobile app. Add a token-version check only on the door-opening API, where "next request" really matters.

**Related:** [JWT](/handbook/concepts/jwt/) · [OAuth 2.0 vs OIDC](/handbook/concepts/oauth2-vs-oidc/) · [Zero Trust](/handbook/concepts/zero-trust/) · [API Security](/handbook/best-practices/api-security/) · [Security Cheat Sheet](/handbook/cheat-sheets/security/)

[RFC 7519 (JWT)](https://www.rfc-editor.org/rfc/rfc7519) · [RFC 10017 (OAuth for browser apps)](https://www.rfc-editor.org/rfc/rfc10017) · [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [MDN Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)
