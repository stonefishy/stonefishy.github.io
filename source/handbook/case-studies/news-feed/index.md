---
title: Design a News Feed
layout: sheet
area: Distributed Systems
technologies: [System Design, Redis, Kafka, Distributed Systems]
updated: 2026-12-25
description: Design a social news feed, covering fan-out on write, on read and the hybrid for high-follower accounts, a per-user feed cache, a high-level ranking pipeline, cursor pagination, media delivery through object storage and a CDN, and realistic consistency expectations.
---

"Design the home feed of a social app. Users follow other users and see their posts, newest or most relevant first. Some accounts have millions of followers. The feed should load fast." That's the prompt. Posting is cheap and reading is easy for one user; the difficulty is the multiplication in between. A post must reach every follower's feed, and a feed must collect posts from everyone the reader follows, for hundreds of millions of people.

We'll cover requirements and estimates, the API and data model, the architecture, then deep dives into fan-out, the feed cache, ranking and pagination, and finish with consistency, scaling and trade-offs.

## Key Points

- Fan out on write for ordinary accounts, so reading a feed is one cache lookup; fan out on read for accounts with very many followers, and merge both at read time.
- Keep a bounded list of post IDs per active user in Redis, not whole posts; hydrate post content from a separate post cache.
- Rank in stages: gather a few hundred candidates, score them with a lightweight model, apply filters and diversity rules, then cache the ranked page.
- Paginate with opaque cursors over a snapshot of the ranked list, never with offsets.
- Upload media straight to object storage and serve it through a CDN; posts only carry references.
- Promise read-your-own-writes for the author and eventual consistency, within seconds, for followers.

## Requirements

### Functional

- Publish a post with text and up to four images or a short video.
- Follow and unfollow accounts.
- Show a home feed of posts from followed accounts, ranked by relevance, with a chronological option.
- Scroll through older items without duplicates or gaps.

### Non-Functional

- Feed loads at p99 under 300 ms server-side.
- High availability for reading: a stale feed is better than an error.
- New posts appear in followers' feeds within a few seconds in the common case.
- Handle accounts with tens of millions of followers.

**Out of scope:** comments, likes and their counters (we assume a separate service provides counts), ads, recommendations from accounts you don't follow, and notifications.

## Capacity Estimates

All numbers are assumptions.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Feed reads | 200 million DAU × 10 feed loads/day = 2 billion ÷ 86,400 | ~23,000/s, ~70,000/s at peak |
| Posts | 10% of DAU post once a day = 20 million ÷ 86,400 | ~230/s, ~700/s at peak |
| Fan-out writes | 20 million posts × 200 average followers | 4 billion feed inserts/day, ~46,000/s |
| Feed cache | 500 entries × 16 bytes (post ID + score) × 200 million users | ~1.6 TB of Redis before replication |
| Post metadata | 20 million × 1 KB × 365 | ~7 TB/year |
| Media | 20% of posts × 500 KB image | ~2 TB/day into object storage |

Fan-out writes outnumber posts by 200 to 1, and the average hides the problem: one post from an account with 30 million followers is 30 million inserts on its own.

## API and Data Model

```http
POST /v1/media/uploads          -> {"uploadUrl": "<pre-signed URL>", "mediaId": "m_51"}
POST /v1/posts                  {"text": "Sunrise over the harbour", "mediaIds": ["m_51"]}
GET  /v1/feed?limit=20
GET  /v1/feed?limit=20&cursor=eyJzbmFwIjoiZjlhMiIsInBvcyI6MjB9
POST /v1/users/{id}/follow
```

```json
{"items": [{"postId": "1870331558820311040", "author": {"id": "u_9", "name": "Harbour Ferries"},
            "text": "Sunrise over the harbour",
            "media": [{"url": "https://cdn.example.com/m/m_51_1080.jpg", "width": 1080}],
            "createdAt": "2026-12-25T06:41:00Z"}],
 "nextCursor": "eyJzbmFwIjoiZjlhMiIsInBvcyI6NDB9"}
```

| Data | Store | Key | Columns |
| --- | --- | --- | --- |
| Posts | Sharded SQL or wide-column store | `post_id` (Snowflake-style, time-sortable) | `author_id`, text, media refs, `created_at`, `deleted` |
| Posts by author | Same store | `(author_id, post_id DESC)` | for profile pages and fan-out on read |
| Follows | Graph or sharded SQL | `(follower_id, followee_id)` and the reverse | `created_at` |
| Feed cache | Redis sorted set | `feed:{user_id}` | member `post_id`, score `created_at`; trimmed to 500 |
| Post cache | Redis | `post:{post_id}` | serialized post |
| Feed snapshot | Redis | `snap:{snapshot_id}` | ranked post IDs, TTL 30 minutes |

## High-Level Design

{% image /assets/images/handbook/case-news-feed.svg, width=720px, alt="News feed architecture with a post service publishing to Kafka and fan-out workers writing to per-user feed caches and a feed service that merges and ranks feeds for readers" %}

**Follow a post.** The author's app requests a pre-signed URL and uploads the image directly to object storage; a background job creates resized versions. The app then calls `POST /v1/posts`. The post service stores the post, puts it in the post cache and publishes a `PostCreated` event to Kafka. It returns immediately; fan-out happens afterwards.

**Follow the fan-out.** Fan-out workers consume the event and check the author's follower count. For an ordinary account they page through the follower list from the social graph and, for each follower who has a feed cache, run `ZADD feed:{follower} <ts> <post_id>` followed by a trim to 500 entries, pipelined in batches. For a high-follower account they do nothing more: those posts are pulled at read time.

**Follow a read.** The feed service reads the reader's `feed:{user_id}` (precomputed IDs), adds recent posts from the high-follower accounts the reader follows, and adds the reader's own recent posts. It sends this candidate set to ranking, hydrates the top results from the post cache, filters deleted posts and blocked authors, stores the ranked list as a snapshot and returns the first page with a cursor. Images load from the CDN, not from our servers.

## Deep Dives

### Fan-Out on Write, on Read and the Hybrid

| Approach | Read cost | Write cost | Weakness |
| --- | --- | --- | --- |
| Fan-out on write (push) | One cache read | One insert per follower | A 30-million-follower post is 30 million writes; work wasted on inactive followers |
| Fan-out on read (pull) | Query every followed account, merge | One insert | Slow reads for users following hundreds of accounts |
| Hybrid | Cache read plus a few pulls | Inserts for ordinary accounts only | Two code paths to keep consistent |

The hybrid uses push where it's cheap and pull where push explodes. We set a follower threshold, say 100,000 (an assumption to tune by measuring), above which an account is "pull". A reader follows only a few such accounts, so merging their latest posts, from the `posts by author` index and its cache, costs a handful of reads. Silberstein and colleagues' [Feeding Frenzy paper](https://doi.org/10.1145/1807167.1807257) formalizes this: decide per producer-consumer pair whether to materialize based on their posting and reading rates.

Two refinements matter in practice:

- **Skip inactive followers.** Only users active in the last 30 days (another assumption) have a feed cache. A returning user's feed is rebuilt on first load by pulling from the accounts they follow; that one load is slow, which is acceptable.
- **Handle follow and unfollow.** On follow, backfill the followee's latest posts into the follower's cache. On unfollow, don't scan the cache; filter by the current follow set at read time and let old entries age out.

### The Feed Cache

Each active user's feed is a Redis sorted set of post IDs scored by creation time, trimmed to 500 entries. Storing IDs rather than posts keeps memory at roughly 1.6 TB and means an edit or delete only touches `post:{post_id}`, not millions of feeds. Hydration is a pipelined multi-get against the post cache, with the database as fallback.

Shard feeds by `user_id` with consistent hashing. Because the feed cache can always be rebuilt from the follow graph and post store, it doesn't need to be durable: losing a shard makes those users' next load slower, not wrong. Use `allkeys-lru` so memory pressure evicts feeds of users who haven't visited lately.

### Ranking at a High Level

Chronological order is just sorting by score. Relevance ranking runs as a short pipeline on every load:

1. **Candidate generation:** about 500 IDs from the feed cache, pulled high-follower posts and the reader's own posts.
2. **Feature fetch:** author affinity (how often the reader interacts with the author), post age, engagement so far and media type, read from a feature store kept up to date by stream processing.
3. **Scoring:** a lightweight model predicts the chance of engagement for each candidate within a tight latency budget (tens of milliseconds).
4. **Filtering and diversity:** remove seen, deleted and blocked content; avoid five posts in a row from one author.

If ranking times out, fall back to chronological order from the same candidates. A feed that's slightly less relevant is far better than an error.

### Pagination With Cursors

Offsets (`?page=3`) break on a feed: new posts arrive at the top and ranking scores change, so page 3 repeats or skips items. Instead:

- **Ranked feed:** on the first load, store the ranked ID list as `snap:{snapshot_id}` with a 30-minute TTL. The cursor encodes `{snapshot_id, position}`, so later pages come from the same list, with no duplicates. When the snapshot expires or the user pulls to refresh, rank again.
- **Chronological feed:** the cursor encodes the last `(created_at, post_id)` seen, and the next page reads below it with `ZRANGE ... BYSCORE REV`. Time-sortable Snowflake-style IDs break ties.

Base64-encode cursors and treat them as opaque, so you can change their contents without breaking clients.

## Scaling and Reliability

**Consistency expectations.** The author must see their own post immediately, so the feed service always merges the reader's own recent posts, giving read-your-own-writes without waiting for fan-out. Followers see it eventually, normally within seconds, and the order across followers may differ briefly. Deletes must be reliable: hydration checks the `deleted` flag, so a deleted post disappears from every feed on the next load even while its ID lingers in caches. Counters such as likes are approximate.

**At 10x** (about 700,000 feed reads/s at peak), fan-out workers and Redis scale horizontally; Kafka partitions by author keep a single author's posts in order. The danger is load spikes: a major event makes many high-follower accounts post at once, so lowering the threshold automatically under backlog shifts work from write to read.

| Failure | Effect | Mitigation |
| --- | --- | --- |
| Fan-out backlog | Posts appear late | Autoscale workers; prioritize recently active followers; alert on Kafka consumer lag |
| Feed cache shard lost | Slow first load for those users | Rebuild on read from follows and posts |
| Ranking slow or down | Higher latency | Timeout and chronological fallback |
| Post store degraded | Hydration misses | Serve from post cache; drop items that can't be hydrated |
| CDN issue | Images missing | Multiple CDN origins; text still loads |

**Monitor** feed load latency (p99) and error rate, post-to-feed delay (time from `PostCreated` to the last fan-out insert, as a percentile), fan-out consumer lag, feed cache hit ratio, ranking timeouts and fallback rate, and CDN hit ratio for media.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Fan-out | Hybrid with a follower threshold | Pure push or pure pull | Fast reads without 30-million-write posts |
| Feed cache contents | Post IDs and scores | Full posts | Small memory; edits and deletes touch one key |
| Who gets a cache | Active users only | Everyone | Avoids writing to feeds nobody reads |
| Ranking | Staged pipeline with chronological fallback | Chronological only | Relevance without risking availability |
| Pagination | Snapshot cursors | Offsets | No duplicates or gaps while the feed changes |
| Consistency | Read-your-own-writes, eventual for others | Synchronous fan-out | Posting stays fast; seconds of delay are acceptable |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Event-Driven Design](/handbook/best-practices/event-driven-design/) · [Consistency Models](/handbook/concepts/consistency-models/) · [Consistent Hashing](/handbook/concepts/consistent-hashing/) · [Kafka Consumer Lag](/handbook/recipes/kafka-consumer-lag/) · [Design a Chat System](/handbook/case-studies/chat-system/)

[Silberstein et al., Feeding Frenzy (SIGMOD 2010)](https://doi.org/10.1145/1807167.1807257) · [Redis sorted sets](https://redis.io/docs/latest/develop/data-types/sorted-sets/) · [RFC 9111 HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
