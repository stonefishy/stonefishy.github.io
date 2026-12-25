---
title: RBAC
expansion: Role-Based Access Control
layout: sheet
area: Security
technologies: [RBAC, Kubernetes, Security]
updated: 2026-12-25
description: Learn how RBAC grants permissions to roles and gives users access only through the roles they hold.
---

**Role-Based Access Control (RBAC)** is an authorization model in which permissions are granted to roles, and users get permissions only by being assigned those roles.

Instead of maintaining a list of user and permission pairs, you define roles that match job functions, such as viewer, editor or billing admin, and assign people to them. Onboarding and offboarding become adding or removing a role assignment. [NIST](https://csrc.nist.gov/projects/role-based-access-control) formalized the model, and most platforms support it in some form.

RBAC is easy to reason about and to audit: "who can delete invoices?" is answered by listing the roles that have that permission and their members. It struggles when access depends on context, such as "only your own region's records" or "only during business hours". Expressing that with roles leads to role explosion, with one role per combination. That's where [ABAC](/handbook/glossary/abac/) helps, and many systems combine both: roles for broad grants, attribute or ownership checks for the fine-grained ones.

In [Kubernetes RBAC](https://kubernetes.io/docs/reference/access-authn-authz/rbac/), a Role or ClusterRole lists allowed verbs on resources, and a RoleBinding grants it to users, groups or service accounts. Permissions are purely additive; there are no deny rules.

## Example

A game studio lets its build engineers read pods and logs in the `matchmaking` namespace, but not change anything:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
  namespace: matchmaking
rules:
  - apiGroups: [""]
    resources: ["pods", "pods/log"]
    verbs: ["get", "list", "watch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: build-engineers-read-pods
  namespace: matchmaking
subjects:
  - kind: Group
    name: build-engineers
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: pod-reader
  apiGroup: rbac.authorization.k8s.io
```

## Related

- [ABAC](/handbook/glossary/abac/)
- [IAM](/handbook/glossary/iam/)
- [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/)
- [API Security and Secure Coding](/handbook/best-practices/api-security/)
- [Kubernetes: Using RBAC authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/)
