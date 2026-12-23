---
title: Parse JSON with jq
layout: sheet
area: Data & Text
technologies: [jq, JSON, Bash]
flow: ['Inspect jobs', 'Select failed jobs', 'Print TSV rows', 'Read jq exit code']
updated: 2025-06-06
description: Extract failed jobs from a JSON response and distinguish an empty result from a malformed payload.
---

You run a script to list the failed jobs in your build pipeline. Nothing comes back. Did all the jobs pass, or did the API return something other than a list of jobs?

Let's try both cases with `jq`. We'll print the name and attempt number of each failed job, then use the same response to decide what our Bash script should report.

## 1. Inspect the input

With Bash and jq 1.6 or later, we can try the filters locally without calling the API. Keep the same terminal open so we can reuse `payload`.

```bash
payload='{"jobs":[
  {"name":"build","status":"ok"},
  {"name":"test","status":"failed","attempt":2},
  {"name":"docs","status":"failed"}
]}'
printf '%s\n' "$payload" | jq 'keys'
```

`keys` should give you `["jobs"]`. To see what a job looks like, replace `jq 'keys'` with `jq '.jobs[0]'` in the last command. You'll see `build` and its status, `ok`. Notice that only `test` includes an `attempt` number. For this example, we'll treat a missing attempt as the first run.

## 2. Validate and print the failures

First we check that `jobs` is an array. Now `.jobs[]` can pass one job at a time to `select`, and `@tsv` can turn the two fields we want into a tab-separated row.

```bash
printf '%s\n' "$payload" | jq -r '
  if (.jobs | type) != "array" then error("expected jobs array")
  else .jobs[]
    | select(.status == "failed")
    | [.name, (.attempt // 1)]
    | @tsv
  end'
```

You should get two rows without JSON quotes, thanks to `-r`:

```text
test	2
docs	1
```

There's the `1` we supplied for `docs`. The `//` operator uses the fallback for `null` or `false`, but keeps a value of `0`. We're checking the array here and assuming each job has a valid name and status.

## 3. Make a decision in a script

If we only need to know whether a job failed, why not run `jq -e '.jobs[].status == "failed"'`? Try putting `build` last. The last result would be `false`, and `-e` uses the last result to set the exit code. We'd miss both failures.

Instead, `any` gives us one answer for the whole array:

```bash
if printf '%s\n' "$payload" | jq -e '
  if (.jobs | type) != "array" then error("expected jobs array")
  else any(.jobs[]; .status == "failed") end' >/dev/null; then
  echo "Failures found"
else
  rc=$?
  if [ "$rc" -eq 1 ]; then
    echo "No failures"
  else
    printf 'Input check failed (%s)\n' "$rc" >&2
  fi
fi
```

With our three jobs, `jq` returns `0` and Bash prints `Failures found`. Now set `payload='{"jobs":[]}'` and rerun the `if` block. `any` returns `false`, so the exit code is `1` and you'll see `No failures`. That includes the case where nothing ran.

Finally, try `payload='{}'`. You should see `expected jobs array` and `Input check failed` instead. If you're using this in CI, make that branch exit with a nonzero status as well. Printing an error on its own won't fail the script.

[jq manual: Invocation and filters](https://jqlang.org/manual/v1.6/)
