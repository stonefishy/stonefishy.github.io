---
title: Linux Commands
layout: sheet
technologies: [Linux, Bash]
legacy: true
area: Development
updated: 2026-06-01
description: Locate files, read logs, check disk usage and identify a listening process.
---

Your application can't write to its log file. Is the disk full, or has the application been creating thousands of small files? Start with `df -h .` and `df -i .` in the log directory.

## Files and storage

These examples use Bash and GNU utilities. Quote patterns so the shell does not expand them before `find` runs.

| Task | Command |
| --- | --- |
| Show hidden files and sizes | `ls -lah` |
| Find logs modified in the last 24 hours | `find . -type f -name '*.log' -mtime -1` |
| Find files larger than 100 MiB | `find . -type f -size +100M` |
| Check filesystem capacity | `df -h .` |
| Check inode usage | `df -i .` |
| Compare directory sizes | `du -h --max-depth=1 .` |
| List archive contents without extracting | `tar -tzf backup.tar.gz` |

If `IUse%` is at 100%, the filesystem has run out of inodes. You may still have gigabytes free but can't create the next log file.

## Logs and text

```bash
printf 'INFO ready\nERROR timeout\nERROR timeout\nERROR busy\n' |
  grep '^ERROR' | sort | uniq -c | sort -nr
```

Why do we sort twice? The first `sort` puts identical lines next to each other so `uniq -c` can count them. The second puts the most frequent error first: `2 ERROR timeout` followed by `1 ERROR busy`.

| Task | Command |
| --- | --- |
| Follow a log across rotation | `tail -F app.log` |
| Show three lines around a match | `grep -inC 3 'timeout' app.log` |
| Read recent systemd logs | `journalctl -u nginx --since '10 minutes ago'` |

## Processes and ports

```bash
ss -ltnp 'sport = :8080'
ps -p 1234 -o pid,etime,%cpu,%mem,comm
free -h
```

Use the PID from `ss` instead of `1234`. Process details may be hidden for other users. In `free`, look at **available**, which includes reclaimable cache.

[GNU Coreutils manual](https://www.gnu.org/software/coreutils/manual/)
