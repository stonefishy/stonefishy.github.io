---
title: IAM
expansion: Identity and Access Management
layout: sheet
area: Security
technologies: [IAM, AWS, Security]
updated: 2026-12-25
description: Learn how IAM decides who an identity is and what it is allowed to do on which resources.
---

**Identity and Access Management (IAM)** is the set of processes and tools that establish who, or what, an identity is and decide what it may do on which resources.

IAM answers two questions. **Authentication** asks who you are, using passwords, MFA, keys or a federated login through [SSO](/handbook/glossary/sso/). **Authorization** asks what you may do, using policies, roles and attributes. Identities aren't only people: service accounts, CI pipelines, virtual machines and functions need identities too, and there are usually more of them than humans.

The term is also the name of cloud services. In [AWS IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html), principals such as users and roles get JSON policies that list allowed or denied actions on resources, optionally with conditions. Requests are denied by default, and an explicit deny overrides any allow, as described in the [policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html).

How you organize permissions is a separate choice: [RBAC](/handbook/glossary/rbac/) grants them through roles, [ABAC](/handbook/glossary/abac/) through attributes. Whatever the model, the same habits apply: grant least privilege, prefer short-lived credentials to long-lived keys, and review who has access regularly.

## Example

A CI pipeline publishes a documentation site to a single S3 bucket. Instead of storing an access key, the pipeline assumes a role through OIDC federation and receives temporary credentials. The role's policy allows only what the upload needs:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::docs-site-prod/*"
    }
  ]
}
```

A sync tool would also need `s3:ListBucket` on the bucket itself. The pipeline can't touch any other bucket, because nothing allows it.

## Related

- [RBAC](/handbook/glossary/rbac/)
- [ABAC](/handbook/glossary/abac/)
- [Zero Trust](/handbook/concepts/zero-trust/)
- [Security cheat sheet](/handbook/cheat-sheets/security/)
- [AWS: What is IAM?](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html)
