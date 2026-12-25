---
title: Agent Harness
layout: sheet
area: AI
technologies: [AI, AI Agents, Agent Harness]
updated: 2026-12-25
description: The software around a language model that runs the agent loop, tools, permissions and session state.
---

An **agent harness**, also called *agent scaffolding*, is the software layer around a language model that turns it into an agent. It runs the agent loop, connects the model to tools and context, applies permissions and keeps track of the session.

The model does the reasoning: it reads the context and decides what to say or which tool to request. The harness does the rest. It prepares each model request, runs the tools the model asks for, asks you for approval when an action needs it, sends the results back and stops when the task is done or a limit is reached. That's why people often describe an agent as *model + harness*.

GitHub Copilot CLI, Claude Code and OpenAI Codex are all harnesses. Each ships with its own loop, built-in tools and permission rules, which is part of why the same model can behave differently in each one. What you add on top, such as instruction files, MCP servers, skills and tests, is sometimes called the *outer harness*.

## Example

You ask a coding agent to raise an upload timeout from 5 to 30 seconds. The model asks to list the files, then to read `settings.py`. The harness runs both requests and returns the results. When the model asks to write the new value, the harness first asks you to approve the edit, then applies it and records the change in the session.

## Related

- [Agent Harness](/handbook/concepts/agent-harness/), the full explanation with a runnable Python harness
- [AI Agent vs AI Workflow](/handbook/comparisons/ai-agent-vs-ai-workflow/)
- [MCP](/handbook/glossary/mcp/)
- [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/)
