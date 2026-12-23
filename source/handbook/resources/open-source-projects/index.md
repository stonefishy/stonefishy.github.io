---
title: Open Source Projects
layout: sheet
area: Engineering
technologies: [Git, Python, Go, Rust, JavaScript]
updated: 2025-03-21
description: A curated list of open source projects and collections that are worth reading to learn how real software is designed and tested.
---

Reading a well-maintained codebase teaches things tutorials skip: how a project names things, where it draws module boundaries and what its tests actually protect. The hard part is picking a project you can understand in an afternoon rather than one that needs a week of setup.

This list covers projects in Python, Go, Rust and JavaScript, plus two collections about how software is built. I chose projects with a focused purpose, a readable core, good test coverage and a contribution guide. For each one I've named a file or folder to open first, because starting at `main()` and following every call is the slowest way in.

## Python

### Requests

[Requests](https://github.com/psf/requests) is the widely used Python HTTP client library.

**Best for:** your first serious read of a library you already use.

**Why I recommend it:** The public API is small, and the code behind it is easy to follow. You can explore it without a server: build a `Request`, call `.prepare()` and inspect the URL to see how parameters like `{"tag": ["java", "sql"]}` become `?tag=java&tag=sql`.

**Start with:** `PreparedRequest.prepare_url` in [`src/requests/models.py`](https://github.com/psf/requests/blob/main/src/requests/models.py).

### Flask

[Flask](https://github.com/pallets/flask) is a lightweight Python web framework built on Werkzeug and Jinja.

**Best for:** understanding how a web framework turns a request into a call to your view function.

**Why I recommend it:** The package is a couple of dozen modules, each with a clear job. Reading how Flask manages the application and request contexts explains why `request` works as a global inside a view but fails in a background thread.

**Start with:** `src/flask/ctx.py`, then the request dispatch methods in [`src/flask/app.py`](https://github.com/pallets/flask/blob/main/src/flask/app.py).

## Go

### chi

[chi](https://github.com/go-chi/chi) is a lightweight, composable HTTP router for Go built on the standard `net/http` package.

**Best for:** learning how URL routing works under the hood.

**Why I recommend it:** The core router is about 1,000 lines with no external dependencies, so you can read all of it. The radix tree that matches `/users/{id}` is a classic data structure applied to a problem you meet every day.

**Start with:** `InsertRoute` and `FindRoute` in [`tree.go`](https://github.com/go-chi/chi/blob/master/tree.go).

### Caddy

[Caddy](https://github.com/caddyserver/caddy) is a web server with automatic HTTPS, configured by a Caddyfile or native JSON.

**Best for:** studying how a larger Go project is split into modules and config adapters.

**Why I recommend it:** Caddy converts the friendly Caddyfile into its JSON config, and `caddy adapt` shows you the result. Change one directive, compare the JSON, then find the code that did the translation.

**Start with:** the [`caddyconfig/httpcaddyfile`](https://github.com/caddyserver/caddy/tree/master/caddyconfig/httpcaddyfile) package.

## Rust

### ripgrep

[ripgrep](https://github.com/BurntSushi/ripgrep) is a fast line-oriented search tool written in Rust.

**Best for:** seeing how a performance-focused Rust CLI is organized into reusable crates.

**Why I recommend it:** The project is split into crates with clear responsibilities, and the code is well commented. The `ignore` crate, which decides which files to skip based on `.gitignore` and file types, is useful on its own and easier to read than the regex engine.

**Start with:** the [`crates/ignore`](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) crate and its README.

## JavaScript

### Prettier

[Prettier](https://github.com/prettier/prettier) is an opinionated code formatter for JavaScript, TypeScript, CSS and more.

**Best for:** learning snapshot testing and how a formatter decides where to break lines.

**Why I recommend it:** Its tests are input files with Jest snapshots of the expected output. Change a fixture, run the tests and the diff shows you exactly what the printer did differently.

**Start with:** any folder under [`tests/format`](https://github.com/prettier/prettier/tree/main/tests/format) and its `format.test.js`, as described in the contributing guide.

### Express

[Express](https://github.com/expressjs/express) is a minimal web framework for Node.js.

**Best for:** understanding what happens between `res.json()` and the bytes on the wire.

**Why I recommend it:** The core library is a handful of files. Reading `res.json` and `res.send` shows how headers like `Content-Type` and `ETag` get set, which explains behavior you'd otherwise only see in the Network panel.

**Start with:** [`lib/response.js`](https://github.com/expressjs/express/blob/master/lib/response.js).

## Collections

### The Architecture of Open Source Applications

[The Architecture of Open Source Applications](https://aosabook.org/en/) is a free book series in which project authors explain how their software is designed.

**Best for:** understanding design decisions behind tools you use, without reading all their code.

**Why I recommend it:** The chapters are written by people who built the projects, so they explain the trade-offs, not just the structure. The series also includes *500 Lines or Less*, small programs written to be read.

**Start with:** the Git or nginx chapter in Volume 2.

### Build Your Own X

[Build Your Own X](https://github.com/codecrafters-io/build-your-own-x) is a curated list of tutorials for re-creating technologies such as Git, Docker, databases and interpreters from scratch.

**Best for:** learning by rebuilding a small version of a tool before reading the real one.

**Why I recommend it:** Writing a toy version first gives you the vocabulary for the real codebase. Once you've written a basic Git object store, the real project's layout makes much more sense.

**Start with:** the **Git** section, then read the matching AOSA chapter.

## How to Choose

Pick a project you already use, in a language you can read comfortably. You'll have a question to start from, such as "how does Requests encode a list?", and you'll know when you've found the answer.

Read the tests before the implementation: they tell you which behaviors the maintainers care about. Try one small input change and find the test that explains the result. If you think you've found a bug, keep both inputs and the version you tested, then check the contribution guide and existing issues before you open a new one.
