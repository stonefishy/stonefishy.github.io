---
title: Configure Multiple AWS Profiles
layout: sheet
area: Infrastructure
technologies: [AWS, AWS CLI, IAM Identity Center]
flow: ['Set up dev', 'Reuse SSO for prod', 'Sign in once', 'Check both roles']
updated: 2026-10-28
description: Share an IAM Identity Center session across two AWS CLI profiles and verify the selected role before use.
---

You want to compare the configuration of a Lambda function in development and production. Both functions have the same name, but they're in different AWS accounts. Do you need to sign out of one account before you can check the other?

If you access both accounts through the same IAM Identity Center session, you can sign in once. We'll configure two AWS CLI profiles, `dev` and `prod-read`, and check which role each one uses.

## 1. Configure the first profile

You'll need AWS CLI v2, a browser and access to both accounts through IAM Identity Center. Ask your administrator for the SSO start URL and the region where Identity Center is configured. Check the existing profile names first so you don't overwrite one.

```bash
aws --version
aws configure list-profiles
aws configure sso --profile dev
```

When the wizard asks for an SSO session name, enter `company`. Provide the start URL and SSO region, sign in through the browser and choose your development account and role.

Why does the wizard ask you for a region again? The first region is for IAM Identity Center. For the default client region, enter the region where you deployed the development function, for example `us-west-2`.

## 2. Reuse the session

Run the wizard again. This time, use the same session name, `company`, but select the production account and its read-only permission set.

```bash
aws configure sso --profile prod-read
aws configure list-profiles
```

You should now see both names in the profile list. Open `~/.aws/config` (Windows: `%UserProfile%\.aws\config`). Look for one `[sso-session company]` section and two profiles that refer to it. Here's an example of the profile sections. Keep the actual IDs and role names the wizard wrote for you.

```ini
[profile dev]
sso_session = company
sso_account_id = 111111111111
sso_role_name = Developer
region = us-west-2

[profile prod-read]
sso_session = company
sso_account_id = 222222222222
sso_role_name = ReadOnlyAccess
region = us-east-1
```

{% image /assets/images/handbook/aws-sso-shared-session.svg, width=640px, alt="The dev and prod-read profiles both point to the company sso-session, so one sign-in covers both" %}

Each profile holds its own account, role and region. Neither holds a sign-in. When you pass `--profile prod-read`, the CLI follows `sso_session = company` to find the token. That's why signing in through one profile also works for the other.

## 3. Confirm both identities

The next time you start work, sign in with `dev`. Now try asking AWS who you are, once with each profile:

```bash
aws sso login --profile dev
aws sts get-caller-identity --profile dev --query '[Account,Arn]'
aws sts get-caller-identity --profile prod-read --query '[Account,Arn]'
```

The first call returns something like this. The values are illustrative; your role name gets a generated suffix and the session name is usually your user name:

```json
[
    "111111111111",
    "arn:aws:sts::111111111111:assumed-role/AWSReservedSSO_Developer_0123456789abcdef/alex"
]
```

Notice that we didn't run a second `aws sso login` for `prod-read`. With the example above, the first result should show account `111111111111` and the second `222222222222`. Check the assumed role in each ARN as well. If either doesn't match your assignment, stop and correct the profile. Calling a profile `prod-read` doesn't make it read-only. The permission set determines what you can do.

Now you can run the same Lambda command with `--profile dev` and `--profile prod-read`. If you rely on the regions we configured earlier, leave off `--region` so each profile uses its own default. When the shared session expires, sign in again rather than copying cached tokens between machines.

[AWS CLI: Configure IAM Identity Center](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) · [GetCallerIdentity](https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html)
