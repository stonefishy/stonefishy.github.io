---
title: TCP Three-Way Handshake
layout: sheet
area: Networking
technologies: [TCP, Networking]
updated: 2026-12-25
diagram: tcp
diagramAlt: Client sends SYN, server replies with SYN and ACK, and client acknowledges the server's SYN.
diagramSection: How It Works
description: Learn how SYN, SYN-ACK and ACK open a TCP connection, how sequence and acknowledgment numbers line up, and how to observe the handshake from your own code.
---

When your browser opens a new TCP connection to a web server, your computer sends a `SYN` and the server replies with a `SYN, ACK`. At that point we've already sent a message and received a response. Why do we still need a third message?

That question gets to the heart of how TCP sets up a connection. Let's see what the three-way handshake is, follow the sequence numbers through a web request, and then watch the handshake finish before the server application has done anything at all.

## Key Points

- TCP opens a connection with three segments: `SYN`, `SYN, ACK` and `ACK`.
- Three messages are needed to confirm both initial sequence numbers and to reject old duplicate connection attempts.
- A `SYN` consumes one sequence number, so each acknowledgment is the other side's ISN plus one.
- The operating system completes the handshake before the application calls `accept()`; an `ACK` means the peer's stack got the bytes, not that the application processed them.
- For troubleshooting: a timeout means the `SYN` got no answer, a refusal means it got a `RST`, and every new connection costs a round trip before any data.

## What Is the TCP Three-Way Handshake?

The three-way handshake is how two hosts open a TCP connection. It's defined in [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html#section-3.5), which in 2022 replaced the original TCP specification, RFC 793 from 1981. The three segments are:

1. **SYN**: the client asks to open a connection and announces its initial sequence number (ISN).
2. **SYN, ACK**: the server acknowledges the client's ISN and announces its own.
3. **ACK**: the client acknowledges the server's ISN.

After the third segment, both sides consider the connection *established* and can send data in either direction.

The handshake also lets both sides exchange options such as the maximum segment size and window scaling. Those options only appear in `SYN` segments.

## Why Do We Need It?

TCP promises an ordered, reliable byte stream over a network that can lose, delay, duplicate and reorder packets. To do that, each side numbers every byte it sends, and the other side acknowledges those numbers. Before any data flows, both sides need to agree on where each numbering starts.

Each direction has its own sequence space, so there are two starting numbers to confirm. Two messages can carry both numbers, but only three can confirm both. After the `SYN, ACK`, the client knows the server received its ISN. The server still doesn't know whether its own ISN reached the client. The final `ACK` closes that gap.

There's a second reason. RFC 9293 says the principal purpose of the three-way handshake is to stop *old duplicate* connection attempts from causing confusion. A delayed `SYN` from a previous connection might arrive long after the client gave up. When the server replies, the client sees an acknowledgment that doesn't match anything it sent and answers with a reset (`RST`) instead of an `ACK`. No phantom connection is created.

## How It Works

The diagram above shows the three arrows. Let's add the numbers. We'll use `100` for the client and `500` for the server to keep them readable. Real stacks pick hard-to-guess ISNs, so you'll see much larger values in a capture.

{% image /assets/images/handbook/tcp-handshake-sequence-numbers.svg, width=640px, alt="SYN seq 100, SYN-ACK seq 500 ack 101, ACK seq 101 ack 501, then 20 bytes of data with seq 101 to 120 acknowledged with ack 121" %}

| Direction | Flags | Sequence | Acknowledgment |
| --- | --- | ---: | ---: |
| Client to server | SYN | 100 | Not used |
| Server to client | SYN, ACK | 500 | 101 |
| Client to server | ACK | 101 | 501 |

Notice that the first acknowledgment is `101`, not `100`. The server is saying, "I've received your SYN. The next sequence number I expect from you is 101." A `SYN` takes up one position in the sequence space. A plain `ACK` with no data doesn't, so the client's next segment still starts at `101`.

Below the "connection established" line, the client sends a 20-byte HTTP request. Those bytes use sequence numbers `101` through `120`, so the server acknowledges `121` once it receives all of them in order.

One detail that's easy to miss is *who* sends these segments. The operating system's TCP stack handles the whole handshake. The server application only calls `listen()` and later `accept()`. Completed connections wait in an accept queue until the application picks them up.

## Example

We can see that from code. This Python script opens a listening socket, connects to it, and sends a request without the server ever calling `accept()`. Save it as `tcp_handshake.py` and run `python tcp_handshake.py`. It works on Windows, Linux and macOS.

```python
import socket

server = socket.socket()
server.bind(("127.0.0.1", 0))
server.listen()                      # the OS now answers SYNs for this port
port = server.getsockname()[1]

client = socket.create_connection(("127.0.0.1", port), timeout=2)
print("connect() returned: handshake done, accept() not called yet")

client.sendall(b"GET / HTTP/1.1\r\nHost: localhost\r\n\r\n")
print("sendall() returned: bytes handed to the OS, nobody has read them")

conn, peer = server.accept()
print("accept() handed over a connection from", peer[0])
print("server reads:", conn.recv(1024).split(b"\r\n")[0])

for s in (conn, client, server):
    s.close()
```

You should see:

```text
connect() returned: handshake done, accept() not called yet
sendall() returned: bytes handed to the OS, nobody has read them
accept() handed over a connection from 127.0.0.1
server reads: b'GET / HTTP/1.1'
```

`connect()` returns only after the handshake completes, and it did so before the server application accepted anything. The request bytes also reached the server's TCP stack before any application code asked for them: `recv()` found them already waiting. Keep that in mind: a TCP `ACK` means the peer's stack received the bytes, not that the application processed the request. For that you still need the application's response.

Want to see the actual segments? On Linux or macOS, start a capture in one terminal and run `curl -4 -sI https://example.com` in another:

```bash
sudo tcpdump -n -S -c 3 'tcp port 443 and host example.com'
```

The `-S` option prints absolute sequence numbers, and `-c 3` stops after three packets. Look for the flags `[S]`, `[S.]` and `[.]`, which are SYN, SYN-ACK and ACK. Check that each `ack` value is the other side's `seq` plus one, just like `101` and `501` in our table. On Windows, Wireshark shows the same exchange.

## When to Use It

You don't configure the handshake, but knowing it helps whenever a connection misbehaves:

| Symptom | What the handshake tells you |
| --- | --- |
| Connection timed out | The `SYN` got no answer. Often a firewall or security group silently drops it. |
| Connection refused | The host answered the `SYN` with `RST`. Nothing is listening on that port. |
| Slow first request | The handshake costs one round trip before any data, plus the TLS handshake for HTTPS. |
| Clients hang under load | The server's accept queue may be full because the application isn't calling `accept()` fast enough. |

Watch out for these pitfalls:

- **Opening a new connection per request.** Each one pays the handshake round trip. Use HTTP keep-alive and connection pools.
- **Confusing TCP and TLS.** For HTTPS over TCP, the TLS handshake runs after the TCP handshake and adds more round trips: one for a full TLS 1.3 handshake ([RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html#section-2)) and two for a full TLS 1.2 handshake ([RFC 5246](https://www.rfc-editor.org/rfc/rfc5246.html#section-7.3)).
- **Looking for this handshake in HTTP/3.** HTTP/3 runs over QUIC on UDP, which combines transport and TLS setup. You won't find `SYN` packets for those connections.
- **Ignoring SYN floods.** An attacker can send many `SYN`s without completing the handshake to fill the server's queue. Operating systems mitigate this with SYN cookies, and load balancers often absorb it before it reaches you.

## Summary

Next time a client reports a timeout, check whether the `SYN` got any answer at all. If it got a `RST`, look for the missing listener instead of the firewall.

**Related:** [TLS Handshake](/handbook/concepts/tls-handshake/) · [DNS Resolution](/handbook/concepts/dns-resolution/) · [Networking](/handbook/cheat-sheets/networking/) · [REST vs GraphQL vs gRPC](/handbook/comparisons/rest-vs-graphql-vs-grpc/) · [Resilience Patterns in Practice](/handbook/best-practices/resilience/)

[RFC 9293: Establishing a connection](https://www.rfc-editor.org/rfc/rfc9293.html#section-3.5)