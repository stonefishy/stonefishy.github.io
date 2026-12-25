---
title: CRD
expansion: Custom Resource Definition
layout: sheet
area: Containers
technologies: [Kubernetes, CRD, Operators]
updated: 2026-12-25
description: Learn how a CRD adds your own resource type to the Kubernetes API.
---

**Custom Resource Definition (CRD)** is a Kubernetes object that registers a new resource type with the API server, so you can create and manage objects of that type like built-in ones.

Kubernetes ships with resources such as Pods and Deployments. A CRD lets you add your own kind, for example `BackupSchedule`, with a name, an API group, a version and an OpenAPI schema that the API server uses to validate objects. Once the CRD is applied, `kubectl get backupschedules` works, the objects are stored by the API server, and RBAC applies to them like any other resource.

On its own, a custom resource only stores data. The [Kubernetes documentation](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/) notes that it becomes a true declarative API when you pair it with a **custom controller** that watches the objects and makes the real world match them. That pairing is the Operator pattern, and it relies on the same [reconciliation loop](/handbook/concepts/kubernetes-reconciliation-loop/) as the built-in controllers.

CRDs are how most cluster add-ons extend Kubernetes: certificate managers, service meshes and database operators all install their own types. Before you write one, check whether a ConfigMap or a plain service would do; a CRD is worth it when you want declarative, Kubernetes-native management of something.

## Example

A fleet-telematics team wants each database to declare its own backup schedule. The CRD (shortened) registers the type:

```yaml
apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata:
  name: backupschedules.ops.example.com
spec:
  group: ops.example.com
  scope: Namespaced
  names:
    kind: BackupSchedule
    plural: backupschedules
  versions:
    - name: v1
      served: true
      storage: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              properties:
                cron: { type: string }
                retentionDays: { type: integer }
```

A `BackupSchedule` with `cron: "0 2 * * *"` is now a valid object; a controller turns it into backup jobs.

## Related

- [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/)
- [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/)
- [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/)
- [Kubernetes: Extend the API with CRDs](https://kubernetes.io/docs/tasks/extend-kubernetes/custom-resources/custom-resource-definitions/)
