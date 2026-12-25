---
title: Dockerfile and Container Images
layout: sheet
area: Containers
technologies: [Docker, Containers, Security]
updated: 2026-12-25
description: Eight practices for small, fast-building and secure container images, covering base images, layer caching, multi-stage builds, non-root users, build secrets, signal handling, tagging with SBOMs and regular scanning.
---

A container image packages your application with everything it needs to run, and the Dockerfile is the recipe for it. A careless Dockerfile still works, which is why problems go unnoticed: a 1.5 GB image that takes ten minutes to build, a root process with a compiler and a package manager inside, or an API key hidden in a layer. This guide covers writing Dockerfiles that build quickly, produce small images and are safe to run.

Our example is the API for a recipe-sharing app, written in Python with FastAPI. It runs on Kubernetes, and CI builds a new image for every merge to `main`.

## Quick Reference

| Rule | In short | Why |
| --- | --- | --- |
| 1. Start from a small, pinned, trusted base | Official slim or distroless images, pinned by version or digest. | Fewer packages mean fewer vulnerabilities and repeatable builds. |
| 2. Order layers for caching | Dependencies before source; a `.dockerignore`. | Code changes shouldn't reinstall every dependency. |
| 3. Use multi-stage builds | Build in one stage, copy only the output. | Compilers and caches stay out of production. |
| 4. Run as a non-root user | A fixed UID with no write access to the app. | Root in a container is too close to root on the host. |
| 5. Keep secrets out of layers | BuildKit secret mounts at build time; runtime secrets at run time. | Every layer can be extracted by anyone who pulls the image. |
| 6. Run one process that handles signals | Exec-form `ENTRYPOINT`, app as PID 1 or a tiny init. | Otherwise shutdowns drop requests. |
| 7. Tag immutably and describe the image | Commit-based tags, digests, labels, SBOM and provenance. | You must know exactly what's running and where it came from. |
| 8. Scan and rebuild regularly | Scan in CI and in the registry; rebuild for base updates. | New CVEs appear in images that haven't changed. |

## 1. Start From a Small, Pinned, Trusted Base

Everything in the base image ships with your app and needs patching. Choose the smallest official image that works, and pin it so a rebuild next month doesn't silently change the operating system.

✅ **Good:** `FROM python:3.13-slim` (or a digest such as `python:3.13-slim@sha256:...` for fully repeatable builds), with automated updates from a tool such as Renovate or Dependabot. Distroless or minimal images are even smaller when your app doesn't need a shell.

❌ **Bad:** `FROM python:latest`, a full Debian image with build tools you don't use, or an unofficial image from a personal Docker Hub account.

Alpine images are small, but they use musl instead of glibc. Some Python wheels and native libraries behave differently or need compiling, so test before switching.

## 2. Order Layers for Caching

Each instruction creates a layer, and a change invalidates the cache for every layer after it. Put things that change rarely first.

✅ **Good:** copy the dependency manifest, install dependencies, then copy the source code. A code change rebuilds only the last layers.

```dockerfile
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY src/ ./src/
```

Add a `.dockerignore` so the build context doesn't include `.git`, virtual environments, test data or local `.env` files:

```text
.git
.venv
__pycache__
tests/fixtures/
.env*
```

❌ **Bad:** `COPY . .` as the first instruction, so every one-line change reinstalls all dependencies, and the whole repository, including secrets in `.env`, is sent to the builder.

## 3. Use Multi-Stage Builds

Compilers, headers and package caches are needed to build, not to run. A multi-stage build keeps them in a stage that never ships.

✅ **Good**

```dockerfile
# syntax=docker/dockerfile:1
FROM python:3.13-slim AS build
WORKDIR /app
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
COPY src/ ./src/

FROM python:3.13-slim
RUN useradd --uid 10001 --no-create-home app
COPY --from=build /opt/venv /opt/venv
COPY --from=build /app/src /app/src
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1
WORKDIR /app
USER 10001
EXPOSE 8000
ENTRYPOINT ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

The cache mount speeds up repeated `pip install` runs without storing the cache in a layer. Build it with `docker build -t recipes-api:dev .` and compare sizes with `docker images`.

❌ **Bad:** a single stage that installs `build-essential`, compiles wheels and ships everything, including the compiler, to production.

The same pattern works for compiled languages: build a Go or Java artifact in one stage and copy only the binary or JAR into a runtime image. See Docker's [multi-stage builds](https://docs.docker.com/build/building/multi-stage/).

## 4. Run as a Non-Root User

Containers share the host kernel. A process running as root inside a container is much closer to root on the host than an unprivileged user would be.

✅ **Good:** create a user with a fixed numeric UID, copy application files owned by root so the app can't modify its own code, and switch with `USER 10001`, as in the example above. Numeric UIDs let Kubernetes verify `runAsNonRoot`.

❌ **Bad:** no `USER` instruction, so the app runs as root; or `chmod -R 777 /app` to fix a permission error.

If the app needs to write files, give it a specific directory (or a volume) rather than write access to everything. See [Kubernetes Production Readiness](/handbook/best-practices/kubernetes-production-readiness/) for the matching Pod security context.

## 5. Keep Secrets Out of Layers

Every layer of an image can be extracted by anyone who can pull it. Deleting a file in a later layer doesn't remove it from the earlier one.

✅ **Good:** pass build-time credentials, such as a private package index token, as a BuildKit [secret mount](https://docs.docker.com/build/building/secrets/). It's available only during that `RUN` and never stored:

```dockerfile
RUN --mount=type=secret,id=pip_conf,target=/etc/pip.conf \
    pip install -r requirements.txt
```

```bash
docker build --secret id=pip_conf,src=$HOME/.config/pip/pip.conf -t recipes-api:dev .
```

Runtime secrets, such as the database password, come from the platform at startup: Kubernetes Secrets, a secrets manager or workload identity.

❌ **Bad:** `ARG PYPI_TOKEN` or `ENV DATABASE_PASSWORD=...` in the Dockerfile, or `COPY .env .` followed by `RUN rm .env`. Build arguments and environment values are visible with `docker history` and `docker inspect`.

## 6. Run One Process That Handles Signals

When a container stops, Docker or Kubernetes sends `SIGTERM` to PID 1 and waits before killing it. If PID 1 is a shell that doesn't forward signals, your app never hears about the shutdown.

✅ **Good:** use the exec form, `ENTRYPOINT ["uvicorn", ...]`, so the app itself is PID 1 and can finish in-flight requests. If you need a wrapper script, end it with `exec "$@"`. If your app spawns child processes, add a tiny init such as `tini`.

❌ **Bad:** `ENTRYPOINT uvicorn src.main:app`, the shell form, which runs the app under `/bin/sh -c`. Every deployment then drops requests until the kill timeout.

Keep one main process per container. Run a cron job or sidecar as a separate container rather than a process manager inside the image.

## 7. Tag Immutably and Describe the Image

`latest` and other moving tags make it impossible to say which code is running, or to roll back to it reliably.

✅ **Good:** tag each build with the commit and date, such as `recipes-api:2026.03.02-4f1c9e2`, deploy by that tag or by digest, and add OCI labels such as `org.opencontainers.image.source` and `org.opencontainers.image.revision`. Generate a software bill of materials (SBOM) and provenance during the build, and sign the image:

```bash
docker buildx build --sbom=true --provenance=mode=max \
  -t registry.example.com/recipes-api:2026.03.02-4f1c9e2 --push .
cosign sign registry.example.com/recipes-api@sha256:...
```

❌ **Bad:** `docker push recipes-api:latest` from a developer's laptop, then wondering which commit production is running.

Make tags immutable in the registry so a tag can't be overwritten after release.

## 8. Scan and Rebuild Regularly

An image that hasn't changed can still become vulnerable: new CVEs are published in its base image and libraries every week.

✅ **Good:** scan in CI and fail the build on fixable critical vulnerabilities, using a tool such as Docker Scout, Trivy or your registry's scanner. Rescan images already in the registry, and rebuild on a schedule, or when the base image is updated, even if your code hasn't changed.

```bash
docker scout cves recipes-api:dev
```

❌ **Bad:** scanning once at release and running the same image for a year, or ignoring every finding because the list is too long.

Prioritize findings that are fixable and reachable in your runtime image. A smaller image from rules 1 and 3 makes the list far shorter.

Try it on your own service: compare the size and vulnerability count of your current image with a multi-stage, slim version. The [Docker cheat sheet](/handbook/cheat-sheets/docker/) explains each instruction, and [Docker vs Podman](/handbook/comparisons/docker-vs-podman/) compares the tooling.

[Docker build best practices](https://docs.docker.com/build/building/best-practices/) · [Multi-stage builds](https://docs.docker.com/build/building/multi-stage/) · [Build secrets](https://docs.docker.com/build/building/secrets/) · [Sigstore cosign](https://docs.sigstore.dev/)

## Checklist

- Use a small official base image pinned by version or digest, with automated updates.
- Copy dependency manifests and install them before copying source code.
- Add a `.dockerignore` that excludes `.git`, local environments and secrets.
- Build in one stage and copy only runtime artifacts into the final image.
- Run as a fixed non-root UID that can't modify the application files.
- Pass build credentials as secret mounts and runtime secrets from the platform.
- Use an exec-form `ENTRYPOINT` so the app receives `SIGTERM`.
- Tag by commit, deploy by digest, and publish an SBOM, provenance and signature.
- Scan in CI and the registry, and rebuild regularly for base image updates.
