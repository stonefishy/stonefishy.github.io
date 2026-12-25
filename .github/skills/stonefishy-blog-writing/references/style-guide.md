# Blog writing style

## Voice reference

Use these two posts as the primary examples of the author's preferred English:

- [Exploring GPT-6.3 Astra](../../../../source/_posts/2026-12-16-exploring-gpt-6-3-astra.md)
  for feature tours. Notice how a disappearing success message introduces video
  understanding, then a CSV export request ties together coding, layout,
  performance testing and requirements.
- [Deploying Logto Server on AWS](../../../../source/_posts/2026-12-05-deploying-logto-server-on-aws.md)
  for hands-on tutorials. Notice how a shared sign-in scenario drives the whole
  walkthrough, how the reader's likely doubts are raised and answered right
  away, and how later steps point back to settings configured earlier.

Borrow the way the examples develop, not the topic or the exact sentences.

## Reference set

These are the ten most recent posts by front matter `date` when this guide was
created, spanning September 12, 2025 through January 18, 2026. Treat this as a
style baseline, not a source of current technical truth. If asked to refresh
the style, reselect posts by publication date rather than filesystem timestamps.

Paths below are relative to this reference file.

| Date | Source post | Useful style evidence |
| --- | --- | --- |
| 2026-01-18 | [International LLM comparison](../../../../source/_posts/2026-01-18-A-Comparative-Analysis-of-International-AI-Large-Language-Models.md) | Parallel per-model sections, strengths/limitations, and a final decision table. Use the comparative organization, not unverified model statistics. |
| 2025-12-30 | [Azure Policy compliance](../../../../source/_posts/2025-12-30-Using-Azure-Policy-Evaluate-the-Resource-Compliance.md) | An operational question leads into plain-language building blocks, a Portal walkthrough, CLI examples, and evaluation caveats. |
| 2025-12-06 | [Java 21 features](../../../../source/_posts/2025-12-06-Exploring-Java-21-New-Features.md) | A scoped feature list followed by small code examples and explanations of the syntax and practical benefit. |
| 2025-11-18 | [Airbyte integration](../../../../source/_posts/2025-11-18-A-Universe-Data-Integration-Tool-Airbyte.md) | Tool introduction, local setup, a concrete source-to-destination workflow, and screenshots that show the result. |
| 2025-11-05 | [PDF to Markdown methods](../../../../source/_posts/2025-11-05-Several-Ways-to-Extracting-PDF-content-to-Markdown-for-LLM-RAG.md) | Tool-by-tool features, installation, minimal usage, and links to upstream documentation. |
| 2025-10-20 | [Git large-file error](../../../../source/_posts/2025-10-20-Handling-Large-Files-in-Git-Solving-the-File-Size-Limit-Error.md) | Exact error first, explanation of the cause, a fix and an alternative, then prevention and warnings. |
| 2025-09-30 | [Playwright MCP testing](../../../../source/_posts/2025-09-30-automating-testing-with-playwright-MCP-ai-browser-control.md) | Concept and architecture before configuration; demos pair natural-language scenarios with results and screenshots. |
| 2025-09-28 | [Jira developer agent](../../../../source/_posts/2025-09-28-A-jira-ticket-developer-Agent-base-on-Github-Copilot-Custom-Chat-Mode.md) | Motivation, explained workflow stages, configuration snippets, and screenshots beside the relevant stages. |
| 2025-09-25 | [Simulator MCP server](../../../../source/_posts/2025-09-25-Building-an-MCP-Server-for-Automated-Diagnosis-Simulator-Management.md) | A concrete operational problem leads to architecture, implementation pieces, running instructions, and client demos. |
| 2025-09-12 | [Jira-assisted coding](../../../../source/_posts/2025-09-12-Auto-Coding-by-follow-Jira-ticket-requirements.md) | A short motivation, essential configuration, then a prompt-to-result walkthrough with annotated screenshots. |

## Voice and pacing

- Start close to the reader's work. A question works when the next sentence
  makes the problem concrete. An error message or a small task can work just
  as well. Skip broad claims about how quickly technology is changing.
- When the post grows out of work the author has actually done, say so in one
  or two sentences at the very start, before the reader scenario: what we've
  been working on recently, and that this post sums up what we learned. Phrase
  it freshly for each post rather than reusing a fixed line, and keep it
  sanitized: no project, customer or internal system names. Add it only when the
  user supplies that context; never invent the experience.
- Address a developer as a peer: explain what a tool does, why it is useful,
  and how to try it. Expand unfamiliar acronyms when first needed.
- Prefer short paragraphs around substantive examples. Use lists for features,
  prerequisites, or takeaways; use prose to explain relationships and trade-offs.
- Use contractions and everyday verbs: "you'll see", "try", "check", "add".
  Use "Let's take a look at..." to introduce a result, "For example, let's
  say..." to set up a situation, or "This comes in handy when..." to explain
  a benefit. If the connection is obvious, go straight to the next point.
  Don't repeat these phrases mechanically or require a question in every section.
- Anticipate the reader's doubt and answer it immediately: "You may be
  wondering why we need an internet gateway when the ALB is internal." or a
  direct question such as "Does `desired_count=2` mean you'll always have one
  task in each zone?" followed by the answer in the next sentence.
- Point back to earlier steps instead of re-explaining them: "Remember the two
  URLs we configured earlier?" or "There's the `204` we added to the health check."
- Flag easy-to-miss details plainly: "One detail that's easy to miss is...",
  "There's one more setting to check.", "Notice that..." or "You'll notice
  that...". Use "Now imagine..." to set up a problem before the fix.
- Prefer a heading like **Frontend Design** to **Frontend Design: Unlocking
  Seamless Experiences Across Devices**. Give the space to the example instead.
- Use backticks for identifiers and commands. Use bold mainly for UI labels the
  reader clicks or selects, such as **Sign in** or **HTTPS only**, and for
  labeled list points; otherwise use it sparingly. Treat occasional emoji and theme callouts as optional,
  not a defining house style.
- Personal discovery and team scenarios appear in several posts. Reproduce
  that perspective only with supplied facts; otherwise address the reader or
  describe an explicitly hypothetical scenario.

## Wording in practice

**Opening**

Avoid: "In today's rapidly evolving AI landscape, multimodal capabilities are
revolutionizing the debugging experience."

Prefer: "Have you ever tried to report a UI issue with a screenshot? By the
time you press Print Screen, the error message is gone."

**Context from recent work** (only when supplied)

Avoid: "At Acme, our team spent three sprints migrating the billing service..."
or the same stock sentence in every post.

Prefer one short, sanitized lead-in that fits the topic, for example: "Recently,
we've been adding Logto sign-in to an MCP server, and a few details tripped us
up. This post collects what we learned." Another post might say: "We moved a
few scheduled jobs to virtual threads last month. Here's what changed and what
didn't." Then continue with the reader's problem.

**Explaining a capability**

Avoid: "The model seamlessly leverages context to deliver accurate results."

Prefer: "You have 20 invoices on the current page and 85 matching your filter.
Click **Export all**. How many rows should you get?" Then point to the ticket
comment that settles the question and explain why the answer is 85.

**Closing**

Avoid recapping every heading or predicting the future. Return to the opening
problem with one useful next step: "Next time the message disappears, record
the screen and compare the timestamp with the API response in the Network tab."

## Structures to borrow, not templates to enforce

| Article type | Natural progression | Start with these references |
| --- | --- | --- |
| Hands-on tutorial | Problem and scope; essential concepts/prerequisites; setup; one end-to-end example; result and caveats; summary. | Logto on AWS, Azure Policy, Airbyte, simulator MCP |
| Feature tour | What changed; how the changes affect familiar tasks; a short demo or comparison where useful; practical takeaway. | GPT-6.3 Astra, Java 21 |
| Tool comparison | Reader's decision; consistent criteria; per-option strengths, limitations, and usage where relevant; recommendation or table. | LLM comparison, PDF conversion |
| Troubleshooting | Symptom/error; cause; appropriate fix; alternatives and risks; prevention. | Git large-file error |
| AI workflow demonstration | Repetitive task; components and configuration; example prompt; explained actions and observed result; limitations. | Playwright MCP, Jira agent, Jira-assisted coding |

Number headings when the sequence or feature list benefits; use descriptive,
unnumbered headings otherwise. There is no common mandatory word count or
section count: the Git fix is much shorter than the MCP implementation post.

## Examples and visual evidence

Place a short explanation before code or configuration, then explain important
fields, expected behavior, or a verification step afterward. Give enough context
to adapt the example without copying an entire unrelated implementation.

Use screenshots for meaningful UI transitions or results, not decoration.
The Airbyte and Azure posts show this pattern well. Explain what the reader
should notice instead of relying on the image alone.

Close with the useful takeaway. A compact list works for a fix or feature tour;
a decision table helps a comparison. Avoid adding several repetitive conclusion
sections merely because some longer posts have them.

## Featured posts

Mark a post with `featured: true` and an optional short `featuredTitle` only
when the user asks. The homepage shows three featured cards, and each card's
icon comes from the post's topic (`art` in `themes/hexo-theme-bamboo/_config.yml`),
so posts in the same topic share an icon.

**The three homepage cards must always show different icons.** The
`home_featured_posts` helper enforces this: it takes the newest featured post
for each topic icon and skips older ones whose icon is already shown. When you
feature a new post:

- Check that the featured posts still cover at least three different topics;
  otherwise the homepage shows fewer than three cards. Ask the user which post
  from another topic to feature rather than choosing one yourself.
- Expect a new featured post to replace the older card of the same topic, not
  the oldest card overall. Preview the homepage to confirm the three cards and
  their icons.
- Leave older posts marked `featured: true`; they remain listed at `/featured/`.

## Handbook entries

The Handbook (`source/handbook/<section>/<slug>/index.md`) uses the same voice
as the blog, but each section serves a different reading purpose. Do not apply
one structure to every section. Above all, **the content must cover what the
title promises**: an entry called "REST API Design Guidelines" needs several
guidelines, not one endpoint walk-through.

### Rules for every section

- Lead with orientation. In definition-type sections (Concepts, Glossary,
  Comparisons, Best Practices, Resources), the reader learns *what the subject
  is* before any scenario. A scenario illustrates a definition; it never
  replaces it.
- Use noun or short-phrase headings that make sense in the **On this page**
  outline, such as `How It Works` or `3. Return Meaningful Status Codes`. Avoid
  question headings like "Who can reserve the lamp?".
- Let the topic decide the length. A large idea such as DDD needs 800 words or
  more; a glossary term needs 200–400.
- Vary the example domains across entries. Don't default to online orders,
  desk lamps or the customers Ada, Ben and Cy. Pick a domain that suits the
  concept: a library, clinic appointments, a ride-hailing app, a CI pipeline.
- Keep the developer-to-developer voice: "you", "we", "Let's take a look", short
  paragraphs, recommendations backed by reasons. Never invent personal
  experience.
- Use a diagram where structure or flow matters, and explain in the text what
  the reader should notice. Set `diagramSection` in front matter to the exact
  heading text that should host the front-matter diagram (for example
  `diagramSection: How It Works`); otherwise it appears after the introduction.
  Add further figures as SVG files under `source/assets/images/handbook/` with
  the Hexo `image` tag.
- Link related Handbook entries and existing blog posts after checking the route.

### Structure by section

| Section | Purpose | Structure | Length |
| --- | --- | --- | --- |
| Concepts | Understand an idea | Short introduction → `Key Points` (3–5 bullets) → `What Is X?` (direct definition, origin, problem it solves) → `Why Do We Need It?` → `How It Works` (core parts with a diagram) → `Example` (complete, runnable where possible, with results) → `When to Use It` (fit, misfit, pitfalls) → `Summary` → a `**Related:**` line of Handbook links | 800–1500 words |
| Glossary | Look up a term | Opening sentence with the bold full name and a one-sentence definition → 2–3 paragraphs on the core idea → one short example → `Related` links | 200–400 words |
| Comparisons | Choose between options | Introduction → `Key Points` (3–5 bullets) → `What Is A?` / `What Is B?` (one paragraph each) → `Key Differences` (table across consistent dimensions such as model, performance, ecosystem and operations) → `A Practical Scenario` (the same requirement solved with each option) → `Which One Should You Choose?` (decision diagram and recommendation) → `**Related:**` line | 800–1300 words |
| Best Practices | Apply a set of rules | Introduction stating scope and the running example → `Quick Reference` table (Rule, In short, Why) → numbered principles (`## 1. Use Nouns for Resources`), each with the reason and a ✅ Good / ❌ Bad example → final `## Checklist` with plain `-` bullets (rendered as checkboxes) | 900–1500 words |
| Resources | Pick something to read or use | Introduction with selection criteria → category headings → `### Item name` entries giving what it is, **Best for**, **Why I recommend it** and **Start with**; 6–12 items with primary links → `How to Choose` | 700–1200 words |
| Cheat Sheets | Review a topic quickly | One or two sentences of context → concept tables (Concept, What it is, Key points) grouped by area, with commands where the topic is a tool → `Commonly Confused` table | As long as the topic needs; one line per row |
| Case Studies | Design a whole system | Interview-style prompt → `Key Points` → `Requirements` (functional, non-functional) → `Capacity Estimates` → `API and Data Model` → `High-Level Design` (architecture SVG) → `Deep Dives` → `Scaling and Reliability` → `Trade-offs and Alternatives` table → `**Related:**` line | 1500–2200 words |
| Troubleshooting (folder `recipes`) | Diagnose a production problem | The symptom → `Key Points` → `Quick Triage` table → numbered investigation steps with commands and what to look for → `Common Causes and Fixes` table → `Verify the Fix` → `Prevent It Next Time` → `**Related:**` line | 700–1100 words |

For a large idea that is also a glossary term (DDD, CQRS, RAG, MCP), write the
full explanation under Concepts and keep the Glossary entry short, linking to it.

### Front matter

Every entry uses `layout: sheet` with `title`, `area`, an inline
`technologies` array, `updated` and a one-sentence `description` that states
what the reader will learn. Section-specific fields drive the theme:

| Field | Used by | Effect |
| --- | --- | --- |
| `diagram`, `diagramAlt` | Concepts | Inline SVG drawn by `layout/_partial/concept.ejs`, also shown on the card |
| `flow` | Troubleshooting, optional elsewhere | Numbered flowchart of 3–5 short, specific steps |
| `choices`, `criteria` | Comparisons | Decision diagram pairing each requirement with an option |
| `diagramSection` | Any | Heading text under which the front-matter diagram appears |
| `expansion` | Glossary | Full name shown under the acronym |
| `pinned` | Any | Lists the entry before the alphabetical entries in its section; a number such as `1` or `2` sets the order among pinned entries |

## Style evidence is not a correctness rule

The sample posts vary in grammar, heading depth, code-fence labels, metadata,
and promotional tone. Preserve the practical, approachable core while writing
clean English. Follow the shared agent guide where older formatting differs,
including its excerpt marker, required metadata, and image conventions.

Treat historical prices, benchmarks, product capabilities, preview features,
and configuration formats as claims to recheck. Do not copy questionable code,
insecure defaults, unsupported benefits, private-service details, or claimed
measurements into a new post just to imitate an example. This guide records
writing patterns; it does not authorize the operations described in those posts.
