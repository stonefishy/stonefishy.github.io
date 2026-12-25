---
title: Vector Database
layout: sheet
area: AI
technologies: [AI, Embeddings, PostgreSQL]
updated: 2026-12-25
diagram: vector
diagramAlt: The query direction is closer to one document vector than another under cosine similarity.
diagramSection: How It Works
description: Learn what a vector database stores, how embeddings and nearest-neighbor search find related help-center articles, and when exact or approximate search is the right choice.
---

If you search your help center for "recover my account," which article would you expect to see first? Probably "Reset a forgotten password." Now try to find a word that appears in both phrases. There isn't one, so a keyword search can easily miss it.

A vector database is built for this kind of search. In this entry we'll look at what it stores, how it finds related articles, and when you actually need one.

## Key Points

- A vector database stores embeddings with IDs and metadata and returns the k vectors closest to a query vector.
- Index and query with the same embedding model; re-embed everything when you change it.
- Exact search is fine for small collections. ANN indexes such as HNSW trade a little recall for speed, so measure recall@k before switching.
- Apply locale and permission filters inside the query, not after the results leave the database.
- Use it for search by meaning; exact IDs, error codes and SKUs belong in ordinary indexes or a hybrid search.
## What Is a Vector Database?

A vector database stores *embeddings*, lists of numbers that represent the meaning of a piece of text, an image or other data, and finds the stored vectors closest to a query vector. Each vector is saved with an ID and metadata, such as the article title, locale or product area, so you can filter results and look up the original content.

Embeddings come from an embedding model. The model is trained so that texts with similar meanings end up close together, even when they share no words. "Recover my account" and "Reset a forgotten password" get vectors pointing in a similar direction; "Download your invoices" points somewhere else.

The term covers dedicated products such as Pinecone, Qdrant, Weaviate and Milvus, and extensions such as [pgvector](https://github.com/pgvector/pgvector) that add vector columns and indexes to an existing database. The problem they solve is the same: search by meaning, quickly, across many items.

## Why Do We Need It?

You could keep the vectors in a list and compare the query with every one of them. With a few hundred help articles, that's perfectly fine. With millions of support conversations, each with 1,536 numbers, comparing every vector on every search gets slow and expensive.

A vector database adds three things you'd otherwise build yourself:

- **Storage** for vectors next to their IDs and metadata, with updates and deletes.
- **Indexes** that find nearest neighbors without scanning everything.
- **Filtering** so "only English articles" or "only articles this user can see" is part of the same query.

## How It Works

The diagram above compares directions. The query arrow is close to one document and far from the unrelated one. Cosine similarity measures exactly that: the smaller the angle, the higher the score. Length doesn't matter, only direction.

A complete search has two paths:

{% image /assets/images/handbook/vector-database-pipeline.svg, width=640px, alt="Articles pass through an embedding model into a vector store; search text passes through the same model and a nearest-neighbor search with a filter returns the top-k IDs" %}

The top path runs when an article changes. The bottom path runs on every search. Notice that both use the *same* embedding model. Vectors from two different models live in different spaces, and comparing them gives meaningless scores.

The core parts are:

- **Embedding model**: turns text into a fixed-length vector. Every vector in one index must have the same number of dimensions.
- **Distance metric**: cosine distance, inner product or Euclidean (L2) distance. Use the one your embedding model recommends.
- **Index**: either exact search, which compares every vector, or an approximate nearest neighbor (ANN) index such as HNSW or IVFFlat, which trades a little accuracy for a lot of speed.
- **Query**: "give me the top k vectors closest to this one, where locale is `en`."

## Example

We can try the whole idea without installing anything. The vectors below are hand-picked three-dimensional values, not the output of a real embedding model, so you can see how the ranking works. Run it with Python 3.8 or later.

```python
from math import sqrt

# Hand-picked 3-dimensional vectors for illustration, not real embeddings.
articles = [
    {"id": 101, "title": "Reset a forgotten password", "locale": "en", "vector": (0.9, 0.1, 0.1)},
    {"id": 102, "title": "Change your sign-in email", "locale": "en", "vector": (0.6, 0.6, 0.2)},
    {"id": 103, "title": "Download your invoices", "locale": "en", "vector": (0.1, 0.9, 0.2)},
    {"id": 104, "title": "Passwort zurücksetzen", "locale": "de", "vector": (0.9, 0.1, 0.2)},
]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    return dot / (sqrt(sum(x * x for x in a)) * sqrt(sum(y * y for y in b)))


def search(query_vector, locale, k=3):
    candidates = [a for a in articles if a["locale"] == locale]
    scored = [(cosine(query_vector, a["vector"]), a) for a in candidates]
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return scored[:k]


query = (0.8, 0.2, 0.0)  # pretend embedding of "recover my account"
for score, article in search(query, locale="en"):
    print(f'{article["id"]}  {score:.3f}  {article["title"]}')
```

```text
101  0.985  Reset a forgotten password
102  0.835  Change your sign-in email
103  0.340  Download your invoices
```

The password article comes first, and the German article never appears because the locale filter removed it before ranking. Try changing `(0.9, 0.1, 0.1)` to `(1.8, 0.2, 0.2)`. The arrow is twice as long but points the same way, so the score stays at `0.985`. Also notice that `0.985` isn't a probability. It only tells you the order.

In PostgreSQL with pgvector, the same search looks like this. The `<=>` operator is cosine distance, so `1 - distance` gives the similarity:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE articles (
    id bigint PRIMARY KEY,
    title text NOT NULL,
    locale text NOT NULL,
    embedding vector(3)
);

SELECT id, title, 1 - (embedding <=> '[0.8,0.2,0.0]') AS similarity
FROM articles
WHERE locale = 'en'
ORDER BY embedding <=> '[0.8,0.2,0.0]'
LIMIT 3;

CREATE INDEX ON articles USING hnsw (embedding vector_cosine_ops);
```

Without the index, PostgreSQL does an exact scan. With the HNSW index, it can answer much faster but may occasionally miss a true neighbor.

## When to Use It

A vector database fits when users describe things in their own words: help-center and documentation search, "similar tickets" suggestions, recommendations, and the retrieval step of a [RAG application](/handbook/concepts/rag-vs-fine-tuning/).

It's a poor fit for exact lookups. Searching for an order number, an error code like `E1043` or a SKU works better with ordinary indexes or keyword search. Many teams combine both in a *hybrid search* and merge the rankings.

Here are the pitfalls to check:

- **Mixed models.** Re-embed everything when you change the embedding model, and don't mix vectors from two models in one index.
- **Approximate recall.** Before switching to an ANN index, run the same queries both ways. If the approximate search finds eight of the ten IDs returned by the exact search, recall@10 for that query is `0.8`.
- **Filters and permissions.** Apply locale and access filters in the query, not after you've sent results to a user or a model. With ANN indexes, a strict filter can also return fewer than k rows. pgvector's iterative index scans address this; [pgvector 1.0](https://github.com/pgvector/pgvector#filtering) enables them by default for HNSW, and older versions need `SET hnsw.iterative_scan = strict_order`.
- **Chunking.** Long articles are usually split into passages before embedding. Chunks that are too large blur the meaning; chunks that are too small lose context.

If you're building a [RAG chatbot](/2025/01/23/rag-chatbot-base-on-azure-openai/), print the passages returned for a test query before sending them to the model. Did the password reset instructions even make it into the results? That's the first thing to check when the chatbot answers the wrong question.

## Summary

The quality of the results depends mostly on the embedding model and on using it consistently; the index mainly decides speed and recall.

Start with exact search or pgvector on the database you already run. Move to an ANN index or a dedicated product when your measurements show you need it.

**Related:** [Embeddings](/handbook/concepts/embeddings/) · [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/) · [Database Indexes](/handbook/concepts/database-indexes/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/) · [AI and LLMs](/handbook/cheat-sheets/ai-llm/) · [Database Design Principles](/handbook/best-practices/database-design-principles/)

[pgvector: Distance operators and indexing](https://github.com/pgvector/pgvector)
