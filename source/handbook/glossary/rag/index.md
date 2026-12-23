---
title: RAG
expansion: Retrieval-Augmented Generation
layout: sheet
area: AI
technologies: [AI, RAG, Embeddings]
updated: 2025-11-28
description: Learn how RAG answers a question with evidence retrieved from a collection at request time.
flow: ['Ask a question', 'Search permitted sources', 'Add passages to the prompt', 'Answer with citations']
---

**Retrieval-Augmented Generation (RAG)** is a technique in which an application retrieves relevant passages from a document collection when a question arrives and adds them to the model's prompt, so the answer rests on that evidence.

The term comes from a 2020 paper by Lewis et al. A typical system works in two phases. Ahead of time, it splits documents into chunks, turns each chunk into an embedding and stores it in a search index, often a vector database. At request time, it searches that index, filters the results to sources the user may read, ranks them and passes the best passages to the model with instructions to cite them.

Because knowledge lives in the index rather than in the model's weights, you can update a document and get a new answer without retraining. Citations also let readers check the source.

The weak point is retrieval. If the search returns the wrong passage, the model writes a confident answer from the wrong evidence. When a RAG answer is wrong, look at the retrieved passages before you change the prompt.

## Example

A customer asks a support chatbot, "Can I charge my P20 outdoors?" The bot answers yes and links to the manual for the P20 **Pro**. The search matched the right topic in the wrong product.

Filtering by exact model number and revision fixes the retrieval. If the P20 manual has a section on outdoor use but nothing on charging, the right answer is that the charging instructions weren't found, not a guess based on a related paragraph.

## Related

- [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/)
- [Vector Database](/handbook/concepts/vector-database/)
- [Extracting PDF content to Markdown for RAG](/2025/11/05/several-ways-to-extracting-pdf-content-to-markdown-for-llm-rag/)
- [Original RAG paper](https://arxiv.org/abs/2005.11401)
