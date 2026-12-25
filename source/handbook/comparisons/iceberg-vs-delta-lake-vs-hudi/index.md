---
title: Apache Iceberg vs Delta Lake vs Apache Hudi
layout: sheet
area: Data
technologies: [Apache Iceberg, Delta Lake, Apache Hudi, Apache Spark, Data Lakehouse]
updated: 2026-12-25
choices: ['Iceberg', 'Delta Lake', 'Hudi']
criteria: ['Many engines, one catalog', 'Spark-first platform', 'Frequent upserts from CDC']
diagramSection: Which One Should You Choose?
description: Compare the Apache Iceberg, Delta Lake and Apache Hudi table formats on metadata, catalogs, engine support, partition evolution, upserts and governance, using CDC from a billing database.
---

A SaaS billing platform keeps its `invoices` table in PostgreSQL. Finance wants the same data in the data lake: one row per invoice, updated when an invoice is paid, refunded or voided, and queryable from Spark jobs, Trino dashboards and a Python notebook. Change data capture (CDC) streams every insert, update and delete from the database.

Plain Parquet files in object storage can't do this safely. You need a **table format**: a metadata layer that turns a pile of files into a table with transactions, snapshots and schema rules. Apache Iceberg, Delta Lake and Apache Hudi all do that, with different priorities. Let's look at each and then load the invoices with all three.

## Key Points

- All three store data as Parquet (or similar) files plus a metadata log, and give you ACID commits, time travel and schema evolution on object storage.
- **Iceberg** is a vendor-neutral specification with the broadest engine and catalog support, and partition evolution without rewriting data.
- **Delta Lake** is Spark-first with a transaction log in `_delta_log`, liquid clustering, Change Data Feed and UniForm to expose Delta tables as Iceberg.
- **Hudi** was built for incremental pipelines: record keys, indexes, merge-on-read tables and incremental queries make frequent upserts cheap.

## What Is Iceberg?

[Apache Iceberg](https://iceberg.apache.org/spec/) is an open table format created at Netflix and donated to the Apache Software Foundation. Its core model is a tree of metadata: a catalog points to the current metadata file, which lists snapshots, each snapshot points to manifest lists and manifests, and manifests track individual data files with column statistics. Because files, not directories, are tracked, you can change the partition layout and old data stays readable under its old layout. Spec versions 1 to 3 are adopted; version 3 adds deletion vectors, row lineage and the `variant` type, and version 4 is under development. The latest release at the time of writing is [1.12.0](https://iceberg.apache.org/releases/) (September 2026).

## What Is Delta Lake?

[Delta Lake](https://docs.delta.io/) was created by Databricks and is now a Linux Foundation project. Its core model is an ordered transaction log: every commit writes a JSON file in the table's `_delta_log` directory, with periodic Parquet checkpoints, and readers replay the log to find the current set of files. A table is self-describing at its storage path. Delta offers `MERGE`, deletion vectors, Change Data Feed, and [liquid clustering](https://docs.delta.io/delta-clustering/), which lets you change clustering columns without rewriting existing data. Delta Lake [4.5.0](https://github.com/delta-io/delta/releases/tag/v4.5.0) (December 2026) supports Spark 4.1 to 4.3 and upgrades UniForm to Iceberg 1.12.

## What Is Hudi?

[Apache Hudi](https://hudi.apache.org/docs/overview/) started at Uber to make upserts and incremental processing practical on a data lake. Its core model is a **timeline** of actions in the table's `.hoodie` directory, plus records grouped into file groups by record key. Hudi has two [table types](https://hudi.apache.org/docs/table_types/): copy-on-write rewrites base files on update, while merge-on-read appends changes to log files and compacts them later. Indexes, including a record-level index in its metadata table, find the file group for each key quickly. Incremental queries return only records changed since a given commit. The current release line is 1.2.

## Key Differences

| Dimension | Iceberg | Delta Lake | Hudi |
| --- | --- | --- | --- |
| Metadata model | Snapshots, manifest lists and manifests with file statistics | Ordered JSON commit log with Parquet checkpoints | Timeline of instants plus a metadata table and indexes |
| Catalogs | Catalog required; REST catalog spec, Glue, Hive, Nessie, Polaris, Unity Catalog | Path-based; Unity Catalog or Hive metastore optional | Path-based; syncs to Hive metastore or AWS Glue |
| Engine support | Spark, Flink, Trino, Presto, Hive, PyIceberg and many warehouses | Spark first; delta-rs, Delta Kernel, Trino and Flink connectors | Spark and Flink first; Trino, Presto, Hive, hudi-rs |
| Partitioning | Hidden partitioning; partition evolution as a metadata change | Fixed partitions, or liquid clustering with changeable keys | Fixed partition paths; clustering for layout |
| Upserts and CDC | `MERGE INTO`; copy-on-write or merge-on-read deletes | `MERGE INTO`; Change Data Feed for downstream readers | Record keys, ordering fields, MoR tables, incremental queries |
| Governance | Catalog-level access control and credential vending | Unity Catalog for permissions and lineage | Through the metastore and the engine's security |
| Best known for | Interoperability across engines | Tight Spark and Databricks integration | Streaming ingestion and frequent updates |

Two rows decide most choices. **Engine support** tells you who can read the table tomorrow, and **upserts** tell you how much the CDC stream will cost to apply.

## A Practical Scenario

The requirement: **apply each batch of invoice changes from CDC, keep one current row per `invoice_id`, and let finance query by month and by tenant.** The examples use Spark SQL; `invoice_changes` is a view over the latest CDC batch with an `op` column (`c`, `u` or `d`) and the database's `updated_at`.

### Iceberg: MERGE and Evolve the Partitioning Later

```sql
CREATE TABLE lake.billing.invoices (
  invoice_id BIGINT, tenant_id BIGINT, status STRING,
  amount_cents BIGINT, issued_at TIMESTAMP, updated_at TIMESTAMP)
USING iceberg
PARTITIONED BY (months(issued_at))
TBLPROPERTIES ('format-version' = '3', 'write.merge.mode' = 'merge-on-read');

MERGE INTO lake.billing.invoices t
USING invoice_changes s ON t.invoice_id = s.invoice_id
WHEN MATCHED AND s.op = 'd' THEN DELETE
WHEN MATCHED THEN UPDATE SET *
WHEN NOT MATCHED AND s.op <> 'd' THEN INSERT *;
```

`months(issued_at)` is hidden partitioning: queries filter on `issued_at` and Iceberg prunes files for you. When a few large tenants dominate, add a bucket on `tenant_id` without rewriting history:

```sql
ALTER TABLE lake.billing.invoices ADD PARTITION FIELD bucket(16, tenant_id);
```

### Delta Lake: MERGE with Liquid Clustering and a Change Feed

```sql
CREATE TABLE billing.invoices (
  invoice_id BIGINT, tenant_id BIGINT, status STRING,
  amount_cents BIGINT, issued_at TIMESTAMP, updated_at TIMESTAMP)
USING delta
CLUSTER BY (tenant_id, issued_at)
TBLPROPERTIES ('delta.enableChangeDataFeed' = 'true');
```

The `MERGE INTO` statement is the same as above. Liquid clustering replaces partitions here; you can change the clustering columns later with `ALTER TABLE ... CLUSTER BY`, and `OPTIMIZE` reclusters incrementally. Change Data Feed lets the revenue dashboard read only the invoices that changed since its last run.

### Hudi: Keys and Ordering Built Into the Table

```sql
CREATE TABLE billing.invoices (
  invoice_id BIGINT, tenant_id BIGINT, status STRING,
  amount_cents BIGINT, issued_at TIMESTAMP, updated_at TIMESTAMP, issued_month STRING)
USING hudi
PARTITIONED BY (issued_month)
TBLPROPERTIES (type = 'mor', primaryKey = 'invoice_id', orderingFields = 'updated_at');
```

The record key and ordering field are part of the table definition. If a late CDC event for invoice 4417 carries an older `updated_at`, Hudi keeps the newer version. With `mor`, updates land in log files quickly and compaction merges them later, and downstream jobs can use incremental queries instead of rescanning the month.

## Which One Should You Choose?

Choose **Iceberg** when several engines must share the tables, such as Spark for ingestion, Trino for dashboards, a cloud warehouse and Python notebooks, or when you want a catalog to own access control. Its partition evolution also helps when you can't predict how the data will be queried.

Choose **Delta Lake** when your platform is built on Spark or Databricks and Unity Catalog. You get a mature `MERGE`, liquid clustering and Change Data Feed, and UniForm can publish Iceberg metadata for readers outside Spark.

Choose **Hudi** when the main workload is a high rate of upserts and deletes from CDC or streams and downstream jobs consume increments, which is the problem Hudi was designed for.

For our billing invoices, all three work. If finance's tools are mixed, start with Iceberg; if the team lives in Databricks, use Delta. Either way, load a month of real CDC traffic, run compaction or `OPTIMIZE`, and check query times and file counts before you commit.

**Related:** [Data Lakehouse](/handbook/concepts/data-lakehouse/) · [Event Sourcing](/handbook/concepts/event-sourcing/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [CDC](/handbook/glossary/cdc/) · [ETL vs ELT](/handbook/glossary/etl-elt/) · [OLTP vs OLAP](/handbook/glossary/oltp-olap/)

[Iceberg table spec](https://iceberg.apache.org/spec/) · [Iceberg partition evolution](https://iceberg.apache.org/docs/latest/evolution/) · [Delta Lake documentation](https://docs.delta.io/) · [Hudi table types](https://hudi.apache.org/docs/table_types/)
