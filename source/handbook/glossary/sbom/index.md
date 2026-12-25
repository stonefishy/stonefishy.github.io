---
title: SBOM
expansion: Software Bill of Materials
layout: sheet
area: Security
technologies: [SBOM, Supply Chain Security, CycloneDX, SPDX]
updated: 2026-12-25
description: Learn what an SBOM lists and how you use it to find vulnerable components quickly.
---

**Software Bill of Materials (SBOM)** is a machine-readable inventory of the components that make up a piece of software, including their versions and how they relate to each other.

Think of it as the ingredients label for a build. A typical SBOM lists every library, package and base-image layer, each with a name, version, supplier and a unique identifier such as a package URL (`pkg:maven/org.yaml/snakeyaml@2.2`). [CISA](https://www.cisa.gov/topics/information-communications-technology-supply-chain-security/sbom) describes it as a nested inventory and a key building block of software supply chain security.

The value shows up when a new vulnerability is announced. Without an SBOM, you have to rebuild or scan every service to find out whether it contains the affected library. With SBOMs stored per release, you search them and get the answer in minutes, including for services nobody has touched in a year.

Two formats dominate: [SPDX](https://spdx.dev/) and [CycloneDX](https://cyclonedx.org/). Generate the SBOM in CI from the exact artifact you ship, not from the source tree, so it reflects what actually runs. An SBOM tells you what's inside; a scanner or a VEX document tells you whether a listed component is actually exploitable in your product.

## Example

A weather-station ingestion service ships as a container image. In the pipeline, you generate a CycloneDX SBOM for the image and keep it with the release:

```bash
syft registry.example.com/weather-ingest:3.8.1 -o cyclonedx-json > weather-ingest-3.8.1.cdx.json
```

When an advisory names a vulnerable version of a JSON parser, you search the stored SBOMs for that package URL and get the list of affected releases without pulling a single image.

## Related

- [Security Cheat Sheet](/handbook/cheat-sheets/security/)
- [SAST vs DAST](/handbook/glossary/sast-dast/)
- [CI/CD](/handbook/glossary/ci-cd/)
- [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/)
- [CISA: Software Bill of Materials](https://www.cisa.gov/topics/information-communications-technology-supply-chain-security/sbom)
