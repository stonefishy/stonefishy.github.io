---
title: OAuth 2.0 vs OpenID Connect
layout: sheet
area: Identity
technologies: [OAuth 2.0, OIDC, JWT]
updated: 2026-12-25
diagram: oidc
diagramAlt: The client uses the ID token for sign-in and presents the access token to the intended API.
diagramSection: How It Works
description: Learn how OAuth 2.0 grants access to an API, how OpenID Connect adds sign-in on top, and which token a calendar app should send where.
---

Let's say you've added **Sign in with Google** to your web application. Now you'd like to display the user's upcoming meetings on the home page as well.

If you request access to Google Calendar along with the `openid` scope, you'll notice two tokens in the token response: `id_token` and `access_token`. We already know who signed in. So why do we need another token to retrieve the meetings? Let's see what OAuth 2.0 and OpenID Connect each do, and follow both tokens through a calendar app.

## Key Points

- OAuth 2.0 gives an application an access token to call an API on a user's behalf; it's about access, not identity.
- OpenID Connect adds an ID token so the application knows who signed in.
- One authorization code flow with PKCE can return both: keep the ID token in your app and send the access token to the API.
- Identify users by the validated `iss` and `sub`, not by email, and use `state`, `nonce` and PKCE.
- Machine-to-machine calls with no user need only OAuth 2.0, through the client credentials grant.

## What Are OAuth 2.0 and OpenID Connect?

**OAuth 2.0** is an authorization framework, published as [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749) in 2012. It lets a user grant an application limited access to a resource, such as their calendar, without giving the application their password. The result is an *access token* that the application presents to an API.

**OpenID Connect (OIDC)** is an identity layer built on top of OAuth 2.0, published by the OpenID Foundation in 2014. It uses the same flows, but when the application requests the `openid` scope, the provider also returns an *ID token*. That's a signed [JWT](/handbook/concepts/jwt/) that tells the application who the user is and how they signed in.

| Question | Mechanism | Token | Consumer |
| --- | --- | --- | --- |
| Who signed in to this app? | OpenID Connect | ID token | The client application |
| May this request read events? | OAuth 2.0 | Access token | The calendar API (resource server) |

In short: OAuth 2.0 answers "what may this app do?", and OIDC answers "who is the user?".

## Why Do We Need It?

Before OIDC, many applications used OAuth 2.0 alone for sign-in. They'd get an access token and call a profile API to find out who the user was. That worked, but every provider did it differently, and an access token issued to one app could sometimes be replayed to sign in to another. An access token says nothing about which client it was meant for.

OIDC fixes that by standardizing the ID token. Its `aud` claim names your client, its `nonce` ties it to your sign-in request, and its `iss` and `sub` identify the user in a stable way. With OIDC you can support several providers using one library.

You still need OAuth 2.0 to call APIs. The `openid` scope doesn't grant permission to read a single calendar event. You have to request a calendar scope too, and the user has to consent to it.

## How It Works

The diagram above shows where the two tokens go. Your application receives both, but only the access token leaves for the API.

Both arrive through the *authorization code flow with PKCE* (Proof Key for Code Exchange, [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)). Here's the full sequence:

{% image /assets/images/handbook/oauth2-vs-oidc-code-flow.svg, width=640px, alt="The calendar app signs in with PKCE, exchanges the code for an ID token and an access token, keeps the ID token, and sends only the access token to the Calendar API" %}

1. The app generates a random `code_verifier`, hashes it into a `code_challenge`, and sends the browser to Google's authorization endpoint with the challenge, the requested scopes, a `state` and a `nonce`.
2. Google signs the user in, asks for consent, and redirects back to `/callback` with a short-lived authorization code.
3. The app's back end sends the code and the original `code_verifier` to the token endpoint. A stolen code is useless without the verifier.
4. The token endpoint returns an ID token and an access token (and possibly a refresh token).
5. The app validates the ID token: signature, `iss`, `aud` equal to its client ID, `exp` and `nonce`. Then it creates its own session.
6. To load meetings, the app sends the access token in an `Authorization: Bearer` header to the Calendar API.
7. The API checks that the token allows reading events and returns them.

Notice that steps 1 to 4 are the same OAuth 2.0 flow you'd use without sign-in. Step 5 exists only because of OIDC, and the green arrows at the bottom are pure OAuth 2.0: the access token goes to the API, the ID token never does.

## Example

Let's build the request from step 1. This Node.js 18+ script uses only the built-in `crypto` module. Save it as `pkce-url.mjs` and run `node pkce-url.mjs`.

```js
import { createHash, randomBytes } from 'node:crypto';

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');

const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
url.search = new URLSearchParams({
  client_id: 'YOUR_CLIENT_ID.apps.googleusercontent.com',
  redirect_uri: 'http://localhost:3000/callback',
  response_type: 'code',
  scope: 'openid email https://www.googleapis.com/auth/calendar.events.readonly',
  code_challenge: challenge,
  code_challenge_method: 'S256',
  state: randomBytes(16).toString('base64url'),
  nonce: randomBytes(16).toString('base64url'),
});

console.log('Keep on the server:', { verifier });
console.log('Send the browser to:\n' + url);
```

The output looks like this. The random values change on every run.

```text
Keep on the server: { verifier: 'nXBLamdphnG_dLqbE-vBAryD13ZF56_R2C5yY8c2oq4' }
Send the browser to:
https://accounts.google.com/o/oauth2/v2/auth?client_id=YOUR_CLIENT_ID.apps.googleusercontent.com&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fcallback&response_type=code&scope=openid+email+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcalendar.events.readonly&code_challenge=IbizriwCrbnXoNP-05AZRitk6Rla3d0KSOgzSIYW_p8&code_challenge_method=S256&state=Hopv4lVorz1OV986Sh7w1Q&nonce=FtovLr8TM_SPKlJLBTUunQ
```

Look at the `scope` parameter. `openid email` is the OIDC part. `calendar.events.readonly` is the OAuth 2.0 part, one of the [Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth). To finish the flow, you'd register a client in Google Cloud, replace the placeholder client ID, and handle `/callback`. In practice, let a certified OIDC library do steps 2 to 5 for you rather than writing the validation yourself.

Once you have the tokens, the calendar call uses only the access token:

```bash
curl -H "Authorization: Bearer $ACCESS_TOKEN" \
  "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=5"
```

## When to Use It

Use **OIDC** when your application needs to know who the user is: sign-in, single sign-on across apps, or linking a social login to a local account. Use **OAuth 2.0** when your application calls an API on the user's behalf. A calendar app that does both needs both, and gets them from one flow.

OAuth 2.0 alone also fits machine-to-machine calls through the client credentials grant, where there's no user to identify at all.

Watch out for these pitfalls:

- **Sending the ID token to an API.** Its audience is your client, not the API. If the Calendar API reports insufficient permissions, check the scopes the user actually granted. Switching tokens won't fix it.
- **Decoding the access token.** It may be opaque to your app. Treat it as a string and let the API interpret it.
- **Identifying users by email.** Users can change their email address. Use the validated `iss` and `sub` together as the account key.
- **Skipping PKCE, `state` or `nonce`.** The [OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700) recommends PKCE for every client type. `state` protects the callback and `nonce` binds the ID token to your request.
- **Requesting broad scopes.** Ask for `calendar.events.readonly` if you only display meetings. Users consent more readily to narrow scopes.

If you'd like to host the sign-in service for your own web and mobile apps, here's [how to deploy Logto on AWS](/2026/12/05/deploying-logto-server-on-aws/).

## Summary

Next time the calendar comes back empty after a successful sign-in, check the granted scopes before you check the tokens.

**Related:** [JWT Explained](/handbook/concepts/jwt/) · [Zero Trust](/handbook/concepts/zero-trust/) · [MCP Architecture](/handbook/concepts/mcp-architecture/) · [Security](/handbook/cheat-sheets/security/) · [API Security and Secure Coding](/handbook/best-practices/api-security/)

[OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html) · [OAuth 2.0](https://www.rfc-editor.org/rfc/rfc6749)