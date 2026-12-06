---
slug: f21-video-streaming-101
id: F21
title: "Video Streaming 101"
phase: 1
bridges_to: mastery-12-video-streaming
---

# F21: Video Streaming 101

Summary line for the chapter header: *Why nobody streams one big MP4: an upload is transcoded once into a ladder of qualities, cut into short segments listed in a manifest, and the player keeps a small buffer full, stepping quality down before the buffer runs dry.*

All bitrates, encode speeds, network speeds and buffer sizes are **indicative** toy constants (stated in Tab 2), chosen so the arithmetic is easy to check by hand. Real ladders, encoders and networks vary widely.

**Batch scope.** F21 owns why one big MP4 for everyone fails (one size can't fit a phone on 3G and a TV on fibre, and nobody waits for the whole file), the upload pipeline (original → transcoding by background workers, F06/F14 referenced in one line → a bitrate ladder → short segments → a manifest, with HLS and DASH named), the player (downloads segments ahead into a buffer, measures throughput, picks the next segment's rung: adaptive bitrate; stalls when the buffer empties), buffer arithmetic (each segment adds its length; downloading it takes size ÷ bandwidth; the buffer drains 1 s per second), startup delay (the first segment at the chosen quality), storage per video (sum of ladder bitrates × duration), transcode compute as a one-time cost vs per-view delivery, and live vs video on demand named in one card. It does **not** re-teach object storage, CDN edges or hit ratio (F20, F12: "segments are plain files on object storage served from CDN edges, see F20"), queue mechanics (F14), round trips (F01), Mbps vs MB/s (F08: used with a pointer), codec internals (H.264, HEVC, AV1 **named only**), DRM (**named only**), or Mastery depth (M12): throughput- vs buffer-based ABR algorithms (BOLA), per-title encoding, chunked parallel encodes on spot workers, atomic manifest publish and Zipf popularity are named at most.

### Terms used (wrap the first use in `<Term>`; all 10 are in the glossary)

Bitrate · Codec · Transcoding · Bitrate ladder · Segment · Manifest · Playback buffer · Rebuffering · Startup delay · Adaptive bitrate (ABR)

"Rung", "rendition", "resolution" (240p, 1080p), "HLS", "DASH", "video on demand (VOD)", "live streaming", "progressive download", "safety factor", "quality switch" and "DRM" are explained inline in plain words, not wrapped in `<Term>`, to keep distinct Terms at 10. "Background worker" (F06), "job queue" (F14), "bandwidth", "throughput", "Mbps" and "peak factor" (F08), "round trip" (F01), "object storage" and "CDN" (F20), and "cache hit ratio" (F12) are earlier chapters' terms, used unwrapped with a pointer.

### Toy setup (used across Learn and Play)

A 60-second lecture clip on **CampusTube**.

| Rung | Resolution | Bitrate (indicative) | One 4 s segment | Size in MB (÷ 8) |
|---|---|---|---|---|
| 1 | 240p | 0.4 Mbps | 1.6 Mb | 0.2 MB |
| 2 | 480p | 1 Mbps | 4 Mb | 0.5 MB |
| 3 | 720p | 2.5 Mbps | 10 Mb | 1.25 MB |
| 4 | 1080p | 5 Mbps | 20 Mb | 2.5 MB |

Ladder total: 0.4 + 1 + 2.5 + 5 = **8.9 Mbps**. With 4 s segments the clip is 60 ÷ 4 = **15 segments per rung**, 60 files in all. Mb = megabits, MB = megabytes; 8 bits per byte (F08).

---

## Tab 1: Learn

### Before You Start

1. From F06: a background worker runs slow jobs after the user already has a reply; jobs wait in a jobs table or queue (F14) and can be retried.
2. From F08: network speeds are in bits per second, file sizes in bytes, so a 4 Mbps link moves 4 ÷ 8 = 0.5 MB each second.
3. From F20: object storage keeps plain files by name, and CDN edges near users serve copies of popular ones.

### Everyday Analogy

You're watching a bucket with a small hole in the bottom drain at a steady rate (the video playing) while someone fills it with a garden hose whose pressure keeps changing (your network). When the hose weakens, you switch to smaller cups so each refill still arrives before the water runs low (lower quality). If the bucket runs dry, the show stops until the next cup comes (a rebuffer). The analogy breaks down on choice: a real player picks a smaller cup *before* it pours, guessing from how fast the last cup filled.

### Why This Exists

**Problem.** One 1080p file for everyone fails twice. A phone on a 1.5 Mbps link can't keep up with a 5 Mbps video: each second of video takes 3.3 s to arrive. And downloading a 10-minute 375 MB file before playing means a 33-minute wait on that phone.

**Fix.** Transcode each upload once, in the background, into a ladder of qualities, and cut each into 4-second segments listed in a manifest. The player fetches segments a few at a time, keeps a small buffer, and picks each next segment's quality from how fast the last one arrived. Segments are plain files a CDN serves (F20).

**When not to use it.** A 10-second clip or a few internal training videos can be one small MP4 that browsers play while downloading. The pipeline only pays off when viewers' networks differ and videos run minutes long.

*(≈ 145 words.)*

### Follow One Request (StepTrace)

Toy setup: the 60 s clip, 4 s segments, adaptive player, startup target 4 s. The network gives 4 Mbps, but from t = 10 s to t = 30 s the train is in a tunnel at 0.5 Mbps. (This is Play's **Train tunnel** preset.)

| # | label | detail |
|---|---|---|
| 1 | Fetch the manifest | The player downloads a small text playlist: 4 rungs, 15 segments each. It knows nothing about your network yet, so segment 1 is the lowest rung: 240p, 1.6 Mb ÷ 4 Mbps = **0.4 s**. Video starts at t = 0.4 s. |
| 2 | Measure, step up | Segment 1 arrived at 1.6 ÷ 0.4 = 4 Mbps. Safety factor 0.8 × 4 = 3.2 Mbps, so the highest rung that fits is **720p** (2.5 Mbps). Each 720p segment is 10 Mb: 10 ÷ 4 = **2.5 s**. |
| 3 | Buffer grows | Each 720p segment adds 4 s of video in 2.5 s of downloading, so the buffer gains **1.5 s** per segment: 4 → 5.5 → 7.0 → 8.5 s held when segment 4 lands at t = 7.9. |
| 4 | Into the tunnel | Segment 5 (720p) starts at 7.9: 2.1 s × 4 = 8.4 Mb before the tunnel, the last 1.6 Mb at 0.5 Mbps takes 3.2 s, landing at **13.2**. Measured 10 ÷ 5.3 = 1.89 Mbps × 0.8 = 1.51 → step down to **480p**. |
| 5 | The price | Segment 6 (480p, 4 Mb) takes 4 ÷ 0.5 = **8 s**, landing at 21.2. The buffer held 7.2 s at 13.2 and ran dry at 20.4: a **0.8 s stall**. The player drops to 240p for the rest of the tunnel and climbs back to 720p at t = 30.5. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Why not one big MP4?**
   - *definition:* A video's <Term def="How many bits one second of video takes, e.g. 5 Mbps for 1080p (indicative). To play without stopping, the network must deliver at least this many bits each second.">bitrate</Term> is how many bits one second of it takes. To play without stopping, your network must deliver at least that many bits each second. One file has one bitrate, so it is too big for slow links and wastefully small for big TVs.
   - *example:* A 10-minute 1080p file at 5 Mbps: 5 × 600 = 3,000 Mb = **375 MB**. On a 1.5 Mbps phone link each second of video takes 5 ÷ 1.5 = **3.3 s** to arrive, so it stops constantly; waiting for the whole file takes 3,000 ÷ 1.5 = 2,000 s ≈ **33 min**. A 240p copy (0.4 Mbps) would arrive 3.75× faster than it plays.
   - *gotcha:* Playing while downloading (progressive download) fixes the wait but not the mismatch: the file's bitrate is chosen once, at upload, by someone who doesn't know your network.

2. **Codecs and transcoding**
   - *definition:* A <Term def="The method that compresses video into bits and back, such as H.264 (plays almost everywhere) or AV1 (smaller files, slower to encode). Encoder and player must use the same one.">codec</Term> compresses video (H.264, HEVC, AV1). <Term def="Decoding an uploaded video and re-encoding it into new versions: different resolutions, bitrates or codecs. It runs once per upload, on background workers.">Transcoding</Term> decodes the original upload and re-encodes it into the versions players need. It is slow CPU work, so the upload request just adds a job, and background workers (F06) pick jobs from a queue (F14).
   - *example:* Toy worker: one 8-core machine encodes the 4-rung ladder at half real time, **2 worker-minutes per minute of video** (indicative). A 10-minute lecture: 10 × 2 = **20 worker-minutes**, once. 40 uploads of 10 minutes in an hour need 40 × 20 = 800 worker-min ÷ 60 = **13.3** busy workers.
   - *gotcha:* Transcoding is paid **once**; delivery is paid on **every view**. 1,000 views of that lecture at 720p move 1,000 × 187.5 MB = **187.5 GB**, while the encode was 20 worker-minutes. Newer codecs like AV1 cost more to encode but shrink every view's bytes, so they pay off only on popular videos.

3. **The bitrate ladder**
   - *definition:* A <Term def="The set of versions one video is transcoded into, each a 'rung' with its own resolution and bitrate, e.g. 240p 0.4, 480p 1, 720p 2.5 and 1080p 5 Mbps (indicative).">bitrate ladder</Term> is the set of versions (rungs, also called renditions) one video is transcoded into, from small and blurry to big and sharp. Each viewer's player picks a rung; the ladder means there is always one that fits.
   - *example:* Storage per video = sum of the ladder's bitrates × duration. Ours: 8.9 Mbps × 600 s = 5,340 Mb ÷ 8 = **667.5 MB** for a 10-minute video, 66.75 MB per minute. The 1080p rung alone is 375 MB: **56%** of it.
   - *gotcha:* Every rung multiplies storage and encode time for every video, watched or not. Pick rungs for your content and viewers: slides are readable at 720p, so a lecture site might drop 1080p and save 56% of ladder storage.

4. **Segments: short plain files**
   - *definition:* Each rung is cut into <Term def="A short piece of one rung, typically 2–6 s of video, stored as its own small file. Players download segments one at a time and can switch rung at every segment boundary.">segments</Term> of a few seconds, each its own small file. The player downloads segment after segment and can switch rung at every boundary. Segments are plain files in object storage, served by CDN edges like any image (F20).
   - *example:* 4 s segments: the 60 s clip is 15 segments per rung, 60 files; a 720p segment is 10 Mb = 1.25 MB. A 10-minute video is 150 per rung, **600 files**. With 2 s segments it would be 1,200 files.
   - *gotcha:* Shorter segments let the player react sooner (Play: the tunnel costs a 6.2 s stall with 6 s segments, none with 2 s) but mean more files and more requests, each with a round trip (F01). 2–6 s is the usual range (indicative).

5. **The manifest (HLS and DASH)**
   - *definition:* A <Term def="A small text file (an HLS playlist or a DASH MPD) that lists a video's rungs and, for each, the URLs of its segments in order. The player reads it first.">manifest</Term> is a small text file listing the rungs and, for each, its segments' URLs in order. HLS (Apple's format, `.m3u8` playlists) and DASH (an open standard, `.mpd`) are the two common formats; the idea is the same.
   - *example:* A master playlist names 4 rung playlists (`720p.m3u8` …); each rung playlist lists 15 lines like `seg_001.ts`, `seg_002.ts`, each 4.0 s. The whole thing is a few KB; the player fetches it once before segment 1.
   - *gotcha:* Video on demand (VOD) has a finished manifest; **live** streaming keeps adding lines as segments are encoded in real time, and players stay a few segments behind the newest: 3 × 4 s segments is already **12 s** behind the real event (indicative). Publish a manifest only once its segments exist, or players fetch files that aren't there.

6. **The playback buffer and rebuffering**
   - *definition:* The <Term def="Video the player has downloaded but not yet played, measured in seconds. Each segment that arrives adds its length; playing drains it 1 s per second.">playback buffer</Term> is video downloaded but not yet shown, in seconds. Three rules: each segment adds its length (4 s); downloading it takes size ÷ bandwidth; playing drains 1 s per second. If it hits zero, playback freezes: <Term def="A stall during playback because the buffer ran empty; the spinner shows until enough video arrives to resume.">rebuffering</Term>.
   - *example:* 1080p on a steady 4 Mbps link: each 20 Mb segment takes 20 ÷ 4 = **5 s** to bring 4 s of video, so the buffer loses **1 s** per segment. After segment 1 plays out, every later segment arrives 1 s late: **14 stalls of 1 s** over the clip. At 480p a segment takes 4 ÷ 4 = 1 s and the buffer gains 3 s each time.
   - *gotcha:* A stall needs only download time > segment length, *on average over the buffer you hold*. A full buffer hides a short dip; nothing hides a link that is slower than the bitrate for longer than the buffer lasts.

7. **Startup delay**
   - *definition:* <Term def="Time from pressing play to the first frame: how long it takes to download enough segments to reach the player's startup target.">Startup delay</Term> is the time from pressing play to the first frame: downloading the first segment(s) until the buffer reaches a startup target. The first segment's rung sets most of it.
   - *example:* 4 Mbps, 4 s segments, target 4 s: first segment at 1080p = 20 ÷ 4 = **5 s**; at 240p = 1.6 ÷ 4 = **0.4 s**. On a 1.5 Mbps link with 6 s segments, 1080p is 30 ÷ 1.5 = **20 s**, 240p is 2.4 ÷ 1.5 = **1.6 s**.
   - *gotcha:* A bigger startup target makes stalls less likely but every viewer waits longer: target 12 s on that 1.5 Mbps link at 1080p means **40 s** before anything plays. Most viewers who wait seconds leave (indicative), so start low and climb.

8. **Adaptive bitrate (ABR)**
   - *definition:* <Term def="The player chooses each next segment's rung from what it has measured, here the highest rung whose bitrate is at most 0.8 × the last segment's measured throughput, stepping down before the buffer runs dry.">Adaptive bitrate</Term> means the player picks each next segment's rung itself. Our toy rule: measure the last segment's throughput (size ÷ download time), multiply by a safety factor of **0.8**, and take the highest rung that fits.
   - *example:* Measured 4 Mbps → 0.8 × 4 = 3.2 → **720p** (2.5 ≤ 3.2 < 5). 1080p needs 5 ÷ 0.8 = **6.25 Mbps** measured. In the tunnel, measured 0.5 → 0.4 → **240p**, which arrives at exactly real time.
   - *gotcha:* It steers by the past: the segment that runs into a dip is still the big one (the tunnel's 720p segment took 5.3 s), so ABR shrinks stalls but can't promise zero. Real players also look at how full the buffer is; that is M12's ABR topic.

### Common Beginner Myths

- **Myth: "Higher quality is always a better experience."** 1080p on a steady 4 Mbps link means a 5 s start and 14 stalls in one minute; 720p on the same link starts in 0.4 s and never stops. Viewers forgive a softer picture far more than a spinner.
- **Myth: "Adaptive streaming means the video never stalls."** The player only learns about a dip from a segment that is already slow. In the tunnel, adaptive still stalls 0.8 s with 4 s segments and 6.2 s with 6 s segments.
- **Myth: "Streaming needs a special server pushing video to you."** For video on demand the player pulls ordinary files with plain HTTP `GET`s: a manifest, then segments, one after another. That's exactly why any CDN can serve them.
- **Myth: "Transcoding is the expensive part of a video site."** It runs once: 20 worker-minutes for a 10-minute lecture. Delivery runs per view: 1,000 views at 720p are 187.5 GB of traffic, every time someone watches.

---

## Tab 2: Play

### Concept: "Press play on a 60-second clip"

You pick the network, the player's rung rule, the segment length and how much video the player wants before it starts. The sandbox replays the whole clip, segment by segment, and shows when each download starts and ends, which rung it used, how the buffer rises and falls, and every stall.

The sandbox (plain divs + SVG) shows:
- **Bandwidth strip:** the chosen network's speed per second for t = 0 … 70 s (tunnel seconds `amber`).
- **Segment lane:** one block per segment on a time axis from download start to finish, coloured by rung (240p lightest … 1080p darkest, all `sky` shades) and labelled with its rung; a measured-throughput label under each.
- **Buffer line:** seconds of video held over time, with a dashed line at the startup target and at the 20 s buffer cap; any stretch at 0 after playback began is a `rose` band labelled `stalled (buffer empty)`; the startup wait is a `zinc` band labelled `starting`.
- **Ladder storage panel** (static, no control): the 4 rungs with MB for this 60 s clip and for a 10-minute video (below).
- **Metrics row** (6, below) and **Events** (one line per notable thing, saying what happened and why).

One idea: **each segment adds its length to the buffer and takes size ÷ bandwidth to arrive; when arrivals are slower than playback the buffer drains, and ABR trades picture quality for not running dry.**

### Fixed workload (stated in the sandbox description; all indicative)

- Clip: **60 s**. Ladder: 240p 0.4, 480p 1, 720p 2.5, 1080p 5 Mbps. Segment size (Mb) = bitrate × segment length.
- **Bandwidth tables** (Mbps, constant within each second `[k, k+1)`; the last value continues after t = 60 until the replay ends):

| Network | t in [0, 10) | t in [10, 30) | t ≥ 30 |
|---|---|---|---|
| Steady 4 Mbps | 4 | 4 | 4 |
| Train tunnel | 4 | **0.5** | 4 |
| Slow 3G-ish | 1.5 | 1.5 | 1.5 |

- Downloads go one at a time, no request overhead (no round trip, no manifest time). The manifest is assumed already fetched.
- Buffer cap: **20 s** (the player won't hold more than 20 s ahead).
- ABR safety factor **0.8**; an adaptive player's first segment is always 240p.

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Network | Segmented | `Steady 4 Mbps` / `Train tunnel` / `Slow 3G-ish` | `Steady 4 Mbps` | How fast segments arrive each second (the tunnel drops to 0.5 Mbps from 10 s to 30 s). |
| Player | Segmented | `Fixed 1080p` / `Fixed 480p` / `Adaptive` | `Adaptive` | Always one rung, or pick each segment's rung from the last download's speed. |
| Segment length | Segmented | `2 s` / `4 s` / `6 s` | `4 s` | Seconds of video per file; shorter means more files but faster reactions. |
| Startup buffer target | Slider | 2 to 12 s, step 2 | 4 s | Seconds of video the player wants before it starts, and again before it resumes after a stall. |

### Model (pure `simulate()`, no randomness)

Constants (all **indicative**):

```
CLIP_S     = 60
LADDER     = [{ name: '240p', mbps: 0.4 }, { name: '480p', mbps: 1 }, { name: '720p', mbps: 2.5 }, { name: '1080p', mbps: 5 }]
SAFETY     = 0.8
MAX_BUF_S  = 20
EPS        = 1e-9
WALL_CAP_S = 600     // guard; the worst reachable replay ends at 212 s
NETS = {
  steady: t => 4,
  tunnel: t => (t >= 10 && t < 30) ? 0.5 : 4,
  slow:   t => 1.5,
}                    // bw(t) uses floor(t); every value > 0
```

Derived inputs:

```
net    = one of 'steady' | 'tunnel' | 'slow'                     // anything else → 'steady'
mode   = one of 'fixed1080' | 'fixed480' | 'adaptive'            // anything else → 'adaptive'
segS   = [2, 4, 6] includes s ? s : 4
target = clamp(round(t / 2) × 2, 2, 12)
N      = CLIP_S / segS                                            // 30, 15 or 10 segments
```

**Replay rules (exact; event-driven, times in seconds, wall clock starts at 0 when play is pressed):**

```
state: clock = 0, have = 0 (video s downloaded), played = 0, playing = false,
       startup = null, stallS = 0, stalls = 0, lastThr = null

for i = 1 … N:
  1. Pick the rung.
     fixed1080 → 1080p;  fixed480 → 480p
     adaptive  → i == 1 ? 240p : highest rung with mbps ≤ SAFETY × lastThr + EPS (240p if none)
  2. Wait for room (buffer cap): if playing and (have − played) + segS > MAX_BUF_S,
     the download starts when the buffer has drained to MAX_BUF_S − segS.
     Otherwise it starts the moment the previous one finished (segment 1 at t = 0).
  3. Download: bits = mbps × segS; walk forward second by second,
     taking bw(floor(t)) × (time left in that second) until bits are delivered → finish time.
  4. Measure: lastThr = bits / (finish − start).
  5. Playback between events: while playing, played rises 1 s per second until the buffer
     (have − played) reaches 0. If it reaches 0 strictly before this segment's finish,
     playing = false, stalls += 1, and the stall starts at that moment.
     (Hitting 0 at exactly the finish instant is not a stall.)
  6. Arrival: have += segS.
  7. Start / resume: if not playing and (have − played) ≥ min(target, CLIP_S − played) − EPS:
     playing = true; the first time, startup = clock; otherwise stallS += clock − stallStart.
After the last segment, playback runs until played = CLIP_S.
```

So with 4 s segments a target of 2 or 4 s needs 1 segment and a target of 6 or 8 s needs 2. The startup wait is not counted as a stall.

**Outputs:**

```
startupS    = startup
stallCount  = stalls;  stallS
rebufferPct = stallS / (CLIP_S + stallS) × 100
avgMbps     = Σ (mbps_i × segS) / CLIP_S             // average bitrate watched
switches    = count of i ≥ 2 with rung_i ≠ rung_(i−1)
dataMB      = Σ (mbps_i × segS) / 8
```

**Ladder storage panel (static):** per rung, MB = mbps × seconds ÷ 8.

| Rung | 60 s clip | 10-minute video |
|---|---|---|
| 240p (0.4) | 3 MB | 30 MB |
| 480p (1) | 7.5 MB | 75 MB |
| 720p (2.5) | 18.75 MB | 187.5 MB |
| 1080p (5) | 37.5 MB | 375 MB |
| **Ladder total (8.9 Mbps)** | **66.75 MB** | **667.5 MB** |

Plus the caption: "Encode once: 2 worker-minutes per minute of video (indicative) → 2 worker-min for this clip, 20 for 10 minutes."

**Clamps and guards:**
- Every bandwidth value is > 0, so each download time and `bits / (finish − start)` are finite and positive. `segS ≥ 2` so `CLIP_S / segS` is a whole number of segments (30, 15, 10). `CLIP_S + stallS ≥ 60`, so `rebufferPct` is finite.
- Largest reachable values: Slow 3G-ish + Fixed 1080p + 6 s + target 12: 10 segments × 30 Mb ÷ 1.5 = 200 s of downloading, replay ends at **212 s**, `stallS` = **112 s**; Slow + Fixed 1080p + 4 s + target 4 gives the most stall time, **130.7 s**. `WALL_CAP_S = 600` is a guard only: if ever exceeded, stop and show `>600 s (saturated)` for stall time.
- Compare times with `EPS = 1e-9`; never test floats for equality. Every displayed number passes `finite()`. Formats: seconds with up to 2 decimals, trailing zeros dropped (`0.4 s`, `13.33 s`); Mbps 2 decimals (`2.36 Mbps`); MB up to 2 decimals (`17.7 MB`, `12.75 MB`); rebuffer ratio 1 decimal.
- **Saturation label:** while the buffer is 0 after playback has begun, the buffer line and the status read `stalled (buffer empty)`. If `stallS > CLIP_S`, the stall metric reads `{stalls} stalls · {stallS} s · longer than the clip itself (saturated)`.

### Metrics row (6)

| Metric | Value | Tone |
|---|---|---|
| Startup delay | `{startupS} s`; hint "first segment at {rung_1}: {bits} Mb ÷ {bw} Mbps" | ok ≤ 2 s, warn ≤ 5 s, bad above |
| Stalls | `0 · never ran dry` or `{stalls} stalls · {stallS} s` | ok 0, warn stallS ≤ 2 s, bad above |
| Rebuffer ratio | `{rebufferPct}% of watch time spent stalled`; hint "stall ÷ (60 + stall)" | ok 0, warn ≤ 2%, bad above |
| Average bitrate watched | `{avgMbps} Mbps` | neutral |
| Quality switches | `{switches}` | neutral |
| Data downloaded | `{dataMB} MB` | neutral |

### Presets (3)

Each sets all four controls.

| Name | Network | Player | Segment length | Startup target |
|---|---|---|---|---|
| Pinned to 1080p | Steady 4 Mbps | Fixed 1080p | 4 s | 4 s |
| Train tunnel | Train tunnel | Adaptive | 4 s | 4 s |
| Slow 3G-ish, big segments | Slow 3G-ish | Fixed 1080p | 6 s | 4 s |

**1. Pinned to 1080p**

Each segment is 20 Mb at 4 Mbps = 5 s and brings 4 s of video.

| Quantity | Arithmetic | Value |
|---|---|---|
| Startup delay | segment 1: 20 ÷ 4 | **5 s** |
| Stalls | segment k arrives at 5k; segment k−1 finished playing at 5(k−1) + 4 → each of segments 2–15 is 1 s late | **14 stalls · 14 s** (bad) |
| Rebuffer ratio | 14 ÷ 74 | **18.9%** |
| Average bitrate | all 1080p | **5.00 Mbps** |
| Quality switches | | **0** |
| Data downloaded | 15 × 20 Mb = 300 Mb ÷ 8 | **37.5 MB** |

Check: last segment lands at 75 s, plays 4 s → ends at 79 = 5 (startup) + 60 + 14.

**2. Train tunnel** (full replay; buffer shown just before → just after each arrival; playback starts at 0.4 s)

| # | Rung | Mb | Download start → finish | Measured Mbps | Next rung (0.8 × measured) | Buffer before → after |
|---|---|---|---|---|---|---|
| 1 | 240p | 1.6 | 0 → 0.4 | 4 | 3.2 → 720p | 0 → 4 (play starts) |
| 2 | 720p | 10 | 0.4 → 2.9 | 4 | 720p | 1.5 → 5.5 |
| 3 | 720p | 10 | 2.9 → 5.4 | 4 | 720p | 3.0 → 7.0 |
| 4 | 720p | 10 | 5.4 → 7.9 | 4 | 720p | 4.5 → 8.5 |
| 5 | 720p | 10 | 7.9 → 13.2 (8.4 Mb by t = 10, 1.6 Mb ÷ 0.5 = 3.2 s) | 10 ÷ 5.3 = 1.887 | 1.51 → 480p | 3.2 → 7.2 |
| 6 | 480p | 4 | 13.2 → 21.2 (4 ÷ 0.5 = 8 s) | 0.5 | 0.4 → 240p | empty at 20.4: **stall 0.8 s** → 4 (resume) |
| 7 | 240p | 1.6 | 21.2 → 24.4 | 0.5 | 240p | 0.8 → 4.8 |
| 8 | 240p | 1.6 | 24.4 → 27.6 | 0.5 | 240p | 1.6 → 5.6 |
| 9 | 240p | 1.6 | 27.6 → 30.1 (1.2 Mb by t = 30, 0.4 Mb ÷ 4 = 0.1 s) | 1.6 ÷ 2.5 = 0.64 | 0.512 → 240p | 3.1 → 7.1 |
| 10 | 240p | 1.6 | 30.1 → 30.5 | 4 | 720p | 6.7 → 10.7 |
| 11 | 720p | 10 | 30.5 → 33.0 | 4 | 720p | 8.2 → 12.2 |
| 12 | 720p | 10 | 33.0 → 35.5 | 4 | 720p | 9.7 → 13.7 |
| 13 | 720p | 10 | 35.5 → 38.0 | 4 | 720p | 11.2 → 15.2 |
| 14 | 720p | 10 | 38.0 → 40.5 | 4 | 720p | 12.7 → 16.7 |
| 15 | 720p | 10 | waits for the cap (16.7 + 4 > 20) until 41.2; 41.2 → 43.7 | 4 | – | 13.5 → 17.5 |

| Quantity | Arithmetic | Value |
|---|---|---|
| Startup delay | 1.6 ÷ 4 | **0.4 s** (ok) |
| Stalls | buffer 7.2 s at 13.2 runs out at 20.4; segment 6 lands at 21.2 | **1 stall · 0.8 s** (warn) |
| Rebuffer ratio | 0.8 ÷ 60.8 | **1.3%** (warn) |
| Average bitrate | 240p × 5 (8 Mb) + 480p × 1 (4 Mb) + 720p × 9 (90 Mb) = 102 Mb ÷ 60 | **1.70 Mbps** |
| Quality switches | 240→720, 720→480, 480→240, 240→720 | **4** |
| Data downloaded | 102 ÷ 8 | **12.75 MB** |

Check: playback ends at 43.7 + 17.5 = 61.2 = 0.4 + 60 + 0.8.

**3. Slow 3G-ish, big segments**

Each segment is 1080p × 6 s = 30 Mb at 1.5 Mbps = 20 s and brings 6 s of video.

| Quantity | Arithmetic | Value |
|---|---|---|
| Startup delay | 30 ÷ 1.5 | **20 s** (bad) |
| Stalls | segment k lands at 20k; segment k−1 finished playing 14 s earlier → segments 2–10 each cost 14 s | **9 stalls · 126 s · longer than the clip itself (saturated)** |
| Rebuffer ratio | 126 ÷ 186 | **67.7%** |
| Average bitrate | | **5.00 Mbps** |
| Quality switches | | **0** |
| Data downloaded | 10 × 30 = 300 Mb ÷ 8 | **37.5 MB** |

Check: last segment lands at 200 s, plays 6 s → 206 = 20 + 60 + 126.

Default state (no preset): Steady 4 Mbps, Adaptive, 4 s, target 4 → segment 1 240p in **0.4 s**, then 14 × 720p at 2.5 s each (buffer +1.5 s per segment; the 20 s cap delays the last downloads but changes no total) → startup **0.4 s**, **0 stalls**, rebuffer **0%**, avg (1.6 + 14 × 10) ÷ 60 = **2.36 Mbps**, **1** switch, 141.6 ÷ 8 = **17.7 MB**.

### Try This in 60 Seconds (3 missions)

1. Load **Pinned to 1080p**: **5 s** to start and **14 stalls** (14 s). Switch Player to `Adaptive`: **0.4 s**, **0 stalls**, **2.36 Mbps**, and **17.7 MB** instead of 37.5. Then `Fixed 480p`: **1 s**, 0 stalls, but only **1.00 Mbps** on a link that could carry 720p.
2. Load **Train tunnel**: **1 stall of 0.8 s**, 4 switches, 1.70 Mbps. Set Segment length to `2 s`: **0 stalls** and 1.68 Mbps, because the big segment caught by the tunnel is half as big. Set it to `6 s`: **1 stall of 6.2 s**. Now set Player to `Fixed 1080p` (4 s segments): **14 stalls, 31.5 s**.
3. Load **Slow 3G-ish, big segments**: **20 s** to start, **126 s** of stalls. Raise Startup buffer target to 12: **40 s** to start and still **4 stalls, 112 s**: a bigger buffer can't fix a link slower than the video. Switch Player to `Adaptive`: **5.6 s**, **0 stalls**, **0.94 Mbps**, **7.05 MB**. Set the target back to 4: **1.6 s**.

Arithmetic for the missions: (1) Adaptive = the default state. Fixed 480p: 4 Mb ÷ 4 = 1 s per segment, buffer +3 s each; 15 × 4 Mb = 60 Mb = 7.5 MB, 1.00 Mbps. (2) 2 s segments: target 4 needs 2 segments → 240p 0.8 Mb (0.2 s) + 720p 5 Mb (1.25 s) = startup **1.45 s**; segments 9 (720p, 8.95 → 11.6, measured 1.887) and 10 (480p, 11.6 → 15.6) land with ≥ 3.85 s still buffered; 240p segments of 0.8 Mb take 1.6 s for 2 s of video, so the buffer grows through the tunnel. Rungs: 240p × 11 (8.8 Mb), 480p × 1 (2 Mb), 720p × 18 (90 Mb) = 100.8 Mb → 1.68 Mbps, 12.6 MB, 4 switches. 6 s segments: segment 4 (720p, 15 Mb) starts at 8.1 with 10.5 s buffered; 7.6 Mb by t = 10, 7.4 Mb ÷ 0.5 = 14.8 s → lands at 24.8; buffer empty at 18.6 → stall 6.2 s; rungs 240p × 3, 480p × 1, 720p × 6 = 103.2 Mb → 1.72 Mbps, 12.9 MB, 4 switches. Fixed 1080p in the tunnel: 300 Mb; 40 Mb by t = 10, 10 Mb by t = 30, last 250 Mb ÷ 4 = 62.5 s → last segment lands at 92.5, ends 96.5 = 5 + 60 + 31.5; 14 stalls. (3) Target 12, 6 s segments, Fixed 1080p: 2 segments needed → start at 40; plays to 52; resume needs 2 more segments (lands at 80) → stalls of 28 s at 52, 92, 132, 172: 4 × 28 = 112; ends 212. Adaptive, target 12: 240p 2.4 Mb ÷ 1.5 = 1.6 s, then 0.8 × 1.5 = 1.2 → 480p, 6 Mb ÷ 1.5 = 4 s → start at 5.6 s; 480p segments arrive in 4 s per 6 s of video, so the buffer only grows. Rungs 240p × 1 + 480p × 9 = 2.4 + 54 = 56.4 Mb → 0.94 Mbps, 7.05 MB, 1 switch. Target 4: start at 1.6 s.

### Explain why (events, one line each)

- Fixed rung slower than the link can carry it (`mbps × segS / bw > segS` on average): "Each {rung} segment is {bits} Mb, which takes {dl} s at {bw} Mbps to bring {segS} s of video: the buffer loses {dl − segS} s per segment, so it runs dry again and again."
- Every stall: "Stalled at t = {t}: the buffer ran empty while segment {i} ({rung}, {bits} Mb) was still downloading at {bw} Mbps; resumed at {t2} when {target} s of video were held."
- Adaptive step down: "Segment {i} arrived at {thr} Mbps; 0.8 × {thr} = {cap} Mbps, so the next segment drops to {rung}, the highest rung that fits."
- Adaptive step up: "Segment {i} arrived at {thr} Mbps; 0.8 × {thr} = {cap} Mbps allows {rung}."
- Adaptive stall in the tunnel: "The player only learns about the tunnel from a segment that is already slow: segment {i} was picked before the speed dropped, and the buffer couldn't cover its {dl} s download."
- Startup above 2 s: "The first segment is {rung}: {bits} Mb ÷ {bw} Mbps = {s} s before anything plays. Starting at 240p would take {s240} s."
- Target ≥ 2 segments: "A {target} s target with {segS} s segments means {k} segments must arrive before play starts (and before every resume)."
- Buffer cap reached: "The buffer holds 20 s, so the player waits {w} s before downloading segment {i}: no point fetching video you may never watch."
- Adaptive never reaches 1080p on Steady: "Measured 4 Mbps × 0.8 = 3.2 Mbps: 1080p needs 6.25 Mbps measured, so 720p is the best safe rung."
- `stallS > CLIP_S`: "You spent {stallS} s waiting to watch 60 s of video: the link ({bw} Mbps) is slower than the rung ({mbps} Mbps), and no buffer size fixes that. Only a smaller rung does."
- No stalls: "Every segment arrived before the buffer ran out: download time stayed under the video it carried, on average over the buffer you held."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. Never serve one file to everyone: transcode once into a 3–5 rung ladder, cut it into 2–6 s segments, and let the player choose the rung per segment.
2. A rung plays smoothly only if its bitrate stays under what the network delivers; the buffer just buys time, so start low and step up.
3. Transcoding is paid once per upload, delivery on every view: size workers from upload minutes per hour, and put the segments on a CDN because egress is the bill that grows.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| HLS (Apple) and MPEG-DASH | The two common streaming formats: a manifest (`.m3u8` / `.mpd`) plus segment files over plain HTTP | Works with any web server or CDN; HLS plays natively on iPhones and Safari, DASH is an open standard | Two formats can mean two manifests; CMAF lets both share one set of segments (indicative) |
| FFmpeg (oss) | Command-line tool that decodes and encodes nearly every codec and can write HLS/DASH output | Building a ladder and segments yourself on your own background workers | You own everything around it: the job queue, retries, scaling the workers and checking the output |
| AWS Elemental MediaConvert (managed) | A transcoding service: submit a job pointing at an uploaded file, get a ladder and segments back in object storage | No encoding servers to run; pay per output minute | Pricing multiplies with resolution and codec, so a big ladder costs several times one rung (indicative); delivery is a separate CDN bill |
| Mux / Cloudflare Stream (managed) | Whole video platforms: upload API, transcoding, storage, CDN delivery and a player | A working video feature in an afternoon; priced per minute stored and delivered | Per-minute pricing gets expensive at large scale compared with running your own pipeline (indicative); less control over the ladder |
| hls.js / Video.js / Shaka Player (oss) | Browser players that read HLS or DASH manifests and run adaptive bitrate | Drop-in ABR, buffer management and quality menus | Default ABR settings (startup rung, buffer targets) matter a lot and are worth tuning on real networks |
| Netflix Open Connect (publicly described) | Netflix's own CDN: cache servers placed inside internet providers' networks, filled with popular titles overnight | Serving most bytes from very close to viewers, off peak-time links | Only makes sense at enormous scale; it is M12's topic, not something you install |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-12-video-streaming`

| Plain-English intuition | Mastery term |
|---|---|
| "Smaller cups when the hose weakens" | ABR policy: throughput-based vs buffer-based selection (BOLA), safety factors, rebuffer ratio as the QoE metric |
| "Encode each upload once, in the background" | Transcoding DAG on preemptible (spot) workers: chunked tasks, priority lane for a fast-start rung |
| "One ladder of cups for every video" | Per-title (and per-shot) encoding ladders on the quality-vs-bitrate convex hull |
| "Every rung costs storage for every video" | Rendition count × catalog size; lazy or just-in-time top rungs for the long tail |
| "Publish the playlist only when its files exist" | Write-once segment keys and atomic manifest publish, so retried tasks never mix encodes |
| "Segments are plain files a CDN serves" | Head/tail delivery: ISP-embedded caches with off-peak prefill, Zipf popularity, cost per 1,000 minutes delivered |

What changes at massive scale (`changes`, exactly 3):

1. Encoding one 2-hour film as one task would take hours and be lost whenever a cheap spot worker is reclaimed, so videos are cut into short chunks encoded in parallel, with a fast low rung published first.
2. Ladders are chosen per video (a cartoon needs fewer bits than sports) and top rungs are encoded only for videos that become popular, because rungs × catalog is the storage and encode bill.
3. Delivery dominates: the most popular videos are pre-placed in caches inside internet providers overnight, and player telemetry (startup time, rebuffer ratio, bitrate) is what teams tune ABR against.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f21-video-streaming-101-`)

**`f21-video-streaming-101-q1` (scenario).** CampusTube's player always plays 1080p (5 Mbps) "for the best picture". Students on the campus shuttle, where the network swings between 1 and 4 Mbps, complain the video keeps freezing. What is the best fix?
- A. Make the player adaptive: pick each segment's rung from the last segment's measured speed, with a safety margin. **(correct)**
- B. Buy a bigger origin server so segments are sent faster.
- C. Switch to 10-second segments so there are fewer requests.
- D. Transcode uploads faster with more background workers.
- *Hint:* Where is the bottleneck: the server, the encoder, or the student's link?
- *Explanation:* At 1–4 Mbps a 5 Mbps rung arrives slower than it plays, so the buffer drains whatever the server does; letting the player step down to 480p or 720p is the only thing that matches the link (A). A bigger server (B) can't make the shuttle's link faster. Longer segments (C) make it worse: each 1080p segment is 50 Mb, the player reacts to a dip even later, and startup grows to 12.5 s at 4 Mbps. Transcoding speed (D) only decides how soon after upload a video is ready; it has nothing to do with playback.

**`f21-video-streaming-101-q2` (scenario).** A viewer's player holds **6 s** of buffer and is playing 720p (2.5 Mbps) in 4 s segments. Their speed drops to a steady **2 Mbps** and the player keeps choosing 720p. What happens?
- A. Nothing: 2 Mbps is close enough to 2.5 Mbps.
- B. It stalls immediately, because 2 < 2.5.
- C. Each segment takes 10 ÷ 2 = 5 s to bring 4 s of video, so the buffer loses 1 s per segment and runs dry after about 6 segments (≈ 30 s), unless the player steps down. **(correct)**
- D. The buffer lasts forever because the player downloads ahead.
- *Hint:* Work out the download time of one 10 Mb segment and compare it with the 4 s it plays for.
- *Explanation:* 10 Mb ÷ 2 Mbps = 5 s per 4 s of video: −1 s of buffer per segment, so 6 s of buffer last 6 segments, 6 × 5 = 30 s (C). An ABR player would see 2 × 0.8 = 1.6 Mbps and drop to 480p, which takes 2 s per segment and refills the buffer. A ignores that any shortfall drains the buffer steadily. B forgets the 6 s already held: the buffer delays the stall, it doesn't prevent it. D is backwards: downloading "ahead" is impossible when each download is slower than playback.

**`f21-video-streaming-101-q3` (scenario).** Each upload is transcoded into a 4-rung ladder: 0.4 + 1 + 2.5 + 5 = 8.9 Mbps. How much storage do the segments of one **20-minute** video take?
- A. About 22 MB.
- B. 750 MB.
- C. About 1,335 MB. **(correct)**
- D. About 10,680 MB.
- *Hint:* Sum of bitrates × seconds gives megabits; then convert to bytes.
- *Explanation:* 8.9 Mbps × 1,200 s = 10,680 Mb ÷ 8 = **1,335 MB** (C), about 1.3 GB, before keeping the original upload. A uses 20 minutes as 20 seconds (8.9 × 20 ÷ 8 = 22.25). B counts only the 1080p rung (5 × 1,200 ÷ 8). D forgets that 8 bits make a byte (F08).

**`f21-video-streaming-101-q4` (scenario).** A player uses 6 s segments and starts every video at 1080p (5 Mbps). Viewers on 3 Mbps links wait about 10 s before anything plays. Which change cuts startup the most?
- A. Raise the startup buffer target from 6 s to 12 s.
- B. Start with the lowest rung, then let ABR step up after the first segment. **(correct)**
- C. Switch to 10 s segments.
- D. Add another CDN edge near the viewers.
- *Hint:* Startup is the first segment's size ÷ the viewer's bandwidth. Which option makes that first download smaller?
- *Explanation:* Startup = 30 Mb ÷ 3 Mbps = 10 s. A 240p first segment is 0.4 × 6 = 2.4 Mb ÷ 3 = **0.8 s**, and ABR then picks the best rung the link can sustain: 0.8 × 3 = 2.4 Mbps → 480p (720p would need 3.125 Mbps measured) (B). Only the first 6 s look worse, and 1080p was never sustainable on a 3 Mbps link anyway. A doubles the wait to 20 s. C makes the first segment 50 Mb: 16.7 s. D can shave a round trip (F01) off the request, but the 30 Mb still crawls through the viewer's own 3 Mbps link.

### Mini-design prompt (`defend`-style, id `f21-video-streaming-101-design`)

**Prompt.** "CampusTube" hosts recorded lectures for one university's **10,000** students today and plans for **1,000,000** students across 100 universities. Choose the ladder and segment length, size the transcode workers, estimate storage per year, and compute peak egress in exam week, explaining why a CDN carries it. Show the arithmetic, and compare the one-time transcode cost with what one popular lecture costs to deliver.

**Numbers (indicative).** 10,000 students: **40** lectures uploaded per teaching day, **50 min** each, **200** teaching days a year. At 1,000,000 students everything scales 100×. Lectures are uploaded during a 10-hour teaching day and should be ready within about an hour. Uploads arrive at 1080p, 5 Mbps, and the original is kept. Ladder: 240p 0.4, 480p 1, 720p 2.5, 1080p 5 Mbps. One worker encodes the ladder at 2 worker-minutes per minute of video; run workers at ≤ 70%. Exam-week peak: 20% of students watching at once, averaging 2.5 Mbps. One origin server can send about 10 Gbps; a CDN keeps 98% of segment requests off the origin (F12/F20 ideas).

**Walkthrough answer.**
1. **Why not one MP4.** Students watch on phones over campus Wi-Fi and on laptops at home; one 5 Mbps file stalls on anything slower. Use the 4-rung ladder with **4 s segments** and HLS (plays everywhere, including iPhones): a 50-min lecture is 750 segments per rung, 3,000 files. 2 s would double the files; 6 s would react slower to Wi-Fi dips.
2. **Storage per lecture.** Ladder 8.9 Mbps × 3,000 s = 26,700 Mb ÷ 8 = **3,337.5 MB**; original 5 × 3,000 ÷ 8 = **1,875 MB**; total **5,212.5 MB ≈ 5.2 GB**. Object storage keeps its own copies (F20), so no × 3 here. Dropping 1080p (slides read fine at 720p) would cut the ladder by 56%, to 1,462.5 MB.
3. **Storage per year.** 10,000 students: 40 × 200 = 8,000 lectures × 5.2125 GB = **41.7 TB/year**. 1,000,000 students: 800,000 lectures → **4.17 PB/year**, and it accumulates every year.
4. **Transcode workers.** 10,000: 40 × 50 = 2,000 video-min/day × 2 = 4,000 worker-min over 600 teaching minutes = 6.67 busy → ÷ 0.7 = 9.5 → **10 workers**. 1,000,000: 400,000 worker-min ÷ 600 = 666.7 → ÷ 0.7 = **953 workers**. Jobs go on a queue (F14) and workers retry failed jobs (F06). One worker needs 100 min for one lecture, so "ready within an hour" means splitting each lecture across several workers (named only: M12's chunked encoding).
5. **Peak egress.** 10,000: 20% = 2,000 viewers × 2.5 Mbps = **5 Gbps**. 1,000,000: 200,000 × 2.5 = **500 Gbps**: 50 origin servers at 10 Gbps just to send bytes. With the CDN keeping 98% off the origin, the origin sends 500 × 0.02 = **10 Gbps**, about one server's worth. Exam week makes this easy for a CDN: a whole course rewatches the same few lectures.
6. **Player settings.** Start at 240p (1.6 Mb ÷ 4 Mbps = 0.4 s on decent Wi-Fi), startup target 4 s, ABR with a 0.8 safety factor, buffer cap around 20–30 s.
7. **Once vs every view.** One lecture costs 100 worker-minutes to encode, once. If 300 students watch it fully at 2.5 Mbps: 2.5 × 3,000 ÷ 8 = 937.5 MB each, **281 GB** delivered. Delivery, not encoding, is the bill that grows with popularity, which is why the segments sit behind a CDN.

**Self-check rubric.**
- You explained why one file fails (bitrate vs the viewer's link) and picked a ladder and segment length with a reason.
- You computed storage per lecture from the sum of ladder bitrates × duration, converted bits to bytes, and scaled it per year.
- You sized transcode workers from video-minutes per hour × worker-minutes per video-minute, with headroom.
- You computed peak egress as concurrent viewers × average bitrate and showed what the CDN takes off the origin.
- You contrasted the one-time encode with per-view delivery using numbers.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Bitrate | How many bits one second of video takes, e.g. 5 Mbps for 1080p (indicative); to play without stopping, the network must deliver at least this many bits each second. |
| Codec | The method that compresses video into bits and back, such as H.264 (plays almost everywhere) or AV1 (smaller files, slower to encode); encoder and player must use the same one. |
| Transcoding | Decoding an uploaded video and re-encoding it into new versions (different resolutions, bitrates or codecs); it runs once per upload, on background workers. |
| Bitrate ladder | The set of versions one video is transcoded into, each a "rung" with its own resolution and bitrate, e.g. 240p 0.4, 480p 1, 720p 2.5 and 1080p 5 Mbps (indicative). |
| Segment | A short piece of one rung, typically 2–6 s of video, stored as its own small file; players download segments one at a time and can switch rung at every segment boundary. |
| Manifest | A small text file (an HLS playlist or a DASH MPD) that lists a video's rungs and, for each, the URLs of its segments in order; the player reads it first. |
| Playback buffer | Video the player has downloaded but not yet played, measured in seconds; each segment that arrives adds its length and playing drains it 1 s per second. |
| Rebuffering | A stall during playback because the buffer ran empty; the spinner shows until enough video arrives to resume. |
| Startup delay | Time from pressing play to the first frame: how long it takes to download enough segments to reach the player's startup target. |
| Adaptive bitrate (ABR) | The player chooses each next segment's rung from what it has measured, here the highest rung whose bitrate is at most 0.8 × the last segment's measured throughput, stepping down before the buffer runs dry. |

---

## Open questions

1. **F20 not yet written.** This spec references F20 for object storage and CDN edges ("segments are plain files served from CDN edges") and F12 for hit ratio, without re-teaching them. If F20's final wording differs (e.g. its hit-ratio toy numbers), the mini-design's 98% figure can be aligned by the builder.
2. **No request overhead.** Downloads have no round trip, manifest fetch or server time, so 240p startup is 0.4 s. Real players add at least one round trip per segment (F01), which favours longer segments; the segment-length card mentions it, the sandbox does not model it.
3. **One rule for start and resume.** The same startup target gates the first frame and every resume after a stall. Real players often resume on a smaller target; using one rule keeps it to one control and makes mission 3's "bigger buffer, fewer but longer stalls" visible.
4. **ABR is throughput-only on the last segment.** The adaptive player looks only at the previous segment's measured throughput × 0.8 and starts at 240p. Buffer-aware ABR (BOLA), throughput averaging and startup-rung heuristics are M12 depth.
5. **Bandwidth integrated per second, continuing after 60 s.** Downloads walk the per-second table, so a segment straddling the tunnel edge is split (segment 5: 8.4 Mb at 4 Mbps, 1.6 Mb at 0.5 Mbps). After t = 60 the last value continues. Buffer cap fixed at 20 s (not a control); it delays late downloads in the default and Train tunnel replays but changes no metric there.
6. **Toy constants.** The ladder (0.4 / 1 / 2.5 / 5 Mbps), 2 worker-minutes per video-minute, 0.8 safety factor, 10 Gbps per origin server, 98% CDN offload, 20% concurrency in exam week and the "≈ 12 s behind" live latency are indicative and chosen for hand arithmetic.
7. **Tool facts from memory.** HLS/DASH/CMAF relationships, MediaConvert's resolution/codec multipliers, Mux and Cloudflare Stream per-minute pricing, player libraries' ABR defaults and Open Connect's ISP-embedded overnight fill are indicative and were not checked against current sources (M12's spec verified some of them in Dec 2026).
8. **q4 quality after startup.** On a 3 Mbps link ABR settles at 480p, not 1080p; the explanation says 1080p was never sustainable there, so starting low costs nothing real.
9. **Cross-references.** F01 (round trip), F06 (background worker, retries), F08 (bits vs bytes, peak), F12 (hit ratio), F14 (job queue), F20 (object storage, CDN) are referenced, not re-taught. The analogy (bucket and garden hose) does not repeat F01–F20's; myths do not repeat earlier chapters'.
