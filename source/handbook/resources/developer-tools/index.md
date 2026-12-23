---
title: Developer Tools
layout: sheet
area: Tools
technologies: [CLI, HTTP, JSON, Web]
updated: 2025-07-17
description: A curated list of browser, HTTP, JSON, search and terminal tools that speed up everyday debugging, with where to start in each.
---

Most debugging sessions use the same handful of tools: the browser's Network panel to see what was requested, an HTTP client to repeat the request, something to slice the JSON that comes back, and a fast way to find the code involved.

This list covers those everyday jobs. Every tool here is free, works on Linux, macOS and Windows, and does one thing well enough that you'll reach for it daily. I've skipped full IDEs and paid API platforms; they're useful, but they aren't what you open when you just need an answer from a response.

## Browser Debugging

### Chrome DevTools Network Panel

The [Network panel](https://developer.chrome.com/docs/devtools/network/) in Chrome DevTools records every request the page makes, with headers, timing and response bodies.

**Best for:** finding out what the browser actually sent, as opposed to what you think the code sends.

**Why I recommend it:** You can filter by request type, see the **Initiator** that triggered a call and copy any request as a `curl` command. That last feature turns "it fails in the browser" into a command you can rerun and change.

**Start with:** the [Network features reference](https://developer.chrome.com/docs/devtools/network/reference), especially the sections on filtering and copying requests.

## HTTP Clients

### curl

[curl](https://curl.se/docs/manpage.html) is the command-line tool for transferring data over HTTP and many other protocols.

**Best for:** reproducing a request exactly, including headers, method and body, in scripts or CI.

**Why I recommend it:** It's installed almost everywhere, and flags such as `-D -` (print response headers) and `-w` (print timing and status) answer most "what did the server return?" questions. Remember that curl doesn't enforce CORS, so a request that works here can still be blocked in the browser.

**Start with:** the free book [Everything curl](https://everything.curl.dev/), then the man page sections for `-H`, `-D` and `-w`.

### HTTPie

[HTTPie](https://httpie.io/docs/cli) is a command-line HTTP client with a simpler syntax and formatted, colored output.

**Best for:** exploring a JSON API by hand.

**Why I recommend it:** `http POST :8080/api/items title="Rotate logs"` builds the JSON body for you, and responses are readable without piping through another tool. Its [sessions](https://httpie.io/docs/cli/sessions) keep auth headers and cookies between requests.

**Start with:** the **Request items** section of the CLI docs.

## JSON and Text

### jq

[jq](https://jqlang.org/manual/) is a command-line processor for filtering and transforming JSON.

**Best for:** pulling a few fields out of a large API response or log file.

**Why I recommend it:** One expression like `.items | length` or `.items[] | select(.status == "failed")` replaces scrolling through thousands of lines. It also works well in shell scripts and CI steps.

**Start with:** the [jq tutorial](https://jqlang.org/tutorial/), then the practical examples in [Parse JSON with jq](/handbook/recipes/parse-json-with-jq/).

### ripgrep

[ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) is a fast recursive search tool for code and text.

**Best for:** finding every caller of an endpoint, config key or error message in a large repository.

**Why I recommend it:** It respects `.gitignore` by default, so you search your source instead of `node_modules` or build output. Use `-F` for literal strings such as `/api/items?page=` to avoid escaping regex characters.

**Start with:** the README's quick examples, then `rg --help` for `-t` (file type) and `--hidden`.

### fzf

[fzf](https://github.com/junegunn/fzf) is a general-purpose fuzzy finder for the terminal.

**Best for:** quickly picking a file, branch or previous command from a long list.

**Why I recommend it:** Its shell integration replaces <kbd>Ctrl</kbd>+<kbd>R</kbd> history search with a fuzzy, interactive list, and you can pipe any command's output into it to build small pickers.

**Start with:** the [key bindings for the command line](https://github.com/junegunn/fzf#key-bindings-for-command-line) section of the README.

## Git and Python Workflow

### delta

[delta](https://github.com/dandavison/delta) is a syntax-highlighting pager for `git diff`, `git show` and similar output.

**Best for:** reviewing changes in the terminal, including side-by-side diffs.

**Why I recommend it:** Word-level highlighting makes a one-character change in a long line easy to spot, which plain `git diff` output often hides.

**Start with:** [Get started](https://dandavison.github.io/delta/get-started.html) in the delta manual, then [side-by-side view](https://dandavison.github.io/delta/side-by-side-view.html). Pair it with the [Git Cheat Sheet](/handbook/cheat-sheets/git/).

### uv

[uv](https://docs.astral.sh/uv/) is a fast Python package and project manager from Astral.

**Best for:** running Python helper scripts and managing project dependencies without juggling virtual environments by hand.

**Why I recommend it:** `uv run` can execute a single script with its dependencies declared inline, which suits the small debugging scripts that otherwise never get a proper environment. There's a full introduction on this blog: [Supercharge Your Python Project with uv](/2025/04/16/supercharge-your-python-project-with-uv-the-lightning-fast-package-manager/).

**Start with:** the [Running scripts](https://docs.astral.sh/uv/guides/scripts/) guide.

## How to Choose

Match the tool to the question you're asking. "What did the browser request?" is the Network panel. "What does the server return for this exact request?" is curl, or HTTPie when you're exploring by hand. "Which part of this response matters?" is jq, and "where in the code is this handled?" is ripgrep.

If you only install three, pick curl, jq and ripgrep: they cover most API debugging from request to code. Add fzf and delta once you spend enough time in the terminal that small frictions add up. For references on the HTTP behavior these tools reveal, see [Useful Websites](/handbook/resources/useful-websites/).
