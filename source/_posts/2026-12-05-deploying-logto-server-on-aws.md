---
title: Deploying Logto Server on AWS Across Two Availability Zones
date: 2026-12-05 10:47:51
categories: Cloud Native
tags: [Cloud, AWS, Pulumi, Python, Logto]
featured: true
featuredTitle: Deploying Logto on AWS
---

Let's say you've just added social sign-in to your web application. Now you need to support it in your mobile app as well. Since both apps share the same users, do you need to do the work twice?

[Logto](https://docs.logto.io/introduction) is an identity and access management platform. With the open-source edition, you can host your own sign-in service and use it in both apps through OpenID Connect (OIDC) and OAuth 2.0. You can configure social sign-in and multi-factor authentication in Logto, manage users and roles, and issue access tokens for your APIs.

In this blog, we'll take a look at how to deploy Logto Server on AWS using Amazon ECS on Fargate and Amazon RDS for PostgreSQL. We'll start with a single-zone proof of concept (POC) and see what we need to change to run Logto across two Availability Zones.

<!--more-->

## AWS architecture

If you check the internal Application Load Balancer (ALB) in the POC, you'll see two subnets, one in each Availability Zone. So what happens when a user clicks **Sign in** and Zone A is down?

The ALB has nowhere to send the request. The only Logto task runs in Zone A, along with the PostgreSQL instance and the NAT gateway.

Here's how we'd set up Logto across two zones. Notice that either Logto task can handle the sign-in request, but both tasks connect to the same PostgreSQL primary.

{% image /assets/images/logto/aws-two-az.svg, width=960px, alt="Logto on AWS with a private ALB and Fargate tasks across two Availability Zones backed by Multi-AZ PostgreSQL" %}

Let's follow the request from your browser to Logto:

1. The browser resolves `login.example.com` through Route 53 and connects to CloudFront over HTTPS. AWS WAF evaluates the request at CloudFront.
2. CloudFront uses a [VPC origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html) to reach the internal ALB over HTTPS. The ALB doesn't need a public IP address.
3. The ALB checks the host name and forwards the request to port `3001` on a healthy Logto task in either zone.
4. Whichever task gets the request, it uses the same RDS endpoint. If you choose social sign-in, Logto can also contact the provider over HTTPS through the NAT gateway in the task's own zone.

You can see where the NAT gateway comes in here. Logto uses it to reach the social sign-in provider. Your browser doesn't go through it to reach Logto.

## 1. Prepare the VPC and PostgreSQL

First, check whether your AWS Region supports CloudFront VPC origins. You'll need to attach an internet gateway to your virtual private cloud (VPC) and leave an IPv4 address available for CloudFront in the private origin subnet.

You may be wondering why we need an internet gateway when the ALB is internal. CloudFront requires the VPC to have one, but it still connects to the ALB privately.

For example, if your VPC uses `10.0.0.0/16`, you can split the subnets as follows:

| Subnet | Zone A | Zone B | Usage |
| --- | --- | --- | --- |
| Public | `10.0.0.0/24` | `10.0.1.0/24` | One public NAT gateway per zone |
| Private application | `10.0.10.0/24` | `10.0.11.0/24` | Internal ALB and Fargate tasks |
| Private database | `10.0.20.0/24` | `10.0.21.0/24` | RDS DB subnet group |

Now take a look at the route table for the application subnet in Zone B. If `0.0.0.0/0` points to the NAT gateway in Zone A, a new task in Zone B still depends on Zone A to pull the Logto image.

Point that route to the [NAT gateway in the same zone](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html) for each application subnet. In both public subnets, point `0.0.0.0/0` to the internet gateway. If your social sign-in provider asks you to allowlist outbound IP addresses, remember to include both NAT Elastic IP addresses.

For PostgreSQL, add both database subnets to the RDS DB subnet group. There's one more setting to check. Adding the second subnet doesn't give you a standby. If you're using Pulumi with Python, set `multi_az=True` on `aws.rds.Instance` to create a **Multi-AZ DB instance**.

RDS [synchronously replicates changes to a standby](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html) in the other zone. You can't use this standby as a read replica. Connect both tasks to the RDS DNS endpoint rather than a fixed IP address, and allow traffic on port `5432` only from the application and migration task security groups.

## 2. Configure the Logto container

In your ECS task definition, pin the `ghcr.io/logto-io/logto` image to a release you've tested. We'll expose two ports on each container and use the same [Logto configuration](https://docs.logto.io/logto-oss/deployment-and-configuration) for both tasks:

```bash
PORT=3001
ENDPOINT=https://login.example.com
ADMIN_PORT=3002
ADMIN_ENDPOINT=https://admin.example.com
TRUST_PROXY_HEADER=1
```

When a user clicks **Sign in**, your app sends them to `login.example.com`. That's the URL we set in `ENDPOINT`.

When you want to add a sign-in method or configure an application, you use the Logto Admin Console at `admin.example.com`. Setting `ADMIN_ENDPOINT` tells Logto which URL to use. It doesn't make the console publicly accessible.

Since the request comes through a proxy, we set `TRUST_PROXY_HEADER=1` so Logto can use the forwarded headers. To keep clients from bypassing the proxy, allow connections to the container ports only from the ALB security group.

You'll notice that `DB_URL` is missing from the example. Create a dedicated PostgreSQL database and user for Logto, then pass the connection string to the container at runtime.

For example, you can save the complete connection string in AWS Secrets Manager, reference the secret's ARN in the `secrets` section of the ECS container definition and give the task execution role permission to read it. This way, you don't have to put the password in your image or Pulumi code.

### Initialize the database once

In the POC, the container sets up the database when it starts. Now imagine starting both tasks at the same time. Both containers could try to update the same database schema.

Let's move that step to a standalone Fargate task. Give it the same image, database settings and network access as the service. For the Logto image in the POC, we'd run:

```bash
npm run cli db seed -- --swe && npm run alteration deploy latest
```

The seed step is for the initial setup. If you're upgrading Logto, check the migration instructions for that release first, including whether the changes are compatible with the version you're running.

Before you start the service, check the setup task's CloudWatch logs and make sure the container exited with code `0`. Now both service containers only need to run `npm start`.

## 3. Route requests to the Logto service

Remember the two URLs we configured earlier? We can use the host name to decide which port on the Logto container should receive the request.

Create an internal ALB in the two application subnets and add an HTTPS listener on port `443`. Choose a regional AWS Certificate Manager (ACM) certificate that covers the host names you'll forward. For the target groups, choose `ip` since Fargate registers each task's network interface by IP address.

| Host header | Target | When to enable |
| --- | --- | --- |
| `login.example.com` | HTTP `3001` | Normal sign-in traffic |
| `admin.example.com` | HTTP `3002` | Only with restricted administrator access |
| Any other host | Fixed `404` response | Default listener action |

One detail that's easy to miss is the health check. Logto can return `204` for `/api/status`. If the login target group only accepts `200`, the ALB can mark a healthy task as unhealthy. Set the health check path to `/api/status` and include `204` in the success codes.

The POC gives ECS just one application subnet. Let's add the second subnet and ask ECS to run two tasks. In this Pulumi Python example, we've already defined the cluster, task definition, login listener rule and target group.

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

Make sure `container_name` matches the name in your task definition. If you enable the Admin Console, register the `3002` target group with the service as well and add its listener rule to the dependencies.

Does `desired_count=2` mean you'll always have one task in each zone? It only tells ECS how many tasks to keep running. Check [ECS Availability Zone rebalancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-rebalancing.html), then open the ECS console to see where the two tasks are running.

## 4. Configure CloudFront and Route 53

Now that the ALB knows where to send the request, let's connect CloudFront to it. Create a VPC origin for the internal ALB and select **HTTPS only**. Once the origin is available, use its service-managed security group to allow inbound HTTPS traffic to the ALB only from CloudFront.

Here are the settings to check when you create the distribution:

- **Certificate**: Request the [CloudFront viewer certificate in `us-east-1`](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html). This is separate from the regional ALB certificate.
- **Cache policy**: Choose `CachingDisabled`. Two users visiting the same sign-in URL may get different redirects and responses.
- **Origin request policy**: Choose `AllViewer` to forward the original host, cookies and query strings. If the ALB doesn't see `login.example.com`, the request may hit the default rule and return `404`.
- **HTTP methods**: Allow all seven supported methods. You can load the sign-in page with `GET`, but you'll need `POST` to submit the form.

Associate the AWS WAF web ACL with CloudFront. In Route 53, create an alias for `login.example.com` that points to the distribution.

For `admin.example.com`, leave both the listener rule and the DNS record disabled by default. If you need the console, restrict access to trusted administrator networks before you enable the route, especially when setting up the first account. Leaving out the DNS record alone won't prevent access.

## 5. Verify the deployment

Let's check what your application sees when it connects to Logto. Replace `login.example.com` with your own domain and run these two commands:

```bash
base=https://login.example.com
curl -sS -o /dev/null -w '%{http_code}\n' "$base/api/status"
curl -fsS "$base/oidc/.well-known/openid-configuration" | jq -r '.issuer'
```

With the URLs in our example, you should see:

```text
204
https://login.example.com/oidc
```

There's the `204` we added to the ALB health check. It tells us the request reached Logto. The second line shows the OIDC issuer your app will see. If you see the internal ALB name here, check `ENDPOINT` and the forwarded host before you start debugging your application's SDK.

You could get exactly the same output with just one task running. Open the ALB target group and check that you have two healthy IP addresses in different zones.

Next, stop one task in a test environment and click **Sign in** in your app again. Follow the whole process until Logto redirects you back to the registered callback URL. Then check whether ECS has replaced the task you stopped.

Try an RDS failover separately. Existing connections can drop while the standby takes over. Watch the application logs and check that you can sign in again using the same RDS endpoint without changing `DB_URL`.

## Summary

For a POC, running Logto in one zone can save you the cost of a second NAT gateway and an RDS standby.

When your web and mobile apps share the same sign-in service, it's worth checking more than the two subnets on the ALB. Those were already there in the POC. Before you rely on Zone B, check that a new task there can pull the Logto image, reach the social sign-in provider and connect to PostgreSQL without depending on Zone A.
