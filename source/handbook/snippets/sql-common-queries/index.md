---
title: SQL Common Queries
layout: sheet
flow: ['Ada, Ben and Cy', '2 paid orders for Ada', 'No paid orders for Ben or Cy', 'Totals: 750, 0, 0 cents']
area: Databases
technologies: [SQL, SQLite, PostgreSQL]
language: SQL
updated: 2026-06-27
description: Keep customers with no purchases in a summary and select a single latest order per customer.
---

These two SQL queries summarize paid sales per customer while keeping customers who have no paid orders, then pick each customer's latest order with `ROW_NUMBER()`. The first one fixes a common `LEFT JOIN` mistake: filtering on the joined table in `WHERE` silently drops the customers you meant to keep.

## Sample Data

Open a fresh SQLite 3.25+ or PostgreSQL session and run the following. Keep the session open for both queries, since temporary tables disappear when you disconnect.

```sql
CREATE TEMP TABLE customers (id INTEGER PRIMARY KEY, name TEXT);
CREATE TEMP TABLE orders (
    id INTEGER PRIMARY KEY, customer_id INTEGER,
    placed TEXT, cents INTEGER, status TEXT
);
INSERT INTO customers VALUES (1, 'Ada'), (2, 'Ben'), (3, 'Cy');
INSERT INTO orders VALUES
    (10, 1, '2026-06-01', 300, 'paid'),
    (11, 1, '2026-06-01', 450, 'paid'),
    (12, 2, '2026-06-02', 900, 'pending');
```

Ben has one pending order and Cy has none.

## Paid Totals for Every Customer

Put both conditions for matching an order in the `ON` clause:

```sql
SELECT c.name, COUNT(o.id) AS purchases, COALESCE(SUM(o.cents), 0) AS cents
FROM customers AS c
LEFT JOIN orders AS o ON o.customer_id = c.id AND o.status = 'paid'
GROUP BY c.id, c.name
ORDER BY c.id;
```

| name | purchases | cents |
| --- | ---: | ---: |
| Ada | 2 | 750 |
| Ben | 0 | 0 |
| Cy | 0 | 0 |

Ben's pending order doesn't match the `ON` condition, so the `LEFT JOIN` returns a row for Ben with `NULL` in the order columns, just as it does for Cy. `COUNT(o.id)` skips the null ID, and `COALESCE` turns the missing sum into zero. With `COUNT(*)` instead, you'd see one purchase for each of them.

Now move `o.status = 'paid'` to a `WHERE` clause before `GROUP BY`, leaving only the customer ID comparison in `ON`. Ben's row has status `pending` and Cy's has `NULL`. Neither passes the filter, so only Ada is left.

{% image /assets/images/handbook/sql-left-join-on-vs-where.svg, width=640px, alt="With the status check in ON, Ben and Cy keep NULL rows and reach GROUP BY. With the check in WHERE, both rows are dropped and only Ada is left." %}

Compare the third and fourth rows on each side: `ON` keeps them as `NULL` rows, while `WHERE` discards them before `GROUP BY` sees them.

## Latest Order per Customer

To show whether a customer has any order at all, look at the history before filtering by status. `ROW_NUMBER()` numbers each customer's orders from one, most recent first.

```sql
WITH ranked AS (
    SELECT customer_id, id, status,
           ROW_NUMBER() OVER (
               PARTITION BY customer_id ORDER BY placed DESC, id DESC
           ) AS position_in_history
    FROM orders
)
SELECT customer_id, id, status
FROM ranked
WHERE position_in_history = 1
ORDER BY customer_id;
```

You'll get `(1, 11, paid)` for Ada and `(2, 12, pending)` for Ben. Cy has no order to rank. To keep Cy in a combined report, join the totals to `ranked` with another `LEFT JOIN` and put `position_in_history = 1` in `ON`, as we did with the payment status.

Ada gets order `11` rather than `10` because both share a date and `id DESC` breaks the tie. The dates sort correctly as text because they all use `YYYY-MM-DD`. If you need to know which order actually came in later that day, store the time as well.

For a comparison with the previous order, see [how to use `LAG()` in SQL](/2024/08/15/what-is-lag-in-sql/) (in Chinese).

[SQLite: SELECT processing](https://www.sqlite.org/lang_select.html) · [PostgreSQL: Window functions](https://www.postgresql.org/docs/current/tutorial-window.html)
