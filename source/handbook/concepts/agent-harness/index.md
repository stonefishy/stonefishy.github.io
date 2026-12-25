---
title: Agent Harness
layout: sheet
area: AI
technologies: [AI, AI Agents, Agent Harness, MCP, Agent Skills]
updated: 2026-12-25
diagram: harness
diagramAlt: The model sits inside the harness. The harness manages context, tools, approvals and session state between the user and the files in the workspace.
diagramSection: How It Works
description: Learn what an agent harness is, which parts it is made of, and how a few dozen lines of Python turn a model into an agent that can inspect and edit files.
---

You can ask the same model, say a Claude or GPT model, to fix a bug in GitHub Copilot CLI, Claude Code or Codex, and get noticeably different results. One reads the test file first, another asks for permission before every edit, a third remembers yesterday's progress. If the model is the same, where does the difference come from?

It comes from the software around the model, the **agent harness**. Let's take a look at what a harness is, what it's made of, and build a tiny one in Python to see how it works.

## Key Points

- **Agent = Model + Harness.** The model decides what to do next; the harness runs the loop, the tools, permissions, context and session state.
- The model never runs anything itself. It only asks, and every action on your system goes through the harness.
- The same model can behave very differently in different harnesses, because the harness decides what the model sees and what it's allowed to do.
- Use an existing harness and invest in the outer harness: instruction files, MCP servers, skills, and tests the agent can run.
- Always set a stop condition, require approval for state-changing tools, and verify results with tests instead of trusting the final message.

## What Is an Agent Harness?

An **agent harness** is the software layer that runs an agent session. It connects a language model to context and tools, runs the agent loop, applies permissions and keeps track of the session as the work progresses. You'll also see it called *agent scaffolding*.

A common way to put it is:

> **Agent = Model + Harness**

The model does the reasoning. It reads the context and decides what to say or which tool to request. The harness does everything else: it prepares each request, runs the tools the model asks for, decides which requests need your approval, feeds the results back and records what happened. The [VS Code documentation](https://code.visualstudio.com/docs/agents/concepts/agent-harnesses) describes it the same way: the model chooses the actions, and the harness coordinates the system that carries them out.

The term came into wide use with coding agents. GitHub Copilot CLI, Claude Code, OpenAI Codex and Cursor are all harnesses, and agent SDKs such as the Claude Agent SDK give you a harness to build on.

## Why Do We Need It?

A language model on its own is a function from text to text. It can't open a file, run a test or call an API. It doesn't remember the previous request unless you send the conversation again. And it has no idea which of its actions are safe.

Here's what that means in practice. Suppose you ask a model, "Large photo uploads time out after 5 seconds; allow 30." Without a harness, the best it can do is guess: "Look for a timeout setting, probably in a config file, and change it to 30." To actually fix the problem, something has to:

- list the project files and read the right one
- send the file content back to the model
- apply the edit the model proposes, but only if you allow it
- stop if the model goes in circles

That something is the harness. It's also why switching harnesses can change results more than switching models: the harness decides what the model sees and what it's allowed to do.

## How It Works

The diagram above shows the main parts. The model sits in the middle, and the harness surrounds it on every side: it sits between you and the model, and between the model and your files.

### The Agent Loop

At the heart of every harness is a loop. Each turn looks like this:

{% image /assets/images/handbook/agent-harness-turn.svg, width=640px, alt="The harness prepares context and calls the model. A tool call goes through a permission check, runs, is recorded and leads to the next model call. A final answer returns to the user." %}

1. The harness prepares the context: instructions, the conversation so far and the tool definitions.
2. The model returns either a final answer or a request to call a tool.
3. For a tool request, the harness checks permissions, runs the tool and captures the result.
4. The harness records the call and the result, then goes back to step 1.

Notice that the model never runs anything itself. It only *asks*. Everything that touches your system goes through the harness.

### The Main Parts

| Part | What it does | In a coding agent |
| --- | --- | --- |
| Agent loop | Calls the model, runs tools, repeats until done | Keeps working on your task across many tool calls |
| Tools | Functions the model can request | Read and edit files, run shell commands, search code |
| Context management | Decides what goes into each model request | System prompt, instruction files, compaction of long sessions |
| Permissions and sandbox | Decides which actions need approval and where they run | Asks before running `rm` or pushing to Git; limits edits to the workspace |
| Session state and memory | Keeps track of what happened | Conversation history, changed files, progress notes |
| Stop conditions | Ends the loop | Final answer, turn limit, cost limit, user cancels |

### Inner and Outer Harness

Birgitta Böckeler from Thoughtworks makes a useful distinction in her article on [harness engineering](https://martinfowler.com/articles/harness-engineering.html). The **inner harness** (she calls it the builder harness) ships with the tool you use. The **outer harness**, or user harness, is what your team adds on top.

{% image /assets/images/handbook/agent-harness-layers.svg, width=640px, alt="The inner harness ships with tools such as Copilot CLI and contains the agent loop, built-in tools, context and permissions. The outer harness added by your team contains instruction files, MCP servers, skills, hooks, and tests and linters." %}

You don't write the agent loop for Copilot CLI, but you do decide what goes into its instruction files, which [MCP servers](/handbook/concepts/mcp-architecture/) it can use and which [skills](/handbook/comparisons/skills-vs-mcp-vs-tools/) it can load. Hooks, tests and linters close the loop: they tell the agent when its change is wrong before you have to.

## Example

Let's build a minimal harness for the timeout problem. To keep the example runnable without an API key, `scripted_model` plays back the decisions a real model might make. Everything else, the loop, the tools, the permission check and the turn limit, is real harness code.

Save the following as `harness.py` and run it with Python 3.9 or later: `python harness.py`.

```python
from pathlib import Path
import tempfile

# Tools: plain Python functions the harness can run for the model.
def list_files(root):
    return ", ".join(sorted(p.name for p in root.iterdir()))

def read_file(root, path):
    return (root / path).read_text()

def write_file(root, path, content):
    (root / path).write_text(content)
    return f"Wrote {len(content)} characters to {path}"

TOOLS = {
    # name: (function, needs approval)
    "list_files": (list_files, False),
    "read_file": (read_file, False),
    "write_file": (write_file, True),
}

# A stand-in for the language model. It plays back the decisions a real
# model might make, so the example runs without an API key.
def scripted_model(messages, tool_names):
    results = [m for m in messages if m["role"] == "tool"]
    plan = [
        ("list_files", {}),
        ("read_file", {"path": "settings.py"}),
        ("write_file", {"path": "settings.py", "content": "UPLOAD_TIMEOUT_SECONDS = 30\n"}),
    ]
    if len(results) < len(plan):
        name, args = plan[len(results)]
        return {"type": "tool_call", "name": name, "args": args}
    return {"type": "answer", "text": "Raised UPLOAD_TIMEOUT_SECONDS from 5 to 30 in settings.py."}


class Harness:
    def __init__(self, model, workspace, approve, max_turns=8):
        self.model = model
        self.workspace = workspace.resolve()
        self.approve = approve
        self.max_turns = max_turns

    def inside_workspace(self, args):
        path = args.get("path")
        return path is None or (self.workspace / path).resolve().is_relative_to(self.workspace)

    def run(self, task):
        # 1. Context: instructions plus the user's task
        messages = [
            {"role": "system", "content": "You are a coding agent. Use tools to inspect and edit files."},
            {"role": "user", "content": task},
        ]
        for turn in range(1, self.max_turns + 1):
            # 2. Ask the model what to do next
            reply = self.model(messages, list(TOOLS))
            if reply["type"] == "answer":
                return reply["text"]

            # 3. Check permissions, then run the tool
            name, args = reply["name"], reply["args"]
            function, needs_approval = TOOLS[name]
            if not self.inside_workspace(args):
                result = "Error: path is outside the workspace"
            elif needs_approval and not self.approve(name, args):
                result = "Denied by the user"
            else:
                result = function(self.workspace, **args)
            print(f"[turn {turn}] {name}({args.get('path', '')}) -> {result.strip()}")

            # 4. Record the call and its result so the model sees them next turn
            messages.append({"role": "assistant", "tool_call": reply})
            messages.append({"role": "tool", "name": name, "content": result})
        return f"Stopped after {self.max_turns} turns without finishing"


def ask_user(name, args):
    print(f"  Approve {name} on {args['path']}? yes")
    return True


with tempfile.TemporaryDirectory() as folder:
    workspace = Path(folder)
    (workspace / "settings.py").write_text("UPLOAD_TIMEOUT_SECONDS = 5\n")
    (workspace / "app.py").write_text("from settings import UPLOAD_TIMEOUT_SECONDS\n")

    harness = Harness(scripted_model, workspace, approve=ask_user)
    print(harness.run("Large photo uploads time out after 5 seconds. Allow 30 seconds."))
    print("settings.py now contains:", (workspace / "settings.py").read_text().strip())
```

Here's the output:

```text
[turn 1] list_files() -> app.py, settings.py
[turn 2] read_file(settings.py) -> UPLOAD_TIMEOUT_SECONDS = 5
  Approve write_file on settings.py? yes
[turn 3] write_file(settings.py) -> Wrote 28 characters to settings.py
Raised UPLOAD_TIMEOUT_SECONDS from 5 to 30 in settings.py.
settings.py now contains: UPLOAD_TIMEOUT_SECONDS = 30
```

Let's walk through what the harness did:

- **The model only asked.** Each turn, `scripted_model` returned a dictionary with a tool name and arguments. The harness looked up the function in `TOOLS` and ran it.
- **Reading was free, writing needed approval.** `write_file` is marked as needing approval, so the harness called `ask_user` before running it. `read_file` and `list_files` ran straight away.
- **Paths can't leave the workspace.** `inside_workspace` resolves every path. If the model asks for `../secrets.txt`, the harness returns `Error: path is outside the workspace` instead of reading the file.
- **The model saw every result.** After each tool call, the harness appended the request and the result to `messages`. That list is the session state, and it's what the model reads on the next turn.

Now try two changes. Pass `max_turns=2` to `Harness` and the loop stops after reading the file, printing `Stopped after 2 turns without finishing`. The file still says `5`.

Then change `ask_user` to return `False`. The harness prints `Denied by the user`, and `settings.py` still says `5`, yet our scripted model still announces that it raised the timeout to 30. A real model would usually notice the denial, but this shows why a good harness doesn't simply trust the model's final message. Check the actual result, for example by running the tests, before you report success.

To use a real model, replace `scripted_model` with a call to your provider's API. Send the tool names, descriptions and JSON schemas along with `messages`, and translate the model's tool-call response into the same `{"type": "tool_call", ...}` shape. The loop doesn't change.

## When to Use It

Most of the time, you'll **use an existing harness** rather than build one. Copilot CLI, Claude Code or Codex already handle the loop, tools, permissions and long-session context well. Your effort is better spent on the outer harness: good instruction files, the right MCP servers, skills for repeated tasks, and fast tests the agent can run. If you're new to Copilot in the terminal, [Using GitHub Copilot AI in the CLI](/2025/08/07/using-github-copilot-ai-in-the-cli/) is a good place to start.

**Build on an SDK** when the agent is part of your own product, for example a support assistant that needs your company's tools, your own approval rules and your own UI. Agent SDKs give you a ready-made loop and context management, so you can focus on tools and policy.

**Write the loop yourself** mainly to learn, or when you need very tight control over every step. In that case, consider whether an [AI workflow](/handbook/comparisons/ai-agent-vs-ai-workflow/) with fixed steps would do the job with less risk.

A few pitfalls to watch out for:

- **Tools that are too powerful.** A single `run_shell` tool with no approval rules gives the model the same access you have. Start with narrow tools and ask for approval on anything that changes state.
- **No stop condition.** Without a turn or cost limit, a confused model can loop for a long time. Always set one.
- **Context that only grows.** Every tool result goes back into the context. Large files and long logs push out the instructions that matter. Harnesses handle this with compaction, summaries and progress files.
- **Trusting the final message.** As the denial experiment shows, the model's summary isn't proof. Let tests, linters and diffs confirm the result.

For long-running work, Anthropic's article on [effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) shows how a harness can keep a progress file and work through a feature list across many sessions. A team of agents, each with its own role, is the next step up; see [From Idea to Working Project with a Multi-Agent Team](/2026/10/24/from-idea-to-working-project-with-a-multi-agent-team/).

## Summary

When an agent gives you a disappointing result, don't only look at the model. Check what the harness let it see, which tools it had and how it verified its work. Usually, the quickest improvement is in the outer harness you control: clearer instructions, a better tool, or a test the agent can run on its own.

**Related:** [MCP Architecture](/handbook/concepts/mcp-architecture/) · [AI Agent vs AI Workflow](/handbook/comparisons/ai-agent-vs-ai-workflow/) · [Context Engineering](/handbook/concepts/context-engineering/) · [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/) · [AI and LLMs](/handbook/cheat-sheets/ai-llm/) · [AI-Assisted Development Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/)

[VS Code: Understand agent harnesses](https://code.visualstudio.com/docs/agents/concepts/agent-harnesses) · [Martin Fowler: Harness engineering for coding agent users](https://martinfowler.com/articles/harness-engineering.html) · [Anthropic: Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents)
