---
title: Undo a Git Commit
layout: sheet
area: Development
technologies: [Git]
flow: ['Inspect HEAD', 'Was it shared?', 'Revert or soft reset', 'Check the diff']
updated: 2025-10-30
description: Undo a shared change with revert or reopen a private commit for editing without discarding its files.
---

You just committed a change to the default API URL and noticed it points to `localhost`. If the commit is still on your laptop, you'd probably like to fix the URL and commit again. What if your teammates have already pulled the change?

In that case we'll use `git revert` to undo the change in a new commit. If the commit is private, we can use `git reset --soft` to get the edits back in the staging area. Let's look at what you'll see in each case.

## 1. Check the starting point

First, check which branch you're on and what you committed. We'll assume the change is the latest commit (`HEAD`), it has a parent and it isn't a merge.

```bash
git status --short --branch
git log -2 --oneline
git show --stat HEAD
```

You should see the branch name with no changed files underneath. If you have other edits, save them separately before continuing. Check that `git show` lists the files you expect. Both approaches below affect the whole commit, even if only one line is wrong.

Choose **one** of the next two sections. If you're unsure whether anyone else has the commit, use 2A. Seeing `ahead 1` in `git status` only tells you how your branch compares with its local upstream reference.

{% image /assets/images/handbook/git-revert-vs-soft-reset.svg, width=640px, alt="git revert adds a commit on top of B, while git reset --soft moves main back to A and keeps B's edits staged" %}

Notice which way `main` moves. With revert, it moves forward to a new commit, so anyone who already has B can pull the fix. With a soft reset, it moves back to A. Nothing is lost, but B is no longer on your branch, which is why we only do that when nobody else has it.

## 2A. Reverse a shared commit

If a teammate has already pulled the change, we want them to get the fix with their next pull once we've shared it. Leave the original commit in the history and add one that reverses it:

```bash
git revert --no-edit HEAD
git log -2 --oneline
git diff HEAD~2 HEAD
```

You should see a new `Revert` commit above the original. Why doesn't `git diff HEAD~2 HEAD` show anything? We've gone forward two commits, but the files are back to the way they were before we changed the URL. Run your tests and share the revert through your usual review process.

For an older commit, use its ID instead of `HEAD` in `git revert`. Later edits can conflict, and the empty-diff check above no longer applies. Resolve the conflicts, stage the files and run `git revert --continue`, or run `git revert --abort` to cancel an in-progress revert.

## 2B. Keep a private commit's work staged

If nobody else has the commit and you want to keep editing it, start by giving the original commit a backup branch. Use an unused name and only run the reset if the branch was created successfully.

```bash
git branch backup-before-edit HEAD
git reset --soft HEAD~1
git diff --cached --stat
git status --short
```

Open the file. You'll still see `localhost`. `--soft` moved the current branch back one commit without touching the staging area or your files. That's why `git diff --cached --stat` now shows the files from the commit we just undid. The [visual guide to git reset](/2014/07/07/visual-git-guide-reset-command/) illustrates the difference between reset modes.

If you'd rather start with everything unstaged, run `git reset` with no arguments. Avoid `--hard` here, since it can discard your edits. For a merge commit, first decide which parent you intend to keep instead of following these steps.

Now fix the URL and stage the corrected file again. That's the easy step to miss: until you run `git add`, the staged version can still point to `localhost`. Check `git diff --cached` before you recommit.

[Git: revert](https://git-scm.com/docs/git-revert) · [Git: reset](https://git-scm.com/docs/git-reset)
