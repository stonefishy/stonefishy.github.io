---
title: Terraform Commands
layout: sheet
technologies: [Terraform]
legacy: true
area: Infrastructure
updated: 2026-10-30
description: Check configuration, review a saved plan and inspect managed resources.
---

Terraform reports one resource to add and one to destroy. Are you creating a new database and removing an old one, or replacing the database your application is using? Look for `-/+` next to the resource address.

## From configuration to a reviewed plan

Run these in the root module. Confirm the backend, provider account and target region before planning. Terraform workspaces separate state, not credentials.

```bash
terraform fmt -check -recursive
terraform init
terraform validate
terraform workspace show
terraform plan -out=review.tfplan
terraform show review.tfplan
```

`fmt -check` reports formatting differences without rewriting files. `init` prepares the backend, modules and providers. `validate` checks configuration consistency, not whether the cloud will accept the changes.

## Read the symbols

| Plan symbol | Action |
| --- | --- |
| `+` | Create |
| `~` | Update in place |
| `-` | Destroy |
| `-/+` | Destroy, then create a replacement |
| `+/-` | Create a replacement before destroying the old object |

For a replacement, look for the attribute marked `forces replacement`. Is that the setting you meant to change? Even with `+/-`, creating the new database first doesn't copy your data.

`terraform apply review.tfplan` executes the saved plan **without another approval prompt**. Only run it after approval. Keep plans and state private; they can contain sensitive values.

{% image /assets/images/handbook/terraform-saved-plan-flow.svg, width=640px, alt="terraform plan writes review.tfplan from configuration, state and real resources; apply changes resources and records them in state" %}

What if someone else applies a change while your plan is waiting for review? Terraform compares the saved plan with the current state and refuses to apply a stale plan. Run `terraform plan -out=review.tfplan` again and review the new output.

## Inspect before changing

| Task | Command |
| --- | --- |
| List tracked addresses | `terraform state list` |
| Inspect one address | `terraform state show aws_instance.web` |
| List required providers | `terraform providers` |
| Preview drift without proposing infrastructure changes | `terraform plan -refresh-only` |
| Check formatting and rewrite locally | `terraform fmt -recursive` |

For automation, `terraform plan -detailed-exitcode` returns **0** for no change, **1** for error and **2** for a non-empty plan.

[Terraform CLI documentation](https://developer.hashicorp.com/terraform/cli/commands)
