---
title: MoE
expansion: Mixture of Experts
layout: sheet
area: AI
technologies: [MoE, LLM, Transformers, Sparse Models]
updated: 2026-12-25
description: Learn how a Mixture of Experts layer grows model capacity while running only a few experts per token.
---

**Mixture of Experts (MoE)** is a neural network design in which a layer contains many sub-networks, the experts, and a learned gating network picks a few of them to process each input.

The idea is old, but [Shazeer et al. (2017)](https://arxiv.org/abs/1701.06538) made it practical at scale with the **sparsely-gated** MoE layer. A trainable gate scores every expert for each input, keeps only the top *k*, and combines their outputs weighted by the gate. The paper used noisy top-k gating, added a loss term to stop the gate from sending everything to a few favourite experts, and trained models with up to 137 billion parameters in MoE layers placed between stacked LSTM layers.

The appeal is **conditional computation**: total parameters, and with them capacity, grow with the number of experts, while the compute per token grows only with *k*. In today's [Transformer](/handbook/concepts/transformer-and-attention/) LLMs, MoE layers usually replace the feed-forward block, and routing happens per token.

The trade-offs are operational. Every expert must sit in memory even though few run, so an MoE model needs far more GPU memory than its per-token compute suggests. Uneven routing creates hot experts, and spreading experts across GPUs adds network traffic. When you read a model card, check both numbers: total parameters and active parameters per token.

## Example

Take a toy MoE layer with 8 experts and top-2 routing. A shipping company translates cargo manifests, and the token `"refrigerated"` arrives. The gate's scores pick experts 3 and 6, with weights 0.7 and 0.3. Only those two feed-forward networks run, and the layer's output is `0.7 * expert3(x) + 0.3 * expert6(x)`. The other six experts cost memory but no compute for this token. The layer holds 8 experts' worth of parameters while doing the work of about 2.

## Related

- [Transformer and Attention](/handbook/concepts/transformer-and-attention/)
- [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)
- [LLM](/handbook/glossary/llm/)
- [KV Cache](/handbook/glossary/kv-cache/)
- [Outrageously Large Neural Networks: The Sparsely-Gated MoE Layer](https://arxiv.org/abs/1701.06538)
