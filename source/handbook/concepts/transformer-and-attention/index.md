---
title: Transformer and Attention
layout: sheet
area: AI
technologies: [AI, LLM, Python]
updated: 2026-12-25
diagram: attention
diagramAlt: In the code line price = qty *, the token * attends most strongly to price and qty and only weakly to the other tokens.
diagramSection: How It Works
description: Learn how tokens, embeddings and self-attention let a Transformer predict the next token, and why the KV cache and long context windows cost memory and compute.
---

Your code assistant sees `price = qty *` and suggests `unit_price`. How did it know that the next token should relate to prices and quantities, rather than to whatever happened to be the last word typed?

The answer is **attention**, the mechanism at the heart of the Transformer architecture behind today's large language models (LLMs). In this entry we'll follow that small code-completion example from tokens to a prediction, compute attention by hand, and see why longer context windows cost more.

## Key Points

- An LLM splits text into **tokens**, turns each token into a vector (an **embedding**) and predicts the **next token** one step at a time.
- **Self-attention** lets every token build its representation from a weighted mix of other tokens, using **queries, keys and values** and a softmax.
- **Multi-head attention** runs several attention computations in parallel so the model can track different relationships at once.
- Attention ignores order by itself, so models add **positional information**.
- Decoder-only LLMs cache keys and values (the **KV cache**); attention compute grows with the square of the sequence length and cache memory grows linearly with it.

## What Is a Transformer?

A Transformer is a neural network architecture that processes a sequence with **attention** layers instead of recurrence or convolution. It was introduced by Vaswani et al. in the 2017 paper [Attention Is All You Need](https://arxiv.org/abs/1706.03762), originally as an encoder–decoder model for machine translation.

Attention is the operation that lets one position in a sequence look at other positions and decide how much each one matters. The problem it solved was long-range dependencies: recurrent networks pass information step by step, which is slow to train and tends to lose early context. Attention connects any two positions directly, and all positions can be computed in parallel during training.

Most chat and code models today are **decoder-only** Transformers, a design used by the GPT series, including [GPT-3](https://arxiv.org/abs/2005.14165). They keep the attention and feed-forward blocks but drop the separate encoder.

## Why Do We Need It?

To predict the next token well, a model needs to know which earlier tokens are relevant right now. In `price = qty *`, the `*` should pay attention to `price` and `qty`; the `=` matters much less. In a 2,000-line file, the relevant definition might be far above the cursor.

Attention gives the model a learned, content-based way to pick that context for every token. It's also why prompts and retrieved documents work at all: anything you put in the context window can be attended to when the model generates its answer.

## How It Works

### Tokens and embeddings

A tokenizer splits text into tokens, usually sub-word pieces. Our line might become `price`, ` =`, ` qty`, ` *` (exact splits depend on the tokenizer). Each token ID is looked up in an embedding table, giving a vector of a few hundred to several thousand numbers. See [Embeddings](/handbook/concepts/embeddings/) for more on what those vectors capture.

### Queries, keys and values

In each attention layer, every token's vector is multiplied by three learned matrices to produce:

- a **query**: what this token is looking for,
- a **key**: what this token offers to others,
- a **value**: the information it passes on if selected.

For a token, the model computes the dot product of its query with every key, scales by the square root of the key dimension, applies softmax to turn the scores into weights that sum to 1, and takes the weighted sum of the values:

```text
Attention(Q, K, V) = softmax(Q · Kᵀ / √d_k) · V
```

The diagram above shows the result for the `*` token: most of its weight goes to `price` and `qty`. The output is a new vector for `*` that blends in what those tokens carry.

A decoder-only model adds a **causal mask**: a token may only attend to itself and earlier tokens, never to the future. That's what makes next-token prediction honest during training.

### Multi-head attention

One set of weights can only express one kind of relationship at a time. **Multi-head attention** runs several smaller attention computations — heads — in parallel, each with its own query, key and value matrices, then concatenates their outputs. The base model in the original paper used 8 heads of dimension 64 for a model width of 512. One head might track variable names, another syntax such as matching brackets, though what each head learns isn't designed by hand.

A Transformer block wraps attention with a feed-forward network, residual connections and normalization. Models stack dozens of these blocks.

### Positional information

Nothing in the attention formula itself says where a token sits: the score between two tokens depends only on their vectors. Order clearly matters (`price - qty` isn't `qty - price`), so models inject position. The original paper added sinusoidal position encodings to the embeddings. Many recent models instead use rotary position embeddings ([RoPE](https://arxiv.org/abs/2104.09864)), which rotate queries and keys according to their positions.

### Next-token prediction and the KV cache

After the last block, the model maps the final vector of the last token to a score for every token in its vocabulary. Sampling from those scores picks the next token, for example ` unit_price`. The new token is appended and the process repeats.

Recomputing keys and values for the whole prompt at every step would be wasteful, because earlier tokens never change. Inference engines store them in a **KV cache**. Each new token computes only its own query, key and value, then attends over the cached keys and values.

### Why context length is costly

| Cost | How it grows with sequence length *n* |
| --- | --- |
| Attention scores while processing a prompt | Every token against every token: about *n²* per layer |
| Generating one more token | Attends over all *n* cached tokens: about *n* |
| KV cache memory | One key and one value per token, per layer, per KV head: grows with *n* |

That's why a long prompt has a slow first token, why long chats get slower and costlier, and why serving long contexts needs a lot of GPU memory. Techniques such as grouped-query attention and memory-efficient attention kernels reduce these costs but don't remove the growth.

## Example

Here's a single attention head with a causal mask, in plain Python 3 with no libraries. The 2-dimensional queries, keys and values are made up for readability; a real model learns them and uses many more dimensions. Save it as `attention.py` and run `python attention.py`.

```python
import math

tokens = ["price", "=", "qty", "*"]

# Toy 2-dimensional queries, keys and values (a real model learns these).
Q = [[1.0, 0.0], [0.0, 1.0], [1.0, 1.0], [2.0, 0.5]]
K = [[2.0, 0.0], [0.0, 0.5], [1.5, 0.5], [0.2, 1.0]]
V = [[1.0, 0.0], [0.0, 0.0], [0.0, 1.0], [0.5, 0.5]]


def softmax(scores):
    top = max(scores)
    exps = [math.exp(s - top) for s in scores]
    total = sum(exps)
    return [e / total for e in exps]


d_k = len(K[0])
for i, token in enumerate(tokens):
    # Causal mask: position i may only look at positions 0..i.
    scores = [sum(q * k for q, k in zip(Q[i], K[j])) / math.sqrt(d_k)
              for j in range(i + 1)]
    weights = softmax(scores)
    output = [sum(w * V[j][d] for j, w in enumerate(weights)) for d in range(2)]
    shown = ", ".join(f"'{tokens[j]}' {w:.2f}" for j, w in enumerate(weights))
    print(f"{token:>5}: {shown} -> {[round(x, 2) for x in output]}")
```

Output:

```text
price: 'price' 1.00 -> [1.0, 0.0]
    =: 'price' 0.41, '=' 0.59 -> [0.41, 0.0]
  qty: 'price' 0.43, '=' 0.15, 'qty' 0.43 -> [0.43, 0.43]
    *: 'price' 0.56, '=' 0.04, 'qty' 0.33, '*' 0.06 -> [0.6, 0.36]
```

Each row is one token. The first token can only see itself, so its weight is 1.00. The `*` row matches the diagram: its query aligns most with the keys of `price` and `qty`, so their values dominate its output, while `=` gets only 0.04. Notice that each row's weights add up to 1 and only cover earlier positions; that's the softmax and the causal mask at work.

Subtracting the maximum score before `exp` doesn't change the result; it just keeps the numbers from overflowing, a standard trick in real implementations too.

## When to Use It

You rarely implement attention yourself, but understanding it helps you use LLMs well:

- **Put relevant material in the context.** The model can only attend to tokens it receives. This is the basis of RAG and of [context engineering](/handbook/concepts/context-engineering/).
- **Keep prompts focused.** Every extra token costs compute and KV cache memory, and irrelevant text competes for attention weight.
- **Budget for long contexts.** Time to first token and memory grow with prompt length; measure them with your real prompts.
- **Reuse prompt prefixes.** Some providers and inference servers cache the KV state of a shared prefix, such as a long system prompt.

Where it's a poor mental model:

- Attention weights aren't a reliable explanation of *why* a model answered something; treat them as one signal, not proof.
- A large context window doesn't guarantee the model uses all of it equally well. Test retrieval of facts placed in the middle of long inputs.
- Transformers process tokens, not characters, which explains surprising failures at counting letters or exact string manipulation.

## Summary

A Transformer turns tokens into vectors and refines them with stacked attention layers, where each token mixes in information from the tokens that matter to it, weighted by query–key similarity. Decoder-only LLMs use that to predict one token at a time, caching keys and values as they go.

For our code assistant, attention is how `*` finds `price` and `qty`. It's also why a longer prompt costs more: more tokens to compare, and more keys and values to keep in memory.

**Related:** [Embeddings](/handbook/concepts/embeddings/) · [Context Engineering](/handbook/concepts/context-engineering/) · [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/) · [Prompt Injection](/handbook/concepts/prompt-injection/) · [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)

[Vaswani et al.: Attention Is All You Need](https://arxiv.org/abs/1706.03762) · [Brown et al.: Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165) · [Su et al.: RoFormer (RoPE)](https://arxiv.org/abs/2104.09864)
