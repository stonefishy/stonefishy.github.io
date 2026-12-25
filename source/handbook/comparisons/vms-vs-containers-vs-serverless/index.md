---
title: VMs vs Containers vs Serverless
layout: sheet
area: Cloud
technologies: [Amazon EC2, Docker, AWS Lambda, Linux]
updated: 2026-12-25
choices: ['VMs', 'Containers', 'Serverless']
criteria: ['Custom OS or licensed software', 'Steady, portable services', 'Spiky, event-driven work']
diagramSection: Which One Should You Choose?
description: Compare virtual machines, containers and serverless functions on isolation, startup, density, operations, cost, limits and cold starts, then run one city permit PDF service on each.
---

A city lets residents apply for building permits online. Each submitted application must be turned into a stamped PDF and filed. Most nights see a handful of applications; Monday mornings see hundreds within an hour. The requirement: **render every permit PDF within a minute of submission, without paying for idle servers all week**.

You can run that renderer on a virtual machine, in a container or as a serverless function. Each option moves the line between what you manage and what the provider manages. Let's look at what each one is, where they differ and how the permit service looks on all three.

## Key Points

- A VM virtualizes hardware and runs a full guest OS; a container shares the host kernel and packages only the app and its libraries; a serverless function runs your code on demand on infrastructure you never see.
- Moving from VMs to serverless, startup gets faster and operations lighter, but control and execution limits get tighter.
- VMs and containers bill for provisioned capacity; serverless bills per request and execution time.
- Containers are the most portable unit; serverless code is the most tied to one provider's events and APIs.

## What Are VMs?

A virtual machine is a software-defined computer: a hypervisor such as KVM, Xen or Hyper-V splits a physical host into isolated guests, each with its own kernel and operating system. VMware made x86 virtualization mainstream around 2000, and Amazon EC2 made VMs rentable by the hour in 2006. You choose the OS, install packages, patch it and decide how many to run. Strong isolation and full control are the point; you also own everything above the hypervisor.

## What Are Containers?

A container is an isolated process on a shared Linux kernel. Namespaces give it its own view of files, processes and network; cgroups limit its CPU and memory. Docker, released in 2013, made the image format and tooling popular, and the OCI specifications now standardize them. An image holds your app and its user-space dependencies, so it runs the same on a laptop, a VM or a managed service such as Amazon ECS. For the mechanics, see [Containers](/handbook/concepts/containers/).

## What Is Serverless?

Serverless, in its function-as-a-service form, means you upload a function and the platform runs it in response to events: an HTTP request, a queue message, a file upload. AWS Lambda launched in 2014; Azure Functions and Google Cloud Run functions are the equivalents. The platform creates execution environments on demand, scales them to zero when idle and bills for requests and execution time. Lambda isolates each environment in a [Firecracker](https://firecracker-microvm.github.io/) microVM. You give up the server, the OS and long-running processes.

## Key Differences

| Dimension | VMs | Containers | Serverless (functions) |
| --- | --- | --- | --- |
| Isolation | Hardware-level; separate kernel per guest. | Process-level; shared host kernel, so kernel bugs matter. | Provider-managed sandbox per execution environment. |
| Startup | Tens of seconds to minutes to boot an OS. | Usually seconds, depending on image pull and app init. | Milliseconds when warm; a cold start adds environment and runtime init. |
| Density | A few to dozens per host. | Many per host or VM. | Not your concern; the provider packs environments. |
| Ops burden | OS patching, agents, capacity and scaling. | Images, an orchestrator or managed service, plus the hosts unless you use Fargate. | Code, configuration and permissions only. |
| Cost model | Per provisioned instance-hour or second, busy or idle. | Per node or per task resources, busy or idle. | Per request and per GB-second; zero when idle. |
| Limits | Whatever the instance size allows. | Whatever the node or task size allows. | Hard caps: Lambda allows up to 10,240 MB memory, 30 minutes per invocation and 6 MB synchronous payloads. |
| Portability | Images move with effort; OS stays yours. | High: OCI images run on any compatible runtime. | Low to medium: handler code is portable, triggers and IAM wiring aren't. |
| Cold starts | Not applicable once running. | Only when scaling out new tasks. | Yes; mitigate with provisioned concurrency or smaller packages. |

Lambda's limits change over time, so check the current [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) before designing around them.

## A Practical Scenario

The requirement: **when an application lands in the `permit-inbox` bucket, render a stamped PDF into `permit-archive`**.

### VM: A Long-Running Worker

On EC2 we install the renderer and run it as a systemd service that polls a queue fed by bucket notifications:

```ini
# /etc/systemd/system/permit-renderer.service
[Unit]
Description=Permit PDF renderer
After=network-online.target

[Service]
User=permits
ExecStart=/opt/permits/venv/bin/python /opt/permits/worker.py --queue permit-submitted
Restart=always

[Install]
WantedBy=multi-user.target
```

It works, and it's the only option if the renderer needs a licensed OS or kernel module. But we size the VM for Monday morning and pay for it all week, patch the OS and add an Auto Scaling group if one instance isn't enough.

### Container: The Same Worker, Packaged

We package the same worker into an image and run it on ECS with Fargate, scaling the service on queue depth:

```dockerfile
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY worker.py render.py ./
USER 1000
CMD ["python", "worker.py", "--queue", "permit-submitted"]
```

Now the renderer runs identically on a developer laptop and in production, and new tasks start in seconds. We still pay for at least one running task unless we configure scale-to-zero, and someone owns the image, the service definition and the scaling policy.

### Serverless: A Function per Upload

With Lambda, the bucket notification invokes a handler directly, and there's no queue to poll:

```python
import boto3
from render import render_permit_pdf

s3 = boto3.client("s3")

def handler(event, context):
    for record in event["Records"]:
        key = record["s3"]["object"]["key"]
        body = s3.get_object(Bucket="permit-inbox", Key=key)["Body"].read()
        pdf = render_permit_pdf(body)
        s3.put_object(Bucket="permit-archive", Key=key.replace(".json", ".pdf"), Body=pdf)
```

On Monday morning Lambda runs many environments in parallel; at night we pay nothing. The trade-offs: the first renders after a quiet period hit cold starts, a large PDF library can slow them further, and a render that ever needs more than the memory or time caps has to move back to a container.

## Which One Should You Choose?

Choose **VMs** when you need a specific OS, kernel settings, licensed software tied to a machine, or long-lived stateful processes you want to control end to end.

Choose **containers** for steady services and workers that should run the same everywhere, especially when you already have an orchestrator or a managed service like ECS, Azure Container Apps or Cloud Run.

Choose **serverless** for spiky, event-driven work with short executions, where scaling to zero matters more than control over the runtime.

For the permit renderer, start with Lambda: the load is spiky, each job is short and the trigger is a bucket event. Package the renderer as a container image (Lambda accepts images up to 10 GB) so that, if renders outgrow Lambda's limits, the same image moves to ECS with little change.

**Related:** [Containers](/handbook/concepts/containers/) · [Kubernetes vs ECS vs Serverless](/handbook/comparisons/kubernetes-vs-ecs-vs-serverless/) · [Docker vs Podman](/handbook/comparisons/docker-vs-podman/) · [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/) · [Cloud Cost Optimization](/handbook/best-practices/cloud-cost-optimization/)

[AWS Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) · [Firecracker](https://firecracker-microvm.github.io/) · [OCI specifications](https://opencontainers.org/) · [Amazon EC2 documentation](https://docs.aws.amazon.com/ec2/)
