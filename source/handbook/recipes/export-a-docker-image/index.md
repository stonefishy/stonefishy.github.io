---
title: Export a Docker Image
layout: sheet
area: Containers
technologies: [Docker, Linux]
flow: ['Record image ID', 'Save archive', 'Verify checksum', 'Load image']
updated: 2025-06-18
description: Transfer a tagged Docker image between hosts without a registry and check that its identity survived.
---

You've built `demo-api:1.2` on your laptop. Now you need to run it on a test server that can't pull the image from your registry. How do you get the same image onto the server without rebuilding it?

You might think of `docker export` first. That gives you a container's filesystem. To keep the image layers and the `demo-api:1.2` tag, we'll use `docker image save` on one machine and `docker image load` on the other.

## 1. Identify the source image

We'll use two Linux machines with Docker Engine running, access to the Docker daemon, `sha256sum` and enough space for the archive. Start in a fresh directory on the source machine and substitute your own local, single-platform image.

Run `inspect` first and keep the output. If you see `linux/amd64`, for example, check that the test server can run that platform before you copy a large file.

```bash
docker image inspect demo-api:1.2 \
  --format '{{.Id}} {{.Os}}/{{.Architecture}}'
docker image save --output demo-api.tar demo-api:1.2
sha256sum demo-api.tar > demo-api.tar.sha256
```

If any command fails, stop there. Otherwise, you should have two files: `demo-api.tar` contains the image and `demo-api.tar.sha256` contains the checksum we'll use to check the transfer.

## 2. Transfer and check the archive

Copy both files to the same directory on the test server using your approved transfer method. Switch to that directory on the server and run:

```bash
sha256sum --check demo-api.tar.sha256
```

You should see `demo-api.tar: OK`. If the checksum doesn't match, copy the archive again before loading it. This check catches a damaged transfer. Since the checksum came with the archive, it can't tell you who supplied the image. Only load images from a trusted source.

## 3. Restore the tag

What if someone has already built `demo-api:1.2` on the server? Check `docker image ls demo-api`. Loading the archive can move that tag to a different image, so give the existing image another tag first if you need to keep it.

```bash
docker image load --input demo-api.tar
docker image inspect demo-api:1.2 \
  --format '{{.Id}} {{.Os}}/{{.Architecture}}'
```

Look for `Loaded image: demo-api:1.2`. Compare the `inspect` output with the line you saved from your laptop. The image ID and platform should match. Don't compare the image ID with the checksum from step 2. That checksum describes the entire tar file.

You can now use `demo-api:1.2` in your [Docker or Compose commands](/handbook/cheat-sheets/docker/). If the API needs environment variables or data from a mounted volume, set those up separately. Loading an image doesn't recreate a running container.

[Docker: image save](https://docs.docker.com/reference/cli/docker/image/save/) · [Docker: image load](https://docs.docker.com/reference/cli/docker/image/load/)
