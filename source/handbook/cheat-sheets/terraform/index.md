---
title: Terraform
layout: sheet
technologies: [Terraform]
legacy: true
area: Infrastructure
updated: 2026-12-25
description: Review Terraform's core concepts, HCL building blocks, state, modules and workflow commands, with the pairs that are easy to confuse.
---

What does Terraform actually compare when it builds a plan? Why does renaming a resource destroy it? This sheet explains each Terraform concept in one line, lists the commands that go with it, and collects the pairs that are easy to mix up. It covers Terraform 1.x; OpenTofu, the open-source fork, shares almost all of it.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| Infrastructure as code | Infrastructure described in version-controlled files. | Reviewable, repeatable and reproducible across environments. |
| Declarative model | You describe the desired end state; Terraform works out the steps. | Order comes from references between resources, not from file order. |
| HCL | HashiCorp Configuration Language, the `.tf` file syntax. | JSON (`.tf.json`) also works for generated configuration. |
| Provider | A plugin that talks to an API, such as AWS, Azure, Google Cloud or Kubernetes. | Pin versions in `required_providers`; `.terraform.lock.hcl` records the exact versions. Commit the lock file. |
| Resource | An infrastructure object Terraform creates and manages. | Address: `aws_s3_bucket.logs`. |
| Data source | Reads existing information without managing it. | `data "aws_ami" "ubuntu"` looks up an image ID. |
| State | Terraform's record mapping resource addresses to real object IDs and attributes. | Needed to know what exists. Store it remotely, lock it, encrypt it; it can contain secrets. |
| Backend | Where state is stored and locked. | S3, Azure Storage, Google Cloud Storage or HCP Terraform. |
| Plan | The proposed changes: configuration compared with state and the real infrastructure. | Save with `-out` and apply exactly what was reviewed. |
| Root module | The directory where you run Terraform. | Holds backend and provider configuration. |
| Module | A reusable folder of `.tf` files with inputs and outputs. | Call it with a `module` block; pin a version for registry modules. |
| Workspace (CLI) | A separate state for the same configuration. | Same backend and credentials. Many teams prefer one directory per environment. |
| Dependency graph | Terraform builds a graph from references and runs independent operations in parallel. | `depends_on` adds hidden dependencies; use it sparingly. |
| Drift | Real infrastructure changed outside Terraform. | Detect with `terraform plan -refresh-only`. |

## Configuration Building Blocks

| Block | What it does | Example |
| --- | --- | --- |
| `terraform` | Required Terraform and provider versions, backend. | `required_version = ">= 1.6"` |
| `provider` | Configures a provider: region, credentials, aliases. | `provider "aws" { region = "eu-west-1" }` |
| `resource` | Declares a managed object. | `resource "aws_s3_bucket" "logs" { bucket = "acme-logs" }` |
| `data` | Reads an existing object. | `data "aws_caller_identity" "me" {}` |
| `variable` | An input value with type, default and validation. | `variable "env" { type = string }` |
| `locals` | Named expressions reused in the module. | `locals { name = "${var.env}-api" }` |
| `output` | Exposes values to the caller or the CLI. | `output "url" { value = aws_lb.web.dns_name }` |
| `module` | Calls a child module. | `module "vpc" { source = "terraform-aws-modules/vpc/aws" version = "~> 5.0" }` |
| `import` | Brings an existing object under management (1.5+). | `import { to = aws_s3_bucket.logs  id = "acme-logs" }` |
| `moved` | Records a renamed or moved address so it isn't destroyed (1.1+). | `moved { from = aws_instance.web  to = aws_instance.api }` |
| `removed` | Stops managing an object without destroying it (1.7+). | `removed { from = aws_instance.old  lifecycle { destroy = false } }` |
| `check` | Assertions reported after plan and apply (1.5+). | Health check that an endpoint returns 200. |

Variable values come from, in increasing precedence: defaults, environment variables (`TF_VAR_env`), `terraform.tfvars`, `*.auto.tfvars`, and `-var` or `-var-file` on the command line.

## Meta-Arguments and Lifecycle

| Meta-argument | What it does | Key points |
| --- | --- | --- |
| `count` | Creates N copies, addressed by index: `aws_instance.web[0]`. | Removing a middle item shifts every index after it and recreates those objects. |
| `for_each` | Creates one copy per map key or set element: `aws_instance.web["api"]`. | Stable addresses; preferred for named collections. |
| `depends_on` | Declares a dependency Terraform can't infer. | Overuse makes plans less precise. |
| `provider` | Selects an aliased provider configuration. | Multi-region or multi-account deployments. |
| `create_before_destroy` | Creates the replacement before destroying the old object. | Avoids downtime for replacements; names must not clash. |
| `prevent_destroy` | Makes any plan that would destroy the object fail. | Protects databases and state buckets. |
| `ignore_changes` | Ignores changes to listed attributes. | For attributes changed by autoscaling or other tools. |
| `replace_triggered_by` | Replaces the object when another resource changes. | Recreate instances when a launch template changes. |
| `precondition` / `postcondition` | Custom checks on inputs and results. | Fail early with a clear error message. |

## Workflow Commands

| Task | Command | Key points |
| --- | --- | --- |
| Initialize | `terraform init` | Downloads providers and modules and configures the backend. `-upgrade` updates within constraints. |
| Format | `terraform fmt -recursive` | `-check` in CI reports differences without changing files. |
| Validate | `terraform validate` | Checks syntax and internal consistency, not whether the cloud accepts it. |
| Plan and save | `terraform plan -out=review.tfplan` | Review it with `terraform show review.tfplan`. |
| Apply a saved plan | `terraform apply review.tfplan` | No extra prompt; Terraform refuses a stale plan. |
| Destroy | `terraform destroy` | Same as `terraform plan -destroy` followed by apply. |
| Force replacement | `terraform apply -replace=aws_instance.web` | Replaces the deprecated `terraform taint`. |
| Target one resource | `terraform plan -target=aws_instance.web` | For recovery only; it skips the rest of the graph. |
| Detect drift | `terraform plan -refresh-only` | Shows changes made outside Terraform without proposing fixes. |
| CI exit codes | `terraform plan -detailed-exitcode` | 0 no changes, 1 error, 2 changes present. |
| Show outputs | `terraform output -json` | |
| Interactive expressions | `terraform console` | Test functions and expressions against the state. |
| Dependency graph | `terraform graph` | DOT output for visualization. |
| Run tests | `terraform test` | Runs `.tftest.hcl` files (1.6+). |

{% image /assets/images/handbook/terraform-saved-plan-flow.svg, width=640px, alt="terraform plan writes review.tfplan from configuration and state and real resources; apply changes resources and records them in state" %}

## Reading a Plan

| Symbol | Action |
| --- | --- |
| `+` | Create |
| `~` | Update in place |
| `-` | Destroy |
| `-/+` | Destroy, then create a replacement |
| `+/-` | Create the replacement first, then destroy the old object |
| `<=` | Read a data source |

Look for `# forces replacement` next to an attribute: changing it can't be done in place. Replacing a database doesn't copy its data.

## State Operations

| Task | Command | Key points |
| --- | --- | --- |
| List addresses | `terraform state list` | |
| Show one object | `terraform state show aws_instance.web` | |
| Rename an address | `terraform state mv OLD NEW` | Prefer a `moved` block, which is reviewed in a plan. |
| Stop managing an object | `terraform state rm aws_instance.old` | Prefer a `removed` block. The object keeps running. |
| Import an object | `terraform import ADDRESS ID` | Prefer an `import` block; `terraform plan -generate-config-out=gen.tf` writes the configuration. |
| Pull or push raw state | `terraform state pull` / `push` | Last resort; back up first. |
| Release a stuck lock | `terraform force-unlock LOCK_ID` | Only when no other run is active. |

Never edit the state file by hand. For S3, enable versioning on the state bucket and use `use_lockfile = true` for native locking; DynamoDB locking is deprecated.

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Resource / data source | Creates and manages an object; only reads one. |
| `count` / `for_each` | Index-based addresses that shift; key-based addresses that stay stable. |
| Variable / local / output | Input from the caller; internal named value; value returned to the caller. |
| State / plan | The record of what exists; the proposed changes. |
| `terraform plan` / `terraform plan -refresh-only` | Proposes changes to match configuration; only updates state to match reality. |
| Workspace / separate directories | Same code and backend, separate state; separate code, backend and credentials per environment. |
| `terraform import` command / `import` block | Changes state immediately; is reviewed in a plan and can generate configuration. |
| `state mv` / `moved` block | Manual state edit; refactor recorded in code. |
| `-target` / `-replace` | Plans only part of the graph; forces one object to be recreated. |
| Module / provider | Reusable configuration you write; plugin that talks to an API. |
| Terraform / OpenTofu | HashiCorp's Business Source License product; the MPL-licensed Linux Foundation fork. |
| Terraform / CloudFormation or CDK | Multicloud with its own state; AWS-only, with state managed by AWS. See [Terraform vs AWS CDK](/handbook/comparisons/terraform-vs-aws-cdk/). |
| CLI workspace / HCP Terraform workspace | A separate state file; a managed unit with its own state, variables and run history. |

The [Terraform CLI documentation](https://developer.hashicorp.com/terraform/cli/commands) covers every command and flag.
