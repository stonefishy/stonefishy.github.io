---
title: AI and LLMs
layout: sheet
technologies: [AI, LLM, RAG, Agents]
area: AI
updated: 2026-12-25
description: Review how large language models work, prompting, RAG, fine-tuning, agents and MCP, evaluation, serving and AI security, with the pairs that are easy to confuse.
---

Why does the same prompt give different answers? When should you reach for RAG instead of fine-tuning? This sheet explains the concepts behind building with large language models, one line each, with links to deeper Handbook entries. It avoids specific model rankings, which change monthly; see the [AI Model Leaderboard](/ai-leaderboard/) for current numbers.

## Machine Learning Basics

| Concept | What it is | Key points |
| --- | --- | --- |
| Supervised learning | Learning from labelled examples. | Classification and regression. |
| Unsupervised learning | Finding structure in unlabelled data. | Clustering, dimensionality reduction. |
| Reinforcement learning | Learning by trial, error and reward. | Used to align LLMs with preferences and to train reasoning. |
| Training vs inference | Adjusting model weights; using a trained model to predict. | Training is expensive and rare; inference happens on every request. |
| Overfitting | The model memorizes training data and fails on new data. | Detect with a held-out validation set. |
| Precision / recall | Share of predicted positives that are right; share of real positives found. | F1 is their harmonic mean. Trade one against the other with the threshold. |
| Neural network | Layers of weighted connections learned with gradient descent and backpropagation. | Deep learning means many layers. |

## How LLMs Work

| Concept | What it is | Key points |
| --- | --- | --- |
| Large language model (LLM) | A neural network trained to predict the next token on vast amounts of text. | Generates text one token at a time. |
| Transformer | The architecture behind modern LLMs, built on self-attention. | Processes all tokens in parallel during training. |
| Self-attention | Each token weighs how relevant every other token is. | Lets the model use context; cost grows with sequence length. |
| Token | A chunk of text the model reads and writes, often part of a word. | Pricing and limits are counted in tokens; roughly 0.75 English words per token. |
| Tokenizer | Splits text into token IDs. | Different models use different tokenizers. |
| Context window | Maximum tokens of input plus output in one request. | Long contexts cost more and models may miss details in the middle. |
| Parameters (weights) | The learned numbers in the network. | More parameters usually means more capability and higher serving cost. |
| Pretraining | Next-token prediction on huge text and code corpora. | Gives broad knowledge with a cutoff date. |
| Instruction tuning | Fine-tuning on instruction-response pairs. | Turns a text predictor into an assistant. |
| RLHF / DPO | Aligning outputs with human preferences. | Reward model plus reinforcement learning, or direct preference optimization. |
| Reasoning models | Models trained to produce intermediate reasoning before answering. | Better at maths, code and planning; slower and more tokens. |
| Multimodal models | Accept or produce images, audio or video as well as text. | |
| Mixture of experts (MoE) | Only some expert sub-networks run for each token. | Large total parameters with lower compute per token. |
| Open-weight vs closed models | Weights you can download and host; models available only through an API. | Trade control and data residency against convenience and frontier capability. |

## Generation Settings

| Setting | What it does | Key points |
| --- | --- | --- |
| Temperature | Scales randomness when sampling the next token. | Low for factual or structured tasks; higher for creative writing. |
| Top-p (nucleus sampling) | Samples only from tokens covering probability mass p. | Usually tune temperature or top-p, not both. |
| Max tokens | Caps output length. | Output tokens usually cost more than input tokens. |
| Stop sequences | Strings that end generation. | |
| Seed | Requests repeatable sampling where supported. | Even at temperature 0, outputs aren't guaranteed identical. |
| Structured output | Constrains output to a JSON schema. | More reliable than asking for JSON in the prompt. |
| Streaming | Returns tokens as they're generated. | Better perceived latency; measure time to first token. |

## Prompting

| Technique | What it is | Key points |
| --- | --- | --- |
| System prompt | Instructions that frame the whole conversation. | Role, rules, tone and output format. |
| Zero-shot | Just the instruction. | Enough for many tasks with capable models. |
| Few-shot | Include worked examples. | Shows format and edge cases; examples can bias outputs. |
| Chain of thought | Ask the model to reason step by step. | Helps non-reasoning models; reasoning models do it internally. |
| Prompt chaining | Split a task into several model calls. | Easier to test and debug each step. |
| Delimiters and structure | Separate instructions from data with tags or headings. | Reduces confusion and some injection risk. |
| Prompt caching | Reuse a long, unchanged prompt prefix. | Put static content first to lower cost and latency. |

See [AI-Assisted Development and Prompting Guidelines](/handbook/best-practices/ai-assisted-development-guidelines/).

## Retrieval-Augmented Generation (RAG)

| Concept | What it is | Key points |
| --- | --- | --- |
| RAG | Retrieve relevant documents and put them in the prompt. | Grounds answers in your data and allows citations. See [RAG](/handbook/glossary/rag/). |
| Embedding | A vector that captures meaning; similar texts have nearby vectors. | Produced by an embedding model; store with the source text. |
| Chunking | Splitting documents into pieces before embedding. | By headings or semantic units with some overlap; chunk size drives quality. |
| Vector database | Stores embeddings for approximate nearest-neighbour search. | HNSW and IVF indexes. See [Vector Database](/handbook/concepts/vector-database/). |
| Similarity metric | Cosine similarity, dot product or Euclidean distance. | Use the metric the embedding model was trained for. |
| Hybrid search | Combines keyword (BM25) and vector search. | Catches exact terms such as product codes that vectors miss. |
| Reranking | A cross-encoder rescores the top results. | Improves precision before filling the context. |
| Query rewriting | Rephrases or expands the user question before retrieval. | Helps vague or conversational questions. |
| Metadata filtering | Restricts search by tenant, date or permissions. | Essential for access control in multi-tenant RAG. |
| GraphRAG | Retrieval over a knowledge graph of entities and relations. | Helps questions that span many documents. |

## Adapting Models

| Approach | What it is | When to use it |
| --- | --- | --- |
| Prompting | Instructions and examples only. | Always start here. |
| RAG | Supplies fresh or private knowledge at query time. | Knowledge that changes or must be cited. |
| Fine-tuning | Further training on your examples. | Consistent style, format or a narrow task; not for adding fast-changing facts. |
| LoRA / QLoRA | Trains small adapter matrices instead of all weights; QLoRA on a quantized base. | Cheap fine-tuning on modest GPUs. |
| Distillation | Trains a small model to imitate a larger one. | Lower cost and latency for a specific task. |

See [RAG vs Fine-Tuning](/handbook/concepts/rag-vs-fine-tuning/).

## Agents and Tools

| Concept | What it is | Key points |
| --- | --- | --- |
| Tool (function) calling | The model returns a structured request to call a function you defined. | Your code runs the tool and sends the result back. |
| AI agent | An LLM in a loop that plans, calls tools, observes results and decides what to do next. | Flexible, but harder to predict and test. |
| Workflow | LLM calls arranged in a fixed, code-defined sequence. | Predictable; prefer it when the steps are known. See [AI Agent vs AI Workflow](/handbook/comparisons/ai-agent-vs-ai-workflow/). |
| ReAct | Alternates reasoning steps with tool actions. | A common agent loop. |
| Memory | Short-term conversation state and long-term stored facts. | Summarize or retrieve; don't send everything every time. |
| Multi-agent systems | Several specialized agents coordinated by an orchestrator. | Useful for parallel or very different subtasks; adds cost and failure modes. |
| Agent harness | The runtime around the model: tools, context, permissions and loop control. | See [Agent Harness](/handbook/concepts/agent-harness/). |
| Model Context Protocol (MCP) | Open protocol for connecting AI applications to tools, resources and prompts through servers. | Write a tool integration once and use it from many clients. See [MCP Architecture](/handbook/concepts/mcp-architecture/). |
| Agent-to-agent protocols | Standards such as A2A for agents to discover and call other agents. | Complement MCP, which connects agents to tools. |
| Skills | Packaged instructions and resources an agent loads when relevant. | See [Skills vs MCP vs Tools](/handbook/comparisons/skills-vs-mcp-vs-tools/). |
| Human in the loop | A person approves risky actions. | Required for irreversible operations such as payments or deletion. |

## Evaluation

| Method | What it measures | Key points |
| --- | --- | --- |
| Golden dataset | Expected outputs for representative inputs. | Run it on every prompt or model change, like regression tests. |
| Exact and programmatic checks | JSON validity, required fields, unit tests on generated code. | Cheap and reliable; use wherever possible. |
| LLM-as-judge | A model grades outputs against a rubric. | Scales well; calibrate it against human ratings. |
| Human evaluation | People rate quality. | The reference, but slow and expensive. |
| RAG metrics | Retrieval precision and recall; answer faithfulness and relevance. | Evaluate retrieval and generation separately. |
| Online metrics | Thumbs up or down, task completion, escalation rate. | Catch problems offline tests miss. |
| Public benchmarks | Standardized tasks for comparing models. | Signal only; test on your own data before choosing. |

## Serving, Cost and Performance

| Concept | What it is | Key points |
| --- | --- | --- |
| Time to first token (TTFT) | Delay before output starts. | Driven by prompt length and queueing. |
| Tokens per second | Output generation speed. | Matters for long answers. |
| KV cache | Stored attention keys and values for tokens already processed. | Makes generation fast; consumes GPU memory with context length. |
| Batching | Serving many requests together on a GPU. | Continuous batching raises throughput. |
| Quantization | Storing weights in fewer bits, such as 8-bit or 4-bit. | Smaller and faster with a small quality cost. |
| Model routing | Sending easy requests to small models and hard ones to large models. | Large cost savings. |
| Semantic caching | Reusing answers to similar questions. | Watch for stale or user-specific answers. |
| Rate limits | Provider limits on requests and tokens per minute. | Retry with backoff; spread load across deployments. |
| Serving engines | Software that hosts models efficiently. | vLLM, TGI, Ollama for local use. |

## Risks and Safety

| Risk | What it is | Mitigation |
| --- | --- | --- |
| Hallucination | Fluent but false output. | Ground with RAG, require citations, check with tools, allow "I don't know". |
| Prompt injection | Untrusted text (web pages, emails, documents) instructs the model. | Treat model output as untrusted, limit tool permissions, require approval for actions, separate data from instructions. |
| Jailbreak | User tricks the model into bypassing its rules. | Input and output guardrails, policy models, monitoring. |
| Data leakage | Sensitive data in prompts, logs or training data. | Redact PII, choose providers with suitable data policies, restrict retrieval by permissions. |
| Excessive agency | An agent has more power than its task needs. | Least privilege, scoped credentials, sandboxes, audit logs. |
| Bias and fairness | Outputs reflect skewed training data. | Diverse evaluation sets and human review. |
| Model and prompt drift | Behaviour changes with provider model updates. | Pin model versions; run evaluations before upgrading. |

The [OWASP Top 10 for LLM Applications](https://genai.owasp.org/llm-top-10/) lists these risks in more detail. See also the [Security cheat sheet](/handbook/cheat-sheets/security/).

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| AI / ML / deep learning / generative AI | Broad field; learning from data; many-layer neural networks; models that create new content. |
| Training / fine-tuning / inference | Building the model; adapting it with more training; using it. |
| RAG / fine-tuning | Adds knowledge at query time; changes the model's behaviour through training. |
| Embedding model / generative model | Turns text into vectors; generates text. |
| Token / word | Model's unit of text; a token is often part of a word. |
| Context window / memory | What fits in one request; what an application stores and brings back across requests. |
| Temperature / top-p | Flattens or sharpens all probabilities; cuts off unlikely tokens. |
| Agent / workflow | Model decides the next step; code decides the next step. |
| Tool calling / MCP | The model requesting a function call; a protocol for exposing tools to many AI applications. |
| MCP / A2A | Agent-to-tool connections; agent-to-agent communication. |
| Prompt injection / jailbreak | Instructions hidden in untrusted data; a user deliberately bypassing safeguards. |
| Hallucination / bias | Made-up facts; systematic skew in outputs. |
| Vector search / keyword search | Matches meaning; matches exact terms. |
| Open-weight / open-source model | Weights are downloadable; weights plus training code and data under an open licence. |
| LoRA / full fine-tuning | Small adapters on a frozen model; updates every weight. |

For tools and libraries, see [AI Tools](/handbook/resources/ai-tools/) and [MCP Servers](/handbook/resources/mcp-servers/).
