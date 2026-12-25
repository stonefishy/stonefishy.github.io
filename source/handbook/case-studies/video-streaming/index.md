---
title: Design a Video Streaming Service
layout: sheet
area: Distributed Systems
technologies: [System Design, CDN, Kafka, Distributed Systems]
updated: 2026-12-25
description: Learn to design a video-on-demand platform, from resumable uploads and a transcoding pipeline to adaptive bitrate streaming over HLS and DASH, CDN delivery and view counting at scale.
---

"Design a video sharing service. Creators upload videos, viewers watch them on phones, laptops and TVs, and playback should start quickly and adapt to the viewer's network. Show a view count under each video."

This is a classic system design prompt because most of the interesting work happens away from the request path. We'll cover how a large file gets into storage reliably, how one upload becomes many renditions, how players switch quality on the fly with HLS and DASH, why the CDN carries nearly all of the traffic, and how to count views without turning one popular video into a hot database row.

## Key Points

- Upload directly to object storage with **resumable multipart uploads**; the API only hands out pre-signed URLs and tracks state.
- Transcoding is an **asynchronous, idempotent pipeline** that turns one source file into a ladder of renditions cut into short segments.
- **Adaptive bitrate streaming** (HLS or DASH) moves quality decisions to the player: it reads a playlist of variants and picks one segment at a time.
- Segments are immutable files, so the **CDN** can cache them for a long time. The cache hit ratio drives both latency and cost.
- **View counts** are an eventually consistent aggregate built from an event stream, never a row updated on every play.

## Requirements

### Functional

- Creators upload videos of up to several gigabytes and can resume an interrupted upload.
- The system transcodes each video into several resolutions and bitrates.
- Viewers watch on demand with adaptive quality on web, mobile and TV clients.
- Viewers see title, description, duration and an approximate view count.

Out of scope: live streaming, comments, recommendations, search and monetization. DRM gets a short scope note at the end of the deep dives.

### Non-Functional

- Playback starts quickly (assumed target: first frame in under 2 seconds at p95) and rarely stalls.
- High availability for playback (99.9% or better); uploads can tolerate brief outages because clients resume.
- Durability: an uploaded source file is never lost.
- A video can take minutes to become playable after upload; that delay is acceptable.
- View counts may lag by a minute and be slightly approximate.

## Capacity Estimates

All numbers are assumptions chosen to make the arithmetic easy.

| Quantity | Assumption and arithmetic | Result |
| --- | --- | --- |
| Daily active viewers | 20 million, 30 minutes each | 600 million viewing minutes per day |
| Concurrent viewers | 600M min ÷ 1,440 min per day = 417k average; × 3 for peak | About 1.25 million at peak |
| Plays (read QPS) | 5 plays per viewer per day = 100M ÷ 86,400 s | About 1,200/s average, 3,500/s peak |
| Segment requests | 1.25M viewers each fetching one 6-second segment every 6 s | About 210,000/s at peak |
| Uploads (write QPS) | 100,000 videos per day ÷ 86,400 s | About 1.2/s |
| Storage | (300 MB source + 450 MB of renditions) × 100k videos | 75 TB per day, about 27 PB per year |
| Egress bandwidth | 1.25M viewers × 3 Mbps average bitrate | About 3.75 Tbps at peak |
| Ingest bandwidth | 30 TB of source per day × 8 ÷ 86,400 s | About 2.8 Gbps average |

Two things stand out. Writes are tiny compared with reads, and egress is measured in terabits per second, which only a CDN can serve economically. The metadata service handles thousands of requests per second; the segment path handles hundreds of thousands.

## API and Data Model

The upload flow has three calls. The client asks for an upload session, sends parts straight to object storage, then completes the upload.

```http
POST /v1/uploads
{"filename": "trip.mp4", "sizeBytes": 3221225472, "contentType": "video/mp4"}

201 Created
{"uploadId": "up_7Hk2", "videoId": "v_9QxA", "partSizeBytes": 16777216,
 "parts": [{"partNumber": 1, "url": "https://raw-bucket.example.com/...&signature=..."}]}

PUT <pre-signed part URL>          (sent directly to object storage; returns an ETag)

POST /v1/uploads/up_7Hk2/complete
{"parts": [{"partNumber": 1, "etag": "\"a54357...\""}]}
```

Playback starts with metadata; the response points the player at playlists on the CDN.

```http
GET /v1/videos/v_9QxA

200 OK
{"videoId": "v_9QxA", "title": "Trip", "status": "READY", "durationSec": 612,
 "viewCount": 18234, "hls": "https://cdn.example.com/v/v_9QxA/3/master.m3u8",
 "dash": "https://cdn.example.com/v/v_9QxA/3/manifest.mpd"}
```

The player reports progress as events rather than API writes:

```json
{"type": "view_heartbeat", "videoId": "v_9QxA", "sessionId": "s_41f", "positionSec": 30, "ts": "2026-12-25T08:00:30Z"}
```

Core tables live in a relational database, sharded by `video_id` once it grows:

| Table | Key | Main columns |
| --- | --- | --- |
| `videos` | `video_id` | `owner_id`, `title`, `status` (UPLOADING, PROCESSING, READY, FAILED), `duration_sec`, `asset_version`, `created_at` |
| `upload_sessions` | `upload_id` | `video_id`, `object_key`, `part_size`, `storage_upload_id`, `expires_at` |
| `renditions` | `(video_id, asset_version, profile)` | `codec`, `width`, `height`, `bitrate_kbps`, `playlist_path` |
| `view_counts` | `video_id` | `count`, `updated_at` (written by the aggregator, not by clients) |

## High-Level Design

{% image /assets/images/handbook/case-video-streaming.svg, width=720px, alt="Video streaming architecture with upload API and object storage and transcode workers and renditions served by a CDN to viewers" %}

The diagram has two halves: the upload and processing path across the top, and the playback path along the bottom.

**Follow a write.** The creator's app calls the upload API, which creates a `videos` row in `UPLOADING` state and starts a multipart upload in the raw bucket. The app sends parts directly to object storage using pre-signed URLs, so our servers never proxy gigabytes. When the app calls `complete`, the API finishes the multipart upload, sets the status to `PROCESSING` and puts a transcode job on a queue. Workers read the source, write segments and playlists to the renditions bucket, and finally mark the video `READY` with a new `asset_version`.

**Follow a read.** The player calls the metadata service, which serves mostly from a cache, and receives the playlist URLs. It then fetches the playlist and segments from the CDN edge. On a miss, the edge (usually through a shield tier) pulls the file from the renditions bucket. While playing, the player sends heartbeats to an event endpoint that writes to Kafka; a stream job turns them into view counts.

The metadata service and the CDN are independent. If the metadata service slows down, viewers who are already watching are unaffected, because segment requests never touch it.

## Deep Dives

### Resumable Multipart Upload

A 3 GB upload over a mobile network will fail at some point. We have three options:

- **Single PUT.** Simple, but any failure restarts the whole file.
- **Upload through our API servers.** Lets us inspect the stream, but ties up servers and bandwidth for minutes per upload.
- **Multipart upload direct to object storage.** The file is split into parts that are uploaded independently, retried individually and assembled by the store.

We choose multipart. On Amazon S3, parts are 5 MiB to 5 GiB (the last part can be smaller) and an upload can have up to 10,000 parts, so a 16 MiB part size covers files up to about 156 GiB. Other object stores have similar but not identical limits, so check yours.

To resume, the client asks our API for the upload session, and the API lists the parts the store already has (S3's ListParts returns up to 1,000 per page, so paginate). The client uploads only the missing parts. Pre-signed URLs expire, so the API issues fresh ones on resume. Add a bucket lifecycle rule that aborts incomplete multipart uploads after a few days; otherwise orphaned parts quietly cost money.

### Transcoding Pipeline

One source file becomes a **bitrate ladder**: the same content at several resolution and bitrate pairs. Apple's HLS authoring specification gives one example H.264 ladder running from 416×234 at 145 kbps to 1920×1080 at 7,800 kbps. Treat it as a starting point and tune it for your content.

A naive worker transcodes the whole file per rendition, which makes a two-hour film take hours. Instead we model the job as a small DAG:

1. **Probe** the source (codec, duration, resolution, frame rate).
2. **Split** it into chunks of a few seconds, aligned to keyframes.
3. **Transcode** each chunk for each rendition in parallel across many workers.
4. **Package** the chunks into segments and write HLS and DASH playlists.
5. **Publish**: flip the video to `READY` and bump `asset_version`.

Every task is keyed by `(video_id, asset_version, rendition, chunk)` and writes to a deterministic path, so a retried task overwrites the same object. That makes the pipeline idempotent: a crashed worker's task is simply redelivered by the queue.

Keyframe placement matters for switching. Apple's specification recommends a keyframe every two seconds and a target segment duration of 6 seconds. Every rendition needs segment boundaries at the same timestamps so the player can switch between them cleanly. Packaging segments as fragmented MP4 lets one set of media files serve both HLS and DASH, because HLS supports fMP4 segments as well as MPEG-2 transport streams. That avoids storing a second copy of every rendition.

### Adaptive Bitrate Streaming with HLS and DASH

With adaptive bitrate streaming, the server does nothing clever. It publishes files; the player decides what to fetch. In HLS (RFC 8216), a **master playlist** lists the variant streams:

```text
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"
360p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3300000,RESOLUTION=1280x720,CODECS="avc1.640020,mp4a.40.2"
720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=6500000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
1080p/index.m3u8
```

Every `EXT-X-STREAM-INF` tag must carry `BANDWIDTH`, the peak bit rate of that variant. Each **media playlist** then lists segments with their durations (`EXTINF`), declares `EXT-X-TARGETDURATION`, and for on-demand content ends with `EXT-X-ENDLIST`. The player measures download throughput and buffer level, and before each segment chooses the variant it can sustain. If the network drops, the next segment comes from a lower rung.

DASH (MPEG-DASH, ISO/IEC 23009-1) works the same way with an XML manifest, the MPD, instead of M3U8 playlists. Apple platforms play HLS natively and many other players support both, so publishing both from shared fMP4 segments is a common choice.

### CDN Delivery and Cache Hit Ratio

The CDN is the real playback system. Cache hit ratio is `hits ÷ (hits + misses)`. Track it both by request and by bytes, because a miss on a large segment costs much more than a miss on a playlist.

To keep it high:

- **Make segments immutable.** The path includes `asset_version`, so a re-transcode produces new URLs. Segments can then be cached with a long `Cache-Control: max-age` and never need purging.
- **Add a shield tier.** Edge misses go to a regional shield cache instead of the bucket, so a popular video is fetched from origin once per region rather than once per edge.
- **Accept the long tail.** Most videos are watched rarely and will miss at the edge. That's fine as long as the shield and origin can absorb the miss rate.
- **Protect content.** Use signed URLs or signed cookies with a short expiry so links can't be hot-linked indefinitely.

### View Counting at Scale

Running `UPDATE videos SET view_count = view_count + 1` on every play turns a viral video into a hot row. Instead, the player sends heartbeats to Kafka, partitioned by `video_id`. A stream job:

1. **Decides what counts as a view**, for example a session that played past 30 seconds, and deduplicates by `(session_id, video_id)` with a short-lived key set.
2. **Aggregates in windows**, for example per video per minute, so a million plays of one video become one increment.
3. **Writes increments** to `view_counts` and to a cache that the metadata service reads.

Counts are eventually consistent and lag by about one window. Because Kafka retains the events, you can replay them to rebuild counts after a bug in the "what counts as a view" rule.

### DRM Scope Note

Premium content usually needs DRM: segments are encrypted, and each platform's DRM system (FairPlay, Widevine, PlayReady) requests a license from a key server that checks entitlements first. That adds a license service and per-platform packaging, which we leave out here. Note that HLS's `EXT-X-KEY` with AES-128 is encryption with a fetchable key, not DRM on its own.

## Scaling and Reliability

**At 10x scale**, the pressure points are:

- **CDN egress cost.** Use more than one CDN, and encode the most-watched videos with a more efficient codec such as HEVC or AV1 alongside H.264 to cut bytes per minute.
- **Transcoding capacity.** Autoscale workers on queue depth, run the idempotent tasks on spot or preemptible instances, and prioritize short or popular uploads.
- **Origin load.** Shield tiers and request collapsing keep misses from multiplying.
- **Metadata reads.** Cache `GET /v1/videos/{id}` aggressively and shard `videos` by `video_id`.

**Failure modes and mitigations:**

| Failure | Mitigation |
| --- | --- |
| Worker dies mid-task | The queue redelivers after a visibility timeout; outputs are idempotent |
| Bad encoder release | Canary on a small share of jobs; keep the previous `asset_version` live until the new one is verified |
| CDN or region outage | Multi-CDN with DNS or client-side steering; replicate the renditions bucket |
| Upload API down | Clients resume later; parts already stored are not lost |
| Kafka consumer lag | Counts lag but playback is unaffected; alert on lag |

**Monitoring.** The SLIs viewers feel are video start time, rebuffering ratio (stall time ÷ watch time) and playback failure rate, all reported by the player. On the server side, watch CDN hit ratio by bytes, origin request rate, transcode queue age, time from upload to `READY`, upload completion rate and Kafka consumer lag. Alert on SLO burn for start time and failures, not on single spikes.

## Trade-offs and Alternatives

| Decision | Chosen | Alternative | Why |
| --- | --- | --- | --- |
| Upload path | Multipart direct to object storage | Proxy through API servers | Resumable, and no large payloads on our servers |
| Transcoding | Chunked parallel DAG | One worker per rendition | Minutes instead of hours for long videos; retries are small |
| Packaging | Shared fMP4 segments for HLS and DASH | Separate TS and MP4 packages | One copy of the media, less storage |
| Segment length | About 6 seconds | About 2 seconds | Fewer requests and better compression; shorter segments start and switch faster, so revisit for low-latency needs |
| Delivery | CDN with a shield tier | Serve from origin | Only a CDN serves terabits per second at a reasonable cost |
| View counts | Stream aggregation, eventually consistent | Synchronous counter per play | No hot rows, and counts can be rebuilt from the log |

**Related:** [System Design cheat sheet](/handbook/cheat-sheets/system-design/) · [CDN](/handbook/glossary/cdn/) · [Caching Best Practices](/handbook/best-practices/caching/) · [Idempotency](/handbook/concepts/idempotency/) · [Kafka cheat sheet](/handbook/cheat-sheets/kafka/) · [Kafka vs Pulsar vs Cloud Queues](/handbook/comparisons/kafka-vs-pulsar-vs-cloud-queues/) · [Observability, SLOs and Alerting](/handbook/best-practices/observability-slos-alerting/)

[RFC 8216 HTTP Live Streaming](https://www.rfc-editor.org/rfc/rfc8216) · [HLS Authoring Specification for Apple Devices](https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices) · [Amazon S3 multipart upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html)
