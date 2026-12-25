---
title: Designing an OTA Firmware Update Platform on Azure
date: 2026-12-25 19:29:37
categories: Cloud Native
tags: [Azure, Cloud Native, IoT]
---

I recently worked on an over-the-air (OTA) firmware update project. It got me thinking about how I'd design a rollout on Azure when devices check for updates on their own schedules.

Let's say you want to roll out firmware `2.4.0` to 5% of the Model A temperature sensors running `2.3.1`. One sensor checks for updates every five minutes. Another might be offline until Friday. Should the first sensor get more chances to join the rollout just because it checks more often?

In this post, we'll walk through an Azure reference architecture and follow one sensor from its first HTTPS check to its first boot on `2.4.0`. Then we'll look at what you'd need to know before expanding the rollout to 20%.

<!--more-->

## What the fleet needs

Imagine a million battery-powered sensors across several countries. They run different firmware versions, and even sensors sold under the same name may have different hardware revisions. The devices already know how to make outbound HTTPS requests. We don't want them to keep a connection open while they sleep.

For sizing, assume one check every 15 minutes on average and a 100 MB image. These are example inputs, not measurements. Only a subset of that million will qualify for this release.

The operator needs to schedule a release, start with a few test devices, and pause it without taking the check-in API offline. The device needs to finish an interrupted download and recover if the new image won't boot. For this example, assume it has room for two firmware images and a bootloader that can switch between them.

There's one more requirement: checking more often shouldn't increase a sensor's chance of receiving the update. If we picked a fresh random 5% on every check, a sensor checking every five minutes would have about a **46% chance** of getting at least one offer in an hour (`1 - 0.95^12`). We'll pick devices, not requests.

## Azure architecture

Operators publish firmware and set rollout rules. Devices use a separate API to check for updates and report results. They download the bytes directly from storage, so a burst of downloads doesn't tie up the API that decides who gets the update.

{% image /assets/images/azure-ota/architecture.svg, width=880px, alt="Azure OTA architecture with separate publishing, device check-in and download paths and optional event streaming" %}

The solid paths show what we'd start with. The dashed path is an option if progress events start competing with update checks. The diagram uses [Microsoft's Azure architecture icons](https://learn.microsoft.com/en-us/azure/architecture/icons/).

| Azure service | Job in this design |
| --- | --- |
| Azure Container Apps + Microsoft Entra ID | Host the operator console and management API. Entra ID signs operators in; the application checks who can publish, pause or change a rollout. |
| Azure API Management + Azure Functions | Expose the device API through a gateway. Functions evaluate rollout eligibility, issue download links and ingest results. |
| Azure Database for PostgreSQL | Store the release catalog, rollout rules, device identities and accepted installation results. The device API reads published rules; it doesn't have permission to publish them. |
| Azure Blob Storage | Hold immutable firmware artifacts in a container with anonymous access disabled. Downloads use short-lived authorization for one blob. |
| Azure Key Vault | Keep the signing key separate from the device API. Only the release pipeline can request a signature. |
| Azure Monitor / Application Insights | Track API errors, latency and rollout signals. PostgreSQL holds the accepted results used for rollout counts, so sampled application traces aren't the source of those counts. |

For this reference design, devices authenticate at the gateway with [per-device client certificates](https://learn.microsoft.com/en-us/azure/api-management/api-management-howto-mutual-certificates-for-clients). Map each validated certificate to a registered device and check whether that device is still authorized. Don't trust a device ID or hardware model just because it appears in the request body. Plan for certificate rotation and deny disabled devices even if their certificates haven't expired.

Keep the Functions backend reachable through the gateway, not directly from the public internet. Pick an API Management tier and [Functions hosting plan](https://learn.microsoft.com/en-us/azure/azure-functions/functions-networking-options) that support the chosen private network path, and authenticate the gateway-to-backend call separately. Strip any client-supplied identity headers before forwarding the verified identity.

## A release isn't a deployment

Suppose the pilot works and you want to ship the same image in another country next week. Should you upload the file again? No. Create a second deployment referencing the same release. That way you can pause one market without changing the bytes or interrupting the other market.

{% image /assets/images/azure-ota/domain.svg, width=840px, alt="One product has many releases. Releases have artifacts and deployments. Each deployment references a target and receives update events." %}

Here's the smallest model we'd need for this example:

| Entity | Example | What it tells us |
| --- | --- | --- |
| Product | Model A | The device family and supported hardware revisions. |
| Release | `2.4.0` | The version and release notes for that product. |
| Artifact | `sensor-a-r2.bin` | The image for revision 2, its byte length, digest and signed manifest. |
| Target | Pilot West | An immutable set of selection rules, including source versions, markets and device lists. |
| Deployment | `rollout-demo-01` | Which release to offer to that target, when, at what priority and to what percentage. |
| Update event | Attempt 3, event 4 | What one device observed during a particular deployment. |

For simplicity, each release here belongs to one product. If two products share an image, model compatibility explicitly rather than inferring it from a filename. Store device registration separately. When a device reports a result, keep its source version and hardware revision at the time of the attempt. Looking up today's version would put successful upgrades in the wrong group.

## Publish once, deploy in stages

The build pipeline uploads the binary under a new, write-once object name, verifies its length and digest, and uses a [Key Vault signing operation](https://learn.microsoft.com/en-us/azure/key-vault/keys/about-keys-details) to sign the manifest digest. The release becomes selectable only after the artifact and its signature have been checked. If the upload fails halfway through, the console can show a draft, but the device API never offers it.

The operator selects the release, previews the target against recent inventory, and schedules the deployment in UTC. That preview is an estimate: an offline sensor might already be running a different version. Record who approved the change, the previous and new settings, and the time in the same database transaction as the change.

{% image /assets/images/azure-ota/states.svg, width=840px, alt="A scheduled deployment becomes active at its start time. Operators can pause and resume it or permanently cancel it from any open state." %}

Changing the percentage preserves the deployment ID. Changing the image or target creates a new deployment so we can still explain yesterday's decisions. Reject edits based on an outdated revision: an operator who opened the console before a pause shouldn't accidentally reactivate the rollout by saving a percentage change.

Keep **required** and **silent** separate. Required means the user can't defer indefinitely; silent means no prompt is needed. Neither overrides battery, temperature or safe operating limits. A sensor in the middle of calibration can report a deferral and retry later.

## Follow one device through an update

{% image /assets/images/azure-ota/update-sequence.svg, width=840px, alt="The sensor checks eligibility, resumes a partial Blob download, boots the verified image and retries its report until acknowledged" %}

Our sensor wakes up running `2.3.1` and calls `POST /updates/check`. The Function looks up its registered model and hardware revision. If there's no matching deployment, it returns `200` with `status: no_update`. If it can't read the rules, it returns a retryable `503`. Reporting "up to date" during a database outage would hide the outage from both devices and operators.

For an eligible device, record the first offer once per device and deployment before returning it. This means "the server issued an offer," not "the sensor received it." A lost response can lead to another check, but shouldn't double the count.

Here's an illustrative offer for the temperature sensor. The URL is intentionally nonfunctional:

```json
{
  "status": "update_available",
  "rolloutId": "rollout-demo-01",
  "manifest": {
    "hardwareModel": "sensor-a",
    "hardwareRevision": 2,
    "sourceVersion": "2.3.1",
    "targetVersion": "2.4.0",
    "sizeBytes": 100000000,
    "sha256": "<firmware digest>"
  },
  "manifestSignature": "<signature over the manifest>",
  "downloadUrl": "https://firmware.example.invalid/sensor-a/2.4.0.bin?<read-only-sas>",
  "expiresAt": "2026-12-25T11:45:00Z"
}
```

The sensor persists an attempt ID before downloading. It keeps that ID across reboots and reports the running version after the health check. If the response to `POST /updates/events` gets lost, it resends the same event, not a new attempt. Acknowledge a terminal result only after it has been committed.

## Keep the 5% stable

Here's how the check endpoint can pick a single offer when deployments overlap:

1. Exclude scheduled, paused and cancelled deployments. Match the registered product and hardware, then check the reported source version against the supported upgrade paths. Compare parsed versions, not strings: `2.10` comes after `2.9`.
2. Apply country and device filters. A deny-list entry wins over an allow-list entry. An internal test list narrows the audience; it never bypasses compatibility checks.
3. Pick the highest-priority match. Reject ambiguous equal-priority overlaps at publication. If one slips through, withhold the offer and alert the operator rather than guessing.
4. Apply the percentage to that winner. In this design, a device outside the winning cohort doesn't fall through to an older, lower-priority release.

Map a stable hash of the deployment ID and the permanent device ID into 10,000 buckets. Don't hash a certificate thumbprint: renewing a certificate would reshuffle the fleet. Use the same encoding and hash algorithm on every worker.

```python
from hashlib import sha256

def in_rollout(deployment_id: str, device_id: str, percent: int) -> bool:
    # The registry restricts both IDs to letters, digits and hyphens.
    key = f"{deployment_id}:{device_id}".encode("ascii")
    bucket = int.from_bytes(sha256(key).digest()[:8], "big") % 10_000
    return bucket < percent * 100
```

At 5%, buckets `0` through `499` qualify. At 20%, the cutoff moves to `2,000`, so bucket `312` stays in and bucket `731` joins. A device that wakes up on Friday evaluates the current rules once. It doesn't replay earlier stages. These percentages describe expected coverage, not exact counts. Use an explicit test list when you need exactly ten devices.

{% image /assets/images/azure-ota/rollout.svg, width=840px, alt="After internal testing, expand from 1 to 5 to 20 to 50 to 100 percent only when the evidence supports the next stage" %}

One subtlety: if you pause the winning deployment, a lower-priority deployment might now win. To stop **all** offers for a hardware revision, check a product-level hold before evaluating any deployment.

## Authorize the download, verify the firmware

The Function uses its managed identity and narrowly scoped permissions to obtain a user delegation key and issue a [user delegation shared access signature (SAS)](https://learn.microsoft.com/en-us/azure/storage/blobs/storage-blob-user-delegation-sas-create-cli). Scope the SAS to a single blob, allow only reads over HTTPS, and give it enough time for a typical download, including retries. Anyone holding the URL can use it within those limits, so don't log the query string. The Blob endpoint must be reachable from the sensor's network; a SAS doesn't bypass a storage firewall.

The SAS and the manifest signature solve different problems. **The SAS controls who can fetch the bytes. The signature lets the device verify who authorized those bytes and what they're meant for.** The cloud adds the short-lived URL to the response; the URL isn't part of the signed manifest.

The device verifies the signature over the exact manifest bytes using a provisioned public key. Define a canonical encoding if you're signing JSON. Check the hardware, permitted source version and local downgrade policy before writing the image. Verify its length and digest before marking the new slot bootable. A matching checksum alone isn't proof of origin.

## Size the checks and downloads separately

One million sensors checking every 900 seconds generate about **1,111 checks per second** on average. If just 10% reconnect in the same ten seconds after an outage, that's 10,000 checks per second from that group alone. Spread normal check times, add jitter to retries and respect `Retry-After` when the gateway throttles requests.

Before scaling out Functions, measure PostgreSQL query latency and connection usage. More workers can exhaust the database connection budget. Bound each worker's pool and index published deployments by product. If repeated lookups dominate, cache immutable release metadata by revision in [Azure Managed Redis](https://learn.microsoft.com/en-us/azure/redis/overview). Read the current hold and deployment state from the authoritative store before issuing a URL. A fast stale answer after a pause is worse than a slower check.

Now consider bandwidth. A full rollout of a 100 MB image to a million devices transfers **100 TB** in decimal units before retries. If all devices qualify, the first 5% accounts for roughly 5 TB. Moving from 5% to 20% adds about 15 TB, assuming the original cohort doesn't download again. Estimate costs from bytes by destination region, storage operations and any edge traffic, not just Function invocations.

For multiple regions, compare direct downloads from regional replicas with [Azure Front Door caching](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-caching). Verify each replica before routing devices to it. An edge cache can reduce origin reads, but a cache hit might never reach Blob Storage for SAS validation. Don't ignore the SAS query string to improve cache hits, or assume a cached response expires with the token. Keep private downloads direct unless authorization is enforced on every request, including cache hits. Never cache the personalized offer.

## Recover from interrupted updates

Our sensor loses connectivity after writing 40,000,000 bytes. When it reconnects, the download link has expired. Ask the API for a fresh offer. If the rollout is paused, stop there. If the signed digest still matches the partial image, use a [Blob range request](https://learn.microsoft.com/en-us/rest/api/storageservices/get-blob) with `Range: bytes=40000000-` and `If-Match` set to the original ETag when resuming from the same blob.

Append only on `206 Partial Content` with the expected starting offset. A full `200` response replaces the partial file. On `412 Precondition Failed`, discard the partial download and recheck the artifact. Never splice bytes from different images.

| Failure | What to do next |
| --- | --- |
| Signature or hardware mismatch | Reject the offer and report the reason. Don't retry the same invalid manifest indefinitely. |
| Digest mismatch | Discard the image, retry within a limit and flag repeated mismatches by artifact and region. |
| Power loss during installation | Keep the known-good slot bootable. Resume or restart the inactive-slot write according to the bootloader's guarantees. |
| New image fails its health check | Boot the previous slot and report the failed target version and the actual running version. |
| Result arrives twice | Enforce uniqueness on device, deployment, attempt and event sequence. Acknowledge an identical replay without counting it twice. |

**Pausing is not rolling back.** Pausing stops new offers and link renewals; it doesn't automatically invalidate previously issued links, remove downloaded files or undo installations. A device with an A/B firmware layout (two bootable slots) can fall back locally if the new slot fails its boot checks. That depends on device support, not on Azure. For devices already running the new version, a recovery release has to follow the device's signing and version policy; don't assume it can install an older image.

## Decide whether to expand to 20%

Track **offered**, **install succeeded**, **install failed** and **awaiting result** by rollout. Keep repeated checks from inflating the offer count: record one first offer per device and rollout, and store installation attempts separately. For an operator's view, summarize devices by the latest accepted result; use attempt-level data when diagnosing repeated failures. Don't let an older event arriving late overwrite a newer attempt.

{% image /assets/images/azure-ota/dashboard.svg, width=840px, alt="Illustrative pilot dashboard: 100 offered, 70 confirmed boots, five failures on revision 2 and 25 unknown outcomes. Expansion is on hold." %}

Here's a fictional subset of the 5% cohort: 100 devices whose first offer is at least 24 hours old. Seventy reported success, five reported failure and 25 haven't reported an outcome. The success rate among reporting devices is `70 / 75 = 93.3%`, but only **70% of offered devices have confirmed a healthy boot**. We can't count a missing result as either a success or a failure.

Suppose our example gate requires at least 90 terminal results, no more than 10% unknown outcomes and fewer than 2% failures among reporting devices. This group fails all three checks. All five failures also came from revision 2. Hold expansion, inspect the boot error codes and compare the failure rate with revision 1 before changing the percentage. Choose actual thresholds and observation windows from your fleet's check-in frequency and risk tolerance.

Track the fleet's last reported firmware versions separately from deployment outcomes. Break down download and installation failures by model, revision and region, and measure average and p95 time from download start to confirmed boot. Track reporting delay separately so an offline weekend doesn't look like a two-day installation.

If frequent progress reports overwhelm the result endpoint, route **progress telemetry** through [Event Hubs and a separate Function](https://learn.microsoft.com/en-us/azure/architecture/serverless/event-hubs-functions/resilient-design). Deduplicate replayed events and monitor consumer lag in Azure Monitor. Keep terminal results on the durable write path. A backlog in progress charts shouldn't prevent the console from seeing a failed boot.

## When to use Device Update for IoT Hub instead

[Device Update for IoT Hub](https://learn.microsoft.com/en-us/azure/iot-hub-device-update/understand-device-update) is Azure's managed OTA option. If your fleet is already connected to IoT Hub and can run a compatible update agent, evaluate it first. It provides update deployment and reporting without having to build the rollout service described here. Still check whether its grouping and deployment controls cover your targeting requirements.

The custom HTTPS approach makes sense when you need to preserve an existing device check-in protocol or implement eligibility rules your fleet already depends on. The trade-off is that you own the device identity lifecycle, rollout logic, firmware verification and result reconciliation.

## What to test before the first rollout

Take two eligible sensors, check one repeatedly and leave the other offline. Interrupt a download, pause the deployment and let the link expire. The first sensor should stay in its original bucket but get no replacement link while paused. The second should see only the current policy when it wakes up.

Finally, disconnect a sensor just after a healthy boot. The dashboard should show an unknown outcome until the sensor reconnects, then exactly one success even if it sends the result twice. That's the distinction you'll rely on when deciding whether the next group should get the image.
