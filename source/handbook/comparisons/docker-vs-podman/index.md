---
title: Docker vs Podman
layout: sheet
area: DevOps
technologies: [Docker, Podman, Linux]
updated: 2026-12-25
choices: ['Docker', 'Podman']
criteria: ['Compose-based toolchain', 'Linux user services']
diagramSection: Which One Should You Choose?
description: Compare Docker's daemon with Podman's daemonless, rootless model across tooling, CI tests and service startup, using a library catalog search service.
---

A city library runs a catalog search service in a container. Developers start it with Compose, the CI pipeline runs integration tests that spin up a throwaway database container, and a Linux server runs the service around the clock.

Someone suggests replacing Docker with Podman. The commands look almost identical, so what could break? Let's look at what each engine is, where they differ, and walk the same service through local tests and a server deployment with both.

## Key Points

- Docker runs containers through a long-running daemon, `dockerd`. Podman has no daemon: each command starts the container directly.
- Podman runs rootless by default, with pasta for rootless networking. Docker can run rootless too, but it takes extra setup.
- Most `docker` commands work unchanged with `podman`, but tools that talk to the Docker socket, such as Testcontainers, need Podman's API socket.
- On Linux servers, Podman's Quadlet turns container files into systemd services, while Docker relies on the daemon and restart policies.
- Docker Engine and Podman are free. Docker Desktop needs a paid subscription for professional use in larger organizations.

## What Is Docker?

[Docker](https://docs.docker.com/get-started/docker-overview/) is the container platform that dotCloud released as open source in 2013 and that made Linux containers mainstream. Its core model is **client and daemon**: the `docker` CLI sends requests over a socket to the Docker Engine daemon, `dockerd`, which manages images, networks and volumes and hands containers to `containerd` and an OCI runtime such as `runc`. Since Docker Engine 29, fresh installations also keep images in the [containerd image store](https://docs.docker.com/engine/storage/containerd/) by default. On macOS and Windows, Docker Desktop runs that engine in a Linux VM. Compose, Buildx and Docker Hub round out a very large ecosystem. Docker Desktop needs a [paid subscription](https://docs.docker.com/subscription-billing/desktop-license/) for professional use in larger organizations and for government entities; Docker Engine on Linux doesn't.

## What Is Podman?

[Podman](https://docs.podman.io/en/latest/) is a container engine that started in Red Hat's container tools work, released as 1.0 in 2019 under the Apache 2.0 license, and is now developed in a CNCF-owned GitHub organization. Its core model is **daemonless**: each `podman` command forks the container directly, with a small `conmon` process monitoring it and an OCI runtime such as `crun` or `runc` running it. It was designed to run rootless from the start, groups containers into Kubernetes-style **pods**, and integrates with systemd through Quadlet. Rootless containers get their network through pasta, the default since Podman 5.0. [Podman 6.0](https://github.com/podman-container-tools/podman/releases/tag/v6.0.0) removed slirp4netns, CNI, iptables and cgroups v1 support, so it needs cgroups v2, nftables and Netavark. The CLI is largely Docker-compatible, and an optional API service exposes a Docker-compatible socket. `podman machine` provides the Linux VM on macOS and Windows.

## Key Differences

| Dimension | Docker | Podman |
| --- | --- | --- |
| Architecture | Long-running `dockerd` daemon; the CLI is a client. | No central daemon; each container has its own `conmon` monitor. |
| Root and security | Daemon traditionally runs as root; [rootless mode](https://docs.docker.com/engine/security/rootless/) is available with extra setup. | Rootless by design; container root maps to your user through user namespaces, and pasta provides the network. |
| Performance | Comparable; both hand containers to OCI runtimes. | Comparable; in either engine, rootless networking can add overhead for heavy traffic. |
| Compose | Docker Compose plugin, the reference implementation. | [`podman compose`](https://docs.podman.io/en/latest/markdown/podman-compose.1.html) delegates to an external provider (`docker-compose` or `podman-compose`). |
| Tool compatibility | Most container tools expect the Docker API and socket by default. | Enable `podman.socket` and point `DOCKER_HOST` at it. |
| Service startup | Restart policies, with the daemon started by systemd. | Quadlet turns `.container` files into systemd units, including per-user services. |
| Ecosystem | Docker Desktop, Docker Hub, Buildx, Scout and many integrations. | Buildah, Skopeo, Podman Desktop; strong fit with RHEL and Fedora. |
| Operations and cost | Engine is free; Desktop licensing applies to larger companies. | Free and open source on all platforms. |

{% image /assets/images/handbook/docker-vs-podman-architecture.svg, width=640px, alt="Docker CLI calls the dockerd daemon, which runs containers through containerd and runc, while the Podman CLI starts each container directly with conmon and an OCI runtime, and offers an optional Docker-compatible socket" %}

Notice where the daemon sits in the diagram. With Docker, anything that can talk to its socket can start containers as the daemon's user, which is usually root. With Podman, there's nothing to talk to unless you turn the API socket on.

## A Practical Scenario

The requirement: **run the catalog search integration tests in CI, then keep the service running on a Linux server after reboots.**

### Integration Tests

The tests use Testcontainers to start a throwaway database. With Docker, this works out of the box because Testcontainers finds `/var/run/docker.sock`.

Switch the CI runner to rootless Podman and the first test fails: it can't find a Docker environment. Changing `docker` to `podman` in your scripts doesn't change the socket the library tries to open. Start Podman's API service for your user and point the library at it, as the [Testcontainers Podman notes](https://java.testcontainers.org/supported_docker_environment/) describe:

```bash
systemctl --user enable --now podman.socket
export DOCKER_HOST=unix://${XDG_RUNTIME_DIR}/podman/podman.sock
export TESTCONTAINERS_RYUK_DISABLED=true
```

Disabling Ryuk, the cleanup container, is required for rootless Podman. That means a crashed test run may leave containers behind, so add a cleanup step to the pipeline. Run the suite again from the same shell. If it passes, also check file ownership: write a report into a mounted directory and try deleting it as the CI user.

### Running on the Server

With Docker, a Compose file with a restart policy does the job. The daemon starts at boot and restarts the container:

```yaml
services:
  catalog-search:
    image: registry.example.com/catalog-search:2.3
    ports: ["8080:8080"]
    volumes: ["./index:/data"]
    restart: unless-stopped
```

With Podman, there's no daemon to restart anything, so systemd takes that role. As a `catalog` service account, save a [Quadlet](https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html) file at `~/.config/containers/systemd/catalog-search.container`:

```ini
[Container]
Image=registry.example.com/catalog-search:2.3
PublishPort=8080:8080
Volume=%h/index:/data:Z

[Service]
Restart=always

[Install]
WantedBy=default.target
```

Run `systemctl --user daemon-reload`, and Quadlet generates `catalog-search.service`. Start it with `systemctl --user start catalog-search`. There's one more setting to check. A user's systemd instance normally starts only when that user logs in, so enable lingering with `sudo loginctl enable-linger catalog`. The same applies if you run Docker in rootless mode, because its daemon then runs as a per-user systemd service. Reboot a test host and confirm the service answers on port 8080 before anyone signs in.

## Which One Should You Choose?

Choose **Docker** when your toolchain is built around Compose, Docker Desktop and tools that expect the Docker socket, and you want the most widely documented setup with the least configuration. Choose **Podman** when you deploy to Linux servers where rootless containers and systemd-managed services matter, when you work on RHEL or Fedora, or when Docker Desktop licensing is a concern.

Keep Docker as the team's reference environment until the whole Podman sequence works: Compose profiles, Testcontainers and the reboot test. If those pass, Podman gives you a smaller attack surface on the server at no license cost. Before you upgrade servers to Podman 6, check that they use cgroups v2 and nftables; older hosts need an OS upgrade first or have to stay on Podman 5.

**Related:** [Containers: Namespaces and cgroups](/handbook/concepts/containers/) · [Docker cheat sheet](/handbook/cheat-sheets/docker/) · [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/) · [VMs vs Containers vs Serverless](/handbook/comparisons/vms-vs-containers-vs-serverless/) · [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/)

[Docker rootless mode](https://docs.docker.com/engine/security/rootless/) · [Podman Compose](https://docs.podman.io/en/latest/markdown/podman-compose.1.html) · [Quadlet](https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html) · [Podman 6.0 release notes](https://github.com/podman-container-tools/podman/releases/tag/v6.0.0)
