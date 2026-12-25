---
title: "Containers: Namespaces and cgroups"
layout: sheet
area: Containers
technologies: [Containers, Docker, Linux, Security]
updated: 2026-12-25
diagram: containers
diagramAlt: A CI build job runs as an ordinary host process, wrapped by namespaces that limit what it sees and a cgroup that limits what it uses.
diagramSection: How It Works
description: Learn what a container really is at the Linux kernel level, from namespaces and cgroups to image layers and OCI runtimes, and what that means for isolation and security.
---

You run `docker run` and get what looks like a fresh machine: its own hostname, its own process list where your app is PID 1, its own network interface. Yet `ps` on the host shows the same process, and the container started about as fast as any other process. So what did Docker actually create?

The short answer is: no machine at all. A container is a normal Linux process that the kernel gives a restricted view of the system and holds to resource limits. In this entry we'll take that apart using a running example, a CI pipeline that runs each build job in its own container, and see which kernel feature provides each piece.

## Key Points

- A container is one or more ordinary host processes, not a virtual machine. They share the host kernel.
- **Namespaces** control what a process can *see*: process IDs, network, mounts, hostname, IPC, users and its cgroup path.
- **cgroups** control what a process can *use*: memory, CPU, process count and I/O.
- An image is a stack of read-only filesystem layers, combined with a writable layer by an overlay filesystem.
- Because the kernel is shared, container isolation is weaker than VM isolation. Treat root in a container as close to root on the host unless you add user namespaces, seccomp and similar controls.

## What Is a Container?

A container is a process (or group of processes) started with its own set of Linux namespaces, placed in a cgroup with resource limits, and given a root filesystem assembled from an image. There's no single "container" object in the Linux kernel. The word describes a combination of features that the kernel provides separately.

Those features arrived over several years: mount namespaces in Linux 2.4.19, cgroups in 2.6.24, and usable user namespaces in 3.8. Docker, released in 2013, made the combination easy to use and added a portable image format. Today the [Open Container Initiative (OCI)](https://opencontainers.org/) standardizes the image format and the runtime contract, and `runc` is the reference runtime that turns an OCI bundle into a running process.

The problem containers solve is packaging and isolation at low cost. You ship an application together with its userland dependencies, and the kernel keeps it from tripping over other workloads on the same host.

## Why Do We Need It?

Think about our CI runner. It executes build jobs from many repositories on the same machine. One job needs Node.js 20, another needs Java 21, and a third runs a test suite that leaks memory. Without isolation, these jobs would fight over installed packages and ports, see each other's processes, and a runaway job could exhaust the host's memory and take everything else down with it.

A virtual machine per job would solve this, but it boots a whole guest kernel and reserves memory for it. A container gives each job its own filesystem, network and process tree while sharing the host kernel, so starting one costs little more than starting a process.

## How It Works

The diagram above shows a build job as one host process. The namespaces around it decide what it can see, and the cgroup decides how much it can use. The image provides its filesystem.

### Namespaces: what a process can see

The [namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html) man page lists the types. These are the ones container runtimes usually set up:

| Namespace | Isolates | Effect for a build job |
| --- | --- | --- |
| `pid` | Process IDs | The job sees its entrypoint as PID 1 and can't see other jobs. |
| `net` | Interfaces, routes, ports | Each job can bind port 8080 without clashing. |
| `mnt` | Mount points | The job gets its own root filesystem. |
| `uts` | Hostname and domain name | The job can set `hostname build-42`. |
| `ipc` | System V IPC, POSIX message queues | Shared memory segments stay private. |
| `user` | User and group IDs | Root inside can map to an unprivileged user outside. |
| `cgroup` | Cgroup root directory | The job sees its own cgroup as `/`. |

Linux also has a `time` namespace for boot and monotonic clocks, which runtimes rarely enable by default. User namespaces are optional in Docker too: unless you enable user namespace remapping or run rootless, root in the container is UID 0 on the host.

### cgroups: what a process can use

Control groups organize processes into a hierarchy and attach resource controllers to it. With [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html), there's a single unified hierarchy under `/sys/fs/cgroup`, and limits are plain files such as `memory.max`, `cpu.max` and `pids.max`. When a job's memory use hits `memory.max` and can't be reclaimed, the OOM killer acts inside that cgroup instead of picking a victim from the whole host.

### Images and overlay filesystems

An image is an ordered list of read-only layers, each an archive of filesystem changes, plus a JSON config. At start-up, the runtime typically uses `overlayfs` to stack the layers and add one writable layer on top. Writes go to that top layer with copy-on-write, so ten build jobs from the same base image share its layers on disk.

### The runtime

A high-level engine such as Docker or containerd pulls the image and prepares an [OCI runtime bundle](https://github.com/opencontainers/runtime-spec): a root filesystem plus a `config.json` describing namespaces, cgroup limits, mounts and the command. A low-level runtime such as `runc` then creates the namespaces, writes the cgroup files, pivots into the root filesystem, drops capabilities, applies a seccomp filter and `exec`s the process.

## Example

You can create namespaces yourself with `unshare` from util-linux. This is illustrative and needs a Linux host with root; it wasn't run for this entry:

```bash
# New PID, mount and UTS namespaces; --mount-proc remounts /proc for the new PID view
sudo unshare --pid --fork --mount-proc --uts bash

hostname build-42
hostname          # build-42 (the host's name is unchanged)
ps -o pid,cmd     # bash appears as PID 1, followed by ps itself
exit
```

Docker does the same and adds cgroup limits. Here's a CI job capped at 512 MiB of memory, one CPU and 200 processes (also illustrative, assuming a cgroup v2 host):

```bash
docker run --rm --memory=512m --cpus=1 --pids-limit=200 \
  alpine:3.20 sh -c 'cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/cpu.max /sys/fs/cgroup/pids.max'
```

Inside the container, the cgroup namespace makes its own cgroup appear at `/sys/fs/cgroup`, so you should see `536870912` (512 × 1024 × 1024 bytes), `100000 100000` (100 ms of CPU time per 100 ms period, which is one CPU) and `200`. If a test then tries to use more than 512 MiB, the kernel kills a process in that container, and if it's the main process Docker reports exit code 137. The other build jobs keep running.

## When to Use It

Containers fit most server workloads that run on Linux: web services, workers, batch jobs and CI steps. They're also the unit that Kubernetes schedules.

| Situation | Containers a good fit? |
| --- | --- |
| Many trusted services on shared hosts | Yes. Cheap isolation and fast start-up. |
| Reproducible build and test environments | Yes. Pin the image digest. |
| Running untrusted code from strangers | Not alone. Add a sandbox such as gVisor or Kata Containers, or use VMs. |
| A different kernel or OS than the host | No. Containers share the host kernel; use a VM. |
| Workloads that load kernel modules | Usually no, unless the host is dedicated to them. |

Pitfalls to watch for:

- **Running as root.** Without user namespaces, UID 0 in the container is UID 0 on the host, held back only by capabilities, seccomp and LSMs such as AppArmor or SELinux. A kernel bug or a mounted Docker socket can turn that into host root. Run as a non-root user.
- **No limits.** A container without `--memory` or `--pids-limit` can still starve the host.
- **Treating the writable layer as storage.** It disappears with the container. Use volumes for data.
- **Assuming VM-level isolation.** All containers on a host share one kernel attack surface.

## Summary

A container is a Linux process with its own namespaces, its own cgroup and a root filesystem built from layered images. Namespaces limit what it sees, cgroups limit what it uses, and an OCI runtime such as `runc` wires them together.

For our CI runner, that means each build job gets a clean environment and a hard memory ceiling at almost no start-up cost. Just remember that the jobs share a kernel, so untrusted code needs an extra sandbox.

**Related:** [Docker cheat sheet](/handbook/cheat-sheets/docker/) · [Dockerfile and Container Images](/handbook/best-practices/dockerfile-and-container-images/) · [Docker vs Podman](/handbook/comparisons/docker-vs-podman/) · [Kubernetes Reconciliation Loop](/handbook/concepts/kubernetes-reconciliation-loop/) · [Zero Trust](/handbook/concepts/zero-trust/)

[namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html) · [Linux cgroup v2 documentation](https://docs.kernel.org/admin-guide/cgroup-v2.html) · [OCI Runtime Specification](https://github.com/opencontainers/runtime-spec)
