---
title: Data Lakehouse
layout: sheet
area: Data
technologies: [Big Data, Apache Iceberg, Parquet, Python]
updated: 2026-12-25
diagram: lakehouse
diagramAlt: Spark, Trino and DuckDB read the same table through a catalog and a table format that sit on top of Parquet files in object storage.
diagramSection: How It Works
description: Learn what a data lakehouse is, how an open table format adds snapshots, schema changes and deletes to Parquet files, and when a lakehouse is worth the extra moving parts.
---

A bike-share company keeps every trip as Parquet files in object storage. The data science team reads them with Spark, and the finance team wants the same numbers in SQL. Then someone asks you to remove a test ride from yesterday's data. Which files do you rewrite, and what happens to a query that's reading them at that moment?

A data lakehouse is the usual answer to this kind of question. In this entry we'll look at what it is, which layer does the real work, and when it's worth adopting.

## Key Points

- A lakehouse keeps tables as open files, usually Parquet, in object storage and adds warehouse features through an open table format: Apache Iceberg, Delta Lake or Apache Hudi.
- The catalog pointer and the table metadata decide what the table contains; the files alone don't, so every engine must go through the catalog.
- A commit writes new files and atomically swaps the pointer, which gives consistent reads, time travel and schema evolution without rewriting old files.
- Use it when several engines or teams share the same data, or when you need row-level deletes and reproducible snapshots; skip it for small data and low-latency transactional work.
- Plan the upkeep: compaction, snapshot expiry, one catalog per table and checking feature support in each engine.

## What Is a Data Lakehouse?

A data lakehouse is a data architecture that stores tables as open files in low-cost object storage, like a data lake, and adds the table management features you'd expect from a data warehouse: transactions, schemas, deletes and updates, and consistent reads. Several engines can then query the same tables without copying the data into each one.

The term became widely known through the 2021 paper [Lakehouse: A New Generation of Open Platforms](https://www.cidrdb.org/cidr2021/papers/cidr2021_paper17.pdf). The key idea is that the missing warehouse features don't have to come from a separate database. They can come from an *open table format*, a specification for metadata files that describe which data files make up a table at each point in time. The three common formats are [Apache Iceberg](https://iceberg.apache.org/), Delta Lake and Apache Hudi.

The problem it solves is the gap between two older designs. You can read more about that gap in [Data Lake vs Data Warehouse](/2020/06/13/data-lake-vs-data-warehouse/).

## Why Do We Need It?

A plain data lake is cheap and flexible, but a folder of Parquet files isn't a table. Three questions show the gap:

- **Who sees a half-written change?** If a job writes 40 files and fails after 25, readers that list the folder see partial data.
- **How do you delete one row?** Parquet files are immutable. Removing a single trip means rewriting a file and making sure every reader switches to the new one at the same time.
- **What happens when a column is added?** Old files don't have it. Each engine must agree on what the column is called, what type it has and what older rows return.

A data warehouse answers all three, but it usually stores data in its own format, and other engines must export or copy it first. Many teams ended up with both: a lake for raw data and machine learning, a warehouse for reporting, and pipelines that keep two copies in step.

A lakehouse keeps one copy in an open format and moves the table logic into metadata that any compatible engine can read.

## How It Works

The diagram above shows the layers from the bottom up:

- **Object storage** holds the data files, usually Parquet. Amazon S3, Azure Data Lake Storage and Google Cloud Storage are typical choices. If you want a refresher on the file format, see [Apache Parquet](/2020/05/11/apache-parquet-efficient-storage-format/).
- **The table format** writes metadata next to the data: the schema, the partition layout and a list of *snapshots*. Each snapshot is a complete list of the files in the table at one commit.
- **The catalog** stores one pointer per table: the location of its current metadata file. AWS Glue Data Catalog, an Iceberg REST catalog and Unity Catalog are examples.
- **Engines** such as Spark, Trino, Flink, Athena and DuckDB read the pointer, follow the metadata and read only the files they need.

The dashed layer in the diagram is what turns files into a table. Let's take a closer look at it, using Iceberg as the example:

{% image /assets/images/handbook/lakehouse-snapshot-tree.svg, width=640px, alt="The catalog points to metadata.json which lists snapshots. The current snapshot and the snapshot before the delete point to manifests that list Parquet files and they share the day-two file" %}

Notice that a commit never edits a file in place. A writer creates new data files, writes new metadata and then asks the catalog to swap the pointer from the old metadata file to the new one. That swap is atomic. If two writers try at the same time, one of them fails the check and retries, so readers always see either the old snapshot or the new one, never a mix.

This design gives you a few features almost for free:

- **Time travel**: an older snapshot still lists its files, so you can query the table as it was.
- **Schema evolution**: columns are tracked by ID rather than by name or position, so adding or renaming a column doesn't require rewriting old files.
- **Row-level changes**: deletes and updates either rewrite the affected files or write small delete files that readers apply.

## Example

Let's reproduce the bike-share scenario with [PyIceberg](https://py.iceberg.apache.org/). It uses a SQLite file as the catalog and a local folder as the warehouse, so you don't need a cloud account or a Spark cluster. The example was checked with Python 3.12, PyIceberg 0.12.0 and PyArrow 27.0.0.

```bash
pip install "pyiceberg[sql-sqlite,pyarrow]"
```

Save the following as `trips.py` and run it from an empty folder:

```python
from pathlib import Path

import pyarrow as pa
import pyarrow.dataset as ds
from pyiceberg.catalog.sql import SqlCatalog
from pyiceberg.types import StringType

warehouse = Path("warehouse").absolute()
warehouse.mkdir(exist_ok=True)
catalog = SqlCatalog(
    "local",
    uri=f"sqlite:///{warehouse / 'catalog.db'}",
    warehouse=f"file://{warehouse}",
)
catalog.create_namespace_if_not_exists("bikeshare")

# Day 1: three trips land in the lake.
day1 = pa.table({
    "trip_id": pa.array([1, 2, 3], pa.int64()),
    "station": ["Harbor", "Museum", "Harbor"],
    "minutes": pa.array([12, 7, 25], pa.int32()),
})
trips = catalog.create_table("bikeshare.trips", schema=day1.schema)
trips.append(day1)
first_snapshot = trips.current_snapshot().snapshot_id

# Day 2: the app starts sending bike_type, and trip 2 turns out to be a test ride.
with trips.update_schema() as update:
    update.add_column("bike_type", StringType())
trips.append(pa.table({
    "trip_id": pa.array([4, 5], pa.int64()),
    "station": ["Museum", "Park"],
    "minutes": pa.array([9, 31], pa.int32()),
    "bike_type": ["electric", "classic"],
}))
trips.delete(delete_filter="trip_id == 2")


def show(label, table):
    print(label)
    for row in sorted(table.to_pylist(), key=lambda r: r["trip_id"]):
        print("  ", row)


print("Snapshots:", len(trips.snapshots()))
show("Current table:", trips.scan().to_arrow())
old = trips.scan(snapshot_id=first_snapshot).to_arrow()
show("As of the first snapshot:", old)

data_dir = warehouse / "bikeshare" / "trips" / "data"
raw = ds.dataset(data_dir, format="parquet").to_table()
print("Rows in raw Parquet files:", raw.num_rows)
```

```text
Snapshots: 3
Current table:
   {'trip_id': 1, 'station': 'Harbor', 'minutes': 12, 'bike_type': None}
   {'trip_id': 3, 'station': 'Harbor', 'minutes': 25, 'bike_type': None}
   {'trip_id': 4, 'station': 'Museum', 'minutes': 9, 'bike_type': 'electric'}
   {'trip_id': 5, 'station': 'Park', 'minutes': 31, 'bike_type': 'classic'}
As of the first snapshot:
   {'trip_id': 1, 'station': 'Harbor', 'minutes': 12}
   {'trip_id': 2, 'station': 'Museum', 'minutes': 7}
   {'trip_id': 3, 'station': 'Harbor', 'minutes': 25}
Rows in raw Parquet files: 7
```

The three snapshots come from the two appends and the delete. Adding a column changes the schema but doesn't create a snapshot. There are three more things to notice in the output.

First, the day-one rows return `None` for `bike_type`. Nobody rewrote the old file; the schema in the metadata simply says the column didn't exist when it was written.

Second, the first snapshot still shows trip 2 and has no `bike_type` column. That's time travel: the old snapshot is still in the metadata and still points to the original file.

Third, reading the `data` folder directly returns 7 rows, not 4. The delete wrote a new copy of the day-one file without trip 2, but the original file stays on disk because the older snapshots still reference it. Only the table metadata knows which files belong to the current version. This is exactly why every engine must go through the catalog instead of listing folders.

Run the script again in the same folder and `create_table` will fail because the table already exists. Delete the `warehouse` folder to start over.

## When to Use It

A lakehouse fits when the same data has several consumers: a Spark job building features, analysts running SQL and a dashboard reading aggregates. It also fits when you need row-level deletes for privacy requests, a reproducible view of last month's data for an audit or a model, or when you want to avoid locking your data into one engine. Managed services now handle much of the upkeep. [Amazon S3 Tables](https://aws.amazon.com/s3/features/tables/), for example, store Iceberg tables and run compaction and snapshot cleanup for you.

It's a poor fit for small data that a single PostgreSQL database or a [DuckDB](/2023/11/19/a-fast-in-process-analytical-database-duckdb/) file handles easily, and for low-latency transactional workloads. A lakehouse table is optimized for scanning many rows, not for thousands of single-row updates per second.

Here are the pitfalls to check:

- **Small files.** Streaming writes and frequent commits create many tiny files and slow reads. Schedule compaction, or use a service that runs it.
- **Snapshot growth.** Old snapshots keep old files alive, as the example showed. Expire snapshots you no longer need and remove orphan files, or storage grows without limit.
- **One catalog.** If two engines register the same table in different catalogs, they'll follow different pointers and disagree about the current version. Pick one catalog per table.
- **Engine support.** Not every engine supports every feature or format version. Check row-level deletes and newer spec versions against each engine you use. For an example of tool support lagging behind, see [AWS Glue Iceberg tables schema can't be updated with Pulumi](/2024/10/09/aws-glue-iceberg-tables-schema-can-t-be-updated-with-pulumi/).
- **Layout.** Partition by columns you filter on, such as the trip date, and avoid high-cardinality partitions such as trip ID.

## Summary

Start by putting one shared dataset into an Iceberg table and querying it from two engines. If you need background on the format itself, read [Apache Iceberg](/2020/05/23/what-is-apache-iceberg/).

**Related:** [ACID vs BASE](/handbook/concepts/acid-vs-base/) · [MVCC](/handbook/concepts/mvcc/) · [Sharding and Partitioning](/handbook/concepts/sharding-and-partitioning/) · [Databases](/handbook/cheat-sheets/databases/) · [AWS Services](/handbook/cheat-sheets/aws-services/) · [Cloud Cost Optimization](/handbook/best-practices/cloud-cost-optimization/)

[Apache Iceberg table specification](https://iceberg.apache.org/spec/)
