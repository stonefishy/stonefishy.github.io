---
title: Git
layout: sheet
technologies: [Git]
legacy: true
area: Development
updated: 2025-04-28
description: Stage selected changes, compare branches and undo a mistake without losing edits.
---

You've updated the setup instructions in `README.md` and fixed a typo further down the same file. How do you commit just the setup changes?

## Staged and Unstaged Changes

<div class="git-flow" role="img" aria-label="git add copies changes from the working tree to the index. git commit records the index in history.">
  <strong>Working tree</strong> <b>git add &rarr;</b> <strong>Index</strong> <b>git commit &rarr;</b> <strong>History</strong>
</div>

| Command | What it shows |
| --- | --- |
| `git status -sb` | Branch, staged and unstaged paths |
| `git diff` | Working tree vs index, excluding untracked files |
| `git diff --cached` | Index vs last commit |
| `git log --oneline --graph --decorate -15` | Recent history and branch tips |
| `git show HEAD --stat` | Files touched by the latest commit |

Start with an empty staging area. Run `git add -p`, press `y` for the setup changes and `n` for the typo. If Git groups them together, try `s` to split the hunk.

```bash
git switch -c docs/setup
git add -p
git diff --cached
git diff
git commit -m "Clarify setup steps"
```

Before you commit, you should see the setup changes in `git diff --cached` and the typo in `git diff`. That's why the same file can appear as both staged and unstaged. The [visual guide to git diff](/2014/05/20/visual-git-guide-diff-command/) shows which versions you're comparing.

## Compare and recover

| Task | Command |
| --- | --- |
| Refresh remote references | `git fetch origin` |
| Preview changes since the common ancestor | `git diff origin/main...HEAD` |
| List commits unique to this branch | `git log --oneline origin/main..HEAD` |
| Unstage a file but keep the edits | `git restore --staged README.md` |
| Return to the previous branch | `git switch -` |
| Undo a published non-merge commit with a new commit | `git revert HEAD` |
| Find an earlier local branch tip | `git reflog -10` |

Use `git branch rescue <commit>` to keep a recovered commit reachable. Unlike `restore --staged`, `git restore README.md` discards unstaged edits.

[Git command reference](https://git-scm.com/docs)
