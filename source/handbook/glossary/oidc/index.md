---
title: OIDC
expansion: OpenID Connect
layout: sheet
area: Security
technologies: [OIDC, OAuth 2.0, JWT, SSO]
updated: 2026-12-25
description: Learn how OIDC adds a standard login and an ID token on top of OAuth 2.0.
---

**OpenID Connect (OIDC)** is an identity layer on top of OAuth 2.0 that lets an application verify who a user is and get basic profile information from an identity provider.

OAuth 2.0 on its own is about authorization: it gives a client an access token to call an API, but it doesn't define how the client learns who logged in. OIDC fills that gap. When the client includes the `openid` scope in an authorization request, the provider returns an **ID token** alongside the access token. The ID token is a [JWT](/handbook/concepts/jwt/) signed by the provider, with claims such as `iss` (issuer), `sub` (a stable user identifier), `aud` (the client it was issued for) and `exp` (expiry).

The client must validate that token: check the signature against the provider's published keys, then check `iss`, `aud`, `exp` and, if it sent one, the `nonce`. Providers publish their endpoints and keys in a discovery document at `/.well-known/openid-configuration`, so most libraries need only the issuer URL to get started.

OIDC is the usual protocol behind [SSO](/handbook/glossary/sso/) in modern web and mobile apps. Use the ID token to log the user in; use the access token, not the ID token, to call APIs.

## Example

An expense-claims app lets staff sign in with the company identity provider. After the authorization code flow, the decoded ID token payload looks like this (illustrative values):

```json
{
  "iss": "https://login.example-corp.com",
  "sub": "248289761001",
  "aud": "expense-claims-web",
  "exp": 1798185600,
  "iat": 1798182000,
  "nonce": "n-0S6_WzA2Mj",
  "email": "j.okafor@example-corp.com"
}
```

The app keys its user records on `iss` plus `sub`, not on `email`, because an email address can change or be reassigned.

## Related

- [OAuth 2.0 vs OIDC](/handbook/concepts/oauth2-vs-oidc/)
- [JWT](/handbook/concepts/jwt/)
- [SSO](/handbook/glossary/sso/)
- [Session Cookies vs JWT](/handbook/comparisons/session-cookies-vs-jwt/)
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)
