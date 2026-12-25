---
title: SQL vs NoSQL
layout: sheet
area: Databases
technologies: [PostgreSQL, DynamoDB, MongoDB, SQL]
updated: 2026-12-25
choices: ['SQL', 'NoSQL']
criteria: ['Relations and ad hoc queries', 'Known access at huge scale']
diagramSection: Which One Should You Choose?
description: Compare relational databases with document, key-value, wide-column and graph stores on data model, transactions, scaling and queries, then model one pet adoption rule in PostgreSQL and DynamoDB.
---

An animal shelter puts its dogs, cats and rabbits online. Each species has different attributes: a dog has a breed and "good with cats", a rabbit has "litter trained". Many people can apply for the same dog, but only **one application may be approved per animal**, even when two volunteers click **Approve** at the same moment.

Should that live in a relational database or a NoSQL store? Both can do it. They differ in where the rule lives, which queries stay cheap later and how far each one scales before you have to redesign. Let's look at what each family is, where they differ and how we'd build the shelter in both.

## Key Points

- SQL databases model data as related tables with a declared schema; NoSQL is an umbrella for document, key-value, wide-column and graph stores.
- Relational databases give you multi-row ACID transactions and ad hoc joins by default. NoSQL stores trade some of that for built-in horizontal scale and an access-pattern-first model.
- Many NoSQL stores now support transactions, and PostgreSQL stores JSON well, so the line is blurrier than the names suggest.
- Pick by access patterns and consistency needs, not by guesses about future scale.

## What Is SQL?

A relational (SQL) database stores data in tables of rows and columns, links tables through keys and queries them with SQL. The model comes from E. F. Codd's 1970 relational paper. The schema is declared up front, and the database enforces it with types, `NOT NULL`, foreign keys, unique and `CHECK` constraints. Transactions are ACID, so several rows change together or not at all. PostgreSQL, MySQL, SQL Server and Oracle are the common engines. They usually scale up on one primary node, add read replicas for reads and turn to partitioning or sharding when one node is no longer enough.

## What Is NoSQL?

NoSQL is a family of non-relational databases that became popular in the late 2000s, when large web companies needed to spread data across many machines. There are four main shapes:

- **Document stores** such as MongoDB keep JSON-like documents, each with its own fields.
- **Key-value stores** such as Redis and Amazon DynamoDB look up a value by its key. DynamoDB adds a sort key, so related items can share a partition.
- **Wide-column stores** such as Apache Cassandra group rows into partitions and spread partitions across nodes.
- **Graph databases** such as Neo4j store nodes and relationships and traverse them directly.

What they share is a model designed around **how you'll read the data**, partitioning built in from the start and a flexible schema that the application, rather than the database, mostly enforces.

## Key Differences

| Dimension | SQL (relational) | NoSQL (document, key-value, wide-column, graph) |
| --- | --- | --- |
| Data model | Normalized tables linked by keys. | Documents, items, partitions or graphs, usually shaped around read patterns. |
| Schema | Declared and enforced by the database; changes through migrations. | Flexible per record; validation is optional and mostly in the application. |
| Transactions | Multi-row, multi-table ACID transactions by default. | Single-item atomicity is standard; multi-item transactions exist in some stores, with limits (DynamoDB: up to 100 actions). |
| Consistency | Strong on the primary; replicas may lag. | Varies: tunable per query in Cassandra, eventual or strongly consistent reads in DynamoDB. |
| Scaling | Vertical first, then replicas, partitioning or sharding. | Horizontal partitioning built in; you choose the partition key carefully. |
| Query flexibility | Ad hoc joins, aggregates and new filters without redesign. | Fast for planned access patterns; new patterns often need new indexes or duplicated data. |
| Operations | Tune indexes, vacuum or buffers; plan failover. | Managed services hide servers, but you watch hot partitions, capacity and item size (400 KB in DynamoDB). |

The transaction row matters most for our shelter. For the guarantees behind it, see [ACID vs BASE](/handbook/concepts/acid-vs-base/) and [CAP Theorem](/handbook/concepts/cap-theorem/).

## A Practical Scenario

The requirement: **store species-specific animal profiles, and approve at most one application per animal**.

### PostgreSQL: Constraints Plus jsonb

We keep the shared fields as columns and put species-specific attributes in a `jsonb` column. A partial unique index enforces the adoption rule:

```sql
CREATE TABLE animal (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  species    text   NOT NULL,
  name       text   NOT NULL,
  status     text   NOT NULL DEFAULT 'available'
             CHECK (status IN ('available', 'reserved', 'adopted')),
  attributes jsonb  NOT NULL DEFAULT '{}'
);

CREATE TABLE application (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  animal_id  bigint NOT NULL REFERENCES animal (id),
  applicant  text   NOT NULL,
  status     text   NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'approved', 'declined'))
);

CREATE UNIQUE INDEX one_approved_application
  ON application (animal_id) WHERE status = 'approved';
```

Approving application 1 for Biscuit the beagle updates both tables in one transaction:

```sql
BEGIN;
UPDATE application SET status = 'approved' WHERE id = 1;
UPDATE animal SET status = 'reserved' WHERE id = 1 AND status = 'available';
COMMIT;
```

If a second volunteer approves application 2 for the same dog, PostgreSQL 17 rejects it:

```text
ERROR:  duplicate key value violates unique constraint "one_approved_application"
DETAIL:  Key (animal_id)=(1) already exists.
```

The flexible attributes stay queryable. This finds dogs that aren't good with cats, and a GIN index on `attributes` can support it as the table grows:

```sql
SELECT name, attributes->>'breed' AS breed
FROM animal
WHERE species = 'dog' AND attributes @> '{"good_with_cats": false}';
```

### DynamoDB: Design Around the Write

In DynamoDB we put an animal and its applications in one item collection: partition key `ANIMAL#1`, with sort keys `PROFILE` and `APP#<id>`. The rule becomes a **condition** on the profile item, checked inside a transaction that also updates the application. This Python sketch uses boto3 (illustrative, not run here):

```python
import boto3

ddb = boto3.client("dynamodb")

ddb.transact_write_items(TransactItems=[
    {"Update": {
        "TableName": "shelter",
        "Key": {"pk": {"S": "ANIMAL#1"}, "sk": {"S": "PROFILE"}},
        "UpdateExpression": "SET #s = :reserved, approvedApp = :app",
        "ConditionExpression": "#s = :available",
        "ExpressionAttributeNames": {"#s": "status"},
        "ExpressionAttributeValues": {
            ":reserved": {"S": "reserved"},
            ":available": {"S": "available"},
            ":app": {"S": "APP#1"},
        },
    }},
    {"Update": {
        "TableName": "shelter",
        "Key": {"pk": {"S": "ANIMAL#1"}, "sk": {"S": "APP#1"}},
        "UpdateExpression": "SET #s = :approved",
        "ExpressionAttributeNames": {"#s": "status"},
        "ExpressionAttributeValues": {":approved": {"S": "approved"}},
    }},
])
```

If the dog is no longer `available`, the whole transaction is cancelled (`TransactionCanceledException`) and neither item changes. Species-specific attributes are just extra attributes on the profile item.

Notice what we gave up. "All dogs not good with cats" isn't a key lookup, so it needs a global secondary index designed for that question, or a scan. In PostgreSQL we'd just write the query. In return, every read and write for one animal hits one partition, and the table scales without us sizing a server.

## Which One Should You Choose?

Choose **SQL** when your data is relational, your rules span several records and you can't predict every question you'll ask next year: back offices, billing, inventory and most line-of-business systems. PostgreSQL with `jsonb` also covers many "flexible schema" needs without leaving SQL.

Choose **NoSQL** when you know the access patterns up front, need predictable latency at a scale or write rate that one primary can't handle, or the data has a naturally non-tabular shape: sessions and carts in a key-value store, device events in a wide-column store, relationship traversals in a graph database.

For the shelter, start with PostgreSQL: the data is small, the rules are relational and volunteers will want new reports. Reach for DynamoDB or another NoSQL store when a specific workload outgrows it, and keep the system of record where the constraints live.

**Related:** [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [CAP Theorem](/handbook/concepts/cap-theorem/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [MySQL vs PostgreSQL](/handbook/comparisons/mysql-vs-postgresql/) · [Database Design Principles](/handbook/best-practices/database-design-principles/) · [Databases Cheat Sheet](/handbook/cheat-sheets/databases/)

[PostgreSQL JSON types](https://www.postgresql.org/docs/current/datatype-json.html) · [PostgreSQL partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html) · [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) · [DynamoDB quotas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
