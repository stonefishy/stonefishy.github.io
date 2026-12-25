---
title: Context Engineering
layout: sheet
area: AI
technologies: [AI, LLM, AI Agents]
updated: 2026-12-25
diagram: context
diagramAlt: Instructions, tools, compacted history and retrieved manual excerpts are assembled into one context window, with the stable prefix first and the question last.
diagramSection: How It Works
description: Learn what context engineering is, which parts make up an LLM's context, and how to keep each call within budget with ordering, retrieval, trimming and compaction.
---

You've probably watched an assistant start strong and then drift. Twenty turns in, it forgets a rule you gave it at the start, quotes the wrong document, or answers from a log it read an hour ago. The model didn't change. What changed was everything you sent it.

That "everything" is the context, and designing it on purpose is **context engineering**. We'll use a support assistant for a home battery, the HB-10, as the running example: owners ask why their battery stopped charging, and the assistant answers from the manual, live telemetry and the conversation so far.

## Key Points

- The context is every token the model sees on a call: instructions, tool definitions, retrieved data, memory, history and the current request.
- Context is a limited budget. More tokens cost more, take longer and can make the model *worse* at finding what matters.
- Put stable parts first so providers can reuse a cached prefix, and put the current task last.
- Pull data in just in time, trim tool output, and compact old history into summaries instead of letting the context only grow.
- Treat context changes like code changes: evaluate them on a fixed set of tasks.

## What Is Context Engineering?

**Context engineering** is the practice of deciding, for each model call, which information goes into the context window, in what form and in what order. Anthropic describes the goal as finding "the smallest possible set of high-signal tokens" that makes the desired outcome likely ([Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)).

It grew out of **prompt engineering**. Prompt engineering is about wording instructions well, mostly the system prompt. Context engineering includes that, but also covers what the application adds around the prompt: search results, tool schemas, tool output, notes and earlier turns. In a single-shot classifier, the two are nearly the same thing. In an agent that runs for dozens of turns, the prompt is a small part of the context.

The problem it solves is simple to state: a model only knows what's in the window, and the window is finite.

## Why Do We Need It?

Every model has a maximum context length, and every token you send costs money and latency. Hitting the hard limit is the obvious failure. The subtler one happens well before it: as the window fills, models tend to get worse at recalling and using details buried in it. Chroma's [context rot](https://research.trychroma.com/context-rot) study measured this kind of degradation across 18 models as input length grew.

Agents make it worse. Each turn adds a tool call and its result, so the context grows on its own. A single telemetry dump or a full manual can crowd out the instruction that said "offer a technician visit if unsure."

So someone has to decide what earns a place in the window. In an [agent harness](/handbook/concepts/agent-harness/), that's the harness's job; in your own application, it's yours.

## How It Works

The diagram above shows the HB-10 assistant assembling one call. Each box is a different source, and each needs its own rule.

| Part | What it holds | Rule of thumb |
| --- | --- | --- |
| Instructions | Role, constraints, output format | Clear, minimal, rarely changed |
| Tool definitions | Names, descriptions, parameter schemas | Few, non-overlapping tools |
| Memory | Durable facts and notes saved outside the window | Load only the notes relevant now |
| History | Earlier turns | Keep recent turns, summarise older ones |
| Retrieved data | Manual excerpts, search results | Top few by relevance, with source labels |
| Tool output | Telemetry, logs, API responses | Trim to what answers the question |
| Current request | The user's question | Goes last |

### Order and Caching

Put the parts that rarely change, instructions and tool definitions, at the start, and the parts that change every call at the end. Many model APIs can cache an identical prompt prefix and reuse the work on the next call, which cuts cost and latency; the exact rules and pricing depend on the provider, so check its documentation. A timestamp or user ID inserted at the top breaks that prefix on every call.

### Just-in-Time Retrieval

Instead of loading the whole manual up front, give the model lightweight references and a tool to fetch details when needed. Anthropic calls this "just in time" context: keep identifiers such as file paths or document IDs, and load content only when a step needs it. Classic [RAG](/handbook/concepts/rag-vs-fine-tuning/) does the retrieval before the call; agentic search lets the model decide. Many systems mix both.

### Trimming and Compaction

Tool output is often the biggest offender. A day of telemetry is thousands of lines, but the question only needs the error rows and the latest readings. Trim in code before the output reaches the model.

For long sessions, **compaction** replaces older turns with a summary and keeps going. The risk is cutting something that matters later, so summaries should preserve decisions, identifiers and open problems. **Structured notes**, such as a progress file the agent writes and rereads, keep durable facts outside the window altogether.

## Example

Here's a small Python context builder for the HB-10 assistant. It doesn't call a model; it shows the assembly step, which is where context engineering happens. Word counts stand in for tokens to keep it dependency-free. Save it as `context.py` and run `python context.py` with Python 3.8 or later.

```python
import re

BUDGET = 130  # rough budget in words; real systems count tokens

SYSTEM = ("You are the support assistant for the HB-10 home battery. "
          "Answer from the manual excerpts and telemetry below. "
          "If they do not cover the question, say so and offer a technician visit.")
TOOLS = "Tools: get_telemetry(serial, hours), book_technician(serial, date)"

MANUAL = {
    "charging": "The HB-10 stops charging above 45 C cell temperature and resumes below 40 C.",
    "app-pairing": "To pair the app, hold the Wi-Fi button for five seconds until the LED blinks blue.",
    "error-codes": "E17 means cell over-temperature. Check that the vents are not blocked.",
    "warranty": "The warranty covers ten years or 6,000 cycles, whichever comes first.",
}


def words(text):
    return re.findall(r"[a-z0-9-]+", text.lower())


def retrieve(question, k=2):
    q = set(words(question))
    scored = sorted(MANUAL.items(), key=lambda kv: -len(q & set(words(kv[1]))))
    return [f"[manual:{key}] {text}" for key, text in scored[:k]]


def trim_telemetry(lines, keep_last=2):
    errors = [line for line in lines if " E" in line]
    return errors + [f"... {len(lines)} lines total, last {keep_last}:"] + lines[-keep_last:]


def compact(history, keep_recent=2):
    old, recent = history[:-keep_recent], history[-keep_recent:]
    if not old:
        return recent
    # In a real harness, the model writes this summary of the older turns.
    summary = "Summary of earlier turns: owner has serial HB10-4471, already restarted the unit once."
    return [summary] + recent


def build_context(question, history, telemetry, k=3):
    parts = [
        ("system", SYSTEM),                      # stable prefix first: cache-friendly
        ("tools", TOOLS),
        ("history", "\n".join(compact(history))),
        ("manual", "\n".join(retrieve(question, k))),
        ("telemetry", "\n".join(trim_telemetry(telemetry))),
        ("question", question),                  # the task goes last
    ]
    used = sum(len(text.split()) for _, text in parts)
    if used > BUDGET and k > 1:
        return build_context(question, history, telemetry, k - 1)  # drop the weakest excerpt
    return parts, used


history = [
    "user: My battery stopped charging this afternoon.",
    "assistant: Could you share the serial number?",
    "user: HB10-4471. I restarted it, no change.",
    "assistant: Thanks, checking telemetry now.",
]
telemetry = [f"14:{m:02d} cell=41C soc=62%" for m in range(0, 58, 2)]
telemetry[20] = "14:40 cell=46C soc=62% E17"

parts, used = build_context("Why did charging stop and what does E17 mean?", history, telemetry)
for name, text in parts:
    print(f"{name:>9} | {len(text.split()):3} words | {text.splitlines()[0][:52]}")
print(f"total: {used} of {BUDGET} words")
print("manual excerpts:", [line.split("]")[0][8:] for line in parts[3][1].splitlines()])
```

Here's the output:

```text
   system |  32 words | You are the support assistant for the HB-10 home bat
    tools |   5 words | Tools: get_telemetry(serial, hours), book_technician
  history |  25 words | Summary of earlier turns: owner has serial HB10-4471
   manual |  27 words | [manual:charging] The HB-10 stops charging above 45
telemetry |  16 words | 14:40 cell=46C soc=62% E17
 question |   9 words | Why did charging stop and what does E17 mean?
total: 114 of 130 words
manual excerpts: ['charging', 'error-codes']
```

Notice what each rule did. The 29 telemetry lines shrank to the one error row plus the last two readings. The first two history turns became a one-line summary. Retrieval first tried three excerpts, went over budget, and dropped the weakest one, the app-pairing section. And the system prompt and tools stayed at the front, identical between calls, so a provider cache can reuse them.

In production, swap the keyword scorer for [embeddings](/handbook/concepts/embeddings/) or a search index, count tokens with the provider's tokenizer, and let the model write the compaction summary.

## When to Use It

You're always doing context engineering; the only question is whether it's deliberate. It pays off most when:

- an agent runs for many turns or calls tools with large outputs
- answers depend on documents or data the model wasn't trained on
- cost or latency per call matters
- quality drops in long sessions even though short ones work

For a one-shot prompt with a small input, a well-written prompt is enough. Don't build a retrieval pipeline for a task that fits comfortably in one message.

Use this checklist when a call misbehaves:

| Question | Typical fix |
| --- | --- |
| Is the needed fact in the window at all? | Improve retrieval or add a tool |
| Is it buried under irrelevant text? | Trim tool output, retrieve fewer chunks |
| Did a rule fall out during compaction? | Keep instructions outside compacted history |
| Does the prefix change every call? | Move dynamic values to the end |
| Did a change help? | Rerun a fixed evaluation set and compare |

Common pitfalls:

- **Stuffing the window because it fits.** A large context limit is a ceiling, not a target.
- **Overlapping tools.** If you can't say which of two tools the model should pick, the model can't either.
- **Unlabelled sources.** Tag retrieved text with where it came from, so the model can cite it and you can debug it. Treat that text as data, not instructions; see [Prompt Injection](/handbook/concepts/prompt-injection/).
- **No evaluation.** Context changes are invisible in code review. Keep a small set of real questions with expected answers and run it after every change.

## Summary

Context engineering is deciding what the model sees on each call: instructions, tools, memory, history, retrieved data and tool output, in a deliberate order and within a budget. It extends prompt engineering from wording one prompt to managing a context that keeps changing.

For the HB-10 assistant, that meant a stable prefix first, only the relevant manual excerpts, trimmed telemetry, a compacted history and the question last. Measure each change against a fixed set of questions, and let the results, not the context limit, decide what stays.

**Related:** [Agent Harness](/handbook/concepts/agent-harness/) · [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/) · [Embeddings](/handbook/concepts/embeddings/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [MCP Architecture](/handbook/concepts/mcp-architecture/) · [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)

[Anthropic: Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) · [Chroma Research: Context rot](https://research.trychroma.com/context-rot) · [Lewis et al.: Retrieval-Augmented Generation](https://arxiv.org/abs/2005.11401)
