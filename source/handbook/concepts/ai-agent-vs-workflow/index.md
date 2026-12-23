---
title: AI Agent vs AI Workflow
layout: sheet
area: AI
technologies: [AI, AI Agents, MCP]
updated: 2025-11-30
diagram: agent
diagramAlt: Workflow steps are defined in code. An agent can choose the next action based on observations.
diagramSection: How It Works
description: Learn the difference between an AI workflow and an AI agent, who decides the next step in each, and how to choose between them using an IT support ticket triage example.
---

Let's say you're automating triage for your IT help desk. A ticket comes in: "Since this morning the VPN says 'authentication failed'." Your service asks a large language model (LLM) to classify the ticket, looks up the user's account and routes the ticket to a queue.

You've used an LLM and a couple of tools. Have you built an AI agent? Not necessarily. The difference comes down to one question: who decides what happens next, your code or the model?

## What Are AI Agents and AI Workflows?

An **AI workflow** is a system in which LLM calls and tools run along paths you define in code. The model may classify, summarize or draft text at specific steps, but the sequence and the branches are fixed. A workflow can have many branches; you still wrote the rules that choose between them.

An **AI agent** is a system in which the model decides the next step itself. It receives a goal and a set of tools, chooses an action, observes the result and decides again, in a loop, until it finishes or hits a limit.

Anthropic's [Building effective agents](https://www.anthropic.com/research/building-effective-agents) draws the same line: workflows orchestrate LLMs and tools "through predefined code paths," while agents "dynamically direct their own processes and tool usage." Both are *agentic systems*; they differ in where control lives.

## Why Do We Need Them?

Both exist because they solve different kinds of problems.

Workflows give you predictability. When the steps are known, such as classify the ticket, look up the asset, route by category, you want the same input to take the same path every time. That makes them cheaper, faster, and easy to test and audit.

Agents give you flexibility. Some tickets can't be routed by fixed rules: "VPN fails" might be a network outage, an expired password or a broken client certificate. You don't know which lookup is useful until you see the previous result. An agent can follow the evidence instead of following a script.

## How It Works

The diagram above puts the two side by side. On the left, the workflow is a straight line of fixed steps. On the right, the agent runs a loop: decide on an action, perform it, observe the result, decide again.

Here's the same help-desk ticket handled both ways:

{% image /assets/images/handbook/ai-agent-vs-workflow-triage.svg, width=640px, alt="The workflow classifies the ticket and routes it by a table; the agent loops through decide, tool call and observe for up to three calls before finishing or escalating" %}

Both designs share the same building blocks:

- **Model calls**: in the workflow, the LLM fills in one step (the category). In the agent, it also picks the next action.
- **Tools**: functions such as `check_account` or `search_kb`. With [MCP](/handbook/concepts/mcp-architecture/), they can come from separate servers; the same tools work in either design.
- **Control logic**: a routing table in the workflow; a loop with a step limit and a stop condition in the agent.
- **Guardrails**: allowed tools, read-only versus write permissions, step and cost limits, and an escalation path to a human.

## Example

The following script runs the VPN ticket through both designs. The `classify` and `decide` functions are deterministic stand-ins for LLM calls, so the output is reproducible; in a real system each would be a model request. Run it with Python 3.8 or later.

```python
ticket = {"id": "INC-2041", "user": "m.rossi",
          "text": "Since this morning the VPN says 'authentication failed'."}

# Read-only tools. In a real system these call your directory, logs and knowledge base.
def check_account(user):
    return {"locked": False, "password_expired": True}

def search_kb(query):
    return "KB-0042: VPN uses your directory password. Reset it in the self-service portal."

TOOLS = {"check_account": check_account, "search_kb": search_kb}


# --- Workflow: the code decides every step ---------------------------------
def classify(text):  # stands in for one LLM call that returns a label
    return "network" if "vpn" in text.lower() else "general"

ROUTES = {"network": "Network team", "general": "Service desk"}

def run_workflow(t):
    category = classify(t["text"])
    return f"{t['id']} -> {ROUTES[category]} (category: {category})"


# --- Agent: the model picks the next step from what it has observed --------
def decide(t, history):  # stands in for an LLM that returns the next action
    seen = {name for name, _ in history}
    if "check_account" not in seen:
        return ("check_account", t["user"])
    account = dict(history)["check_account"]
    if account["password_expired"] and "search_kb" not in seen:
        return ("search_kb", "vpn authentication failed expired password")
    if account["password_expired"]:
        return ("finish", "Service desk: password expired, send KB-0042")
    return ("finish", "Network team: account is fine")

def run_agent(t, max_steps=3):
    history = []
    for step in range(1, max_steps + 1):
        action, arg = decide(t, history)
        if action == "finish":
            return f"{t['id']} -> {arg} (after {step - 1} tool calls)"
        if action not in TOOLS:
            break
        result = TOOLS[action](arg)
        print(f"  step {step}: {action}({arg!r}) -> {result}")
        history.append((action, result))
    return f"{t['id']} -> Service desk (escalated: step limit reached)"


print("Workflow:", run_workflow(ticket))
print("Agent:")
print("  result:", run_agent(ticket))
```

```text
Workflow: INC-2041 -> Network team (category: network)
Agent:
  step 1: check_account('m.rossi') -> {'locked': False, 'password_expired': True}
  step 2: search_kb('vpn authentication failed expired password') -> KB-0042: VPN uses your directory password. Reset it in the self-service portal.
  result: INC-2041 -> Service desk: password expired, send KB-0042 (after 2 tool calls)
```

Let's take a look at what happened. The workflow saw "VPN" and sent the ticket to the network team, exactly as its rules say. The agent checked the account first, found an expired password, looked up the matching article and routed the ticket to the service desk with a fix.

Notice the guardrails in `run_agent`. Only tools in `TOOLS` can run, all of them are read-only, and after three calls the ticket is escalated instead of looping forever.

Now imagine this pattern shows up in most VPN tickets. You could add "check the account" as a fixed step before routing, and the workflow would get the same answer without an agent.

## When to Use It

Choose a **workflow** when the steps are known in advance, when the same input must take the same path for compliance or auditing, or when latency and cost matter. Ticket classification, routing, form extraction and scheduled reports fit well.

Choose an **agent** when the next useful step depends on what the last one returned and the number of possible paths is too large to write down. Diagnosing unusual tickets, exploring logs and multi-step research are typical cases.

Many production systems combine both: a workflow handles intake, verification and routing, and calls an agent only for the cases its rules can't resolve. The agent hands its evidence and a draft back to the workflow, which still owns actions such as resetting a password or closing the ticket.

Watch out for these pitfalls:

- **Calling everything an agent.** An LLM step inside fixed code is a workflow, and that's often the better design.
- **Unbounded loops.** Always set a step or cost limit and an escalation path.
- **Write access.** Start agents with read-only tools. Require approval for actions that change accounts or systems.
- **No baseline.** Replay a set of resolved tickets, with personal details removed, through both designs. If the agent rarely changes the outcome, keep the workflow.

## Summary

The difference between an AI workflow and an AI agent isn't whether you use an LLM or tools. It's who decides the next step. Workflows put that decision in your code; agents give it to the model, inside limits you set.

Start with a workflow. When you find tickets your rules keep routing wrong, add an agent for exactly those cases and measure whether it helps.

For a longer walkthrough, see [AI Agent vs. AI Workflow: What to Build and When](/2026/02/11/ai-agent-vs-ai-workflow/) and the [side-by-side comparison](/handbook/comparisons/ai-agent-vs-ai-workflow/).
