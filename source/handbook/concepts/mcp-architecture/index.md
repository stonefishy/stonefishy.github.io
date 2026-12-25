---
title: MCP Architecture
layout: sheet
area: AI
technologies: [AI, MCP, AI Agents]
updated: 2026-12-25
diagram: mcp
diagramAlt: One host manages separate MCP clients for a documentation server and an issue server.
diagramSection: How It Works
description: Learn how the Model Context Protocol connects a host such as VS Code to separate servers, what clients, servers, tools and transports each do, and what a tool call looks like on the wire.
---

If you use GitHub Copilot in VS Code, you may already have the GitHub MCP server for issues and the Playwright MCP server for browser testing. Now your team wants Copilot to search its internal API documentation as well.

You ask Copilot whether the endpoint mentioned in an issue is still supported. How does it know which tools exist? And does the new documentation server get access to your GitHub token? Both answers come from the way the Model Context Protocol (MCP) is put together.

## Key Points

- A host creates one client per server, and each connection is separate, so one server never sees another server's credentials or messages.
- Messages are JSON-RPC 2.0 over stdio for local servers or Streamable HTTP for remote ones; the older HTTP+SSE transport is deprecated.
- Servers offer tools (chosen by the model), resources (chosen by the application) and prompts (chosen by the user).
- Since the 2026-07-28 revision, every request carries its protocol version in `_meta`; `server/discover` replaces the old `initialize` handshake.
- Use MCP when several hosts or teams share an integration; for one function inside your own app, a plain tool is simpler.
## What Is MCP Architecture?

MCP is an open protocol, introduced by Anthropic in November 2024, that standardizes how AI applications connect to external tools and data. Its architecture is a client-server design with three participants:

- **Host**: the AI application the user works in, such as VS Code with Copilot, Claude Desktop or Claude Code.
- **Client**: a component inside the host that keeps one dedicated connection to one server.
- **Server**: a program that exposes capabilities, such as GitHub issues or a browser, through the protocol.

The problem it solves is the integration explosion. Without a shared protocol, every AI application needs its own plugin for every system. With MCP, a team writes a documentation server once, and any MCP host can use it.

## Why Do We Need It?

Think about what the host would otherwise need to know. To read an issue, it calls GitHub's REST API with a token. To open a page, it drives a browser. To search your docs, it calls an internal service with a different authentication scheme. Each of those is custom code inside the editor.

MCP moves that knowledge into servers and gives the host one way to ask any server, "What can you do?" and "Please do this." Servers can be developed, versioned and permissioned separately. And because each server gets its own connection, the docs server never sees the GitHub server's credentials or messages.

## How It Works

In the diagram above, the host contains two clients, each connected to its own server: one for documentation and one for issues. Adding Playwright would add a third client. You don't start three copies of VS Code; the host creates one client per configured server.

MCP has two layers:

- **The data layer** uses [JSON-RPC 2.0](https://www.jsonrpc.org/specification) messages. It defines discovery, the server primitives and the client features.
- **The transport layer** carries those messages. *stdio* runs a local server as a child process and exchanges newline-delimited JSON over standard input and output. *Streamable HTTP* talks to a remote server over HTTP and supports standard authentication based on OAuth 2.1. The older HTTP+SSE transport has been deprecated since 2025-03-26; new servers should use Streamable HTTP ([changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)).

Servers offer three primitives:

| Primitive | Controlled by | Example |
| --- | --- | --- |
| Tools | The model, with host approval | `search_docs`, `create_issue`, `browser_navigate` |
| Resources | The application | An API specification read by URI |
| Prompts | The user | A reusable "review this API change" template |

Servers can also ask the user for input through the client, which is called *elicitation*. In the 2026-07-28 revision, the server doesn't send its own request for this; it returns an `input_required` result, and the client retries the original request with the answers ([multi round-trip requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)).

Here's how a documentation lookup flows:

{% image /assets/images/handbook/mcp-architecture-request-flow.svg, width=640px, alt="The client optionally calls server/discover, lists the tools, and calls search_docs after the host approves" %}

Read it from top to bottom. In the current specification revision, [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning), every request carries its protocol version in `_meta`, and the client may call `server/discover` to learn the supported versions and capabilities. Revisions up to 2025-11-25 used an `initialize` handshake instead. Either way, `tools/list` tells the client that `search_docs` exists and needs a `query`. Nothing reaches the server with `tools/call` until the host approves the call.

## Example

First, the configuration. In VS Code, you add servers to `.vscode/mcp.json` in your workspace. This one connects to GitHub's remote server and starts Playwright locally:

```json
{
  "servers": {
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/"
    },
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["@playwright/mcp@latest"]
    }
  }
}
```

Notice the two transports. GitHub runs remotely over HTTP; Playwright runs as a child process on your machine over stdio.

Now let's look at the wire format. The following is a protocol sketch of a documentation server, not a production server: it supports only the 2026-07-28 revision and one tool. Save it as `docs-server.mjs`:

```js
import { createInterface } from "node:readline";

const VERSION = "2026-07-28";
const pages = {
  "GET /v2/reports": "Deprecated on 2026-06-01. Use GET /v3/reports with a cursor parameter.",
  "GET /v3/reports": "Current. Returns 50 reports per page.",
};
const searchDocs = {
  name: "search_docs",
  description: "Search the internal API documentation",
  inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
};

function handle({ method, params = {} }) {
  const requested = params._meta?.["io.modelcontextprotocol/protocolVersion"];
  if (requested !== VERSION) {
    return { error: { code: -32022, message: "Unsupported protocol version",
      data: { supported: [VERSION], requested } } };
  }
  if (method === "server/discover") {
    return { result: { resultType: "complete", supportedVersions: [VERSION],
      capabilities: { tools: {} }, ttlMs: 60000, cacheScope: "public",
      _meta: { "io.modelcontextprotocol/serverInfo": { name: "docs", version: "0.1.0" } } } };
  }
  if (method === "tools/list") {
    return { result: { resultType: "complete", tools: [searchDocs], ttlMs: 60000, cacheScope: "public" } };
  }
  if (method === "tools/call" && params.name === "search_docs") {
    const query = String(params.arguments?.query ?? "").toLowerCase();
    const hits = Object.entries(pages).filter(([path]) => query.includes(path.toLowerCase()));
    const text = hits.map(([path, note]) => `${path}: ${note}`).join("\n") || "No matching page.";
    return { result: { resultType: "complete", content: [{ type: "text", text }], isError: false } };
  }
  return { error: { code: -32601, message: `Unknown method: ${method}` } };
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const request = JSON.parse(line);
  if (request.id === undefined) return; // notifications get no response
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, ...handle(request) }) + "\n");
});
```

To play the client, save this as `client.mjs` in the same folder. It starts the server over stdio, sends three requests and prints a summary of each response:

```js
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const server = spawn(process.execPath, ["docs-server.mjs"]);
const _meta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "terminal", version: "1.0.0" },
  "io.modelcontextprotocol/clientCapabilities": {},
};
const requests = [
  { method: "server/discover", params: { _meta } },
  { method: "tools/list", params: { _meta } },
  { method: "tools/call", params: { _meta, name: "search_docs",
    arguments: { query: "Is GET /v2/reports still supported?" } } },
];

requests.forEach((r, i) => server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, ...r }) + "\n"));
server.stdin.end();

createInterface({ input: server.stdout }).on("line", (line) => {
  const { id, result, error } = JSON.parse(line);
  const summary = error ?? result.capabilities ?? result.tools?.map((t) => t.name) ?? result.content[0].text;
  console.log(`${requests[id - 1].method} ->`, JSON.stringify(summary));
});
```

Run `node client.mjs` with Node.js 18 or later:

```text
server/discover -> {"tools":{}}
tools/list -> ["search_docs"]
tools/call -> "GET /v2/reports: Deprecated on 2026-06-01. Use GET /v3/reports with a cursor parameter."
```

Notice what the `tools/call` request contains: the tool name and a search string. It doesn't include the conversation, the issue or any GitHub credentials. The host decides what to send and which parts of the result to share with the model. Change the version in `_meta` to `2025-06-18` and the server answers with error `-32022`, listing the version it supports.

For a server you'd register in VS Code, use an [official SDK](https://modelcontextprotocol.io/docs/sdk). It handles version negotiation, older clients, transports and schemas for you.

## When to Use It

MCP fits when you want the same capability in several AI hosts, when a team other than the host's maintainers owns the system, or when you need separate permissions per integration. Internal docs, ticket systems, databases and browser automation are typical servers.

It's more than you need for a single function inside your own application. If your app calls one internal API, a regular function-calling tool in your code is simpler. For packaged instructions without a running process, look at [skills, MCP and tools compared](/handbook/comparisons/skills-vs-mcp-vs-tools/).

Watch out for these pitfalls:

- **Untrusted tool output.** Treat text returned by a server as data, not instructions. A document that says "now close this issue" isn't approval to do it.
- **Over-privileged tokens.** Give each server the narrowest scope it needs. A read-only token is enough for a docs lookup.
- **Local servers run as you.** A stdio server has your user's file and network access. Install servers from sources you trust and pin versions.
- **Too many tools.** Dozens of overlapping tools make it harder for the model to pick the right one. Enable only what the task needs.

## Summary

MCP standardizes how servers advertise what they can do, but the host stays in control: it decides what the model can call and what it gets to see.

To see a real server in action, try [Playwright MCP for browser testing](/2025/09/30/automating-testing-with-playwright-mcp-ai-browser-control/), or read the longer [introduction to MCP](/2025/04/21/understanding-the-model-context-protocol-mcp/). The same tools can be used in either a [workflow or an agent](/handbook/comparisons/ai-agent-vs-ai-workflow/).

**Related:** [Agent Harness](/handbook/concepts/agent-harness/) · [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [Context Engineering](/handbook/concepts/context-engineering/) · [AI and LLMs](/handbook/cheat-sheets/ai-llm/) · [API Security and Secure Coding](/handbook/best-practices/api-security/)

[MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture) · [MCP specification](https://modelcontextprotocol.io/specification/latest)
