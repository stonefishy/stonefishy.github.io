---
title: Disk Full
layout: sheet
area: Infrastructure
technologies: [Linux, Docker, Kubernetes, PostgreSQL]
flow: ['Check space and inodes', 'Find the big consumer', 'Free space safely', 'Add limits and alerts']
updated: 2026-12-25
description: Find what filled a Linux disk, including inodes, deleted-but-open files, container data and database WAL, and free space without making things worse.
---

The video transcoding worker `transcode-07` starts failing jobs with `No space left on device`. Uploads queue up, the FFmpeg processes exit, and on the Kubernetes nodes next to it some pods show `Evicted`. The same day, the job database's disk alert fires too. Where did the space go, and what can you safely delete?

A full disk is easy to see and easy to make worse. Deleting the wrong file can free nothing, or lose data. Let's measure first, then clean up.

## Key Points

- "No space left on device" can mean you've run out of **blocks** or out of **inodes**. Check both.
- If `df` and `du` disagree, a process is probably holding a deleted file open.
- Container images, stopped containers, volumes and container logs often hide outside the paths you look at first.
- Never delete database WAL files by hand. Find out why the database is keeping them.
- Free a little space quickly, then fix the cause and add limits so it can't happen again.

## Quick Triage

| Check | Command | What it tells you |
| --- | --- | --- |
| Block usage | `df -h` | Which filesystem is full |
| Inode usage | `df -i` | Whether you've run out of file entries instead |
| Largest directories | `du -xh --max-depth=1 / \| sort -h` | Where the bytes are |
| Deleted but open | `lsof +L1` | Space held by files that no longer have a name |
| Container data | `docker system df` | Images, containers, volumes and build cache |
| Node pressure | `kubectl describe node <node>` | `DiskPressure` condition and eviction events |

## 1. Check Space and Inodes

```bash
df -h
df -i
```

`df -h` shows bytes per filesystem; `df -i` shows inodes. A disk at 60% bytes but 100% inodes can't create new files. That usually means millions of tiny files, such as thumbnails, session files or a mail spool. Find the directory with the most files:

```bash
find /var -xdev -type f | cut -d/ -f1-4 | sort | uniq -c | sort -rn | head
```

## 2. Find the Big Consumer

```bash
du -xh --max-depth=1 / 2>/dev/null | sort -h | tail -15
```

`-x` stays on one filesystem, so you don't walk into network mounts. Drill into the largest directory and repeat. `ncdu -x /` does the same interactively and is faster to navigate if it's installed.

On `transcode-07`, look at the scratch directory first. A transcoder that crashes mid-job may leave half-written output behind on every retry.

## 3. Check for Deleted-but-Open Files

If `df` says the disk is full but `du` can't find the space, a process still has a deleted file open. The kernel frees the blocks only when the last handle closes.

```bash
sudo lsof +L1
```

`+L1` lists open files with a link count below one, meaning they've been deleted. A typical culprit is a log file removed with `rm` while the application keeps writing to it. Restarting or reloading the process releases the space. If you can't restart it yet, truncate the file through its descriptor, using the PID and FD number from `lsof`:

```bash
sudo truncate -s 0 /proc/4123/fd/7
```

Only do this for files whose content you can afford to lose, such as logs.

## 4. Check Logs and Rotation

```bash
sudo du -sh /var/log/* | sort -h | tail
sudo journalctl --disk-usage
```

Make sure `logrotate` actually runs and that rotated files are compressed and removed. If the application keeps its file handle open after rotation, use `copytruncate` or a `postrotate` signal so it reopens the file; otherwise you're back at step 3. For journald, `journalctl --vacuum-size=500M` trims old journal files.

## 5. Check Docker and Kubernetes Storage

```bash
docker system df
docker system df -v
```

The `RECLAIMABLE` column shows what isn't used by any container. Remove things in order of safety:

```bash
docker image prune          # dangling images only
docker builder prune        # build cache
docker container prune      # stopped containers
```

Be careful with `docker volume prune` and `docker system prune --volumes`: volumes can hold the only copy of data. Container stdout logs are another hidden consumer; the [json-file log driver](https://docs.docker.com/engine/logging/drivers/json-file/) keeps growing unless you set `max-size` and `max-file`.

On Kubernetes, the kubelet evicts pods when node filesystem or inode signals cross their thresholds, as described in [node-pressure eviction](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/). A pod can also be evicted for exceeding its own `ephemeral-storage` limit, which covers writable container layers, logs and `emptyDir` volumes.

```bash
kubectl describe node worker-3 | grep -A5 Conditions
kubectl get pods -A --field-selector=status.phase=Failed
kubectl describe pod transcode-7c9f -n media | grep -i -A3 evict
```

Set ephemeral storage requests and limits on pods that write scratch data:

```yaml
resources:
  requests:
    ephemeral-storage: "10Gi"
  limits:
    ephemeral-storage: "20Gi"
```

## 6. Check Database WAL Growth

On the PostgreSQL server holding the job metadata, check whether `pg_wal` is growing:

```sql
SELECT slot_name, active,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;
```

An inactive replication slot, for example from a decommissioned replica or a stopped CDC connector, forces PostgreSQL to keep every WAL segment since that consumer last read. A failing `archive_command` has the same effect. Fix or drop the abandoned slot (`SELECT pg_drop_replication_slot('old_cdc_slot');`) after confirming nobody needs it, and consider [`max_slot_wal_keep_size`](https://www.postgresql.org/docs/current/runtime-config-replication.html) to cap how much WAL a slot may retain.

## Common Causes and Fixes

| Cause | How to confirm | Fix |
| --- | --- | --- |
| Inodes exhausted | `df -i` at 100% | Delete or archive small files; clean up the producer |
| Deleted-but-open file | `df` and `du` disagree; `lsof +L1` | Restart/reload the process or truncate via `/proc` |
| Logs not rotated | Large files in `/var/log` or app log dirs | Fix `logrotate`, set retention |
| Docker leftovers | High `RECLAIMABLE` in `docker system df` | Prune images, build cache, stopped containers |
| Container logs | Large `*-json.log` files | Set `max-size` and `max-file` |
| Pod scratch data | Evictions mention ephemeral storage | Set `ephemeral-storage` limits; clean scratch dirs |
| WAL retained by a slot | Large `retained` for an inactive slot | Drop or fix the slot; set `max_slot_wal_keep_size` |

## Verify the Fix

Run `df -h` and `df -i` again and confirm usage is back below your alert threshold. Rerun a transcoding job end to end, check that no new evictions appear, and watch the graph for an hour to make sure usage isn't climbing straight back up.

## Prevent It Next Time

- Alert on disk usage *and* inode usage, and on the time-to-full trend, not just a fixed percentage.
- Set log rotation and container log limits as part of the base image or node configuration.
- Give every pod that writes to disk an `ephemeral-storage` limit.
- Monitor replication slot lag and archiver failures on every database.
- Have jobs clean up their scratch directories on failure, not only on success.

**Related:** [Docker Cheat Sheet](/handbook/cheat-sheets/docker/) · [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/) · [Logging Best Practices](/handbook/best-practices/logging-best-practices/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [CDC](/handbook/glossary/cdc/)

[Kubernetes: Node-pressure eviction](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/) · [Docker: system df](https://docs.docker.com/reference/cli/docker/system/df/) · [PostgreSQL: Replication settings](https://www.postgresql.org/docs/current/runtime-config-replication.html)
