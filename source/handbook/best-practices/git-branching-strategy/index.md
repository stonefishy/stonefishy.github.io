---
title: Git Branching Strategy
layout: sheet
area: DevOps
technologies: [Git, GitHub, CI/CD]
updated: 2025-01-17
flow: ['Branch from main', 'Open a small pull request', 'Check the merge result', 'Merge and delete the branch']
diagramSection: 2. Keep Branches Short-Lived
description: Nine rules for a trunk-based Git workflow with short-lived branches, feature flags, merge checks, and release branches only for versions you still support.
---

A branching strategy decides where work happens, when it's integrated and how a fix reaches each version you ship. This guide recommends a trunk-based approach: everyone merges small changes into `main` and you add release branches only when you must maintain an older version. It covers branch lifetime, naming, merge checks, feature flags, history rewriting, backports and tags.

Our running example is a parking payment product. The web service deploys from `main` several times a day. The payment kiosks installed in garages run version 2.x, and some garages can't upgrade to 3.0 yet.

## 1. Integrate Into One Main Branch

Every long-lived branch is another version of the code that drifts from the others. Conflicts grow, and so does the chance that two changes merge cleanly but break each other. Make `main` the single integration branch and keep it releasable.

✅ **Good:** feature branches start from `main` and come back to `main` within a day or two.

❌ **Bad:** a permanent `develop` branch, a `staging` branch and a `feature/pay-by-plate` branch that all receive commits for months.

You may be wondering whether Git Flow is wrong. It suits software with scheduled releases and several supported versions. If you deploy continuously, its extra branches mostly add merges. See [Trunk Based Development](https://trunkbaseddevelopment.com/) for the trade-offs.

## 2. Keep Branches Short-Lived

A small branch is easier to review, easier to test and less likely to conflict. Split a feature into changes that are each safe to ship on their own.

✅ **Good:** pay-by-licence-plate goes out as three pull requests: an optional `plate` column, the API that reads it and the kiosk screen.

```bash
git fetch origin
git switch -c feat/plate-column origin/main
```

❌ **Bad:** one `feat/pay-by-plate` branch with the migration, API, screen and a refactor of the rate calculator, reviewed in one go after four weeks.

Notice that the first pull request only adds an optional column. The current code keeps working when the column is empty, so it can merge today.

## 3. Name Branches by Purpose

Consistent names make it obvious what a branch is for and let you match them in CI rules and branch protection.

✅ **Good:** `feat/plate-column`, `fix/rate-rounding`, `release/2.x`

❌ **Bad:** `test2`, `johns-branch`, `final-final`

Use a short type prefix, lowercase words and hyphens. Add an issue number if your team links branches to tickets.

## 4. Check the Merge Result Before Merging

A branch can pass CI on its own and still break `main` once someone else's change lands. Review what your branch adds, but test what the merge will produce.

✅ **Good**

```bash
git diff --stat origin/main...HEAD
git push -u origin HEAD
```

Why three dots? `origin/main...HEAD` shows only your changes since the common ancestor, which is what a reviewer needs to see. For testing, GitHub Actions runs `pull_request` workflows against a merge commit of your branch and the base. Protect `main` with [required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), and require branches to be up to date or use a merge queue when `main` moves quickly.

❌ **Bad:** merging because the branch was green last Tuesday, before another developer changed the rate calculator.

## 5. Hide Unfinished Work Behind Feature Flags

Merging code and releasing a feature can be separate decisions. A flag lets the kiosk screen merge while it's still switched off for drivers.

✅ **Good**

```python
if flags.enabled("pay-by-plate", garage_id=garage.id):
    show_plate_entry()
else:
    show_ticket_scan()
```

Test both paths in CI, roll the flag out one garage at a time and assign someone to delete the flag and the old path once the rollout is complete.

❌ **Bad:** keeping the screen on a branch until the whole feature is done, or leaving dozens of stale flags in the code.

## 6. Rebase Your Own Branch, Never Shared History

Rebasing a private branch onto `main` keeps its history short and readable. Rewriting commits that someone else has pulled forces them to untangle duplicates.

✅ **Good**

```bash
git fetch origin
git rebase origin/main
git push --force-with-lease
```

`--force-with-lease` refuses to overwrite the remote branch if it has commits you haven't fetched.

❌ **Bad:** `git push --force` to `main` or `release/2.x`. Block force pushes on both with branch protection.

## 7. Cut Release Branches Only for Versions You Support

A release branch exists so you can ship a fix without shipping everything else on `main`. If all your users run the same deployment, you don't need one.

✅ **Good:** create `release/2.x` from the `v2.0.0` tag because garages still run version 2 and need fixes without the 3.0 changes.

```bash
git switch -c release/2.x v2.0.0
git push -u origin release/2.x
```

❌ **Bad:** creating `release/2026-08-04` for every web deployment and leaving each one behind as dead weight.

## 8. Fix on Main First, Then Cherry-Pick With `-x`

Now imagine the kiosks round a 1 hour 59 minute stay up to three hours instead of two. The bug affects both versions. If you fix it only on `release/2.x`, it comes back in 3.0.

{% image /assets/images/handbook/git-trunk-release-branch.svg, width=640px, alt="Three short branches merge into main; a rate rounding fix on main is cherry-picked onto release/2.x and tagged v2.4.1" %}

✅ **Good:** merge the fix to `main`, then apply that one commit to the release line on its own branch:

```bash
git switch -c fix/rate-rounding-2.x origin/release/2.x
git cherry-pick -x <commit-on-main>
```

The `-x` option appends `(cherry picked from commit ...)` to the message so you can trace the backport. Run the version 2 tests even if Git reports no conflicts. The surrounding code may have changed since 2.0.

❌ **Bad:** merging `main` into `release/2.x` to pick up the fix, which drags the 3.0 changes along with it.

## 9. Tag the Exact Commit You Tested

A tag gives each release a fixed name. Without one, nobody can say which commit is running in a garage.

✅ **Good**

```bash
git tag -a v2.4.1 -m "Fix hourly rate rounding"
git push origin v2.4.1
```

Create the tag on the commit your pipeline built and tested, and record which installer it produced.

❌ **Bad:** rebuilding from the tip of `release/2.x` days later and calling it 2.4.1.

For undoing mistakes, see [Undo a Git Commit](/handbook/recipes/undo-a-git-commit/) and the [Git cheat sheet](/handbook/cheat-sheets/git/).

[Git branching workflows](https://git-scm.com/book/en/v2/Git-Branching-Branching-Workflows) · [git cherry-pick](https://git-scm.com/docs/git-cherry-pick) · [Trunk Based Development](https://trunkbaseddevelopment.com/) · [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

## Checklist

- Use `main` as the only long-lived integration branch.
- Split features into pull requests that are each safe to ship.
- Name branches with a type prefix and a short description.
- Require status checks on the merge result before merging.
- Ship unfinished work behind a flag that's off by default, and plan its removal.
- Rebase only your own branches and push with `--force-with-lease`.
- Create release branches only for versions you still maintain.
- Fix on `main` first and backport with `git cherry-pick -x`.
- Tag the tested commit and link it to the build artifact.
