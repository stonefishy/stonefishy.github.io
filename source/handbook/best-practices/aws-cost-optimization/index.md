---
title: AWS Cost Optimization
layout: sheet
area: Cloud
technologies: [AWS, CloudWatch, FinOps]
updated: 2026-12-25
description: Eight practices for lowering AWS spend without hurting reliability, from cost allocation and unit cost to right-sizing, pricing models, storage lifecycles and budget alerts.
---

AWS cost optimization means paying only for the capacity that delivers value, without missing the latency and reliability targets your users depend on. The hard part is rarely knowing that Spot or Savings Plans exist. It's knowing which line on the bill to change and proving the change didn't break anything. This guide covers attributing spend, measuring unit cost, finding the right usage type, right-sizing, scaling, choosing pricing models, managing storage and setting alerts.

Our example is a photo-sharing service. Photographers upload albums; queue workers on Amazon ECS generate thumbnails and store them in Amazon S3. This month's bill for the thumbnail pipeline went up by $300.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Attribute every dollar to an owner | Tag workload, environment and team; activate the tags. | Nobody reduces a cost nobody owns. |
| 2. Measure unit cost | Cost per unit of completed work, not just the total. | Separates waste from growth. |
| 3. Find the usage type first | Break increases down by usage type. | The cost may be data transfer, not compute. |
| 4. Right-size from utilization data | At least two weeks of CPU and memory, including peaks. | Averages hide memory-bound workloads. |
| 5. Scale with demand, stop idle resources | Scale on queue depth; switch off non-production at night. | Paying for peak all day is the most common waste. |
| 6. Match pricing models to the workload | Spot for interruptible work; commit to the optimized baseline. | Commitments sized on peaks are wasted. |
| 7. Set storage and log lifecycles | Expire temporary data, tier old data, set log retention. | Storage grows quietly forever by default. |
| 8. Pair budgets and anomaly alerts with an owner | Route alerts to a team that reviews them. | Unread alerts catch nothing. |

## 1. Attribute Every Dollar to an Owner

You can't reduce a cost nobody owns. Tag resources with the workload, environment and team, and use separate accounts for production and development where you can.

✅ **Good:** every resource carries `service=thumbnailer`, `environment=production` and `team=media`, and the tags are activated as cost allocation tags.

❌ **Bad:** a shared account where the largest line item is "EC2-Other" and nobody knows which team started those instances.

One detail that's easy to miss: user-defined tags don't appear in Cost Explorer until you [activate them](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html) in the Billing console, and the data can take up to 24 hours to refresh. If you need older months, check whether you can backfill the tag.

## 2. Measure Unit Cost, Not Just the Total

A rising bill can mean waste or growth. Divide cost by a unit of useful work to tell them apart.

✅ **Good**

| Billing period | Cost | Completed thumbnails | Cost per 1,000 |
| --- | ---: | ---: | ---: |
| Last month | $1,200 | 600,000 | $2.00 |
| This month | $1,500 | 1,000,000 | $1.50 |

The extra $300 bought 400,000 more thumbnails, and each one got cheaper. Count completed thumbnails, not attempts: if a worker fails twice before succeeding, the photographer gets one thumbnail and you pay for three tries.

❌ **Bad:** cutting worker capacity because the total went up, without checking how much work was done.

## 3. Find the Usage Type Before Changing Anything

The same service can grow for very different reasons. Break the cost down by usage type before you touch capacity.

✅ **Good**

```bash
aws ce get-cost-and-usage \
  --time-period Start=2026-11-01,End=2026-12-01 \
  --granularity MONTHLY \
  --metrics AmortizedCost \
  --filter '{"Tags": {"Key": "service", "Values": ["thumbnailer"]}}' \
  --group-by Type=DIMENSION,Key=USAGE_TYPE
```

What if compute barely changed and most of the increase is `NatGateway-Bytes`? The workers download originals from S3 through a NAT gateway, which charges per GB processed. A [gateway VPC endpoint](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html) for S3 has no additional charge and takes that traffic off the NAT gateway.

❌ **Bad:** reducing the worker count when the cost is in data processing.

## 4. Right-Size From Utilization Data

Instance and task sizes are often picked once and never revisited. Compare what you provisioned with what the workload actually uses over a representative period, including peaks.

✅ **Good:** check CPU and memory in CloudWatch over at least two weeks, review [AWS Compute Optimizer](https://docs.aws.amazon.com/compute-optimizer/latest/ug/what-is-compute-optimizer.html) recommendations, then reduce one task size and watch queue age.

❌ **Bad:** halving every task's memory because average CPU is 20%. Thumbnail workers can be memory-bound while CPU looks idle.

For EC2 instances, memory metrics require the CloudWatch agent; without them, recommendations are based on CPU, network and disk only.

## 5. Scale With Demand and Switch Off Idle Resources

Paying for peak capacity all day is the most common waste. Scale on a signal that reflects the work, and stop resources nobody uses.

✅ **Good:** scale workers on queue depth or the age of the oldest message, with a low minimum overnight. Stop development environments outside working hours.

❌ **Bad:** 20 workers running all day because uploads peak for one hour after evening events.

Check the trade-off. If thumbnails need to be ready within a minute of upload, a cold start may be too slow, so keep enough warm capacity for that path.

## 6. Match Pricing Models to the Workload

On-Demand is flexible and the most expensive per hour. Commit to the steady baseline and use Spot for work that can be interrupted.

✅ **Good:** run queue workers on Spot capacity, since an interrupted thumbnail job can be retried. Cover the always-on baseline with a [Compute Savings Plan](https://docs.aws.amazon.com/savingsplans/latest/userguide/what-is-savings-plans.html), sized from the hourly spend left after the optimizations above.

❌ **Bad:** buying a three-year commitment based on last month's peak, then optimizing the workload so you use only half of it.

AWS describes Spot discounts of up to 90% compared with On-Demand, with a [two-minute interruption notice](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-interruptions.html). Make sure workers stop pulling new messages when they receive it.

## 7. Set Storage and Log Lifecycles

Storage grows quietly because nothing ever deletes it. Decide how long each kind of data is needed and in which storage class.

✅ **Good**

```json
{
  "Rules": [
    {
      "ID": "expire-temp-uploads",
      "Filter": {"Prefix": "tmp/"},
      "Status": "Enabled",
      "Expiration": {"Days": 7},
      "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7}
    },
    {
      "ID": "originals-to-ia",
      "Filter": {"Prefix": "originals/"},
      "Status": "Enabled",
      "Transitions": [{"Days": 30, "StorageClass": "STANDARD_IA"}]
    }
  ]
}
```

Apply it with `aws s3api put-bucket-lifecycle-configuration --bucket <bucket> --lifecycle-configuration file://lifecycle.json`. Why not move thumbnails too? Standard-IA bills each object as at least 128 KB, and by default lifecycle rules don't transition objects smaller than that. Set log retention as well, for example `aws logs put-retention-policy --log-group-name /ecs/thumbnailer --retention-in-days 30`.

❌ **Bad:** CloudWatch log groups set to never expire, which is the default, and abandoned multipart uploads kept forever.

## 8. Pair Budgets and Anomaly Alerts With an Owner

A cost surprise found a month later is expensive. Alerts catch it within days, but only if someone acts on them.

✅ **Good:** an [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) alert on the thumbnailer's tag at 80% and 100% of forecast, plus [Cost Anomaly Detection](https://docs.aws.amazon.com/cost-management/latest/userguide/getting-started-ad.html), both routed to the media team's channel.

❌ **Bad:** a budget email sent to a shared inbox nobody reads.

A budget alert doesn't stop spending by itself. Budget actions can apply restrictions, but most teams use alerts to start a review. After each change, compare unit cost on the next bill, including retries and data transfer, and check that the latency target still holds. For the same levers across Azure and Google Cloud, see [Cloud Cost Optimization](/handbook/best-practices/cloud-cost-optimization/). For more cloud context, see the [AWS Services cheat sheet](/handbook/cheat-sheets/aws-services/) and [Deploying Logto Server on AWS](/2026/12/05/deploying-logto-server-on-aws/), which shows how to trace traffic through NAT gateways.

[Cost Optimization Pillar](https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html) · [Cost allocation tags](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/cost-alloc-tags.html) · [Savings Plans](https://docs.aws.amazon.com/savingsplans/latest/userguide/what-is-savings-plans.html) · [S3 lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)

## Checklist

- Tag every resource with workload, environment and owner, and activate the tags.
- Track cost per unit of completed work alongside the total.
- Break increases down by usage type before changing capacity.
- Right-size from at least two weeks of CPU and memory data.
- Scale on queue depth or demand and stop idle non-production resources.
- Use Spot for interruptible work and size commitments from the optimized baseline.
- Set S3 lifecycle rules and log retention for every bucket and log group.
- Route budget and anomaly alerts to a named owner who reviews them.
