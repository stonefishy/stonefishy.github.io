---
title: AI Tools
layout: sheet
area: AI
technologies: [AI, LLM, GitHub Copilot, Ollama]
updated: 2026-10-11
description: A curated list of AI coding assistants, terminal agents, local model runners and model libraries, with what each one is best at.
---

AI tools for developers fall into a few groups: assistants inside your editor, agents that work from the terminal, runners that keep a model on your own machine, and libraries for scripting models directly. They overlap, but each group answers a different question: where the work happens and where your code goes.

This list sticks to tools with official documentation, an active release history and a clear statement of what runs locally and what is sent to a service. I've left out tools that only wrap another tool's model without adding a workflow of their own. Whatever you pick, review the output like any other change; the [AI-Assisted Development and Prompting Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/) cover what to check.

## Editor Assistants

### GitHub Copilot

[GitHub Copilot](https://docs.github.com/en/copilot) is GitHub's AI assistant for code completion, chat and agent tasks in the editor and on GitHub.

**Best for:** day-to-day coding in VS Code, JetBrains IDEs or Visual Studio, where you want suggestions next to the file you're editing.

**Why I recommend it:** It works across the editor, the CLI and pull requests with the same account and customization files. Repository instructions and [Agent Skills](/handbook/resources/agent-skills/) you write once apply in more than one place.

**Start with:** the **Get started** section, then the page on adding repository custom instructions.

## Terminal Agents

### Claude Code

[Claude Code](https://code.claude.com/docs/en/overview) is Anthropic's agentic coding tool that reads your project, edits files and runs commands from the terminal.

**Best for:** multi-file changes where the agent needs to find related code and run your tests itself.

**Why I recommend it:** Its [permission modes](https://code.claude.com/docs/en/permissions) control whether it prompts before edits, shell commands and network requests, and you can allow specific commands per project. That makes it practical to let it run `npm test` on its own while still approving every file change.

**Start with:** **Get started**, then **What you can do** to see the supported workflows.

### GitHub Copilot CLI

[GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/overview) brings Copilot's agent into the terminal.

**Best for:** developers already on Copilot who prefer working in a shell.

**Why I recommend it:** It uses your existing Copilot subscription and can work with GitHub issues and pull requests without a separate integration. There's a walkthrough on this blog in [Using GitHub Copilot AI in the CLI](/2025/08/07/using-github-copilot-ai-in-the-cli/).

**Start with:** **Using Copilot CLI**, then **Tips**.

### OpenAI Codex CLI

[Codex CLI](https://github.com/openai/codex) is OpenAI's open-source coding agent that runs locally in your terminal.

**Best for:** trying an OpenAI-backed agent where you can read the client's source code.

**Why I recommend it:** The client is Apache-2.0 licensed, so you can read how it handles commands, approvals and requests to the model instead of taking them on trust. The same agent is also available as an editor extension.

**Start with:** **Installing and running Codex CLI** in the README.

## Local Models

### Ollama

[Ollama](https://docs.ollama.com/) downloads and runs open-weight models on your machine behind a local HTTP API.

**Best for:** experiments where the code or data must not leave your laptop.

**Why I recommend it:** One command pulls and runs a model, and its [OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility) layer lets many existing clients talk to it with only a base URL change. See [Running DeepSeek R1 Locally for Free](/2025/02/07/running-deepseek-r1-locally-for-free/) for a worked example.

**Start with:** the [Quickstart](https://docs.ollama.com/quickstart), then the API introduction.

### Open WebUI

[Open WebUI](https://docs.openwebui.com/) is a self-hosted chat interface that connects to Ollama and OpenAI-compatible APIs.

**Best for:** giving a team a browser-based chat over local models.

**Why I recommend it:** It's designed to run entirely offline and can be deployed bundled with Ollama. This blog has a setup guide: [Deploy a User-Friendly AI Interface Locally with Ollama and Open WebUI](/2025/02/10/deploy-user-friendly-ai-interface-on-local-by-using-ollama-open-webui/).

**Start with:** the [Quick Start](https://docs.openwebui.com/getting-started/quick-start/).

### LM Studio

[LM Studio](https://lmstudio.ai/docs/app) is a desktop app for discovering, downloading and running local models.

**Best for:** comparing several local models through a graphical interface before you script anything.

**Why I recommend it:** You can try a model in its chat window, then serve the same model through its [developer APIs](https://lmstudio.ai/docs/developer), which include OpenAI-compatible endpoints.

**Start with:** the app documentation, then the developer section once you want to call the model from code.

## Model Libraries

### Hugging Face Transformers

[Transformers](https://huggingface.co/docs/transformers/en/index) is Hugging Face's Python library for loading and running pretrained models.

**Best for:** batch experiments, evaluation scripts and inspecting tokenizers or model outputs in code.

**Why I recommend it:** It gives you direct control over the model, tokenizer and generation settings, which hosted assistants hide. That control matters when you want to understand *why* a model produced a particular answer.

**Start with:** the [Pipeline tutorial](https://huggingface.co/docs/transformers/en/pipeline_tutorial).

## How to Choose

Start with where the work happens. If you spend the day in an editor, use Copilot. If the task spans many files and needs a test run, try Claude Code, Copilot CLI or Codex CLI on the same small task and compare how much you had to correct.

Then decide where the code may go. If it can't leave your machine, use Ollama or LM Studio, and add Open WebUI when other people need a chat window. Reach for Transformers when you need to script or measure model behavior rather than just use it. For a broader comparison of the models behind these tools, see [A Comparative Analysis of International AI Large Language Models](/2026/01/18/a-comparative-analysis-of-international-ai-large-language-models/).
