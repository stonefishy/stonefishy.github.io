---
title: Terraform Examples
layout: sheet
area: Infrastructure
technologies: [Terraform, HCL]
language: HCL
flow: ['api:8080 and web:3000', '2 valid ports', 'Plan: 2 resources to add']
updated: 2025-03-10
description: Validate a typed service map and preview one Terraform resource per stable service name.
---

This Terraform configuration validates a map of service ports and creates one resource per service with `for_each`, so the plan shows `service["api"]` instead of `service[0]`. It also rejects ports outside 1–65535 or with fractions before anything is planned.

## Typed Service Map with Validation

Create `main.tf` in an empty directory using Terraform 1.4 or later. The built-in `terraform_data` resource lets you try the example without a cloud account or an external provider.

```hcl
terraform {
  required_version = ">= 1.4.0"
}

variable "services" {
  type = map(object({ port = number }))
  default = {
    api = { port = 8080 }
    web = { port = 3000 }
  }

  validation {
    condition = alltrue([
      for s in values(var.services) :
      s.port >= 1 && s.port <= 65535 && floor(s.port) == s.port
    ])
    error_message = "Ports must be integers between 1 and 65535."
  }
}
```

## One Resource per Service

Append the following to `main.tf`. For the first service, `each.key` is `api` and `each.value.port` is `8080`. The output collects the resulting strings so you can check them in the plan.

```hcl
resource "terraform_data" "service" {
  for_each = var.services
  input    = "${each.key}:${each.value.port}"
}

output "addresses" {
  value = { for name, service in terraform_data.service : name => service.input }
}
```

## Run It

From that directory, run these commands in Bash:

```bash
terraform init
terraform validate
terraform plan
```

Look for `terraform_data.service["api"]` and `terraform_data.service["web"]`. Terraform proposes two additions and shows `api:8080` and `web:3000` under `addresses`. These are just strings; no application starts and no port opens.

Now try an invalid port:

```bash
terraform plan -var='services={api={port=70000}}'
```

You'll see `Ports must be integers between 1 and 65535.`

## How It Works

- **`floor()` on a number.** Terraform accepts `8080.5` as a `number`. Comparing each port with its rounded-down value rules out fractions, and `alltrue()` requires every service to pass both checks.
- **`validate` versus `plan`.** `terraform validate` succeeded because it checks the configuration. The value `70000` only arrives with `plan`.
- **Stable keys.** After you apply, renaming `api` changes its resource address. Use a `moved` block if you're giving the same service a new name.
- **Overriding the whole map.** Change `70000` to `8081` and `web` disappears from the plan, because a command-line value replaces the entire map. To change just the API port, pass both entries:

```bash
terraform plan -var='services={api={port=8081},web={port=3000}}'
```

If you often override a single port, use `merge()` to combine a map of defaults with your overrides.

[Terraform: for_each](https://developer.hashicorp.com/terraform/language/meta-arguments/for_each) · [terraform_data](https://developer.hashicorp.com/terraform/language/resources/terraform-data)
