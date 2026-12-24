---
title: 'AI Agent vs. AI Workflow: What to Build and When'
date: 2026-02-11 16:32:41
categories: AI
tags: [AI, AI Agents]
featured: true
featuredTitle: AI Agent vs. AI Workflow
---

A customer writes to your support team: **"My order says delivered, but I never received it."**

Some tickets like this are easy. The order exists, the carrier says "Delivered", and you send the standard reply. Others are not. The order says one thing, the carrier says another, and nobody knows which record to trust.

You can use an LLM for both tickets, but you don't have to design them the same way. In this blog, we'll follow this one ticket to look at **AI workflows** and **AI agents**, where each one fits, and how you can combine them.

<!--more-->

## Workflow vs. Agent

Both can call APIs, search a knowledge base or read a database. Using tools is not what separates them.

The difference is **who decides what happens next**. [Anthropic's guide to building effective agents](https://www.anthropic.com/research/building-effective-agents) puts it this way:

- **Workflows** are systems where LLMs and tools are orchestrated through predefined code paths.
- **Agents** are systems where LLMs dynamically direct their own processes and tool usage.

In a workflow, your code owns the route. In an agent, the model picks the route, within the tools and limits you give it.

## AI Workflow

Let's start with the routine ticket. A support rep reads the message, checks whether it's about a delivery, looks up the order and writes a reply. Anything else goes to another queue. We can turn the same process into a workflow:

{% image /assets/images/ai-agent/ai-workflow.svg, width=860px, alt="AI workflow with a fixed path and one branch" %}

The model does the language work: it classifies the message and drafts the reply. The application decides that the order lookup comes after the classification and what happens on each branch. A workflow doesn't have to be a straight line. It can branch, run steps in parallel or retry a step. What makes it a workflow is that every possible path is written in your code.

Here's a sketch in Python. `classify_ticket`, `route_to_queue`, `get_order` and `draft_reply` are placeholders for your own LLM calls and APIs:

```python
def handle_ticket(ticket):
    category = classify_ticket(ticket.text)   # LLM call

    if category != "delivery_issue":
        return route_to_queue(ticket, category)

    order = get_order(ticket.order_id)        # normal API call
    return draft_reply(ticket.text, order)    # LLM call
```

The model can't decide to skip `get_order` or call some other API here. If a reply looks wrong, you can check which step produced it: the classification, the order lookup or the draft.

### When It Fits

A workflow comes in handy when you can write the steps down before you start and you want the same process every time. For example, let's say your team receives invoices as PDFs. Each one needs to be read, the fields extracted, the totals validated and the result written to your accounting system. The steps never change, so there's no reason to let a model improvise. Ticket routing and a weekly report that collects data, summarizes it and sends an email work the same way.

Because the paths are fixed, you can test each step and each branch, and you can estimate how many model calls a request will need.

## AI Agent

Now let's look at the harder ticket. The order says *delivered*, but the customer says the package never arrived. We can't write the whole path in advance, because what we do next depends on what we find.

Instead of a fixed route, we give an agent a goal, some tools and limits:

```text
Goal: Investigate the missing delivery and draft a reply that cites
the evidence you found.

Tools: get_order, get_tracking_history, search_policy,
       ask_customer (send a question to the customer)

Limits: Read-only tools, except ask_customer. Maximum 8 steps.
If the evidence is not conclusive, escalate to a human with a summary.
```

{% image /assets/images/ai-agent/ai-agent-loop.svg, width=860px, alt="AI agent loop: choose an action, call a tool, read the result, decide again" %}

The agent works in a loop. It chooses an action, calls a tool, reads the result and decides again. Anthropic describes agents as typically just [LLMs using tools based on environmental feedback in a loop](https://www.anthropic.com/research/building-effective-agents).

Let's take a look at two illustrative paths. The tool results below are made up to show the idea. They are not output from a real system.

**Path A: the records disagree**

1. The agent calls `get_order` and sees the status is *delivered*.
2. It calls `get_tracking_history` and finds that the last scan is *out for delivery* two days earlier, with no delivery scan.
3. It uses `search_policy` to check what to do when there's no delivery scan.
4. It drafts a reply and flags the ticket for a human to decide on a replacement.

**Path B: the order number is missing**

1. The agent tries `get_order`, but the ticket has no order number.
2. Instead of guessing, it uses `ask_customer` to request the number.
3. It stops and waits for the reply.

The goal and the tools are the same, but the paths are different. Each result changed the next action. With a workflow, you'd have to write both branches, and every other branch you can think of, yourself.

### When It Fits

An agent fits open-ended problems where you can't predict the number of steps or which sources you'll need. A missing package with conflicting records is one. A coding task is another: the agent changes a few files, runs the tests and uses the failures to decide what to change next. A research question works the same way, because each search result suggests the next query.

The trade-off is predictability. Anthropic notes that the autonomous nature of agents [means higher costs and the potential for compounding errors](https://www.anthropic.com/research/building-effective-agents), and recommends testing in sandboxed environments with guardrails. Decide the limits before launch: which tools the agent can use, how many steps it can take and when it must stop and ask a human.

## Combining Both

You don't have to choose one for the whole system. Most of your tickets may be routine, and only a few need an investigation. So let a workflow handle the routine path, and hand the exception to a bounded agent:

{% image /assets/images/ai-agent/workflow-with-agent.svg, width=860px, alt="A workflow that hands conflicting records to an agent and then to a human" %}

The workflow classifies the ticket and looks up the order and tracking data. If the records agree, it drafts the standard reply. If they conflict, it passes the ticket to a read-only investigation agent, which returns its findings. In both cases a support rep reviews the draft before it goes out, and refunds or replacements are decided by a person, not by the agent.

The routine part stays cheap and easy to test. The flexible part stays small, and the risky actions stay behind a person.

## Which One to Build

Here's a quick comparison:

| | AI Workflow | AI Agent |
| --- | --- | --- |
| Who decides the next step | Your code | The model, within the tools and limits you set |
| Best for | Known steps, repeatable tasks | Open-ended tasks where the path depends on what's found |
| Predictability | High | Lower |
| Cost and latency | Easier to estimate | Varies with the number of steps |
| Testing | Test each step and branch | Test goals, tool use and stop conditions with many scenarios |
| Approvals | Add a fixed approval step | Restrict tools and require approval for risky actions |

A quick way to decide is to try drawing the steps on a whiteboard. If you can, build a workflow. If you get stuck at "it depends on what we find", that step may be a good place for an agent. And if a wrong action could cost money or affect a customer, put a human approval in front of it.

Anthropic's advice is to [find the simplest solution possible and only increase complexity when needed](https://www.anthropic.com/research/building-effective-agents), which may mean not building an agentic system at all. For many applications, a single LLM call with retrieval and examples is enough.

## Summary

Back to our ticket. The routine "delivered" question is a good fit for a workflow. The missing package with conflicting records is where an agent can help, because the next step depends on what it finds.

Next time you design an AI feature, start by writing down the steps. Build a workflow for the ones you can name, and give an agent read-only tools for the ones you can't.
