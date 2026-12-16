---
title: Deploying Logto Server on AWS Across Two Availability Zones
date: 2026-12-05 10:47:51
categories: Cloud Native
tags: [Cloud, AWS, Pulumi, Python, Logto]
---

Suppose your web application and mobile app share the same users. You can build a sign-in page for each application, but what happens when you need to add social sign-in or multi-factor authentication to both?

[Logto](https://docs.logto.io/introduction) is an identity and access management platform. You can use its open-source edition to host a common sign-in service, manage users and roles, and issue access tokens for your APIs. Your applications integrate with Logto using OpenID Connect (OIDC) and OAuth 2.0.

In this post, we'll deploy Logto Server on AWS using Amazon ECS Fargate and RDS for PostgreSQL. We'll start with a single-zone proof of concept (POC) and see what needs to change to run it across two Availability Zones.

<!--more-->

## AWS architecture

The POC already has an internal Application Load Balancer (ALB) in two subnets in different Availability Zones. However, the only Logto task, the PostgreSQL instance and the NAT gateway are all in the same zone. If that zone goes down, where can the ALB forward the next sign-in request?

The following diagram shows the **proposed two-zone deployment**. Both Logto tasks serve requests, but only one database instance accepts application connections at a time.

{% image /assets/images/logto/aws-two-az.svg, width=960px, alt="Logto on AWS with a private ALB and Fargate tasks across two Availability Zones backed by Multi-AZ PostgreSQL" %}

Let's follow a sign-in request:

1. The browser resolves `login.example.com` through Route 53 and connects to CloudFront over HTTPS. AWS WAF evaluates the request at CloudFront.
2. CloudFront uses a [VPC origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html) to reach the internal ALB over HTTPS. The ALB doesn't need a public IP address.
3. The ALB checks the host name and forwards the request to port `3001` on a healthy Logto task in either zone.
4. The task connects to the same RDS endpoint as its peer. If the user chooses a social login provider, Logto can also make outbound HTTPS requests through the NAT gateway in its own zone.

The NAT gateways are for **outbound** connections. A browser request doesn't go through a NAT gateway to reach Logto.

## 1. Prepare the VPC and PostgreSQL

Choose an AWS Region that supports CloudFront VPC origins. Attach an internet gateway to the VPC and reserve a free IPv4 address in the private origin subnet for CloudFront. The internet gateway is a prerequisite for the VPC origin, but CloudFront uses a private connection to the ALB.

Here is an example subnet layout for a `10.0.0.0/16` VPC:

| Subnet | Zone A | Zone B | Usage |
| --- | --- | --- | --- |
| Public | `10.0.0.0/24` | `10.0.1.0/24` | One public NAT gateway per zone |
| Private application | `10.0.10.0/24` | `10.0.11.0/24` | Internal ALB and Fargate tasks |
| Private database | `10.0.20.0/24` | `10.0.21.0/24` | RDS DB subnet group |

Route `0.0.0.0/0` from each application subnet to its [local NAT gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html), and from each public subnet to the internet gateway. Otherwise, a task in Zone B might still depend on Zone A to pull the Logto image. If a provider requires an IP allowlist, include both NAT Elastic IP addresses.

Create an RDS for PostgreSQL **Multi-AZ DB instance** with both database subnets in its subnet group. In Pulumi Python, the important change on `aws.rds.Instance` is `multi_az=True`. Adding a second subnet alone doesn't create a standby.

RDS [synchronously replicates changes to a standby](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html) in the other zone. This standby isn't a read replica. Use the RDS DNS endpoint instead of a fixed IP address, and allow PostgreSQL traffic on port `5432` only from the application and migration task security groups.

## 2. Configure the Logto container

Pin a tested release of `ghcr.io/logto-io/logto` in the ECS task definition. Expose two container ports and use the same [Logto configuration](https://docs.logto.io/logto-oss/deployment-and-configuration) for both tasks:

```bash
PORT=3001
ENDPOINT=https://login.example.com
ADMIN_PORT=3002
ADMIN_ENDPOINT=https://admin.example.com
TRUST_PROXY_HEADER=1
```

Why do we need two URLs? `ENDPOINT` is the address your applications use for authentication. `ADMIN_ENDPOINT` is for the Logto Admin Console, where you configure applications and sign-in methods. Setting the second variable doesn't publish the console.

`TRUST_PROXY_HEADER=1` lets Logto use the forwarded request information. Only allow connections to the container ports from the ALB security group, so clients can't bypass the proxy.

Create a dedicated PostgreSQL database and user for Logto. Supply the PostgreSQL connection string as `DB_URL` at runtime. For example, store the complete connection string in AWS Secrets Manager and reference its ARN in the ECS container definition's `secrets` section. Grant the task execution role permission to read that secret. Don't put the password in the image or the Pulumi source code.

### Initialize the database once

The POC runs the database setup commands when the container starts. With two tasks, both containers could try to update the same schema during a deployment.

Instead, run a standalone Fargate task with the same image, database settings and network access. For the Logto image used in the POC, the setup command is:

```bash
npm run cli db seed -- --swe && npm run alteration deploy latest
```

Use the seed step for the initial database setup. For upgrades, check the release's migration instructions and compatibility with the running version first. Wait for the setup container to exit with code `0` and check its CloudWatch logs before starting the service. The long-running containers only need to run `npm start`.

## 3. Route requests to the Logto service

Create an internal ALB in the two application subnets. Add an HTTPS listener on port `443` with a regional AWS Certificate Manager (ACM) certificate covering the host names you forward. Use `ip` target groups because Fargate registers the task network interfaces by IP address.

| Host header | Target | When to enable |
| --- | --- | --- |
| `login.example.com` | HTTP `3001` | Normal sign-in traffic |
| `admin.example.com` | HTTP `3002` | Only with restricted administrator access |
| Any other host | Fixed `404` response | Default listener action |

For the login target group, set the health check path to `/api/status` and include `204` in the success codes. A check that accepts only `200` can mark a working Logto task as unhealthy.

The POC selects one application subnet for ECS. Here is how the relevant Pulumi Python service configuration changes when both subnets are available. The example assumes the cluster, task definition, login listener rule and target group have already been created.

```python
import pulumi
import pulumi_aws as aws

service = aws.ecs.Service(
    "logto",
    cluster=cluster.arn,
    task_definition=task_definition.arn,
    launch_type="FARGATE",
    desired_count=2,
    network_configuration={
        "subnets": [app_subnet_a.id, app_subnet_b.id],
        "security_groups": [task_sg.id],
        "assign_public_ip": False,
    },
    load_balancers=[{
        "target_group_arn": login_group.arn,
        "container_name": "logto",
        "container_port": 3001,
    }],
    health_check_grace_period_seconds=300,
    opts=pulumi.ResourceOptions(depends_on=[login_rule]),
)
```

Match `container_name` to the name in your task definition. If you enable the console, also register the `3002` target group with the service and add its listener rule to the dependencies.

`desired_count=2` tells ECS how many tasks to maintain. It doesn't pin one task to each zone. Check [ECS Availability Zone rebalancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-rebalancing.html) and verify the actual placement in the ECS console.

## 4. Configure CloudFront and Route 53

Create a CloudFront VPC origin for the internal ALB and select HTTPS only. Restrict the ALB's inbound HTTPS traffic to CloudFront using the VPC origin service-managed security group once the origin is available.

Configure the distribution as follows:

- **Certificate**: Request the [CloudFront viewer certificate in `us-east-1`](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html). This is separate from the regional ALB certificate.
- **Cache policy**: Select `CachingDisabled`. Sign-in redirects and responses can depend on the current user.
- **Origin request policy**: Select `AllViewer` to forward the original host, cookies and query strings. Without the original host, the request can fall through to the ALB's default `404` action.
- **HTTP methods**: Allow all seven supported methods. A sign-in form needs `POST`, even if the initial page loads with `GET`.

Associate the AWS WAF web ACL with CloudFront and create a Route 53 alias for `login.example.com` pointing to the distribution. Leave the admin listener rule and DNS record disabled by default. If you need the console, restrict the admin host to trusted administrator networks before enabling the route, especially for the initial account setup. Omitting a DNS record alone isn't access control.

## 5. Verify the deployment

Replace the example domain with your own and run the following commands:

```bash
base=https://login.example.com
curl -sS -o /dev/null -w '%{http_code}\n' "$base/api/status"
curl -fsS "$base/oidc/.well-known/openid-configuration" | jq -r '.issuer'
```

For the configuration above, the expected output is:

```text
204
https://login.example.com/oidc
```

The first check tells you that a request reached Logto. The second tells you which issuer your application will see. If the issuer contains an internal load balancer name, check `ENDPOINT` and the forwarded host before troubleshooting the application SDK.

Neither check proves that both zones are serving traffic. In the ALB target group, verify that two healthy IP addresses belong to different zones. Then, in a test environment, stop one task and repeat a complete sign-in from your application, including the redirect back to the registered callback URL. Check that ECS replaces the stopped task.

Test RDS failover separately. Existing database connections can drop while the standby takes over. Watch the application logs and confirm that new sign-ins recover through the same RDS endpoint without editing `DB_URL`.

## Summary

The interesting part of this deployment is that the ALB already spanned two zones. Adding a second Logto task helps only if it can pull its image, reach external providers and connect to PostgreSQL when the first zone is unavailable. A second NAT gateway and an RDS standby add cost, so a single-zone POC can still make sense. For a shared sign-in service, test those dependencies before relying on the second zone.
