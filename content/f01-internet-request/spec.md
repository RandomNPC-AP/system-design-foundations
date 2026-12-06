---
slug: f01-internet-request
id: F01
title: "How a Request Travels: DNS, IP, TCP/UDP, TLS, HTTP"
phase: 0
bridges_to: none (roadmap says "–"; bridge table below points at mastery-11-object-storage-cdn as the nearest forward link, see Open questions)
---

# F01: How a Request Travels

Summary line for the chapter header: *What happens between typing a name and seeing a page, and why every step costs a round trip.*

All latency figures are **indicative** toy numbers. Addresses use the documentation range `192.0.2.0/24` (RFC 5737), which never points at a real host.

---

## Tab 1: Learn

### Before You Start

1. You have used a browser and a URL like `https://club.example/events`. *(No prior module needed.)*
2. You know a program can read a number from memory in nanoseconds but waiting for another computer takes milliseconds. *(RAM vs. disk intuition is enough.)*
3. You know what a function call with arguments and a return value is; a request is the same idea across a network.

### Everyday Analogy

Mailing a letter to a friend you only know by name. First you look up their street address in a phone book, then you knock to confirm someone is home, then you agree on a secret code so the postman can't read it, then you hand over the letter. The analogy breaks down because every step here is a separate message that has to cross the wire and come back, not a one-time chore.

### Why This Exists

**Problem.** Your laptop and a server are strangers on a network of millions of machines. Humans use names, but the network only moves packets between numbers. Packets can also be lost, reordered, or read by anyone along the way.

**Fix.** Layers, each solving one problem: DNS turns a name into an address, IP carries packets there, TCP makes delivery reliable and ordered, TLS makes it private, and HTTP says what you want.

**When not to use it.** Skip TCP when late data is worthless (live video frames, game positions); use UDP. Skip a fresh connection per request: reuse one.

### Follow One Request (StepTrace)

Toy setup: one round trip (RTT) to everything is 50 ms, the server needs 20 ms to build the page, TLS 1.3, nothing cached.

| # | label | detail |
|---|---|---|
| 1 | Name to number | Your laptop asks a DNS resolver "where is `club.example`?" and gets `192.0.2.10`. One round trip: 50 ms. |
| 2 | Connect | TCP handshake: you send SYN, the server replies SYN-ACK, you send ACK. You can send data after one round trip: 50 ms. |
| 3 | Make it private | TLS 1.3 handshake: both sides agree on a key and the server proves it owns `club.example`. One round trip: 50 ms. |
| 4 | Ask and answer | You send `GET /events`; 20 ms later the server replies `200 OK` with the page. One round trip plus 20 ms: 70 ms. |
| 5 | Click again | Steps 1 to 3 are skipped (name cached, connection kept open). Only step 4 repeats: 70 ms instead of 220 ms. |

Total first visit: 50 + 50 + 50 + 70 = **220 ms**. Second click: **70 ms**.

### Step-by-Step Building Blocks (ConceptCardGroup, 7 cards)

1. **IP address and port**
   - *definition:* An IP address is the number that identifies a machine on a network; a port is the number that identifies which program on that machine should get the packet.
   - *example:* `192.0.2.10:443` is machine `192.0.2.10`, program listening on port 443 (the usual HTTPS port). 10 apps on one server need 10 different ports.
   - *gotcha:* An IP address names a network position, not a physical box. Your phone's address changes when you move from Wi-Fi to mobile data.

2. **DNS lookup**
   - *definition:* The phone book of the internet: it maps a name to one or more IP addresses.
   - *example:* `club.example` has an answer valid for a TTL of 300 s. Your laptop reuses the answer for 5 minutes, so 60 page loads in 5 minutes cost 1 lookup, not 60.
   - *gotcha:* A long TTL makes lookups cheap but also makes changes slow: if you move the server, some users keep going to the old address until their cached answer expires.

3. **TCP handshake**
   - *definition:* TCP is the protocol that makes a network behave like a reliable, ordered pipe; its handshake agrees both sides are ready before data flows.
   - *example:* Send 3 chunks A, B, C. If B is lost, TCP notices the gap, asks for B again, and delivers A, B, C in order. Cost of the handshake: 1 round trip = 50 ms in our toy setup.
   - *gotcha:* "Reliable" means retried, not instant. A single lost packet makes everything behind it wait (a typical first retransmission timer is around 1 s, indicative).

4. **TLS handshake**
   - *definition:* TLS encrypts the connection and proves, using a certificate, that you are talking to the real owner of the name.
   - *example:* TLS 1.3 needs 1 round trip (50 ms); TLS 1.2 needs 2 (100 ms). Over TCP, the first HTTPS request therefore waits 1 + 1 = 2 round trips before it is even sent on TLS 1.3.
   - *gotcha:* Encrypted is not the same as trustworthy. A scam site can have a perfectly valid certificate for its own name.

5. **HTTP request and response**
   - *definition:* The agreed format for asking for something (method + path) and getting an answer (status code + body).
   - *example:* `GET /events` returns `200 OK` plus the page; `GET /nope` returns `404 Not Found`; a crash on the server returns `500`.
   - *gotcha:* Status codes are about the request, not about whether the user is happy. A `200` can still carry an error message in the body.

6. **UDP**
   - *definition:* A bare-bones alternative to TCP: you send a packet and hope; there is no handshake, no retry, no ordering.
   - *example:* A game sends your position 60 times a second. If packet 41 is lost, packet 42 (16 ms later) makes it irrelevant, so waiting for a resend would be worse.
   - *gotcha:* "No guarantees" means the application must handle loss itself if it cares. DNS also uses UDP: if no answer arrives, the client asks again.

7. **Connection reuse (keep-alive)**
   - *definition:* Keeping the same TCP + TLS connection open and sending several requests over it.
   - *example:* A page needs 10 files. New connection each time: 10 x (50 + 50 + 70) = 1,700 ms of waiting if done one after another. One reused connection: 50 + 50 + 10 x 70 = 800 ms.
   - *gotcha:* An open connection holds memory on the server for as long as it stays open; thousands of idle users cost something.

### Common Beginner Myths

- **Myth: "The internet finds a site by its name."** The network only moves packets between IP addresses; names are translated once by DNS before the first packet.
- **Myth: "HTTPS means the site is safe."** It means the connection is private and the server owns that name. It says nothing about whether the owner is honest.
- **Myth: "UDP is just a worse TCP."** UDP trades guarantees for speed. For live video or game state it is the better choice because a late packet is useless.
- **Myth: "Faster internet (more bandwidth) fixes slow small pages."** A small page is dominated by round trips (latency), not by how many megabits per second fit on the wire.

---

## Tab 2: Play

### Concept

A horizontal timeline of one HTTPS request, drawn as five segments: DNS, TCP, TLS, HTTP request/response, server work. Segment widths are proportional to time. The learner sees which round trips exist and how RTT, loss and reuse change the total. One idea: **latency is the number of round trips times the distance**.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Round-trip time | Slider | 10 to 300 ms, step 10 | 50 ms | How long a message takes to go there and back. |
| Packet loss | Slider | 0 to 20 %, step 1 | 0 % | Share of messages dropped on the way. |
| DNS answer cached | Toggle | on / off | off | Whether your laptop already knows the IP. |
| Connection | Segmented | `New, TLS 1.2` / `New, TLS 1.3` / `Reused` | `New, TLS 1.3` | Whether TCP and TLS must be set up first. |

### Model (pure `simulate()`, no randomness)

Constants: `SERVER_MS = 20`, `RTO_MS = 1000` (typical initial TCP retransmission timer, indicative), `CEILING_MS = 10000`.

```
dnsRounds  = dnsCached ? 0 : 1            // resolver assumed one RTT away (indicative)
tcpRounds  = connection == Reused ? 0 : 1
tlsRounds  = Reused ? 0 : (TLS 1.2 ? 2 : 1)
httpRounds = 1
rounds     = dnsRounds + tcpRounds + tlsRounds + httpRounds

waitMs     = rounds * rtt
lossMs     = rounds * (lossPct / 100) * RTO_MS     // expected extra wait, first loss only
totalMs    = min(waitMs + SERVER_MS + lossMs, CEILING_MS)
```

- Segment widths: `dns = dnsRounds*rtt`, `tcp = tcpRounds*rtt`, `tls = tlsRounds*rtt`, `http = rtt`, `server = SERVER_MS`, `loss = lossMs`.
- **Clamps and guards:** `rtt` is clamped to its slider range; `lossPct` to 0..20; every output goes through `finite()` (non-finite becomes `CEILING_MS`); if `totalMs >= CEILING_MS` show `>10 s (saturated)`. Bar widths divide by `max(totalMs, 1)`.
- Metrics shown: total time, round trips, share of time spent on setup `= (dns+tcp+tls) / total` (0 when total is 0), expected loss penalty.

### Presets (3)

| Name | Round-trip | Loss | DNS cached | Connection | Learner should see (total) |
|---|---|---|---|---|---|
| Cold first visit | 50 ms | 0 % | off | New, TLS 1.2 | 5 round trips: 250 + 20 = **270 ms**; setup is 150 of 270 ms |
| Warm repeat visit | 50 ms | 0 % | on | Reused | 1 round trip: 50 + 20 = **70 ms**; no setup bars |
| Bad mobile network | 200 ms | 5 % | off | New, TLS 1.3 | 4 round trips: 800 + 20 + 200 = **1,020 ms**; loss bar is visible |

### Try This in 60 Seconds (3 missions)

1. Load **Cold first visit**, then switch Connection to `New, TLS 1.3`. Total drops from 270 ms to 220 ms because TLS 1.3 needs one round trip instead of two.
2. Load **Warm repeat visit**, then raise Round-trip time from 50 ms to 200 ms. Total goes from 70 ms to 220 ms: even with no setup, every remaining round trip pays the full distance.
3. Leave defaults (220 ms), then raise Packet loss to 10 %. Total jumps to 620 ms because each of the 4 round trips risks a roughly 1 s retransmission wait (4 x 0.10 x 1000 = 400 ms expected).

### Explain why (events, one line each)

- DNS not cached: "DNS lookup added 1 round trip: the name must become an IP address before any packet can be sent."
- New connection: "TCP handshake added 1 round trip: both sides must agree before data flows."
- TLS 1.2: "TLS 1.2 needs 2 round trips; TLS 1.3 needs 1."
- Loss > 0: "About X ms expected lost to retransmissions: a dropped packet is only resent after a timeout of roughly 1 s (indicative)."
- Setup share above 50 %: "More than half the time is setup, not content: reuse the connection to skip it."
- Total at ceiling: "Saturated: shown as >10 s."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Count round trips before optimising anything else: DNS, TCP, TLS and the request are each one or more.
2. Reuse connections and cache DNS; use TCP unless late data is worthless, then use UDP.
3. Measure first: open the browser's Network tab and read the timing breakdown for one real request.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Amazon Route 53 (aws) | Managed authoritative DNS | Health-checked failover records, tight AWS integration | Cached answers keep serving the old IP until the TTL ends |
| Cloudflare (oss/commercial edge) | DNS plus CDN and TLS termination at edge locations | Terminates TLS close to users, cutting handshake distance | You now trust a third party with your traffic path |
| nginx (oss) | Web server and reverse proxy | TLS termination, keep-alive connections, static files | Mis-set keep-alive timeouts hold too many idle connections |
| Let's Encrypt (oss) | Free certificate authority | Automated, short-lived TLS certificates | Certificates expire (90 days); renewal must be automated |
| `dig` (oss) | Command-line DNS query tool | Seeing the exact answer, TTL and which resolver replied | Shows what your resolver says, not what every user sees |
| Browser DevTools Network tab | Built-in request timing viewer | Splitting a request into DNS, connect, TLS, wait, download | Timings include your own machine and network, not only the server |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-11-object-storage-cdn` (see Open questions)

| Plain-English intuition | Mastery term |
|---|---|
| "The phone book answer stays valid for 5 minutes" | DNS TTL; GeoDNS failover window (detection + TTL + over-holding resolvers) |
| "Several servers answer to the same number" | Anycast (BGP withdrawal vs GeoDNS) |
| "A nearby copy answers instead of the far server" | CDN edge hit ratio; origin offload |
| "Keep the connection open instead of redialing" | Connection reuse and its cost in per-connection state |
| "A server that is up but not answering well" | Gray failure; stale-if-error |

What changes at massive scale (`changes`, exactly 3):

1. One name maps to many machines in many regions, so DNS answers differ by user and caches disagree about where to go.
2. Handshake cost is paid by millions of clients at once, so it moves to edge locations near users and connection state becomes a capacity limit.
3. Failures are partial (one region, one network path), so "is it up?" becomes "who can reach it, and how fast?".

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f01-internet-request-`)

**`f01-internet-request-q1` (scenario).** A student types `club.example` and nothing else is known by the laptop. Before any web page data can be requested, what must happen first?
- A. The browser opens a TLS connection to `club.example`.
- B. DNS turns `club.example` into an IP address. **(correct)**
- C. The server sends the HTML page.
- D. The laptop sends an HTTP `GET`.
- *Hint:* Packets travel between numbers, not names.
- *Explanation:* Only IP addresses are routable, so the name must be resolved first (B). TLS (A) and HTTP (D) need an address to connect to, and the server (C) cannot send a page nobody has asked for.

**`f01-internet-request-q2` (scenario).** A multiplayer game sends each player's position 60 times per second. A packet carrying position 41 is lost. What is the best transport choice?
- A. TCP, so position 41 is always delivered in order.
- B. TCP with a longer timeout.
- C. UDP, because position 42 arrives 16 ms later and makes 41 useless. **(correct)**
- D. HTTP polling every second.
- *Hint:* Ask whether the lost data is still worth anything when the resend would arrive.
- *Explanation:* UDP (C) skips waiting for a resend of data that is already stale. TCP (A, B) would hold back newer positions until the old one is recovered. Polling once a second (D) is far too slow for 60 updates per second.

**`f01-internet-request-q3` (scenario).** On café Wi-Fi someone captures all your traffic to `https://club.example`. What does TLS protect you from here?
- A. They can read your password in the request.
- B. They can still see the content of the page you load.
- C. They cannot read the request or response contents, and the certificate shows you reached the real `club.example`. **(correct)**
- D. They cannot tell that you contacted `club.example` at all.
- *Hint:* TLS protects the content of the conversation and checks who you are talking to.
- *Explanation:* C is right: content is encrypted and the server proves ownership of the name. A and B are false because encryption hides them. D is false: the destination IP address, and usually the name, are still visible to a network observer.
**`f01-internet-request-q4` (scenario).** Round trip to the server is 100 ms. Nothing is cached, you use TLS 1.3, and the server takes 0 ms. How long until the first response byte arrives?
- A. 100 ms
- B. 200 ms
- C. 300 ms
- D. 400 ms **(correct)**
- *Hint:* Count DNS, TCP, TLS, then the request itself.
- *Explanation:* DNS 1 + TCP 1 + TLS 1.3 1 + HTTP 1 = 4 round trips x 100 ms = 400 ms (D). A counts only the HTTP exchange, B stops after TCP, C forgets one of the four steps.

### Mini-design prompt (`defend`-style, id `f01-internet-request-design`)

**Prompt.** Design how browsers reach "ClubHub", a school clubs site with 10,000 students. About 20% are online at lunch, each loading one page per minute; a page needs 10 requests. Students are on campus Wi-Fi with a 30 ms round trip. Say what happens on the first load, what you do to keep later loads fast, and what you would watch.

**Requirements.** HTTPS only; first load under 300 ms of network time; one small server is acceptable.

**Walkthrough answer.**
1. Load estimate: 10,000 x 20% = 2,000 users; 2,000 pages/min / 60 = about 33 pages/s; x 10 requests = about 330 requests/s (indicative; one small server handles this for small pages).
2. First load, nothing cached, TLS 1.3: DNS 1 + TCP 1 + TLS 1 + HTTP 1 = 4 round trips x 30 ms = 120 ms plus server time. It meets the 300 ms goal.
3. If the server only offered TLS 1.2: 5 round trips = 150 ms. Turn on TLS 1.3.
4. Later loads: keep-alive reuses the connection, so each request costs 1 round trip = 30 ms instead of 120 ms; set the DNS TTL to 300 s so the name is looked up once per 5 minutes per student.
5. Sequential loading of 10 files over one reused connection: 10 x (30 + server time). Browsers open several connections or multiplex requests to overlap them; check in DevTools rather than assuming.
6. Watch: time to first byte in the Network tab, TLS certificate expiry date (automate renewal), and open-connection count on the server against its limit.

**Self-check rubric.**
- You counted round trips, not just "fast internet".
- You named at least two things to reuse or cache (connection, DNS answer).
- You tied each claim to a number you can recompute.
- You said what you would measure before changing anything.

### Glossary (9 terms; every `<Term>` used in the chapter must appear here)

| Term | Plain-English definition |
|---|---|
| IP address | The number that identifies a machine on a network (`192.0.2.10`). |
| Port | The number that picks which program on a machine gets the packet (`443` for HTTPS). |
| DNS | The system that turns a name like `club.example` into an IP address. |
| TTL | How long, in seconds, an answer may be reused before asking again (300 s = 5 minutes). |
| Round trip (RTT) | The time for a message to reach the other side and for the reply to come back (50 ms in our toy setup). |
| TCP | The protocol that delivers data reliably and in order, at the cost of a handshake and waiting for resends. |
| UDP | The protocol that just sends packets with no handshake, retry, or ordering (used for live games and video). |
| TLS | The protocol that encrypts a connection and proves the server's identity with a certificate. |
| HTTP | The request/response format for asking for pages and data (`GET /events` returns `200 OK`). |

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F01 as bridging to "–" (none), but the chapter must end with a `BridgeCard`, which requires a `masterySlug`. This spec points it at `mastery-11-object-storage-cdn`, the nearest chapter for DNS TTL, anycast and edge caching. Confirm, pick another, or change the roadmap row.
2. **Resolver distance.** The model charges DNS as one full RTT to the resolver (indicative). In practice a resolver is often nearer than the server; change if you want the sandbox to expose a separate resolver RTT (would be a fifth control).
3. **Source verification.** No external source was fetched. The RTO of ~1 s, the TLS 1.3 vs 1.2 round-trip counts, and the tool descriptions are from memory and marked indicative.
