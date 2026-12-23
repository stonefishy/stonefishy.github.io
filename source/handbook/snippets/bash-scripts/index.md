---
title: Bash Scripts
layout: sheet
area: Development
technologies: [Bash, Linux]
language: Bash
flow: ['3 log paths', '2 ERROR lines, 0, 1 missing file', 'Incomplete scan: exit 2']
updated: 2025-11-23
description: Count error lines across log files while distinguishing no matches from a failed read.
---

This Bash script counts the lines containing `ERROR` in each log file and exits with `2` only when a file can't be read. The catch it handles: `grep -c` prints `0` and exits with status `1` when it finds no matches, so a naive script treats a clean log as a failure.

## Count Errors per File

Save the following as `errors.sh`. It needs Bash 4+ and GNU `grep`, and searches plain text logs for the literal string `ERROR`. A line containing `ERROR` twice still counts once.

```bash
#!/usr/bin/env bash
set -u

if (( $# == 0 )); then
  printf 'Usage: %s LOG...\n' "$0" >&2
  exit 2
fi

status=0
for file in "$@"; do
  if count=$(grep -Fc -- 'ERROR' "$file"); then
    printf '%s\t%s\n' "$count" "$file"
  else
    rc=$?
    if (( rc == 1 )); then
      printf '0\t%s\n' "$file"
    else
      status=2
    fi
  fi
done
exit "$status"
```

## Run It

In a fresh directory with `errors.sh`, create two logs and pass a third filename that doesn't exist:

```bash
printf 'INFO started\nERROR retry\nERROR stopped\n' > 'api server.log'
printf 'INFO done\n' > worker.log
bash errors.sh 'api server.log' worker.log missing.log
echo "$?"
```

```text
2	api server.log
0	worker.log
grep: missing.log: No such file or directory
2
```

You'll see `2` next to `api server.log`, `0` next to `worker.log` and a diagnostic for `missing.log` on standard error. The last `2` comes from `echo "$?"` and tells you the report is incomplete.

Drop `missing.log` and run the last two commands again. The counts stay the same, but the script exits with `0`.

## How It Works

- **Saving `$?` immediately.** Right after `else`, `$?` holds the exit status of `grep`. Any other command, even a `printf`, would replace it. Status `1` means no matches, so we print a zero. Anything higher is a read error: we leave the diagnostic to `grep`, record the failure and move on to the next file.
- **Filenames with spaces.** Quoting `'api server.log'` passes it as one argument, and `"$@"` keeps it together inside the loop.
- **Filenames that look like options.** `--` ends option parsing. For a file named `-`, pass `./-`, because `grep` reads standard input for a bare dash.
- **Scheduling.** Check the exit status first to see whether you got every log, then use the counts to decide whether to send an alert.

[GNU grep: Exit status](https://www.gnu.org/software/grep/manual/html_node/Exit-Status.html) · [Bash: Special parameters](https://www.gnu.org/software/bash/manual/html_node/Special-Parameters.html)
