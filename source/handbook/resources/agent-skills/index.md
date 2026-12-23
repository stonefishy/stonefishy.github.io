---
title: Agent Skills
layout: sheet
area: AI
technologies: [AI, AI Agents, Agent Skills, Markdown]
updated: 2026-08-21
description: A curated list of specifications, client guides and example collections for writing and reusing Agent Skills.
---

An agent skill is a folder with a `SKILL.md` file: a name, a description that tells the agent when to use it, and instructions for a task you'd otherwise repeat in every prompt. Writing release notes, reviewing a migration script and formatting a changelog are all good candidates.

This list covers the format itself, the documentation for the clients that load skills, and collections you can learn from. I picked resources that are maintained by the spec owners or the client vendors, explain *why* a rule exists rather than just listing fields, and show complete skills you can open and read. If you're still deciding between a skill, an MCP server and a plain tool, read [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/) first.

## Specification and Design

### Agent Skills Specification

The [Agent Skills specification](https://agentskills.io/specification) is the open format definition for the `SKILL.md` file and the folder around it.

**Best for:** checking whether a skill is valid before you share it.

**Why I recommend it:** It's short and precise. It tells you that `name` must match the folder, may only use lowercase letters, numbers and hyphens, and that `description` should say both what the skill does and when to use it. Those two fields decide whether an agent ever picks your skill up.

**Start with:** the **Frontmatter** table, then the optional `scripts/`, `references/` and `assets/` folders in **Directory structure**.

### Equipping Agents for the Real World with Agent Skills

Anthropic's [engineering article on Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) explains the design behind the format.

**Best for:** understanding why skills are split into metadata, instructions and supporting files.

**Why I recommend it:** It walks through a real document-editing skill and explains progressive disclosure: the agent reads only the name and description up front and opens the rest when the task needs it. Once you see that, you'll stop pasting long reference material straight into `SKILL.md`.

**Start with:** **The anatomy of a skill**, then **Developing and evaluating skills** and **Security considerations when using Skills**.

## Client Documentation

### Use Agent Skills in VS Code

The [VS Code Agent Skills guide](https://code.visualstudio.com/docs/agent-customization/agent-skills) documents how GitHub Copilot in VS Code discovers and loads skills.

**Best for:** sharing a skill with everyone who works in the same repository.

**Why I recommend it:** It compares skills with custom instructions, so you can tell whether a rule belongs in a skill at all. It also explains how to check that a skill is loaded, which is the first thing to look at when Copilot ignores it.

**Start with:** **Agent Skills vs custom instructions**, then **Verify a skill**.

### GitHub Copilot Agent Skills

GitHub's [Agent Skills concept page](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) covers skills across Copilot surfaces beyond the editor.

**Best for:** teams that use Copilot in the CLI or on GitHub as well as in VS Code.

**Why I recommend it:** Supported locations and optional features vary by client. Reading GitHub's page alongside the VS Code guide shows you which parts of a skill will behave the same everywhere.

**Start with:** **Where you can use agent skills**, then **Finding and storing skills**.

### Claude Code Skills

The [Claude Code skills documentation](https://code.claude.com/docs/en/skills) describes how Claude Code finds, invokes and restricts skills.

**Best for:** terminal workflows where you also want to invoke a skill explicitly.

**Why I recommend it:** It documents client-specific frontmatter such as `disable-model-invocation`, which stops the model from running a skill on its own. That's useful for skills that deploy or publish something.

**Start with:** **Control who invokes a skill**.

## Example Collections

### Anthropic Skills Repository

The [anthropics/skills](https://github.com/anthropics/skills) repository contains Anthropic's example skills and a starter template.

**Best for:** seeing how larger skills organize scripts and reference files.

**Why I recommend it:** It includes the document skills behind Claude's file creation features, so you can read production-sized examples rather than toy ones. Check the license in each folder before copying anything into your own project.

**Start with:** the `template` folder, then `skills/pdf` to see how a larger skill splits instructions from scripts.

### Awesome GitHub Copilot

[Awesome GitHub Copilot](https://github.com/github/awesome-copilot) is a community collection of Copilot agents, instructions, skills and hooks.

**Best for:** finding a skill someone has already written for a common task.

**Why I recommend it:** The [skills folder](https://github.com/github/awesome-copilot/tree/main/skills) is large enough to compare several approaches to the same problem, such as how much detail to put in a description. Read any bundled scripts before you install a skill.

**Start with:** the **Skills** listing in the README.

## How to Choose

If you're writing your first skill, read the specification and the Anthropic article, then the guide for the client you actually use. That's enough to write a `SKILL.md` with a sharp description and a short procedure.

Use the example collections once you have a working skill and want to see how others handle supporting files or longer procedures. Borrow structure rather than whole skills: a skill encodes someone else's conventions, and yours will differ.

For a complete example on this blog, see how a video-rendering workflow is packaged as skills in [HyperFrames: HTML to Video with AI Agent Skills](/2026/08/13/hyperframes-html-to-video-with-ai-agent-skills/). When the skill needs live data such as issues or documentation, pair it with one of the [MCP Servers](/handbook/resources/mcp-servers/).
