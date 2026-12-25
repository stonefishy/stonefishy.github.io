---
title: LLM
expansion: Large Language Model
layout: sheet
area: AI
technologies: [LLM, Transformers, Generative AI]
updated: 2026-12-25
description: Learn what an LLM is, how it generates text one token at a time, and what that means for your application.
---

**Large Language Model (LLM)** is a neural network, usually a Transformer with billions of parameters, trained on large amounts of text to predict the next token in a sequence.

That single objective turns out to be very general. To predict the next token well, the model has to pick up grammar, facts, coding conventions and patterns of reasoning. After pre-training, most models are further tuned to follow instructions and to refuse some requests, which is what makes them usable as assistants and coding tools.

An LLM works on **tokens**, chunks of text that are often part of a word, not on characters. Generation is a loop: the model reads the prompt plus everything it has produced so far, outputs a probability for every token in its vocabulary, one token is sampled, and the loop repeats. The [Transformer's attention](/handbook/concepts/transformer-and-attention/) mechanism lets each new token consider all earlier ones, and a [KV cache](/handbook/glossary/kv-cache/) keeps that loop affordable.

A few properties matter when you build on one. The **context window** limits how much text it can see at once. Output is probabilistic, so the same prompt can give different answers. And the model knows only what was in its training data and its prompt, which is why techniques such as [RAG](/handbook/glossary/rag/) supply current or private facts at request time.

## Example

A hardware vendor's support team sends each ticket thread to an LLM with the instruction "Summarize the customer's problem in two sentences and list the device models mentioned." The model reads the thread as tokens and writes the summary token by token. Because nothing in its weights knows the vendor's internal part numbers, the prompt includes the product catalog section for the models found in the ticket.

## Related

- [Transformer and Attention](/handbook/concepts/transformer-and-attention/)
- [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)
- [Context Engineering](/handbook/concepts/context-engineering/)
- [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/)
- [Attention Is All You Need](https://arxiv.org/abs/1706.03762)
