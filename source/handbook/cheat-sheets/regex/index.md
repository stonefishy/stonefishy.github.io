---
title: Regular Expressions
layout: sheet
technologies: [Regex, JavaScript]
legacy: true
area: Data & Text
updated: 2025-09-09
description: Match text, capture named groups and replace values with JavaScript regex.
---

In the log entry `GET /cart 200 42ms`, which number is the response time? Searching for digits alone gives you `200` as well. With `\d+(?=ms)` you can pick out `42` without including the unit.

## Read a pattern

In JavaScript, `/pattern/flags` is a regex literal. The slashes delimit the pattern; they are not part of the match.

| Pattern | Meaning | Example match |
| --- | --- | --- |
| `^cat$` | Entire input, without the multiline flag | `cat` |
| `[A-Z]` | One ASCII capital | `Q` |
| `[^,]+` | One or more non-comma characters | `blue sky` |
| `\d{2,4}` | Two to four ASCII digits | `2026` |
| `\s+` | One or more whitespace characters | A tab and a space |
| `colou?r` | Optional `u` | `color`, `colour` |
| `\.` | Literal dot | `.` |
| `\bcat\b` | Word boundaries | `cat` but not `catch` |
| `\d+(?=ms)` | Digits followed by `ms`, excluding the unit | `42` in `42ms` |

## Extract and replace

Now let's get the request path as well. Give each part of the line a name so you can use `groups.path` without counting parentheses.

```javascript
const line = 'GET /cart 200 42ms';
const request = /^(?<method>[A-Z]+)\s+(?<path>\S+)\s+(?<status>\d{3})\s+(?<ms>\d+)ms$/;
console.log(line.match(request)?.groups?.path); // /cart
console.log(line.replace(/(\d+)ms$/, '$1 ms')); // GET /cart 200 42 ms
console.log('12ms 37ms'.match(/\d+/g)); // ['12', '37']
```

In the replacement, `$1` puts the captured digits back before the space. In the last example, remove `g` and you'll get only the first match. Use `matchAll` with `g` if you also need each match's capture groups.

Other useful flags: `i` ignores case, `m` makes anchors work per line and `s` lets a dot match newlines.

## Greedy vs Lazy Matching

On `"[a] [b]"`, `/\[.*\]/` matches `[a] [b]`, while `/\[.*?\]/` stops at `[a]`. If the closing delimiter cannot occur in a value, `/\[[^\]]*\]/g` returns both bracketed values with `match`.

[MDN regular expressions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions)
