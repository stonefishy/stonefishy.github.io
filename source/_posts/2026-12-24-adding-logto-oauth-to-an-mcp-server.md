---
title: Adding Logto OAuth to an MCP Server
date: 2026-12-24 16:08:58
categories: AI
tags: [AI, MCP, Logto, Python, OAuth]
featured: true
featuredTitle: Adding Logto OAuth to MCP
---

Recently, we've been working on adding Logto OAuth sign-in to an MCP server. Along the way, we ran into a few details that aren't obvious from the documentation, so we've summed up what we learned in this post.

Let's say you've built a Model Context Protocol (MCP) server that runs over HTTP. It works in VS Code, and now your teammates want to use it from Claude and their own editors. You can't leave the endpoint open, and your users already sign in with [Logto](https://docs.logto.io/introduction). So can you just point the MCP client at Logto?

You can, but there's a catch. If you follow the [Logto MCP guide](https://docs.logto.io/use-cases/ai/mcp-server-add-auth) with a self-hosted Logto, VS Code asks each user for a **Client ID** when the OAuth flow starts. That's fine for a developer, but not for someone who just wants to paste a URL and sign in.

In this blog, we'll add Logto sign-in to a Python MCP server with [FastMCP's `OIDCProxy`](https://gofastmcp.com/docs/servers/auth/oidc-proxy). The user adds the server URL, clicks **Authenticate**, signs in on the Logto page, and that's it. We'll build a small "team notes" server, run it on `127.0.0.1`, and connect VS Code to it.

<!--more-->

## How an MCP client finds the sign-in page

Before we write any code, let's look at what the client expects. The [MCP authorization specification](https://modelcontextprotocol.io/specification/draft/basic/authorization) builds on OAuth 2.1. When a client calls a protected server without a token, this is what happens:

1. The server answers `401` with a `WWW-Authenticate` header that points to its **protected resource metadata** ([RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728)).
2. That document names the **authorization server**. The client reads the authorization server's metadata ([RFC 8414](https://datatracker.ietf.org/doc/html/rfc8414)) to find the authorize, token, and registration endpoints.
3. The client needs a client ID. It either registers itself with **Dynamic Client Registration** (DCR, [RFC 7591](https://datatracker.ietf.org/doc/html/rfc7591)) or uses a URL to its own **Client ID Metadata Document** (CIMD).
4. The client runs the authorization code flow with PKCE and sends the access token as a `Bearer` header.

Step 3 is where a self-hosted Logto gets in the way. In the open-source edition used for this walkthrough (Logto OSS 1.46.0), Logto supports neither DCR nor CIMD. The client has no way to get a client ID on its own, so it asks the user.

The current draft of the specification recommends CIMD and keeps DCR for backward compatibility. VS Code registers with DCR, and Claude can use CIMD. Ideally, your server supports both.

## Put an OAuth proxy in front of Logto

Here's the idea. If Logto can't register MCP clients, let the MCP server do it.

{% image /assets/images/logto/mcp-oauth-proxy-overview.svg, width=960px, alt="An MCP server running an OAuth proxy in front of Logto" %}

Notice that the MCP server has two faces:

- **Toward MCP clients**, it's the authorization server. It publishes the metadata, accepts DCR and CIMD registrations, shows a consent page, and issues its own tokens.
- **Toward Logto**, it's one ordinary application. You register a single **Native app** in Logto, and every MCP client signs in through it.

Logto still does the real work. It shows the sign-in page, checks the password, and puts the permissions from the user's roles into an audience-bound JWT. The proxy keeps that JWT on the server, encrypted, and hands the client a FastMCP token instead. On every request, the proxy looks up the matching Logto JWT and validates it against Logto's JSON Web Key Set (JWKS).

You may be wondering whether the server is still stateless. It isn't. Client registrations and token mappings live in a storage directory, so plan for a single instance or shared storage. Losing that directory isn't a disaster, though: users only have to connect again.

## The sign-in flow

Let's follow a user who connects for the first time.

{% image /assets/images/logto/mcp-oauth-sign-in-sequence.svg, width=960px, alt="Sequence diagram of an MCP client signing in through the OAuth proxy and Logto" %}

The flow falls into four parts:

- **Discovery (1–4)**: The client gets a `401`, reads both metadata documents, and registers. All of this happens without the user.
- **Consent and sign-in (5–10)**: The browser opens the proxy's `/authorize` endpoint. The proxy shows a consent page once per browser, then redirects to Logto with the parameters Logto needs. We'll configure them shortly.
- **Code exchange (11–13)**: Logto redirects back to `/auth/callback`. The proxy exchanges the code, receives a Logto JWT and a refresh token, and stores them encrypted.
- **Client tokens (14–18)**: The client receives a code from the proxy, exchanges it at the proxy's `/token` endpoint, and calls `/mcp` with the FastMCP token.

One detail that's easy to miss: the Logto tokens never reach the client. If a client token leaks, it's useless without the proxy's state.

## 1. Configure Logto

Our example server runs at `http://127.0.0.1:8001`, and the MCP endpoint is `http://127.0.0.1:8001/mcp`. Keep these two URLs in mind. Logto compares them exactly, including the scheme and port.

In the Logto Admin Console:

1. **API resources > Create API resource**. Set **API identifier** to `http://127.0.0.1:8001/mcp`. This value becomes the `aud` claim of the access token. Set **Access token expiration time** to `3600` seconds.
2. In the resource's **Permissions** tab, add `notes:read` and `notes:write`.
3. **Roles > Create role**. Create a `notes-viewer` role with `notes:read`, and a `notes-editor` role with both permissions. Leave them as non-default roles, so access is granted only by assignment.
4. **Applications > Create application > Native app**. Native apps are public clients that use PKCE and have no secret. Add one **Redirect URI**: `http://127.0.0.1:8001/auth/callback`. Under **Refresh token**, enable **Always issue refresh token** and **Refresh token rotation**. Copy the **App ID**.
5. In **User management**, create a user and assign one of the roles. A user without a role is useful for testing too.

Then check that Logto publishes its OpenID Connect discovery document and keys. Replace `auth.example.com` with your Logto endpoint:

```bash
curl -s https://auth.example.com/oidc/.well-known/openid-configuration
curl -s https://auth.example.com/oidc/jwks
```

The issuer is `https://auth.example.com/oidc`. By default, Logto signs access tokens with ES384, so you should see an `EC` key in the JWKS.

## 2. Write the server

Install FastMCP. The code below was checked against FastMCP 4.1.3, which requires Python 3.10 or later:

```bash
pip install "fastmcp>=4.1,<5"
```

Here's the complete `server.py`. It has two tools: anyone with `notes:read` can list notes, and only `notes:write` can add one.

```python
import os

from fastmcp import FastMCP
from fastmcp.server.auth import require_scopes
from fastmcp.server.auth.oidc_proxy import OIDCProxy
from fastmcp.server.auth.providers.jwt import JWTVerifier

ISSUER = os.environ["LOGTO_ISSUER"]          # e.g. https://auth.example.com/oidc
PUBLIC_URL = os.environ["MCP_PUBLIC_URL"]    # e.g. http://127.0.0.1:8001
RESOURCE = f"{PUBLIC_URL}/mcp"               # must equal the Logto API identifier
SCOPES = ["notes:read", "notes:write"]

verifier = JWTVerifier(
    jwks_uri=f"{ISSUER}/jwks",
    issuer=ISSUER,
    audience=RESOURCE,
    algorithm="ES384",
)

auth = OIDCProxy(
    config_url=f"{ISSUER}/.well-known/openid-configuration",
    client_id=os.environ["LOGTO_APP_ID"],
    token_endpoint_auth_method="none",
    jwt_signing_key=os.environ["MCP_JWT_SIGNING_KEY"],
    token_verifier=verifier,
    base_url=PUBLIC_URL,
    valid_scopes=SCOPES,
    require_authorization_consent="remember",
    forward_resource=False,
    extra_authorize_params={
        "resource": RESOURCE,
        "scope": "openid offline_access " + " ".join(SCOPES),
        "prompt": "login consent",
    },
    extra_token_params={"resource": RESOURCE},
)

mcp = FastMCP("Team Notes", auth=auth)
NOTES: list[str] = ["Release checklist is in the wiki"]


@mcp.tool(auth=require_scopes("notes:read"))
def list_notes() -> list[str]:
    """List the team's notes."""
    return NOTES


@mcp.tool(auth=require_scopes("notes:write"))
def add_note(text: str) -> str:
    """Add a note for the team."""
    NOTES.append(text)
    return f"Saved. There are now {len(NOTES)} notes."


if __name__ == "__main__":
    mcp.run(transport="http", host="127.0.0.1", port=8001)
```

Most of these arguments are standard FastMCP settings. The ones you'll want to understand are the Logto-specific parameters:

- **`resource` on authorize and token requests**: Logto issues a signed JWT for an API only when the request names the API resource ([RFC 8707](https://www.rfc-editor.org/rfc/rfc8707.html)). Without it, you get an opaque token that the verifier can't check. `extra_token_params` sends it on the code exchange and on refresh.
- **`forward_resource=False`**: The proxy always sends its own fixed resource rather than whatever the client asked for.
- **`openid offline_access` with `prompt=consent`**: In the Logto version used here, this combination was needed to get a refresh token. Without one, users have to sign in again when the Logto token expires.
- **`prompt=login`**: Logto shows the sign-in page even if the browser already has a Logto session. This comes in handy when you want to switch to another account.
- **`token_endpoint_auth_method="none"`**: The Native app has no secret, so the proxy uses PKCE alone toward Logto.
- **`require_authorization_consent="remember"`**: The proxy shows its consent page once and skips it on return visits from an approved client. FastMCP warns at startup that `True`, which asks every time, gives the strongest protection. Use `True` if the extra click is acceptable.
- **`jwt_signing_key`**: The proxy signs its own tokens with this key and derives the storage encryption key from it. Treat it as a secret and keep it stable. If you change it, everyone is signed out.

There's one more thing to notice in the tool decorators. `require_scopes("notes:write")` doesn't only block the call. Users without that scope don't see `add_note` in the tool list at all.

## 3. Run it locally

The server reads its settings from environment variables. Generate a random signing key once and store it outside the repository. In PowerShell:

```powershell
$bytes = New-Object byte[] 48
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:MCP_JWT_SIGNING_KEY = [Convert]::ToBase64String($bytes)

$env:LOGTO_ISSUER   = "https://auth.example.com/oidc"
$env:MCP_PUBLIC_URL = "http://127.0.0.1:8001"
$env:LOGTO_APP_ID   = "<your Logto App ID>"
$env:FASTMCP_HOME   = "$PWD\.fastmcp-local"
python server.py
```

On Linux or macOS, use `export` and generate the key with `openssl rand -base64 48`. `FASTMCP_HOME` is where the proxy keeps its encrypted state. Add `.fastmcp-local/` to `.gitignore`.

Remember the two URLs we registered in Logto? The port must stay `8001`. If you start the server on another port, Logto rejects the redirect URI.

Now check the server from another terminal before you involve a client:

```bash
curl -si -X POST http://127.0.0.1:8001/mcp
curl -s http://127.0.0.1:8001/.well-known/oauth-protected-resource/mcp
curl -s http://127.0.0.1:8001/.well-known/oauth-authorization-server
```

The first request should return `401` with this header:

```text
www-authenticate: Bearer resource_metadata="http://127.0.0.1:8001/.well-known/oauth-protected-resource/mcp"
```

There's the pointer the client follows in step 1 of the sign-in flow. The protected resource metadata names the proxy itself as the authorization server:

```json
{
  "resource": "http://127.0.0.1:8001/mcp",
  "authorization_servers": ["http://127.0.0.1:8001/"],
  "scopes_supported": ["notes:read", "notes:write"],
  "bearer_methods_supported": ["header"]
}
```

In the authorization server metadata, look for `registration_endpoint` and `"client_id_metadata_document_supported": true`. Those two fields are why the client won't ask for a client ID.

## 4. Connect VS Code

Add the server to `.vscode/mcp.json`:

```json
{
  "servers": {
    "team-notes": {
      "type": "http",
      "url": "http://127.0.0.1:8001/mcp"
    }
  }
}
```

Start the server from the editor. When VS Code says the server needs authentication, click **Authenticate**. The browser opens the proxy's consent page. Click **Allow Access**, then sign in on the Logto page. Back in VS Code, try a prompt such as:

```text
List the team notes, then add a note: "Demo moved to Friday".
```

With the `notes-editor` role, the assistant can call both tools. Sign in as a `notes-viewer` user, and you'll see that only `list_notes` is available.

What if VS Code still asks for a client ID? It probably cached an earlier failed attempt. Run **MCP: Remove Dynamic Authentication Providers**, remove the entry for `127.0.0.1:8001`, and start the server again.

For Claude, add the server URL as a custom connector, keep the default OAuth settings, and click **Connect**. Claude can't reach a server on your own `127.0.0.1`, though, so you'll need a public HTTPS URL first. We'll come to that at the end.

## How each request is authorized

After sign-in, every call to `/mcp` goes through the same checks:

{% image /assets/images/logto/mcp-oauth-request-check.svg, width=960px, alt="Flowchart of the token and scope checks for each MCP request" %}

The FastMCP token only proves that the client signed in through the proxy. The decision is based on the Logto JWT behind it: the signature from the JWKS, the issuer, the audience, and the expiry. When the Logto token expires, the proxy refreshes it with the stored refresh token. As long as the user still exists in Logto, the client doesn't notice.

The scopes in the token come from the user's roles:

| Logto role | Scopes in the token | What the user can do |
| --- | --- | --- |
| `notes-editor` | `notes:read notes:write` | List and add notes |
| `notes-viewer` | `notes:read` | List notes only; `add_note` is hidden |
| No role | None of the `notes:*` scopes | Sign-in succeeds, but no tools are available |

The last row is worth a closer look. Because the proxy always requests `openid`, Logto lets a user without a role sign in. This user sees an empty tool list, which can be confusing in a chat. If you'd rather explain the problem, add a FastMCP middleware that raises a `ToolError` with a message such as "Ask an administrator to assign a notes role" when `notes:read` is missing. In that case, keep the tools visible to such users so the call reaches the middleware.

To revoke access, remove the role or suspend the user in Logto. The next refresh returns a token without the scope or fails, so the change takes effect within the token lifetime (3600 seconds in our setup). To sign out everyone at once, rotate `MCP_JWT_SIGNING_KEY` or delete the `FASTMCP_HOME` directory.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Logto says `redirect_uri` didn't match | The redirect URI in Logto differs from `<MCP_PUBLIC_URL>/auth/callback` | Match the scheme, host, port, and path exactly |
| Logto rejects the resource or target | The API identifier differs from `<MCP_PUBLIC_URL>/mcp` | Fix the API identifier |
| Sign-in works, but every request is `401` | Audience, issuer, or algorithm mismatch, or the server can't reach `<issuer>/jwks` | Check the API identifier, the `algorithm`, and outbound HTTPS |
| Users must sign in again after about an hour | Logto didn't issue a refresh token | Enable **Always issue refresh token** and keep `offline_access` with `prompt=consent` |
| Everyone is signed out after a restart | The signing key changed or `FASTMCP_HOME` was empty | Keep both stable |

## Before you leave localhost

Running on `127.0.0.1` keeps the example simple. When you're ready to share the server, choose a platform that gives you HTTPS and a persistent volume, and check these points:

- Use an HTTPS public URL, and create a separate Logto API resource and redirect URI for it. Set `MCP_PUBLIC_URL` to the new base URL.
- Store `MCP_JWT_SIGNING_KEY` in a secret manager, not in the image or the repository.
- Mount `FASTMCP_HOME` on a private, persistent volume. Run a single instance, or configure shared storage with the `client_storage` option.
- Route every path to the server, not only `/mcp`. The OAuth endpoints are `/authorize`, `/consent`, `/token`, `/register`, `/auth/callback`, and `/.well-known/*`.
- Verify with the same three `curl` commands, using the public URL.

## Summary

If your identity provider can't register MCP clients, the MCP server can do it for them. FastMCP's `OIDCProxy` speaks DCR and CIMD to the client and talks to Logto as one Native app, while Logto keeps users, roles, and sign-in. Most of the effort goes into a few Logto details: send `resource` everywhere, ask for `offline_access` with consent, and keep the URLs identical in Logto and the server.

The trade-off is state. The proxy holds encrypted tokens, so treat its signing key and storage directory like any other credential store. Once that's in place, try it with a second test user: assign `notes-viewer`, sign in again, and confirm that `add_note` has disappeared from the tool list.
