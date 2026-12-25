---
title: KV Cache
expansion: Key-Value Cache
layout: sheet
area: AI
technologies: [LLM, Transformers, Inference, KV Cache]
updated: 2026-12-25
description: Learn how the KV cache speeds up LLM text generation and why it dominates GPU memory in serving.
---

**Key-Value Cache (KV cache)** is the store of attention keys and values that a Transformer computes for earlier tokens and reuses while it generates the next ones.

In [attention](/handbook/concepts/transformer-and-attention/), each new token's query is compared with the keys of all earlier tokens, and their values are blended into the result. An [LLM](/handbook/glossary/llm/) generates one token at a time, and the keys and values of earlier tokens don't change. Without a cache, every step would recompute them for the whole sequence. With one, each step computes K and V only for the new token, appends them, and reads the rest from memory.

That turns a compute problem into a memory problem. The cache grows linearly with sequence length and with the number of concurrent requests. Its size per token is roughly `2 (K and V) x layers x KV heads x head dimension x bytes per value`. This is why long contexts and big batches run out of GPU memory, and why serving systems work hard on it. [vLLM's PagedAttention](https://arxiv.org/abs/2309.06180) allocates the cache in fixed-size blocks to reduce fragmentation, and models with grouped-query attention use fewer KV heads to shrink it.

The KV cache is per request and lives only during inference. Don't confuse it with prompt caching offered by APIs, which reuses the cache for a shared prompt prefix across requests.

## Example

A code-review assistant runs a model with 32 layers and 32 attention heads of dimension 128, storing the cache in 16-bit floats:

```python
layers, kv_heads, head_dim, bytes_per_value = 32, 32, 128, 2
per_token = 2 * layers * kv_heads * head_dim * bytes_per_value
print(per_token, per_token * 4096 / 2**30)
```

```text
524288 2.0
```

That's 512 KiB per token, so one 4,096-token request needs 2 GiB of cache. Ten such requests in a batch need 20 GiB before counting the model weights.

## Related

- [Transformer and Attention](/handbook/concepts/transformer-and-attention/)
- [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)
- [LLM](/handbook/glossary/llm/)
- [MoE](/handbook/glossary/moe/)
- [Efficient Memory Management for LLM Serving with PagedAttention](https://arxiv.org/abs/2309.06180)
