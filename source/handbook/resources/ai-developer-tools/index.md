---
title: AI Developer Tools
layout: sheet
area: AI
technologies: [AI, GitHub Copilot, MCP, Agent Skills, Ollama]
updated: 2026-12-25
description: A curated list of coding assistants, terminal agents, local model runners, MCP servers and Agent Skills resources, with what each one is best at and what to check before you trust it.
---

AI developer tools now come in four layers: the assistant or agent you talk to, the model it runs on, the [MCP](/handbook/glossary/mcp/) servers that give it data and actions, and the skills that teach it a repeatable procedure. One tool per layer is usually enough; five per layer means you spend more time configuring than coding.

Every item here is published by the organization that owns the product or the open standard, has official documentation, and had commits or releases in November or December 2026. I also preferred tools that say what runs locally and how to limit permissions. Whatever you choose, review the output like any other change; the [AI-Assisted Development Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/) cover what to check.

## Coding Assistants and Terminal Agents

### GitHub Copilot

[GitHub Copilot](https://docs.github.com/en/copilot) is GitHub's assistant for completions, chat and agent tasks in the editor, on GitHub and in the terminal through [Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/overview).

**Best for:** day-to-day coding in VS Code, JetBrains IDEs or Visual Studio, plus terminal work on the same subscription.

**Why I recommend it:** Repository instructions and skills you write once apply across the editor, the CLI and pull requests. In the CLI you confirm that you trust a folder before a session starts, and tools that modify or execute files can require approval.

**Start with:** the **Get started** section, then **Using Copilot CLI**.

### Claude Code

[Claude Code](https://code.claude.com/docs/en/overview) is Anthropic's agentic coding tool that reads your project, edits files and runs commands from the terminal.

**Best for:** multi-file changes where the agent needs to find related code and run your tests itself.

**Why I recommend it:** Its [permission settings](https://code.claude.com/docs/en/permissions) let you allow specific commands per project, so it can run `npm test` on its own while you still approve every file edit.

**Start with:** the overview, then the permissions page before you widen any rule.

### OpenAI Codex CLI

[Codex CLI](https://github.com/openai/codex) is OpenAI's open-source coding agent that runs locally in your terminal.

**Best for:** an agent whose client code you can read and audit.

**Why I recommend it:** The client is Apache-2.0 licensed, so you can see how it handles commands, approvals and requests to the model instead of taking them on trust. You can sign in with a ChatGPT plan.

**Start with:** **Installing and running Codex CLI** in the README.

## Local Model Runners

### Ollama

[Ollama](https://docs.ollama.com/) downloads and runs open-weight models on your machine behind a local HTTP API.

**Best for:** experiments where code or data must not leave your laptop.

**Why I recommend it:** One command pulls and runs a model, and its [OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility) layer supports a subset of the OpenAI API, so many existing clients only need a new base URL.

**Start with:** the [Quickstart](https://docs.ollama.com/quickstart).

### LM Studio

[LM Studio](https://lmstudio.ai/docs/app) is a desktop app for discovering, downloading and running local models.

**Best for:** comparing several local models through a GUI before you script anything.

**Why I recommend it:** You can try a model in the chat window, then serve the same model through its [developer APIs](https://lmstudio.ai/docs/developer), which include OpenAI-compatible endpoints and SDKs for TypeScript and Python.

**Start with:** the app docs, then the **Server** page in the developer section.

### Open WebUI

[Open WebUI](https://docs.openwebui.com/) is a self-hosted chat interface for Ollama and OpenAI-compatible APIs.

**Best for:** giving a team a browser-based chat over models you host yourself.

**Why I recommend it:** It can run offline next to Ollama, so a team gets a shared interface without sending prompts to a third party.

**Start with:** the [Quick Start](https://docs.openwebui.com/getting-started/quick-start/).

## MCP Servers and Tooling

An MCP server acts with whatever credentials you give it, so these entries favor servers that let you narrow access. [MCP Architecture](/handbook/concepts/mcp-architecture/) explains how clients, servers and tools fit together.

### MCP Registry

The [MCP Registry](https://registry.modelcontextprotocol.io/) is the MCP project's official catalog of public servers.

**Best for:** checking whether a server exists for a product and who publishes it.

**Why I recommend it:** It lowers the chance of installing an unofficial copy of a popular server; still check the publisher.

**Start with:** search for a product you use with **Show only latest versions** checked, then the [registry docs](https://github.com/modelcontextprotocol/registry/tree/main/docs).

### MCP Inspector

The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) is the MCP project's tool for testing and debugging servers.

**Best for:** seeing every tool, resource and prompt a server exposes before an assistant can call them.

**Why I recommend it:** Calling each tool by hand reveals write operations hidden behind friendly names.

**Start with:** `npx @modelcontextprotocol/inspector` and the README's quick start.

### GitHub MCP Server

The [GitHub MCP Server](https://github.com/github/github-mcp-server) is GitHub's official server for issues, pull requests, repositories and Actions.

**Best for:** letting an assistant read an issue thread, review a pull request or check a workflow run.

**Why I recommend it:** You enable only the toolsets you need, and read-only mode removes write tools. Start read-only and add write access for a specific reason.

**Start with:** the [Server Configuration Guide](https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md).

### Playwright MCP

[Playwright MCP](https://github.com/microsoft/playwright-mcp) is Microsoft's browser automation server built on Playwright.

**Best for:** reproducing a UI bug or exploring a page from a plain-language description.

**Why I recommend it:** It works from structured accessibility snapshots rather than screenshots, and `--isolated` keeps the browser profile in memory. The README is candid that coding agents with shell access may do better with Playwright CLI plus skills, which uses less context.

**Start with:** **Playwright MCP vs Playwright CLI**, then **User profile**.

### Chrome DevTools MCP

[Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) lets an assistant control Chrome and use DevTools for debugging and performance analysis.

**Best for:** finding out why a page is slow or which request failed.

**Why I recommend it:** It records performance traces and reads network requests and console messages with source-mapped stack traces. Read **Disclaimers** first: performance tools may send trace URLs to the CrUX API unless you pass `--no-performance-crux`, and Google collects usage statistics.

**Start with:** **Getting started**, then a trace on a public page.

### Microsoft Learn MCP Server

The [Microsoft Learn MCP Server](https://learn.microsoft.com/en-us/training/support/mcp) gives assistants search and fetch access to official Microsoft documentation and code samples.

**Best for:** Azure and .NET questions answered from current docs instead of training data.

**Why I recommend it:** It's a remote endpoint (`https://learn.microsoft.com/api/mcp`) that needs no authentication and only serves public content, which makes it one of the lowest-risk servers to connect.

**Start with:** **How the Learn MCP Server works**, then **Limitations**.

## Agent Skills

A skill is a folder with a `SKILL.md` file that teaches an agent a procedure. [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/) explains when a skill fits better than a server.

### Agent Skills Specification

The [Agent Skills specification](https://agentskills.io/specification) defines the `SKILL.md` format and the folder around it.

**Best for:** checking that a skill is valid before you share it.

**Why I recommend it:** It's short and precise: `name` uses lowercase letters, digits and hyphens and must match the folder, and `description` should say both what the skill does and when to use it. Those two fields decide whether an agent ever loads your skill.

**Start with:** the **Frontmatter** table, then **Directory structure**.

### VS Code and GitHub Skills Guides

The [VS Code Agent Skills guide](https://code.visualstudio.com/docs/agent-customization/agent-skills) and GitHub's [Agent Skills concept page](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) document how Copilot discovers and loads skills.

**Best for:** sharing a skill with everyone who works in the same repository.

**Why I recommend it:** The VS Code guide compares skills with custom instructions, and notes that supported locations and optional features vary by agent.

**Start with:** **Agent Skills vs custom instructions** in the VS Code guide.

### Anthropic Skills Repository

The [anthropics/skills](https://github.com/anthropics/skills) repository holds Anthropic's example skills and a starter template.

**Best for:** seeing how larger skills split instructions from scripts and reference files.

**Why I recommend it:** The examples are production-sized, not toys. Check the license in each folder before copying anything.

**Start with:** the `template` folder, then one document skill.

## How to Choose

Start from where you work. In an editor all day, use Copilot. For tasks that span many files and need a test run, try Claude Code, Copilot CLI or Codex CLI on the same small task and compare how much you had to correct.

Then decide where code may go. If it can't leave your machine, use Ollama or LM Studio, and add Open WebUI when others need a chat window.

Add MCP servers only for data the assistant is missing, open each one in the Inspector first, and prefer read-only modes. When the gap is a procedure rather than data, write a skill. For the loop behind all of these tools, see [Agent Harness](/handbook/concepts/agent-harness/) and [Context Engineering](/handbook/concepts/context-engineering/).
