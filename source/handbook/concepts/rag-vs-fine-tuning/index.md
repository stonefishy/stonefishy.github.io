---
title: RAG vs Fine-Tuning
layout: sheet
area: AI
technologies: [AI, RAG, Embeddings]
updated: 2026-12-25
diagram: rag
diagramAlt: Asked whether 8 vacation days can be carried over, the model answers no from Policy v3, which allows 5, and yes from Policy v4, which allows 10.
diagramSection: How It Works
description: Learn what retrieval-augmented generation and fine-tuning each change, why an HR policy assistant needs retrieval for current facts, and when fine-tuning is worth adding.
---

Let's say your company has an internal HR assistant. In January, the leave policy changed: employees can now carry over 10 unused vacation days instead of 5. HR updated the policy page, but when you ask the assistant how many days you can carry over, it still says 5.

Do we need to train the model again every time a policy changes? Usually not. To see why, we need to separate two techniques that are often mentioned together: retrieval-augmented generation (RAG) and fine-tuning.

## Key Points

- RAG changes what the model reads for each request; fine-tuning changes the model's weights and its default behavior.
- Current, private or frequently changing facts, such as policies, belong in retrieval, where you update them by re-indexing and can cite the source.
- Fine-tune for consistent format, style, classification or narrow repeated tasks, and only when prompting still gets them wrong.
- When an answer is outdated, print the retrieved passages first; stale indexes and superseded versions are the usual cause.
- The two combine well: a tuned model for the answer format, fed with retrieved passages.

## What Are RAG and Fine-Tuning?

**Retrieval-augmented generation (RAG)** looks up relevant documents at request time and includes the matching passages in the prompt. The model's weights don't change; what changes is the evidence it reads for each question. The term comes from the 2020 paper [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) by Lewis et al., which combined a retriever with a text generator.

**Fine-tuning** continues training an existing model on your own examples, producing a new model version with adjusted weights or adapters. It changes how the model tends to respond: the format, tone, labels or steps it follows. It doesn't connect the model to a live source of facts.

So the two answer different questions. RAG decides *what the model knows right now*. Fine-tuning decides *how the model behaves by default*.

## Why Do We Need Them?

A base model knows nothing about your company's leave policy, and whatever it learned in training is frozen at that point. You need some way to bring in private, changing facts. That's what RAG is for. It also lets the assistant quote the section it used, so an employee can check the source.

Fine-tuning solves a different problem. Suppose the assistant must always return a decision, a number of days and a policy reference in a fixed shape, or classify questions into 40 HR categories. If clear instructions and examples in the prompt still aren't consistent enough, training on many good examples can help. It can also let a smaller, cheaper model do a narrow task well.

## How It Works

The diagram above shows the failure from our opening. An employee asks whether they can carry over 8 vacation days. In the top row, the retriever found the superseded Policy v3, which allows 5, so the model answers no. In the bottom row, it found Policy v4, which allows 10, and the same question gets a yes. The model didn't change between the two rows. Only the retrieved evidence did.

Here's where knowledge enters in each approach:

{% image /assets/images/handbook/rag-vs-fine-tuning-knowledge-path.svg, width=640px, alt="RAG retrieves the current HR policy for each question; fine-tuning trains a tuned model version from examples before deployment" %}

A RAG pipeline has four parts:

1. **Indexing**: split policy documents into chunks and store them for keyword search, [vector search](/handbook/concepts/vector-database/) or both, with metadata such as version and effective date.
2. **Retrieval**: find the chunks that best match the question and the user's permissions.
3. **Augmentation**: put those chunks into the prompt with instructions to answer only from them and to cite them.
4. **Generation**: the model writes the answer.

Fine-tuning has a different lifecycle: collect and clean training examples, run a training job, evaluate the new model on examples it hasn't seen, then deploy that version. When the policy changes again, a RAG system needs a re-index; a fine-tuned model needs new data and another training run.

## Example

Let's build the retrieval and augmentation steps for the HR assistant. The scoring is a simple word overlap so the example runs anywhere with Python 3.8 or later; a real system would use a search index or embeddings.

```python
import re
from datetime import date

chunks = [
    {"doc": "Leave Policy v3", "section": "4.2", "effective": date(2025, 1, 1),
     "superseded": True, "text": "You may carry over up to 5 unused vacation days into the next year."},
    {"doc": "Leave Policy v4", "section": "4.2", "effective": date(2026, 1, 1),
     "superseded": False, "text": "You may carry over up to 10 unused vacation days into the next year. "
                                  "Carried-over days expire on March 31."},
    {"doc": "Remote Work Policy v2", "section": "1.3", "effective": date(2026, 1, 1),
     "superseded": False, "text": "You may work remotely up to 3 days per week with manager approval."},
]


def words(text):
    return set(re.findall(r"[a-z]+", text.lower()))


def retrieve(question, k=1):
    current = [c for c in chunks if not c["superseded"]]
    ranked = sorted(current, key=lambda c: len(words(question) & words(c["text"])), reverse=True)
    return ranked[:k]


def build_prompt(question):
    sources = "\n".join(f'[{c["doc"]} §{c["section"]}] {c["text"]}' for c in retrieve(question))
    return ("Answer using only the sources below. Cite the source in brackets. "
            "If the sources don't answer the question, say so.\n\n"
            f"Sources:\n{sources}\n\nQuestion: {question}")


print(build_prompt("How many unused vacation days can I carry over?"))
```

```text
Answer using only the sources below. Cite the source in brackets. If the sources don't answer the question, say so.

Sources:
[Leave Policy v4 §4.2] You may carry over up to 10 unused vacation days into the next year. Carried-over days expire on March 31.

Question: How many unused vacation days can I carry over?
```

This is the prompt we'd send to the model. Now remove `if not c["superseded"]` from `retrieve` and run it again. Both versions match the question equally well, and v3 is listed first, so the prompt now contains the 5-day rule. That's the bug from our opening, and you fix it in the index and retrieval step, not with a training job.

For comparison, a fine-tuning dataset is a file of example conversations. In the OpenAI chat format, each line of a JSONL file looks like this:

```json
{"messages": [{"role": "system", "content": "Classify HR questions."}, {"role": "user", "content": "Can I move my unused vacation days to next year?"}, {"role": "assistant", "content": "{\"category\": \"leave.carry_over\"}"}]}
```

Notice that the example teaches a *label*, not the number of days. If you trained the 10-day rule into the model instead, you'd have to retrain it when the rule changes again.

## When to Use It

| | RAG | Fine-tuning |
| --- | --- | --- |
| Changes | The prompt, per request | Model weights or adapters |
| Best for | Current, private or frequently updated facts; citations | Consistent format, style, classification, narrow repeated tasks |
| Updating knowledge | Re-index the documents | Collect new data and retrain |
| Failure to check | Missing, outdated or unauthorized passages | Poor results on questions unlike the training data |

Start with RAG for a policy assistant. Try prompt instructions and structured output for the format next. Consider fine-tuning when you have hundreds of high-quality examples of a behavior that prompting still gets wrong, and compare the tuned model with the base model on questions you kept out of the training data.

You can also combine them: a fine-tuned model that reliably follows your answer format, fed with retrieved passages.

Watch out for these pitfalls:

- **Stale indexes.** Updating the policy page doesn't update the index. Re-index on publish and filter out superseded versions.
- **Permissions.** Filter by the employee's access before retrieval, so the model never sees a document the user couldn't open.
- **Unanswerable questions.** Test a question the policy doesn't cover, such as whether carried-over days can be paid out. A confident, well-formatted answer is still wrong if it's invented.
- **Fine-tuning facts.** Training facts into a model makes them hard to update and impossible to cite.

## Summary

For an HR assistant, policies belong in retrieval, and fine-tuning is an optional step for format or classification.

When the assistant gives an outdated answer, print the retrieved passages first. If the old policy is in the prompt, fix the index before you think about training.

For a full retrieval pipeline, see [A RAG chatbot with Azure OpenAI](/2025/01/23/rag-chatbot-base-on-azure-openai/) and the short [RAG glossary entry](/handbook/glossary/rag/).

**Related:** [Vector Database](/handbook/concepts/vector-database/) · [Embeddings](/handbook/concepts/embeddings/) · [Context Engineering](/handbook/concepts/context-engineering/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [AI and LLMs](/handbook/cheat-sheets/ai-llm/) · [AI-Assisted Development Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/)

[OpenAI: Model optimization](https://platform.openai.com/docs/guides/model-optimization) · [OpenAI: Supervised fine-tuning](https://platform.openai.com/docs/guides/supervised-fine-tuning)
