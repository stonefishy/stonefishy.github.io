---
title: GCP Services
layout: sheet
area: Cloud
technologies: [GCP]
updated: 2026-12-24
pinned: 4
description: Look up what each core Google Cloud service does, when an architecture question points to it, and how to tell similar services apart, organized for the Professional Cloud Architect exam.
---

A design question asks for "a globally consistent relational database", "a single anycast IP for users worldwide" and "no infrastructure to manage". Which Google Cloud services is it pointing at? This sheet groups the core services by what they do, with one line on each service and one on when to pick it. It's aimed at the design decisions in the [Professional Cloud Architect exam guide](https://cloud.google.com/learn/certification/cloud-architect).

Google doesn't publish a fixed service list for that exam, so this is a curated selection. Services marked ⚠️ have been renamed, deprecated or shut down; check the [Google Cloud release notes](https://cloud.google.com/release-notes) before you design around them.

## Core Concepts

### Resource Hierarchy

{% image /assets/images/handbook/gcp-resource-hierarchy.svg, width=760px, alt="Google Cloud hierarchy from the organization through folders to projects and resources" %}

Notice that the project, not the folder, is where APIs, billing and quotas attach. IAM and organization policies set on the organization or a folder are inherited by every project below it.

| Concept | What it is | Key points |
| --- | --- | --- |
| Organization | The root node of the hierarchy, tied to one Google Workspace or Cloud Identity domain. | Created automatically when a user in that domain first creates a project or billing account. Organization Administrators control IAM for everything below. |
| Folder | A container for projects and other folders. | Nests up to ten levels. Often mirrors departments or environments. |
| Project | The base unit for enabling APIs, billing, quotas and IAM. Every resource belongs to exactly one project. | Has a globally unique, immutable **project ID**, a Google-assigned **project number** and an editable **name**. |
| Resource | A single service instance, such as a VM or a bucket. | Zonal (VMs, disks), regional (subnets, Cloud SQL) or global (VPC networks, global load balancers). |
| Billing account | Pays for one or more projects. | Separate from the resource hierarchy; budgets and billing export attach here. |
| IAM allow policy | Binds principals to roles on a resource. | Inherited downward; the effective policy is the union, so a child can't remove a grant made on a parent. IAM deny policies can override allows. |
| Roles | Basic (Owner, Editor, Viewer), predefined and custom roles. | Avoid basic roles in production; prefer predefined roles granted to groups. |
| Principals | Google accounts, groups, service accounts, domains and federated identities. | Grant access to groups rather than individuals. |
| Service account | An identity for workloads, which is also a resource you can grant access to. | Use attached service accounts or impersonation instead of downloaded keys. |
| Organization policy | Constraints on how resources can be configured, such as allowed locations or no external IPs. | Inherited; lower levels can merge or override them where the policy allows. |
| Labels | Key-value pairs on resources. | Used for cost breakdowns and filtering, not for access control. |
| Tags | Organization-level key-value pairs that are inherited by child resources. | Used in IAM conditions, organization policy conditions and firewall policies. |
| Shared VPC host and service projects | A host project owns a VPC; service projects attach to it and use its subnets. | Central network control with per-team projects. |
| Quotas | Limits on resource usage. | Mostly per project and per region; request increases before launch. |

### Global Infrastructure

| Concept | What it is | Key points |
| --- | --- | --- |
| Region | An independent geographic area made up of zones. | Most regions have three or more zones. Choose for latency and data residency. |
| Zone | A deployment area within a region and a single failure domain. | Spread VMs across zones with regional MIGs or regional GKE clusters. |
| Dual-region and multi-region | Locations spanning two or more regions. | Used by Cloud Storage, BigQuery and Spanner for geo-redundancy. |
| Global resources | Resources that aren't tied to a region. | VPC networks, global external load balancers and Cloud DNS. A VPC is global while its subnets are regional. |
| Edge points of presence | Google network locations close to users. | Cloud CDN and Cloud Armor run at the edge; traffic rides Google's private backbone. |

### Mapping to AWS and Azure

| Google Cloud | AWS | Azure |
| --- | --- | --- |
| Organization | Organization and root | Entra tenant and root management group |
| Folder | Organizational unit | Management group |
| Project | Account | Subscription |
| Labels | Tags | Resource group and tags |
| Organization policy | SCP and RCP | Azure Policy |
| IAM role binding | IAM policy and role | RBAC role assignment |
| Service account | IAM role for a service | Managed identity |
| Region and zone | Region and Availability Zone | Region and availability zone |

The [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/) comparison explains these differences in more detail.

## Compute

| Service | What it does | When to pick it |
| --- | --- | --- |
| Compute Engine | Virtual machines with predefined or custom machine types and live migration during host maintenance. | Full OS control, lift-and-shift, or licensed software. |
| Managed instance groups | Groups of identical VMs with autoscaling, autohealing and rolling updates. | Stateless VM tiers behind a load balancer; regional MIGs span zones. |
| Spot VMs | Spare capacity at a deep discount that Google can preempt. | Fault-tolerant batch, rendering and CI work. |
| Sole-tenant nodes | Physical servers dedicated to your project. | Compliance isolation or per-core licences (BYOL). |
| Google Kubernetes Engine (GKE) | Managed Kubernetes in Autopilot (Google manages nodes) or Standard (you manage nodes) mode. | Kubernetes workloads; Autopilot for the least node management. |
| Cloud Run | Serverless containers for services, jobs and functions, scaling to zero. | Stateless HTTP services and event handlers with no cluster to manage. |
| Cloud Run functions | Event-driven functions. ⚠️ Formerly Cloud Functions. | Small handlers for Pub/Sub, Cloud Storage and Eventarc events. |
| App Engine | Older PaaS for web apps in standard and flexible environments. | Existing App Engine apps; new apps usually start on Cloud Run. |
| Batch | Managed batch job scheduling on Compute Engine. | HPC and large parallel jobs without managing a scheduler. |
| Google Cloud VMware Engine | VMware environments on dedicated Google Cloud hardware. | Moving VMware workloads without re-platforming. |
| Bare Metal Solution | Dedicated bare-metal servers close to Google Cloud regions. | Oracle and other workloads that can't be virtualized. |
| Google Distributed Cloud | Runs GKE and Google Cloud services on your hardware or at the edge, including air-gapped. | Data residency, low latency on-premises, or disconnected sites. |

## Storage

| Service | What it does | When to pick it |
| --- | --- | --- |
| Cloud Storage | Object storage in Standard, Nearline, Coldline and Archive classes, in a region, dual-region or multi-region. | Unstructured data, backups and data lakes. Minimum storage durations are 30, 90 and 365 days for the colder classes. Autoclass moves objects automatically. |
| Persistent Disk and Hyperdisk | Block storage for VMs; regional disks replicate across two zones. | VM disks; Hyperdisk for independently tuned IOPS and throughput. |
| Local SSD | Very fast disks attached to the VM host; data is lost when the VM stops. | Scratch space and caches. |
| Filestore | Managed NFS file shares. | Shared files for VMs and GKE. |
| Google Cloud NetApp Volumes | Managed NFS and SMB volumes on NetApp. | Enterprise file workloads needing SMB or NetApp features. |
| Backup and DR Service | Centralized, policy-based backups for VMs, databases and file systems, with backup vaults. | Application-consistent backups and immutable retention. |
| Storage Transfer Service | Managed online transfer from other clouds, URLs or on-premises file systems to Cloud Storage. | Scheduled bulk transfers over the network. |
| Transfer Appliance | A physical device for offline data transfer. | Hundreds of terabytes or more over a slow link. |

## Databases

| Service | What it does | When to pick it |
| --- | --- | --- |
| Cloud SQL | Managed MySQL, PostgreSQL and SQL Server with HA, read replicas and cross-region replicas. | Standard relational apps and lift-and-shift up to a single primary's scale. |
| AlloyDB for PostgreSQL | PostgreSQL-compatible database with high transactional and analytical performance. | Demanding PostgreSQL workloads, or migrating from commercial databases. |
| Spanner | Horizontally scalable relational database with strong consistency, including across regions, and up to 99.999% availability. | Global relational data that outgrows a single primary. |
| Bigtable | Wide-column NoSQL database for very high throughput and low latency. | Time-series, IoT, ad tech and analytics at petabyte scale. HBase-compatible. |
| Firestore | Serverless document database with real-time sync and offline support. | Mobile and web app back ends. Datastore mode serves server workloads. |
| Memorystore | Managed Valkey, Redis and Memcached. | Caching, sessions and leaderboards. |
| Database Migration Service | Migrates MySQL, PostgreSQL, SQL Server and Oracle to Cloud SQL or AlloyDB with continuous replication. | Minimal-downtime database migration. |
| Datastream | Serverless change data capture from operational databases. | Replicating database changes into BigQuery or Cloud Storage. |

## Analytics

| Service | What it does | When to pick it |
| --- | --- | --- |
| BigQuery | Serverless data warehouse with SQL, streaming inserts, BigQuery ML and BI Engine. | Analytics at any scale without managing servers. Partition and cluster tables to cut cost. |
| Pub/Sub | Global, serverless messaging for event ingestion and fan-out. | Decoupling services and streaming ingestion. ⚠️ Pub/Sub Lite was turned down on March 18, 2026. |
| Dataflow | Managed Apache Beam for unified batch and streaming pipelines. | Streaming ETL, such as Pub/Sub → Dataflow → BigQuery. |
| Dataproc | Managed Spark and Hadoop clusters, or Serverless for Apache Spark. | Existing Spark and Hadoop jobs. |
| Cloud Composer | Managed Apache Airflow. | Orchestrating multi-step data pipelines across services. |
| Cloud Data Fusion | Visual, code-free data integration built on CDAP. | Building ETL pipelines with a graphical interface. |
| Dataform | SQL-based data transformation workflows in BigQuery. | Version-controlled ELT inside BigQuery. |
| Knowledge Catalog | Data discovery, lineage, quality and governance across lakes and warehouses. ⚠️ Formerly Dataplex Universal Catalog; Data Catalog is discontinued. | Governing and finding data across projects. |
| Looker and Looker Studio | Enterprise BI with a semantic model (Looker); free self-service dashboards (Looker Studio). | Business dashboards on BigQuery data. |

## AI and Machine Learning

| Service | What it does | When to pick it |
| --- | --- | --- |
| Gemini Enterprise Agent Platform | Models, training, tuning, deployment and agent building. ⚠️ The evolution of Vertex AI. | Custom ML, Gemini-based apps and agents with MLOps. |
| Document AI | Extracts structured data from documents and forms. | Invoices, receipts and contracts. |
| Vision AI | Image analysis: labels, text, faces and objects. | Adding image understanding without training a model. |
| Speech-to-Text and Text-to-Speech | Speech recognition and speech synthesis. | Transcription and voice output. |
| Cloud Translation | Machine translation. | Multilingual content. |
| Natural Language AI | Sentiment, entity and syntax analysis. | Analysing reviews and support tickets. |
| Dialogflow | Conversational agents for chat and voice. | Chatbots and contact-centre agents. |

## Networking

| Service | What it does | When to pick it |
| --- | --- | --- |
| Virtual Private Cloud (VPC) | Global private network with regional subnets, routes and firewall rules. | One network that spans regions without peering between them. |
| Shared VPC | A host project shares its VPC with service projects. | Central network control while teams own their own projects. |
| VPC Network Peering | Connects two VPC networks privately. | Simple connections between networks. Peering is not transitive. |
| Cloud Load Balancing | Global and regional Application (L7) and Network (L4, proxy or passthrough) load balancers. | The global external Application Load Balancer gives one anycast IP worldwide. |
| Cloud CDN | Caches content at Google's edge behind the external Application Load Balancer. | Static and cacheable content close to users. |
| Cloud Armor | WAF and DDoS protection for load balancers. | Blocking OWASP Top 10 attacks, rate limiting and geo filtering. |
| Cloud DNS | Managed public and private DNS zones with DNS peering and forwarding. | Name resolution, including hybrid DNS. |
| Cloud NAT | Managed outbound NAT for resources without external IPs. | Private VMs and GKE nodes that need internet egress. |
| Cloud Router | Exchanges routes dynamically with BGP. | Dynamic routing for VPN and Interconnect. |
| Cloud VPN | IPsec tunnels; HA VPN offers a 99.99% SLA. | Quick encrypted hybrid connectivity, or backup for Interconnect. |
| Cloud Interconnect | Dedicated Interconnect (direct physical links) or Partner Interconnect (through a provider). | Private, high-bandwidth hybrid connectivity. Partner for smaller bandwidths or no colocation. |
| Network Connectivity Center | Hub-and-spoke connectivity between VPCs, VPNs, Interconnects and appliances. | Transitive connectivity across many networks and sites. |
| Private Service Connect | Private endpoints for Google APIs, managed services or your own services. | Consuming services privately, even with overlapping IP ranges. |
| Private Google Access | Lets VMs without external IPs reach Google APIs. | Private VMs calling Cloud Storage or BigQuery. |
| Cloud Service Mesh | Managed service mesh with traffic management and mTLS. Formerly Traffic Director and Anthos Service Mesh. | Microservice traffic policy and security. |
| Cloud Next Generation Firewall | Hierarchical and network firewall policies with intrusion prevention. | Central firewall rules at organization or folder level. |
| Network Intelligence Center | Connectivity tests, topology and performance monitoring. | Diagnosing why traffic doesn't reach its destination. |

## Identity and Security

| Service | What it does | When to pick it |
| --- | --- | --- |
| Cloud Identity | Manages users and groups; syncs from Active Directory with Google Cloud Directory Sync. | Workforce identity and SSO with an external IdP. |
| Identity and Access Management (IAM) | Basic, predefined and custom roles granted to principals on resources. | Least privilege. Use groups and predefined roles; avoid basic roles. |
| Service accounts | Identities for workloads. | Applications calling Google APIs. Avoid downloaded keys. |
| Workload Identity Federation | Lets external workloads (AWS, Azure, GitHub Actions, on-premises) use Google Cloud without service account keys. | Keyless access from CI/CD and other clouds. |
| Organization Policy Service | Constraints such as allowed locations, no external IPs or no service account keys. | Guardrails across the organization. |
| VPC Service Controls | Security perimeters around Google-managed services to prevent data exfiltration. | Protecting BigQuery and Cloud Storage data from leaving trusted boundaries. |
| Identity-Aware Proxy (IAP) | Context-aware access to apps and VMs based on identity, without a VPN. | Zero-trust access to internal apps; TCP forwarding for SSH without bastions. |
| Secret Manager | Stores and versions secrets with IAM access control. | API keys, passwords and certificates. |
| Cloud KMS | Managed encryption keys, including Cloud HSM and Cloud External Key Manager. | Customer-managed encryption keys (CMEK); keys held outside Google with EKM. |
| Security Command Center | Security posture, vulnerability and threat detection across the organization. | Central security findings and misconfiguration detection. |
| Sensitive Data Protection | Discovers, classifies and de-identifies sensitive data. Formerly Cloud DLP. | Finding and masking PII. |
| Binary Authorization | Allows only signed, trusted container images to deploy to GKE and Cloud Run. | Software supply-chain policy. |
| Certificate Manager | Manages TLS certificates for load balancers. | Google-managed certificates at scale. |
| Assured Workloads | Enforces compliance controls such as data location and personnel access. | Regulated workloads (FedRAMP, CJIS, EU sovereignty). |
| Google Security Operations | Cloud SIEM and SOAR. Formerly Chronicle. | Security log analytics and incident response. |

## Operations and DevOps

| Service | What it does | When to pick it |
| --- | --- | --- |
| Cloud Monitoring | Metrics, dashboards, uptime checks, SLOs and alerts. | Monitoring infrastructure and apps. |
| Cloud Logging | Collects, stores and routes logs; log sinks export to BigQuery, Cloud Storage or Pub/Sub. | Central logging, aggregated sinks at organization level, audit logs. |
| Cloud Trace and Cloud Profiler | Distributed tracing and continuous CPU and memory profiling. | Finding latency and inefficient code in production. |
| Error Reporting | Groups and alerts on application errors. | Spotting new crashes quickly. |
| Infrastructure Manager | Managed Terraform deployments. | Infrastructure as code. ⚠️ It replaces Deployment Manager, which shuts down after June 30, 2027. |
| Config Connector | Manages Google Cloud resources as Kubernetes objects. | GitOps teams already running on GKE. |
| Cloud Build | Serverless CI builds. | Building and testing on every commit. |
| Artifact Registry | Stores container images and language packages. ⚠️ Container Registry is shut down for new images. | Images and packages with vulnerability scanning. |
| Cloud Deploy | Managed continuous delivery to GKE and Cloud Run with promotion and approvals. | Promoting releases through environments; canary deployments. |
| Cloud Scheduler | Managed cron jobs. | Calling HTTP targets or publishing to Pub/Sub on a schedule. |
| Cloud Tasks | Managed task queues with rate limiting and retries. | Asynchronous work to a specific handler. |
| Workflows | Serverless orchestration of services and APIs. | Multi-step processes with retries and branching. |
| Eventarc | Routes events from Google Cloud sources to Cloud Run and other targets. | Event-driven architectures. |
| Apigee | Full API management with analytics, monetization and policies. | Enterprise API programmes. API Gateway suits simpler serverless APIs. |

## Migration and Cost

| Service | What it does | When to pick it |
| --- | --- | --- |
| Migration Center | Discovery, assessment and cost estimates for migrations. | Planning a datacenter migration. |
| Migrate to Virtual Machines | Replicates VMs from on-premises or other clouds to Compute Engine. | Rehosting VMs with minimal downtime. |
| BigQuery Data Transfer Service | Scheduled loads into BigQuery from SaaS, other warehouses and clouds. | Migrating from Teradata or Redshift; loading Google Ads data. |
| Cloud Billing | Billing accounts, budgets, alerts and export to BigQuery. | Cost tracking and chargeback by project or label. |
| Committed use discounts | One- or three-year commitments, resource-based or spend-based. | Steady workloads. |
| Sustained use discounts | Automatic discounts for running eligible VMs most of the month. | No action needed; applies to some machine series. |
| Recommender and Active Assist | Recommendations for idle resources, rightsizing and IAM. | Cutting waste and removing unused permissions. |

## Commonly Confused Services

| Services | Key difference |
| --- | --- |
| Cloud SQL / AlloyDB / Spanner | Standard managed relational; faster PostgreSQL; horizontal scale with strong global consistency. |
| Bigtable / Firestore / BigQuery | High-throughput wide-column NoSQL; app document database; analytics warehouse. |
| Cloud Run / GKE / App Engine / Compute Engine | Serverless containers; full Kubernetes; legacy PaaS; VMs. |
| Pub/Sub / Cloud Tasks / Eventarc | Fan-out messaging; explicit tasks to one handler with rate control; event routing from Google Cloud sources. |
| Dataflow / Dataproc / Data Fusion | Serverless Beam pipelines; Spark and Hadoop; visual ETL. |
| Cloud Composer / Workflows | Airflow for data pipelines; lightweight service orchestration. |
| Shared VPC / VPC Peering / Network Connectivity Center | One network shared across projects; connect two networks; transitive hub. |
| Cloud VPN / Dedicated Interconnect / Partner Interconnect | Encrypted over the internet; direct physical links; links through a provider. |
| Private Google Access / Private Service Connect | Reach Google APIs without external IPs; private endpoints with your own IPs, for Google or your services. |
| IAM / Organization Policy / VPC Service Controls | Who can do what; what configurations are allowed; where data can go. |
| IAP / Cloud VPN | Per-user app access without a network tunnel; network-level connectivity. |
| Secret Manager / Cloud KMS | Stores secret values; manages encryption keys. |
| Cloud Armor / Cloud NGFW | Edge WAF and DDoS for load balancers; firewall policy inside the VPC. |
| Persistent Disk / Filestore / Cloud Storage | Block disk for a VM; shared NFS; object storage. |
| Storage Transfer Service / Transfer Appliance | Online transfer; offline shipping. |
| Committed use / sustained use discounts | You commit in advance; applied automatically. |

## Availability and Recovery Options

See [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/) for the terms.

| Option | Protects against | Typical services |
| --- | --- | --- |
| Zonal with backups | Data loss; recovery takes hours | Snapshots, Backup and DR Service, Cloud Storage. |
| Regional (multi-zone) | A zone outage | Regional MIGs, regional GKE clusters, regional Persistent Disk, Cloud SQL HA. |
| Warm standby in another region | A region outage, with minutes of recovery | Cloud SQL cross-region replicas, dual-region Cloud Storage with turbo replication. |
| Multi-region active/active | A region outage with near-zero downtime | Spanner multi-region, multi-region Cloud Storage, global external Application Load Balancer. |

## Keywords in the Question

| Phrase | Usually points to |
| --- | --- |
| "No infrastructure to manage" | Cloud Run, BigQuery, Firestore, Pub/Sub, GKE Autopilot. |
| Global relational database with strong consistency | Spanner. |
| Petabytes of time-series or IoT data with low latency | Bigtable. |
| Single anycast IP for users worldwide | Global external Application Load Balancer. |
| Streaming ingestion into BigQuery | Pub/Sub → Dataflow → BigQuery. |
| Existing Spark or Hadoop jobs | Dataproc. |
| Airflow DAGs | Cloud Composer. |
| Prevent data exfiltration from BigQuery or Cloud Storage | VPC Service Controls. |
| Restrict regions or block external IPs | Organization Policy Service. |
| Access internal apps without a VPN | Identity-Aware Proxy. |
| CI/CD or AWS workloads without service account keys | Workload Identity Federation. |
| Central network for many projects | Shared VPC. |
| Overlapping IP ranges | Private Service Connect. |
| Private VMs need internet access | Cloud NAT. |
| Private VMs need Google APIs | Private Google Access. |
| Only trusted images in production | Binary Authorization. |
| Hundreds of terabytes over a slow link | Transfer Appliance. |
| Analyse billing data | Cloud Billing export to BigQuery. |
| Mask PII | Sensitive Data Protection. |

For a side-by-side view of the three clouds, see [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/), plus the [AWS Services](/handbook/cheat-sheets/aws-services/) and [Azure Services](/handbook/cheat-sheets/azure-services/) cheat sheets.
