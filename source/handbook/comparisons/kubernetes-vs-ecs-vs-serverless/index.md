---
title: Kubernetes vs ECS vs Serverless
layout: sheet
area: Cloud
technologies: [Kubernetes, Amazon EKS, Amazon ECS, AWS Fargate, AWS Lambda]
updated: 2026-12-25
choices: ['Kubernetes', 'ECS', 'Serverless']
criteria: ['Portability, platform team', 'AWS-only, small team', 'Spiky or event-driven load']
diagramSection: Which One Should You Choose?
description: Compare Kubernetes on EKS, Amazon ECS on Fargate and AWS Lambda on control, portability, operational effort, scaling, cost and team skills, then deploy one game leaderboard API on each.
---

A small game studio is launching a mobile puzzle game. Its leaderboard API accepts scores and returns the top players. Traffic is quiet most of the week and jumps when a new level ships or a streamer plays the game. The requirement: **run the leaderboard API on AWS, scale it automatically with load and keep the platform work small enough for a team of four**.

All three of Kubernetes, ECS and Lambda can run it. They differ in how much of the platform you control, and therefore how much of it you operate. Let's look at what each one is, where they differ and what deploying the API looks like on each.

## Key Points

- Kubernetes (EKS on AWS) gives you the most control and portability, and the most to learn and operate.
- Amazon ECS is AWS's own container orchestrator: simpler, deeply integrated with AWS and free apart from the compute you run; Fargate removes the servers too.
- Lambda runs functions per request with no cluster at all, scales to zero and bills per use, within fixed execution limits.
- Other clouds have close equivalents: AKS and GKE for Kubernetes, Azure Container Apps and Cloud Run for managed containers, Azure Functions and Cloud Run functions for serverless.

## What Is Kubernetes (EKS)?

[Kubernetes](https://kubernetes.io/docs/concepts/overview/) is an open-source container orchestrator that Google released in 2014 and donated to the Cloud Native Computing Foundation. You declare the desired state (Deployments, Services, autoscalers) and controllers keep the cluster matching it. Amazon EKS runs the control plane for you and charges [$0.10 per cluster per hour](https://aws.amazon.com/eks/pricing/) under standard version support; you still choose and pay for nodes (EC2, Fargate or EKS Auto Mode), and you own add-ons, upgrades and the cluster's security model. The payoff is a huge ecosystem (Helm, operators, service meshes, GitOps) and manifests that run on any conformant cluster.

## What Is Amazon ECS?

[Amazon ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html) is AWS's managed container orchestrator, announced in 2014. You describe containers in a task definition and run them as services behind a load balancer. There's [no extra charge for ECS orchestration](https://aws.amazon.com/ecs/pricing/); you pay for the EC2 instances or Fargate tasks underneath. With Fargate, each task gets its own isolated compute and you never manage hosts. ECS uses IAM roles, CloudWatch, ALB and Auto Scaling directly, with far fewer concepts than Kubernetes, but its APIs exist only on AWS.

## What Is Serverless (Lambda)?

[AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html), introduced in 2014, runs a function for each event, such as an HTTP request through API Gateway, and scales execution environments automatically, down to zero. You pay per request and per GB-second of execution. The trade-off is fixed limits: up to 10,240 MB of memory, a maximum timeout of [30 minutes](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) and 6 MB synchronous payloads, plus cold starts when new environments start.

## Key Differences

| Dimension | Kubernetes (EKS) | Amazon ECS (Fargate) | Serverless (Lambda) |
| --- | --- | --- | --- |
| Control | Full: scheduling, networking, sidecars, custom controllers. | Task and service level; AWS owns the scheduler. | Function code, memory, timeout and concurrency only. |
| Portability | High: the same manifests run on AKS, GKE or on-premises. | Container images port; task definitions and services don't. | Handler logic ports; triggers and wiring are AWS-specific. |
| Operational effort | Highest: version upgrades (EKS standard support lasts 14 months), add-ons, node and policy management. | Low: no control plane; with Fargate, no hosts. | Lowest: no servers or images to run (unless you deploy images). |
| Scaling | HPA for pods plus a node autoscaler such as Karpenter or Auto Mode. | Service Auto Scaling on CPU, memory, request count or custom metrics. | Automatic per request, up to account concurrency quotas. |
| Cost | Cluster fee plus nodes; cheapest at high, steady utilization. | Per task vCPU and memory, busy or idle. | Per request and duration; nothing when idle, expensive at constant high load. |
| Ecosystem | Largest: Helm, operators, Argo CD, service mesh, CNCF tools. | AWS-native: CloudFormation, CDK, Service Connect. | AWS-native: SAM, event sources, Powertools. |
| Team skills | Needs real Kubernetes expertise, ideally a platform team. | Comfortable for most AWS developers. | Comfortable for developers; needs event-driven design discipline. |

## A Practical Scenario

The requirement: **run `leaderboard-api` with at least 2 copies, scale up to 20 on load, behind HTTPS**.

### Kubernetes: Deployment Plus HPA

On EKS, a Deployment runs the container and a HorizontalPodAutoscaler scales it on CPU. An Ingress or Gateway (not shown) provides HTTPS through the AWS Load Balancer Controller:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: leaderboard-api
spec:
  replicas: 2
  selector:
    matchLabels: { app: leaderboard-api }
  template:
    metadata:
      labels: { app: leaderboard-api }
    spec:
      containers:
        - name: api
          image: 123456789012.dkr.ecr.eu-west-1.amazonaws.com/leaderboard-api:1.4.0
          ports: [{ containerPort: 8080 }]
          resources:
            requests: { cpu: 250m, memory: 512Mi }
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: leaderboard-api
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: leaderboard-api }
  minReplicas: 2
  maxReplicas: 20
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 60 } }
```

Short and portable, but it assumes a cluster that someone already upgrades, secures and fills with nodes.

### ECS: A Service With Target Tracking

On ECS, the same image runs as a Fargate service behind an Application Load Balancer. After creating the service, we register it with Application Auto Scaling:

```bash
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --resource-id service/games/leaderboard-api \
  --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 --max-capacity 20

aws application-autoscaling put-scaling-policy \
  --service-namespace ecs \
  --resource-id service/games/leaderboard-api \
  --scalable-dimension ecs:service:DesiredCount \
  --policy-name cpu60 --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration \
  '{"TargetValue":60.0,"PredefinedMetricSpecification":{"PredefinedMetricType":"ECSServiceAverageCPUUtilization"}}'
```

There's no cluster to upgrade. Two tasks run around the clock, so we pay for them even on quiet nights.

### Lambda: A Function Behind an HTTP API

With Lambda, there are no copies to count. This AWS SAM template exposes the handler through an API Gateway HTTP API and caps concurrency so a viral spike can't overwhelm the database:

```yaml
Transform: AWS::Serverless-2016-10-31
Resources:
  LeaderboardFunction:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: python3.13
      Handler: app.handler
      CodeUri: src/
      MemorySize: 1024
      Timeout: 10
      ReservedConcurrentExecutions: 100
      Events:
        Scores:
          Type: HttpApi
          Properties: { Path: /scores, Method: ANY }
```

At night the API costs nothing. Watch the database side: 100 concurrent environments can mean 100 database connections, so pair Lambda with DynamoDB or RDS Proxy.

## Which One Should You Choose?

Choose **Kubernetes** when you need portability across clouds or on-premises, run many services that benefit from its ecosystem, or have a platform team to own clusters. Choose **ECS** when you're committed to AWS, want long-running containers with little platform work and your team knows AWS better than Kubernetes. Choose **serverless** for spiky or event-driven workloads with short requests, where scaling to zero matters.

For the studio's leaderboard, start on Lambda: traffic is bursty, requests are short and four people shouldn't run a cluster. If steady traffic later makes per-request pricing expensive, move the same code into a container on ECS with Fargate. Consider EKS only when the studio runs many services and can staff its operation.

**Related:** [VMs vs Containers vs Serverless](/handbook/comparisons/vms-vs-containers-vs-serverless/) · [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/) · [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/) · [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) · [AWS Cost Optimization](/handbook/best-practices/aws-cost-optimization/) · [Kubernetes Cheat Sheet](/handbook/cheat-sheets/kubernetes/)

[Amazon EKS pricing](https://aws.amazon.com/eks/pricing/) · [Amazon ECS pricing](https://aws.amazon.com/ecs/pricing/) · [AWS Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) · [Kubernetes HPA](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)
