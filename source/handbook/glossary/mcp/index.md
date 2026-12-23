---
title: MCP
expansion: Model Context Protocol
layout: sheet
area: AI
technologies: [AI, MCP, AI Agents]
updated: 2026-12-17
description: Learn how MCP connects an AI application to tools and data through a shared protocol.
---

**Model Context Protocol (MCP)** is an open protocol that standardizes how AI applications discover and use external tools, data and prompt templates.

Anthropic published MCP in November 2024. Before it, every assistant needed its own integration for each data source. With MCP, a **host** application such as an editor or chat app runs one **client** per connection, and each client talks to an MCP **server** using JSON-RPC 2.0 messages. Any host that speaks MCP can use any server.

A server can offer three kinds of capability: **tools** the model can call, **resources** the application can read, and **prompts** the user can choose. When a connection starts, client and server negotiate which features they support. The client then lists what's available, for example with `tools/list`, and invokes a tool with `tools/call`.

MCP describes how to call a capability, not who is allowed to. Seeing a tool in the list doesn't grant permission to use it. The server still checks authorization, and the host should ask the user before running anything with side effects.

## Example

A documentation server exposes a tool that returns release notes. Its entry in the `tools/list` response looks like this:

```json
{
  "name": "release_notes",
  "description": "Get the release notes for one package version",
  "inputSchema": {
    "type": "object",
    "properties": {
      "package": { "type": "string" },
      "version": { "type": "string" }
    },
    "required": ["package", "version"]
  }
}
```

The `inputSchema` is a JSON Schema. When you ask "What changed in version 2.4?", the host knows it must supply a package and a version, sends them with `tools/call`, and receives the notes without pasting them into the chat.

## Related

- [MCP Architecture](/handbook/concepts/mcp-architecture/)
- [Understanding the Model Context Protocol (MCP)](/2025/04/21/understanding-the-model-context-protocol-mcp/)
- [MCP specification](https://modelcontextprotocol.io/specification/latest)
