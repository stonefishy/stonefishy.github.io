---
title: Kubernetes
layout: sheet
technologies: [Kubernetes]
legacy: true
area: Containers
updated: 2026-12-24
pinned: 3
description: Look up what each Kubernetes object does, the kubectl commands that go with it, and how to trace a Service to its Pods.
---

You've seen Deployments, ReplicaSets, Services and Ingresses in the same YAML file. Which one actually runs your container, and which one only routes traffic to it? This sheet explains each Kubernetes object in one line, lists the `kubectl` commands you'll use with it, and ends with a quick way to trace a broken Service.

The examples use the namespace `demo` and an app labelled `app=web`. Replace them with your own names.

## How the Pieces Fit

{% image /assets/images/handbook/kubernetes-objects.svg, width=680px, alt="Request path from client through Ingress controller and Service to Pods, and Deployment to ReplicaSet to Pods" %}

Notice the two separate paths. The top path carries traffic: the Ingress controller follows routing rules and forwards requests to a Service, which picks Pods by label. The bottom path keeps Pods alive: a Deployment creates a ReplicaSet, which keeps the requested number of Pods running. The only link between the two paths is the label `app=web`.

## Cluster Architecture

| Component | Runs on | What it does |
| --- | --- | --- |
| kube-apiserver | Control plane | The front door of the cluster. `kubectl` and every controller talk to it. |
| etcd | Control plane | Key-value store holding the cluster state. Back it up. |
| kube-scheduler | Control plane | Picks a Node for each new Pod based on resources, affinity and taints. |
| kube-controller-manager | Control plane | Runs the controllers that keep the actual state matching the desired state. |
| cloud-controller-manager | Control plane | Talks to the cloud provider for load balancers, routes and node lifecycle. |
| kubelet | Every Node | Starts the Pod's containers and reports their health. |
| kube-proxy | Every Node | Programs Service routing rules on the Node. Some network plugins replace it. |
| Container runtime | Every Node | Runs containers, for example containerd or CRI-O. |
| CoreDNS | Cluster add-on | Resolves names such as `web.demo.svc.cluster.local`. |

```bash
kubectl cluster-info
kubectl get nodes -o wide
kubectl get pods -n kube-system
```

## Workloads

| Object | What it is | Common commands |
| --- | --- | --- |
| Pod | The smallest deployable unit: one or more containers sharing a network namespace and volumes. Pods are disposable. | `kubectl get pods -n demo -o wide`<br>`kubectl describe pod POD -n demo` |
| ReplicaSet | Keeps a set number of identical Pods running. You rarely create one directly. | `kubectl get rs -n demo` |
| Deployment | Manages ReplicaSets to give stateless apps rolling updates and rollbacks. | `kubectl rollout status deploy/web -n demo`<br>`kubectl rollout undo deploy/web -n demo` |
| StatefulSet | Pods with stable names (`db-0`, `db-1`) and their own persistent volumes, started in order. | `kubectl get sts -n demo` |
| DaemonSet | Runs one Pod on every (or every matching) Node, such as a log or monitoring agent. | `kubectl get ds -A` |
| Job | Runs Pods until a task completes successfully. | `kubectl create job once --image=busybox -- date` |
| CronJob | Creates a Job on a cron schedule. | `kubectl create job manual --from=cronjob/report -n demo` |
| Init and sidecar containers | Init containers run to completion before the app starts; sidecar containers run alongside it, such as a proxy. | `kubectl logs POD -c CONTAINER -n demo` |
| HorizontalPodAutoscaler | Changes a workload's replica count based on CPU, memory or custom metrics. | `kubectl autoscale deploy/web --min=2 --max=10 --cpu-percent=70 -n demo`<br>`kubectl get hpa -n demo` |

## Networking

| Object | What it is | Common commands |
| --- | --- | --- |
| Service | A stable virtual IP and DNS name in front of Pods selected by label. | `kubectl get svc -n demo`<br>`kubectl expose deploy/web --port=80 --target-port=8080 -n demo` |
| ClusterIP | The default Service type, reachable only inside the cluster. | `kubectl port-forward svc/web 8080:80 -n demo` |
| NodePort | Opens the same port (30000–32767 by default) on every Node. | `kubectl get svc web -n demo -o wide` |
| LoadBalancer | Asks the cloud provider for an external load balancer. | `kubectl get svc web -n demo -w` |
| Headless Service | `clusterIP: None`; DNS returns the Pod IPs directly. Used with StatefulSets. | `kubectl get svc -n demo` |
| EndpointSlice | The list of ready Pod addresses behind a Service. It replaces the deprecated Endpoints API. | `kubectl get endpointslices -n demo -l kubernetes.io/service-name=web` |
| Ingress | HTTP and HTTPS routing rules by host and path. The API is frozen; Kubernetes recommends Gateway API for new work. | `kubectl get ingress -n demo`<br>`kubectl describe ingress web -n demo` |
| Ingress controller | The proxy that reads Ingress rules and actually routes traffic. Ingress does nothing without one. | `kubectl get pods -A -l app.kubernetes.io/component=controller` |
| IngressClass | Says which controller handles a given Ingress. | `kubectl get ingressclass` |
| Gateway API | The successor to Ingress: `GatewayClass`, `Gateway` and route objects such as `HTTPRoute`, with roles split between platform and app teams. | `kubectl get gateway,httproute -A` |
| NetworkPolicy | Allows or denies Pod traffic by label, namespace or IP. Your network plugin must enforce it. | `kubectl get netpol -n demo` |

## Configuration and Storage

| Object | What it is | Common commands |
| --- | --- | --- |
| ConfigMap | Non-secret configuration as key-value pairs or files. | `kubectl create configmap web-config --from-file=app.yaml -n demo` |
| Secret | Sensitive data such as passwords and tokens. Values are base64-encoded, not encrypted, unless you enable encryption at rest. | `kubectl create secret generic db --from-literal=password=CHANGE_ME -n demo` |
| Volume | Storage mounted into a Pod's containers, such as `emptyDir`, a ConfigMap or a PVC. | `kubectl describe pod POD -n demo` |
| PersistentVolume (PV) | A piece of storage in the cluster, created by an admin or dynamically. | `kubectl get pv` |
| PersistentVolumeClaim (PVC) | A Pod's request for storage of a given size and access mode. | `kubectl get pvc -n demo` |
| StorageClass | Describes a type of storage and provisions PVs on demand. | `kubectl get storageclass` |

## Scheduling and Resources

| Concept | What it is | Common commands |
| --- | --- | --- |
| Node | A worker machine (VM or physical) that runs Pods. | `kubectl describe node NODE`<br>`kubectl top nodes` |
| Requests and limits | Requests reserve CPU and memory for scheduling; limits cap usage. Exceeding a memory limit gets the container OOMKilled. | `kubectl top pods -n demo` |
| Taints and tolerations | A taint repels Pods from a Node unless the Pod tolerates it. | `kubectl taint nodes NODE gpu=true:NoSchedule` |
| Node affinity | Attracts Pods to Nodes with matching labels. | `kubectl label nodes NODE disk=ssd` |
| Pod affinity and anti-affinity | Places Pods near or away from other Pods, such as spreading replicas across zones. | `kubectl get pods -n demo -o wide` |
| Probes | Liveness restarts a stuck container; readiness removes a Pod from Service endpoints; startup delays the other checks. | `kubectl describe pod POD -n demo` |
| PodDisruptionBudget | Limits how many Pods can be evicted at once during voluntary disruptions such as node drains. | `kubectl get pdb -n demo` |
| Cordon and drain | Stop scheduling to a Node, then evict its Pods for maintenance. | `kubectl cordon NODE`<br>`kubectl drain NODE --ignore-daemonsets` |

`kubectl top` needs metrics-server or another metrics API in the cluster.

## Organization and Access

| Concept | What it is | Common commands |
| --- | --- | --- |
| Namespace | A scope for names and policies inside one cluster. | `kubectl get ns`<br>`kubectl config set-context --current --namespace=demo` |
| Label and selector | Key-value tags on objects, and queries that match them. Services, ReplicaSets and policies all use selectors. | `kubectl get pods -l app=web --show-labels -n demo` |
| Annotation | Non-identifying metadata read by tools and controllers. | `kubectl annotate deploy/web owner=team-a -n demo` |
| ServiceAccount | The identity a Pod uses to call the API server. | `kubectl create token SA -n demo` |
| Role and ClusterRole | Sets of permissions, in one namespace or cluster-wide. | `kubectl get roles,clusterroles` |
| RoleBinding and ClusterRoleBinding | Grant a Role or ClusterRole to users, groups or ServiceAccounts. | `kubectl auth can-i list pods --as=system:serviceaccount:demo:SA -n demo` |
| ResourceQuota and LimitRange | Cap total resources in a namespace; set default and maximum requests per container. | `kubectl describe quota -n demo` |
| Pod Security Standards | Privileged, baseline and restricted levels enforced per namespace by labels. | `kubectl label ns demo pod-security.kubernetes.io/enforce=restricted` |
| CustomResourceDefinition | Adds your own object types to the Kubernetes API. | `kubectl get crd` |
| Operator | A controller that manages an app through custom resources, such as a database operator. | `kubectl api-resources --api-group=GROUP` |

## Commonly Confused Objects

| Objects | Key difference |
| --- | --- |
| Pod / ReplicaSet / Deployment | A Pod runs containers; a ReplicaSet keeps N Pods; a Deployment manages ReplicaSets for rollouts. Create Deployments. |
| Deployment / StatefulSet | Interchangeable Pods sharing storage; Pods with stable identity and their own volumes. |
| DaemonSet / Deployment | One Pod per Node; a chosen number of Pods anywhere. |
| Service / Ingress | Service is a stable address for Pods at layer 4; Ingress is HTTP routing by host and path in front of Services. |
| Ingress / Ingress controller / Gateway API | Ingress is the rules; the controller is the proxy that applies them; Gateway API is the newer, more expressive replacement. |
| ConfigMap / Secret | Plain configuration; sensitive values with tighter access control. |
| PV / PVC / StorageClass | The storage; a request for storage; the template that creates storage on demand. |
| Liveness / readiness probe | A failed liveness check restarts the container; a failed readiness check only removes it from traffic. |
| Role / ClusterRole | Permissions in one namespace; permissions cluster-wide or reusable across namespaces. |

## kubectl by Task

| Task | Command |
| --- | --- |
| Show and switch context | `kubectl config get-contexts`<br>`kubectl config use-context CONTEXT` |
| List resource types | `kubectl api-resources` |
| Explain a field | `kubectl explain deployment.spec.strategy` |
| List everything in a namespace | `kubectl get all -n demo` |
| Watch changes | `kubectl get pods -n demo -w` |
| Show full YAML | `kubectl get deploy web -n demo -o yaml` |
| Preview and apply changes | `kubectl diff -f deployment.yaml -n demo`<br>`kubectl apply -f deployment.yaml -n demo` |
| Generate YAML without creating | `kubectl create deploy web --image=nginx --dry-run=client -o yaml` |
| Change the image | `kubectl set image deploy/web web=nginx:1.27 -n demo` |
| Scale | `kubectl scale deploy/web --replicas=3 -n demo` |
| Rollout history and undo | `kubectl rollout history deploy/web -n demo`<br>`kubectl rollout undo deploy/web -n demo` |
| Restart Pods | `kubectl rollout restart deploy/web -n demo` |
| Logs | `kubectl logs deploy/web -n demo --tail=50 -f` |
| Shell into a container | `kubectl exec -it POD -n demo -- sh` |
| Debug with a temporary container | `kubectl debug -it POD --image=busybox --target=CONTAINER -n demo` |
| Copy files | `kubectl cp demo/POD:/tmp/app.log ./app.log` |
| Recent events | `kubectl events -n demo` |
| Delete by file | `kubectl delete -f deployment.yaml -n demo` |

`kubectl diff` exits with 1 when there are differences and greater than 1 on errors. A `rollout status` timeout stops your local wait, not the rollout.

## Troubleshoot a Service

All three Pods are `Running`, but you can't reach the app through the Service. Work through these checks in order:

| Check | Command | What to look for |
| --- | --- | --- |
| Right cluster | `kubectl config current-context` | You're not looking at another environment. |
| Service selector and ports | `kubectl describe svc web -n demo` | Selector labels and `targetPort` match the container. |
| Matching Pods | `kubectl get pods -n demo -l app=web --show-labels` | Pods exist with exactly those labels. |
| Ready endpoints | `kubectl get endpointslices -n demo -l kubernetes.io/service-name=web` | Addresses are listed and ready. |
| Readiness failures | `kubectl describe pod POD -n demo` | Probe failures in the events. |
| Crash details | `kubectl logs POD -c CONTAINER -n demo --previous` | Errors from the last terminated container. |

A Deployment and a Service can both be called `web` and still share no Pods. The Service only follows labels, so a selector of `app=web` finds nothing when the Pods are labelled `app=api`.

For the full command list, see the official [kubectl quick reference](https://kubernetes.io/docs/reference/kubectl/quick-reference/). The [Docker cheat sheet](/handbook/cheat-sheets/docker/) covers building the images these Pods run.

