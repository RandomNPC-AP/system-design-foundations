---
slug: f17-chat-system-101
id: F17
title: "Chat System 101"
phase: 1
bridges_to: mastery-08-chat-system
---

# F17: Chat System 101

Summary line for the chapter header: *Follow one message from Ana's phone to Ben's: an open connection to a chat server, a registry that says which server Ben is on, a numbered history stored before the ✓, sync for phones that were offline, and the heartbeats behind "online".*

All latencies, per-server connection counts, store capacities, message rates and sizes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real chat systems vary widely.

**Batch scope.** F17 owns how a chat message gets from one phone to another: every online phone holds one long-lived connection (a WebSocket, F02) to some chat server; a connection registry (user → chat server) lets server 1 route to server 3; every message is stored in its conversation's history **before** the sender gets ✓; order within a conversation comes from a per-conversation sequence number assigned at the server (F16 explains why phone clocks can't order); retried sends are made harmless with a client message id; delivery states sent ✓ / delivered ✓✓ / read come from acks; offline recipients: the message waits in the history, a push notification is handed to F15's pipeline, and the phone syncs "everything after seq X" on reconnect (the cursor idea from F13); presence (online / last seen) via heartbeats every H seconds and a missed-beats timeout, with its trade-off; small group chats as one stored copy and one delivery per other member; and capacity toy math (servers needed, cross-server share, heartbeats/s, storage per day). It does **not** re-teach polling vs SSE vs WebSocket mechanics (F02: "the phone keeps a WebSocket open, see F02"), queues, logs or consumer groups (F14: "a queue between servers" at most), the notification pipeline, device tokens or provider limits (F15: "hand it to the notification service, see F15"), id generation, clock skew or Lamport clocks (F16: referenced), feed fan-out trade-offs (F13: one contrast in the group card), sharding mechanics (F10: "split the history by conversation id"), replication (F09: "× 3 copies"), or transactions (F18). End-to-end encryption, multiple devices per user, huge channels, reconnect storms and presence at Mastery scale are **named only** (M08).

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Chat server · Connection registry · Conversation history · Sequence number · Client message id · Ack · Delivery status · Offline sync · Presence · Heartbeat

"Long-lived connection", "route", "hop", "last seen", "group chat", "gap", "watermark" ("read up to 18"), "reconnect storm" and "end-to-end encryption" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "WebSocket" (F02), "load balancer" (F03), "idempotent" (F02, F06), "replication" and "copies" (F09), "shard" (F10), "cache" (F12), "cursor pagination" and "fan-out" (F13, F08), "queue" (F14), "push notification" and "notification provider" (F15), "clock skew" and "Lamport clock" (F16) are earlier chapters' terms and are used unwrapped with a pointer. F14 explained "ack" inline for queues; here **Ack** is wrapped because it is the core of delivery states, and its definition uses the same meaning ("I got it"). F15's Term "Delivery receipt" is the *provider's* report about a push; this chapter's **Delivery status** is your own app's ✓ / ✓✓ / read, and card 6 says so. F09 used "heartbeat" unwrapped for leader failure detection; here it is wrapped because presence is built on it, and card 8 points back to F09.

### Toy setup (used across Learn)

A campus chat app runs **3** chat servers, **CS1**, **CS2** and **CS3**, in one data center.

| Person | Phone | Connected to |
|---|---|---|
| Ana | online | CS1 |
| Ben | online | CS3 |
| Chen | online | CS2 |
| Dev, Eli | offline (app closed) | none |

- **Conversation `c42`** (Ana and Ben) has messages with sequence numbers **1 … 17**; Ben's phone has seen all 17.
- **Group `g7`** ("Study group": Ana, Ben, Chen, Dev, Eli: **5** members) has messages **1 … 40**.
- Toy timings (indicative, the same 25 ms one-way phone delay as F02): phone ↔ chat server **25 ms** each way, append to the history **5 ms**, registry lookup **1 ms**, chat server → chat server **2 ms**.

---

## Tab 1: Learn

### Before You Start

1. From F02: a WebSocket is one connection that stays open, so the server can send to the phone at any moment without the phone asking; every open socket costs the server memory, even when silent.
2. From F16: every machine's clock is a little off, so two events closer together than the skew can sort in the wrong order; a counter carried with the conversation fixes that.
3. From F13 and F15: a cursor asks "give me what's after X" so new items never shift the answer, and a push notification reaches a phone whose app is closed, through Apple's or Google's service.

### Everyday Analogy

An old telephone exchange has several operators, each with a switchboard, and every caller is plugged into exactly one board; a big wall chart shows which operator each person is plugged into, so an operator holding a note for Ben looks him up and passes it to the right board. If Ben isn't plugged in, the note goes into his pigeonhole, numbered, and he collects every note after the last one he read when he comes back. A small light on each board shows who is on the line, and it only goes dark when the operator notices the caller has stopped answering. The analogy breaks down on scale: an operator handles a few lines, but one chat server holds tens of thousands of open connections (indicative).

### Why This Exists

**Problem.** Ana sends "Lunch at 1?" and expects Ben's phone to show it within a fraction of a second. Asking the server every few seconds (F02) is slow and wasteful, Ana and Ben are usually connected to *different* servers, Ben's phone may be off, and phone clocks disagree, so messages can't be ordered by when the phone says they were sent.

**Fix.** Every online phone keeps one open connection to some chat server. A registry records which server each user is on, so server 1 can pass a message to server 3. Every message is stored and numbered in its conversation's history before Ana sees ✓; phones that were offline ask for "everything after number 17".

**When not to use it.** A class forum where replies can wait a minute is fine with ordinary requests and polling. Open connections, registries and presence are worth it when people expect replies in under a second.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: Ana (on CS1) sends "Lunch at 1?" in conversation `c42`; Ben is on CS3.

| # | label | detail |
|---|---|---|
| 1 | Ana taps send | Her phone gives the message a client message id `a-1042` and sends it over its open WebSocket to CS1: arrives after **25 ms**. |
| 2 | Store, then ✓ | CS1 appends it to `c42`'s history as seq **18** (the last was 17): **5 ms**. Only then does it reply "stored as 18"; Ana sees **✓** at 25 + 5 + 25 = **55 ms**. |
| 3 | Find Ben | CS1 asks the registry where Ben is: `Ben → CS3`, **1 ms**. It passes the message to CS3: **2 ms**. |
| 4 | Ben's phone | CS3 writes it down Ben's WebSocket: it arrives at 25 + 5 + 1 + 2 + 25 = **58 ms**. His phone acks "got 18", which travels back 25 + 2 + 25 = 52 ms: Ana sees **✓✓** at **110 ms**. |
| 5 | If Ben were offline | No registry entry: seq 18 just waits in the history, and a push notification goes out (F15). When Ben reconnects, his phone asks "`c42` after 17" and gets message 18 in **1** request. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **One open line per phone**
   - *definition:* A <Term def="A server whose main job is holding many phones' open connections (WebSockets) and passing messages to and from them; each online phone is connected to exactly one.">chat server</Term> holds open connections: every online phone keeps one WebSocket (F02) to exactly one chat server, picked by a load balancer (F03) when it connects. The server can then send to that phone at any moment.
   - *example:* 9 online students, 3 servers: **3** connections each. If an idle connection costs about 10 KB of memory (indicative), 50,000 connections on one server use 50,000 × 10 KB = **500 MB** before a single message is sent.
   - *gotcha:* Unlike F03's stateless web servers, a chat server is not interchangeable: it holds *these* phones' connections. When it crashes, all of its users are cut off at once and all reconnect within seconds, a reconnect storm that M08 treats in depth.

2. **The connection registry: who is on which server**
   - *definition:* A <Term def="A shared lookup table from user to the chat server holding their open connection (Ben → CS3), updated when a phone connects or disconnects; no entry means the user is offline.">connection registry</Term> is a shared table, user → chat server, kept in a fast store (a cache-like key-value store, F12). A phone connecting writes its entry; disconnecting deletes it. To deliver, the sender's server looks up the recipient and passes the message to that server.
   - *example:* Ana → CS1, Ben → CS3, Chen → CS2. Users land on servers at random, so the recipient is on the *same* server as the sender 1 time in 3: **2 ÷ 3 = 66.7%** of deliveries need a hop to another server. With 10 servers it is 9 ÷ 10 = **90%**. In general: (servers − 1) ÷ servers.
   - *gotcha:* Entries go stale. If Ben's phone reconnects to CS2 but the old `Ben → CS3` entry is read first, CS3 finds no Ben. That's survivable only because the message was stored first (card 3): Ben's phone picks it up on its next sync.

3. **Store first, then ✓**
   - *definition:* Every conversation has a <Term def="The stored, numbered list of every message in one conversation or group, kept on disk; phones read from it, and it is written once per message no matter how many members there are.">conversation history</Term>: every message, in order, on disk. The chat server appends the message there **before** replying to the sender, so ✓ means "safely stored".
   - *example:* `c42` holds messages 1–17; "Lunch at 1?" becomes **18**: 1 append, 5 ms, then ✓. At 200 B per stored message (text + ids + timestamps, indicative), 10,000 users × 40 messages a day = 400,000 messages × 200 B = **80 MB/day**, **29.2 GB/year** (× 3 copies with F09 replication).
   - *gotcha:* If Ana's ✓ is lost in a tunnel, her phone resends. Without care that stores the message twice. So the phone stamps each message with a <Term def="An id the phone makes when you tap send (a-1042) and repeats on every retry, so the server can spot a resend and store the message only once.">client message id</Term> when you tap send, and the server, seeing `a-1042` already stored as 18, just answers "stored as 18" again: the send becomes idempotent (F02).

4. **Order with a per-conversation sequence number**
   - *definition:* A <Term def="A number the server gives each message in a conversation, 1, 2, 3, … in the order it stores them; everyone sorts that conversation by it, whatever the phones' clocks say.">sequence number</Term> (seq) is handed out by the server, one counter per conversation, in the order messages are stored. Every phone sorts the conversation by seq, never by the phone's own clock (F16).
   - *example:* Ana's phone clock is **2 minutes fast**. She asks "Lunch?" at true 12:00:00 (her phone stamps 12:02:00); Ben answers "Sure" at true 12:00:30 (stamped 12:00:30). Sorted by phone time, the answer comes **first**. Sorted by seq: "Lunch?" **18**, "Sure" **19**: correct.
   - *gotcha:* One counter per conversation, not one for the whole app: a single global counter would be one bottleneck for every message (F16's auto-increment). And two messages sent in the same instant get whichever order the server stored them in; that's fine, because everyone sees the same order.

5. **Acks: "I got it"**
   - *definition:* An <Term def="A short reply meaning 'I got it': the server acks the sender once the message is stored, and the recipient's phone acks the server once the message is on the phone.">ack</Term> is a short "I got it" reply. Two acks drive the ticks: the server acks Ana when the message is stored; Ben's phone acks when the message is actually on his phone, and that ack is passed back to Ana's server.
   - *example:* Ana ✓ at **55 ms** (step 2), ✓✓ at **110 ms** (step 4). If Ben's phone never acks, Ana's stays at ✓ and nothing is lost: the message is in the history.
   - *gotcha:* CS3 writing the bytes into Ben's connection is **not** delivery: his phone may have just entered a tunnel and the bytes are lost on the way. Only the phone's own ack counts, and a missed message is fetched on the next sync (card 7).

6. **Sent ✓, delivered ✓✓, read**
   - *definition:* The <Term def="What the sender sees about one message: sent ✓ (stored on the server), delivered ✓✓ (the recipient's phone acked it), read (the recipient opened the conversation past it).">delivery status</Term> is what the sender sees: sent ✓ (stored), delivered ✓✓ (recipient's phone acked), read (recipient opened the chat past that message). Unlike F15's delivery receipt, which comes from Apple or Google about a push, these come from your own app.
   - *example:* Ben opens `c42` with messages 18–29 unread: his phone sends **one** "read up to 29" (a watermark), not 12 separate receipts, and Ana's 12 messages all turn "read". In group `g7`, Ana's message is ✓✓ only when all **4** other members' phones have acked it.
   - *gotcha:* Statuses only move forward: a late "delivered 18" arriving after "read up to 29" must not turn 18 back from read to delivered. Keeping "highest seq delivered" and "highest seq read" per member makes that automatic.

7. **Offline: wait in the history, then sync**
   - *definition:* When the registry has no entry for Ben, nothing is sent to him: the message just stays in the history, and the notification service sends him a push (F15) as a hint. <Term def="When a phone reconnects, it sends the last sequence number it has for each conversation and gets every newer message back, so nothing missed while offline is lost.">Offline sync</Term>: when he reconnects, his phone sends the last seq it has per conversation ("`c42` after 17") and gets everything newer, the cursor idea from F13.
   - *example:* Ben is offline for 3 h; 4 messages (18–21) arrive in `c42` and 8 (41–48) in `g7`. On reconnect: **1** sync request listing 2 cursors, **12** messages back, 12 × 200 B = **2.4 KB**. Downloading both histories whole would be (21 + 48) × 200 B = 13.8 KB, and far more for older chats.
   - *gotcha:* The push is a hint, not the delivery: pushes can be delayed, merged or dropped by the provider (F15), so the app always syncs from the history. A seq jump also exposes a gap: a phone holding 18 that receives 20 knows 19 is missing and fetches it.

8. **Presence with heartbeats**
   - *definition:* <Term def="Showing whether a contact is online now, or when they were last seen, based on whether their phone is still sending heartbeats.">Presence</Term> ("online", "last seen 12:04") is built from a <Term def="A tiny 'still here' message a phone sends every H seconds over its connection; after a set number of missed heartbeats the user is marked offline.">heartbeat</Term>: a tiny "still here" message the phone sends every **H** seconds over its open connection. After **3** missed beats the user is marked offline, the same idea F09 used to notice a dead leader.
   - *example:* H = 30 s: Ben's phone dies right after a beat, so he still shows "online" for up to 30 × 3 = **90 s**. 10,000 online phones ÷ 30 s = **333** heartbeats/s; at H = 5 s, **2,000/s** and a dead phone is noticed within **15 s**. If each phone sends a message a minute, 10,000 ÷ 60 = 167 messages/s: at H = 5 s heartbeats are **12×** the messages.
   - *gotcha:* A phone that loses signal never says goodbye, so without heartbeats it would show online forever. Too short an H floods the presence store and makes people on shaky networks flicker online/offline; too long leaves dead phones "online". And each status change in a 50-member group is 49 updates to send; big channels are M08's problem.

### Common Beginner Myths

- **Myth: "A group message is copied into every member's inbox."** It is stored **once** in the group's history (1 write) and delivered once per other member: 29 deliveries in a 30-member group. Offline members read the same history when they sync; nothing is copied per member.
- **Myth: "✓✓ means Ben read it."** ✓✓ means his phone acked it: the message is on the phone, maybe in his pocket. "Read" is a separate signal, sent when he opens the chat ("read up to 29").
- **Myth: "Sort the chat by the time each phone says it sent the message."** Phone clocks can be minutes off (F16): with Ana's phone 2 minutes fast, Ben's reply 30 s later sorts above her question. The server's per-conversation sequence number is the order.
- **Myth: "A shorter heartbeat just makes presence more accurate."** It also multiplies traffic: 600,000 online phones beating every 5 s send 120,000 heartbeats/s, 12× the messages and over a 50,000/s presence store (Play: Nervous presence).

---

## Tab 2: Play

### Concept: "Size the chat backend for tonight's peak"

You pick how many users are online at peak, how many open connections one chat server holds, how often phones send heartbeats, and how big a typical conversation is. The sandbox works out how many chat servers you need, how many deliveries must hop between servers, how much heartbeat traffic presence costs and how stale "online" can get, how many deliveries happen live vs wait for sync, and how much message storage a day and a year takes.

The sandbox (plain divs + SVG) shows:
- **Fleet strip:** chat-server boxes CS1 … CSn (at most 8 drawn, then `+{servers − 8} more`), each labelled `{perServer} connections`, with a few phone dots attached to each.
- **One message's path:** a sender phone on CS1 → `Conversation history` box (`seq +1`, `{storeWrites}/s`) → `Connection registry` box (`user → server`) → either the same server (drawn when `servers = 1`) or another server via a `sky` hop labelled `+2 ms` → recipient phones. When Group size > 2, the path ends in `G − 1` recipient dots, half `sky` (live) and half `zinc` labelled `wait for sync + push (F15)`.
- **Presence lane:** phones → `Presence store` box, the edge labelled `{hbPerS}/s heartbeats`, drawn `rose` with `over capacity (saturated)` when saturated; a small `amber` clock icon labelled `stale "online" up to {staleS} s`.
- **Metrics row** (6, below).
- **Events:** one line per notable thing, saying what happened and why.

One idea: **connections set the number of servers, the registry makes cross-server delivery cheap, storage grows with messages (not group size), and heartbeats trade traffic against how stale "online" can be.**

### Fixed workload (stated in the sandbox description; all indicative)

- **U** users are online at peak (the control). Each one sends **1 message a minute** at peak.
- For storage, each of those U users sends **40 messages a day**, and a stored message is **200 B** (text, ids, sequence number, timestamps). One stored copy; real systems keep 3 (F09), noted in an event.
- Users land on chat servers **at random** (the load balancer spreads new connections), so a recipient is on any given server with equal chance.
- Each message goes to **G − 1** other members. **Half** of them have the app open (live delivery); the other half get it from the history when they sync, plus a push via F15.
- Delivery time to an online recipient: phone → server **25 ms** + store **5 ms** + registry lookup **1 ms** + (cross-server hop **2 ms**) + server → phone **25 ms**.
- Presence: one heartbeat = one update to the presence store, which handles **50,000 updates/s**. A user is marked offline after **3** missed heartbeats.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Online users at peak (U) | Slider | 10,000 to 1,000,000, step 10,000 | 100,000 | Phones holding an open connection at the busiest moment; each sends a message a minute. |
| Connections per chat server (K) | Segmented | `10,000` / `50,000` / `100,000` | `50,000` | How many open connections one chat server holds comfortably (indicative). |
| Heartbeat interval (H) | Segmented | `5 s` / `30 s` / `60 s` | `30 s` | How often each phone says "still here"; offline after 3 missed beats. |
| Group size (G) | Slider | 2 to 50, step 1 | 2 | Members in a typical conversation; 2 is a one-to-one chat. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
MSG_EVERY_S  = 60        // at peak each online user sends one message a minute
MSGS_DAY     = 40        // messages per user per day, for storage
MSG_BYTES    = 200       // stored bytes per message
RECIP_ONLINE = 0.5       // share of recipients with the app open
MISSES       = 3         // missed heartbeats before 'offline'
PRESENCE_CAP = 50000     // heartbeat updates/s the presence store handles
UP_MS        = 25        // phone → chat server (F02's one-way delay)
STORE_MS     = 5         // append to the conversation history
LOOKUP_MS    = 1         // connection-registry lookup
HOP_MS       = 2         // chat server → chat server
DOWN_MS      = 25        // chat server → phone
DAYS_YEAR    = 365
K_OPTIONS    = [10000, 50000, 100000]
H_OPTIONS    = [5, 30, 60]
```

Derived inputs:

```
U = clamp(round(u / 10000) × 10000, 10000, 1000000)
K = K_OPTIONS includes k ? k : 50000
H = H_OPTIONS includes h ? h : 30
G = clamp(round(g), 2, 50)
```

**1. Chat servers**

```
servers   = ceil(U / K)                  // ≥ 1, since U ≥ 10,000 and K ≤ 100,000 → at most 100
perServer = U / servers                  // average connections per server
```

**2. Cross-server routing and delivery time**

```
share   = servers > 1 ? (servers − 1) / servers : 0   // random placement
sameMs  = UP_MS + STORE_MS + LOOKUP_MS + DOWN_MS       // 56
crossMs = sameMs + HOP_MS                              // 58
avgMs   = sameMs + HOP_MS × share
```

**3. Heartbeats and presence**

```
hbPerS     = U / H
hbUtil     = hbPerS / PRESENCE_CAP
saturated  = hbPerS > PRESENCE_CAP
staleS     = H × MISSES                  // worst case: phone dies right after a beat
hbVsMsgs   = MSG_EVERY_S / H             // heartbeats per message: 12, 2 or 1
```

**4. Messages and deliveries**

```
sendsPerS      = U / MSG_EVERY_S
storeWrites    = sendsPerS               // one append per message, whatever G is
deliveriesPerS = sendsPerS × (G − 1)
liveS          = deliveriesPerS × RECIP_ONLINE
laterS         = deliveriesPerS − liveS  // wait in the history; push + sync
crossPerS      = liveS × share           // live deliveries that hop to another server
```

**5. Storage**

```
bytesDay  = U × MSGS_DAY × MSG_BYTES     // U × 8,000 B
bytesYear = bytesDay × DAYS_YEAR
```

**Clamps and guards:**
- `U` rounded to the slider step and clamped 10,000 … 1,000,000; `K` and `H` from fixed lists; `G` rounded and clamped 2 … 50. All divisors (`K`, `H`, `servers`, `MSG_EVERY_S`, `PRESENCE_CAP`) are ≥ 1, and `servers ≥ 1` because `U ≥ 10,000 > 0`.
- `share` is 0 when `servers = 1` (no other server to hop to), so `avgMs = 56`.
- Largest values: `servers` 100 (U 1,000,000, K 10,000), `share` 99.0%, `avgMs` 57.98 → 58.0 ms; `hbPerS` 200,000/s (U 1,000,000, H 5, 400%); `deliveriesPerS` 16,666.7 × 49 = 816,666.7/s (U 1,000,000, G 50); `bytesDay` 8 GB; `bytesYear` 2.92 TB; `staleS` 180 s.
- **Saturation:** when `saturated`, the Heartbeats metric reads `{hbPerS}/s · over capacity (saturated)` instead of a utilisation above 100%.
- Every displayed number passes `finite()`. Formats: rates and counts as whole numbers with commas (round half up: `4,167/s`); percentages 1 decimal; `avgMs` 1 decimal; bytes/day as whole `MB` below 1 GB, else 1 decimal `GB`; bytes/year 1 decimal `GB` below 1 TB, else 2 decimals `TB` (1 GB = 10⁹ B, 1 TB = 10¹² B).

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Chat servers | `{servers} servers · {perServer} connections each` with hint "ceil({U} ÷ {K})" | neutral |
| Cross-server deliveries | `{share}% · {crossPerS}/s · avg {avgMs} ms` with hint "(servers − 1) ÷ servers under random placement; same server 56 ms, other server 58 ms" | neutral |
| Heartbeats | `{hbPerS}/s · {hbUtil}% of presence store` or `{hbPerS}/s · over capacity (saturated)`; hint "{U} ÷ {H} s = {hbVsMsgs}× the {sendsPerS} messages/s" | ok ≤ 70%, warn ≤ 100%, bad saturated |
| Stale "online" (worst case) | `up to {staleS} s` with hint "{H} s × 3 missed heartbeats" | ok ≤ 30 s, warn ≤ 90 s, bad above |
| Deliveries | `{sendsPerS} sent/s → {deliveriesPerS}/s · {liveS} live · {laterS} wait for sync` with hint "each message goes to {G − 1} other members; half have the app open" | neutral |
| Message storage | `{storeWrites} writes/s · {bytesDay}/day · {bytesYear}/year` with hint "{U} × 40 messages × 200 B, one copy" | neutral |

### Presets (3)

Each sets all four controls.

| Name | Online users (U) | Connections per server (K) | Heartbeat (H) | Group size (G) |
|---|---|---|---|---|
| Campus evening | 60,000 | 50,000 | 30 s | 2 |
| Nervous presence | 600,000 | 100,000 | 5 s | 2 |
| Study-group crunch | 120,000 | 10,000 | 60 s | 30 |

**1. Campus evening**

| Quantity | Arithmetic | Value |
|---|---|---|
| Chat servers | ceil(60,000 ÷ 50,000) = 2; 60,000 ÷ 2 | **2 servers · 30,000 connections each** |
| Cross-server | (2 − 1) ÷ 2 = 50%; live 500 × 0.5 = 250/s; 56 + 2 × 0.5 | **50.0% · 250/s · avg 57.0 ms** |
| Heartbeats | 60,000 ÷ 30 = 2,000/s; ÷ 50,000 | **2,000/s · 4.0% of presence store** (ok); 60 ÷ 30 = 2× the 1,000 messages/s |
| Stale "online" | 30 × 3 | **up to 90 s** (warn) |
| Deliveries | 60,000 ÷ 60 = 1,000/s; × (2 − 1) = 1,000; × 0.5 | **1,000 sent/s → 1,000/s · 500 live · 500 wait for sync** |
| Storage | 60,000 × 40 × 200 = 480,000,000 B; × 365 = 175,200,000,000 B | **1,000 writes/s · 480 MB/day · 175.2 GB/year** |

**2. Nervous presence**

| Quantity | Arithmetic | Value |
|---|---|---|
| Chat servers | ceil(600,000 ÷ 100,000) = 6 | **6 servers · 100,000 connections each** |
| Cross-server | 5 ÷ 6 = 83.3%; live 5,000 × 5/6 = 4,166.7 → 4,167/s; 56 + 2 × 5/6 = 57.67 | **83.3% · 4,167/s · avg 57.7 ms** |
| Heartbeats | 600,000 ÷ 5 = 120,000/s > 50,000 (240%) | **120,000/s · over capacity (saturated)** (bad); 60 ÷ 5 = 12× the 10,000 messages/s |
| Stale "online" | 5 × 3 | **up to 15 s** (ok) |
| Deliveries | 600,000 ÷ 60 = 10,000/s; × 1; × 0.5 | **10,000 sent/s → 10,000/s · 5,000 live · 5,000 wait for sync** |
| Storage | 600,000 × 8,000 = 4,800,000,000 B; × 365 = 1,752,000,000,000 B | **10,000 writes/s · 4.8 GB/day · 1.75 TB/year** |

**3. Study-group crunch**

| Quantity | Arithmetic | Value |
|---|---|---|
| Chat servers | ceil(120,000 ÷ 10,000) = 12 | **12 servers · 10,000 connections each** |
| Cross-server | 11 ÷ 12 = 91.7%; live 29,000 × 11/12 = 26,583.3 → 26,583/s; 56 + 2 × 11/12 = 57.83 | **91.7% · 26,583/s · avg 57.8 ms** |
| Heartbeats | 120,000 ÷ 60 = 2,000/s; ÷ 50,000 | **2,000/s · 4.0% of presence store** (ok); 60 ÷ 60 = 1× the 2,000 messages/s |
| Stale "online" | 60 × 3 | **up to 180 s** (bad) |
| Deliveries | 120,000 ÷ 60 = 2,000/s; × 29 = 58,000; × 0.5 = 29,000 | **2,000 sent/s → 58,000/s · 29,000 live · 29,000 wait for sync** |
| Storage | 120,000 × 8,000 = 960,000,000 B; × 365 = 350,400,000,000 B | **2,000 writes/s · 960 MB/day · 350.4 GB/year** |

Default state (no preset): U 100,000, K 50,000, H 30 s, G 2 → **2 servers · 50,000 connections each**; cross-server **50.0% · 417/s · avg 57.0 ms** (live 833.3 × 0.5 = 416.7); heartbeats 100,000 ÷ 30 = 3,333.3 → **3,333/s · 6.7% of presence store**; stale **up to 90 s**; deliveries 100,000 ÷ 60 = 1,666.7 → **1,667 sent/s → 1,667/s · 833 live · 833 wait for sync**; storage 100,000 × 8,000 = 800,000,000 B → **1,667 writes/s · 800 MB/day · 292.0 GB/year**.

### Try This in 60 Seconds (3 missions)

1. Load **Nervous presence**: 600,000 phones beating every 5 s send **120,000** heartbeats/s, **12×** the 10,000 messages/s and over the presence store's 50,000/s (**saturated**), all to show "offline" within **15 s**. Switch Heartbeat to `30 s`: **20,000/s (40%)**, but a dead phone can show "online" for **90 s**. Switch to `60 s`: **10,000/s (20%)**, the same as messages, and up to **180 s** stale. Presence is a trade between traffic and staleness.
2. Load **Campus evening**: **2** servers, **50.0%** of live deliveries cross servers, avg **57.0 ms**. Set Connections per server to `10,000`: **6** servers, **83.3%** cross, avg **57.7 ms**: only 0.7 ms slower. Now raise Online users to 600,000: **60** servers, **98.3%** cross, avg **58.0 ms**. Almost every delivery hops; the registry makes that cheap, so the number that matters is servers, not hops.
3. Load **Study-group crunch**: 2,000 messages/s become **58,000** deliveries/s, yet storage stays **2,000 writes/s** and **960 MB/day**. Set Group size to 2: deliveries drop to **2,000/s** (29× fewer) and storage doesn't change at all. A group message is stored once and delivered once per other member.

Arithmetic for the missions: (1) H 30: 600,000 ÷ 30 = 20,000/s ÷ 50,000 = 40%; stale 30 × 3 = 90 s. H 60: 600,000 ÷ 60 = 10,000/s = 20%; stale 180 s; messages 600,000 ÷ 60 = 10,000/s. (2) K 10,000, U 60,000: ceil(6) = 6 servers; 5 ÷ 6 = 83.3%; 56 + 2 × 5/6 = 57.67 ms; cross 500 × 5/6 = 416.7 → 417/s. U 600,000: 60 servers; 59 ÷ 60 = 98.3%; 56 + 2 × 59/60 = 57.97 → 58.0 ms; cross 5,000 × 59/60 = 4,916.7 → 4,917/s; heartbeats 20,000/s (40%); storage 4.8 GB/day. (3) G 2: 2,000 × 1 = 2,000 deliveries/s; live 1,000, later 1,000; cross 1,000 × 11/12 = 916.7 → 917/s; storage unchanged (2,000 writes/s, 960 MB/day); 58,000 ÷ 2,000 = 29.

### Explain why (events, one line each)

- Always (servers): "{U} online phones at {K} connections each need ceil({U} ÷ {K}) = {servers} chat servers. If one crashes, its {perServer} users are cut off at once and all reconnect within seconds (a reconnect storm, M08)."
- `servers = 1`: "Everyone is on one chat server, so every delivery stays on that server and no hop is needed. Run a second one anyway: with one server, a crash takes everyone offline."
- `servers > 1`: "With {servers} servers and users placed at random, the recipient is on another server {share}% of the time: {crossPerS} deliveries/s need a registry lookup and a server-to-server hop, adding 2 ms (avg {avgMs} ms)."
- `saturated`: "Heartbeats: {U} phones every {H} s = {hbPerS}/s, but the presence store handles 50,000/s: over capacity. Updates queue up, so 'online' and 'last seen' fall behind reality, and heartbeats are {hbVsMsgs}× the message traffic."
- Not saturated, `hbUtil > 0.7`: "Heartbeats use {hbUtil}% of the presence store: a bigger evening or a shorter interval will overload it."
- `H = 5`, not saturated: "Beating every 5 s spots a dead phone within 15 s, but heartbeats are 12× the message traffic ({hbPerS}/s vs {sendsPerS}/s)."
- `staleS ≥ 90`: "A phone that dies right after a heartbeat still shows 'online' for up to {staleS} s ({H} s × 3 missed beats): a shorter interval would notice sooner, at more traffic."
- `G > 2`: "A {G}-member group message is stored once ({storeWrites} writes/s) and delivered {G − 1} times ({deliveriesPerS}/s): storage doesn't grow with group size, deliveries do."
- Always (offline): "About half the recipients don't have the app open: {laterS} deliveries/s wait in the conversation history, get a push notification (F15), and arrive when the phone syncs 'everything after seq X'."
- Always (storage): "{U} users × 40 messages × 200 B = {bytesDay} a day, {bytesYear} a year for one copy; keeping 3 copies (F09) triples it."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Size chat servers by open connections (ceil(online ÷ per-server) plus a spare), keep a registry of who is on which server, and expect most deliveries to hop between servers.
2. Store and number every message in its conversation before the ✓, order by that per-conversation sequence number, and let offline phones sync "everything after seq X"; a push notification is only a hint.
3. Pick the heartbeat interval with both numbers in front of you: online ÷ H heartbeats per second against H × missed beats of stale "online".

### Mainstream tools and real systems (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| WhatsApp (Erlang, ejabberd-derived servers) | Mobile chat built on Erlang, which handles huge numbers of lightweight connections; its engineers publicly described about **2 million** connections on one tuned server (2012, indicative) | Very high connection counts per machine; store-and-forward delivery with ✓ / ✓✓ / read ticks | That figure is a heavily tuned machine, not a sizing target; most apps plan for tens of thousands of connections per server |
| Discord | Chat for communities; publicly described moving its message store from MongoDB to Cassandra (2017) and later to ScyllaDB (2023), keyed by channel and time bucket (indicative) | Reading a channel's recent messages in one range read; one stored copy per message however many members | Very large servers make presence and fan-out the expensive part; one busy channel can be a hot partition (F10) |
| Slack | Workplace chat; its engineering blog describes gateway servers holding WebSockets and separate channel servers that own channels (indicative) | Channels with many members across many gateways; presence shown only for people on screen | A lot of moving parts (gateways, channel servers, routing); far more than a 10,000-user app needs |
| Socket.IO (oss) | A WebSocket library with rooms, acks and automatic reconnect; a Redis adapter passes messages between servers | Getting a multi-server chat prototype running quickly; rooms map naturally to conversations | Its own protocol (a plain WebSocket client can't talk to it); the broadcast adapter sends each room message to every server, and it doesn't store history for you |
| Redis pub/sub (oss) | Publish/subscribe inside Redis: each chat server subscribes to a channel (per server or per user) and others publish to it | Fast cross-server routing, often next to a Redis-based registry and presence keys with expiry | Fire-and-forget: a server that isn't listening at that moment never gets the message, so store first and let sync repair gaps |
| XMPP (ejabberd) / Matrix (Synapse) | Open chat protocols with server software; both support federation between organisations | Standard presence, rosters and message history without inventing a protocol | XMPP features live in optional extensions that clients support unevenly; Matrix's room state and federation add storage and complexity (indicative) |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-08-chat-system`

| Plain-English intuition | Mastery term |
|---|---|
| "Each phone keeps one line open to some chat server" | Stateful gateway fleet holding long-lived connections; connections are state |
| "The wall chart of who is plugged in where" | Session directory / routing a user or channel to the gateway that owns it |
| "Store it, number it, then say ✓" | Append to a per-channel log with a server-assigned gapless `seq`; ack after a durable write |
| "Ask for everything after 17" | Per-device cursor (`last_seq` per channel), gap detection, at-least-once push deduplicated by `seq` and `client_msg_id` |
| "One 'read up to 29' covers them all" | Delivery and read receipts as watermarks (`last_delivered_seq`, `last_read_seq`) |
| "The light goes dark after 3 missed beats" | Presence via heartbeats with a grace period; presence fan-out grows with N² in big channels |

What changes at massive scale (`changes`, exactly 3):

1. A gateway crash or deploy drops hundreds of thousands of connections at once, and the reconnect storm hits login, sync and presence together, so reconnects are spread out (drain, jitter) and made cheap (resume from a cursor instead of a full reload).
2. Presence becomes the biggest traffic source in large channels (one change to N members, N members reconnecting is N² updates), so it is shown only for people on screen, debounced, or switched off above a channel size.
3. Each user has several devices, each with its own cursor and receipts, end-to-end encryption hides message contents from the servers, and the per-channel log is split by time so one busy channel can't grow without bound.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f17-chat-system-101-`)

**`f17-chat-system-101-q1` (scenario).** To make ✓ appear faster, a campus chat server replies "sent" as soon as a message arrives and writes it to the history afterwards. One evening the server crashes in between: Ana sees ✓ on "Room changed to B12", but Ben never gets it and it isn't in the history. What is the best fix?
- A. Append the message to the conversation history first, and reply "sent" only after the write succeeds. **(correct)**
- B. Add a second chat server so a crash is less likely to hit this message.
- C. Send ✓ only after Ben's phone acks the message.
- D. Also send every message as a push notification, so Ben gets it even if the server crashes.
- *Hint:* What should ✓ promise? And what costs only about 5 ms here?
- *Explanation:* ✓ should mean "safely stored": write first, then ack, and the message survives any crash after ✓ (A). The append costs about 5 ms on a 55 ms round trip, so ✓ barely slows. B makes crashes rarer per message but still loses whatever is in that gap when one happens. C confuses ✓ with ✓✓: if Ben is offline for 3 hours Ana would see no tick at all, and the message still isn't stored anywhere. D adds a second, unreliable path (pushes can be dropped, F15) and still leaves the history without the message, so Ben's sync can't find it.

**`f17-chat-system-101-q2` (scenario).** A study-group chat sorts messages by the timestamp each phone attaches when the user taps send. Chen's phone clock is 90 s slow, so his answers sometimes appear *above* the questions they reply to. What is the best fix?
- A. Ask everyone to turn on automatic time on their phones.
- B. Have the server give each message the next number in that conversation's counter as it stores it, and sort by that number. **(correct)**
- C. Sort by the time each chat server received the message instead.
- D. Give every message in the whole app a number from one global counter.
- *Hint:* Which option stops depending on any clock, without making every message in the app pass through one place?
- *Explanation:* A per-conversation sequence number is assigned where the message is stored, in the order it is stored, so every member sees the same order whatever the clocks say (B). A shrinks the error but never removes it (F16: synced clocks still differ), and users can set their clocks by hand. C is closer, but members of one group sit on different chat servers whose clocks differ by milliseconds (F16's skew), so two messages sent close together can still swap. D gives a correct order but puts one counter in front of every message of every conversation, a single bottleneck (F16's auto-increment), when order only matters inside each conversation.

**`f17-chat-system-101-q3` (scenario).** A chat app has **200,000** phones online at peak. Its presence store handles **20,000** updates/s, each heartbeat is one update, and a user is marked offline after **3** missed heartbeats. Product wants a dead phone to stop showing "online" within **2 minutes**. Which heartbeat interval fits?
- A. Every 5 s.
- B. Every 30 s. **(correct)**
- C. Every 60 s.
- D. No heartbeats: mark users offline when their connection closes.
- *Hint:* Work out heartbeats per second (online ÷ H) and the worst-case stale time (H × 3) for each.
- *Explanation:* 30 s gives 200,000 ÷ 30 = 6,667 updates/s (33% of the store) and at most 30 × 3 = 90 s of stale "online", inside 2 minutes (B). 5 s gives 40,000/s, twice what the store handles (though only 15 s stale). 60 s is cheap (3,333/s) but up to 180 s stale, over the 2-minute goal. D fails on exactly the case that matters: a phone that loses signal or runs out of battery never closes its connection cleanly, so the server may not notice for minutes or longer and the user shows "online" all that time.

**`f17-chat-system-101-q4` (scenario).** Ben's phone was off for 3 hours. Meanwhile 40 messages arrived across 3 of his conversations, and he got push notifications for some of them. He turns the phone on and the app reconnects. What should happen?
- A. The phone sends the last sequence number it has for each conversation, and the server returns every newer message. **(correct)**
- B. The server kept a per-user queue of the 40 messages, replays them over the new connection and deletes each one as it writes it to the socket.
- C. Nothing more: the push notifications already carried the messages.
- D. The phone downloads the full history of every conversation and works out what's new.
- *Hint:* Which option still works if a push was dropped, or if the phone loses signal again halfway through?
- *Explanation:* Syncing "everything after seq X" per conversation is one request, returns exactly the 40 missing messages (40 × 200 B = 8 KB), and can simply be repeated if it's interrupted, because the history keeps everything (A). B deletes a message as soon as it's written to the socket, but written is not delivered: if the connection drops again mid-replay, those messages are gone. C treats the push as delivery, but pushes can be delayed, merged or dropped (F15) and don't fill in the conversation. D works but wastes data: 3 conversations of 5,000 messages × 200 B = 3 MB to find 8 KB of new messages.

### Mini-design prompt (`defend`-style, id `f17-chat-system-101-design`)

**Prompt.** "CampusChat" is a messaging app for students with **10,000** users today and a plan for **1,000,000** (every campus in the country). Conversations are one-to-one chats and study groups. Size the chat servers, the connection registry, the heartbeat interval, and message storage per day and per year at both sizes; describe how a message is ordered, what happens when the recipient is offline, and how a returning phone catches up. Show the arithmetic.

**Numbers (indicative).** At peak **20%** of users are online. Each user sends **40** messages a day; at peak each online user sends **1** message a minute. **70%** of messages are one-to-one; **30%** are in study groups averaging **20** members. A stored message is **200 B**; keep **3** copies (F09). One chat server holds **50,000** connections comfortably; run servers at ≤ **70%**. The presence store handles **50,000** updates/s; offline after **3** missed heartbeats; product wants a dead phone shown offline within **2 minutes**. About half of a message's recipients have the app open.

**Walkthrough answer.**
1. **Deliveries per message.** 0.7 × 1 + 0.3 × (20 − 1) = 0.7 + 5.7 = **6.4** deliveries per message on average. Storage is still **1** write per message.
2. **Today (10,000 users).** Peak online 10,000 × 0.2 = **2,000**; one server holds that at 4% (2,000 ÷ 50,000), but run **2** so a crash doesn't take everyone offline. Messages 2,000 ÷ 60 = **33.3/s** at peak → 33.3 × 6.4 = **213/s** deliveries. Heartbeats at 30 s: 2,000 ÷ 30 = **67/s**. Storage: 10,000 × 40 × 200 B = **80 MB/day**, **29.2 GB/year**, × 3 copies = **87.6 GB/year**. One small database and one Redis-style store for registry and presence are plenty.
3. **Chat servers at 1,000,000.** Peak online **200,000**. At ≤ 70%: 50,000 × 0.7 = 35,000 per server → ceil(200,000 ÷ 35,000) = ceil(5.71) = **6**, plus **1** spare = **7**: about 28,571 each (57%). If one crashes, the other 6 take 33,333 each (67%), still under 70%.
4. **Registry and routing.** 200,000 entries × about 50 B (indicative) = **10 MB**: one in-memory store, with a copy (F09). With 7 servers, 6 ÷ 7 = **85.7%** of live deliveries hop to another server. Messages 200,000 ÷ 60 = **3,333/s**; deliveries 3,333 × 6.4 = **21,333/s**; live half **10,667/s**, of which 10,667 × 6/7 ≈ **9,143/s** cross servers, each one lookup plus a 2 ms hop.
5. **Heartbeat interval.** H = 5 s: 200,000 ÷ 5 = 40,000/s (80% of the store) for 15 s staleness. H = 30 s: **6,667/s (13%)** and at most 30 × 3 = **90 s** stale, inside 2 minutes. H = 60 s: 3,333/s but 180 s stale, too long. **Choose 30 s**; "last seen" is the time of the last heartbeat.
6. **Storage at 1,000,000.** 1,000,000 × 40 = 40,000,000 messages/day (average 463/s; the 3,333/s peak is about 7× that) × 200 B = **8 GB/day**; × 365 = **2.92 TB/year**; × 3 copies = **8.76 TB/year**. Split the history by conversation id (F10) so each conversation lives in one place and can be read in one range.
7. **Order.** The history shard that owns a conversation gives each stored message the next **sequence number** for that conversation; phones sort by it, never by their own clocks (F16). The phone's **client message id** makes a resend after a lost ✓ come back as the same seq instead of a duplicate.
8. **Offline recipients.** About half of the deliveries, **10,667/s** at peak, are for phones without the app open: nothing is sent to them; the message waits in the history and the notification service (F15) sends a push, one per conversation rather than one per message, so a busy group doesn't buzz a phone 30 times.
9. **Catching up.** Each phone stores the last seq it has per conversation. On reconnect it sends one sync request with those cursors and gets every newer message, 50 per page. Ben, back after 8 hours with 40 new messages in 12 conversations: **1** request, 40 × 200 B = **8 KB**. Read receipts are one "read up to N" per conversation.

**Self-check rubric.**
- You sized chat servers from peak online connections with headroom and a spare, at both 10,000 and 1,000,000 users, and said what happens when one crashes.
- You sized the registry and computed the cross-server share as (servers − 1) ÷ servers.
- You chose a heartbeat interval with both numbers: heartbeats per second against the store's capacity, and H × 3 against the 2-minute goal.
- You computed storage per day and per year, including copies, and noticed that group size changes deliveries, not storage.
- You ordered messages by a per-conversation sequence number, stored before ✓, and handled offline phones with a push hint plus sync from the last seq.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Chat server | A server whose main job is holding many phones' open connections (WebSockets) and passing messages to and from them; each online phone is connected to exactly one. |
| Connection registry | A shared lookup table from user to the chat server holding their open connection (Ben → CS3), updated when a phone connects or disconnects; no entry means the user is offline. |
| Conversation history | The stored, numbered list of every message in one conversation or group, kept on disk; phones read from it, and it is written once per message no matter how many members there are. |
| Sequence number | A number the server gives each message in a conversation, 1, 2, 3, … in the order it stores them; everyone sorts that conversation by it, whatever the phones' clocks say. |
| Client message id | An id the phone makes when you tap send (a-1042) and repeats on every retry, so the server can spot a resend and store the message only once. |
| Ack | A short reply meaning "I got it": the server acks the sender once the message is stored, and the recipient's phone acks the server once the message is on the phone. |
| Delivery status | What the sender sees about one message: sent ✓ (stored on the server), delivered ✓✓ (the recipient's phone acked it), read (the recipient opened the conversation past it). |
| Offline sync | When a phone reconnects, it sends the last sequence number it has for each conversation and gets every newer message back, so nothing missed while offline is lost. |
| Presence | Showing whether a contact is online now, or when they were last seen, based on whether their phone is still sending heartbeats. |
| Heartbeat | A tiny "still here" message a phone sends every H seconds over its connection; after a set number of missed heartbeats the user is marked offline. |

---

## Open questions

1. **Random placement, one average conversation.** The cross-server share (servers − 1) ÷ servers assumes the recipient lands on a random server; real systems sometimes place a conversation's members on the same server on purpose. Every conversation has exactly G members, half of them online; real group sizes and online shares vary widely.
2. **Delivery time is fixed steps.** 25 + 5 + 1 (+ 2) + 25 ms with no queueing, retries or slow tail (F08). The store step runs before forwarding; real servers may forward and store in parallel. Offline delivery has no time at all ("when the phone reconnects"), so it is shown as a count (`wait for sync`), not a latency.
3. **One heartbeat = one presence write.** Real systems often batch heartbeats on the chat server and write to the presence store only on change or every few beats, which cuts store traffic a lot; the model keeps it 1 : 1 so the trade-off is visible. `PRESENCE_CAP = 50,000/s` and `K` options are indicative.
4. **Two rates for one user count.** Peak sending (1 message/min per online user) and daily storage (40 messages per user) both use U so every number derives from the one control; in the mini-design, users and peak online are separate (20%). Stated in the sandbox description.
5. **No saturation on chat servers or storage.** Servers needed is computed, never short; only the presence store has a fixed capacity, so it is the one "over capacity (saturated)" label. A fixed-fleet or store-capacity control would be a 5th control.
6. **Push notifications not counted.** Offline deliveries are counted (`laterS`) but the pushes they trigger are not sized against a provider limit; that is F15's sandbox. The mini-design says "one push per conversation, not per message" without numbers.
7. **Ordering authority is "the history shard".** Who exactly hands out the next seq (an atomic increment in the store, or one server owning each conversation) and what happens when two writers race is left to F18 (transactions) and M08 (one owner per channel).
8. **Tool and real-system facts are from memory.** WhatsApp's ~2 million connections per server (2012), Discord's MongoDB → Cassandra (2017) → ScyllaDB (2023) moves and channel/time-bucket keys, Slack's gateway and channel servers, Socket.IO's Redis adapter, Redis pub/sub fire-and-forget behaviour, and XMPP/Matrix characteristics are indicative and were not checked against current sources.
9. **Cross-references.** F02 (WebSocket, 25 ms one-way, idempotent), F03 (load balancer, stateless servers contrast), F08 (fixed-step latency), F09 (heartbeat for failure detection, 3 copies), F10 (split history by conversation id, hot partition), F12 (registry in a cache-like store), F13 (cursor idea; fan-out contrast in the myth and group card), F14 (queue named only), F15 (push notification as a hint, delivery receipt contrast), F16 (clock skew, why phone timestamps can't order, auto-increment bottleneck) are referenced, not re-taught. The analogy (telephone switchboard) does not repeat F01–F16's or F18/F19's.
