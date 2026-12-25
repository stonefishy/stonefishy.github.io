---
title: ANN and HNSW
expansion: Approximate Nearest Neighbor / Hierarchical Navigable Small World
layout: sheet
area: AI
technologies: [Vector Search, ANN, HNSW, Embeddings]
updated: 2026-12-25
description: Learn how ANN search trades a little accuracy for speed and how the HNSW graph index does it.
---

**Approximate Nearest Neighbor (ANN)** search finds vectors that are very likely, but not guaranteed, to be the closest to a query; **Hierarchical Navigable Small World (HNSW)** is a graph-based index and one of the most widely used ways to do it.

Exact nearest-neighbor search compares the query with every stored vector. That's fine for thousands of [embeddings](/handbook/concepts/embeddings/) and too slow for millions. ANN indexes give up a little accuracy for a large speed-up. You measure the loss as **recall**: the share of the true top-k results the index actually returns.

HNSW, introduced by [Malkov and Yashunin](https://arxiv.org/abs/1603.09320), builds several layers of proximity graphs. Each vector is linked to its near neighbours, and each vector's highest layer is chosen at random with an exponentially decaying probability, so upper layers are sparse and lower layers dense. A search enters at the top, greedily walks toward the query, then drops a layer and repeats, much like a skip list. The paper reports logarithmic complexity scaling.

You tune it with a few parameters: `M` (links per node) and `ef_construction` affect build time, memory and graph quality; `ef_search` sets how many candidates a query keeps, trading latency for recall. HNSW indexes are memory-hungry, and deletes and frequent updates are harder than in a B-tree.

## Example

A patent-search tool stores one embedding per claim in PostgreSQL with pgvector and adds an HNSW index:

```sql
CREATE INDEX ON patent_claims
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

SET hnsw.ef_search = 100;

SELECT patent_id, claim_no
FROM patent_claims
ORDER BY embedding <=> $1
LIMIT 10;
```

Raising `ef_search` makes the query examine more candidates. Compare its results with an exact scan on a sample of queries to measure recall before you settle on a value.

## Related

- [Vector Database](/handbook/concepts/vector-database/)
- [Embeddings](/handbook/concepts/embeddings/)
- [pgvector vs Dedicated Vector Databases](/handbook/comparisons/pgvector-vs-dedicated-vector-databases/)
- [Database Indexes](/handbook/concepts/database-indexes/)
- [HNSW paper](https://arxiv.org/abs/1603.09320)
