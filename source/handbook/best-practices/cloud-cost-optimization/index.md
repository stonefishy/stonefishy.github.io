---
title: Cloud Cost Optimization
layout: sheet
area: Cloud
technologies: [FinOps, AWS, Azure, GCP]
updated: 2026-12-25
description: Eight FinOps practices that apply across AWS, Azure and Google Cloud, covering shared cost allocation, unit economics, idle resources, right-sizing, commitment and spot discounts, data transfer, storage and analytics costs, and automated guardrails.
---

Cloud cost optimization is the practice of getting the most business value for each unit of cloud spend. The services and discount names differ between providers, but the levers are the same everywhere: know who spends what, stop paying for what you don't use, buy the rest at the right price, and keep data from travelling further than it needs to. This guide applies those levers across AWS, Azure and Google Cloud. For a deeper, AWS-only walkthrough, see [AWS Cost Optimization](/handbook/best-practices/aws-cost-optimization/).

Our example is a retail analytics company. Store transactions land in Azure, where the point-of-sale integration runs on AKS and Azure SQL. Every hour, data is copied to Google Cloud for BigQuery reports and machine learning demand forecasts. The monthly bill across both clouds has grown 40% in six months while the number of stores grew 10%.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Allocate every cost with one shared scheme | The same tag and label keys everywhere; billing exports in one place. | You can't compare or own costs you can't attribute. |
| 2. Track unit economics | Cost per store, transaction or report. | Separates growth from waste. |
| 3. Remove idle and orphaned resources | Unattached disks, old snapshots, idle IPs and environments. | You pay for them every hour and get nothing. |
| 4. Right-size and modernize | Size from utilization; newer and Arm-based instance families. | Over-provisioning is the default. |
| 5. Buy the baseline, rent the bursts | Commitments for steady use; spot for interruptible work. | On-demand prices for everything waste the biggest discounts. |
| 6. Design data placement to limit egress | Keep compute near data; move less, less often, compressed. | Data transfer between regions and clouds adds up fast. |
| 7. Optimize storage and analytics | Lifecycle tiers, partitioned tables, query limits. | Data grows forever unless you decide otherwise. |
| 8. Automate guardrails | Budgets, anomaly alerts, policies and schedules with owners. | Manual reviews find problems a month late. |

## 1. Allocate Every Cost With One Shared Scheme

AWS and Azure call them tags; Google Cloud calls them labels. Each has its own billing format. Without a common scheme, nobody can answer "what does the forecasting product cost?"

✅ **Good:** the same keys in every cloud: `product`, `environment`, `team` and `cost-center`, enforced by policy (AWS tag policies, Azure Policy, Google Cloud organization policies or CI checks). Billing data from both clouds is exported in the [FOCUS](https://focus.finops.org/) format into one analytics dataset, so costs can be compared line by line.

❌ **Bad:** `Team` on Azure, `owner` on Google Cloud, half the resources untagged, and two separate billing consoles that nobody reconciles.

Shared costs, such as the cross-cloud network link, need an agreed split rule, for example by data volume per product.

## 2. Track Unit Economics

A total bill can't tell you whether you're efficient. Divide cost by the unit the business cares about.

✅ **Good**

| Month | Cloud cost | Active stores | Cost per store |
| --- | ---: | ---: | ---: |
| January | $84,000 | 1,000 | $84 |
| June | $117,600 | 1,100 | $107 |

Cost per store rose 27% while the service did the same work. That's the signal to investigate, and the number to report after each fix.

❌ **Bad:** celebrating a 5% cut in the total bill in a month when 15% of stores were closed for renovation.

Pick units that teams can influence, such as cost per thousand transactions processed or per forecast generated.

## 3. Remove Idle and Orphaned Resources

Deleting a VM often leaves its disks, snapshots and public IP behind. Test environments outlive the projects that created them.

✅ **Good:** a weekly report of unattached managed disks and persistent disks, unused public IP addresses, snapshots older than their retention policy, idle load balancers and environments with no deployments in 30 days. Owners get a week to object; then the resources are deleted. Non-production clusters scale to zero outside working hours.

❌ **Bad:** 200 snapshots from a migration two years ago, and a staging AKS cluster with GPU nodes that nobody has logged into since the last proof of concept.

Each provider offers recommendations for this: AWS Trusted Advisor and Compute Optimizer, Azure Advisor, and Google Cloud Recommender. Review them on a schedule rather than once.

## 4. Right-Size and Modernize

Instance sizes are usually chosen at launch, under uncertainty, and never revisited.

✅ **Good:** compare CPU and memory use over at least two weeks, including peaks, with what's provisioned, and resize in steps while watching latency. Move to newer instance generations, which usually give more performance per dollar, and test Arm-based families (AWS Graviton, Azure Cobalt, Google Axion) for workloads that compile cleanly on Arm. In Kubernetes, set requests from measured usage so nodes aren't reserved for capacity that's never used.

❌ **Bad:** every AKS node pool on the size the tutorial suggested, at 15% average CPU, and Pod requests copied between services.

Memory-bound services can look idle on CPU. Check both before shrinking anything.

## 5. Buy the Baseline, Rent the Bursts

All three providers give large discounts for commitment and for interruptible capacity. The trick is to commit only to usage you're sure of, after the earlier steps.

| Need | AWS | Azure | Google Cloud |
| --- | --- | --- | --- |
| Flexible commitment | Compute Savings Plans | Azure savings plan for compute | Spend-based committed use discounts |
| Specific commitment | Reserved Instances, EC2 Instance Savings Plans | Reservations | Resource-based committed use discounts |
| Automatic discount | — | — | Sustained use discounts on eligible machine types |
| Interruptible capacity | Spot Instances | Spot Virtual Machines | Spot VMs |
| Licence reuse | Bring your own licence | Azure Hybrid Benefit | Bring your own licence |

✅ **Good:** cover the steady database and API baseline with one-year commitments sized from the last three months after right-sizing. Run batch forecasting on spot capacity with checkpoints, so an interruption costs minutes of rework. Apply Azure Hybrid Benefit to SQL Server licences the company already owns.

❌ **Bad:** a three-year commitment bought from last year's peak usage, then a migration that leaves half of it unused, or business-critical, non-restartable jobs on spot.

Track commitment utilization and coverage monthly. Unused commitments are pure waste.

## 6. Design Data Placement to Limit Egress

Data moving into a cloud is usually free; moving out, between regions or between clouds usually isn't. In multi-cloud designs, transfer can become one of the largest line items.

✅ **Good:** send aggregated and compressed data to BigQuery hourly instead of copying every raw transaction twice; keep compute in the same region as the data it reads; use private endpoints and gateway endpoints where they avoid NAT processing charges; and serve public content through a CDN.

❌ **Bad:** a forecasting job in Google Cloud that reads raw tables from Azure SQL across the internet every 15 minutes, paying egress on the same rows again and again.

Before adding a second cloud for a workload, price the data movement it needs. It often decides the architecture.

## 7. Optimize Storage and Analytics

Storage costs grow quietly, and analytics engines bill for how much data you scan or how much capacity you reserve.

✅ **Good:** lifecycle policies that move raw files to cooler tiers after 30 days and delete them when they're no longer needed (S3 lifecycle rules, Azure Blob lifecycle management, Cloud Storage lifecycle rules). In BigQuery, partition tables by date and cluster them by store, so a daily report scans one partition. Set a maximum bytes billed on ad hoc queries, and compare on-demand pricing with reserved capacity once usage is steady.

```sql
SELECT store_id, SUM(amount) AS revenue
FROM retail.transactions
WHERE transaction_date = '2026-03-01'
GROUP BY store_id;
```

On a table partitioned by `transaction_date`, this reads one day instead of the whole history.

❌ **Bad:** `SELECT *` over an unpartitioned three-year table behind a dashboard that refreshes every five minutes.

Set retention for logs and backups in every cloud. Many log services keep data indefinitely unless you say otherwise.

## 8. Automate Guardrails

A cost surprise found at month end is a month of spending. Automation catches it within hours and prevents some of it entirely.

✅ **Good:** budgets per product and environment in each cloud, with alerts at forecasted thresholds routed to the owning team; anomaly detection (AWS Cost Anomaly Detection, Azure cost anomaly alerts, Google Cloud's cost anomaly detection); policies that block very large or GPU instance types outside approved projects; and schedules that stop development environments at night.

❌ **Bad:** one company-wide budget email to the finance team, who can't tell which of 300 projects caused the spike.

Review costs in a regular FinOps meeting between engineering, finance and product. The [FinOps Framework](https://www.finops.org/framework/) describes how to grow that practice over time.

Try it with your own data: export last month's billing from each cloud into one table, group by your `product` tag and divide by a business unit. The largest unexplained number is your first target. The [AWS](/handbook/cheat-sheets/aws-services/), [Azure](/handbook/cheat-sheets/azure-services/) and [GCP](/handbook/cheat-sheets/gcp-services/) Services cheat sheets list each provider's cost tools.

[FinOps Framework](https://www.finops.org/framework/) · [FOCUS specification](https://focus.finops.org/) · [AWS Cost Optimization Pillar](https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html) · [Azure Well-Architected cost optimization](https://learn.microsoft.com/en-us/azure/well-architected/cost-optimization/) · [Google Cloud cost optimization](https://cloud.google.com/architecture/framework/cost-optimization)

## Checklist

- Enforce the same tag and label keys in every cloud and export billing in one format.
- Report cost per business unit alongside the total.
- Find and remove unattached disks, old snapshots, idle IPs and abandoned environments.
- Right-size from utilization data and evaluate newer and Arm-based instance families.
- Commit to the optimized baseline, use spot for interruptible work and reuse licences.
- Keep compute near data and reduce cross-region and cross-cloud transfer.
- Apply storage lifecycle and retention rules, and partition and limit analytics queries.
- Automate budgets, anomaly alerts, policies and schedules, each with a named owner.
