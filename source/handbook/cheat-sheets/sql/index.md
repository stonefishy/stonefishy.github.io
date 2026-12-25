---
title: SQL
layout: sheet
technologies: [SQL, PostgreSQL]
legacy: true
area: Databases
updated: 2026-12-25
description: Review SQL's statement types, query execution order, joins, aggregation, subqueries, window functions and NULL rules, with the pairs that are easy to confuse.
---

Why can't you use a column alias in `WHERE`? Why does `COUNT(*)` give a different answer from `COUNT(id)`? This sheet covers the SQL language itself: each clause in one line, with a short example and the pairs that are easy to mix up. Examples use PostgreSQL syntax; most work unchanged in MySQL 8 and SQL Server.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| Relation (table) | A set of rows with the same columns. | Rows have no guaranteed order; only `ORDER BY` sorts results. |
| Primary key | Column(s) that uniquely identify a row. | Unique and not null. Usually backed by an index. |
| Foreign key | Column(s) referencing a primary or unique key in another table. | Enforces referential integrity. `ON DELETE CASCADE` deletes child rows too. |
| Constraint | Rule enforced by the database: `NOT NULL`, `UNIQUE`, `CHECK`, `PRIMARY KEY`, `FOREIGN KEY`. | Rules in the schema can't be bypassed by an application bug. |
| NULL | A missing or unknown value. | `NULL = NULL` is unknown, not true. Use `IS NULL` and `IS DISTINCT FROM`. |
| Three-valued logic | Conditions evaluate to true, false or unknown. | `WHERE` keeps only true rows, so comparisons with NULL silently drop rows. |
| View | A saved query that behaves like a table. | Materialized views store the result and need refreshing. |
| Index | A data structure that speeds up lookups at the cost of slower writes. | B-tree indexes serve equality and range lookups. A composite index on `(a, b)` helps queries on `a` or on `a` and `b`, not on `b` alone. |
| Transaction | A group of statements that succeed or fail together. | See [ACID vs BASE](/handbook/concepts/acid-vs-base/) and [isolation levels](/handbook/concepts/isolation-levels/). |
| Normalization | Organizing tables to remove redundancy: 1NF, 2NF, 3NF. | Denormalize deliberately for read performance. |

## Statement Types

| Type | Statements | Purpose |
| --- | --- | --- |
| DDL (Data Definition) | `CREATE`, `ALTER`, `DROP`, `TRUNCATE` | Define and change schema objects. |
| DML (Data Manipulation) | `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `MERGE` | Read and change data. |
| DCL (Data Control) | `GRANT`, `REVOKE` | Manage permissions. |
| TCL (Transaction Control) | `BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT` | Group statements into transactions. |

## Logical Query Order

You write `SELECT` first, but the database evaluates the clauses in this logical order:

| Step | Clause | What happens |
| --- | --- | --- |
| 1 | `FROM` and `JOIN` | Build the combined set of rows. |
| 2 | `WHERE` | Filter individual rows. |
| 3 | `GROUP BY` | Group the remaining rows. |
| 4 | `HAVING` | Filter groups. |
| 5 | `SELECT` | Compute expressions, aliases and window functions. |
| 6 | `DISTINCT` | Remove duplicate result rows. |
| 7 | `ORDER BY` | Sort; aliases from `SELECT` are available here. |
| 8 | `LIMIT` / `OFFSET` | Return a slice of the result. |

That's why `WHERE` can't see a `SELECT` alias or an aggregate, while `ORDER BY` can. The optimizer may physically run things in another order, but the result must match this logical order.

## Joins

| Join | Returns | Example |
| --- | --- | --- |
| `INNER JOIN` | Only rows with a match on both sides. | `FROM orders o JOIN customers c ON c.id = o.customer_id` |
| `LEFT JOIN` | All left rows; NULLs where the right side has no match. | Customers including those with no orders. |
| `RIGHT JOIN` | All right rows; usually rewritten as a `LEFT JOIN`. | |
| `FULL OUTER JOIN` | All rows from both sides. | Reconciling two lists. MySQL doesn't support it directly. |
| `CROSS JOIN` | Every combination of rows. | Generating a calendar for every store. |
| Self join | A table joined to itself. | Employees and their managers. |
| Semi join | Left rows that have a match, without duplicating them. | `WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)` |
| Anti join | Left rows without a match. | `WHERE NOT EXISTS (...)`, or `LEFT JOIN ... WHERE o.id IS NULL` |

With a `LEFT JOIN`, a condition on the right table in `ON` keeps unmatched left rows; the same condition in `WHERE` removes them and turns it into an inner join.

## Aggregation

| Function or clause | What it does | Key points |
| --- | --- | --- |
| `COUNT(*)` | Counts rows. | Counts rows even if every column is NULL. |
| `COUNT(col)` | Counts non-NULL values. | After a `LEFT JOIN`, use `COUNT(o.id)` to count real matches. |
| `COUNT(DISTINCT col)` | Counts unique non-NULL values. | |
| `SUM`, `AVG`, `MIN`, `MAX` | Aggregate values. | Ignore NULLs. `SUM` of no rows is NULL; wrap it in `COALESCE(..., 0)`. |
| `GROUP BY` | One result row per group. | Every selected column must be grouped or aggregated. |
| `HAVING` | Filters groups after aggregation. | `HAVING SUM(amount) > 100` |
| `FILTER` / `CASE` | Conditional aggregation. | `COUNT(*) FILTER (WHERE status = 'paid')` or `SUM(CASE WHEN ... THEN 1 ELSE 0 END)` |
| `ROLLUP`, `CUBE`, `GROUPING SETS` | Subtotals and grand totals in one query. | |

## Subqueries and CTEs

| Form | What it is | Example |
| --- | --- | --- |
| Scalar subquery | Returns one value. | `SELECT name, (SELECT MAX(amount) FROM orders) AS top FROM customers` |
| `IN` subquery | Compares with a list. | `WHERE id IN (SELECT customer_id FROM orders)` |
| Correlated subquery | References the outer row; conceptually runs once per row. | `WHERE amount > (SELECT AVG(amount) FROM orders o2 WHERE o2.customer_id = o.customer_id)` |
| Derived table | A subquery in `FROM`. | `FROM (SELECT ...) AS t` |
| CTE | A named subquery with `WITH`. | Improves readability; can be referenced several times. |
| Recursive CTE | A CTE that references itself. | Org charts, category trees and bills of materials. |

`NOT IN` with a subquery that returns any NULL yields no rows. Prefer `NOT EXISTS`.

```sql
WITH RECURSIVE reports AS (
  SELECT id, name, manager_id, 1 AS depth FROM employees WHERE id = 1
  UNION ALL
  SELECT e.id, e.name, e.manager_id, r.depth + 1
  FROM employees e JOIN reports r ON e.manager_id = r.id
)
SELECT * FROM reports;
```

## Window Functions

A window function computes a value across related rows while keeping every row, unlike `GROUP BY`, which collapses them.

| Function | What it returns | Example use |
| --- | --- | --- |
| `ROW_NUMBER()` | 1, 2, 3, ... with no ties. | Latest order per customer. |
| `RANK()` | Ties share a rank, then the next rank is skipped: 1, 1, 3. | Competition rankings. |
| `DENSE_RANK()` | Ties share a rank with no gaps: 1, 1, 2. | Top-N distinct salaries. |
| `NTILE(n)` | Bucket number from 1 to n. | Quartiles. |
| `LAG()` / `LEAD()` | Value from the previous or next row. | Month-over-month change. |
| `FIRST_VALUE()` / `LAST_VALUE()` | First or last value in the frame. | `LAST_VALUE` needs a frame ending at `UNBOUNDED FOLLOWING`. |
| `SUM() OVER (...)` | Running or partitioned totals. | Running balance. |

```sql
SELECT customer_id, id, amount,
       ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY amount DESC, id) AS rn,
       SUM(amount)  OVER (PARTITION BY customer_id ORDER BY id
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total
FROM orders;
```

`PARTITION BY` splits rows into groups, `ORDER BY` orders them inside each group, and the frame (`ROWS` or `RANGE`) picks which rows feed the calculation. Window functions can't be used in `WHERE`; filter on them in an outer query or CTE.

## Set Operations and Changing Data

| Statement | What it does | Key points |
| --- | --- | --- |
| `UNION` | Combines results and removes duplicates. | Sorts or hashes to deduplicate, so it's slower. |
| `UNION ALL` | Combines results and keeps duplicates. | Use it when duplicates are impossible or wanted. |
| `INTERSECT` / `EXCEPT` | Rows in both results; rows in the first but not the second. | Oracle calls `EXCEPT` `MINUS`. |
| `INSERT ... SELECT` | Inserts the rows a query returns. | |
| Upsert | Insert or update on conflict. | PostgreSQL: `ON CONFLICT (id) DO UPDATE`; MySQL: `ON DUPLICATE KEY UPDATE`; standard: `MERGE`. |
| `UPDATE ... FROM` / `DELETE ... USING` | Change rows based on a join. | Syntax differs between databases. |
| `RETURNING` | Returns the changed rows. | PostgreSQL; SQL Server uses `OUTPUT`. |

## Useful Functions

| Need | Function |
| --- | --- |
| Replace NULL | `COALESCE(a, b, 0)` |
| NULL when values match | `NULLIF(divisor, 0)`, which avoids division by zero |
| Conditional value | `CASE WHEN amount > 100 THEN 'large' ELSE 'small' END` |
| Convert types | `CAST(price AS numeric(10,2))` |
| Pattern match | `LIKE 'abc%'`, `ILIKE` (PostgreSQL, case-insensitive) |
| Dates | `CURRENT_DATE`, `DATE_TRUNC('month', created_at)`, `created_at + INTERVAL '7 days'` |
| Strings | `CONCAT`, `LOWER`, `TRIM`, `SUBSTRING`, `STRING_AGG(name, ', ')` |

## Query Performance Basics

| Practice | Why it matters |
| --- | --- |
| Read the plan with `EXPLAIN ANALYZE` | Shows scans, joins, estimated versus actual rows, and time. |
| Avoid functions on indexed columns in `WHERE` | `WHERE DATE(created_at) = ...` can't use a plain index; use a range instead. |
| Select only the columns you need | Less I/O, and index-only scans become possible. |
| Paginate with keysets | `WHERE id > :last ORDER BY id LIMIT 20` stays fast; large `OFFSET` values scan every skipped row. |
| Avoid N+1 queries | Fetch related rows with one join or `IN` list instead of one query per row. |
| Use parameters | Prevents SQL injection and lets the database reuse plans. |

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| `WHERE` / `HAVING` | Filters rows before grouping; filters groups after aggregation. |
| `COUNT(*)` / `COUNT(col)` | Counts rows; counts non-NULL values. |
| `UNION` / `UNION ALL` | Removes duplicates; keeps them and is faster. |
| `IN` / `EXISTS` | Compares with a list of values; checks whether a matching row exists and handles NULLs safely in `NOT EXISTS`. |
| `DELETE` / `TRUNCATE` / `DROP` | Removes chosen rows and can be filtered; removes all rows quickly; removes the table itself. |
| `ROW_NUMBER` / `RANK` / `DENSE_RANK` | No ties; ties with gaps; ties without gaps. |
| `GROUP BY` / window function | Collapses rows into groups; keeps every row and adds a computed column. |
| `ON` / `WHERE` in a `LEFT JOIN` | Condition applied while matching, keeping unmatched left rows; filter after the join, removing them. |
| Subquery / CTE | Inline; named and reusable within the statement, and can be recursive. |
| View / materialized view | Runs the query each time; stores the result until refreshed. |
| Primary key / unique key | One per table and not null; many per table, and nulls are usually allowed. |
| `CHAR` / `VARCHAR` | Fixed length, padded; variable length. |

The [PostgreSQL SELECT reference](https://www.postgresql.org/docs/current/sql-select.html) documents every clause in detail.
