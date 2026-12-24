---
title: AWS Services
layout: sheet
area: Cloud
technologies: [AWS]
updated: 2026-12-24
pinned: 1
description: Look up what each AWS service in the Solutions Architect Professional (SAP-C02) scope does, when an architecture question points to it, and how to tell similar services apart.
---

A scenario mentions "SFTP partners", "overlapping CIDR ranges" and "least operational overhead". Which AWS services is it pointing at? This sheet lists the services in the [SAP-C02 in-scope list](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-02/sap-02-in-scope-services.html), grouped the same way, with one line on what each does and one on when a design question points to it.

Services marked ⚠️ are in maintenance, sunset or full shutdown according to [AWS Lifecycle Changes](https://docs.aws.amazon.com/general/latest/gr/service-lifecycle.html). They can still appear in exam questions, but don't choose them for a new design without checking the recommended alternative.

## Core Concepts

### Account Structure

{% image /assets/images/handbook/aws-organization-hierarchy.svg, width=760px, alt="AWS Organizations hierarchy from the root through OUs to accounts and resources" %}

Notice where each policy sits. SCPs attached to the root or an OU limit every account below them, while IAM policies grant permissions inside one account. The account, not the OU, is the boundary for resources, quotas and billing.

| Concept | What it is | Key points |
| --- | --- | --- |
| AWS Organization | A set of AWS accounts you manage centrally, with consolidated billing. | Use all-features mode to get SCPs and other policies. The default quota is 10 accounts and can be raised. |
| Management account | The account that creates the organization and pays its bills. | SCPs don't restrict it, so keep workloads out of it and delegate administration. |
| Member account | Any other account in the organization. | The main isolation boundary for security, quotas and cost. Use separate accounts per workload and environment. |
| Root | The top container in the organization hierarchy. | Not the same as the root user. Policies attached here apply to every account. |
| Organizational unit (OU) | A container for accounts and other OUs. | Up to five levels of OUs under the root. Each account sits in exactly one OU or in the root. |
| Service control policy (SCP) | Sets the maximum permissions for IAM users and roles in member accounts. | Never grants access: an action needs an IAM allow and no SCP deny. Doesn't apply to service-linked roles. |
| Resource control policy (RCP) | Sets the maximum permissions on resources, such as S3 buckets and KMS keys, in member accounts. | Builds data perimeters, for example denying access from outside the organization. |
| Other organization policies | Tag, backup, AI services opt-out and declarative policies. | Enforce tagging, backup plans and service configuration across accounts. |
| Delegated administrator | A member account allowed to administer an AWS service for the whole organization. | A security account runs GuardDuty and Security Hub, so the management account stays minimal. |
| Root user | The sign-in identity created with each account, with full access. | Protect it with MFA and use it only for tasks that require it. Organizations can manage root access for member accounts centrally. |
| IAM user, group and role | Long-term identities, collections of users, and assumable identities with temporary credentials. | Prefer roles and IAM Identity Center over IAM users with access keys. |
| IAM policy | A JSON document that allows or denies actions on resources. | Identity-based or resource-based; permission boundaries cap a principal. An explicit deny always wins. |
| ARN | Amazon Resource Name, the unique ID of a resource. | Format: `arn:partition:service:region:account-id:resource`. |
| Tags | Key-value labels on resources. | Activate cost allocation tags in Billing; use tags in policy conditions for ABAC. |
| AWS Resource Groups | Views of resources grouped by tag or CloudFormation stack. | Unlike Azure resource groups, they aren't containers or permission boundaries. |
| Landing zone | A pre-configured, governed multi-account environment. | Control Tower creates one with a Security OU holding Log Archive and Audit accounts. |

### Global Infrastructure

| Concept | What it is | Key points |
| --- | --- | --- |
| Partition | A separate group of Regions: `aws`, `aws-cn` and `aws-us-gov`. | Accounts and IAM don't cross partitions. |
| Region | A geographic area containing several Availability Zones. | Most services are regional; IAM, Organizations, Route 53 and CloudFront are global. Data stays in a Region unless you move it. |
| Availability Zone (AZ) | One or more discrete data centres with independent power and networking inside a Region. | Deploy across at least two AZs for high availability. Names such as `us-east-1a` map differently per account; AZ IDs such as `use1-az1` don't. |
| Local Zone | AWS infrastructure in a metro area, attached to a parent Region. | Single-digit-millisecond latency to users in that city. |
| Wavelength Zone | AWS infrastructure inside a telecom 5G network. | Ultra-low latency to mobile devices. |
| Edge location | A point of presence for CloudFront, Route 53 and Global Accelerator. | Far more numerous than Regions; brings content and DNS close to users. |
| Outposts | AWS hardware installed in your data centre. | Same APIs on-premises for latency or data residency. |

### Mapping to Azure and Google Cloud

| AWS | Azure | Google Cloud |
| --- | --- | --- |
| Organization and root | Microsoft Entra tenant and root management group | Organization |
| Organizational unit | Management group | Folder |
| Account | Subscription | Project |
| Tags or Resource Groups | Resource group | Labels |
| SCP and RCP | Azure Policy | Organization policy |
| IAM role | RBAC role assignment, managed identity | IAM role binding, service account |
| Region and Availability Zone | Region and availability zone | Region and zone |

The [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/) comparison explains these differences in more detail.

## Analytics

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon Athena | Serverless SQL queries over data in S3; you pay per data scanned. | Ad hoc queries on S3 logs or a data lake. Use Parquet and partitions to cut cost. |
| AWS Data Exchange | Find and subscribe to third-party data sets. ⚠️ Sunset; end of support February 28, 2028. | Buying external data. New designs: data products on AWS Marketplace. |
| Amazon Data Firehose | Managed delivery of streaming data to S3, Redshift, OpenSearch, Splunk or HTTP endpoints, with buffering and optional transforms. | "Near real-time" loading with no consumers to manage. It can convert records to Parquet. |
| Amazon EMR | Managed Spark, Hadoop, Hive and Presto on EC2, EKS or EMR Serverless. | Moving existing Spark or Hadoop jobs. Run task nodes on Spot to save cost. |
| AWS Glue | Serverless Spark ETL, crawlers and the Glue Data Catalog. | Serverless ETL and a shared metastore for Athena, EMR and Redshift Spectrum. |
| Amazon Kinesis Data Streams | Real-time data stream split into shards, with replay and multiple consumers. | Per-key ordering, custom consumers or replay. Retention ranges from 24 hours to 365 days. |
| AWS Lake Formation | Builds and secures data lakes on the Glue Data Catalog. | Column, row or cell-level permissions and cross-account data lake sharing. |
| Amazon Managed Service for Apache Flink | Managed Apache Flink for stream processing; formerly Kinesis Data Analytics. | Windowed aggregations and anomaly detection on streams. |
| Amazon MSK | Managed Apache Kafka, including MSK Serverless and MSK Connect. | Existing Kafka applications or a requirement for the Kafka protocol. |
| Amazon OpenSearch Service | Managed OpenSearch for full-text search, log analytics and dashboards. | Searching data held in DynamoDB or RDS, or near real-time log analytics. |
| Amazon QuickSight | Serverless BI dashboards with the SPICE in-memory engine. | Dashboards for business users on Athena, Redshift or RDS data. |

## Application Integration

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon AppFlow | No-code data flows between SaaS apps (Salesforce, SAP, ServiceNow) and AWS. | "Move Salesforce data to S3 or Redshift without writing code." |
| AWS AppSync | Managed GraphQL APIs with real-time subscriptions. | GraphQL, real-time updates or one API over several data sources. |
| Amazon EventBridge | Serverless event bus for AWS, SaaS and custom events, plus Scheduler, Pipes and archive/replay. | Content-based routing, SaaS events, cross-account event buses and cron schedules. |
| Amazon MQ | Managed ActiveMQ and RabbitMQ brokers. | Migrating apps that use JMS, AMQP, MQTT or STOMP without rewriting them. |
| Amazon SNS | Pub/sub push to SQS, Lambda, HTTP, email, SMS and mobile; supports FIFO topics. | Fan-out: one message to many subscribers. |
| Amazon SQS | Managed message queue. Standard is at-least-once; FIFO keeps order and deduplicates. | Decoupling, absorbing spikes and scaling workers on queue depth. Add a dead-letter queue. |
| AWS Step Functions | Serverless workflow state machines. Standard runs up to one year; Express suits high-volume runs of up to five minutes. | Orchestrating Lambda and services with retries, branching, human approval or sagas. |

## Blockchain, Business Applications and Media

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon Managed Blockchain | Managed Hyperledger Fabric networks and access to public blockchains. ⚠️ Sunset; end of support September 29, 2027. | Multi-party ledgers with no trusted central owner. |
| Amazon SES | Sends and receives email at scale, with DKIM and dedicated IPs. | Transactional or marketing email. SNS email is only for simple notifications. |
| Amazon Elastic Transcoder | Media file transcoding. ⚠️ Full shutdown on November 13, 2025. | Use AWS Elemental MediaConvert instead. |
| Amazon Kinesis Video Streams | Ingests and stores video from cameras for playback and analysis. | Camera feeds analysed with Rekognition or custom ML. |

## Cloud Financial Management

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS Budgets | Cost, usage and commitment budgets with alerts and actions. | Alerting at a threshold, or automatically applying a restrictive policy or stopping instances. |
| AWS Cost and Usage Report | The most detailed billing data, delivered to S3 (CUR 2.0 through Data Exports). | Chargeback and custom analysis with Athena or QuickSight. |
| AWS Cost Explorer | Visualizes and forecasts cost; shows Savings Plans, RI and rightsizing recommendations. | Finding cost trends and commitment recommendations. |
| Savings Plans | One- or three-year $/hour commitment. Compute Savings Plans cover EC2, Fargate and Lambda; EC2 Instance Savings Plans fix the family and Region. | Steady compute spend. Use Reserved Instances for RDS, ElastiCache, Redshift and OpenSearch. |

## Compute

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS App Runner | Runs a containerized web app from source or image with no infrastructure. ⚠️ Maintenance; closed to new customers. | Existing users only. New designs usually use ECS on Fargate. |
| AWS Auto Scaling | One scaling plan across several resource types (ASGs, ECS, DynamoDB, Aurora replicas). | Coordinated scaling of a whole application. |
| AWS Batch | Managed batch job queues on EC2, Spot, Fargate or EKS. | Jobs that run longer than Lambda's 15 minutes, or large parallel workloads. |
| AWS Elastic Beanstalk | PaaS that provisions and deploys web apps for you. | Quick deployment with little ops. Know its policies: all at once, rolling, rolling with batch, immutable, traffic splitting and blue/green by URL swap. |
| Amazon EC2 | Virtual machines with On-Demand, Savings Plans, Reserved, Spot, Dedicated Instances and Dedicated Hosts. | Full OS control. Dedicated Hosts for per-socket or per-core BYOL; cluster, spread or partition placement groups. |
| Amazon EC2 Auto Scaling | Auto Scaling groups with target tracking, step, scheduled and predictive policies. | Self-healing fleets, mixed instance types with Spot, warm pools and lifecycle hooks. |
| AWS Fargate | Serverless compute for ECS and EKS containers. | Containers without managing servers. |
| AWS Lambda | Event-driven functions, up to 15 minutes and 10,240 MB memory. | Event processing and APIs. Provisioned concurrency or SnapStart for cold starts. |
| Amazon Lightsail | Simple VPS bundles with a fixed monthly price. | Small websites with minimal AWS knowledge, rarely an enterprise answer. |
| AWS Outposts | AWS racks or servers installed in your data centre. | Low latency to on-premises systems or data residency. Compare Local Zones for a nearby metro. |
| AWS Wavelength | Compute inside telecom 5G networks. | Single-digit-millisecond latency to mobile devices. |

## Containers

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon ECR | Private container registry with scanning, replication and pull-through cache. | Storing images; cross-Region or cross-account replication. |
| Amazon ECS | AWS-native container orchestration on EC2 or Fargate. | Simplest AWS-native container platform. Use task roles for permissions. |
| Amazon ECS Anywhere | Runs ECS tasks on your own servers from the ECS control plane. | Hybrid containers managed from AWS. |
| Amazon EKS | Managed Kubernetes control plane with managed nodes, Fargate or Auto Mode. | Kubernetes portability or existing Kubernetes tooling. |
| Amazon EKS Anywhere | EKS-compatible Kubernetes you run on VMware, bare metal and other on-premises platforms. | On-premises Kubernetes consistent with EKS. |
| Amazon EKS Distro | The Kubernetes distribution that EKS uses, for self-managed clusters. | Building your own clusters with EKS's versions and patches. |

## Database

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon Aurora | MySQL- and PostgreSQL-compatible database; six copies of data across three AZs and up to 15 replicas. | High-performance relational. Global Database for cross-Region DR with typically sub-second replication lag. |
| Amazon Aurora Serverless | Aurora capacity that scales automatically in ACUs. | Spiky or unpredictable relational workloads. |
| Amazon DocumentDB | MongoDB-compatible document database. | Migrating MongoDB workloads to a managed service. |
| Amazon DynamoDB | Serverless key-value and document database with single-digit-millisecond latency. | Massive scale; Global Tables for multi-Region writes; DAX for microsecond reads; Streams for change events. |
| Amazon ElastiCache | Managed Valkey, Redis OSS and Memcached. | Caching, sessions and leaderboards to offload a database. |
| Amazon Keyspaces | Serverless Apache Cassandra-compatible (CQL) database. | Migrating Cassandra workloads. |
| Amazon Neptune | Graph database supporting Gremlin, openCypher and SPARQL. | Social graphs, fraud rings and knowledge graphs. |
| Amazon RDS | Managed MySQL, PostgreSQL, MariaDB, Oracle, SQL Server and Db2. | Multi-AZ for HA (synchronous), read replicas for read scaling and cross-Region DR (asynchronous), RDS Proxy for connection pooling. |
| Amazon Redshift | Columnar data warehouse, provisioned or serverless. | OLAP and BI. Spectrum queries S3 directly; data sharing avoids copies. |
| Amazon Timestream | Time-series database. ⚠️ Timestream for LiveAnalytics is in maintenance; Timestream for InfluxDB is the alternative. | IoT and operational metrics over time. |

## Developer Tools

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS CodeArtifact | Managed package repository for npm, Maven, PyPI, NuGet and others. | Private packages and a proxy cache of public repositories. |
| AWS CodeBuild | Managed build and test environments. | CI builds without managing build servers. |
| AWS CodeDeploy | Deploys to EC2, on-premises servers, Lambda and ECS. | In-place or blue/green, with canary or linear traffic shifting and automatic rollback. |
| Amazon CodeGuru | ML code review (Reviewer) and runtime profiling (Profiler). ⚠️ CodeGuru Reviewer is in maintenance. | Finding expensive lines of code in production. |
| AWS CodePipeline | CI/CD release orchestration. | Pipelines that deploy across accounts and Regions. |
| AWS X-Ray | Distributed tracing and service maps. | Finding latency and errors across microservices. |

## End User Computing and Frontend

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon AppStream 2.0 | Streams desktop applications to a browser; now Amazon WorkSpaces Applications. | Delivering one app without a full desktop. |
| Amazon WorkSpaces | Managed virtual desktops. | Remote employees, contractors and secure desktops. |
| AWS Amplify | Builds and hosts full-stack web and mobile apps with Git-based CI/CD. | Fast hosting of SPA and SSR front ends. |
| Amazon API Gateway | Managed REST, HTTP and WebSocket APIs. | Throttling, usage plans, caching, IAM, Cognito or Lambda authorizers; edge-optimized, regional or private endpoints. |
| AWS Device Farm | Tests apps on real mobile devices and desktop browsers. | Testing across many devices. |
| Amazon Pinpoint | Targeted marketing campaigns. ⚠️ Full shutdown on October 30, 2026. | Move to AWS End User Messaging for SMS, voice and push. |

## Internet of Things

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS IoT Core | MQTT message broker, device shadows and a rules engine. | Connecting devices and routing their messages to AWS services. |
| AWS IoT Device Defender | Audits device configuration and detects abnormal behaviour. ⚠️ The Detect feature is in maintenance. | Fleet security audits. |
| AWS IoT Device Management | Registers, organizes and updates device fleets. | Bulk onboarding and over-the-air jobs. |
| AWS IoT Events | Detects state changes from sensor data. ⚠️ Full shutdown on May 20, 2026. | Not for new designs. |
| AWS IoT Greengrass | Runs Lambda functions, containers and ML at the edge, offline if needed. | Local processing on gateways. Use V2; V1 reached end of support. |
| AWS IoT SiteWise | Collects and models industrial equipment data. | Factory telemetry (OPC UA) at scale. |
| AWS IoT Things Graph | Visual IoT workflows. ⚠️ Full shutdown in 2022. | Not for new designs. |
| AWS IoT 1-Click | Simple one-button devices. ⚠️ Full shutdown on January 29, 2025. | Not for new designs. |

## Machine Learning

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon Comprehend | NLP: sentiment, entities, key phrases, language and PII detection. | Analysing reviews, tickets or documents. |
| Amazon Fraud Detector | Managed fraud-detection models. ⚠️ Maintenance. | Payment and sign-up fraud for existing users. |
| Amazon Kendra | ML-powered enterprise search. ⚠️ Maintenance. | Natural-language search across company documents. |
| Amazon Lex | Voice and text chatbots. | Conversational interfaces and contact-centre bots. |
| Amazon Personalize | Real-time recommendations. | "Customers also bought" without building models. |
| Amazon Polly | Text to speech. | Voice output and audio versions of articles. |
| Amazon Rekognition | Image and video analysis: labels, faces, moderation. | Content moderation and identity checks. |
| Amazon SageMaker AI | Builds, trains and deploys custom ML models. | Custom models; real-time, serverless, asynchronous or batch inference. |
| Amazon Textract | Extracts text, forms and tables from scanned documents. | Processing invoices, forms and claims. |
| Amazon Transcribe | Speech to text. | Call transcripts and subtitles. |
| Amazon Translate | Machine translation. | Multilingual content and chat. |

## Management and Governance

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS CloudFormation | Infrastructure as code with stacks, change sets and drift detection. | StackSets deploy to many accounts and Regions; DeletionPolicy keeps data. |
| AWS CloudTrail | Records API calls for audit. | "Who did what?" Organization trails and log file integrity validation. |
| Amazon CloudWatch | Metrics, alarms, dashboards and synthetic canaries. | Monitoring, alarms that trigger scaling or recovery, cross-account observability. |
| Amazon CloudWatch Logs | Central log storage with Logs Insights, metric filters and subscription filters. | Streaming logs to Firehose, Lambda or OpenSearch, or into a central account. |
| AWS CLI | Command-line access to AWS APIs. | Scripting. See the [AWS CLI cheat sheet](/handbook/cheat-sheets/aws-cli/). |
| AWS Compute Optimizer | Rightsizing recommendations for EC2, ASGs, EBS, Lambda, ECS on Fargate and RDS. | Finding over-provisioned resources. |
| AWS Config | Resource configuration history and compliance rules. | Detecting non-compliant resources, with conformance packs, aggregators and auto-remediation. |
| AWS Control Tower | Sets up and governs a multi-account landing zone. | Preventive (SCP), detective (Config) and proactive controls, plus Account Factory. |
| AWS Health Dashboard | AWS events that affect your accounts. | Automating responses to Health events through EventBridge. |
| AWS License Manager | Tracks and enforces software licences. | Oracle, SQL Server and Windows BYOL, especially on Dedicated Hosts. |
| Amazon Managed Grafana | Managed Grafana dashboards. | Visualizing metrics from many sources. |
| Amazon Managed Service for Prometheus | Prometheus-compatible metrics storage. | Container and EKS monitoring with PromQL. |
| AWS Management Console | Web UI for AWS. | Manual operations. |
| AWS Organizations | Groups accounts into OUs with consolidated billing and policies. | SCPs, RCPs, tag and backup policies, and delegated administrators. |
| AWS Proton | Platform templates for self-service deployments. ⚠️ Full shutdown on October 7, 2026. | Not for new designs. |
| AWS Service Catalog | Self-service catalog of approved CloudFormation products. | Letting teams launch approved stacks with launch constraints. |
| Service Quotas | Views quotas and requests increases. | Quota request templates for new accounts; alarms near limits. |
| AWS Systems Manager | Fleet operations: Session Manager, Patch Manager, Run Command, Parameter Store, Automation. | Access without SSH or bastions; patching; managing hybrid servers. |
| AWS Trusted Advisor | Best-practice checks for cost, performance, security, fault tolerance and quotas. | Quick account review. Full checks need Business Support or higher. |
| AWS Well-Architected Tool | Reviews workloads against the six pillars. | Documenting risks and improvement plans. |

## Migration and Transfer

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS Application Discovery Service | Collects on-premises server inventory, utilization and dependencies. ⚠️ Maintenance. | Planning migration waves. |
| AWS Application Migration Service | Continuous block-level replication of servers to EC2; now AWS Transform MGN. | Rehosting (lift-and-shift) with minimal cutover downtime. |
| AWS DMS | Migrates databases with full load plus change data capture. | Minimal-downtime database migration or continuous replication. |
| AWS DataSync | Online transfer from NFS, SMB, HDFS or object storage to S3, EFS or FSx. | Scheduled, verified file transfers over the network. |
| AWS Migration Hub | Tracks migration progress. ⚠️ Maintenance. | Existing users only. |
| AWS SCT | Converts schemas and code between engines, such as Oracle to Aurora PostgreSQL. | Heterogeneous migration, used with DMS. DMS Schema Conversion is the managed option. |
| AWS Snow Family | Rugged devices for offline transfer and edge computing. ⚠️ Several devices, including Snowmobile, are retired; check current availability. | Tens of terabytes or more over a slow link, or disconnected edge sites. |
| AWS Transfer Family | Managed SFTP, FTPS, FTP and AS2 endpoints backed by S3 or EFS. | Partners who must keep using SFTP. |

## Networking and Content Delivery

| Service | What it does | When to pick it |
| --- | --- | --- |
| Amazon CloudFront | CDN with edge caching, OAC for S3, signed URLs, Lambda@Edge and CloudFront Functions. | Caching HTTP content, origin failover and geo restriction. |
| AWS Direct Connect | Dedicated private connection from your network to AWS. | Consistent bandwidth and latency. Not encrypted by default: use MACsec or VPN over DX. Use two locations for resilience. |
| Elastic Load Balancing | ALB (L7), NLB (L4, static IPs) and Gateway Load Balancer (appliances). | ALB for paths, hosts and WAF; NLB for TCP/UDP or PrivateLink; GWLB for firewalls. |
| AWS Global Accelerator | Two static anycast IPs routing over the AWS network to the best Regional endpoint. | Non-HTTP traffic, fixed IPs and fast cross-Region failover. |
| AWS PrivateLink | Private access to a service through interface VPC endpoints. | Exposing a service across VPCs or accounts, even with overlapping CIDRs. |
| Amazon Route 53 | DNS with health checks and many routing policies. | Failover, latency, weighted and geo routing; Resolver endpoints for hybrid DNS. |
| AWS Transit Gateway | Regional hub connecting VPCs, VPNs and Direct Connect. | Many VPCs plus on-premises, transitive routing and route-table segmentation. |
| Amazon VPC | Your isolated network: subnets, route tables, gateways, security groups and NACLs. | Gateway endpoints for S3 and DynamoDB; flow logs; peering is not transitive. |
| AWS VPN | Site-to-Site VPN (IPsec, two tunnels) and Client VPN. | Quick encrypted connectivity, or backup for Direct Connect. |

## Security, Identity and Compliance

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS Artifact | On-demand compliance reports and agreements. | Downloading SOC or PCI reports, accepting a BAA. |
| AWS Audit Manager | Collects audit evidence continuously. ⚠️ Maintenance. | Existing audit programmes. |
| AWS Certificate Manager | Free public TLS certificates with automatic renewal. | HTTPS on ELB, CloudFront and API Gateway. CloudFront certificates must be in us-east-1. |
| AWS CloudHSM | Dedicated, single-tenant hardware security modules. | You must control the HSM and keys yourself, or use a KMS custom key store. |
| Amazon Cognito | User pools for app sign-in; identity pools for temporary AWS credentials. | Customer identity with social or SAML federation. |
| Amazon Detective | Graph-based investigation of security findings. | Finding the root cause behind a GuardDuty finding. |
| AWS Directory Service | AWS Managed Microsoft AD and AD Connector. ⚠️ Simple AD is in maintenance. | Managed AD with trusts to on-premises AD, or a proxy to existing AD. |
| AWS Firewall Manager | Central WAF, Shield Advanced, security group and Network Firewall policies. | Enforcing protections across every account in an organization. |
| Amazon GuardDuty | Threat detection from CloudTrail, VPC Flow Logs, DNS logs and more. | Detecting compromised instances or credentials. |
| AWS IAM Identity Center | Workforce single sign-on to accounts and applications. | Permission sets with an external IdP such as Entra ID or Okta. |
| AWS IAM | Users, roles and policies. | Cross-account roles, permission boundaries and IAM Access Analyzer. |
| Amazon Inspector | Automated vulnerability scanning of EC2, ECR images and Lambda. | Continuous CVE scanning. |
| AWS KMS | Managed encryption keys with key policies and grants. | Encryption at rest, multi-Region keys and cross-account key use. |
| Amazon Macie | Discovers sensitive data in S3. | Finding PII in buckets. |
| AWS Network Firewall | Managed stateful firewall and IPS for VPCs. | Domain filtering and inspection in a central VPC with Transit Gateway. |
| AWS RAM | Shares resources across accounts. | Sharing Transit Gateways, subnets and Resolver rules. |
| AWS Secrets Manager | Stores secrets with automatic rotation and cross-Region replication. | Rotating database credentials. |
| AWS Security Hub | Aggregates findings and checks security posture. | One security view across accounts with CIS and AWS standards. |
| AWS STS | Issues temporary credentials. | AssumeRole, SAML or web identity federation; external ID for third parties. |
| AWS Shield | DDoS protection. Standard is free; Advanced adds a response team and cost protection. | Protecting high-profile apps with Shield Advanced. |
| AWS WAF | Layer 7 web ACLs: managed rules, rate limits, IP and geo matches. | Blocking SQL injection, XSS and bots on CloudFront, ALB, API Gateway, AppSync or Cognito. |

## Storage

| Service | What it does | When to pick it |
| --- | --- | --- |
| AWS Backup | Central policy-based backups across services. | Cross-Region and cross-account copies, Vault Lock (WORM), organization backup policies. |
| Amazon EBS | Block storage for EC2 in one AZ. | gp3 by default, io2 Block Express for high IOPS; snapshots for backup and copying. |
| AWS Elastic Disaster Recovery | Continuous block replication of servers to a low-cost staging area. | Server DR with RPO in seconds and RTO in minutes, plus failback. |
| Amazon EFS | Managed elastic NFS for Linux across AZs. | Shared files for EC2, containers and Lambda. |
| Amazon FSx | Managed Windows File Server, Lustre, NetApp ONTAP and OpenZFS. | SMB with AD (Windows), HPC on S3 data (Lustre), multi-protocol (ONTAP). |
| Amazon S3 | Object storage with many storage classes. | Versioning, replication, Object Lock, lifecycle rules, Transfer Acceleration, Multi-Region Access Points. |
| Amazon S3 Glacier | Archive storage classes: Instant Retrieval, Flexible Retrieval and Deep Archive. ⚠️ The original vault API is in maintenance. | Long-term archives. Deep Archive standard retrieval takes up to 12 hours. |
| AWS Storage Gateway | Hybrid access to AWS storage: S3 File, Volume and Tape Gateway. | On-premises apps using NFS, SMB, iSCSI or virtual tape backed by AWS. ⚠️ FSx File Gateway is in maintenance. |

## Commonly Confused Services

| Services | Key difference |
| --- | --- |
| SQS / SNS / EventBridge / Kinesis Data Streams | Queue for one consumer group; push fan-out; rule-based routing of events; ordered stream with replay for many consumers. |
| Kinesis Data Streams / Data Firehose / MSK | Real-time stream you consume; managed delivery to a destination; Kafka API compatibility. |
| CloudFront / Global Accelerator | CloudFront caches HTTP content at the edge. Global Accelerator gives static IPs and routes TCP/UDP without caching. |
| Direct Connect / Site-to-Site VPN | Private, consistent and slow to provision; encrypted over the internet and fast to set up. |
| VPC peering / Transit Gateway / PrivateLink | Peering is one-to-one and non-transitive; Transit Gateway is a routed hub; PrivateLink exposes one service and tolerates overlapping CIDRs. |
| RDS Multi-AZ / read replicas / Aurora Global Database | Multi-AZ is synchronous HA; read replicas are asynchronous read scaling; Global Database is cross-Region DR. |
| Aurora Global Database / DynamoDB Global Tables | Aurora has one writer Region; Global Tables accept writes in every Region. |
| DataSync / Transfer Family / Snow Family / Storage Gateway | Online bulk copy; SFTP endpoint for partners; offline shipping; ongoing hybrid access. |
| Application Migration Service / DMS / Elastic Disaster Recovery | Rehost whole servers; migrate databases; replicate servers for DR. |
| EBS / EFS / FSx | Block storage for one instance; shared Linux NFS; specialized file systems such as SMB and Lustre. |
| KMS / CloudHSM | Multi-tenant managed keys; single-tenant HSM you control. |
| Secrets Manager / Parameter Store | Built-in rotation and replication; cheaper configuration and secret storage without native rotation. |
| SCP / permission boundary / IAM policy | SCPs cap whole accounts; boundaries cap one principal; IAM policies grant permissions. |
| CloudTrail / Config / CloudWatch | Who made which API call; what a resource looked like and whether it complies; metrics, logs and alarms. |
| GuardDuty / Inspector / Macie / Detective / Security Hub | Threats; vulnerabilities; sensitive data in S3; investigation; aggregation. |
| Cognito / IAM Identity Center | Customers signing in to your app; employees signing in to AWS accounts and business apps. |
| Savings Plans / Reserved Instances / Spot | Flexible commitment; commitment for specific services such as RDS; spare capacity that can be interrupted. |
| Athena / Redshift / EMR | Serverless SQL on S3; data warehouse for frequent BI; managed big data frameworks. |

## Disaster Recovery Strategies

The four strategies from the [AWS disaster recovery whitepaper](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html) trade cost for faster recovery. See [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/) for the terms.

| Strategy | Running in the recovery Region | RPO / RTO | Typical services |
| --- | --- | --- | --- |
| Backup and restore | Only backups. | Hours | AWS Backup cross-Region copies, S3 replication, CloudFormation to rebuild. |
| Pilot light | Live data replication; compute is off. | Tens of minutes | Aurora Global Database, DynamoDB Global Tables, AMIs, Elastic Disaster Recovery. |
| Warm standby | A scaled-down but working copy. | Minutes | The above plus a small Auto Scaling group that scales up on failover. |
| Multi-site active/active | Full capacity serving traffic. | Near zero | Route 53 or Global Accelerator, DynamoDB Global Tables. |

## Keywords in the Question

| Phrase | Usually points to |
| --- | --- |
| "Least operational overhead" | Managed or serverless: Fargate, Lambda, DynamoDB, Aurora Serverless. |
| "Most cost-effective", interruptible work | Spot Instances, S3 lifecycle rules, Savings Plans. |
| "Static IP addresses" for global users | Global Accelerator; NLB with Elastic IPs in one Region. |
| "Real-time" with ordering or replay | Kinesis Data Streams. |
| "Near real-time" into S3 or Redshift | Data Firehose. |
| "Decouple" or "absorb spikes" | SQS. |
| "Fan out" to several consumers | SNS with SQS subscriptions, or EventBridge. |
| Data from Salesforce or other SaaS | AppFlow; EventBridge for SaaS events. |
| "Centrally govern" many accounts | Organizations with SCPs, Control Tower. |
| "Share" a resource with other accounts | AWS RAM. |
| Overlapping CIDR ranges | PrivateLink. |
| Many VPCs plus on-premises | Transit Gateway. |
| Partners require SFTP | Transfer Family. |
| Petabytes over limited bandwidth | Offline transfer with the Snow Family, if available. |
| Shared Windows files with AD | FSx for Windows File Server. |
| HPC on data in S3 | FSx for Lustre. |
| WORM or compliance retention | S3 Object Lock, AWS Backup Vault Lock. |
| No SSH keys or bastion hosts | Systems Manager Session Manager. |
| Rotate database credentials | Secrets Manager. |
| Multi-Region writes | DynamoDB Global Tables. |
| Microsecond reads | DynamoDB Accelerator (DAX). |
| DDoS response team or cost protection | Shield Advanced. |
| PII in S3 | Macie. |

For governance and cost habits that go with these services, see [AWS Cost Optimization](/handbook/best-practices/aws-cost-optimization/) and [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/). The [Azure Services](/handbook/cheat-sheets/azure-services/) and [GCP Services](/handbook/cheat-sheets/gcp-services/) cheat sheets cover the other two clouds in the same format.
