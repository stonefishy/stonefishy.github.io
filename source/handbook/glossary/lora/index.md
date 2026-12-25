---
title: LoRA
expansion: Low-Rank Adaptation
layout: sheet
area: AI
technologies: [LoRA, Fine-Tuning, LLM, PEFT]
updated: 2026-12-25
description: Learn how LoRA fine-tunes a large model by training two small matrices instead of the full weights.
---

**Low-Rank Adaptation (LoRA)** is a fine-tuning method that freezes a pre-trained model's weights and trains a small low-rank update for selected weight matrices instead.

Full fine-tuning updates every parameter, so each adapted model is a complete copy of the original. [Hu et al. (2021)](https://arxiv.org/abs/2106.09685) observed that the weight change needed to adapt a model tends to have a low "intrinsic rank". LoRA therefore writes the update for a frozen weight matrix `W0` of size `d x k` as the product of two thin matrices:

```text
W0 + ΔW = W0 + B A     where B is d x r, A is r x k, and r is much smaller than d and k
```

Only `A` and `B` are trained. `A` starts as random Gaussian values and `B` as zeros, so training begins from exactly the original model, and the update is scaled by `alpha / r`. The paper reports that, compared with fully fine-tuning GPT-3 175B with Adam, LoRA reduced trainable parameters by 10,000 times and GPU memory by 3 times, with comparable quality.

Because `B A` has the same shape as `W0`, you can merge it into the weights for deployment, so there's no extra inference latency. You can also keep one base model and swap small adapters per task. LoRA changes behaviour and style well; for facts that change often, [RAG](/handbook/glossary/rag/) is usually the better tool.

## Example

A customs broker adapts an open model to classify declaration notes. For one 4096 x 4096 attention projection with rank 8, the arithmetic is:

```python
d = k = 4096
r = 8
full = d * k            # parameters updated by full fine-tuning
lora = d * r + r * k    # parameters in B and A
print(full, lora, f"{lora / full:.2%}")
```

```text
16777216 65536 0.39%
```

Each adapted matrix trains well under 1% of its parameters, so the saved adapter stays small.

## Related

- [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/)
- [Transformer and Attention](/handbook/concepts/transformer-and-attention/)
- [LLM](/handbook/glossary/llm/)
- [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)
- [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685)
