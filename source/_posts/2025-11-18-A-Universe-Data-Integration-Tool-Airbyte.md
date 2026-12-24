---
title: Backing Up Sentry Data to BigQuery with Airbyte
date: 2025-11-18 15:02:15
categories: Data
tags: [Big Data, ETL, Airbyte, Sentry, GCP, BigQuery]
featured: true
featuredTitle: Sentry to BigQuery with Airbyte
---

Recently, we've been looking for a simple way to keep our Sentry error data longer than Sentry itself does. We ended up with Airbyte syncing Sentry into Google BigQuery every hour. This post walks through that setup and what we learned along the way.

Here's the problem. Sentry keeps error events for [90 days on the Team and Business plans, and 30 days on the Developer plan](https://docs.sentry.io/security-legal-pii/security/data-retention-periods/). That's fine for debugging today's crash, but what if you want to compare error trends across two releases six months apart? By then, the events are gone.

[Airbyte](https://airbyte.com/) is an open-source data integration platform. You pick a source, such as an API or a database, pick a destination, such as a data warehouse, and Airbyte keeps the two in sync on a schedule. In this post, we'll run Airbyte locally with `abctl`, connect Sentry as the source and BigQuery as the destination, and check the synced data in BigQuery.

<!--more-->

{% image /assets/images/tools/airbyte.png, width=800px, alt="Airbyte connects API and database sources to data warehouse and data lake destinations" %}

## What Airbyte gives you

Before we install anything, here's what you get with Airbyte:

- **Connectors**: Airbyte's catalog lists [600+ connectors](https://docs.airbyte.com/integrations/), including databases, SaaS APIs and file storage. Many of them are community connectors from the **Marketplace** tab.
- **Flexible deployment**: You can use Airbyte Cloud, or run the open-source edition (Airbyte Core) on your own machine or Kubernetes cluster.
- **Incremental sync**: After the first sync, Airbyte can fetch only new or changed records instead of reloading everything.
- **Custom connectors**: If a source isn't in the catalog, you can build one with the Connector Development Kit (CDK) or the Connector Builder.

Here's the source catalog in our local Airbyte instance. You'll find databases like MySQL and PostgreSQL, APIs like GitHub, HubSpot and Jira, and file storage like Azure Blob Storage and Google Cloud Storage.

{% image /assets/images/tools/airbyte-source.png, width=800px, alt="Airbyte source connector catalog" %}

On the destination side, you'll see data warehouses like BigQuery, Snowflake and Redshift, data lakes on S3 and GCS, and vector databases like Pinecone and Milvus.

{% image /assets/images/tools/airbyte-destination.png, width=800px, alt="Airbyte destination connector catalog" %}

## Run Airbyte locally

Airbyte runs on Kubernetes. When you install it locally, `abctl` (Airbyte's command-line tool) uses Docker to create a small Kubernetes cluster for you. Check the [quickstart](https://docs.airbyte.com/platform/using-airbyte/getting-started/oss-quickstart) for the full details, but here are the steps we followed.

### Prepare Docker

Install [Docker Desktop](https://docs.docker.com/get-docker/), or Docker Engine on a headless Linux server, and keep it running. Airbyte recommends at least 4 CPUs and 8 GB of memory. It can also run with 2 CPUs in low-resource mode.

### Install abctl

On Mac or Linux, run:

```bash
curl -LsfS https://get.airbyte.com | bash -
```

When the installation completes, you'll see `abctl install succeeded.` On a Mac, you can use Homebrew instead with `brew tap airbytehq/tap` and `brew install abctl`. This script doesn't work on Windows, so download abctl from its [GitHub releases](https://github.com/airbytehq/abctl/releases) there.

### Install Airbyte

To try Airbyte on your own machine, run:

```bash
abctl local install
```

The first installation can take up to 30 minutes, depending on your connection. When it's done, Airbyte is available at `http://localhost:8000`.

You may be wondering how to reach Airbyte from another machine. Use the `--host` flag with the server's domain name. If you aren't using HTTPS, add `--insecure-cookies` as well, or the browser won't keep you signed in:

```bash
abctl local install --host airbyte.example.com --insecure-cookies
```

Port `8000` is the default. If something else is already using it, choose another port with `--port`. That's what we did on our server, so you'll see port `8088` mapped to the Airbyte container below:

```bash
docker ps | grep airbyte
```

{% image /assets/images/tools/airbyte-docker-containers.png, width=800px, alt="docker ps shows the airbyte-abctl-control-plane container running" %}

Notice that there's only one container, `airbyte-abctl-control-plane`. That's the Kubernetes node created by `abctl`. The Airbyte services run as pods inside it.

### Sign in

When you open Airbyte for the first time, enter your email and organization name. Then get the generated password:

```bash
abctl local credentials
```

{% image /assets/images/tools/airbyte-credentials.png, width=800px, alt="abctl local credentials prints the email and password plus the API client ID and secret" %}

The output also includes a client ID and client secret for the Airbyte API, so treat it like any other secret. To set your own password, run:

```bash
abctl local credentials --password YourStrongPasswordExample
```

Airbyte restarts its server, and then you can sign in with the new password.

## Sync Sentry data to BigQuery

In Airbyte, a **connection** links a source to a destination and defines what to sync and how often. We'll create the Sentry source first, then the BigQuery destination, then the connection between them.

### Set up Sentry as the source

Go to **Sources**, select **New source**, and choose **Sentry**. You'll need three values:

- **Authentication Tokens**: a Sentry auth token. An [internal integration](https://docs.sentry.io/integrations/integration-platform/internal-integration/) gives you an organization-wide token. Grant it read access to the organization, projects, issues and events.
- **Organization**: the organization slug from your Sentry URL, such as `my-org` in `https://my-org.sentry.io`, not the display name.
- **Project**: the slug of the Sentry project to sync.

Select **Test and save**. When you see **All connection tests passed!**, Airbyte can read from Sentry.

{% image /assets/images/tools/airbyte-sentry-source.png, width=800px, alt="Sentry source settings in Airbyte with a successful connection test" %}

One detail that's easy to miss: according to the [Sentry connector docs](https://docs.airbyte.com/integrations/sources/sentry), the setup test only checks the first project in the list. If you sync several projects and misspell one later in the list, you won't find out until the first sync fails.

### Set up BigQuery as the destination

Before you configure Airbyte, prepare two things in Google Cloud:

- A BigQuery dataset for the Sentry data. We named ours with a `sentry_data` prefix.
- A service account with the **BigQuery User** and **BigQuery Data Editor** roles, and a JSON key for it.

Now go to **Destinations**, select **New destination**, and choose **BigQuery**. Enter your project ID, the dataset ID and the service account key, then select **Test and save**.

{% image /assets/images/tools/airbyte-bigquery-destination.png, width=800px, alt="BigQuery destination settings in Airbyte using Batched Standard Inserts" %}

Notice the **Loading Method**. We chose **Batched Standard Inserts**, which writes directly to BigQuery and doesn't need a Cloud Storage bucket. That's fine for Sentry events. If you're moving large volumes, the [BigQuery connector docs](https://docs.airbyte.com/integrations/destinations/bigquery) recommend **GCS Staging**, which needs a bucket and the **Storage Object Admin** role.

### Create the connection

Go to **Connections**, select **New connection**, and pick the Sentry source and the BigQuery destination. On the **Schema** step, select the streams you want to keep. For our backup, `events` was the one that mattered.

For each stream, you also choose a sync mode. The `events` stream supports incremental sync using `dateCreated` as the cursor. The first sync copies every event Sentry still has, and each later sync only fetches events created since the previous run.

Then choose how often to sync. We set **Schedule type** to **Scheduled** and **Replication frequency** to **Every hour**. Here are the connection settings after we created it:

{% image /assets/images/tools/airbyte-connection-setup.png, width=800px, alt="Airbyte connection settings with an hourly replication frequency" %}

You can come back to this **Settings** tab at any time. **Refresh your data** reloads everything from the source, which comes in handy if you change the selected streams. **Clear your data** deletes the synced data in the destination, so use it carefully.

### Check the sync

The connection's **Timeline** tab shows every sync. Let's take a look at ours:

{% image /assets/images/tools/airbyte-schedule-sync.png, width=800px, alt="Airbyte connection timeline with an initial full sync followed by hourly syncs" %}

The first sync, which we started manually, loaded 27,429 records (673.7 MB) in 9 minutes 42 seconds. After that, the hourly syncs loaded only a handful of new events each, from 1 to 27 records, and each finished in about a minute. That's incremental sync at work.

Finally, check the data in BigQuery. A simple count on the `events` table is enough to confirm that the events arrived:

```sql
SELECT COUNT(*) FROM `your-project.sentry_data.events`;
```

{% image /assets/images/tools/airbyte-sync-data-in-bigquery.png, width=800px, alt="BigQuery query counting the synced Sentry events" %}

At the time of this screenshot, the query returned 27,475 events. You'll also notice an `airbyte_internal` dataset next to `sentry_data`. Airbyte uses it for its own bookkeeping, so query the tables in your own dataset instead.

## Summary

With Airbyte, the Sentry backup took a few forms in the UI rather than a custom ETL script. Here's what to keep in mind if you build something similar:

- **Check your retention first.** Sentry keeps errors for 30 or 90 days, depending on your plan. Your sync has to run well within that window.
- **Use incremental sync for event data.** The first sync is the expensive one. After that, each hourly run only fetched new events.
- **Pick the loading method based on volume.** Batched Standard Inserts is simple. Switch to GCS Staging when the data grows.
- **Size the machine properly.** A local Airbyte instance needs about 4 CPUs and 8 GB of memory, and it only syncs while the machine and Docker are running.

Once the events are in BigQuery, you can query error trends across releases long after Sentry has deleted the original events.
