---
title: Azure Services
layout: sheet
area: Cloud
technologies: [Azure]
updated: 2026-12-24
pinned: 2
description: Look up what each core Azure service does, when an architecture question points to it, and how to tell similar services apart, organized around the AZ-305 solution architect skills.
---

A design question asks for "a lift-and-shift of SQL Server with SQL Agent jobs", "private access to PaaS services" and "the least administrative effort". Which Azure services is it pointing at? This sheet groups the core Azure services by what they do, with one line on each service and one on when to pick it. It covers the four design areas of the [AZ-305 study guide](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-305): identity and governance, data storage, business continuity, and infrastructure.

Unlike the AWS exam, AZ-305 doesn't publish a fixed service list, so this is a curated selection. Services marked ⚠️ are retiring or closed to new customers; check [Azure updates](https://azure.microsoft.com/updates/) before you design around them.

## Core Concepts

### Resource Hierarchy

{% image /assets/images/handbook/azure-resource-hierarchy.svg, width=760px, alt="Azure hierarchy from the tenant root management group through management groups and subscriptions to resource groups and resources" %}

Notice that Azure has one more level than AWS: the resource group. Policy, RBAC and locks can be assigned at any of these scopes, and everything below inherits them.

| Concept | What it is | Key points |
| --- | --- | --- |
| Microsoft Entra tenant | A dedicated Microsoft Entra ID instance for an organization: its users, groups and app registrations. | The identity boundary. Each subscription trusts exactly one tenant. |
| Root management group | The top management group, created automatically for each tenant. | Its ID is the tenant ID. It can't be moved or deleted; assignments here apply to every subscription. |
| Management group | A container for subscriptions and other management groups. | Up to six levels below the root. Each management group or subscription has exactly one parent. |
| Subscription | A billing and management boundary that holds resource groups. | Quotas apply per subscription. Landing zones typically use one subscription per workload and environment. |
| Resource group | A logical container for resources that share a lifecycle. | Every resource is in exactly one resource group. Its region only stores metadata; resources can be in any region. Deleting the group deletes everything in it. |
| Resource | A single instance of a service, such as a VM or storage account. | Many resources can move between resource groups and subscriptions. |
| Resource ID | The full path that identifies a resource. | `/subscriptions/{id}/resourceGroups/{rg}/providers/{namespace}/{type}/{name}`. |
| Azure Resource Manager | The management layer that every request to Azure passes through. | Applies RBAC, Policy and locks consistently for the portal, CLI, SDKs and templates. |
| Scope | Management group, subscription, resource group or resource. | RBAC, Policy and locks assigned at a scope are inherited by every scope below it. |
| Azure RBAC role assignment | A security principal plus a role definition plus a scope. | Built-in roles include Owner, Contributor, Reader and User Access Administrator. |
| Entra roles vs Azure roles | Entra roles, such as Global Administrator, manage the directory; Azure roles manage resources. | They're separate systems. A Global Administrator can elevate to manage all subscriptions. |
| Azure Policy and initiatives | Rules evaluated on resources; an initiative groups several policies. | Assign at a scope, with exemptions where needed. |
| Tags | Name-value pairs on resources, resource groups and subscriptions. | Not inherited by default; use Azure Policy to copy tags down. |
| Resource locks | CanNotDelete or ReadOnly locks. | Inherited by child resources and apply even to Owners. |
| Billing account | An Enterprise Agreement, Microsoft Customer Agreement or pay-as-you-go account. | The billing hierarchy is separate from management groups. |
| Landing zone | A pre-configured environment of management groups, subscriptions and policies. | Platform landing zones hold shared identity, connectivity and management; application landing zones hold workloads. |

### Global Infrastructure

| Concept | What it is | Key points |
| --- | --- | --- |
| Geography | A market area containing one or more regions, usually a country. | Defines data residency and compliance boundaries. |
| Region | A set of data centres in a defined area. | Choose for latency, data residency and service availability. |
| Availability zone | Physically separate data centres within a region, with independent power, cooling and networking. | Zone-enabled regions have at least three zones. Resources are zonal (pinned to one zone) or zone-redundant. |
| Region pair | Two regions in the same geography paired for recovery. | Used by GRS replication and sequential platform updates. Some newer regions have no pair. |
| Sovereign clouds | Separate instances such as Azure Government and Azure operated by 21Vianet in China. | Separate identities, endpoints and service availability. |
| Edge point of presence | Microsoft network locations used by Front Door and CDN. | Brings traffic onto Microsoft's network close to users. |

### Mapping to AWS and Google Cloud

| Azure | AWS | Google Cloud |
| --- | --- | --- |
| Entra tenant and root management group | Organization and root | Organization |
| Management group | Organizational unit | Folder |
| Subscription | Account | Project |
| Resource group | No direct equivalent (tags, Resource Groups) | No direct equivalent (labels) |
| Azure Policy | SCP, RCP and AWS Config rules | Organization policy |
| RBAC role assignment | IAM policy and role | IAM role binding |
| Managed identity | IAM role for a service | Service account |
| Region and availability zone | Region and Availability Zone | Region and zone |

The [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/) comparison explains these differences in more detail.

## Compute

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Virtual Machines | IaaS virtual machines for Windows and Linux. | Full OS control, lift-and-shift, or software that needs a VM. Spread across availability zones for HA. |
| Virtual Machine Scale Sets | Groups of identical VMs that scale automatically. | Stateless VM tiers that scale on metrics or a schedule. |
| Azure Spot Virtual Machines | Spare capacity at a deep discount that Azure can evict. | Interruptible batch, test and rendering work. |
| Azure Dedicated Host | Physical servers dedicated to your subscription. | Compliance isolation or licences tied to physical cores. |
| Azure App Service | Managed hosting for web apps and APIs, with deployment slots and autoscale. | Web apps with little ops work. Use slots for zero-downtime swaps. |
| Azure Functions | Event-driven serverless functions; Durable Functions add stateful orchestration. | Short event handlers, timers and lightweight APIs. Flex Consumption or Premium plans for VNet access and fewer cold starts. |
| Azure Batch | Schedules large-scale parallel and HPC jobs on pools of VMs. | Rendering, simulations and other many-node jobs. |
| Azure Static Web Apps | Hosting for static front ends with integrated APIs and global distribution. | SPA or Jamstack sites deployed from GitHub or Azure DevOps. |
| Azure Spring Apps | Managed hosting for Spring Boot apps. ⚠️ Closed to new customers; retires March 31, 2028. | Existing users only; Microsoft recommends Azure Container Apps. |
| Azure VMware Solution | VMware environments running on dedicated Azure hosts. | Moving VMware workloads without re-platforming. |

## Containers

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Kubernetes Service (AKS) | Managed Kubernetes clusters. | Full Kubernetes control and portability. AKS Automatic reduces node management. |
| Azure Container Apps | Serverless containers built on Kubernetes, KEDA and Dapr, with scale to zero. | Microservices and event-driven containers without managing a cluster. |
| Azure Container Instances | Runs a container group on demand, billed per second. | Quick, isolated tasks and burst capacity. |
| Azure Container Registry | Private registry for container images and OCI artifacts. | Geo-replicated images close to each cluster; tasks for image builds. |
| Azure Red Hat OpenShift | Managed OpenShift clusters run jointly by Microsoft and Red Hat. | Teams already standardized on OpenShift. |

## Application Integration

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Service Bus | Enterprise message broker with queues, topics, sessions and dead-lettering. | Reliable business messages, ordering (sessions) and transactions. |
| Azure Event Grid | Push-based event routing with filtering; also an MQTT broker. | Reacting to Azure resource events, such as a new blob, with serverless handlers. |
| Azure Event Hubs | High-throughput event streaming with partitions and Kafka compatibility. | Telemetry and log ingestion at millions of events per second; Capture writes them to storage. |
| Azure Queue Storage | Simple queues inside a storage account. | Cheap, very large backlogs where broker features aren't needed. |
| Azure Logic Apps | Low-code workflows with hundreds of connectors. | Integrating SaaS and enterprise systems without writing code. |
| Azure API Management | API gateway with policies, a developer portal, keys and rate limits. | Publishing and securing APIs for internal or external consumers. |
| Azure SignalR Service | Managed real-time WebSocket messaging. | Live dashboards, chat and notifications. |
| Azure Notification Hubs | Push notifications to iOS, Android and Windows. | Mobile push at scale. |
| Azure Communication Services | APIs for SMS, email, voice, video and chat. | Adding communication features to your own app. |

## Databases

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure SQL Database | Managed SQL Server database with General Purpose, Business Critical and Hyperscale tiers, serverless compute and elastic pools. | New cloud apps on SQL Server. Elastic pools for many small, variable databases; Hyperscale for very large ones. |
| Azure SQL Managed Instance | Near-complete SQL Server compatibility in a managed instance inside your VNet. | Lift-and-shift needing SQL Agent, cross-database queries, CLR or Service Broker. |
| SQL Server on Azure VMs | SQL Server installed on your own VM. | Full OS and instance control, or features Managed Instance lacks. |
| Azure Database for PostgreSQL | Managed PostgreSQL (Flexible Server) with zone-redundant HA. | PostgreSQL apps and migrations. |
| Azure Database for MySQL | Managed MySQL (Flexible Server). ⚠️ Single Server and Azure Database for MariaDB are retired. | MySQL apps and migrations. |
| Azure Cosmos DB | Globally distributed NoSQL database with several APIs, five consistency levels and multi-region writes. | Low-latency global apps. APIs include NoSQL, MongoDB, Cassandra, Gremlin and Table. |
| Azure Managed Redis | Managed Redis-compatible in-memory store. | Caching, sessions and leaderboards. ⚠️ Azure Cache for Redis retires September 30, 2028. |
| Azure Table Storage | Key-attribute store inside a storage account. | Cheap structured data with simple lookups. |

## Storage

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Blob Storage | Object storage with Hot, Cool, Cold and Archive tiers. | Unstructured data, backups and static content. Lifecycle management moves data between tiers. |
| Azure Data Lake Storage | Blob Storage with a hierarchical namespace for analytics. | Data lakes queried by Databricks, Synapse or Fabric. |
| Azure Files | Managed SMB and NFS file shares. | Lift-and-shift file shares; Azure File Sync caches them on Windows servers. |
| Azure NetApp Files | High-performance NFS and SMB volumes. | Latency-sensitive file workloads such as SAP HANA and HPC. |
| Azure Managed Disks | Block storage for VMs: Standard HDD/SSD, Premium SSD, Premium SSD v2 and Ultra Disk. | VM disks. Ultra Disk and Premium SSD v2 for high-IOPS databases. |
| Azure Elastic SAN | Managed SAN volumes over iSCSI. | Consolidating block storage for many VMs or AKS. |
| Azure Managed Lustre | Managed Lustre file system. | HPC and AI training that needs high throughput. |
| Azure Data Box | Physical devices for offline data transfer. | Terabytes to petabytes over limited bandwidth. |

Storage accounts replicate data in one of these ways:

| Option | Copies | Survives |
| --- | --- | --- |
| LRS | Three copies in one datacenter | Disk and rack failures |
| ZRS | Three copies across availability zones | A zone outage |
| GRS / RA-GRS | LRS plus an asynchronous LRS copy in a secondary region | A region outage; RA- adds read access to the secondary |
| GZRS / RA-GZRS | ZRS plus an asynchronous copy in a secondary region | Zone and region outages |

## Analytics

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Data Factory | Managed data pipelines with many connectors and a self-hosted integration runtime. | Moving and transforming data between on-premises and cloud stores. |
| Azure Databricks | Managed Apache Spark and lakehouse platform. | Data engineering and ML on large data sets with Delta Lake. |
| Azure Synapse Analytics | Dedicated and serverless SQL pools, Spark and pipelines. | Existing data warehouses; new analytics projects usually start on Microsoft Fabric. |
| Microsoft Fabric | SaaS analytics platform: OneLake, Data Factory, data warehouse, real-time analytics and Power BI. | One managed platform for the whole analytics stack. |
| Azure Stream Analytics | SQL-like real-time stream processing. | Windowed aggregations on Event Hubs or IoT Hub streams. |
| Azure Data Explorer | Fast analytics on large volumes of logs and telemetry using KQL. | Time-series and log exploration. |
| Azure HDInsight | Managed open-source Hadoop, Spark and Kafka clusters. | Existing Hadoop workloads. |
| Microsoft Purview | Data catalog, lineage, classification and governance. | Discovering and governing data across the estate. |
| Power BI | Business intelligence dashboards and reports. | Self-service BI for business users. |

## AI and Machine Learning

| Service | What it does | When to pick it |
| --- | --- | --- |
| Microsoft Foundry | Platform for building generative AI apps and agents with Azure OpenAI and other models. Formerly Azure AI Foundry. | Generative AI apps, agents and model evaluation. |
| Azure OpenAI | OpenAI models hosted in Azure with enterprise security. | GPT models with private networking and data residency. |
| Azure Machine Learning | Train, deploy and manage custom ML models with MLOps. | Custom models and managed endpoints. |
| Azure AI Search | Full-text, vector and hybrid search. Formerly Azure Cognitive Search. | Retrieval for RAG and search over your own content. |
| Azure AI services | Prebuilt APIs for vision, speech, language, translation and document processing. | Adding AI features without training models. Document Intelligence extracts form fields. |
| Azure AI Bot Service | Hosts bots and connects them to channels such as Teams. | Chatbots on existing channels. |

## Networking

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Virtual Network | Your private network: subnets, NSGs, route tables and peering. | Isolation. VNet peering is non-transitive; use hub-and-spoke. |
| Azure Load Balancer | Regional layer 4 TCP/UDP load balancing. | Non-HTTP traffic or internal load balancing between tiers. |
| Azure Application Gateway | Regional layer 7 load balancer with WAF, path routing and TLS termination. | HTTP routing and WAF within one region. |
| Azure Front Door | Global layer 7 entry point with CDN, WAF and fast failover. | Global web apps. ⚠️ Front Door (classic) retires March 31, 2027. |
| Azure Traffic Manager | DNS-based global traffic routing. | Global routing for non-HTTP traffic; priority, weighted and geographic routing. |
| Azure VPN Gateway | Site-to-site and point-to-site encrypted tunnels. | Quick hybrid connectivity, or backup for ExpressRoute. |
| Azure ExpressRoute | Private dedicated connection to Microsoft. | Consistent bandwidth and latency. Global Reach links your sites through Microsoft's network. |
| Azure Virtual WAN | Managed hub connecting branches, VNets, VPN and ExpressRoute. | Large global networks with transitive routing. |
| Azure Private Link | Private endpoints that give PaaS services a private IP in your VNet. | Private access to Storage, SQL and other PaaS services, or exposing your own service. |
| Service endpoints | Extend VNet identity to PaaS services over the Azure backbone. | Simpler, free option when the PaaS service can keep its public endpoint. |
| Azure DNS | Public and private DNS zones; DNS Private Resolver for hybrid DNS. | Name resolution, including private endpoints from on-premises. |
| Azure NAT Gateway | Outbound internet access with static public IPs. | Predictable outbound IPs and avoiding SNAT port exhaustion. |
| Azure Firewall | Managed stateful firewall with threat intelligence and FQDN filtering. | Central egress and east-west filtering in a hub VNet. |
| Azure DDoS Protection | Enhanced DDoS mitigation for public IPs. | Protecting high-profile public endpoints. |
| Azure Web Application Firewall | Layer 7 protection on Front Door or Application Gateway. | Blocking OWASP Top 10 attacks and bots. |
| Azure Bastion | Browser-based RDP and SSH without public IPs on VMs. | Removing jump boxes and public management ports. |
| Azure Network Watcher | Network diagnostics, connection troubleshooting and flow logs. | Finding why traffic is blocked. |

## Identity and Security

| Service | What it does | When to pick it |
| --- | --- | --- |
| Microsoft Entra ID | Cloud identity provider for users, groups, apps and SSO. Formerly Azure Active Directory. | Workforce identity, Conditional Access and MFA. |
| Microsoft Entra ID Protection | Detects risky sign-ins and users. | Risk-based Conditional Access. |
| Privileged Identity Management | Just-in-time, time-bound and approved role activation. | Reducing standing admin access. |
| Microsoft Entra External ID | Customer and partner identity for your apps. ⚠️ Replaces Azure AD B2C for new customers. | Customer sign-up and sign-in with social providers. |
| Microsoft Entra Domain Services | Managed domain with LDAP, Kerberos and Group Policy. | Lift-and-shift apps that need legacy AD protocols. |
| Managed identities | Azure-managed identities for resources, with no secrets to store. | Letting apps call Azure services without credentials in code. |
| Azure RBAC | Role assignments at management group, subscription, resource group or resource scope. | Least-privilege access to Azure resources. |
| Azure Key Vault | Stores secrets, keys and certificates; Managed HSM offers single-tenant HSM-backed keys. | Central secrets and customer-managed keys. |
| Microsoft Defender for Cloud | Security posture management and workload protection. | Secure score, recommendations and threat protection for VMs, SQL, containers and storage. |
| Microsoft Sentinel | Cloud-native SIEM and SOAR. | Collecting security logs and automating incident response. |

## Governance and Management

| Service | What it does | When to pick it |
| --- | --- | --- |
| Management groups | Organize subscriptions into a hierarchy. | Applying policy and RBAC to many subscriptions at once. |
| Azure Policy | Enforces and audits rules on resources with effects such as deny, audit, modify and deployIfNotExists. | Allowed regions, required tags, mandatory diagnostics. |
| Resource locks | CanNotDelete or ReadOnly locks. | Preventing accidental deletion or change of critical resources. |
| Azure Resource Manager | Deployment layer for ARM templates, Bicep, template specs and deployment stacks. | Infrastructure as code. ⚠️ Azure Blueprints retires January 31, 2027; use deployment stacks. |
| Azure landing zones | Reference architecture for a governed multi-subscription environment. | Starting enterprise-scale Azure adoption. |
| Azure Arc | Extends Azure management, policy and monitoring to servers, Kubernetes and data services anywhere. | Governing on-premises and multicloud resources from Azure. |
| Azure Local | Hyperconverged infrastructure that runs Azure services on-premises. Formerly Azure Stack HCI. | Low latency or data residency in your own datacenter. |
| Azure Update Manager | Patch assessment and scheduling for Windows and Linux machines. | Patching Azure and Arc-enabled servers. |
| Azure Automation | Runbooks and configuration management. | Scheduled operational scripts. |
| Azure Advisor | Recommendations for cost, security, reliability, performance and operations. | Quick best-practice review. |
| Microsoft Cost Management | Cost analysis, budgets, alerts and exports. | Tracking and alerting on spend. |
| Reservations and savings plans | One- or three-year commitments. Reservations fix a SKU and region; savings plans commit to an hourly spend. | Steady workloads. Add Azure Hybrid Benefit to reuse Windows Server and SQL Server licences. |

## Monitoring

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Monitor | Metrics, logs, alerts, workbooks and autoscale for Azure resources. | Central monitoring; diagnostic settings send resource logs to it. |
| Log Analytics workspace | Stores and queries logs with KQL. | Central log analysis across subscriptions. |
| Application Insights | Application performance monitoring with tracing and availability tests. | Monitoring requests, dependencies and failures. |
| Azure Monitor Agent | Collects guest OS logs and metrics using data collection rules. | VM monitoring. It replaces the retired Log Analytics agent. |
| Azure Service Health | Azure incidents, planned maintenance and health advisories for your resources. | Alerts when an Azure outage affects you. |

## Migration, Backup and Recovery

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure Migrate | Discovery, assessment and migration of servers, databases and web apps. | Planning and executing a datacenter migration. |
| Azure Database Migration Service | Online and offline database migration to Azure SQL, PostgreSQL and MySQL. | Minimal-downtime database migration. |
| AzCopy | Command-line tool to copy data to and from Storage. | Scripted online transfers. |
| Azure Backup | Managed backups for VMs, SQL, Files, Blobs and on-premises servers into vaults. | Retention, soft delete and immutable vaults against ransomware. |
| Azure Site Recovery | Replicates VMs to another region or from on-premises to Azure, with orchestrated failover. | Disaster recovery with low RPO and recovery plans. |

## Internet of Things

| Service | What it does | When to pick it |
| --- | --- | --- |
| Azure IoT Hub | Secure two-way communication and device management for IoT devices. | Connecting and managing device fleets. |
| Azure IoT Edge | Runs containers and AI on edge devices. | Processing locally before sending data to the cloud. |
| Azure Digital Twins | Models physical environments as live graphs. | Buildings, factories and energy networks. |

## Commonly Confused Services

| Services | Key difference |
| --- | --- |
| Service Bus / Event Grid / Event Hubs / Queue Storage | Business messages with ordering and transactions; discrete event notifications; high-volume streaming; cheap simple queue. |
| Load Balancer / Application Gateway / Front Door / Traffic Manager | Regional L4; regional L7 with WAF; global L7 with CDN; global DNS routing. |
| Private Link / service endpoints | A private IP inside your VNet, reachable from on-premises; an optimized route to a public endpoint. |
| VNet peering / Virtual WAN / VPN Gateway / ExpressRoute | Connect two VNets; managed global hub; encrypted tunnel over the internet; private dedicated circuit. |
| SQL Database / SQL Managed Instance / SQL Server on VM | Modern PaaS database; near-full compatibility for migrations; full control. |
| Cosmos DB / Table Storage | Global distribution and low-latency SLAs; cheap simple key-attribute store. |
| Azure Files / NetApp Files / Blob Storage | Managed SMB/NFS shares; high-performance enterprise volumes; object storage. |
| Azure Backup / Site Recovery | Restore data from a point in time; fail over running workloads to another region. |
| Entra ID / Entra External ID / Entra Domain Services | Employees; customers; legacy domain protocols. |
| Azure Policy / RBAC / resource locks | What resources may look like; who can do what; protection against change or deletion. |
| App Service / Functions / Container Apps / AKS | Web apps; event-driven code; serverless containers; full Kubernetes. |
| Data Factory / Databricks / Synapse / Fabric | Pipelines; Spark lakehouse; data warehouse; SaaS platform for the whole analytics stack. |
| Defender for Cloud / Sentinel | Protect and harden workloads; collect and respond to security events across the estate. |
| Monitor / Log Analytics / Application Insights | The platform; the log store; app performance monitoring. |

## Availability and Recovery Options

See [RPO](/handbook/glossary/rpo/) and [RTO](/handbook/glossary/rto/) for the terms.

| Option | Protects against | Typical services |
| --- | --- | --- |
| Availability sets | Rack and host failures in one datacenter | VMs spread across fault and update domains. |
| Availability zones | A datacenter outage | Zone-redundant VMs, ZRS storage, zone-redundant SQL Database and gateways. |
| Backup and restore | Data loss and corruption; region loss with geo-redundant vaults | Azure Backup, GRS storage. Recovery takes hours. |
| Active/passive across regions | Region outage | Site Recovery, SQL failover groups, GZRS storage, Front Door or Traffic Manager failover. |
| Active/active across regions | Region outage with near-zero downtime | Cosmos DB multi-region writes, Front Door, deployments in both regions. |

## Keywords in the Question

| Phrase | Usually points to |
| --- | --- |
| "Minimize administrative effort" | PaaS or serverless: App Service, Functions, Container Apps, SQL Database. |
| Lift-and-shift SQL Server with SQL Agent | SQL Managed Instance. |
| Many small databases with variable load | SQL Database elastic pool. |
| Global low latency with multi-region writes | Cosmos DB. |
| Private access to PaaS from on-premises | Private Link with private endpoints and DNS Private Resolver. |
| No public IPs for VM management | Azure Bastion. |
| Restrict regions or require tags | Azure Policy. |
| Just-in-time admin rights | Privileged Identity Management. |
| Apps call Azure without stored credentials | Managed identities. |
| Survive a zone failure | Availability zones and ZRS. |
| Survive a region failure | Site Recovery, GZRS, failover groups, Front Door. |
| Ransomware protection for backups | Immutable vaults and soft delete in Azure Backup. |
| Ordered, transactional messages | Service Bus with sessions. |
| Millions of telemetry events per second | Event Hubs. |
| React to a new blob | Event Grid. |
| Reuse on-premises Windows or SQL licences | Azure Hybrid Benefit. |
| Manage on-premises servers from Azure | Azure Arc. |

For a side-by-side view of the three clouds, see [AWS vs Azure vs GCP](/handbook/comparisons/aws-vs-azure-vs-gcp/), plus the [AWS Services](/handbook/cheat-sheets/aws-services/) and [GCP Services](/handbook/cheat-sheets/gcp-services/) cheat sheets. The [Azure CLI cheat sheet](/handbook/cheat-sheets/azure-cli/) covers the commands.
