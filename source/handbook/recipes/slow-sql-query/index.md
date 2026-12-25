---
title: Slow SQL Query
layout: sheet
area: Databases
technologies: [PostgreSQL, MySQL, SQL]
flow: ['Find the costly query', 'Read the real plan', 'Check stats and locks', 'Fix and re-measure']
updated: 2026-12-25
description: Find the queries that cost the most, read EXPLAIN ANALYZE output, and fix missing indexes, stale statistics, lock waits and N+1 patterns in PostgreSQL, with MySQL equivalents.
---

Recruiters on a job board complain that the "New applications" tab takes seconds to load, and the API's p95 latency alert for `GET /jobs/{id}/applications` has fired. The database is PostgreSQL, the `job_applications` table has a couple of million rows, and nothing was deployed today. Where do we start?

Don't guess which query is slow. Let's measure, read the plan, and only then change something.

## Key Points

- Rank queries by **total** time first. A 5 ms query called 50,000 times a minute can cost more than one 3-second report.
- `EXPLAIN (ANALYZE, BUFFERS)` runs the query and shows actual rows, time and pages read. Plain `EXPLAIN` only shows estimates.
- Large gaps between estimated and actual rows usually mean stale or missing statistics.
- A query that is slow only sometimes is often waiting on a lock, not doing work.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Costliest statements | `pg_stat_statements` ordered by `total_exec_time` | Which queries to look at first |
| Running right now | `pg_stat_activity` | Long-running queries and what they're waiting on |
| Blockers | `pg_blocking_pids(pid)` | Which session holds the lock |
| Actual plan | `EXPLAIN (ANALYZE, BUFFERS)` | Scans, row counts, time and I/O per step |
| Statistics age | `pg_stat_user_tables.last_autoanalyze` | Whether the planner's numbers are stale |
| Index usage | `pg_stat_user_indexes.idx_scan` | Unused indexes, and tables with none used |

## 1. Find the Queries That Cost the Most

[`pg_stat_statements`](https://www.postgresql.org/docs/current/pgstatstatements.html) must be listed in `shared_preload_libraries` (a restart is needed) and created with `CREATE EXTENSION pg_stat_statements;`. Then:

```sql
SELECT calls,
       round(total_exec_time) AS total_ms,
       round(mean_exec_time::numeric, 2) AS mean_ms,
       rows,
       left(query, 80) AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

Look for a statement with a high total, and also for a cheap statement with a surprisingly high `calls` count. That second pattern is the N+1 problem: the API loads 50 applications, then runs one query per application to fetch the candidate.

**MySQL:** enable the slow query log (`slow_query_log = ON`, with a low `long_query_time`) and summarize it with `mysqldumpslow`, or query `performance_schema.events_statements_summary_by_digest`.

## 2. Read the Actual Plan

Run the suspect query with real parameter values:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, candidate_id, submitted_at
FROM job_applications
WHERE job_id = 4211 AND status = 'new'
ORDER BY submitted_at DESC
LIMIT 50;
```

This is real output from PostgreSQL 17 on a 2-million-row test table (trimmed):

```text
Limit  (actual time=82.580..97.404 rows=50 loops=1)
  Buffers: shared hit=12144 read=3990
  ->  Gather Merge  (actual time=82.577..97.393 rows=50 loops=1)
        ->  Sort  (actual time=68.436..68.440 rows=23 loops=3)
              Sort Key: submitted_at DESC
              ->  Parallel Seq Scan on job_applications  (cost=0.00..28560.00 rows=28 width=20) (actual time=1.077..68.009 rows=26 loops=3)
                    Filter: ((job_id = 4211) AND (status = 'new'::text))
                    Rows Removed by Filter: 666640
Execution Time: 97.470 ms
```

Read it from the innermost node outwards. A `Seq Scan` with a large `Rows Removed by Filter` means PostgreSQL read the whole table to keep a few dozen rows. `Buffers` shows about 16,000 pages touched, and `read=` is the part that came from outside PostgreSQL's shared buffers. On a busier, larger table this is the query that takes seconds. Note that `ANALYZE` really executes the statement, so wrap an `UPDATE` or `DELETE` in a transaction you roll back.

**MySQL:** `EXPLAIN ANALYZE` (MySQL 8.0.18 and later) prints a similar tree with actual times; `EXPLAIN` alone shows `type: ALL` for a full table scan.

## 3. Check Statistics and Indexes

Compare estimated `rows=` with actual `rows=` on each node. Here the estimate (28) and actual (26 per worker) agree, so the planner isn't confused; there's simply no suitable index. When the numbers differ by orders of magnitude, the planner may pick a nested loop where a hash join would be better. Check when the table was last analyzed:

```sql
SELECT relname, n_live_tup, n_mod_since_analyze, last_analyze, last_autoanalyze
FROM pg_stat_user_tables
WHERE relname = 'job_applications';

ANALYZE job_applications;
```

A bulk import followed immediately by queries is a common way to get stale statistics.

Unused indexes slow down every write without helping reads. List them with `idx_scan = 0` in `pg_stat_user_indexes`, but check replicas and monthly jobs before dropping anything.

## 4. Look for Lock Waits

If the same query is sometimes 5 ms and sometimes 30 seconds, check whether it's waiting:

```sql
SELECT pid, state, wait_event_type, wait_event,
       pg_blocking_pids(pid) AS blocked_by,
       now() - query_start AS running_for,
       left(query, 60) AS query
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY running_for DESC;
```

`wait_event_type = 'Lock'` with a non-empty `blocked_by` means another session holds the lock. Look at that session: it's often `idle in transaction` (an application that opened a transaction and never committed) or a migration taking an `ACCESS EXCLUSIVE` lock. `pg_locks` shows the individual locks if you need more detail.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Missing index | `Seq Scan` with large `Rows Removed by Filter` | Add a composite index matching the filter and sort |
| Stale statistics | Estimated vs actual rows far apart; old `last_autoanalyze` | `ANALYZE`; tune autovacuum for the table |
| N+1 queries | Cheap query with a very high `calls` count | Fetch related rows in one query with a join or `IN` |
| Lock contention | `wait_event_type = 'Lock'`, non-empty `pg_blocking_pids` | Shorten transactions; set `lock_timeout` for migrations |
| Function on an indexed column | `WHERE lower(email) = ...` scans despite an index | Use an expression index or change the predicate |
| Fetching too much | Huge `rows` or wide `width` | Select only needed columns; paginate with a keyset |

For our query, an index that matches the equality filters first and the sort last fixes it:

```sql
CREATE INDEX CONCURRENTLY job_applications_job_status_submitted_idx
    ON job_applications (job_id, status, submitted_at DESC);
```

`CONCURRENTLY` avoids blocking writes while the index builds, but it can't run inside a transaction block.

## Verify the Fix

Run the same `EXPLAIN (ANALYZE, BUFFERS)` again. On the test table, the plan became:

```text
Limit  (actual time=0.076..0.256 rows=50 loops=1)
  Buffers: shared hit=33 read=20
  ->  Index Scan using job_applications_job_status_submitted_idx on job_applications  (actual time=0.073..0.247 rows=50 loops=1)
        Index Cond: ((job_id = 4211) AND (status = 'new'::text))
Execution Time: 0.381 ms
```

No sort node, and 53 pages instead of about 16,000. Then call `pg_stat_statements_reset()` (or note the time) and confirm that `mean_exec_time` and the API's p95 both drop in production.

## Prevent It Next Time

- Keep `pg_stat_statements` enabled everywhere and review the top ten by total time regularly.
- Set `log_min_duration_statement` so slow statements are logged with their duration.
- Run `EXPLAIN` on new queries against production-sized data in code review, not only against an empty test database.
- Watch for N+1 patterns in ORM code with query counting in integration tests.

**Related:** [Database Indexes](/handbook/concepts/database-indexes/) · [MVCC](/handbook/concepts/mvcc/) · [Isolation Levels](/handbook/concepts/isolation-levels/) · [SQL Cheat Sheet](/handbook/cheat-sheets/sql/) · [Connection Pool Exhaustion](/handbook/recipes/connection-pool-exhaustion/) · [Database Design Principles](/handbook/best-practices/database-design-principles/)

[PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html) · [PostgreSQL: pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html) · [PostgreSQL: Cumulative Statistics](https://www.postgresql.org/docs/current/monitoring-stats.html) · [MySQL: The Slow Query Log](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html)
