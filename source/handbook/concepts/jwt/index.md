---
title: JWT Explained
layout: sheet
area: Identity
technologies: [JWT, OAuth 2.0, OIDC]
updated: 2026-12-25
diagram: jwt
diagramAlt: A compact signed JWT contains a header, a payload and a signature. Its contents are readable.
diagramSection: How It Works
description: Learn what a JSON Web Token contains, why anyone can read a signed one, and which checks an API gateway and a backend service must run before trusting it.
---

Have you noticed the two dots in a signed JSON Web Token (JWT)? If you split the string at those dots and Base64URL-decode the middle part, you can usually read the JSON without providing a key.

So, if anyone who has the token can read it, what does the signature do? Let's see what a JWT is, how its three parts fit together, and what an API gateway has to check before it lets a request through to a billing service.

## Key Points

- A JWT is a signed, readable set of claims: the signature proves who issued it and that nobody changed it, but it doesn't hide the contents.
- Verify the signature with server-configured algorithms, then check the issuer, audience and expiry; never just decode.
- The service behind the gateway still decides what the caller may do.
- JWTs suit short-lived tokens verified by several services; for instant revocation, use server-side sessions or token introspection.
- Keep secrets and unnecessary personal data out of the payload, and real tokens out of logs and online decoders.

## What Is a JWT?

A JSON Web Token is a compact, URL-safe string that carries a set of *claims*: statements such as "this token was issued by `identity.example.org` for user `user-42`". It's defined in [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519), published in 2015.

Most JWTs you'll meet are signed using JSON Web Signature (JWS). The compact form has three Base64URL-encoded parts joined by dots:

```text
<header>.<payload>.<signature>
```

- The **header** names the signing algorithm, such as `HS256` or `RS256`, and often a key ID (`kid`).
- The **payload** holds the claims, for example `iss` (issuer), `sub` (subject), `aud` (audience) and `exp` (expiry, in seconds since the Unix epoch).
- The **signature** covers the first two parts, so any change to them makes verification fail.

A JWT can also be encrypted using JSON Web Encryption (JWE), but that's far less common. When people say "JWT", they almost always mean a signed, readable token.

## Why Do We Need It?

Without a self-contained token, every API that receives a request has to ask the identity provider "is this token valid, and whose is it?". That's a network call per request, and the provider becomes a bottleneck.

A signed JWT lets the API answer that question locally. It checks the signature with the issuer's key and reads the claims directly. That's why JWTs are popular for OAuth 2.0 access tokens and are mandatory for OpenID Connect ID tokens. See [OAuth 2.0 vs OpenID Connect](/handbook/concepts/oauth2-vs-oidc/) for where each token goes.

The trade-off is that a JWT stays valid until it expires. The API doesn't ask anyone, so it won't notice if the user signed out a minute ago. Short lifetimes keep that window small.

## How It Works

The diagram above shows the three parts. Notice the caption: signed doesn't mean private. Signing gives the recipient *integrity* (nobody changed the claims) and *authenticity* (the expected issuer produced them). It doesn't hide anything.

In a typical setup, the token passes two checkpoints before any data is returned:

{% image /assets/images/handbook/jwt-gateway-checks.svg, width=640px, alt="The API gateway verifies signature, issuer, audience and expiry; billing-api then checks the invoices:read scope and invoice ownership" %}

1. **The API gateway** verifies the signature against a trusted key, usually fetched from the issuer's JSON Web Key Set (JWKS) endpoint. It also checks the issuer (`iss`), the audience (`aud`) and the time claims (`exp`, and `nbf` if present). If any of these fail, it answers `401 Unauthorized`.
2. **The service behind it**, `billing-api` here, decides what the caller may do. Does the `scope` include `invoices:read`? Does this user own the invoice being requested? If not, it answers `403 Forbidden`.

The gateway can prove the token is genuine, but it can't know your business rules. That's why the second checkpoint lives in the service.

## Example

Let's build a token, read it without a key, and then run the gateway checks against a few modified copies. This script uses only Node.js built-ins (Node 16 or later). Save it as `jwt-gateway.js` and run `node jwt-gateway.js`.

```js
const { createHmac, timingSafeEqual } = require('node:crypto');

const SECRET = 'demo-only-secret';           // the gateway and issuer share it in this demo
const ISSUER = 'https://identity.example.org';

const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());
const mac = (data) => createHmac('sha256', SECRET).update(data).digest();

function sign(claims) {
  const head = encode({ alg: 'HS256', typ: 'JWT' });
  const body = encode(claims);
  return `${head}.${body}.${mac(`${head}.${body}`).toString('base64url')}`;
}

function verifyAtGateway(token, { audience, now }) {
  const [head, body, signature] = token.split('.');
  if (decode(head).alg !== 'HS256') throw new Error('unexpected algorithm');
  const expected = mac(`${head}.${body}`);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error('bad signature');
  }
  const claims = decode(body);
  if (claims.iss !== ISSUER) throw new Error('unknown issuer');
  if (claims.aud !== audience) throw new Error(`token is not for ${audience}`);
  if (now >= claims.exp) throw new Error('token expired');
  return claims;
}

const token = sign({
  iss: ISSUER, sub: 'user-42', aud: 'billing-api',
  scope: 'invoices:read', iat: 1900000000, exp: 1900000300,
});

console.log('Anyone can read it:', decode(token.split('.')[1]));

const tryVerify = (label, jwt, options) => {
  try {
    const { sub, scope } = verifyAtGateway(jwt, options);
    console.log(`${label}: accepted for ${sub} (${scope})`);
  } catch (error) {
    console.log(`${label}: rejected - ${error.message}`);
  }
};

const now = 1900000100;
tryVerify('Original token', token, { audience: 'billing-api', now });

const [head, , signature] = token.split('.');
const edited = encode({ ...decode(token.split('.')[1]), scope: 'invoices:write' });
tryVerify('Edited scope', `${head}.${edited}.${signature}`, { audience: 'billing-api', now });
tryVerify('Sent to reports-api', token, { audience: 'reports-api', now });
tryVerify('Six minutes later', token, { audience: 'billing-api', now: 1900000400 });
```

You should see:

```text
Anyone can read it: {
  iss: 'https://identity.example.org',
  sub: 'user-42',
  aud: 'billing-api',
  scope: 'invoices:read',
  iat: 1900000000,
  exp: 1900000300
}
Original token: accepted for user-42 (invoices:read)
Edited scope: rejected - bad signature
Sent to reports-api: rejected - token is not for reports-api
Six minutes later: rejected - token expired
```

Let's take a look at what each line shows:

- The first block needed no key. Anyone holding the token can read the scope and user ID.
- Changing `invoices:read` to `invoices:write` is easy, but the old signature no longer matches the payload.
- A genuine token is still rejected by the wrong service, because `aud` says it's for `billing-api` only.
- The time is fixed in the script so the output is repeatable. Real code uses the current time and allows a small clock skew.

The pass at the top still isn't the end. `billing-api` would now check that `invoices:read` covers the request and that `user-42` may see the invoice.

This demo uses `HS256` with a shared secret so it runs without key files. Gateways usually verify `RS256` or `ES256` tokens with public keys from the issuer's JWKS endpoint, so services never hold a signing secret. In production, use a maintained library rather than hand-written verification.

## When to Use It

JWTs fit well when:

- Several services need to verify the same caller without calling the identity provider each time.
- Tokens are short-lived, such as access tokens that expire in minutes.
- You follow a standard that requires them, such as OIDC ID tokens.

They're a poor fit when you need instant revocation, such as for a browser session that must end the moment the user signs out. A server-side session or an opaque token checked through token introspection handles that better.

Watch out for these pitfalls, many of which are covered in [JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725):

- **Trusting the header's `alg`.** Configure the allowed algorithms on the server. Never accept `none`, and don't let an attacker switch an `RS256` key into an `HS256` secret.
- **Skipping `aud`.** Without it, a token for one API works against every API that trusts the same issuer.
- **Decoding instead of verifying.** In many libraries, such as `jsonwebtoken` for Node.js, `decode()` doesn't check anything. Use the verify function.
- **Putting secrets in the payload.** Anyone can read it. Keep personal data minimal and real tokens out of logs, screenshots and online decoders.
- **Converting `exp` incorrectly.** `exp` is in seconds. In JavaScript, `new Date(exp * 1000)` gives the right date.

## Summary

Next time you paste a token into a decoder to debug a `401`, check `aud` and `exp` first. And if it's a production token, decode it locally with the `decode` helper from our example instead.

**Related:** [OAuth 2.0 vs OpenID Connect](/handbook/concepts/oauth2-vs-oidc/) · [Zero Trust](/handbook/concepts/zero-trust/) · [TLS Handshake](/handbook/concepts/tls-handshake/) · [Security](/handbook/cheat-sheets/security/) · [API Security and Secure Coding](/handbook/best-practices/api-security/)

[RFC 7519](https://www.rfc-editor.org/rfc/rfc7519) · [JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725)