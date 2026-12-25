---
title: ETL vs ELT
expansion: Extract, Transform, Load / Extract, Load, Transform
layout: sheet
area: Data
technologies: [ETL, Data Warehouse, SQL]
updated: 2026-12-25
description: Learn how ETL and ELT differ in where and when data is transformed on its way to an analytics store.
---

**ETL (Extract, Transform, Load)** and **ELT (Extract, Load, Transform)** are two orders for the same pipeline steps: ETL transforms data before loading it into the target store, while ELT loads raw data first and transforms it inside the target.

In ETL, a separate engine such as a Spark job or an integration tool cleans and reshapes the data, and only modelled data lands in the warehouse. That suits targets where storage or compute is expensive, and cases where sensitive fields must be removed before the data lands anywhere.

ELT became common with cloud warehouses and lakehouses, where storage is cheap and compute scales. You load raw data as it arrives and transform it with SQL in the warehouse, often with a tool such as dbt. You keep the raw history and can rerun transformations when the logic changes. The price is that raw data, including fields you don't need, now lives in the target and has to be governed there.

Many pipelines mix both, for example masking personal data on the way in and modelling everything else in the warehouse. [CDC](/handbook/glossary/cdc/) is a common way to extract changes from [OLTP](/handbook/glossary/oltp-olap/) sources for either approach.

## Example

A fitness-tracker company analyses workouts from its app database.

- **ETL**: a nightly Spark job reads workouts, converts durations to minutes, drops the GPS traces and writes a `daily_activity` table to the warehouse.
- **ELT**: raw workouts are loaded into `raw.workouts`, and a SQL model builds the table:

```sql
CREATE TABLE analytics.daily_activity AS
SELECT user_id,
       CAST(started_at AS DATE) AS activity_day,
       SUM(duration_seconds) / 60.0 AS minutes
FROM raw.workouts
GROUP BY user_id, CAST(started_at AS DATE);
```

When analysts later ask for heart-rate zones, the ELT team edits SQL over data already loaded; the ETL team changes the job and extracts the history again.

## Related

- [Data Lakehouse](/handbook/concepts/data-lakehouse/)
- [OLTP vs OLAP](/handbook/glossary/oltp-olap/)
- [CDC](/handbook/glossary/cdc/)
- [Microsoft Learn: Extract, transform, load (ETL)](https://learn.microsoft.com/en-us/azure/architecture/data-guide/relational-data/etl)
