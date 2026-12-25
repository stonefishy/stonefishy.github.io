---
title: Embeddings
layout: sheet
area: AI
technologies: [AI, Embeddings, RAG, Python]
updated: 2026-12-25
diagram: embeddings
diagramAlt: The query vector for how computers were invented points almost the same way as the microchips episode and far from the sourdough episode.
diagramSection: How It Works
description: Learn what embeddings are, how cosine similarity compares them, and how to choose, store and version embedding models for semantic search, clustering, recommendations and RAG.
---

A listener types "how computers were invented" into a podcast app. The best episode is called *Inside the first microchips*, and its description never uses the words "computer" or "invented". Keyword search finds nothing useful. How do we find it anyway?

We turn both the query and every episode description into **embeddings**: lists of numbers whose positions capture meaning. Texts about similar things end up close together, even when they share no words. In this entry we'll build that podcast search with toy vectors and look at what you need to get right in production.

## Key Points

- An embedding is a **fixed-length vector of numbers** that represents a piece of content so that similar content gets nearby vectors.
- Embeddings come from a trained model; you compare them with **cosine similarity** or, for normalized vectors, the **dot product**.
- They power **semantic search, clustering, recommendations, deduplication and RAG retrieval**.
- Vectors from **different models are not comparable**. Store the model name and version with every vector and re-embed everything when you switch.
- Similarity is not truth: embeddings capture topical closeness, not correctness, recency or exact matches.

## What Are Embeddings?

An embedding is a dense vector, typically with hundreds to a few thousand numbers, produced by a model so that the geometric distance between vectors reflects how related their inputs are. The input can be a word, a sentence, a document, an image or a product.

The idea became widely known through word vectors such as [word2vec](https://arxiv.org/abs/1301.3781) (Mikolov et al., 2013), which learned one vector per word from the words around it. Later models embed whole sentences and passages; [Sentence-BERT](https://arxiv.org/abs/1908.10084) showed how to train a Transformer so that sentence vectors can be compared directly with cosine similarity.

The problem embeddings solve is **matching by meaning**. Keyword search needs shared words; embeddings let "first microchips" match "how computers were invented" because the model has learned that those topics are related.

## Why Do We Need It?

Our podcast app has thousands of episodes, written by different hosts in different styles. Listeners search with their own words, and synonyms, paraphrases and broader topics are the norm, not the exception.

Embeddings give us one numeric representation that works across all of that. Once every episode is a vector, several features become nearest-neighbour lookups:

- **Semantic search**: embed the query, return the closest episodes.
- **Recommendations**: "more like this" is the nearest neighbours of an episode the listener finished.
- **Clustering**: group episodes into topics without labelling them by hand.
- **Deduplication**: flag re-uploads whose descriptions are almost identical.
- **RAG**: retrieve the most relevant transcript passages to put into an LLM prompt.

## How It Works

### Producing embeddings

An embedding model is usually a Transformer encoder. It splits the text into tokens, computes a vector for each token with attention layers, and **pools** them into one vector, for example by averaging. Training pushes related pairs (a question and its answer, a title and its description) close together and unrelated pairs apart. See [Transformer and Attention](/handbook/concepts/transformer-and-attention/) for what happens inside.

You don't train this yourself for most applications. You call a hosted embedding API or run an open model locally, and store the vectors it returns.

### Comparing vectors

The diagram above shows the idea in two dimensions: the query vector points in almost the same direction as the microchips episode and in a very different direction from the sourdough episode. **Cosine similarity** measures exactly that angle:

```text
cosine(a, b) = (a · b) / (|a| × |b|)
```

It ranges from -1 to 1, and higher means more similar. The **dot product** `a · b` is the same calculation without dividing by the lengths, so it also rewards longer vectors. If you **normalize** every vector to length 1 first, dot product and cosine similarity give identical results, and the dot product is cheaper to compute. Euclidean distance on normalized vectors ranks results in the same order too.

### Dimensions and normalization

| Choice | What it affects |
| --- | --- |
| Dimensions | More dimensions can capture finer distinctions but cost more storage and search time. |
| Normalization | Normalized vectors let you use the dot product safely; check whether your model already returns them. |
| Precision | Storing `float16` or quantized vectors saves memory at some loss of accuracy. |
| Truncation | Some models are trained so a prefix of the vector still works; most aren't, so check before cutting dimensions. |

Individual dimensions in a real model have no human-readable meaning. Only distances between vectors carry information.

### Choosing and versioning a model

Pick a model by testing it on your data. Public benchmarks such as [MTEB](https://arxiv.org/abs/2210.07316) are a useful shortlist, but a few dozen real podcast queries with known good answers tell you more. Also consider language coverage, maximum input length, dimensions, cost and whether data may leave your network.

Treat the model as part of your schema. A vector from one model means nothing in another model's space, even if both have the same number of dimensions. Store `model` and `model_version` next to each vector, and when you upgrade, re-embed the whole catalogue into a new index before switching queries over.

## Example

This Python 3 script ranks four episodes for our query with toy 4-dimensional vectors. To make the numbers readable, we pretend the axes mean cooking, history, technology and comedy; a real model's vectors are longer and unlabeled. Save it as `embed.py` and run `python embed.py`.

```python
import math

# Toy 4-dimensional embeddings. Pretend the axes mean
# [cooking, history, technology, comedy]; real models learn
# hundreds of unlabeled dimensions.
episodes = {
    "Sourdough starters explained": [0.9, 0.1, 0.0, 0.2],
    "The fall of Constantinople": [0.0, 0.95, 0.1, 0.0],
    "Inside the first microchips": [0.0, 0.5, 0.85, 0.1],
    "Stand-up comics on bad gigs": [0.1, 0.0, 0.0, 0.95],
}
query = [0.1, 0.6, 0.7, 0.0]  # "how computers were invented"


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def normalize(v):
    length = math.sqrt(dot(v, v))
    return [x / length for x in v]


def cosine(a, b):
    return dot(normalize(a), normalize(b))


ranked = sorted(episodes.items(), key=lambda item: cosine(query, item[1]), reverse=True)
for title, vector in ranked:
    print(f"{cosine(query, vector):.3f}  {title}")

long_vector = [x * 3 for x in episodes["Inside the first microchips"]]
print("dot product, original vs 3x longer:",
      round(dot(query, episodes["Inside the first microchips"]), 3),
      round(dot(query, long_vector), 3))
print("cosine, original vs 3x longer:",
      round(cosine(query, episodes["Inside the first microchips"]), 3),
      round(cosine(query, long_vector), 3))
```

Output:

```text
0.974  Inside the first microchips
0.722  The fall of Constantinople
0.174  Sourdough starters explained
0.011  Stand-up comics on bad gigs
dot product, original vs 3x longer: 0.895 2.685
cosine, original vs 3x longer: 0.974 0.974
```

The microchips episode wins even though it shares no words with the query. The history episode comes second because the query leans on history too. The last two lines show why normalization matters: scaling a vector triples its dot product but leaves cosine similarity unchanged.

At real scale you wouldn't loop over every episode. You'd store the vectors in a [vector database](/handbook/concepts/vector-database/) or an index that supports approximate nearest-neighbour search.

## When to Use It

Embeddings fit when users describe what they want in their own words, or when you need "similar items" without hand-made labels. They're a poor fit, or need help, in these cases:

| Situation | Better approach |
| --- | --- |
| Exact identifiers, codes or names (`EP-1042`, a guest's surname) | Keyword or filter search, often combined with embeddings (hybrid search) |
| Hard constraints such as language, date or explicit-content flags | Metadata filters before or after the vector search |
| "Most recent" or "most popular" | Sorting on fields, not similarity |
| Questions that need a specific fact to be correct | Retrieval plus checking, not similarity alone |

Pitfalls to watch for:

- **Mixing models** in one index, or querying with a different model than the one used to index.
- **Embedding long documents as one vector.** Split transcripts into passages so one topic doesn't drown out the rest.
- **Ignoring input limits.** Many models silently truncate text beyond their maximum length.
- **Trusting a fixed similarity threshold** across models. Score ranges differ; tune thresholds on your own data.
- **Forgetting privacy.** Embeddings are derived from your content and can leak information about it; protect them like the source text.

## Summary

An embedding turns content into a vector so that related things sit close together, and cosine similarity measures how close. That one idea drives semantic search, recommendations, clustering and RAG retrieval.

For our podcast app, it means "how computers were invented" finds *Inside the first microchips*. Choose the model by testing on real queries, normalize consistently, and version vectors with the model that made them.

**Related:** [Vector Database](/handbook/concepts/vector-database/) · [Transformer and Attention](/handbook/concepts/transformer-and-attention/) · [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/) · [RAG](/handbook/glossary/rag/) · [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/)

[Mikolov et al.: Efficient Estimation of Word Representations (word2vec)](https://arxiv.org/abs/1301.3781) · [Reimers and Gurevych: Sentence-BERT](https://arxiv.org/abs/1908.10084) · [Muennighoff et al.: MTEB](https://arxiv.org/abs/2210.07316)
