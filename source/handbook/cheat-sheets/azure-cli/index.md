---
title: Azure CLI
layout: sheet
technologies: [Azure, Azure CLI]
area: Infrastructure
updated: 2026-12-23
description: Confirm the active subscription, filter Azure CLI output with JMESPath and check resources, storage and policy compliance.
---

You created a resource group in the Azure portal, but `az group list` doesn't show it. Before you suspect anything else, check that the CLI is signed in to the same tenant and subscription. These examples use Bash quoting and were checked against Azure CLI 2.94.

## Check your subscription first

```bash
az version
az login                      # add --use-device-code on a remote machine
az account list --query "[].{name:name, id:id, default:isDefault}" --output table
az account set --subscription "Bike Share Dev"
az account show --output table \
  --query "{subscription:name, tenant:tenantId, user:user.name}"
```

Every command runs against the subscription marked as default. A `--subscription` flag on a single command overrides it.

Defaults can also hide a resource group or location:

```bash
az config get defaults
az config set defaults.group=rg-bikeshare-dev defaults.location=westeurope
az config unset defaults.group
```

If `az config get defaults` shows a group, commands that accept `-g` use it silently.

## Filter results

```bash
az group list --query "[].{name:name, location:location}" --output table
az resource list --tag env=dev --query "[].{name:name, type:type}" --output table
az vm list -g rg-bikeshare-dev --show-details --output table \
  --query "[?powerState=='VM running'].{name:name, size:hardwareProfile.vmSize}"
```

`--query` is a JMESPath expression applied after Azure returns the data. Use double quotes outside and single quotes inside, as above. `--show-details` (`-d`) adds `powerState`, but it makes extra calls and runs slower.

| Option | Purpose |
| --- | --- |
| `--output json` | Preserve structure for another program |
| `--output tsv` | Print bare values for shell variables |
| `--output table` | Read results quickly; nested fields are dropped |
| `--output none` | Hide output when you only need the exit code |
| `--only-show-errors` | Suppress warnings in scripts |
| `--debug` | Show the HTTP requests and the parsed arguments |

Capture a single value with `tsv`, so you don't get quotes around it:

```bash
rg_id=$(az group show -n rg-bikeshare-dev --query id --output tsv)
```

## Storage and policy

```bash
az storage blob list --account-name stbikesharedev --container-name trips \
  --prefix 2026/12/ --auth-mode login --num-results 20 --output table
az policy state summarize -g rg-bikeshare-dev \
  --query "results.nonCompliantResources"
az policy state list -g rg-bikeshare-dev --output table \
  --filter "complianceState eq 'NonCompliant'" \
  --query "[].{resource:resourceId, policy:policyDefinitionName}"
az policy state trigger-scan -g rg-bikeshare-dev --no-wait
```

With `--auth-mode login`, the CLI uses your Microsoft Entra identity instead of an account key, so you need a data role such as Storage Blob Data Reader. An Owner role on the subscription isn't enough by itself.

Compliance results can lag behind a change. `trigger-scan` starts a new evaluation; read [Using Azure Policy to Evaluate Resource Compliance](/2025/12/30/using-azure-policy-evaluate-the-resource-compliance/) for the full picture.

## Clean up

```bash
az group delete -n rg-bikeshare-dev
az group exists -n rg-bikeshare-dev
```

Deleting a group deletes everything in it. Leave out `--yes` so the CLI asks you to confirm.

For inline JSON arguments, PowerShell and Bash quote differently. Put the JSON in a file and pass `@file.json` instead. If you also use AWS, compare with the [AWS CLI](/handbook/cheat-sheets/aws-cli/) cheat sheet.

[Azure CLI reference](https://learn.microsoft.com/en-us/cli/azure/reference-index) · [Quoting differences](https://learn.microsoft.com/en-us/cli/azure/use-azure-cli-successfully-quoting)
