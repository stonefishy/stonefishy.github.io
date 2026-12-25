---
title: Docker
layout: sheet
technologies: [Docker]
legacy: true
area: Containers
updated: 2026-12-25
description: Review Docker's core concepts, Dockerfile instructions, storage, networking and Compose, with the commands that go with each and the pairs that are easy to confuse.
---

Is a container a small virtual machine? Why does `EXPOSE 80` not make your app reachable? This sheet explains each Docker concept in one line, lists the commands you'll use with it, and collects the pairs that are easy to mix up.

## Core Concepts

| Concept | What it is | Key points |
| --- | --- | --- |
| Image | A read-only template made of stacked filesystem layers plus metadata such as the default command. | Built from a Dockerfile. Identified by a tag (`nginx:1.27`) or an immutable digest (`nginx@sha256:...`). |
| Layer | One filesystem change produced by a Dockerfile instruction. | Layers are shared and cached between images; a changed layer invalidates the cache for every layer after it. |
| Container | A running (or stopped) instance of an image with its own writable layer. | Data in the writable layer disappears when the container is removed. Use volumes for state. |
| Dockerfile | A text file of instructions that builds an image. | Order instructions from least to most frequently changing to reuse the cache. |
| Registry | A server that stores and distributes images, such as Docker Hub, ECR, ACR or Artifact Registry. | A repository holds many tags of one image. Pin digests for reproducible deployments. |
| Docker Engine | The daemon (`dockerd`) and API that build and run containers. | The CLI talks to it over a socket; access to that socket is effectively root access. |
| containerd and runc | The container runtime that manages containers, and the low-level tool that creates them. | Kubernetes talks to containerd directly; it doesn't need Docker Engine. |
| Namespaces | Linux kernel feature that isolates what a process can see: PIDs, network, mounts, users and hostnames. | The reason a container is a process, not a VM: it shares the host kernel. |
| Control groups (cgroups) | Linux kernel feature that limits CPU, memory and I/O. | Set with `--memory` and `--cpus`; exceeding the memory limit gets the process OOM-killed. |
| OCI | The Open Container Initiative image and runtime specifications. | Images built by Docker run on Podman, containerd and Kubernetes. |
| BuildKit | The default build engine since Docker Engine 23. | Parallel stages, cache mounts, build secrets and multi-platform builds with `docker buildx`. |

```bash
docker version
docker info
docker system df
```

## Dockerfile Instructions

| Instruction | What it does | Key points |
| --- | --- | --- |
| `FROM` | Sets the base image and starts a build stage. | Use small, pinned bases such as `-slim`, `alpine` or distroless. Several `FROM` lines make a multi-stage build. |
| `RUN` | Runs a command at build time and commits the result as a layer. | Combine related commands and clean package caches in the same `RUN`. |
| `COPY` | Copies files from the build context into the image. | Copy dependency manifests first, install, then copy source code, to keep the install layer cached. |
| `ADD` | Like `COPY`, but also extracts local tar archives and fetches URLs. | Prefer `COPY` unless you need those features. |
| `WORKDIR` | Sets the working directory for later instructions and the container. | Creates the directory if it doesn't exist. |
| `ENV` | Sets environment variables at build time and run time. | Values persist in the image; don't use it for secrets. |
| `ARG` | Defines a build-time variable passed with `--build-arg`. | Not available in the running container. Use `--secret` for credentials. |
| `EXPOSE` | Documents which port the app listens on. | Doesn't publish the port; you still need `-p`. |
| `USER` | Sets the user for later instructions and the container. | Run as a non-root user in production. |
| `CMD` | Default command or arguments for the container. | Replaced by arguments after the image name in `docker run`. |
| `ENTRYPOINT` | The executable the container always runs. | `CMD` supplies its default arguments. Override with `--entrypoint`. |
| `HEALTHCHECK` | A command Docker runs to report whether the container is healthy. | Shows as `healthy` or `unhealthy`; Compose can wait for it. Kubernetes ignores it and uses probes. |
| `VOLUME` | Declares a mount point for external storage. | Creates an anonymous volume if you don't mount one. |
| `LABEL` | Adds metadata such as version or source repository. | Use OCI label keys such as `org.opencontainers.image.source`. |

Use the exec form, `CMD ["node", "server.js"]`, so the app runs as PID 1 and receives `SIGTERM`. The shell form, `CMD node server.js`, wraps it in `/bin/sh -c`, which may not forward signals.

A multi-stage build compiles in one stage and copies only the output into a small runtime image:

```dockerfile
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q dependency:go-offline
COPY src ./src
RUN mvn -q package -DskipTests

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/app.jar app.jar
USER 1000
ENTRYPOINT ["java", "-jar", "app.jar"]
```

A `.dockerignore` file keeps `.git`, `node_modules`, build output and secrets out of the build context.

## Images and Containers

| Task | Command | Key points |
| --- | --- | --- |
| Build and tag | `docker build -t shop-api:1.0 .` | The `.` is the build context sent to the builder. |
| Build for several platforms | `docker buildx build --platform linux/amd64,linux/arm64 -t REPO:1.0 --push .` | Needed when you build on Apple silicon and deploy to x86 servers. |
| List and inspect images | `docker images`<br>`docker history shop-api:1.0` | `history` shows the size of each layer. |
| Push to a registry | `docker tag shop-api:1.0 REGISTRY/shop-api:1.0`<br>`docker push REGISTRY/shop-api:1.0` | Log in first with `docker login`. |
| Run in the background | `docker run -d --name api -p 8080:80 shop-api:1.0` | `-p HOST:CONTAINER`: open `localhost:8080` on the host. |
| Run once and remove | `docker run --rm -it alpine sh` | `-i` keeps stdin open; `-t` allocates a terminal. |
| Limit resources | `docker run -d --memory 512m --cpus 1.5 shop-api:1.0` | Maps to cgroup limits. |
| Restart automatically | `docker run -d --restart unless-stopped shop-api:1.0` | Policies: `no`, `on-failure`, `always`, `unless-stopped`. |
| List containers | `docker ps -a` | Without `-a` you only see running containers. |
| Logs | `docker logs -f --tail 100 api` | Shows the app's stdout and stderr. |
| Shell into a container | `docker exec -it api sh` | Runs a new process in the running container. |
| Inspect details | `docker inspect api` | IP address, mounts, environment and health status. |
| Live resource usage | `docker stats` | CPU, memory, network and block I/O per container. |
| Stop and remove | `docker stop api`<br>`docker rm api` | `stop` sends `SIGTERM`, then `SIGKILL` after 10 seconds. |
| Clean up | `docker system prune` | Add `-a` to remove unused images and `--volumes` for volumes. |
| Save an image to a file | `docker save -o app.tar shop-api:1.0` | Load it elsewhere with `docker load -i app.tar`. |

## Storage

| Concept | What it is | Common commands |
| --- | --- | --- |
| Volume | Storage managed by Docker, outside the container's writable layer. | `docker volume create pgdata`<br>`docker run -v pgdata:/var/lib/postgresql/data postgres:17` |
| Bind mount | A host file or directory mounted into the container. | `docker run -v "$PWD":/app node:22` |
| tmpfs mount | In-memory storage that disappears when the container stops. | `docker run --tmpfs /tmp shop-api:1.0` |
| Writable layer | Copy-on-write changes made inside the container. | `docker diff api` |

Use volumes for databases and other persistent data, and bind mounts for source code during development.

## Networking

| Driver or concept | What it is | Common commands |
| --- | --- | --- |
| Default bridge | Network used when you don't choose one. | Containers can't reach each other by name here. |
| User-defined bridge | A private network on one host with built-in DNS. | `docker network create shop`<br>`docker run -d --network shop --name db postgres:17` |
| Host | The container shares the host's network stack. | `docker run --network host shop-api:1.0` (no `-p` needed; fully supported on Linux hosts). |
| None | No networking. | `docker run --network none alpine` |
| Overlay | Spans several Docker hosts in a Swarm. | `docker network create -d overlay shop` |
| Macvlan | Gives a container its own MAC address on the physical network. | For apps that must appear as physical devices. |
| Port publishing | Maps a host port to a container port. | `-p 8080:80`; `-p 127.0.0.1:8080:80` binds to localhost only. |

On a user-defined network, the API container reaches the database at `db:5432`, not `localhost:5432`. Inside a container, `localhost` is the container itself.

## Docker Compose

| Concept | What it is | Common commands |
| --- | --- | --- |
| Compose file | `compose.yaml` describing services, networks and volumes. | `docker compose config` validates and shows the merged file. |
| Service | One container definition, scalable to several replicas. | `docker compose up -d --scale worker=3` |
| Project | All resources from one Compose file, named after its directory by default. | `docker compose ls` |
| `depends_on` | Start order between services. | Add `condition: service_healthy` to wait for a health check. |
| Profiles | Services started only when their profile is enabled. | `docker compose --profile debug up` |
| Environment | `.env` file and `environment:` entries. | `.env` fills variables in the Compose file itself. |

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f api
docker compose exec api sh
docker compose down -v
```

`down -v` also removes named volumes, which deletes database data. Compose v2 is the `docker compose` plugin; the old `docker-compose` binary is end-of-life.

## Security

| Practice | Why it matters |
| --- | --- |
| Run as a non-root user | A container escape as root is a host compromise. |
| Use small, pinned base images | Fewer packages mean fewer vulnerabilities and reproducible builds. |
| Scan images | `docker scout cves shop-api:1.0` or a registry scanner finds known CVEs. |
| Keep secrets out of images | `ENV`, `ARG` and copied files remain in layers. Use build secrets and runtime secrets instead. |
| Drop capabilities and use a read-only root filesystem | `--cap-drop ALL --read-only` limits what an attacker can change. |
| Don't mount the Docker socket | Access to `/var/run/docker.sock` is equivalent to root on the host. |
| Consider rootless mode | Runs the daemon and containers as an unprivileged user. |

## Commonly Confused Concepts

| Concepts | Key difference |
| --- | --- |
| Image / container | A read-only template; a running instance with its own writable layer. |
| Container / virtual machine | Isolated processes sharing the host kernel; a full guest OS on virtual hardware. Containers start in seconds; VMs give stronger isolation. |
| `CMD` / `ENTRYPOINT` | Default command that `docker run` arguments replace; the fixed executable that receives those arguments. |
| `COPY` / `ADD` | Plain copy; copy plus tar extraction and URL download. |
| `ARG` / `ENV` | Build time only; build time and run time. |
| `EXPOSE` / `-p` | Documentation; actual port publishing. |
| `RUN` / `CMD` | Executes while building the image; runs when the container starts. |
| Volume / bind mount | Managed by Docker and portable; tied to a host path. |
| `docker stop` / `docker kill` | Graceful `SIGTERM` then `SIGKILL`; immediate `SIGKILL`. |
| `docker exec` / `docker attach` | Starts a new process in the container; connects to the main process's terminal. |
| Tag / digest | A movable name; an immutable content hash. |
| Docker Compose / Kubernetes | Several containers on one host for development; orchestration across a cluster with self-healing and scaling. |
| Docker / Podman | Daemon-based; daemonless and rootless by default. See [Docker vs Podman](/handbook/comparisons/docker-vs-podman/). |

To move an image without a registry, use `docker save` and `docker load` from the table above. For image design rules, see [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/). For running these images in a cluster, see the [Kubernetes cheat sheet](/handbook/cheat-sheets/kubernetes/), and the official [Dockerfile reference](https://docs.docker.com/reference/dockerfile/) for every instruction.
