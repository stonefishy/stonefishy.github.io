---
title: pgvector vs Dedicated Vector Databases
layout: sheet
area: AI
technologies: [pgvector, PostgreSQL, Vector Database, Qdrant, Milvus, Pinecone]
updated: 2026-12-25
choices: ['pgvector', 'Dedicated vector DB']
criteria: ['Vectors next to your rows', 'Billions of vectors at scale']
diagramSection: Which One Should You Choose?
description: Compare pgvector in PostgreSQL with dedicated vector databases such as Pinecone, Milvus, Qdrant and Weaviate on scale, recall tuning, filtering, consistency, operations and cost, using a property listing search.
---

A property portal wants a search box that understands "bright two-bedroom near a park with room for a home office". The listings already live in PostgreSQL: address, city, price, bedrooms and a status that flips to `sold` the moment an offer is accepted. We add an embedding of each listing's description and photo captions, and search by meaning, but only within the buyer's city and budget, and never show a sold home.

You can keep those embeddings in PostgreSQL with pgvector or send them to a dedicated vector database. Let's look at what each one is, where they differ, and how the same filtered search looks in both.

## Key Points

- **pgvector** adds vector types, distance operators and HNSW and IVFFlat indexes to PostgreSQL, so vectors share transactions, joins, backups and SQL filters with the rest of your data.
- **Dedicated vector databases** such as Pinecone, Milvus, Qdrant and Weaviate are built around approximate nearest neighbour (ANN) search, with sharding, quantization, filtered search and hybrid retrieval as core features.
- Filtering is where the two feel most different: SQL `WHERE` clauses and iterative index scans in pgvector, payload or metadata filters evaluated inside the index in most dedicated engines.
- The real cost of a separate database is often the **sync pipeline**, not the license or bill.

## What Is pgvector?

[pgvector](https://github.com/pgvector/pgvector) is an open-source PostgreSQL extension for storing and searching vectors. It adds the `vector`, `halfvec`, `bit` and `sparsevec` types, distance operators such as `<->` (L2), `<#>` (negative inner product) and `<=>` (cosine), and two approximate index types: **HNSW**, a layered graph with better speed and recall but slower builds and more memory, and **IVFFlat**, which clusters vectors into lists and builds faster. Without an index, queries are exact. Because it is an extension, you get ACID transactions, point-in-time recovery, joins and replicas for free. pgvector 1.0.0 (December 2026) supports PostgreSQL 15 and later and turns on iterative index scans for HNSW by default, which helps filtered queries return enough rows.

## What Is a Dedicated Vector Database?

A [dedicated vector database](/handbook/concepts/vector-database/) is a system whose storage, indexing and query engine are designed around embeddings. Pinecone is a fully managed service; Milvus, Qdrant and Weaviate are open source with managed cloud offerings. They typically store each vector with a metadata payload, build ANN indexes such as HNSW or disk-based and quantized variants, shard and replicate collections across nodes, and offer filtered search, namespaces or tenants, and hybrid dense-plus-sparse retrieval through their own APIs. Your source of truth usually stays elsewhere, so you copy data into them.

## Key Differences

| Dimension | pgvector | Dedicated vector database |
| --- | --- | --- |
| Data model | A column in a normal table; join to any other table | A collection of vectors with a metadata payload |
| Consistency | Same transaction as the row; a sold listing disappears at commit | Eventually consistent with your main database through a sync job |
| Scale | One primary plus read replicas; sharding through Citus or similar | Built-in sharding and replication across nodes |
| Recall and latency tuning | `m`, `ef_construction`, `hnsw.ef_search`, `ivfflat.probes`, `halfvec` and binary quantization | Index type, quantization, segment and shard settings, often per collection |
| Filtering | Any SQL predicate; B-tree, partial indexes, partitions and iterative scans | Payload filters inside the ANN search; needs payload indexes and supported operators |
| Hybrid search | Combine with PostgreSQL full-text search yourself | Often built in (sparse vectors, BM25, rank fusion) |
| Operations | Your existing PostgreSQL backups, monitoring and on-call | A new system to run, or a managed service to integrate and secure |
| Cost | No extra service; index memory competes with OLTP workloads | Separate bill or cluster; sized for vector workloads |

The consistency row matters more than it looks. In a property portal, showing a home that sold ten minutes ago is a real bug, not a ranking issue.

## A Practical Scenario

The requirement: **return the 10 listings closest in meaning to the buyer's query, in Lisbon, at most 450,000 EUR, with status `active`.** Assume 1,536-dimension embeddings from your embedding model, shown as `$1`.

### pgvector: One Query, One Transaction

```sql
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE listing ADD COLUMN embedding vector(1536);

CREATE INDEX CONCURRENTLY listing_embedding_hnsw
  ON listing USING hnsw (embedding vector_cosine_ops);
CREATE INDEX listing_city_price ON listing (city, price) WHERE status = 'active';

SELECT id, title, price
FROM listing
WHERE city = 'Lisbon' AND price <= 450000 AND status = 'active'
ORDER BY embedding <=> $1
LIMIT 10;
```

PostgreSQL can either use the B-tree to find the few hundred active Lisbon listings and compute exact distances, or walk the HNSW graph and discard rows that fail the filter. With iterative scans on, pgvector keeps scanning the graph until it finds enough matches or reaches `hnsw.max_scan_tuples`. Check which plan you get with `EXPLAIN (ANALYZE, BUFFERS)`, and raise `hnsw.ef_search` with `SET LOCAL` if recall is low. When the offer is accepted, `UPDATE listing SET status = 'sold'` hides the home from the very next search.

### Dedicated Vector Database: Index the Payload, Sync the Changes

Here is the same search as a Qdrant-style query. Other products use different syntax for the same idea (illustrative):

```json
POST /collections/listings/points/query
{
  "query": [0.012, -0.044, 0.091],
  "filter": {
    "must": [
      { "key": "city",   "match": { "value": "Lisbon" } },
      { "key": "status", "match": { "value": "active" } },
      { "key": "price",  "range": { "lte": 450000 } }
    ]
  },
  "limit": 10,
  "with_payload": true
}
```

The vector database evaluates the filter during the graph search, which works well at large scale, but you must create payload indexes for `city`, `status` and `price`. The harder part is keeping the payload current. When a listing sells, an outbox table or CDC stream from PostgreSQL has to update the point, and the search can show the sold home until that update lands. Then the app fetches full listing details from PostgreSQL anyway.

## Which One Should You Choose?

Choose **pgvector** when your data already lives in PostgreSQL, results must respect transactional state such as stock, permissions or status, and your vector count fits on a well-sized PostgreSQL instance with replicas. That covers most retrieval-augmented generation (RAG) and semantic search features in business applications. Use `halfvec` and binary quantization before you outgrow it.

Choose a **dedicated vector database** when vectors are the main workload: hundreds of millions to billions of embeddings, very high query rates, many tenants with separate indexes, or built-in hybrid search you don't want to assemble yourself. Budget for the sync pipeline and for reconciling deletes.

For our property portal, start with pgvector. Measure recall against exact search, watch index memory next to your OLTP workload, and move the vectors to a dedicated database only when those measurements show PostgreSQL can't keep up.

**Related:** [Vector Database](/handbook/concepts/vector-database/) · [Embeddings](/handbook/concepts/embeddings/) · [Database Indexes](/handbook/concepts/database-indexes/) · [ANN and HNSW](/handbook/glossary/ann-hnsw/) · [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/)

[pgvector README](https://github.com/pgvector/pgvector) · [PostgreSQL index types](https://www.postgresql.org/docs/current/indexes-types.html) · [Qdrant filtering](https://qdrant.tech/documentation/concepts/filtering/)
