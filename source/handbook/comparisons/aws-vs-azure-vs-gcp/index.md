---
title: AWS vs Azure vs GCP
layout: sheet
area: Cloud
technologies: [AWS, Azure, GCP]
updated: 2026-12-25
choices: ['AWS', 'Azure', 'GCP']
criteria: ['Existing AWS accounts', 'Entra-based governance', 'Data already in BigQuery']
diagramSection: Which One Should You Choose?
description: Compare AWS, Azure and Google Cloud on resource hierarchy, identity, containers, analytics and cost, then map the same podcast-hosting workload onto each.
---

Let's say you're building a podcast hosting platform. Creators upload audio, the platform converts it to a few formats, listeners download episodes from all over the world, and creators want a daily chart of downloads per episode.

Amazon Web Services (AWS), Microsoft Azure and Google Cloud can all run this. They offer similar building blocks under different names, so the decision usually comes down to what you already have: accounts, identity, data and the skills of the people on call. Let's look at each provider, compare them across the same dimensions, then map the podcast workload onto all three.

## Key Points

- All three offer equivalent building blocks for storage, events, containers, CDN and analytics. The names, limits and billing units differ.
- Each organizes resources differently: AWS accounts, Azure subscriptions and resource groups, Google Cloud projects. Scripts and CI should name the target explicitly.
- The choice usually follows what you already have: AWS accounts and runbooks, Microsoft Entra ID governance, or data in BigQuery.
- Price your own workload for a normal and a busy month, including egress, logs and support, rather than comparing list prices row by row.

## What Is AWS?

[Amazon Web Services](https://aws.amazon.com/what-is-aws/) launched its first public services, Amazon S3 and EC2, in 2006 and is the longest-running of the three. Its core model is the **account**: each AWS account is an isolation boundary for resources, billing and permissions, and AWS Organizations groups accounts into organizational units with policies applied on top. Identity and Access Management (IAM) controls what each principal can do, while IAM Identity Center handles workforce sign-in. AWS has the broadest service catalog and a very large partner and tooling ecosystem.

## What Is Azure?

[Microsoft Azure](https://learn.microsoft.com/en-us/azure/cloud-adoption-framework/ready/azure-setup-guide/organize-resources) was announced as Windows Azure in 2008, became generally available in 2010 and was renamed in 2014. Its core model is a **hierarchy of management groups, subscriptions and resource groups**: every resource lives in a resource group, which lives in a subscription. Identity comes from Microsoft Entra ID, the same directory behind Microsoft 365, with Azure role-based access control (RBAC) on top. That makes Azure a natural fit for organizations already standardized on Microsoft identity, Windows Server and .NET.

## What Is GCP?

[Google Cloud](https://cloud.google.com/docs/overview) (GCP) started with App Engine in 2008 and grew around services that came out of Google's own infrastructure, such as BigQuery and Google Kubernetes Engine (Kubernetes itself started at Google). Its core model is the **project**: resources, APIs, quotas and billing attach to a project, and projects sit under folders and an organization node. One detail that stands out is networking. A Google Cloud VPC network is global, with regional subnets, while AWS VPCs and Azure virtual networks are regional.

## Key Differences

| Dimension | AWS | Azure | Google Cloud |
| --- | --- | --- | --- |
| Resource hierarchy | Accounts in AWS Organizations | Management groups, subscriptions, resource groups | Organization, folders, projects |
| Workforce identity | IAM Identity Center with permission sets | Microsoft Entra ID and Azure RBAC | Cloud Identity or Workforce Identity Federation with IAM |
| Containers | ECS on Fargate, EKS | Azure Container Apps, AKS | Cloud Run, GKE |
| Analytics | Athena, Redshift, EMR | Microsoft Fabric, Azure Databricks | BigQuery, Dataproc |
| Networking | Regional VPCs | Regional virtual networks | Global VPC with regional subnets |
| Ecosystem | Largest service catalog and marketplace | Deep Microsoft 365, Windows and .NET integration | Strong data, analytics and Kubernetes tooling |
| Cost model | On-demand, Savings Plans, Reserved Instances | Pay-as-you-go, reservations, savings plan for compute | On-demand, committed use and sustained use discounts |
| Operations | CloudWatch, CloudTrail | Azure Monitor, Activity Log | Cloud Monitoring, Cloud Audit Logs |

Notice that the rows describe equivalents, not identical services. Cloud Run and Azure Container Apps scale to zero; ECS on Fargate keeps a desired number of tasks running. Even inside one row, billing units and limits differ, so compare prices for your workload, not for a row of the table.

## A Practical Scenario

The requirement: **accept audio uploads, transcode them, serve episodes through a CDN and report downloads per episode per day.** Here's the same pipeline on each provider:

| Step | AWS | Azure | Google Cloud |
| --- | --- | --- | --- |
| Upload | S3 presigned URL | Blob Storage SAS token | Cloud Storage signed URL |
| New-file event | S3 event notification to SQS | Event Grid | Pub/Sub notification or Eventarc |
| Transcode | ECS task on Fargate | Container Apps job | Cloud Run service |
| Deliver | CloudFront | Azure Front Door | Cloud CDN |
| Download report | CDN logs in S3, queried with Athena | Front Door logs in Log Analytics | Logs routed to BigQuery |

Even creating the upload bucket shows each provider's hierarchy:

```bash
# AWS: the bucket belongs to the account behind your credentials
aws s3api create-bucket --bucket podcast-uploads-example --region eu-west-1 \
  --create-bucket-configuration LocationConstraint=eu-west-1

# Azure: a storage account inside a resource group, then a container
az group create --name podcast-rg --location westeurope
az storage account create --name podcastuploads01 --resource-group podcast-rg \
  --location westeurope --sku Standard_LRS --kind StorageV2
az storage container create --account-name podcastuploads01 --name uploads --auth-mode login

# Google Cloud: a bucket inside a project
gcloud storage buckets create gs://podcast-uploads-example \
  --project=podcast-prod --location=europe-west1 --uniform-bucket-level-access
```

On AWS, the account your profile points to decides where the bucket lands. On Azure, you name the resource group explicitly. On Google Cloud, the `--project` flag does that job. Get this wrong in a script and you'll create resources in the wrong environment, so make the target explicit in CI.

Now think about where the data lives. If listener analytics already sits in BigQuery, the download report on Google Cloud is a scheduled query. On AWS or Azure, you'd copy log data across clouds every day, paying egress and adding a job that can fail. The reverse holds too: if creators sign in with Entra ID accounts from their media companies, Azure's identity integration saves real work.

Before you commit, narrow the list to regions that meet your data residency rules and offer every service in the table. Price a normal month and a busy one, including CDN egress, which usually dominates for audio downloads, plus logs, support and any discounts. The [AWS Cost Optimization](/handbook/best-practices/aws-cost-optimization/) checklist applies in spirit to all three.

## Which One Should You Choose?

Choose **AWS** when your teams already run AWS accounts, pipelines and on-call runbooks, or when you need the widest range of managed services. Choose **Azure** when your organization governs access through Microsoft Entra ID and relies on Microsoft 365, Windows or .NET. Choose **Google Cloud** when your important data already lives in BigQuery, or when you lean heavily on Kubernetes and serverless containers.

For a new podcast platform with no history, any of the three will do. Pick the one your team can operate confidently at 3 a.m., keep the transcoder in a container so it stays portable, and revisit the choice only if data or identity pulls you strongly elsewhere.

**Related:** [AWS Services](/handbook/cheat-sheets/aws-services/) · [Azure Services](/handbook/cheat-sheets/azure-services/) · [GCP Services](/handbook/cheat-sheets/gcp-services/) · [Cloud Cost Optimization](/handbook/best-practices/cloud-cost-optimization/) · [Zero Trust](/handbook/concepts/zero-trust/) · [Configure Multiple AWS Profiles](/handbook/recipes/configure-multiple-aws-profiles/)

[AWS Regions](https://aws.amazon.com/about-aws/global-infrastructure/regional-product-services/) · [Azure regions](https://azure.microsoft.com/en-us/explore/global-infrastructure/products-by-region/) · [Google Cloud locations](https://cloud.google.com/about/locations)
