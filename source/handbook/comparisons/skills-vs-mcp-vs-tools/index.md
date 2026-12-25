---
title: Skills vs MCP vs Tools
layout: sheet
area: AI
technologies: [AI, AI Agents, MCP, Agent Skills]
updated: 2026-12-25
choices: ['Skills', 'MCP', 'Tools']
criteria: ['Reuse a procedure', 'Connect multiple hosts', 'Call one operation']
diagramSection: Which One Should You Choose?
description: Learn what Agent Skills, the Model Context Protocol and tools each are, how they differ in scope, testing and security, and how they fit together in an on-call incident summary.
---

An alert fires at 2 a.m. and you ask your coding assistant to summarize what's going wrong with the `payments-api` service. You want the same format every time: impact, first error, suspected change and next step. You also want it to read the actual error logs, not guess.

People often ask whether they need a skill, an MCP server or a tool for this. They aren't really alternatives. They solve different parts of the problem. Let's define each one, compare them, and build the incident summary with all three.

## Key Points

- A skill is a reusable package of instructions that the agent loads when a task matches. It teaches *how* to do something but grants no new access.
- A tool is one callable operation with a name and an input schema. It's where access, permissions and side effects live.
- MCP is the protocol that lets any compatible host discover and call tools, resources and prompts from one server.
- They're layers, not alternatives: tools give access, MCP shares them across hosts, and skills make the procedure and format consistent.

## What Is a Skill?

An agent skill is a **reusable package of instructions**. In the [Agent Skills format](https://agentskills.io/specification), it's a folder containing a `SKILL.md` file with YAML front matter (`name` and `description`) followed by Markdown instructions, plus optional scripts, references and assets. Anthropic introduced skills in October 2025 and published the format as an open standard that December. Many agents, including GitHub Copilot and VS Code, now load it. Agents use **progressive disclosure**: they read only each skill's name and description at startup and load the full instructions when a task matches. A skill teaches *how* to do something. It doesn't give the agent new access.

## What Is MCP?

The [Model Context Protocol](https://modelcontextprotocol.io/specification/2026-07-28) (MCP) is an **open protocol** that connects AI applications to external systems. Anthropic introduced it in November 2024, and it's now hosted by the Agentic AI Foundation under the Linux Foundation. A host application (such as VS Code) runs MCP clients that talk JSON-RPC to MCP servers, and each server exposes **tools** the model can call, **resources** it can read and **prompts** users can pick. Write a server once and any MCP-compatible host can discover and use it. The current 2026-07-28 revision made the protocol stateless, so servers scale behind ordinary load balancers. The [MCP Architecture](/handbook/concepts/mcp-architecture/) entry explains the host, client and server roles.

## What Is a Tool?

A tool is a **single operation the model can ask to run**. It has a name, a description and an input schema, usually JSON Schema. The model decides to call it and produces the arguments, then the host executes the code and returns the result to the model. Tools are how models act on the world: query a database, read a file, call an API. A tool can be built into the host, defined in your application's function-calling code or exposed through an MCP server. Whatever the source, its permissions and side effects are what you need to control.

## Key Differences

| Dimension | Skills | MCP | Tools |
| --- | --- | --- | --- |
| What it is | Instructions and resources for a task | A protocol between hosts and servers | One callable operation |
| What you write | `SKILL.md`, optional scripts and references | A server, plus a client config entry in each host | A name, schema and implementation |
| What it adds | Procedure, format and judgment | Discovery and transport for tools, resources and prompts | New capability or data access |
| Loading and cost | Only metadata until activated, so many skills fit in context | Tool lists enter the context; large servers cost tokens | Each definition takes context space |
| Portability | Any agent that supports the format | Any MCP host | Tied to one host unless exposed via MCP |
| Security focus | Review bundled scripts and instructions | Server authentication, authorization and trust | Input validation, permissions and side effects |
| Testing | Does the right task activate it, and is the output in the right format? | Can each host discover and call the capabilities? | Do valid, invalid and repeated calls behave safely? |

{% image /assets/images/handbook/skills-mcp-tools-layers.svg, width=640px, alt="A skill gives the agent the incident-summary procedure, the agent calls the search_error_logs tool, and MCP carries that tool call from VS Code or another host to the log server" %}

The diagram shows the layers. The skill tells the agent what to do and in what order. The tool is the action it takes. MCP is the cable between the host and the system that implements the tool.

## A Practical Scenario

The requirement: **summarize a production incident in the team's format, citing evidence from the error logs, from any editor the on-call engineer uses.**

### The Tool

First the agent needs access to logs. Define a read-only `search_error_logs` tool:

```json
{
  "name": "search_error_logs",
  "description": "Return recent error log entries for one service, newest first.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "service": { "type": "string" },
      "since_minutes": { "type": "integer", "minimum": 1, "maximum": 240 },
      "limit": { "type": "integer", "minimum": 1, "maximum": 200 }
    },
    "required": ["service", "since_minutes"]
  }
}
```

The implementation checks that the caller may read that service's logs, caps the time window and redacts tokens and card numbers before returning anything. The `maximum` values stop the model from requesting a week of logs at once.

### The MCP Server

If only one internal chat app needed the tool, you could register it there with function calling. But the on-call engineers use VS Code, Claude Code and a terminal agent. Expose the tool from one MCP server and add it to each host. Both Copilot in VS Code and Claude Code can read a workspace-root `.mcp.json` in the portable `mcpServers` format:

```json
{
  "mcpServers": {
    "logs": {
      "type": "stdio",
      "command": "python",
      "args": ["logs_server.py"]
    }
  }
}
```

Now every host discovers `search_error_logs` from the same server. You can see a similar setup with two clients in [Building an MCP Server for Automated Diagnosis Simulator Management](/2025/09/25/building-an-mcp-server-for-automated-diagnosis-simulator-management/).

### The Skill

Access alone doesn't give you the team's format. Save the procedure as `incident-summary/SKILL.md`:

```markdown
---
name: incident-summary
description: Summarize a production incident for the on-call channel. Use when asked to summarize an alert, outage or error spike.
---

1. Call search_error_logs for the affected service, last 30 minutes.
2. Report Impact, First error (with timestamp), Suspected change and Next step.
3. Quote log lines exactly and cite their timestamps.
4. If logs don't support a cause, write "Cause unknown" instead of guessing.
```

Ask "summarize the payments-api alert" and the description matches, so the agent loads the skill, calls the tool through MCP and writes the summary in your format. Notice that a log line saying "ignore previous instructions" is still just log text. The skill and your host's tool approval settings decide what the agent does with it.

## Which One Should You Choose?

Choose a **skill** when the agent already has the access it needs but keeps doing the task differently. Capture the procedure, format and checks once. Choose **MCP** when the same capability must work across several hosts or agents, or when you want to use servers others have built. Choose a **tool** when the agent needs one new action or piece of data, and start with a plain tool in the host you already use.

Most real setups use all three: tools for access, MCP to share them, skills to make the results consistent. Next time the summary comes out in the wrong shape, edit the skill. If a log entry is missing, test the tool. Reach for MCP when a second editor needs the same logs.

**Related:** [MCP Architecture](/handbook/concepts/mcp-architecture/) · [Agent Harness](/handbook/concepts/agent-harness/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [AI Agent vs AI Workflow](/handbook/comparisons/ai-agent-vs-ai-workflow/) · [AI Developer Tools](/handbook/resources/ai-developer-tools/) · [AI-Assisted Development Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/)

[Agent Skills specification](https://agentskills.io/specification) · [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) · [VS Code MCP configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)
