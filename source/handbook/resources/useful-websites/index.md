---
title: Useful Websites
layout: sheet
area: Tools
technologies: [Web, HTTP, Browsers]
updated: 2025-05-11
description: A curated list of reference sites for HTTP, browser compatibility, web standards, security and quick lookups, and when to use each one.
---

Some websites answer the same questions over and over: what a status code means, whether a browser supports a feature, what a header is supposed to do, or what a cron expression actually schedules. Knowing which site gives the authoritative answer saves you from piecing it together from old forum threads.

This list covers web platform references, standards and test results, security guidance and two quick lookup tools. Every site here is free, actively maintained and either written by the standards bodies and browser vendors or widely used as a reference by them. For the tools that capture the behavior you'll look up here, see [Developer Tools](/handbook/resources/developer-tools/).

## Web Platform References

### MDN Web Docs

[MDN Web Docs](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference) is Mozilla's documentation for HTTP, HTML, CSS, JavaScript and Web APIs.

**Best for:** your first stop for any web or HTTP question.

**Why I recommend it:** It's accurate, readable and links each page to the relevant specification and browser compatibility data. The HTTP guides explain behavior such as caching and CORS in plain language before you need the spec.

**Start with:** the [HTTP status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status) and [headers](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers) references, then the [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) and [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) guides.

### Can I use

[Can I use](https://caniuse.com/) shows support tables for web platform features across browser versions.

**Best for:** deciding whether you can ship a feature or need a fallback.

**Why I recommend it:** One search gives you per-version support, known issues and usage share, which is exactly what you need to argue for or against a polyfill.

**Start with:** search for a feature you're considering, such as [AVIF](https://caniuse.com/avif), and read the **Known issues** tab as well as the table.

### Baseline

[Baseline](https://web.dev/baseline) is a cross-browser status that marks when a web feature works in all the core browsers.

**Best for:** a quick yes/no on whether a feature is safe to use without checking every browser.

**Why I recommend it:** It has two clear stages: *newly available* when all core browsers support a feature, and *widely available* 30 months later. That gives teams a simple shared rule instead of debating browser lists.

**Start with:** the explanation of how features become Baseline, then look for the Baseline badge on MDN pages.

## Standards and Test Results

### RFC 9110: HTTP Semantics

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) is the IETF standard that defines HTTP methods, status codes, headers and conditional requests.

**Best for:** server and client implementers who need the authoritative rule, not a summary.

**Why I recommend it:** When two sources disagree, this settles it. It's also more readable than its reputation suggests, with numbered sections you can link in a code review.

**Start with:** [Section 15.4.5, 304 Not Modified](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5), then the sections on conditional requests.

### WHATWG Fetch Standard

The [Fetch Standard](https://fetch.spec.whatwg.org/) defines how browsers make requests, including CORS, redirects and credentials.

**Best for:** understanding exactly why a browser blocked a cross-origin request.

**Why I recommend it:** CORS is defined here, not in an RFC. Reading the protocol section explains preflight requests and which response headers the browser checks.

**Start with:** the [CORS protocol](https://fetch.spec.whatwg.org/#http-cors-protocol) section.

### Web Platform Tests

[wpt.fyi](https://wpt.fyi/) shows results from the Web Platform Tests, the shared test suite browser vendors run against web standards.

**Best for:** checking whether a specific behavior, not just a feature, works the same in each browser.

**Why I recommend it:** A support table says a feature exists; a test result shows whether a particular edge case passes. That's useful when two browsers handle the same response differently.

**Start with:** the [fetch test results](https://wpt.fyi/results/fetch), then search for the directory that matches your feature.

## Security

### OWASP Cheat Sheet Series

The [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) is a collection of concise security guides for specific development topics.

**Best for:** checking a design or code review against current security guidance.

**Why I recommend it:** Each sheet is focused on one task, such as preventing SQL injection or securing REST APIs, and gives concrete do's and don'ts rather than general principles. It pairs well with the [REST API Design Guidelines](/handbook/best-practices/rest-api-design-guidelines/).

**Start with:** the [REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and the [SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html).

## Quick Lookups

### regex101

[regex101](https://regex101.com/) is an online regular expression tester with explanations and a debugger.

**Best for:** building and checking a regex before you put it in code.

**Why I recommend it:** You choose the flavor your language uses, and it explains each token as you type. Use made-up sample data: saved or shared expressions are stored on the site. The [Regex Cheat Sheet](/handbook/cheat-sheets/regex/) covers the syntax.

**Start with:** set the **Flavor** to match your language, then open the explanation panel.

### crontab.guru

[crontab.guru](https://crontab.guru/) translates cron expressions into plain English.

**Best for:** checking a schedule before it goes into a crontab, CI pipeline or scheduler.

**Why I recommend it:** Reading the schedule back in plain English catches mistakes like swapping the day-of-month and day-of-week fields. Remember that some schedulers use a different cron dialect or time zone.

**Start with:** paste an expression such as [`0 9 * * 1-5`](https://crontab.guru/#0_9_*_*_1-5) and check that the description says 09:00 on weekdays, Monday through Friday.

## How to Choose

Start with MDN for almost any web question. Go to RFC 9110 or the Fetch Standard when you're implementing the behavior and need the exact rule, and to Can I use, Baseline or wpt.fyi when the question is "does it work in this browser?".

Use the OWASP sheets during design and review, not after an incident. Keep regex101 and crontab.guru for quick checks, and never paste real logs, tokens or customer data into any online tool.
