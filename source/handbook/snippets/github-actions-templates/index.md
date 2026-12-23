---
title: GitHub Actions Templates
layout: sheet
area: Development
technologies: [GitHub Actions, Node.js, npm]
language: YAML
flow: ['Pull request', 'Node.js 22 runner', 'Dependencies from package-lock.json', 'npm test result']
updated: 2025-06-25
description: Run a locked npm test job on pull requests and expand it to a Node.js version matrix.
---

These two GitHub Actions workflows run an npm package's tests on every pull request, first on Node.js 22 and then on a Node.js 22 and 24 matrix. They answer a common review question: the tests pass on the contributor's machine, but do they pass on every runtime you support?

## Test Workflow on Node.js 22

First, run `npm ci` followed by `npm test` in a clean checkout. The `test` script in `package.json` must finish on its own; if it starts a file watcher, the job will wait forever.

With Actions enabled and both `package.json` and `package-lock.json` committed at the repository root, add `.github/workflows/test.yml`:

```yaml
name: Node tests
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: '22'
          cache: npm
      - run: npm ci
      - run: npm test
```

## Version Matrix for Node.js 22 and 24

To test both versions, replace just the `jobs` section below `permissions`. GitHub creates one job for each value of `matrix.node` and passes that value to `setup-node`.

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        node: ['22', '24']
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm test
```

## Run It

Open a pull request and look for **Node tests** under **Checks**. The workflow also runs on pushes to `main`. After you add the matrix and push to the pull request branch, **Actions** shows two jobs, one per Node.js version. Both must pass for the workflow to succeed.

## How It Works

- **`npm ci` and the lockfile.** `npm ci` installs exactly what `package-lock.json` specifies and fails if it doesn't match `package.json`. A failure at this step usually means the contributor updated `package.json` without the lockfile.
- **`cache: npm`.** The cache saves npm downloads between runs. We still need `npm ci` to install the dependencies into `node_modules` on the runner.
- **`fail-fast: false`.** The Node.js 24 job keeps running even if the Node.js 22 job fails. If only one job fails, compare the same step in both: an installation failure points to dependencies, while a test failure on one version gives you a specific test to reproduce on that runtime.
- **Security.** Keep `pull_request` for contributed code. Don't switch to `pull_request_target` to expose secrets to it. `persist-credentials: false` keeps the token out of the checked-out repository. If your repository requires immutable action versions, replace the major tags with verified full commit SHAs.

[GitHub Docs: Matrix strategies](https://docs.github.com/en/actions/using-jobs/using-a-matrix-for-your-jobs) · [npm ci](https://docs.npmjs.com/cli/v10/commands/npm-ci)
