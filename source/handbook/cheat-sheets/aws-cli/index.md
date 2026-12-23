---
title: AWS CLI
layout: sheet
technologies: [AWS]
legacy: true
area: Infrastructure
updated: 2026-04-01
description: Select a profile, confirm the account and filter AWS CLI v2 output.
---

You can see your EC2 instance in the AWS console, but `aws ec2 describe-instances` returns an empty list. Are you looking at the same account and region in both places?

## Check your account first

Use a configured IAM Identity Center profile. Replace `dev` and `us-east-1` with your own profile and region. These examples use Bash quoting.

```bash
aws --version
aws configure list-profiles
aws sso login --profile dev
aws sts get-caller-identity --profile dev --query Account --output text
```

Compare the account number with the one in the console. Then check the region the CLI will use:

```bash
aws configure list --profile dev
```

The `region` row shows the value and where it came from. If it says `env`, a variable such as `AWS_REGION` is overriding your config file. A `--region` flag on the command overrides both. If you switch accounts often, you can [configure a profile for each account](/handbook/recipes/configure-multiple-aws-profiles/).

## Filter results

```bash
aws ec2 describe-instances --profile dev --region us-east-1 \
  --filters 'Name=instance-state-name,Values=running' \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType]' \
  --output table --no-cli-pager
```

Here `--filters` asks EC2 for running instances only. `--query` tells the CLI which columns to display using JMESPath. If you stopped the instance earlier, remove the `--filters` line and try again.

| Option | Purpose |
| --- | --- |
| `--output json` | Preserve structure for another program |
| `--output text` | Print tab-separated fields |
| `--max-items 10` | Limit total items on supported paginated operations |
| `--page-size 10` | Change service request size, not the total limit |
| `--no-cli-pager` | Print directly without opening a pager |

## Storage and logs

```bash
aws s3 ls s3://example-bucket/reports/ --profile dev
aws s3 sync ./reports s3://example-bucket/reports/ --dryrun --profile dev
aws logs tail /aws/lambda/example --since 10m --profile dev --region us-east-1
```

Replace the bucket and log group names. With `--dryrun` you can see which files would go from `./reports` to S3 before you upload anything. Check both paths and avoid sharing raw logs.

If the destination bucket belongs to another account, see [Copying S3 objects between AWS accounts](/2025/07/02/copying-aws-s3-object-from-one-account-to-another-account/).

[AWS CLI v2 reference](https://docs.aws.amazon.com/cli/latest/reference/)
