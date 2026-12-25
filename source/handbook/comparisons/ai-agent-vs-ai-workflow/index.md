---
title: AI Agent vs AI Workflow
layout: sheet
area: AI
technologies: [AI, AI Agents, Testing]
updated: 2026-12-25
choices: ['AI Agent', 'AI Workflow']
criteria: ['Evidence paths vary', 'Known decision rules']
diagramSection: Which One Should You Choose?
description: Compare AI agents and AI workflows on control, predictability, cost and testing, then review the same travel expense claims with each and decide where the model should choose the next step.
---

A finance team reviews hundreds of travel expense claims a week. Most are routine: a train ticket, a hotel invoice, a dinner under the meal limit. A few are odd. A hotel bill in another currency for a night that isn't in the trip dates, or two taxi receipts with the same amount on the same evening.

A large language model (LLM) can help with both kinds. The question is how much control to give it. Should your code decide every step, or should the model decide what to check next? Let's look at what an AI workflow and an AI agent are, compare them, and review the same claims both ways.

## Key Points

- In an AI workflow, your code fixes the steps and branches, and the model fills in individual steps such as extraction or summarizing.
- In an AI agent, the model picks the next tool call in a loop, within the tools, permissions, budgets and stop rules you set.
- Calling tools doesn't make a system an agent. What matters is whether your code or the model decides what happens next.
- Workflows are cheaper, predictable and unit-testable. Agents can follow evidence nobody planned for, but cost and paths vary, so you evaluate them on outcomes over many runs.
- A common design is to run the workflow on every item, send only the exceptions to an agent, and leave final decisions with people.

## What Is an AI Workflow?

An AI workflow is a system where **your code defines the path** and the LLM performs individual steps along it. [Anthropic's guide to building effective agents](https://www.anthropic.com/research/building-effective-agents) describes workflows as systems where LLMs and tools are orchestrated through predefined code paths. Common patterns include prompt chaining, routing, parallel calls and evaluator loops. The model might extract fields from a receipt or draft a summary, but the order of steps, the branches and the stopping point are all in your code. That makes a workflow predictable, cheap to run and easy to test step by step.

## What Is an AI Agent?

An AI agent is a system where **the model directs its own process**: it receives a goal, a set of tools and some limits, then runs a loop. The model **decides** on an action, the harness **acts** by calling the tool, the model **observes** the result, and it **repeats** until it reaches an answer or hits a stop rule such as a step or cost limit. Tool use alone doesn't make something an agent; a workflow can call tools too. Anthropic calls both *agentic systems*: the difference is where control lives, in your code or in the model. The same tools, for example from an [MCP](/handbook/concepts/mcp-architecture/) server, work in either design; an agent just needs more guardrails around them: an allowed tool list, read-only permissions by default, a step budget and an escalation path to a person.

## Key Differences

| Dimension | AI agent | AI workflow |
| --- | --- | --- |
| Control model | The model picks the next tool call within limits you set. | Code fixes the steps and branches; the model fills in individual steps. |
| Predictability | Paths, number of calls and output vary between runs. | Same input usually follows the same path. |
| Handling surprises | Can follow evidence you didn't anticipate. | Needs an explicit branch, or routes the case to a person. |
| Performance and cost | More model calls and tokens; latency varies with the path. | Bounded calls per item; latency is easy to predict. |
| Failure modes | Loops, unnecessary lookups, confident claims without evidence. | Rigid rules miss cases nobody wrote a branch for. |
| Testing | Evaluate outcomes over many runs: accuracy, cost and unsupported claims. | Unit-test each step and the routing logic. |
| Operations | Needs tool permissions, call budgets, tracing and stop rules. | Standard pipeline monitoring, retries and timeouts. |

{% image /assets/images/handbook/ai-agent-vs-workflow-expense.svg, width=640px, alt="An AI workflow runs fixed steps to extract, check policy and route each claim, while an AI agent loops between choosing a tool, calling it and observing the result until it can decide or must escalate" %}

Notice the shape in the diagram. The workflow is a straight line with branches you wrote. The agent is a loop, and the only thing that ends it is an answer or one of your limits.

## A Practical Scenario

The requirement: **flag expense claims that break policy or look suspicious, with evidence a reviewer can check.**

### AI Workflow

Each claim follows the same steps. The LLM reads the receipts; plain code applies the policy:

```python
def review_claim(claim):
    receipts = [llm_extract_fields(r) for r in claim.receipts]  # vendor, date, amount, currency
    findings = policy.check(receipts, claim.trip)  # limits, dates, duplicates, missing receipts
    if not findings:
        return approve(claim)
    summary = llm_summarize(findings)
    return send_to_reviewer(claim, findings, summary)
```

This sketch is easy to reason about. Every claim costs one extraction call per receipt and at most one summary. When a meal exceeds the limit, `policy.check` says so and cites the rule. You can test `policy.check` with ordinary unit tests and measure extraction accuracy on a labeled set of receipts.

But what about the hotel bill in euros for a night outside the trip dates? The workflow flags it as "date outside trip" and sends it to a reviewer, who then opens the calendar, the booking system and the currency rates to find out the trip was extended by a day.

### AI Agent

For flagged claims only, we hand the case to an agent with read-only tools: `get_trip_itinerary`, `search_bookings`, `get_exchange_rate` and `find_similar_claims`. The instructions set the limits:

```text
Goal: explain each finding on this claim using evidence from the tools.
You may make at most six tool calls. Never approve or reject a claim.
Cite the record ID behind every statement. If the evidence is missing
or conflicting, say so and stop.
```

The agent might look up the itinerary, notice a changed return flight, then search bookings and find the extra hotel night approved by the traveler's manager. It returns that explanation with both record IDs. For the duplicate taxi receipts, it might call `find_similar_claims` and find that a colleague filed the same ride. That's a path nobody wrote in advance.

You may be wondering whether the agent's explanation can be trusted. Only as far as its citations. Have the reviewer's screen show the cited records, and count any statement without a record ID as a failure during evaluation.

## Which One Should You Choose?

Choose an **AI workflow** when the decision rules are known and the steps are the same for most items, as with extracting receipt fields and applying the expense policy. Choose an **AI agent** when the evidence path varies from case to case and a person would otherwise spend time following links, as with explaining unusual claims.

In practice, combine them: let the workflow handle every claim and route only the exceptions to the agent. Before switching it on, run both on last quarter's claims that you didn't use while writing the prompts, with the same model and permissions. Compare reviewer time, cost per claim and unsupported statements. If the agent rarely changes the outcome, keep the workflow. If it keeps following the same path, such as always checking the itinerary for date findings, promote that step into the workflow and save the agent for what's left. Keep **Approve** and **Reject** with people in both paths. For a longer walkthrough of combining the two, see [AI Agent vs. AI Workflow: What to Build and When](/2026/02/11/ai-agent-vs-ai-workflow/).

**Related:** [Agent Harness](/handbook/concepts/agent-harness/) · [Context Engineering](/handbook/concepts/context-engineering/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/) · [AI and LLMs](/handbook/cheat-sheets/ai-llm/) · [AI-Assisted Development Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/)

[Anthropic: Building effective agents](https://www.anthropic.com/research/building-effective-agents) · [OpenAI evaluation best practices](https://platform.openai.com/docs/guides/evaluation-best-practices)
