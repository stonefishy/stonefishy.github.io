---
title: SSO
expansion: Single Sign-On
layout: sheet
area: Security
technologies: [SSO, OIDC, SAML]
updated: 2026-12-25
description: Learn how SSO lets users sign in once with a central identity provider and reach several applications without logging in again.
---

**Single Sign-On (SSO)** is an authentication setup in which a user signs in once with a central identity provider and can then use several separate applications without entering credentials again.

Each application delegates login to the identity provider (IdP), such as Microsoft Entra ID, Okta or Keycloak. On your first visit, the application redirects you to the IdP, which checks your password and MFA, starts its own session and sends you back with a signed assertion: a SAML 2.0 response or an [OpenID Connect](/handbook/concepts/oauth2-vs-oidc/) ID token. The application validates the signature and creates its own session. When you open a second application, it redirects you too, but the IdP already has a session and sends you straight back without a prompt.

SSO gives you one place to enforce MFA and password rules, fewer passwords for users, and one account to disable when someone leaves. It also makes the IdP a single point of failure and a high-value target, and logging out of every application at once is harder than logging in. SSO only handles authentication: each application still decides what you may do, with [RBAC](/handbook/glossary/rbac/) or another model.

## Example

An engineering firm's staff use a wiki, a Git host and an HR portal, all registered as OIDC clients of the same IdP.

In the morning, an engineer opens the wiki, is redirected to the IdP, enters a password and approves an MFA prompt, and lands back in the wiki. Opening the Git host a minute later causes a brief redirect and nothing more.

When the engineer leaves the company, disabling the IdP account blocks new sign-ins everywhere. Sessions already open in each application last until they expire, which is a good reason to keep them short.

## Related

- [OAuth 2.0 vs OpenID Connect](/handbook/concepts/oauth2-vs-oidc/)
- [JWT Explained](/handbook/concepts/jwt/)
- [Session Cookies vs JWT](/handbook/comparisons/session-cookies-vs-jwt/)
- [IAM](/handbook/glossary/iam/)
- [NIST: Single sign-on](https://csrc.nist.gov/glossary/term/single_sign_on)
