---
title: Connection Pool Exhaustion
layout: sheet
area: Databases
technologies: [Java, HikariCP, PostgreSQL, PgBouncer]
flow: ['Read the pool stats', 'Find who holds connections', 'Check leaks and sizing', 'Fix and alert']
updated: 2026-12-25
description: Diagnose HikariCP connection timeouts by reading pool metrics, finding slow queries, long transactions and leaks, and sizing pools against max_connections.
---

The insurance claims API starts returning HTTP 500 during the Monday morning rush, when adjusters open hundreds of claims at once. The logs show:

```text
HikariPool-1 - Connection is not available, request timed out after 30000ms (total=10, active=10, idle=0, waiting=37)
```

The database CPU is low and nothing has been deployed. So why can't the application get a connection?

This message means every connection in the pool was checked out for the whole `connectionTimeout` (30 seconds by default). The pool isn't broken; something is holding the connections. Let's find out what.

## Key Points

- The error is a *symptom*. The question is why connections are held so long, not how to get more of them.
- `active` equal to `total` with many `waiting` threads means the pool is saturated. Check how long each connection is held.
- Slow queries, long transactions and connections that are never closed are the usual causes.
- Every replica has its own pool. Replicas times `maximumPoolSize` must fit within the database's `max_connections`.
- A bigger pool often makes things worse. Fix the holding time first.

## Quick Triage

| Check | Command / metric | What it tells you |
| --- | --- | --- |
| Pool state | `hikaricp_connections_active`, `_idle`, `_pending` | Whether the pool is saturated |
| Hold time | `hikaricp_connections_usage_seconds` | How long each borrow lasts |
| Database sessions | `pg_stat_activity` grouped by `state` | What the connections are doing on the server |
| Long transactions | `pg_stat_activity` ordered by `xact_start` | Who has held a transaction open the longest |
| Leaks | `leakDetectionThreshold` warnings | Code that borrows and never returns |

## 1. Read the Pool Stats

The timeout message itself carries a snapshot: `total`, `active`, `idle` and `waiting`. With Micrometer (for example Spring Boot Actuator), HikariCP publishes the same values as `hikaricp.connections.active`, `.idle` and `.pending`, plus timers for acquiring (`hikaricp.connections.acquire`) and using (`hikaricp.connections.usage`) a connection. In Prometheus these usually appear with underscores, for example `hikaricp_connections_pending`.

Compare the graphs around the incident:

- **Usage time jumped** while traffic stayed flat: queries or transactions got slower.
- **Usage time is normal** but traffic doubled: the pool really is too small for the load, or requests now make more database calls.
- **Active stays at the maximum** even after traffic drops: connections are leaking.

## 2. Find Who Holds the Connections

On PostgreSQL, look at the server side of the pool:

```sql
SELECT state, count(*)
FROM pg_stat_activity
WHERE datname = 'claims'
GROUP BY state;
```

Many `active` sessions point to slow queries. Many `idle in transaction` sessions mean the application opened a transaction and then did something else, such as calling a document-scanning service, while holding the connection. Find the oldest ones:

```sql
SELECT pid, state, now() - xact_start AS xact_age, left(query, 80) AS last_query
FROM pg_stat_activity
WHERE datname = 'claims' AND xact_start IS NOT NULL
ORDER BY xact_start
LIMIT 10;
```

Also check for lock waits (`wait_event_type = 'Lock'`). One long transaction holding a row lock can block dozens of requests that each hold a pooled connection while they wait.

On the JVM side, a thread dump shows what the waiting and working threads are doing:

```bash
jcmd 12345 Thread.print | grep -B2 -A12 "HikariPool.getConnection"
```

## 3. Check for Leaks

A leak is a connection borrowed and never closed, often in a code path that throws before `close()` or that bypasses try-with-resources. Turn on HikariCP's leak detection in a test or canary environment:

```yaml
spring:
  datasource:
    hikari:
      leak-detection-threshold: 20000   # ms; minimum 2000, 0 disables
```

Spring Boot binds this to HikariCP's `leakDetectionThreshold` property. When a connection is out of the pool longer than the threshold, HikariCP logs `Connection leak detection triggered for ... on thread ..., stack trace follows`, with the stack of the code that borrowed it. A slow but legitimate request also triggers it, so set the threshold above your longest expected transaction.

## 4. Check the Sizing Across Replicas

Now do the arithmetic. Every replica opens its own pool, up to `maximumPoolSize` connections (default 10). The claims API normally runs 6 replicas, and a batch service runs 4 replicas with 20 connections each. During the rush the autoscaler doubles the API:

```text
Normal:  6 x 10 + 4 x 20 = 140 connections
Rush:   12 x 10 + 4 x 20 = 200 connections
```

PostgreSQL's `max_connections` defaults to 100; suppose this server was raised to 150. Some slots are reserved for superusers and admin tools, so even the normal load is close to the limit, and the rush pushes it over. New connections then fail with `sorry, too many clients already`, and from the application's side that looks like pool exhaustion.

HikariCP's [pool sizing guide](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing) argues for small pools, because a database can only run so many queries in parallel. When you have many replicas, put [PgBouncer](https://www.pgbouncer.org/config.html) in front of PostgreSQL. In `pool_mode = transaction`, a server connection is returned to PgBouncer's pool when each transaction finishes, so many client connections share few server connections. Session-level features such as `SET`, advisory locks and `LISTEN` don't survive transaction pooling. Protocol-level prepared statements need `max_prepared_statements` set to a non-zero value.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Slow query | Many `active` sessions on the same query; usage time up | Add the missing index, fix the plan |
| Long transaction | `idle in transaction`; old `xact_start` | Keep remote calls out of transactions; set `idle_in_transaction_session_timeout` |
| Lock contention | `wait_event_type = 'Lock'` | Shorten the locking transaction, reorder updates |
| Connection leak | Leak detection stack traces; active never drops | Use try-with-resources or framework-managed connections |
| Too many pools | Replicas x pool size > `max_connections` | Smaller pools, PgBouncer, or fewer replicas |
| Pool too small for real load | Usage time normal, pending grows with traffic | Raise `maximumPoolSize` carefully and recheck the total |

## Verify the Fix

During the next peak, `pending` should stay at or near zero, acquire time should stay in milliseconds, and the timeout counter (`hikaricp.connections.timeout`) should stop increasing. On the database, `idle in transaction` sessions should be rare and short-lived.

## Prevent It Next Time

- Alert on `pending > 0` for more than a minute and on any connection timeouts, not just on HTTP errors.
- Track connection usage time per endpoint so slow transactions show up before the pool fills.
- Set `idle_in_transaction_session_timeout` and a statement timeout on the database role used by the application.
- Keep `connectionTimeout` short enough that callers fail fast rather than piling up behind the pool.
- Write the connection budget down: replicas, pool sizes and `max_connections`, and recheck it whenever autoscaling limits change.

**Related:** [Slow SQL Query](/handbook/recipes/slow-sql-query/) · [Isolation Levels](/handbook/concepts/isolation-levels/) · [MVCC](/handbook/concepts/mvcc/) · [Databases Cheat Sheet](/handbook/cheat-sheets/databases/) · [Resilience](/handbook/best-practices/resilience/)

[HikariCP: Configuration](https://github.com/brettwooldridge/HikariCP#gear-configuration-knobs-baby) · [HikariCP: About pool sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing) · [PostgreSQL: Connection settings](https://www.postgresql.org/docs/current/runtime-config-connection.html) · [PgBouncer: Configuration](https://www.pgbouncer.org/config.html)
