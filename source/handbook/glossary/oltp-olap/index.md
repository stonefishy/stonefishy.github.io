---
title: OLTP vs OLAP
expansion: Online Transaction Processing / Online Analytical Processing
layout: sheet
area: Data
technologies: [Databases, Data Warehouse, SQL]
updated: 2026-12-25
description: Learn how transactional OLTP workloads differ from analytical OLAP workloads and why they usually run on separate systems.
---

**OLTP (Online Transaction Processing)** and **OLAP (Online Analytical Processing)** are two kinds of database workload: OLTP runs many small, fast reads and writes for day-to-day operations, while OLAP runs fewer, larger queries that aggregate history for analysis.

OLTP workloads are short transactions that touch a few rows by key, with many users at once. They need [ACID](/handbook/glossary/acid/) guarantees, low latency and indexes on lookup columns, and they usually run on row-oriented databases such as PostgreSQL or MySQL with normalized schemas.

OLAP workloads scan millions of rows but only a few columns, then group and aggregate them. Data is mostly appended in batches and rarely updated. Columnar storage, compression and star schemas make these scans cheap, which is why data warehouses and engines such as ClickHouse are built that way.

Running heavy reports on the OLTP primary competes with live transactions, so teams copy data into an OLAP store with [ETL or ELT](/handbook/glossary/etl-elt/) pipelines, often fed by [CDC](/handbook/glossary/cdc/). Some databases, sometimes called HTAP systems, try to serve both workloads in one place.

## Example

A gym chain records every member check-in. This is the OLTP side, one row written in milliseconds:

```sql
INSERT INTO check_ins (member_id, club_id, checked_in_at)
VALUES (8812, 14, CURRENT_TIMESTAMP);
```

This is the OLAP side, which scans a year of check-ins across every club to plan staffing:

```sql
SELECT club_id, EXTRACT(HOUR FROM checked_in_at) AS hour_of_day, COUNT(*) AS visits
FROM check_ins
WHERE checked_in_at >= DATE '2026-01-01'
GROUP BY club_id, EXTRACT(HOUR FROM checked_in_at)
ORDER BY visits DESC;
```

## Related

- [ETL vs ELT](/handbook/glossary/etl-elt/)
- [Database Indexes: B-Tree and LSM](/handbook/concepts/database-indexes/)
- [Data Lakehouse](/handbook/concepts/data-lakehouse/)
- [SQL vs NoSQL](/handbook/comparisons/sql-vs-nosql/)
- [AWS: The difference between OLAP and OLTP](https://aws.amazon.com/compare/the-difference-between-olap-and-oltp/)
