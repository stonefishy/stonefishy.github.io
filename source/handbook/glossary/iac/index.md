---
title: IaC
expansion: Infrastructure as Code
layout: sheet
area: Infrastructure
technologies: [IaC, Terraform, AWS CDK, DevOps]
updated: 2026-12-25
description: Learn how IaC describes servers, networks and cloud services in version-controlled files.
---

**Infrastructure as Code (IaC)** is the practice of defining infrastructure such as networks, databases and permissions in files that a tool reads to create and update the real resources.

Instead of clicking through a cloud console, you write the desired state down, review it in a pull request and let a tool apply it. Because the definition lives in Git, you get history, code review and the ability to recreate an environment from scratch. Running the same code against a second account gives you a staging environment that matches production instead of one that drifted by hand.

Most IaC tools are **declarative**: you describe what should exist, and the tool works out the create, update and delete calls. [Terraform](/handbook/cheat-sheets/terraform/) and CloudFormation use their own configuration languages; the AWS CDK and Pulumi let you write the definition in a general-purpose language. Terraform keeps a state file that maps your code to real resource IDs, which is why that state needs a shared, locked backend in a team.

The usual workflow is plan, review, apply. The plan step shows exactly what will change before anything does, and running apply from [CI/CD](/handbook/glossary/ci-cd/) rather than laptops keeps one audited path to production. Changes made by hand afterwards cause drift, which the next plan reveals.

## Example

A museum digitizes its archive and stores the scans in a versioned bucket. The Terraform definition is a few lines:

```hcl
resource "aws_s3_bucket" "archive_scans" {
  bucket = "museum-archive-scans-prod"
}

resource "aws_s3_bucket_versioning" "archive_scans" {
  bucket = aws_s3_bucket.archive_scans.id
  versioning_configuration {
    status = "Enabled"
  }
}
```

`terraform plan` lists the two resources to create; after review, `terraform apply` creates them. Disabling versioning later is a one-line diff that a reviewer can question.

## Related

- [Terraform vs AWS CDK](/handbook/comparisons/terraform-vs-aws-cdk/)
- [Terraform Best Practices](/handbook/best-practices/terraform/)
- [Terraform Cheat Sheet](/handbook/cheat-sheets/terraform/)
- [Terraform: What is Infrastructure as Code?](https://developer.hashicorp.com/terraform/intro)
