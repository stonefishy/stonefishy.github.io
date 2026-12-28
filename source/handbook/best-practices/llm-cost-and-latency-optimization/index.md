---
title: LLM Cost and Latency Optimization
layout: sheet
area: AI
technologies: [LLM, Prompt Caching, Azure OpenAI, Amazon Bedrock, OpenAI API]
updated: 2026-12-28
description: Eight practices for lowering the cost and response time of LLM applications, covering token accounting, prompt size, prompt caching, output limits, model routing, batch processing, rate-limit handling and quality checks.
---

LLM cost and latency optimization is the practice of getting the same answer quality for fewer tokens and less waiting. Providers bill by tokens, and every token adds time. Input tokens are processed before the first word appears, and output tokens are generated one at a time. Most savings come from the same few levers: send fewer tokens, reuse work you have already paid for, pick the smallest model that is good enough, and move non-urgent work off the request path. This guide covers those levers for managed APIs such as Azure OpenAI, Amazon Bedrock and the OpenAI and Anthropic APIs.

Our example is a contract-review assistant for a logistics company. Users upload a supplier contract and ask questions about it. The application builds a long system prompt with company policies, retrieves clauses from a vector index, and asks a large model for a cited answer. Each request costs about $0.09, and users wait six seconds for the first sentence. Finance wants the cost per review cut in half without making answers worse.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Measure tokens and latency per step | Log input, output, cached tokens, time to first token and total time. | You can't optimize a cost you can't see. |
| 2. Send fewer, better tokens | Trim the prompt, retrieve fewer and more relevant chunks, and summarize history. | Input tokens cost money and delay every response. |
| 3. Cache the stable prefix | Put static content first and reuse it through prompt caching. | Cached input is billed at a fraction of the normal rate. |
| 4. Limit output length | Set `max_tokens`, ask for concise formats and use structured output. | Output tokens are the slowest and often the most expensive. |
| 5. Route by difficulty | Try a small model first and escalate only when needed. | Most requests don't need the largest model. |
| 6. Batch what can wait | Send offline jobs through batch APIs. | Batch pricing is typically about half the synchronous rate. |
| 7. Cut latency on the request path | Stream output, run independent calls in parallel and cache answers carefully. | Users perceive speed from the first token. |
| 8. Plan for rate limits and retries | Respect `retry-after` headers, back off with jitter and cap attempts. | Retries that ignore limits make throttling worse. |

## 1. Measure Tokens and Latency Per Step

A single "LLM cost" number hides where the money goes. A request may include retrieval, a rerank call, a classification call and the final answer, and each step has different costs and delays.

✅ **Good:** record for every call the model name, input tokens, cached input tokens, output tokens, time to first token (TTFT), total latency and the request's business unit, such as the cost per contract reviewed. Most providers return these counts in the response `usage` object, so logging them costs nothing extra.

❌ **Bad:** a monthly invoice and an average latency across all endpoints. The team then tunes the prompt, but the real cost was a retry loop in a background job.

Track two derived numbers each week: cost per completed task and P95 latency per step. Treat a jump in either as a bug until proven otherwise.

## 2. Send Fewer, Better Tokens

Every token in the prompt is paid for on every call. Prompts grow over time as developers add "just one more rule" to the system prompt and keep the full chat history.

✅ **Good:** keep the system prompt short and move rarely needed policies into retrieved context. Retrieve the top 5 clauses after reranking instead of the top 20 raw chunks. Summarize older conversation turns and keep the last few verbatim. Remove duplicated instructions, such as the same formatting rule written in three places.

❌ **Bad:** sending the entire 80-page contract and the full chat history with every question, then wondering why a follow-up costs more than the first answer.

Measure the effect with the evaluation set from Rule 5 before and after each trim. A shorter prompt that answers worse is not an optimization.

## 3. Cache the Stable Prefix

Prompt caching lets the provider reuse the computed state for a prefix that is identical to a recent request. Cached tokens are billed at a lower rate and processed faster. The rules differ by provider, but the design principle is the same: the prefix must be exactly the same, so the content that never changes must come first.

| Provider | Typical behavior | What to check |
| --- | --- | --- |
| OpenAI | Automatic for prompts of 1,024 tokens or more, with a discount on cached input. | The cached-token count in `usage`, and the current discount on your model. |
| Anthropic | Opt-in with cache breakpoints. Cache writes cost more than base input and reads cost about 10%. | The 5-minute default lifetime and the optional 1-hour TTL, which costs more to write. |
| Azure OpenAI and Amazon Bedrock | Caching depends on the model and deployment. | The provider's current documentation for your model before you design around it. |

✅ **Good:** the system prompt, policy text and tool definitions come first and never change. The contract text comes next and stays the same for all questions about that document. The user's question comes last. Each contract's first question pays the write cost, and every follow-up reads from the cache.

❌ **Bad:** a timestamp or a random request ID at the top of the system prompt. It makes every prefix unique, so the cache never hits.

Caching only pays off when there is reuse. With Anthropic's pricing, a 5-minute cache write costs 1.25 times the base input price and a read costs 0.1 times. A single read after the write is enough to come out ahead. If a prefix is used only once, caching adds cost.

## 4. Limit Output Length

Output tokens are generated one at a time, so they usually dominate latency, and they are often priced higher than input tokens.

✅ **Good:** set `max_tokens` to a value that fits the task, such as 400 for a short answer with citations. Ask for a fixed format, for example "answer in at most three sentences, then list clause IDs." Use structured output or a JSON schema when the application only needs fields, not prose.

❌ **Bad:** no output limit, and a prompt that asks for "a thorough, detailed analysis" for a yes-or-no question.

Remember that on some platforms `max_tokens` also counts toward the rate limit. Setting it to 4,000 on every call can throttle you even when the answer is 200 tokens long (see Rule 8).

## 5. Route by Difficulty

Not every request needs the most capable model. A small model is faster and cheaper, and it often handles classification, extraction and simple questions well.

✅ **Good:** a small model classifies each question as "lookup," "comparison" or "legal interpretation." Lookups go to the small model. Comparisons and interpretations go to the large model. If the small model returns low confidence or fails a validation check, escalate to the large model once.

❌ **Bad:** the largest model for every request because "it's safer," or a router that sends everything to the small model and quietly lowers answer quality.

Routing is only safe with a quality gate. Build a set of 100 to 200 representative questions with expected answers and cited clauses. Run it on every model and prompt change, and compare accuracy, citation rate and cost. Keep the escalation threshold in configuration, not code, so you can tune it from measurements.

## 6. Batch What Can Wait

Many LLM workloads have no user waiting: nightly summaries, tagging of historical documents and bulk evaluation runs. Providers offer asynchronous batch APIs for these, usually at about half the synchronous price, with completion within a time window such as 24 hours.

✅ **Good:** the nightly job that re-summarizes all contracts uploaded that day goes to the batch API. The job writes results to storage, and the application reads them when users open a contract.

❌ **Bad:** a synchronous loop that calls the API 10,000 times from a cron job, hits rate limits, and then retries the whole batch.

Keep batch and interactive traffic on separate deployments or quotas, so a large job can't starve the users waiting on the screen.

## 7. Cut Latency on the Request Path

Users judge speed by when the first words appear, not by when the full answer ends. Several latency fixes need no new model.

✅ **Good:** stream tokens to the client so the first sentence appears quickly. Run independent steps in parallel, for example retrieval for two sub-questions at once. Cache whole answers only for identical questions, with the document version in the cache key, so an updated contract never returns an old answer.

❌ **Bad:** a semantic cache that matches "What is the termination notice period?" to "What is the payment period?" because the embeddings are close, and returns the wrong clause with confidence.

Semantic caching saves money when questions repeat exactly. Without an exact-match key and a freshness check, it trades cost for wrong answers.

## 8. Plan for Rate Limits and Retries

Rate limits protect the platform, and they are a common cause of slow and failed LLM requests in production. On Azure OpenAI, each deployment has a tokens-per-minute (TPM) limit, and requests-per-minute (RPM) is derived from it. Requests can be throttled over a 1- or 10-second window even when the minute looks quiet. A `429 Too Many Requests` response usually includes a `retry-after` or `retry-after-ms` header.

✅ **Good:** honor the retry header when it is present. Otherwise use exponential backoff with random jitter, and stop after a small number of attempts. Smooth bursts with a client-side token bucket. Spread traffic across deployments or regions when one is saturated. Request more quota when the logs show sustained throttling, not for a single spike.

❌ **Bad:** a retry loop with no delay. Failed attempts can count toward the limit, so the client keeps itself throttled and runs up the bill.

Some 429 responses mean the deployment is temporarily running below its configured limit because the shared backend is busy. A quota increase won't fix that, so check the error message and the limit headers before you ask for more capacity.

## Checklist

- Log input, cached, and output tokens plus TTFT and total latency for every call.
- Remove duplicated and unused instructions from the system prompt.
- Retrieve only the chunks that pass reranking, and summarize old chat turns.
- Place static content first so prompt caching can reuse it.
- Set `max_tokens` for every endpoint and ask for a concise, fixed format.
- Route easy requests to a smaller model, and escalate on low confidence.
- Keep an evaluation set and run it before every prompt or model change.
- Send non-urgent work through the batch API.
- Stream responses and run independent steps in parallel.
- Use exact-match answer caches keyed by document version.
- Honor `retry-after` headers, use jittered backoff and cap retry attempts.
- Review cost per completed task and P95 latency each week.

**Related:** [LLM](/handbook/glossary/llm/), [KV Cache](/handbook/glossary/kv-cache/), [AI and LLM Cheat Sheet](/handbook/cheat-sheets/ai-llm/), [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/), [RAG Q&A System](/handbook/case-studies/rag-qa-system/), [Cloud Cost Optimization](/handbook/best-practices/cloud-cost-optimization/)
