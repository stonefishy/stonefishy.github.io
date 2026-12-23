---
title: MCP Servers
layout: sheet
area: AI
technologies: [AI, MCP, GitHub, Playwright]
updated: 2026-10-02
description: A curated list of MCP servers and tooling for code, browsers and documentation, with the permissions to check before connecting each one.
---

An [MCP](/handbook/glossary/mcp/) server exposes tools and data to an AI assistant through the Model Context Protocol: reading GitHub issues, driving a browser or looking up documentation. Your client connects to the server and the model decides when to call its tools. If you want the bigger picture first, read [MCP Architecture](/handbook/concepts/mcp-architecture/).

This list covers servers for code, browsers and documentation, plus where to find others and how to inspect one. Every entry is published by the organization that owns the underlying product or by the MCP project itself, is documented, and lets you limit what it can do. That last point matters: a connected server acts with your credentials.

## Finding Servers

### MCP Registry

The [MCP Registry](https://registry.modelcontextprotocol.io/) is the official catalog of publicly available MCP servers, run by the MCP project.

**Best for:** checking whether a server exists for a product and who publishes it.

**Why I recommend it:** It's the place the MCP project itself points to for discovery, so you're less likely to land on an unofficial copy of a popular server. Still check the publisher and source repository before you install anything.

**Start with:** the search box on the home page, with **Show only latest versions** checked, for a product you already use. The [registry docs on GitHub](https://github.com/modelcontextprotocol/registry/tree/main/docs) explain how servers are published.

## Code and Project Data

### GitHub MCP Server

The [GitHub MCP Server](https://github.com/github/github-mcp-server) is GitHub's official server for issues, pull requests, repositories and Actions.

**Best for:** letting an assistant read an issue thread, review a pull request or check a workflow run.

**Why I recommend it:** You can enable only the toolsets you need, and read-only mode disables write tools even if you request them. Start read-only and add write access when you have a specific reason.

**Start with:** the [Server Configuration Guide](https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md), section **Read-Only Mode**.

### Filesystem Reference Server

The [Filesystem server](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem) is a reference implementation that gives an assistant file operations inside directories you allow.

**Best for:** clients that can't read local files on their own, and for learning how MCP tools are defined.

**Why I recommend it:** It's small and readable. The [servers repository](https://github.com/modelcontextprotocol/servers) describes these as educational reference implementations, not production-ready servers, so treat it as a starting point. Note that it can write and edit files inside the allowed directories, not just read them.

**Start with:** the **Directory Access Control** section of its README.

## Browser and Testing

### Playwright MCP

[Playwright MCP](https://github.com/microsoft/playwright-mcp) is Microsoft's server for browser automation with Playwright.

**Best for:** reproducing a UI bug or running an exploratory test from a natural-language description.

**Why I recommend it:** It works from the page's accessibility tree instead of screenshots, so it doesn't need a vision model to find a button. The `--isolated` option keeps the browser profile in memory so test sessions don't touch your real one. There's a full walkthrough in [Automation Testing with Playwright MCP](/2025/09/30/automating-testing-with-playwright-mcp-ai-browser-control/).

**Start with:** **Playwright MCP vs Playwright CLI** in the README, then **User profile** and the `--isolated` option under **Configuration**.

### Chrome DevTools MCP

[Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) lets an assistant control Chrome and use DevTools for debugging and performance analysis.

**Best for:** questions about why a page is slow or which request failed.

**Why I recommend it:** It records performance traces, reads network requests and console messages with source-mapped stack traces. That's the evidence you'd collect by hand in DevTools. The README notes that performance tools may send trace URLs to the Chrome UX Report (CrUX) API, so check that before using it on internal sites.

**Start with:** the tools list in the README, then a performance trace on a public page.

## Documentation Lookup

### Microsoft Learn MCP Server

The [Microsoft Learn MCP Server](https://learn.microsoft.com/en-us/training/support/mcp) gives assistants search and fetch access to official Microsoft documentation.

**Best for:** Azure, .NET and Microsoft 365 questions where you want answers grounded in current docs.

**Why I recommend it:** It's a remote endpoint at `https://learn.microsoft.com/api/mcp` with no authentication, and it only reads public documentation. That makes it one of the lowest-risk servers to connect.

**Start with:** **How the Learn MCP Server works**, then **Limitations**.

### Context7

[Context7](https://github.com/upstash/context7) from Upstash supplies up-to-date, version-specific library documentation and code examples to coding assistants.

**Best for:** fast-moving libraries where the model's training data is out of date.

**Why I recommend it:** It targets a common failure: generated code that uses an API from an older major version. Adding `use context7` to a prompt pulls current examples into the conversation.

**Start with:** the README's installation section for your client.

## Building and Debugging

### MCP Inspector

The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) is the MCP project's tool for testing and debugging servers.

**Best for:** seeing exactly which tools, resources and prompts a server exposes before you connect it to an assistant.

**Why I recommend it:** Run `npx @modelcontextprotocol/inspector` and call each tool by hand. That shows you write operations hidden behind friendly names, and it's the quickest way to debug a server you're building.

**Start with:** the [Inspector documentation](https://modelcontextprotocol.io/docs/tools/inspector).

## How to Choose

Start from the data the assistant is missing. Issues and pull requests point to the GitHub server; a live page points to Playwright MCP or Chrome DevTools MCP; library or Azure questions point to Context7 or Microsoft Learn.

Then minimize access. Prefer read-only modes and remote servers that only read public data, and open any new server in the Inspector to see its full tool list first. If you're building your own, see [Building an MCP Server for Automated Diagnosis Simulator Management](/2025/09/25/building-an-mcp-server-for-automated-diagnosis-simulator-management/). When a task needs instructions rather than data, an [Agent Skill](/handbook/resources/agent-skills/) is often the better fit.
