---
title: CDC
expansion: Change Data Capture
layout: sheet
area: Data
technologies: [CDC, Debezium, Kafka]
updated: 2026-12-25
description: Learn how Change Data Capture turns database inserts, updates and deletes into a stream of events.
---

**Change Data Capture (CDC)** is a technique for detecting row-level changes in a database, such as inserts, updates and deletes, and delivering them as a stream of events to other systems.

There are three common ways to capture changes. **Log-based** CDC reads the database's own transaction log, such as the PostgreSQL write-ahead log through logical decoding or the MySQL binlog. It adds little load, sees deletes and keeps changes in commit order. **Query-based** CDC polls for rows with a newer `updated_at`, which is simple but misses deletes and intermediate updates. **Trigger-based** CDC writes every change to a changelog table, at the cost of extra work on each write.

Typical uses are keeping a search index, cache or data warehouse in sync with an operational database, and feeding event-driven services without the application writing to two systems. [Debezium](https://debezium.io/documentation/reference/stable/features.html) is a widely used open-source log-based CDC platform that runs on Kafka Connect.

Plan for the details: the initial snapshot of existing rows, schema changes, and duplicates, since most pipelines deliver at least once. Consumers should apply events idempotently, for example by upserting on the primary key.

## Example

A CRM stores customers in PostgreSQL and serves search from OpenSearch. When a customer changes their email, the CDC pipeline emits an event like this (illustrative and simplified):

```json
{
  "op": "u",
  "before": { "id": 42, "email": "old@example.com" },
  "after": { "id": 42, "email": "new@example.com" },
  "source": { "table": "customers" }
}
```

The consumer upserts document 42 in the search index. Replaying the same event leaves the index unchanged.

## Related

- [Event-Driven Design](/handbook/best-practices/event-driven-design/)
- [Idempotency](/handbook/concepts/idempotency/)
- [Exactly-Once Delivery](/handbook/concepts/exactly-once-delivery/)
- [ETL vs ELT](/handbook/glossary/etl-elt/)
- [Debezium: Features](https://debezium.io/documentation/reference/stable/features.html)
