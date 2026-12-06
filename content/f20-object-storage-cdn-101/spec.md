---
slug: f20-object-storage-cdn-101
id: F20
title: "Object Storage & CDN 101"
phase: 1
bridges_to: mastery-11-object-storage-cdn
---

# F20: Object Storage & CDN 101

Summary line for the chapter header: *Keep big files as whole objects in a bucket and only their key in your database, let browsers upload straight to the bucket, and put copies of popular files on edge servers near your users: then do the arithmetic for download time, origin traffic, egress dollars and raw disk.*

All round-trip times, throughputs, prices, upload rates and file sizes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. They reuse F08's ladder: a round trip across a continent or ocean is ~150 ms. Real networks, clouds and price lists vary widely.

**Batch scope.** F20 owns (a) **object storage**: bucket + key → a blob of bytes plus metadata, a flat namespace (slashes in keys are just characters), whole-object PUT / GET over HTTP, no in-place edits (write a new object or version); the standard split "bytes in object storage, key and metadata in your database"; why not store images in the database or on an app server's disk (size, backups, stateless servers: F03 referenced); durability by full copies vs erasure coding at intuition depth (3 copies = 3× storage vs 6 + 3 pieces = 1.5×; "11 nines" indicative); presigned URLs so the browser uploads and downloads directly; multipart upload for big files, named and worked once. (b) **CDN**: edge locations near users keep copies of popular files; edge hit vs origin fetch latency with F01 / F08 round-trip numbers; origin offload = (1 − edge hit ratio) × requests; `Cache-Control` / `max-age` on static files (F12's TTL, set by the file) and cache busting with versioned filenames instead of purging; egress toy math in GB/day and indicative $; personal pages usually not cached at the edge. It does **not** re-teach cache basics, hit ratio, TTL, eviction or stampedes (F12: referenced), DNS mechanics (F01: one line, "the CDN uses DNS to send you to a nearby edge"), video segments, transcoding or adaptive bitrate (F21: "videos are cut into small pieces, see F21"), how bytes sit on disk (F22), placement or consistent hashing (F10), or Mastery depth (M11): Zipf / Che hit-ratio models, origin shields and tiered caching, request collapsing, anycast, Reed–Solomon maths and repair traffic are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Object storage · Bucket · Object key · Erasure coding · Presigned URL · CDN · Edge location · Origin · Egress · Cache busting

"Metadata", "blob", "prefix", "versioning", "multipart upload", "durability", "11 nines", "parity", "`Cache-Control` / `max-age`", "purge", "origin offload", "edge hit / edge miss" and "lifecycle rule" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Stateless server" and "load balancer" (F03), "round trip (RTT)" and "DNS" (F01), "bandwidth" and "peak factor" (F08), "replica" (F09), "hit ratio", "TTL" and "cache stampede" (F12), "background worker" (F06) and "Snowflake ID" (F16) are earlier chapters' terms and are used unwrapped with a pointer. "Edge hit ratio" is F12's hit ratio measured at the CDN's edge locations; card 6 says so.

### Toy setup (used across Learn)

**ClubHub**, F01's school clubs site, now lets clubs upload event posters.

| Thing | Value (indicative) |
|---|---|
| Bucket | `clubhub-media`, in one cloud region (the origin) |
| Poster | `posters/chess/7f3a9c.jpg`, **2 MB** (2,000,000 bytes) |
| Database row for it | about **200 bytes**: id, club, key, size, content type, uploaded at |
| Nearest edge location to any student | **10 ms** round trip, delivers **12.5 MB/s** (100 Mbit/s, the student's link) |
| Origin, for a student on the other side of the world | **150 ms** round trip (F08's ocean crossing), delivers **5 MB/s** |
| Transfer time | size ÷ throughput: 2 MB ÷ 12.5 MB/s = **160 ms** from the edge; 2 MB ÷ 5 MB/s = **400 ms** from the origin |

Connections are already open (F01's keep-alive), so one download = one round trip + transfer time.

---

## Tab 1: Learn

### Before You Start

1. From F03: app servers are stateless and a load balancer sends each request to any of them, so nothing a user needs again may live only on one server's disk.
2. From F12: a cache keeps a copy near the reader; a hit skips the slow trip, a miss pays for it, and a TTL says how long a copy may be reused.
3. From F01 and F08: a round trip across an ocean is about 150 ms, file sizes are in bytes and links in bits (100 Mbit/s = 12.5 MB/s), and a day is 86,400 s.

### Everyday Analogy

A magazine publisher keeps every issue in one central warehouse, each on a shelf under a label like "Chess Monthly / issue 42", and the warehouse never edits a printed copy. Neighbourhood newsagents stock copies of the popular issues, so most readers walk five minutes instead of travelling to the warehouse, and only a newsagent that runs out phones the warehouse for more. When a new edition comes out it gets a new issue number rather than a reprinted cover, so no shop is ever stuck selling the old one under the new name. The analogy breaks down on speed and scale: a "newsagent" refills in milliseconds, there are hundreds of them, and the warehouse keeps every issue in several buildings at once so a fire loses nothing.

### Why This Exists

**Problem.** Photos and files are big: one 2 MB poster is 10,000 times a 200-byte database row. Stored in the database they bloat every backup; on an app server's disk they vanish when a different stateless server (F03) answers. And a student 150 ms from your servers waits 550 ms for every poster.

**Fix.** Put the bytes in object storage, a bucket that keeps whole files under a key, durably and cheaply, and keep only the key in your database. Let browsers upload straight to the bucket with a signed URL. Put a CDN in front, so copies of popular files sit on edge servers 10 ms from users.

**When not to use it.** Small data you query or change in place (a name, a like count) belongs in the database. A CDN buys little for personal pages or for users who all sit next to your servers.

*(≈ 140 words.)*

### Follow One Request (StepTrace)

Toy setup: ClubHub. The chess club uploads a 2 MB poster; then students on the other side of the world view it.

| # | label | detail |
|---|---|---|
| 1 | Ask to upload | The browser tells the app "poster, 2 MB, jpg". The app checks the login, picks key `posters/chess/7f3a9c.jpg` and returns a URL signed for that one key, valid **15 min**: about **1 KB** of reply. |
| 2 | Upload direct | The browser sends the **2 MB** with one `PUT` straight to bucket `clubhub-media`. The app server carries **0** bytes of it. The store keeps it as 9 pieces of 0.33 MB on 9 disks: **3 MB** of raw disk. |
| 3 | Save the pointer | The browser says "done"; the app inserts a **200-byte** row: `(17, 'chess', 'posters/chess/7f3a9c.jpg', 2000000, 'image/jpeg')`. The page now links to `https://media.clubhub.example/posters/chess/7f3a9c.jpg`. |
| 4 | First view misses | Ana, far from the origin, is sent by DNS to an edge 10 ms away. The edge has no copy, so it fetches from the origin: 150 + 400 = **550 ms**. It keeps a copy for the file's `max-age`. |
| 5 | Later views hit | Ben, in Ana's city, gets the edge's copy: 10 + 160 = **170 ms**. Of the next 100 views at that edge, **0** reach the origin until the copy expires. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Object storage: bucket + key → bytes**
   - *definition:* <Term def="A storage service that keeps whole files (objects) as bytes plus a little metadata under a name, read and written in one piece over HTTP; Amazon S3 is the best-known one.">Object storage</Term> keeps whole files, called objects, like a giant hash map you talk to over HTTP: `PUT key ← bytes`, `GET key → bytes`. Objects live in a <Term def="A named container for objects inside an object store, such as clubhub-media; you set access rules and region per bucket.">bucket</Term> and are found by an <Term def="The full name of one object inside a bucket, such as posters/chess/7f3a9c.jpg; the slashes are ordinary characters, not real folders.">object key</Term>. Each object also carries metadata: a few small labels such as content type, size and when it was written.
   - *example:* Bucket `clubhub-media`, key `posters/chess/7f3a9c.jpg`, 2,000,000 bytes, metadata `Content-Type: image/jpeg`. There are no real folders: "list `posters/chess/`" means "list keys that start with this text" (a prefix). Keys `posters/chess/a.jpg` and `posters/chess-old/b.jpg` are just two strings in one flat list.
   - *gotcha:* You can't change part of an object. Fixing a typo in a 2 MB poster means uploading all **2 MB** again, as a new key or a new version of the old one; there is no append and no rename (a "rename" is copy + delete).

2. **Bytes in the bucket, the key in your database**
   - *definition:* The standard split: the file goes to object storage; a small row in your database holds its key, size, owner and anything you need to search or sort by. Pages show `<img src="…/{key}">`, and the database never touches the bytes.
   - *example:* 10,000 posters × 2 MB = **20 GB** as database blobs, copied into every nightly backup and every replica (F09), vs 10,000 rows × 200 B = **2 MB** plus 20 GB in a bucket. On app-server disks: with 3 stateless servers (F03), a poster saved on server A is missing for the **2 in 3** requests the load balancer sends to B or C, and gone for good if A's disk dies.
   - *gotcha:* Two systems can disagree. Upload first, then insert the row: if the insert fails you have an orphan file (cheap, swept later); the other order gives a row pointing at nothing, a broken image. A nightly job or a lifecycle rule (an automatic "delete objects matching X after N days") cleans up the orphans.

3. **Durability: full copies vs erasure coding**
   - *definition:* Durability means "the bytes are never lost". The simple way is full copies on different machines. <Term def="Storing a file as k data pieces plus m extra parity pieces on different disks, so any k of the k + m pieces rebuild it; 6 + 3 survives losing any 3 pieces for 1.5× the space instead of 3×.">Erasure coding</Term> cuts a file into k pieces, computes m extra parity pieces from them, and spreads all k + m over different disks; any k of them rebuild the file.
   - *example:* 3 full copies of a 2 MB poster = **6 MB** of disk (3×), survives losing any **2**. Erasure 6 + 3: six pieces of 0.33 MB plus three parity pieces = 9 × 0.33 = **3 MB** (1.5×), survives losing any **3**. Toy parity: pieces A = 5 and B = 7, parity P = A + B = 12; lose B, rebuild it as 12 − 5 = **7**.
   - *gotcha:* Cheaper space costs work: reading a file whose piece is missing means fetching 6 others and computing. And "11 nines" (99.999999999% per object per year, indicative) is about disks failing, not about your own code: a `DELETE` you send is carried out perfectly. Turn on versioning (keep old versions) for anything you can't recreate.

4. **Presigned URLs: the browser talks to the bucket**
   - *definition:* A <Term def="A URL to one object that your app signs with its secret key, allowing one action (say PUT this key, up to 5 MB) until an expiry time; whoever holds it can use it, without your app server carrying the bytes.">presigned URL</Term> is a link your app signs with its secret: "PUT to this key, until 10:15". The browser uploads (or downloads a private file) straight from the bucket; your app only checks who you are and signs.
   - *example:* Peak 10 uploads/s × 2 MB through the app server: 20 MB/s in **and** 20 MB/s out to the bucket = **40 MB/s**, 32% of a 1 Gbit/s network card (125 MB/s). With presigned URLs: **0 MB/s** of file bytes and 10 tiny "sign this" requests/s.
   - *gotcha:* It is a bearer pass: anyone who gets the URL can use it until it expires. Keep expiry short (minutes), lock the key, content type and maximum size into the signature, never log the full URL, and check the file after upload (a background worker, F06) before showing it.

5. **Multipart upload for big files**
   - *definition:* Multipart upload sends a big object as numbered parts, several at a time, each retried on its own; a final "complete" call joins them into one object. Without it, one dropped connection at 99% restarts the whole file.
   - *example:* A **200 MB** lecture recording in 8 MB parts = 200 ÷ 8 = **25** parts, sent 4 at a time. Part 17 fails: resend **8 MB**, not 200 MB. On a 12.5 MB/s link the whole upload takes 200 ÷ 12.5 = **16 s** either way; the win is in what a failure costs.
   - *gotcha:* An upload that is started and abandoned leaves its parts in the bucket, invisible in normal listings and still billed. Add a lifecycle rule such as "abort unfinished uploads after 7 days".

6. **CDN: copies near the user**
   - *definition:* A <Term def="Content delivery network: many servers spread around the world that keep copies of your files near users and answer for your origin; a miss is fetched from the origin and kept for its TTL.">CDN</Term> is a network of <Term def="One of a CDN's server sites in a city near users; it answers requests for copies it holds and fetches the rest from the origin.">edge locations</Term> in cities around the world. The CDN uses DNS (F01) to send you to a nearby edge. An edge hit returns its copy; an edge miss fetches the file from the <Term def="The place your files really live, such as your bucket or web server; the CDN fetches from it on a miss.">origin</Term> (your bucket), keeps a copy for its TTL (F12) and answers. The edge hit ratio is F12's hit ratio, measured at the edges.
   - *example:* Other side of the world, 2 MB: hit 10 + 160 = **170 ms**, miss 150 + 400 = **550 ms**. A 50 KB thumbnail: hit 10 + 4 = **14 ms**, miss 150 + 10 = **160 ms**, 11× faster: small files are almost all round trip. A user in the origin's own city: 170 ms either way.
   - *gotcha:* Every edge misses on its own: the first view of a poster at each of 30 edges is up to **30** origin fetches. Nearby users gain no speed, only the origin's offload. Big files gain least, because transfer time, not distance, dominates.

7. **Origin offload and egress dollars**
   - *definition:* Requests reaching the origin = (1 − edge hit ratio) × all requests: that saving is the origin offload. <Term def="Data sent out of a cloud provider's network to the internet (or to another provider), billed per GB; often the biggest line on a file-heavy bill.">Egress</Term> is data leaving your cloud for the internet, billed per GB (about $0.09/GB, indicative).
   - *example:* 100 downloads/s of 2 MB photos all day. No CDN: 100 × 2 MB × 86,400 s = 17,280,000 MB = **17,280 GB/day ≈ $1,555.20/day**. Edge hit ratio 90%: **10/s** reach the origin, 1,728 GB/day ≈ **$155.52/day**. At 99%: 1/s, 172.8 GB/day ≈ **$15.55**.
   - *gotcha:* The CDN bills for what *it* delivers too, usually at a lower per-GB price (indicative), so the bill shrinks but never reaches zero. Going from 90% to 99% saves only 34 ms on average (208 → 173.8 ms in the sandbox) but cuts origin egress **10×**.

8. **`Cache-Control` and cache busting**
   - *definition:* Your origin tells edges and browsers how long to keep a file with a header such as `Cache-Control: public, max-age=31536000` (one year): that is F12's TTL, set per file. To ship a change, don't purge (ask every edge to delete its copy); use <Term def="Giving a changed file a new name, usually with a fingerprint of its contents (app.3f9a.js → app.b71c.js), so caches fetch the new file instead of serving the old one.">cache busting</Term>: give the new file a new name with a fingerprint of its contents.
   - *example:* `app.js` with `max-age=86400`: after a deploy, users keep the old file for up to **24 h**. Purging it at 30 edges sends up to **30** fetches to the origin at once (a CDN-sized stampede, F12). Versioned: the HTML now points to `app.b71c.js`, every edge misses it **once**, and `app.3f9a.js` simply stops being asked for: **0** purges, and a year-long `max-age` is safe because that name never changes.
   - *gotcha:* The HTML page that lists the filenames must have a short TTL (say 60 s) or it keeps pointing at the old names. And personal pages (your inbox, your feed) are marked `Cache-Control: private` or `no-store` and usually not cached at the edge: one user's page served to the next user is a privacy bug.

### Common Beginner Myths

- **Myth: "A bucket has folders, so renaming a folder is instant."** Keys are flat strings. "Renaming" `posters/` to `archive/` with 10,000 files is 10,000 copies plus 10,000 deletes: **20,000** requests and **20 GB** copied.
- **Myth: "Put a CDN in front and every user gets fast."** Only edge hits from users far from the origin get faster. A user in the origin's city gets 170 ms either way, the first view at each edge is a miss, and personal pages aren't cached at all.
- **Myth: "Uploads must go through my app server so I can control them."** The server controls them by what it signs: who, which key, what type, how big, until when. Proxying 10 uploads/s of 2 MB costs **40 MB/s** of your server's network; with presigned URLs it costs **0**, and you can still check each file after upload.
- **Myth: "To update a file on the CDN, purge it."** A purge is slow to reach every edge and sends every edge back to the origin at once. Give the new version a new name (`app.b71c.js`) and nothing needs purging.

---

## Tab 2: Play

### Concept: "Warehouse, newsagents and the upload door"

You set how often edge locations already have the file, how far your users are from the origin, how big each file is, and whether uploads go through your app server or straight to the bucket. The sandbox shows the average download time, how many requests and gigabytes still reach the origin, what that egress costs per day, how much of your app server's network the uploads use, and how much raw disk a year of uploads takes with full copies vs erasure coding.

The sandbox (plain divs + SVG) shows:
- **Delivery strip:** `Users → Edge location → Origin bucket`. The Users → Edge arrow is labelled `100 downloads/s · 10 ms`; the Edge → Origin arrow is labelled `{originRps}/s · {RTT_O} ms`, `sky` when > 0, `zinc` and dashed at 0. A 100-dot grid (10 × 10) shows the edge hit ratio: `emerald` = hit, `amber` = miss.
- **Two time bars:** "Edge hit" and "Origin fetch", each split into a round-trip segment and a transfer segment, widths proportional to time (divide by `max(T_O, 1)`); a marker shows the average.
- **Upload door:** `Browser → App server → Bucket` (Through app server) or `Browser → Bucket` with a dashed `App server: signs URL` side box (Presigned direct). The app-server box fills to its NIC utilisation and turns `rose` when saturated.
- **Disk bars:** logical bytes for one year, raw disk with 3 full copies, raw disk with erasure 6 + 3.
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **an edge hit saves the round trip to the origin and, more importantly, keeps the bytes off the origin's bill; uploads should never pass through your app server.**

### Fixed workload (stated in the sandbox description; all indicative)

- Every file in this run has the chosen size; downloads arrive at **100/s**, averaged over a whole day (86,400 s), and every user is the chosen distance from the origin.
- The nearest edge location is always **10 ms** away and delivers **12.5 MB/s** (the user's 100 Mbit/s link is the limit).
- A miss is charged as one trip straight to the origin (the edge sits on the way, so we round edge → origin to the user → origin path). The origin's round trip and throughput depend on distance:

  | Users' distance | Origin round trip | Throughput from origin |
  |---|---|---|
  | Same city | 10 ms | 12.5 MB/s |
  | Same continent | 50 ms | 10 MB/s |
  | Other side of the world | 150 ms | 5 MB/s |

  Far-away connections deliver less per second because each batch of data waits for a "got it" from the other side (indicative).
- Connections are already open: one download = one round trip + size ÷ throughput.
- Uploads: **86,400 per day** (1/s on average), **10/s** at peak (F08's peak factor of 10). The app server's network card carries **125 MB/s** (1 Gbit/s). A proxied upload crosses it twice (browser → server, server → bucket).
- Egress from the origin to the internet costs **$0.09/GB**; CDN delivery charges are not modelled (see Open questions). 1 GB = 1,000 MB, 1 TB = 1,000,000 MB (F08).
- Durability: 3 full copies (3×) vs erasure coding 6 + 3 (1.5×).

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Edge hit ratio | Slider | 0 to 99%, step 1 | 80% | Share of downloads an edge answers from its own copy; 0% behaves like having no CDN. |
| Users' distance | Segmented | `Same city` / `Same continent` / `Other side of the world` | `Same continent` | How far your users are from the origin bucket; the nearest edge is always 10 ms away. |
| File size | Segmented | `50 KB thumbnail` / `2 MB photo` / `200 MB recording` | `2 MB photo` | Size of every file being uploaded and downloaded in this run. |
| Upload path | Segmented | `Through app server` / `Presigned direct` | `Presigned direct` | Whether upload bytes pass through your app server or go straight from the browser to the bucket. |

The slider stores a whole percent `H` (an integer) so that `100 − H` is exact.

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
EDGE_RTT_MS   = 10
EDGE_MBPS     = 12.5          // MB/s from the edge
ORIGIN        = { city: [10, 12.5], continent: [50, 10], world: [150, 5] }   // [round trip ms, MB/s]
SIZES_MB      = { '50KB': 0.05, '2MB': 2, '200MB': 200 }
DOWNLOADS     = 100           // per second, daily average
DAY_S         = 86400
UPLOADS_DAY   = 86400         // 1/s on average
UPLOADS_PEAK  = 10            // per second
NIC_MBPS      = 125           // 1 Gbit/s app-server network card, MB/s
EGRESS_USD_GB = 0.09
COPIES        = 3
EC_FACTOR     = 1.5           // erasure coding 6 + 3 = 9 / 6
```

Derived inputs:

```
H     = clamp(round(hit), 0, 99)                       // whole percent
d     = distance in ORIGIN ? distance : 'continent'
s     = SIZES_MB[size] ?? 2
proxy = path == 'proxy'                                // anything else → presigned
[RTT_O, MBPS_O] = ORIGIN[d]
```

**1. Download time**

```
T_E   = EDGE_RTT_MS + 1000 × s / EDGE_MBPS            // = 10 + 80·s ms
T_O   = RTT_O + 1000 × s / MBPS_O
T_avg = (H × T_E + (100 − H) × T_O) / 100
speedup = T_O / T_avg                                  // T_avg ≥ 14 ms, never 0
```

**2. Origin load and egress**

```
originRps  = DOWNLOADS × (100 − H) / 100               // = 100 − H
offloadPct = H
egressGB   = originRps × s × DAY_S / 1000              // GB per day
egressUSD  = egressGB × EGRESS_USD_GB
```

**3. Upload bandwidth on the app server (at peak)**

```
uploadMBps = proxy ? 2 × UPLOADS_PEAK × s : 0          // in + out
nicUtil    = uploadMBps / NIC_MBPS
saturated  = nicUtil > 1
```

**4. Raw disk for one year of uploads**

```
logicalTB = UPLOADS_DAY × 365 × s / 1e6                // = 31.536 × s TB
copiesTB  = logicalTB × COPIES
ecTB      = logicalTB × EC_FACTOR
```

**Clamps and guards:**
- Every input comes from a fixed list or is clamped; all divisions are by non-zero constants (`EDGE_MBPS`, `MBPS_O`, `NIC_MBPS`, 100, 1000, 1e6) or by `T_avg ≥ 14 ms`.
- Largest values: `T_O` = 150 + 40,000 = **40,150 ms**; `egressGB` = 100 × 200 × 86.4 = **1,728,000 GB/day** (`$155,520`); `uploadMBps` = 4,000 (3,200%); `copiesTB` = 18,921.6. All ordinary doubles.
- Every displayed number passes `finite()`. Compute `originRps` as `100 − H` and `egressGB` as `(100 − H) × s × 86.4` to avoid float noise (`9.999999…`). Formats: times under 1,000 ms as `{ms} ms` with 1 decimal dropped when `.0` (`173.8 ms`, `208 ms`); 1,000 ms and above as seconds, `Math.round(ms / 100) / 10` (`16.2 s`, `40.2 s`); GB with commas and up to 1 decimal; dollars with 2 decimals and commas; TB with 1 decimal under 1,000 TB, otherwise PB with 2 decimals (`6.31 PB`).
- **Saturation:** if `nicUtil > 1`, the upload metric reads `{uploadMBps} MB/s needed · app server's network card carries 125 MB/s (saturated)` instead of a utilisation above 100%.
- `H = 0`: every download is an origin fetch; the edge → origin arrow carries 100/s. `H` can't reach 100, so origin traffic is never shown as exactly zero.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Average download time | `{T_avg}` with hint "edge hit {T_E} · origin fetch {T_O}" | ok ≤ 200 ms, warn ≤ 1 s, bad above (for 200 MB: neutral, transfer-bound) |
| Requests reaching the origin | `{originRps}/s of 100 · {H}% offload` | ok ≤ 10/s, warn ≤ 50/s, bad above |
| Origin egress per day | `{egressGB} GB · ≈ ${egressUSD}/day` with hint "{originRps}/s × {s} MB × 86,400 s at $0.09/GB" | ok ≤ $100, warn ≤ $1,000, bad above |
| App-server upload bandwidth (peak) | `0 MB/s · browser → bucket directly` or `{uploadMBps} MB/s of 125 ({nicUtil}%)` or the saturated label | ok 0 or ≤ 50%, warn ≤ 100%, bad saturated |
| Stored after one year | `{logicalTB} TB of files` with hint "86,400 uploads/day × 365 × {s} MB" | neutral |
| Raw disk: 3 copies vs erasure 6 + 3 | `{copiesTB} vs {ecTB}` | neutral; the erasure figure in `emerald` |

### Presets (3)

Each sets all four controls.

| Name | Edge hit ratio | Users' distance | File size | Upload path |
|---|---|---|---|---|
| No CDN, users far away | 0% | Other side of the world | 2 MB photo | Through app server |
| CDN for far-away users | 90% | Other side of the world | 2 MB photo | Presigned direct |
| Lecture recordings via the app server | 95% | Same continent | 200 MB recording | Through app server |

**1. No CDN, users far away**

| Quantity | Arithmetic | Value |
|---|---|---|
| Edge hit / origin fetch | 10 + 80 × 2 = 170; 150 + 1000 × 2 / 5 = 550 | 170 ms / 550 ms |
| Average download time | (0 × 170 + 100 × 550) / 100 | **550 ms** (warn) |
| Requests reaching the origin | 100 − 0 | **100/s of 100 · 0% offload** (bad) |
| Origin egress | 100 × 2 × 86.4 = 17,280 GB; × 0.09 | **17,280 GB · ≈ $1,555.20/day** (bad) |
| Upload bandwidth | 2 × 10 × 2 = 40; 40 / 125 | **40 MB/s of 125 (32%)** (ok) |
| Stored after one year | 31.536 × 2 | **63.1 TB** |
| Raw disk | 63.072 × 3 = 189.216; × 1.5 = 94.608 | **189.2 TB vs 94.6 TB** |

**2. CDN for far-away users**

| Quantity | Arithmetic | Value |
|---|---|---|
| Average download time | (90 × 170 + 10 × 550) / 100 = (15,300 + 5,500) / 100 | **208 ms** (warn); 550 / 208 = 2.6× faster |
| Requests reaching the origin | 100 − 90 | **10/s of 100 · 90% offload** (ok) |
| Origin egress | 10 × 2 × 86.4 = 1,728; × 0.09 | **1,728 GB · ≈ $155.52/day** (warn) |
| Upload bandwidth | presigned | **0 MB/s · browser → bucket directly** (ok) |
| Stored / raw disk | as preset 1 | **63.1 TB · 189.2 TB vs 94.6 TB** |

**3. Lecture recordings via the app server**

| Quantity | Arithmetic | Value |
|---|---|---|
| Edge hit / origin fetch | 10 + 80 × 200 = 16,010; 50 + 1000 × 200 / 10 = 20,050 | 16.0 s / 20.1 s |
| Average download time | (95 × 16,010 + 5 × 20,050) / 100 = (1,520,950 + 100,250) / 100 = 16,212 ms | **16.2 s** (neutral: transfer-bound) |
| Requests reaching the origin | 100 − 95 | **5/s of 100 · 95% offload** (ok) |
| Origin egress | 5 × 200 × 86.4 = 86,400; × 0.09 | **86,400 GB · ≈ $7,776.00/day** (bad) |
| Upload bandwidth | 2 × 10 × 200 = 4,000 > 125 | **4,000 MB/s needed · app server's network card carries 125 MB/s (saturated)** (bad) |
| Stored after one year | 31.536 × 200 = 6,307.2 TB | **6.31 PB** |
| Raw disk | 6,307.2 × 3 = 18,921.6; × 1.5 = 9,460.8 | **18.92 PB vs 9.46 PB** |

Default state (no preset): 80%, Same continent, 2 MB photo, Presigned direct → time (80 × 170 + 20 × 250) / 100 = **186 ms** (ok), origin **20/s of 100 · 80% offload** (warn), egress 20 × 2 × 86.4 = **3,456 GB · ≈ $311.04/day** (warn), upload **0 MB/s · browser → bucket directly**, stored **63.1 TB**, raw **189.2 TB vs 94.6 TB**.

### Try This in 60 Seconds (3 missions)

1. Load **No CDN, users far away**: **550 ms**, **100/s** at the origin, **$1,555.20/day**. Raise Edge hit ratio to 90: **208 ms**, 10/s, **$155.52**. Raise it to 99: only **173.8 ms** (34 ms better) but **1/s** and **$15.55/day**: the last few percent are about the bill, not the speed.
2. Load **CDN for far-away users** (208 ms), then set Users' distance to `Same city`: **170 ms**, exactly what the origin alone gives a neighbour: the CDN saves them no time, only origin load. Set it back to `Other side of the world` and File size to `50 KB thumbnail`: **28.6 ms**; drag the hit ratio to 0: **160 ms**. Small files are almost all round trip.
3. Load **Lecture recordings via the app server**: uploads need **4,000 MB/s** of a 125 MB/s card (**saturated**). Switch Upload path to `Presigned direct`: **0 MB/s**. Now drag Edge hit ratio to 0: download time only rises from **16.2 s** to **20.1 s**, but origin egress jumps from **$7,776** to **$155,520 a day**.

Arithmetic for the missions: (1) H 90 as preset 2. H 99: (99 × 170 + 1 × 550) / 100 = (16,830 + 550) / 100 = 173.8 ms; origin 1/s; 1 × 2 × 86.4 = 172.8 GB × 0.09 = $15.552 → $15.55. (2) city: T_E = T_O = 170 → 170 ms; origin still 10/s. 50 KB, world: T_E = 10 + 4 = 14, T_O = 150 + 10 = 160; (90 × 14 + 10 × 160) / 100 = (1,260 + 1,600) / 100 = 28.6 ms; H 0 → 160 ms; 160 / 28.6 = 5.6×. (3) presigned → 0. H 0: T_avg = T_O = 20,050 ms → 20.1 s (Math.round(200.5) = 201); egress 100 × 200 × 86.4 = 1,728,000 GB × 0.09 = $155,520.

### Explain why (events, one line each)

- `H = 0`: "No edge has a copy, so all 100 downloads/s travel to the origin: {T_O} each, and every byte is billed as egress. This is the same as having no CDN."
- `H > 0` and `d = 'world'` or `'continent'`: "{H} of every 100 downloads are answered by an edge 10 ms away ({T_E}); the other {100 − H} make the {RTT_O} ms trip to the origin ({T_O}). Average: {T_avg}."
- `d = 'city'`: "Your users are as close to the origin as to the edge, so a hit and a miss both take {T_E}. The CDN saves them no time; it only keeps {H}% of the traffic off the origin."
- `s = 200` (any distance): "Moving 200 MB takes {1000 × 200 / 12.5 / 1000} s even from the edge: for big files the transfer, not the distance, sets the time. The CDN's big win here is the {egressGB} GB/day it keeps off the origin."
- `s = 0.05` and `d ≠ 'city'`: "A 50 KB file transfers in a few ms, so its time is almost all round trip: {T_E} from the edge vs {T_O} from the origin."
- `egressUSD > 1000`: "{originRps} requests/s × {s} MB leave the origin every second, {egressGB} GB a day: at $0.09/GB that is ≈ ${egressUSD} a day. Raise the edge hit ratio (long max-age, versioned filenames) to cut it."
- `proxy` and not saturated: "Each upload crosses the app server twice (in from the browser, out to the bucket): {uploadMBps} MB/s at peak, {nicUtil}% of its network card, taken away from serving pages. A presigned URL makes it 0."
- `proxy` and `saturated`: "10 uploads/s × {s} MB × 2 = {uploadMBps} MB/s, but the app server's card carries 125 MB/s: uploads queue and time out, and every other request on that server slows down. Let browsers upload directly with presigned URLs (and multipart for big files)."
- `!proxy`: "The app server only signs a URL for each upload; the {s} MB go from the browser straight to the bucket, so its network carries 0 MB/s of file bytes."
- Always (disk): "{logicalTB} of files a year. 3 full copies need {copiesTB} of raw disk; erasure coding 6 + 3 needs {ecTB}, half as much, and survives losing any 3 of the 9 pieces."
- `H ≥ 95` and `d = 'world'`: "Even at {H}%, the first view of each file at each edge is a miss: a newly popular file costs one origin fetch per edge before it is cheap."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Files go in object storage under a key you choose; the database stores the key and the facts you query; browsers upload and download private files with short-lived presigned URLs.
2. Never change a file under the same key: write a new key (`p/123/v2.jpg`, `app.b71c.js`), serve it with a long `max-age`, and keep only the HTML and personal pages short-lived or uncached.
3. Put a CDN in front of anything public and popular, then size the bill from (1 − edge hit ratio) × requests × bytes, because egress, not storage, is usually the big number.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Amazon S3 (aws) | The best-known object store: buckets, keys, versioning, lifecycle rules, presigned URLs, multipart upload | Designed for 11 nines of durability (indicative); read-after-write consistent for new objects; the API many other stores copy | Egress to the internet is billed per GB; request limits are per key prefix; an unfinished multipart upload is billed until aborted |
| Google Cloud Storage (gcp) | Google's object store with buckets, signed URLs and storage classes | Multi-region and dual-region buckets; simple pricing classes for hot and cold data | Same egress model; cheaper cold classes charge a minimum storage time and per-read fees (indicative) |
| Azure Blob Storage (azure) | Microsoft's object store: containers (its word for buckets) of blobs, with SAS tokens as presigned URLs | Hot / cool / archive tiers, tight Azure integration | Names differ (container, SAS); archive tier reads take hours to rehydrate (indicative) |
| MinIO / Ceph (oss, self-hosted) | Object stores you run on your own machines, speaking the S3 API; both use erasure coding | No per-GB cloud bill inside your own data center; S3-compatible tools work | You own the disks, the repairs and the 3 a.m. pages; durability is only as good as your layout across racks |
| Cloudflare CDN + R2 (managed) | A large CDN, plus R2, an S3-compatible object store | R2 charges no egress fees (indicative); edges in hundreds of cities | Cache rules decide what is cached (HTML usually isn't by default); you trust a third party with your traffic path |
| Amazon CloudFront / Fastly / Akamai (managed) | CDNs that sit in front of any origin and cache by URL and `Cache-Control` | Edge copies near users, TLS at the edge, per-URL or tag purges | Billed per GB and per request delivered; a URL with a changing query string (a signature, `utm_*`) is a new cache key every time, so the hit ratio drops to near 0 |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-11-object-storage-cdn`

| Plain-English intuition | Mastery term |
|---|---|
| "The shelf label is in the warehouse; the catalogue card is in your database" | Metadata service vs data plane: key → object version → fragment locations |
| "Cut into 6 pieces plus 3 spares on different disks" | Reed–Solomon `k + m` erasure coding; no failure domain may hold more than `m` fragments; repair reads `k×` the lost bytes |
| "Most readers buy at the newsagent" | Edge hit ratio (Che approximation under Zipf popularity); origin share = edge miss × shield miss |
| "A new issue number instead of a reprinted cover" | Content-hashed immutable assets (`max-age=31536000, immutable`); tag-based soft purge for mutable documents |
| "A signed drop-off slip for one shelf" | Signed URLs and signed cookies; keep the signature out of the cache key |
| "DNS sends you to the nearest newsagent" | Edge routing: GeoDNS vs anycast, and the failover window when an edge region goes dark |

What changes at massive scale (`changes`, exactly 3):

1. Hundreds of edges each miss on their own, so a middle tier (an origin shield) merges their misses and the origin sees each popular file about once per TTL, not once per edge.
2. Erasure-coding layout is chosen together with failure domains and repair traffic: pieces spread so losing a whole data-center zone loses at most `m` of them, and a failed 20 TB disk means hundreds of TB of repair reads.
3. A global purge or a dark edge region becomes an incident with a computable blast radius: how many fetches hit the origin in the first minute, and how fast routing moves users to healthy edges.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f20-object-storage-cdn-101-`)

**`f20-object-storage-cdn-101-q1` (scenario).** ClubHub saves each uploaded avatar to `/var/uploads` on whichever of its **3** stateless app servers handled the upload, behind a load balancer. Students report that their avatar shows up only about 1 time in 3, and after one server's disk was replaced some avatars vanished for good. What is the best fix?
- A. Turn on sticky sessions so each student always reaches the server holding their avatar.
- B. Copy every upload to all 3 servers' disks with a nightly sync job.
- C. Store each avatar in an object-storage bucket under a key, save the key in the user's database row, and serve it by URL. **(correct)**
- D. Store the avatar bytes in a `BLOB` column of the users table.
- *Hint:* Who else needs to see a student's avatar, and which server will their request land on?
- *Explanation:* Object storage is one durable place every server and every browser can reach by key, and the database row holds just the key (C). Sticky sessions (A) only help the uploader: every *other* student viewing the avatar still lands on a random server, and a dead server still loses the files. A nightly sync (B) leaves new avatars missing for up to a day and still loses anything uploaded since the last sync. A `BLOB` column (D) works, but puts megabytes of images into every database backup, replica and query, so the database becomes the bottleneck for serving pictures.

**`f20-object-storage-cdn-101-q2` (scenario).** Students upload **500 MB** lecture recordings through the app server, which streams them on to the bucket. At peak, 3 uploads at once max out the server's 1 Gbit/s (125 MB/s) network card, page loads slow down, and uploads that drop at 90% restart from zero. What is the best fix?
- A. Move to a server with a 10 Gbit/s network card.
- B. Have the app sign presigned URLs and let the browser upload straight to the bucket using multipart upload. **(correct)**
- C. Compress each recording on the app server before forwarding it.
- D. Put the uploads in a queue so the app server forwards one at a time.
- *Hint:* Does the app server need to touch the bytes at all? What should a dropped connection cost?
- *Explanation:* With presigned URLs the server only checks the user and signs; the bytes go browser → bucket, so its network carries 0 MB/s of uploads, and multipart (500 ÷ 8 ≈ 63 parts of 8 MB) means a drop resends one part, not 500 MB (B). A bigger card (A) buys 10× headroom but the server still carries every byte twice and drops still restart the file. Compressing (C) makes the server receive the full file first and burns CPU; recorded video barely shrinks. A queue (D) stops page loads suffering but makes students wait in line and doesn't fix restarts.

**`f20-object-storage-cdn-101-q3` (scenario).** ClubHub serves `app.js` through a CDN with `Cache-Control: max-age=86400`. After a deploy, some students still get the old `app.js` for hours, and it breaks against the new API. What is the best fix?
- A. Purge everything at every edge on each deploy.
- B. Serve `app.js` with `max-age=0`, so every request goes back to the origin.
- C. Name each build by its content (`app.b71c.js`) with a one-year `max-age`, and give the HTML that references it a short TTL. **(correct)**
- D. Tell students to hard-refresh after each deploy.
- *Hint:* Can a cached copy be wrong if the name changes whenever the content does?
- *Explanation:* A new fingerprinted name is a new cache key, so every edge and browser fetches it once and the old file is simply no longer referenced; the short-lived HTML switches users within a minute (C). A purge (A) takes time to reach every edge, sends them all to the origin at once (a stampede, F12), and browsers' own copies aren't purged at all. `max-age=0` (B) makes every page load a trip to the origin, losing the CDN. Hard refresh (D) relies on every user knowing to do it.

**`f20-object-storage-cdn-101-q4` (scenario).** A photo app serves **500** downloads/s of **1 MB** images, all day, through a CDN with a **96%** edge hit ratio. Origin egress costs $0.09/GB. How much reaches the origin?
- A. 480 requests/s and 41,472 GB/day.
- B. 20 requests/s and 1,728 GB/day (≈ $155.52/day). **(correct)**
- C. 20 requests/s and 43,200 GB/day.
- D. 5 requests/s and 432 GB/day.
- *Hint:* Only misses reach the origin. Then requests/s × MB × 86,400 s, and 1,000 MB per GB.
- *Explanation:* (1 − 0.96) × 500 = 20 misses/s; 20 × 1 MB × 86,400 = 1,728,000 MB = 1,728 GB/day; × $0.09 ≈ $155.52 (B). A counts the hits (0.96 × 500 = 480) as if they reached the origin. C has the right rate but uses all 500/s for the bytes: 43,200 GB is the no-CDN figure. D uses a 99% hit ratio, not 96%.

### Mini-design prompt (`defend`-style, id `f20-object-storage-cdn-101-design`)

**Prompt.** "QuadPics" is a campus photo-sharing app with **10,000** users today and a plan for **1,000,000**. Design where photos live and how they are uploaded and served: bucket and key naming, what goes in the database, presigned uploads, which image sizes you store, CDN URLs and caching headers, and how edits and deletes work. Compute storage per year and origin egress with and without a CDN at both sizes, and say what proxied uploads would cost at 1,000,000 users. Show the arithmetic.

**Numbers (indicative).** 1 photo uploaded per user per day. Each photo is stored in 3 sizes: original **3 MB**, feed size (1,080 px) **300 KB**, thumbnail **30 KB**. Each photo gets **50** feed-size views (originals and thumbnails ignored for egress). **80%** of views go to the newest, most popular **10%** of photos. Peak = 10× the daily average (F08). Origin egress $0.09/GB; CDN delivery $0.02/GB. App-server network card 125 MB/s. 1 GB = 1,000 MB.

**Walkthrough answer.**
1. **Layout.** One bucket, `quadpics-photos`. Keys `p/{photo_id}/orig.jpg`, `p/{photo_id}/w1080.jpg`, `p/{photo_id}/t200.jpg`, where `photo_id` is a Snowflake ID (F16): unique without coordination and never reused. The database row `photos(id, owner_id, width, height, bytes, visibility, created_at)` holds the facts you query; the keys are derived from the id.
2. **Upload.** The app checks the login and signs a presigned `PUT` for `p/{id}/orig.jpg` (content type `image/jpeg`, max 10 MB, valid 10 min). The browser uploads directly, then calls "done"; the app inserts the row. A background worker (F06) checks the file and writes the two smaller sizes. Unfinished or orphaned uploads are removed by a lifecycle rule after 7 days.
3. **Storage per photo.** 3 MB + 0.3 MB + 0.03 MB = **3.33 MB**. Today: 10,000 × 3.33 = 33,300 MB = **33.3 GB/day**; × 365 = **12,154.5 GB ≈ 12.2 TB/year**. At 1,000,000 users: **3,330 GB/day**, × 365 = **1,215 TB ≈ 1.22 PB/year**. The cloud provider handles copies or erasure coding inside its price; self-hosted with 6 + 3 that is 1.82 PB of raw disk vs 3.65 PB with 3 copies.
4. **Views and egress without a CDN.** Today: 10,000 × 50 = 500,000 views/day × 0.3 MB = **150 GB/day**, ≈ **$13.50/day**. At 1,000,000: 50,000,000 views × 0.3 MB = **15,000 GB/day**, ≈ **$1,350/day**; peak 50,000,000 ÷ 86,400 × 10 ≈ **5,787 views/s**.
5. **Hit ratio assumption.** The hot 10% of photos take 80% of views and fit easily in every edge (at 1M users, 100,000 photos/day × 300 KB = 30 GB). Assume those always hit and about half of the other 20% hit too: **80 + 10 = 90%**.
6. **With the CDN at 1,000,000.** Origin: 10% × 15,000 = **1,500 GB/day** ≈ **$135/day**, and ≈ 579 requests/s at peak instead of 5,787. The CDN bills every GB it delivers: 15,000 × $0.02 = **$300/day**. Total ≈ **$435/day vs $1,350**, and far users see edge times. Today, at $13.50/day, the CDN is about speed for far-away users, not money.
7. **Headers and changes.** Photo URLs `https://img.quadpics.example/p/{id}/w1080.jpg` with `Cache-Control: public, max-age=31536000, immutable`: the bytes at a key never change, so nothing is ever purged. An edit (crop, filter) makes a **new photo id** and a new URL. Feed pages and the API are personal: `Cache-Control: private`, not cached at the edge. Private photos are served with short-lived presigned `GET` URLs instead of public CDN URLs.
8. **Deletes.** Delete the row first (the photo disappears from every feed at once), then the objects. A public copy can linger at edges until its `max-age`, so for takedowns purge that one URL; it's rare, so the purge cost is tiny.
9. **Proxied uploads would cost.** At 1,000,000: 1,000,000 ÷ 86,400 ≈ 11.57 uploads/s, × 10 = **115.7/s** at peak × 3 MB = 347 MB/s in + 347 MB/s out ≈ **694 MB/s**, **5.6** app servers' worth of 125 MB/s network cards just to forward bytes. Presigned: **0**.

**Self-check rubric.**
- You kept the bytes in a bucket and only the id and facts in the database, and said why not the database or app-server disks.
- You used presigned direct uploads (and named multipart or a size limit), with checks after upload and cleanup of orphans.
- You computed storage per year at both sizes from photos × sizes × 365, and stated who pays for copies or erasure coding.
- You computed origin egress with and without the CDN from (1 − hit ratio) × bytes, stated the hit-ratio assumption, and counted the CDN's own delivery charge.
- You made public files immutable under versioned keys with a long `max-age`, kept personal pages off the edge, and had a plan for deletes.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Object storage | A storage service that keeps whole files (objects) as bytes plus a little metadata under a name, read and written in one piece over HTTP; Amazon S3 is the best-known one. |
| Bucket | A named container for objects inside an object store, such as `clubhub-media`; you set access rules and region per bucket. |
| Object key | The full name of one object inside a bucket, such as `posters/chess/7f3a9c.jpg`; the slashes are ordinary characters, not real folders. |
| Erasure coding | Storing a file as k data pieces plus m extra parity pieces on different disks, so any k of the k + m pieces rebuild it; 6 + 3 survives losing any 3 pieces for 1.5× the space instead of 3×. |
| Presigned URL | A URL to one object that your app signs with its secret key, allowing one action (say PUT this key, up to 5 MB) until an expiry time; whoever holds it can use it, without your app server carrying the bytes. |
| CDN | Content delivery network: many servers spread around the world that keep copies of your files near users and answer for your origin; a miss is fetched from the origin and kept for its TTL. |
| Edge location | One of a CDN's server sites in a city near users; it answers requests for copies it holds and fetches the rest from the origin. |
| Origin | The place your files really live, such as your bucket or web server; the CDN fetches from it on a miss. |
| Egress | Data sent out of a cloud provider's network to the internet (or to another provider), billed per GB; often the biggest line on a file-heavy bill. |
| Cache busting | Giving a changed file a new name, usually with a fingerprint of its contents (`app.3f9a.js` → `app.b71c.js`), so caches fetch the new file instead of serving the old one. |

---

## Open questions

1. **Miss path simplified.** A miss is charged as one direct user → origin round trip at the origin's throughput, not user → edge + edge → origin with the edge forwarding bytes as they arrive. The real miss is slightly slower; the simplification keeps every preset checkable by hand.
2. **Throughput by distance is a lookup table** (12.5 / 10 / 5 MB/s), explained in one sentence as "each batch waits for a 'got it'". TCP windows and slow start are not taught; F22 / M11 don't need them either. A builder may prefer to show the table in the sandbox description verbatim.
3. **Hit ratio is an input, not derived.** The edge hit ratio is a slider, not computed from popularity, cache size or TTL (that is M11's Zipf / Che model). The mini-design states its 90% as an assumption with a two-line justification.
4. **One price only in the sandbox.** Only origin egress ($0.09/GB) is modelled; CDN delivery fees ($0.02/GB in the mini-design) and request fees are omitted from `simulate()` to keep 6 metrics. Same-cloud origin → CDN transfer is often free or discounted (indicative), which would make the sandbox's origin bill pessimistic. Card 7's gotcha and the mini-design say so.
5. **Fixed workload across file sizes.** 100 downloads/s and 86,400 uploads/day are the same for 50 KB thumbnails and 200 MB recordings, so the 200 MB numbers (6.31 PB a year, $155,520/day at 0% hits) are deliberately extreme to compare like with like; the sandbox description should say so.
6. **Storage control dropped.** A "3 copies / erasure 6 + 3" Segmented control was considered; instead both raw-disk figures are always shown, keeping controls at 4. Upload path was preferred as the 4th control because it carries the saturation lesson.
7. **Tool facts from memory.** S3's 11-nines design target and read-after-write consistency, per-prefix request limits, GCS minimum storage durations, Azure archive rehydration time, R2's zero egress fees, Cloudflare not caching HTML by default, and all prices ($0.09/GB egress, $0.02/GB CDN) are indicative and were not checked against current docs.
8. **Cross-references.** F01 (DNS sends you to an edge, round trips, keep-alive, ClubHub), F03 (stateless servers, load balancer), F06 (background worker), F08 (150 ms ocean round trip, 86,400 s, bits vs bytes, peak factor, decimal GB/TB), F09 (replicas copy blobs), F12 (hit ratio, TTL, stampede on purge), F16 (Snowflake photo ids) are referenced, not re-taught. F21 owns video pieces and bitrate; the 200 MB recording is treated as one plain download. F22 owns how bytes sit on disk. The analogy (magazine warehouse and newsagents) does not repeat F01–F19 or F21–F22.
