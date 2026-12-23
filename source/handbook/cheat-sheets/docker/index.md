---
title: Docker
layout: sheet
technologies: [Docker]
legacy: true
area: Containers
updated: 2026-11-27
description: Build images, map ports, inspect container logs and run Compose services.
---

Should you open `localhost:80` or `localhost:8080` when Docker shows `8080:80`? Let's run Nginx and check its access log.

## Run a local web server

```bash
docker run --rm -d --name handbook-web -p 127.0.0.1:8080:80 nginx:alpine
curl -I http://127.0.0.1:8080
docker logs --tail 10 handbook-web
docker stop handbook-web
```

You should see `200 OK` from `curl` and a `HEAD /` request in the log. Your browser uses the port on the left, **8080**. Docker forwards the request from the host's loopback interface to port **80** in the container.

Want to try `docker port` or `docker exec` below? Leave `docker stop` until you're done. With `--rm`, Docker removes the container as soon as it stops, but keeps the image.

## Images and containers

| Task | Command |
| --- | --- |
| Build from the current directory | `docker build -t demo:local .` |
| List images | `docker image ls` |
| Include stopped containers | `docker ps -a` |
| Check published ports | `docker port handbook-web` |
| Open a shell while running | `docker exec -it handbook-web sh` |
| Sample CPU and memory | `docker stats --no-stream` |
| Check disk use | `docker system df` |

`exec` starts a process inside an existing container. `run` creates a new container, even if the image is already running.

## Compose v2

Run from the directory containing `compose.yaml`. Replace `web` with a service name from the first command.

```bash
docker compose config --services
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 web
docker compose stop
```

`stop` preserves containers for `docker compose start`. `down` removes the project's containers and default network. Keep persistent data in volumes or bind mounts, not the container's writable layer.

[Docker CLI reference](https://docs.docker.com/reference/cli/docker/)
