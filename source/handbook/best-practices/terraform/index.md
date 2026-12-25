---
title: Terraform Best Practices
layout: sheet
area: Infrastructure
technologies: [Terraform, Infrastructure as Code, AWS]
updated: 2026-12-25
description: Eight practices for Terraform you can change safely, covering remote state, environment separation, version pinning, module design, reviewed plans in CI, secrets, refactoring and drift detection.
---

Terraform turns infrastructure into code you can review and repeat. That only pays off if every change is predictable: you know which state it touches, what the plan will do and who approved it. Most Terraform incidents aren't Terraform bugs. They come from a local state file, a shared state for every environment, an unpinned provider upgrade or an `apply` run from someone's laptop. This guide covers how to structure, version, review and refactor Terraform code safely.

Our example is a survey platform on AWS with development, staging and production environments. Each environment has a VPC, an ECS service for the API, an RDS PostgreSQL database and an S3 bucket for uploaded files. Four engineers change the infrastructure every week.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Store state remotely, locked and protected | Remote backend with locking, versioning, encryption and tight access. | Local or shared-without-locks state gets lost or corrupted. |
| 2. Separate environments and blast radius | One state per environment and component. | A mistake in dev shouldn't be able to touch production. |
| 3. Pin versions | Terraform, providers and modules; commit the lock file. | Upgrades should be deliberate, reviewed changes. |
| 4. Write small modules with clear contracts | Typed, validated inputs; minimal outputs. | Huge or leaky modules are hard to change. |
| 5. Apply only reviewed plans from CI | Saved plan, reviewed, applied by the pipeline. | What you approve should be exactly what runs. |
| 6. Keep secrets out of code and state | Generate or fetch at runtime; ephemeral and write-only values. | State files are read by many people and tools. |
| 7. Refactor in code, protect what matters | `moved`, `import` and `removed` blocks; `prevent_destroy`. | Renames otherwise destroy and recreate resources. |
| 8. Check, test and watch for drift | fmt, validate, lint, policy checks, tests, scheduled drift plans. | Problems are cheapest before `apply`. |

## 1. Store State Remotely, Locked and Protected

State maps every resource in your code to a real object. Lose it and Terraform forgets what it manages; corrupt it and the next plan may try to recreate production.

✅ **Good:** a remote backend with locking, versioning and encryption, and access limited to the CI role and a few administrators:

```hcl
terraform {
  backend "s3" {
    bucket       = "survey-terraform-state"
    key          = "prod/network/terraform.tfstate"
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true
  }
}
```

Enable versioning on the bucket so you can recover an earlier state. The S3 backend's native lock file replaces the older DynamoDB locking, which is deprecated.

❌ **Bad:** `terraform.tfstate` committed to Git, or a shared bucket without locking, where two engineers applying at the same time leave the state inconsistent.

## 2. Separate Environments and Blast Radius

The amount of infrastructure one state file controls is the most that one bad `apply` can damage.

✅ **Good:** one directory and state per environment and per component, sharing modules:

```text
modules/
  network/  service/  database/
envs/
  dev/      network/  service/  database/
  staging/  network/  service/  database/
  prod/     network/  service/  database/
```

Production uses a different AWS account and a different CI role from development. Changing the API service can't touch the database's state.

❌ **Bad:** one root module and one state file for all three environments, or CLI workspaces with a `count = terraform.workspace == "prod" ? 1 : 0` sprinkled through the code. Workspaces share the backend and credentials, so selecting the wrong one is easy.

Split along lines that change at different rates and have different owners. Network rarely changes; the service changes every day.

## 3. Pin Versions

Provider releases add features and occasionally change behaviour. You want upgrades to happen when you choose, in a reviewed pull request.

✅ **Good**

```hcl
terraform {
  required_version = "~> 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
```

Commit `.terraform.lock.hcl`, pin registry modules to a version and Git modules to a tag, and let a tool such as Renovate propose upgrades one at a time.

❌ **Bad:** no version constraints and an ignored lock file, so CI downloads a new major provider version on Monday morning and the plan suddenly wants to replace 40 resources.

## 4. Write Small Modules With Clear Contracts

A module is an API for infrastructure. Its inputs and outputs should be as deliberate as a function signature.

✅ **Good:** a `database` module with typed, documented and validated inputs, sensible secure defaults and only the outputs callers need:

```hcl
variable "instance_class" {
  type        = string
  description = "RDS instance class, for example db.t4g.medium."
  validation {
    condition     = can(regex("^db\\.", var.instance_class))
    error_message = "instance_class must be an RDS class such as db.t4g.medium."
  }
}
```

❌ **Bad:** a "platform" module with 120 variables that creates everything, or a thin wrapper that only passes every argument through to one resource.

Prefer composition: the environment root module wires `network`, `database` and `service` together, passing outputs from one as inputs to the next. Follow HashiCorp's [style guide](https://developer.hashicorp.com/terraform/language/style) for naming and file layout.

## 5. Apply Only Reviewed Plans From CI

The plan is what reviewers approve. Applying anything other than that exact plan defeats the review.

✅ **Good:** on every pull request, CI runs `terraform plan -out=tfplan` and posts the human-readable plan as a comment. After approval and merge, the pipeline applies that saved plan with `terraform apply tfplan`, using a role only the pipeline can assume. Terraform refuses to apply a saved plan if the state has changed since it was created.

❌ **Bad:** an engineer runs `terraform apply -auto-approve` from a laptop with administrator credentials, "just this once" to fix staging.

Read plans for `-/+` (replacement) and `-` (destroy) above all. A replaced database is a new, empty database. The [Terraform cheat sheet](/handbook/cheat-sheets/terraform/) explains every plan symbol.

## 6. Keep Secrets Out of Code and State

Anything Terraform reads or writes can end up in the state file, in plain text, even if you mark it `sensitive`.

✅ **Good:** let AWS manage the database master password with `manage_master_user_password = true`, so it's stored in Secrets Manager and never in Terraform. Where Terraform must pass a secret, use ephemeral values and write-only arguments on Terraform versions and providers that support them, so the value isn't persisted. Mark outputs `sensitive = true` to keep them out of logs.

❌ **Bad:** `password = "Survey2026!"` in `main.tf`, or a `random_password` resource whose result is stored in state that 30 people can read.

Treat state as sensitive regardless: restrict access to the bucket and audit who reads it.

## 7. Refactor in Code and Protect What Matters

Renaming a resource or moving it into a module changes its address. Without telling Terraform, the plan destroys the old object and creates a new one.

✅ **Good:** record refactors in code, where they're reviewed in the plan:

```hcl
moved {
  from = aws_s3_bucket.uploads
  to   = module.storage.aws_s3_bucket.uploads
}
```

Use `import` blocks to adopt existing resources and `removed` blocks to stop managing one without destroying it. Add `lifecycle { prevent_destroy = true }` to the production database and state bucket, and enable deletion protection on the database itself.

❌ **Bad:** renaming `aws_db_instance.main` to `aws_db_instance.primary`, approving a plan with "1 to add, 1 to destroy" without reading it, and losing the production database.

Prefer these blocks to `terraform state mv` and `state rm`, which change state immediately with no review.

## 8. Check, Test and Watch for Drift

Cheap checks catch most mistakes before a plan reaches a reviewer.

✅ **Good:** CI runs `terraform fmt -check`, `terraform validate`, a linter such as TFLint and a policy scanner such as Checkov or Trivy (for example, "S3 buckets must block public access"). Modules have `terraform test` cases. A scheduled job runs `terraform plan -detailed-exitcode` against each environment and alerts on exit code 2, which means the real infrastructure has drifted from the code.

❌ **Bad:** discovering three months later that someone opened port 5432 to the internet in the console, because nothing compares production with the code.

When drift is found, decide deliberately: bring the change into code, or let the next apply revert it.

Try it before your next refactor: rename one resource in a test environment without a `moved` block and read the plan. Then add the block and compare. See [Terraform vs AWS CDK](/handbook/comparisons/terraform-vs-aws-cdk/) and the [Terraform cheat sheet](/handbook/cheat-sheets/terraform/) for related material.

[Terraform style guide](https://developer.hashicorp.com/terraform/language/style) · [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3) · [Refactoring with moved blocks](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring) · [Terraform state](https://developer.hashicorp.com/terraform/language/state)

## Checklist

- Store state in a remote backend with locking, versioning, encryption and restricted access.
- Give each environment and component its own state, account and CI role.
- Pin Terraform, provider and module versions and commit the lock file.
- Design modules with typed, validated inputs and minimal outputs.
- Plan in CI, review the saved plan and let only the pipeline apply it.
- Keep secrets out of code and state, using managed or ephemeral values.
- Use `moved`, `import` and `removed` blocks and protect critical resources.
- Run fmt, validate, lint, policy checks and tests, and schedule drift detection.
