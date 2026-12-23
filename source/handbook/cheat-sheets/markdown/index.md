---
title: Markdown Syntax
layout: sheet
technologies: [Markdown]
legacy: true
area: Data & Text
updated: 2025-04-06
description: Format text, nest lists, align tables and display literal Markdown examples.
---

How do you show someone how to type **important** in Markdown without making the example bold as well? Wrap `**important**` in backticks. You can use the same trick for commands and links in your README.

## Inline formatting

| Type this | Result |
| --- | --- |
| `**important**` | **important** |
| `*emphasis*` | *emphasis* |
| `~~old~~` | ~~old~~ |
| `` `git status` `` | `git status` |
| `[Hexo](https://hexo.io/)` | [Hexo](https://hexo.io/) |
| `\*literal\*` | \*literal\* |

Use a blank line to start a new paragraph. Two trailing spaces before a newline create a hard break in standard Markdown. Some renderers also turn single newlines into breaks.

## Lists and quotes

```markdown
## Release notes

1. Run the build.
   - Check the output.
   - Preview the page.
2. Publish after approval.

> Keep a copy of the previous version.
```

Notice where the two dashes line up with the `R` in `Run`. That's what puts both checks under step 1. For a checklist on GitHub, try `- [ ] Review` and `- [x] Build`.

## Tables and code

```markdown
| Tool | Count |
| :--- | ----: |
| Git  |     2 |
| SQL  |    10 |
```

The colon on the right aligns the numbers to the right. Tables and strikethrough are extensions, not part of core CommonMark.

What if the example itself contains three backticks? Put four backticks on the lines above and below it. Here's what your reader will see:

````markdown
```javascript
console.log('hello');
```
````

[GitHub Flavored Markdown specification](https://github.github.com/gfm/)
