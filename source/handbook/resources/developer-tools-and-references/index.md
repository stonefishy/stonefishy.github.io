---
title: Developer Tools and References
layout: sheet
area: Tools
technologies: [CLI, HTTP, JSON, Web, Security]
updated: 2026-12-25
description: A curated set of everyday debugging tools, authoritative web and security references, quick lookup sites and codebases worth reading, with where to start in each.
---

Most debugging sessions follow the same path: see what the browser requested, repeat the request from a terminal, slice the response, find the code that produced it, and check the rule you think was broken. This entry collects one good tool or reference for each step, plus two resources for learning how real software is built.

Every item is free, works on Linux, macOS and Windows (or in the browser), and was actively maintained in December 2026. References are written by the standards bodies, browser vendors or security projects that own the topic. I left out full IDEs and paid API platforms, and dropped HTTPie from an earlier version of this list because its CLI repository has had no commits since December 2024.

## Request and Response Debugging

### Browser Network Panel

Every browser's DevTools has a network panel; Firefox's [Network Monitor](https://source.firefox.dev/docs/devtools-user/network_monitor/) is documented in detail, and Chrome and Edge have an equivalent Network panel.

**Best for:** finding out what the browser actually sent, as opposed to what you think the code sends.

**Why I recommend it:** You can filter requests, inspect headers and timing, and use **Copy as cURL** to turn "it fails in the browser" into a command you can rerun and change.

**Start with:** the [request list](https://source.firefox.dev/docs/devtools-user/network_monitor/request_list/) page, section **Copy as cURL**.

### curl

[curl](https://curl.se/docs/manpage.html) transfers data over HTTP and many other protocols from the command line.

**Best for:** reproducing a request exactly, including method, headers and body, in scripts or CI.

**Why I recommend it:** It's installed almost everywhere, and `-D -` (print response headers) and `-w` (print status and timing) answer most "what did the server return?" questions. Remember that curl doesn't enforce CORS, so a request that works here can still fail in a browser.

**Start with:** the free book [Everything curl](https://everything.curl.dev/), then the man page entries for `-H`, `-D` and `-w`.

### jq

[jq](https://jqlang.org/manual/) filters and transforms JSON on the command line.

**Best for:** pulling a few fields out of a large API response or log file.

**Why I recommend it:** One expression such as `.jobs[] | select(.state == "failed") | .id` replaces scrolling through thousands of lines, and it works well inside CI steps.

**Start with:** the [tutorial](https://jqlang.org/tutorial/), then the manual's **Basic filters**.

## Code and Terminal Workflow

### ripgrep

[ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) is a fast recursive search tool for code and text.

**Best for:** finding every place an endpoint, config key or error message appears in a large repository.

**Why I recommend it:** It respects `.gitignore` by default, so you search source code rather than `node_modules` or build output. Use `-F` for literal strings like `/v2/invoices?status=` to skip regex escaping.

**Start with:** the README's quick examples, then `rg --help` for `-t` (file type) and `--hidden`.

### delta

[delta](https://github.com/dandavison/delta) is a syntax-highlighting pager for `git diff`, `git show` and similar output.

**Best for:** reviewing changes in the terminal, including side by side.

**Why I recommend it:** Word-level highlighting makes a one-character change in a long line easy to spot, which plain `git diff` often hides.

**Start with:** [Get started](https://dandavison.github.io/delta/get-started.html), then [side-by-side view](https://dandavison.github.io/delta/side-by-side-view.html).

### uv

[uv](https://docs.astral.sh/uv/) is Astral's fast Python package and project manager.

**Best for:** running helper scripts and managing dependencies without juggling virtual environments by hand.

**Why I recommend it:** `uv run` executes a single script with its dependencies declared inline and manages the environment for you, which suits the small debugging scripts that otherwise never get one.

**Start with:** the [Running scripts](https://docs.astral.sh/uv/guides/scripts/) guide.

## Web and HTTP References

### MDN Web Docs

[MDN Web Docs](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference) is Mozilla's documentation for HTTP, HTML, CSS, JavaScript and Web APIs.

**Best for:** the first stop for almost any web or HTTP question.

**Why I recommend it:** Pages are accurate, readable and link to the relevant specification and browser compatibility data. The guides explain caching and CORS in plain language before you need the spec.

**Start with:** the [status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status) and [headers](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers) references, then the [caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) and [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) guides.

### Can I use

[Can I use](https://caniuse.com/) shows support tables for web platform features across browser versions.

**Best for:** deciding whether you can ship a feature or need a fallback.

**Why I recommend it:** One search gives per-version support, known issues and usage share, which is what you need to argue for or against a polyfill.

**Start with:** a feature you're considering, such as [AVIF](https://caniuse.com/avif), including the **Known issues** tab.

### RFC 9110: HTTP Semantics

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) is the IETF standard for HTTP methods, status codes, headers and conditional requests.

**Best for:** implementers who need the authoritative rule rather than a summary.

**Why I recommend it:** When two sources disagree, this settles it, and its numbered sections are easy to cite in a code review. For browser-only behavior such as CORS, the [Fetch Standard](https://fetch.spec.whatwg.org/#http-cors-protocol) is the equivalent source.

**Start with:** [Section 15.4.5, 304 Not Modified](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5), then the conditional request sections.

### OWASP Cheat Sheet Series

The [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) is a collection of short security guides on specific development topics.

**Best for:** checking a design or code review against current security guidance.

**Why I recommend it:** Each sheet covers one task with concrete do's and don'ts. It pairs well with [API Security](/handbook/best-practices/api-security/).

**Start with:** the [REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [SQL Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html) sheets.

## Quick Lookups

### regex101

[regex101](https://regex101.com/) is an online regular expression tester with explanations and a debugger.

**Best for:** building and checking a regex before it goes into code.

**Why I recommend it:** You pick your language's flavor and it explains each token as you type. Use made-up sample data: saved expressions are stored on the site.

**Start with:** set **Flavor** to your language, then open the explanation panel.

### crontab.guru

[crontab.guru](https://crontab.guru/) translates cron expressions into plain English.

**Best for:** checking a schedule before it goes into a crontab, CI pipeline or scheduler.

**Why I recommend it:** Reading the schedule back catches mistakes such as swapping day-of-month and day-of-week. Some schedulers use a different dialect or time zone, so check yours too.

**Start with:** [`0 9 * * 1-5`](https://crontab.guru/#0_9_*_*_1-5), which should read as 09:00 Monday through Friday.

## Learning from Real Code

### The Architecture of Open Source Applications

[The Architecture of Open Source Applications](https://aosabook.org/en/) is a free book series in which project authors explain how their software is structured and why.

**Best for:** understanding design decisions behind tools you use without reading all their code.

**Why I recommend it:** The chapters are written by the people who built the projects, so they explain trade-offs, not just structure. The series also includes *500 Lines or Less*, small programs written to be read.

**Start with:** the Git or nginx chapter in Volume 2.

### Build Your Own X

[Build Your Own X](https://github.com/codecrafters-io/build-your-own-x) is a curated list of tutorials for re-creating Git, Docker, databases, interpreters and other tools from scratch.

**Best for:** learning by building a small version of a tool before reading the real one.

**Why I recommend it:** A toy version gives you the vocabulary for the real codebase. After writing a basic Git object store, Git's own layout makes far more sense.

**Start with:** the **Git** section, then the matching AOSA chapter.

## How to Choose

Match the tool to the question. "What did the browser request?" is the network panel. "What does the server return for this exact request?" is curl. "Which part of this response matters?" is jq, and "where is this handled?" is ripgrep. When you need the rule behind the behavior, go to MDN first, then RFC 9110 or the Fetch Standard.

If you install only three things, pick curl, jq and ripgrep. Use OWASP during design and review rather than after an incident, and never paste real logs, tokens or customer data into an online tool. For quick command reminders, see the [Networking](/handbook/cheat-sheets/networking/) and [Security](/handbook/cheat-sheets/security/) cheat sheets.
