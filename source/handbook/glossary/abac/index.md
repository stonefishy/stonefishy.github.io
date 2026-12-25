---
title: ABAC
expansion: Attribute-Based Access Control
layout: sheet
area: Security
technologies: [ABAC, Security, Authorization]
updated: 2026-12-25
description: Learn how ABAC decides each request by evaluating rules over attributes of the user, the resource and the context.
---

**Attribute-Based Access Control (ABAC)** is an authorization model that decides each request by evaluating rules over attributes of the subject, the resource, the action and the environment.

The attributes describe everything relevant to the decision. Subject attributes might be department, clearance or assigned projects; resource attributes might be owner, classification or tags; environment attributes might be time, network location or whether the device is managed. A policy combines them: "allow reading a document if it belongs to one of the user's projects and the request comes from a managed device". [NIST SP 800-162](https://csrc.nist.gov/pubs/sp/800/162/upd2/final) describes the model in detail.

Compared with [RBAC](/handbook/glossary/rbac/), ABAC needs far fewer roles and covers new resources automatically once they carry the right attributes. The cost is auditability: "who can open this file?" depends on attribute values at request time, so it's harder to answer in advance. The attributes also become security data, so they must come from trusted sources and stay up to date. Many teams use roles for coarse access and attribute conditions on top. AWS, for example, supports [ABAC with tags](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction_attribute-based-access-control.html) on principals and resources, and policy engines such as Open Policy Agent and Cedar evaluate rules like these in application code.

## Example

A law firm's document system lets staff open a file only if it belongs to a matter they're assigned to, it isn't sealed, and they use a managed laptop:

```python
def can_read(user, doc, ctx):
    return (doc["matter"] in user["matters"]
            and doc["classification"] != "sealed"
            and ctx["device_managed"])

paralegal = {"matters": {"M-1042", "M-1077"}}
brief = {"matter": "M-1042", "classification": "internal"}
print(can_read(paralegal, brief, {"device_managed": True}))   # True
print(can_read(paralegal, brief, {"device_managed": False}))  # False
```

Assigning the paralegal to a new matter grants access to all of its documents without creating a role.

## Related

- [RBAC](/handbook/glossary/rbac/)
- [IAM](/handbook/glossary/iam/)
- [Zero Trust](/handbook/concepts/zero-trust/)
- [NIST SP 800-162: Guide to ABAC](https://csrc.nist.gov/pubs/sp/800/162/upd2/final)
