---
title: Find a Process Using a Port
layout: sheet
area: Networking
technologies: [Linux, macOS, PowerShell, TCP]
flow: ['Find TCP listener', 'Read its PID', 'Identify the app', 'Recheck port 8080']
updated: 2026-04-13
description: Identify which local application is listening on a TCP port before changing its configuration.
---

You click **Run** in your IDE and the application tells you port 8080 is already in use. You close the browser tab for `localhost:8080` and try again. Same error.

Closing the tab closes a client connection. The server can still be listening for the next request. Let's find out which process is listening before we stop anything.

## 1. Find the TCP listener

Run the command for your operating system on the machine where the server failed to start. On Linux, `ss` comes with `iproute2`. On macOS, we'll use `lsof`. Both commands limit the results to TCP listeners on port 8080.

```bash
# Linux
ss -ltnp 'sport = :8080'

# macOS
lsof -nP -iTCP:8080 -sTCP:LISTEN
```

In Windows PowerShell, `OwningProcess` gives us the process ID (PID). We can pass it straight to `Get-Process` to display the name and path:

```powershell
$listeners = Get-NetTCPConnection -LocalPort 8080 -State Listen
$listeners | Select-Object LocalAddress, LocalPort, OwningProcess
$listeners.OwningProcess | Sort-Object -Unique | ForEach-Object {
    Get-Process -Id $_ | Select-Object Id, ProcessName, Path
}
```

## 2. Check the owner

On Linux, look for `pid=` in the output. Here's an illustrative line from `ss`:

```text
State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
LISTEN 0      100        127.0.0.1:8080      0.0.0.0:*     users:(("java",pid=1234,fd=45))
```

On macOS, check the `PID` column. If the number is `1234`, for example, you can look up the user and command like this:

```bash
ps -p 1234 -o pid,user,comm
```

Suppose you see `java` listening on `127.0.0.1:8080`. That tells you a JVM is listening on the IPv4 loopback interface. It doesn't tell you which Java project you started. Check the PID against the applications still running in your IDE.

You may also see `0.0.0.0:8080`, which covers all local IPv4 addresses. Two rows with the same PID still refer to one process. If the socket belongs to another user, you may not be able to see the process details.

## 3. Resolve the conflict

Found an earlier instance of your application? Stop it in its terminal or IDE, then repeat the listener check. This time you should see no matching listener. PowerShell may report that it couldn't find any matching objects. Start the application again and check that the new PID now owns port 8080.

If another service needs 8080, give your application a different port. If you didn't find a TCP listener at all, check whether the application uses UDP or runs inside a container. A conflict inside the container and a conflict publishing a port on the host happen in different places. For the latter, check the port mappings in `docker ps`.

[Linux ss manual](https://man7.org/linux/man-pages/man8/ss.8.html) · [Microsoft: Get-NetTCPConnection](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-nettcpconnection)
