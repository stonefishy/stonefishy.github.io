---
title: Terraform vs AWS CDK
layout: sheet
area: Cloud
technologies: [Terraform, AWS CDK, AWS]
updated: 2026-12-25
choices: ['Terraform', 'AWS CDK']
criteria: ['Cross-provider resources', 'AWS application stacks']
diagramSection: Which One Should You Choose?
description: Compare Terraform and the AWS CDK on language, state, providers and refactoring, then build the same photo-thumbnail queue with a dead-letter queue and alarm in each.
---

A photo-sharing app creates thumbnails in the background. Each upload puts a job on an Amazon SQS queue, a worker resizes the image, and failed jobs go to a dead-letter queue (DLQ) with an alarm. You want all of this in code so every environment looks the same.

Terraform and the AWS Cloud Development Kit (CDK) are the two most common choices on AWS. Both will create the queue. The differences show up later: where the link to the real queue is stored, how you review a change and what happens when you rename something. Let's look at each tool, then build the same pipeline in both.

## Key Points

- Terraform describes resources in HCL and records them in a state file that you store and lock. The AWS CDK generates CloudFormation, which tracks the stack for you.
- Terraform reaches far beyond AWS through providers. The CDK focuses on AWS, with high-level constructs that wire permissions and defaults.
- Resource identity is where they differ most: a Terraform address lives in state and moves with `moved` blocks, while a CDK logical ID comes from the construct path.
- Terraform suits shared, multi-provider infrastructure owned by a platform team. The CDK suits AWS-only application stacks written in the app's own language.

## What Is Terraform?

[Terraform](https://developer.hashicorp.com/terraform/intro) is an infrastructure as code (IaC) tool that HashiCorp first released in 2014. Its core model is **declarative configuration plus state**: you describe resources in HashiCorp Configuration Language (HCL), providers translate them into API calls, and a [state file](https://developer.hashicorp.com/terraform/language/state) records which real object each resource address refers to. `terraform plan` compares the configuration, the state and the real infrastructure, and `terraform apply` makes the changes. Thousands of providers cover AWS, Azure, Google Cloud, DNS services, Kubernetes, GitHub and more. Since version 1.6 Terraform uses the Business Source License; the OpenTofu fork remains under MPL 2.0.

## What Is AWS CDK?

The [AWS CDK](https://docs.aws.amazon.com/cdk/v2/guide/home.html) is an open-source framework from AWS, generally available since 2019, with v2 released in late 2021. Its core model is **code that synthesizes CloudFormation**: you compose constructs in TypeScript, JavaScript, Python, Java, C# or Go, `cdk synth` turns them into CloudFormation templates, and `cdk deploy` hands those templates to CloudFormation, which tracks the deployed resources in a stack. Higher-level constructs bundle sensible defaults and permissions, so `queue.grantConsumeMessages(worker)` writes the IAM policy for you.

## Key Differences

| Dimension | Terraform | AWS CDK |
| --- | --- | --- |
| Language model | Declarative HCL with modules, variables and loops. | General-purpose programming languages with classes, tests and packages. |
| Engine and state | Terraform CLI calls provider APIs; you store and lock the state file. | CloudFormation deploys stacks and keeps track of resources for you. |
| Cloud coverage | Many providers, inside and outside AWS. | AWS resources; non-AWS actions need custom resources. |
| Review | `terraform plan` shows creates, updates, replacements and deletes. | `cdk diff` plus CloudFormation change sets. |
| Resource identity | The resource address in state; `moved` blocks change it safely. | The logical ID derived from the construct path. |
| Reuse | Modules from a registry or your own repositories. | Construct libraries published as normal language packages. |
| Speed and scale | Parallel API calls; large states benefit from splitting. | CloudFormation limits apply, such as 500 resources per stack. |
| Operations and cost | Protect the state backend and its credentials, or use a managed service such as HCP Terraform. | No state backend to run; bootstrap each account and Region once. |

## A Practical Scenario

The requirement: **a `thumbnail-jobs` queue with a two-minute visibility timeout, a DLQ after five failed receives, and an alarm when the DLQ isn't empty.**

### Terraform

```hcl
resource "aws_sqs_queue" "thumbnail_dlq" {
  name                      = "thumbnail-jobs-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "thumbnail_jobs" {
  name                       = "thumbnail-jobs"
  visibility_timeout_seconds = 120
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.thumbnail_dlq.arn
    maxReceiveCount     = 5
  })
}

resource "aws_cloudwatch_metric_alarm" "thumbnail_dlq_not_empty" {
  alarm_name          = "thumbnail-jobs-dlq-not-empty"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = aws_sqs_queue.thumbnail_dlq.name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
}
```

Everything is explicit: queue names, the redrive JSON and every alarm field. Run `terraform plan` and you'll see three resources to add.

### AWS CDK (Python)

```python
from aws_cdk import App, Duration, Stack
from aws_cdk import aws_cloudwatch as cloudwatch
from aws_cdk import aws_sqs as sqs
from constructs import Construct


class ThumbnailStack(Stack):
    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)
        dlq = sqs.Queue(self, "ThumbnailDlq", retention_period=Duration.days(14))
        sqs.Queue(
            self,
            "ThumbnailJobs",
            visibility_timeout=Duration.minutes(2),
            dead_letter_queue=sqs.DeadLetterQueue(queue=dlq, max_receive_count=5),
        )
        dlq.metric_approximate_number_of_messages_visible(
            period=Duration.minutes(5), statistic="Maximum"
        ).create_alarm(
            self,
            "ThumbnailDlqNotEmpty",
            threshold=0,
            evaluation_periods=1,
            comparison_operator=cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        )


app = App()
ThumbnailStack(app, "ThumbnailStack")
app.synth()
```

The metric helper fills in the namespace and the `QueueName` dimension for you. Since we didn't set `queue_name`, CloudFormation generates physical names. You could wrap all three resources in a `ThumbnailQueue` construct so the next worker gets its DLQ and alarm automatically.

### Renaming the Queue

Now the team renames the job from "thumbnail" to "resize". In Terraform, renaming `aws_sqs_queue.thumbnail_jobs` to `aws_sqs_queue.resize_jobs` would plan a destroy and a create, losing any waiting jobs. A [`moved` block](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring) updates the state instead:

```hcl
moved {
  from = aws_sqs_queue.thumbnail_jobs
  to   = aws_sqs_queue.resize_jobs
}
```

In CDK, renaming a Python variable changes nothing, but changing the construct ID `ThumbnailJobs` changes the [logical ID](https://docs.aws.amazon.com/cdk/v2/guide/identifiers.html), and CloudFormation plans a replacement. [`cdk refactor`](https://docs.aws.amazon.com/cdk/v2/guide/refactor.html) can map the old ID to the new one. It's still in preview and rejects the refactor if you've also added, removed or modified resources, so deploy those changes separately.

{% image /assets/images/handbook/terraform-cdk-thumbnail-identity.svg, width=640px, alt="Terraform links a resource address to the queue through its state, which a moved block updates, while AWS CDK derives a CloudFormation logical ID from the construct path" %}

Notice where each tool keeps the link to the real queue. Terraform stores it in state, so you edit the state mapping. CDK derives it from your code on every synth, so a new path means a new identity unless you refactor.

## Which One Should You Choose?

Choose **Terraform** when your infrastructure spans more than AWS (DNS hosting, monitoring SaaS, other clouds), when a platform team wants one declarative language and plan format across everything, or when you already have modules and state in place. Choose the **AWS CDK** when an application team ships AWS-only stacks, wants to write infrastructure in the same language as the app and benefits from high-level constructs that wire permissions and defaults for them.

Mixed setups are common: a platform team manages shared networking and DNS with Terraform, and application teams deploy their queues and workers with CDK, passing values between them as outputs. Whichever you pick, try the rename on a disposable queue with a test message in it. If you can explain the preview and still receive that message afterwards, you understand the tool well enough to trust it. For another angle, see [an earlier comparison of Terraform and Pulumi](/2021/07/13/iac-tools-terraform-vs-pulumi/) (in Chinese).

**Related:** [Terraform Cheat Sheet](/handbook/cheat-sheets/terraform/) · [Terraform Best Practices](/handbook/best-practices/terraform/) · [IaC](/handbook/glossary/iac/) · [AWS Services](/handbook/cheat-sheets/aws-services/) · [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/) · [Configure Multiple AWS Profiles](/handbook/recipes/configure-multiple-aws-profiles/)

[Terraform state](https://developer.hashicorp.com/terraform/language/state) · [Terraform module refactoring](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring) · [AWS CDK identifiers](https://docs.aws.amazon.com/cdk/v2/guide/identifiers.html) · [CDK refactoring](https://docs.aws.amazon.com/cdk/v2/guide/refactor.html)
