---
title: SQL
layout: sheet
technologies: [SQL, PostgreSQL]
legacy: true
area: Data & Text
updated: 2025-01-01
description: Join tables, group results, handle NULL and rank rows with window functions.
---

Cy hasn't placed an order yet. Should the sales report show zero purchases or leave Cy out altogether? Let's keep all three customers and see why `COUNT(*)` gives us the wrong answer here.

## Try a query without creating tables

Run this in PostgreSQL. The two `VALUES` lists act as small tables for this statement only.

```sql
WITH customers(id, name) AS (
  VALUES (1, 'Ada'), (2, 'Ben'), (3, 'Cy')
), orders(id, customer_id, amount) AS (
  VALUES (10, 1, 20), (11, 1, 30), (12, 2, 15)
)
SELECT c.name, COUNT(o.id) AS purchases,
       COALESCE(SUM(o.amount), 0) AS total
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY total DESC, c.id;
```

| name | purchases | total |
| --- | ---: | ---: |
| Ada | 2 | 50 |
| Ben | 1 | 15 |
| Cy | 0 | 0 |

Try replacing `COUNT(o.id)` with `COUNT(*)`. Cy now has one purchase! The `LEFT JOIN` keeps a row for Cy, but the order ID is `NULL`. `COUNT(*)` counts that row and `COUNT(o.id)` skips it.

To count only orders above 20, add `AND o.amount > 20` to `ON`. Ben and Cy should both show zero. Put the same condition in `WHERE` and only Ada remains.

## Choose the clause

| Goal | Fragment |
| --- | --- |
| Match only rows present on both sides | `INNER JOIN orders o ON o.customer_id = c.id` |
| Filter before grouping | `WHERE amount >= 20` |
| Find missing values | `WHERE amount IS NULL` |
| Filter groups | `HAVING SUM(amount) > 25` |
| Get a stable top ten | `ORDER BY amount DESC, id LIMIT 10` |
| Remove duplicate customer IDs | `SELECT DISTINCT customer_id FROM orders` |

## Keep the largest order per customer

```sql
WITH orders(id, customer_id, amount) AS (
  VALUES (10, 1, 20), (11, 1, 30), (12, 2, 15)
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY customer_id ORDER BY amount DESC, id
  ) AS position
  FROM orders
)
SELECT * FROM ranked WHERE position = 1 ORDER BY customer_id;
```

You'll get orders 11 and 12. If Ada places another order for 30, the smaller ID wins the tie. To show both orders, use `RANK()` and order the window by amount alone.

[PostgreSQL SELECT reference](https://www.postgresql.org/docs/current/sql-select.html)
