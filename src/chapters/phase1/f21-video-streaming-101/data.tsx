import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Why nobody streams one big MP4: an upload is transcoded once into a ladder of qualities, cut into short segments listed in a manifest, and the player keeps a small buffer full, stepping quality down before the buffer runs dry.';

export const PREREQS: ReactNode[] = [
  'From F06: a background worker runs slow jobs after the user already has a reply; jobs wait in a jobs table or queue (F14) and can be retried.',
  'From F08: network speeds are in bits per second, file sizes in bytes, so a 4 Mbps link moves 4 ÷ 8 = 0.5 MB each second.',
  'From F20: object storage keeps plain files by name, and CDN edges near users serve copies of popular ones.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All bitrates, encode speeds, network speeds and buffer sizes in this chapter are {b('indicative')} toy constants, chosen so the arithmetic is easy to
    check by hand. Real ladders, encoders and networks vary widely.
  </>
);

export const TOY_CAPTION = 'Toy setup: a 60-second lecture clip on CampusTube, four rungs (bitrates are indicative).';

export const LADDER_ROWS: { rung: string; res: string; mbps: string; seg: string; mb: string }[] = [
  { rung: '1', res: '240p', mbps: '0.4 Mbps', seg: '1.6 Mb', mb: '0.2 MB' },
  { rung: '2', res: '480p', mbps: '1 Mbps', seg: '4 Mb', mb: '0.5 MB' },
  { rung: '3', res: '720p', mbps: '2.5 Mbps', seg: '10 Mb', mb: '1.25 MB' },
  { rung: '4', res: '1080p', mbps: '5 Mbps', seg: '20 Mb', mb: '2.5 MB' },
];

export const TOY_BULLETS: ReactNode[] = [
  <>
    Ladder total: 0.4 + 1 + 2.5 + 5 = {b('8.9 Mbps')}. With 4 s segments the clip is 60 ÷ 4 = {b('15 segments per rung')}, 60 files in all.
  </>,
  <>Mb = megabits, MB = megabytes; 8 bits per byte (F08). A &quot;rung&quot; is one quality level; &quot;resolution&quot; (240p, 1080p) is the picture size.</>,
];

export const ANALOGY: ReactNode =
  "You're watching a bucket with a small hole in the bottom drain at a steady rate (the video playing) while someone fills it with a garden hose whose pressure keeps changing (your network). When the hose weakens, you switch to smaller cups so each refill still arrives before the water runs low (lower quality). If the bucket runs dry, the show stops until the next cup comes (a rebuffer). The analogy breaks down on choice: a real player picks a smaller cup before it pours, guessing from how fast the last cup filled.";

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "One 1080p file for everyone fails twice. A phone on a 1.5 Mbps link can't keep up with a 5 Mbps video: each second of video takes 3.3 s to arrive. And downloading a 10-minute 375 MB file before playing means a 33-minute wait on that phone.",
  },
  {
    label: 'Fix',
    body: "Transcode each upload once, in the background, into a ladder of qualities, and cut each into 4-second segments listed in a manifest. The player fetches segments a few at a time, keeps a small buffer, and picks each next segment's quality from how fast the last one arrived. Segments are plain files a CDN serves (F20).",
  },
  {
    label: 'When not to use it',
    body: "A 10-second clip or a few internal training videos can be one small MP4 that browsers play while downloading. The pipeline only pays off when viewers' networks differ and videos run minutes long.",
  },
];

export const TRACE_TITLE =
  'Toy setup: the 60 s clip, 4 s segments, adaptive player, startup target 4 s. The network gives 4 Mbps, but from t = 10 s to t = 30 s the train is in a tunnel at 0.5 Mbps. (This is Play\'s "Train tunnel" preset.)';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Fetch the manifest',
    detail: (
      <>
        The player downloads a small text playlist: 4 rungs, 15 segments each. It knows nothing about your network yet, so segment 1 is the lowest rung:
        240p, 1.6 Mb &divide; 4 Mbps = {b('0.4 s')}. Video starts at t = 0.4 s.
      </>
    ),
  },
  {
    label: 'Measure, step up',
    detail: (
      <>
        Segment 1 arrived at 1.6 &divide; 0.4 = 4 Mbps. Safety factor 0.8 &times; 4 = 3.2 Mbps, so the highest rung that fits is {b('720p')} (2.5 Mbps).
        Each 720p segment is 10 Mb: 10 &divide; 4 = {b('2.5 s')}.
      </>
    ),
  },
  {
    label: 'Buffer grows',
    detail: (
      <>
        Each 720p segment adds 4 s of video in 2.5 s of downloading, so the buffer gains {b('1.5 s')} per segment: 4 &rarr; 5.5 &rarr; 7.0 &rarr; 8.5 s held
        when segment 4 lands at t = 7.9.
      </>
    ),
  },
  {
    label: 'Into the tunnel',
    detail: (
      <>
        Segment 5 (720p) starts at 7.9: 2.1 s &times; 4 = 8.4 Mb before the tunnel, the last 1.6 Mb at 0.5 Mbps takes 3.2 s, landing at {b('13.2')}.
        Measured 10 &divide; 5.3 = 1.89 Mbps &times; 0.8 = 1.51 &rarr; step down to {b('480p')}.
      </>
    ),
  },
  {
    label: 'The price',
    detail: (
      <>
        Segment 6 (480p, 4 Mb) takes 4 &divide; 0.5 = {b('8 s')}, landing at 21.2. The buffer held 7.2 s at 13.2 and ran dry at 20.4: a {b('0.8 s stall')}.
        The player drops to 240p for the rest of the tunnel and climbs back to 720p at t = 30.5.
      </>
    ),
  },
];

/** Term definitions for the 10 glossary terms. */
const DEFS = {
  bitrate:
    'How many bits one second of video takes, e.g. 5 Mbps for 1080p (indicative). To play without stopping, the network must deliver at least this many bits each second.',
  codec:
    'The method that compresses video into bits and back, such as H.264 (plays almost everywhere) or AV1 (smaller files, slower to encode). Encoder and player must use the same one.',
  transcoding:
    'Decoding an uploaded video and re-encoding it into new versions: different resolutions, bitrates or codecs. It runs once per upload, on background workers.',
  ladder:
    "The set of versions one video is transcoded into, each a 'rung' with its own resolution and bitrate, e.g. 240p 0.4, 480p 1, 720p 2.5 and 1080p 5 Mbps (indicative).",
  segment:
    'A short piece of one rung, typically 2–6 s of video, stored as its own small file. Players download segments one at a time and can switch rung at every segment boundary.',
  manifest:
    "A small text file (an HLS playlist or a DASH MPD) that lists a video's rungs and, for each, the URLs of its segments in order. The player reads it first.",
  buffer:
    'Video the player has downloaded but not yet played, measured in seconds. Each segment that arrives adds its length; playing drains it 1 s per second.',
  rebuffering: 'A stall during playback because the buffer ran empty; the spinner shows until enough video arrives to resume.',
  startup: 'Time from pressing play to the first frame: how long it takes to download enough segments to reach the player\'s startup target.',
  abr: "The player chooses each next segment's rung from what it has measured, here the highest rung whose bitrate is at most 0.8 × the last segment's measured throughput, stepping down before the buffer runs dry.",
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Why not one big MP4?',
    definition: (
      <>
        A video&apos;s <T k="bitrate">bitrate</T> is how many bits one second of it takes. To play without stopping, your network must deliver at least that
        many bits each second. One file has one bitrate, so it is too big for slow links and wastefully small for big TVs.
      </>
    ),
    example: (
      <>
        A 10-minute 1080p file at 5 Mbps: 5 &times; 600 = 3,000 Mb = {b('375 MB')}. On a 1.5 Mbps phone link each second of video takes 5 &divide; 1.5 ={' '}
        {b('3.3 s')} to arrive, so it stops constantly; waiting for the whole file takes 3,000 &divide; 1.5 = 2,000 s &asymp; {b('33 min')}. A 240p copy
        (0.4 Mbps) would arrive 3.75&times; faster than it plays.
      </>
    ),
    gotcha:
      "Playing while downloading (progressive download) fixes the wait but not the mismatch: the file's bitrate is chosen once, at upload, by someone who doesn't know your network.",
  },
  {
    title: '2. Codecs and transcoding',
    definition: (
      <>
        A <T k="codec">codec</T> compresses video (H.264, HEVC, AV1). <T k="transcoding">Transcoding</T> decodes the original upload and re-encodes it into
        the versions players need. It is slow CPU work, so the upload request just adds a job, and background workers (F06) pick jobs from a queue (F14).
      </>
    ),
    example: (
      <>
        Toy worker: one 8-core machine encodes the 4-rung ladder at half real time, {b('2 worker-minutes per minute of video')} (indicative). A 10-minute
        lecture: 10 &times; 2 = {b('20 worker-minutes')}, once. 40 uploads of 10 minutes in an hour need 40 &times; 20 = 800 worker-min &divide; 60 ={' '}
        {b('13.3')} busy workers.
      </>
    ),
    gotcha: (
      <>
        Transcoding is paid {b('once')}; delivery is paid on {b('every view')}. 1,000 views of that lecture at 720p move 1,000 &times; 187.5 MB ={' '}
        {b('187.5 GB')}, while the encode was 20 worker-minutes. Newer codecs like AV1 cost more to encode but shrink every view&apos;s bytes, so they pay
        off only on popular videos.
      </>
    ),
  },
  {
    title: '3. The bitrate ladder',
    definition: (
      <>
        A <T k="ladder">bitrate ladder</T> is the set of versions (rungs, also called renditions) one video is transcoded into, from small and blurry to
        big and sharp. Each viewer&apos;s player picks a rung; the ladder means there is always one that fits.
      </>
    ),
    example: (
      <>
        Storage per video = sum of the ladder&apos;s bitrates &times; duration. Ours: 8.9 Mbps &times; 600 s = 5,340 Mb &divide; 8 = {b('667.5 MB')} for a
        10-minute video, 66.75 MB per minute. The 1080p rung alone is 375 MB: {b('56%')} of it.
      </>
    ),
    gotcha:
      'Every rung multiplies storage and encode time for every video, watched or not. Pick rungs for your content and viewers: slides are readable at 720p, so a lecture site might drop 1080p and save 56% of ladder storage.',
  },
  {
    title: '4. Segments: short plain files',
    definition: (
      <>
        Each rung is cut into <T k="segment">segments</T> of a few seconds, each its own small file. The player downloads segment after segment and can
        switch rung at every boundary. Segments are plain files in object storage, served by CDN edges like any image (F20).
      </>
    ),
    example: (
      <>
        4 s segments: the 60 s clip is 15 segments per rung, 60 files; a 720p segment is 10 Mb = 1.25 MB. A 10-minute video is 150 per rung,{' '}
        {b('600 files')}. With 2 s segments it would be 1,200 files.
      </>
    ),
    gotcha:
      'Shorter segments let the player react sooner (Play: the tunnel costs a 6.2 s stall with 6 s segments, none with 2 s) but mean more files and more requests, each with a round trip (F01). 2–6 s is the usual range (indicative).',
  },
  {
    title: '5. The manifest (HLS and DASH)',
    definition: (
      <>
        A <T k="manifest">manifest</T> is a small text file listing the rungs and, for each, its segments&apos; URLs in order. HLS (Apple&apos;s format,{' '}
        {code('.m3u8')} playlists) and DASH (an open standard, {code('.mpd')}) are the two common formats; the idea is the same.
      </>
    ),
    example: (
      <>
        A master playlist names 4 rung playlists ({code('720p.m3u8')} &hellip;); each rung playlist lists 15 lines like {code('seg_001.ts')},{' '}
        {code('seg_002.ts')}, each 4.0 s. The whole thing is a few KB; the player fetches it once before segment 1.
      </>
    ),
    gotcha: (
      <>
        Video on demand (VOD) has a finished manifest; {b('live')} streaming keeps adding lines as segments are encoded in real time, and players stay a few
        segments behind the newest: 3 &times; 4 s segments is already {b('12 s')} behind the real event (indicative). Publish a manifest only once its
        segments exist, or players fetch files that aren&apos;t there.
      </>
    ),
  },
  {
    title: '6. The playback buffer and rebuffering',
    definition: (
      <>
        The <T k="buffer">playback buffer</T> is video downloaded but not yet shown, in seconds. Three rules: each segment adds its length (4 s); downloading
        it takes size &divide; bandwidth; playing drains 1 s per second. If it hits zero, playback freezes: <T k="rebuffering">rebuffering</T>.
      </>
    ),
    example: (
      <>
        1080p on a steady 4 Mbps link: each 20 Mb segment takes 20 &divide; 4 = {b('5 s')} to bring 4 s of video, so the buffer loses {b('1 s')} per
        segment. After segment 1 plays out, every later segment arrives 1 s late: {b('14 stalls of 1 s')} over the clip. At 480p a segment takes 4 &divide;
        4 = 1 s and the buffer gains 3 s each time.
      </>
    ),
    gotcha:
      'A stall needs only download time > segment length, on average over the buffer you hold. A full buffer hides a short dip; nothing hides a link that is slower than the bitrate for longer than the buffer lasts.',
  },
  {
    title: '7. Startup delay',
    definition: (
      <>
        <T k="startup">Startup delay</T> is the time from pressing play to the first frame: downloading the first segment(s) until the buffer reaches a
        startup target. The first segment&apos;s rung sets most of it.
      </>
    ),
    example: (
      <>
        4 Mbps, 4 s segments, target 4 s: first segment at 1080p = 20 &divide; 4 = {b('5 s')}; at 240p = 1.6 &divide; 4 = {b('0.4 s')}. On a 1.5 Mbps link
        with 6 s segments, 1080p is 30 &divide; 1.5 = {b('20 s')}, 240p is 2.4 &divide; 1.5 = {b('1.6 s')}.
      </>
    ),
    gotcha: (
      <>
        A bigger startup target makes stalls less likely but every viewer waits longer: target 12 s on that 1.5 Mbps link at 1080p means {b('40 s')} before
        anything plays. Most viewers who wait seconds leave (indicative), so start low and climb.
      </>
    ),
  },
  {
    title: '8. Adaptive bitrate (ABR)',
    definition: (
      <>
        <T k="abr">Adaptive bitrate</T> means the player picks each next segment&apos;s rung itself. Our toy rule: measure the last segment&apos;s throughput
        (size &divide; download time), multiply by a safety factor of {b('0.8')}, and take the highest rung that fits.
      </>
    ),
    example: (
      <>
        Measured 4 Mbps &rarr; 0.8 &times; 4 = 3.2 &rarr; {b('720p')} (2.5 &le; 3.2 &lt; 5). 1080p needs 5 &divide; 0.8 = {b('6.25 Mbps')} measured. In the
        tunnel, measured 0.5 &rarr; 0.4 &rarr; {b('240p')}, which arrives at exactly real time.
      </>
    ),
    gotcha:
      "It steers by the past: the segment that runs into a dip is still the big one (the tunnel's 720p segment took 5.3 s), so ABR shrinks stalls but can't promise zero. Real players also look at how full the buffer is; that is M12's ABR topic.",
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Higher quality is always a better experience.',
    truth: (
      <>
        1080p on a steady 4 Mbps link means a {b('5 s')} start and {b('14 stalls')} in one minute; 720p on the same link starts in 0.4 s and never stops.
        Viewers forgive a softer picture far more than a spinner.
      </>
    ),
  },
  {
    myth: 'Adaptive streaming means the video never stalls.',
    truth: (
      <>
        The player only learns about a dip from a segment that is already slow. In the tunnel, adaptive still stalls {b('0.8 s')} with 4 s segments and{' '}
        {b('6.2 s')} with 6 s segments.
      </>
    ),
  },
  {
    myth: 'Streaming needs a special server pushing video to you.',
    truth: (
      <>
        For video on demand the player pulls ordinary files with plain HTTP {code('GET')}s: a manifest, then segments, one after another. That&apos;s
        exactly why any CDN can serve them.
      </>
    ),
  },
  {
    myth: 'Transcoding is the expensive part of a video site.',
    truth: (
      <>
        It runs once: {b('20 worker-minutes')} for a 10-minute lecture. Delivery runs per view: 1,000 views at 720p are {b('187.5 GB')} of traffic, every
        time someone watches.
      </>
    ),
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT =
  'You pick the network, the player\'s rung rule, the segment length and how much video the player wants before it starts. The sandbox replays the whole clip, segment by segment, and shows when each download starts and ends, which rung it used, how the buffer rises and falls, and every stall.';

export const IDEA =
  'each segment adds its length to the buffer and takes size ÷ bandwidth to arrive; when arrivals are slower than playback the buffer drains, and ABR trades picture quality for not running dry.';

export const WORKLOAD: string[] = [
  'Clip: 60 s. Ladder: 240p 0.4, 480p 1, 720p 2.5, 1080p 5 Mbps. Segment size (Mb) = bitrate × segment length.',
  'Bandwidth per second: Steady 4 Mbps always; Train tunnel 4 Mbps except 0.5 Mbps from t = 10 s to t = 30 s; Slow 3G-ish 1.5 Mbps always. After t = 60 the last value continues.',
  'Downloads go one at a time, with no request overhead (no round trip, no manifest time). The manifest is assumed already fetched.',
  'Buffer cap: 20 s (the player will not hold more than 20 s ahead).',
  'ABR safety factor 0.8; an adaptive player\'s first segment is always 240p.',
];

export const WORKLOAD_NOTE = 'All figures are indicative toy constants.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Pinned to 1080p', input: { net: 'steady', mode: 'fixed1080', segS: 4, target: 4 } },
  { name: 'Train tunnel', input: { net: 'tunnel', mode: 'adaptive', segS: 4, target: 4 } },
  { name: 'Slow 3G-ish, big segments', input: { net: 'slow', mode: 'fixed1080', segS: 6, target: 4 } },
];

export const STORAGE_ROWS: { rung: string; clip: string; ten: string; total?: boolean }[] = [
  { rung: '240p (0.4)', clip: '3 MB', ten: '30 MB' },
  { rung: '480p (1)', clip: '7.5 MB', ten: '75 MB' },
  { rung: '720p (2.5)', clip: '18.75 MB', ten: '187.5 MB' },
  { rung: '1080p (5)', clip: '37.5 MB', ten: '375 MB' },
  { rung: 'Ladder total (8.9 Mbps)', clip: '66.75 MB', ten: '667.5 MB', total: true },
];

export const STORAGE_CAPTION =
  'Encode once: 2 worker-minutes per minute of video (indicative) → 2 worker-min for this clip, 20 for 10 minutes.';

export const PRESET_TABLES: { name: string; intro: string; rows: [string, string, string][]; check: string }[] = [
  {
    name: 'Pinned to 1080p (Steady 4 Mbps / Fixed 1080p / 4 s / target 4 s)',
    intro: 'Each segment is 20 Mb at 4 Mbps = 5 s and brings 4 s of video.',
    rows: [
      ['Startup delay', 'segment 1: 20 ÷ 4', '5 s'],
      ['Stalls', 'segment k arrives at 5k; segment k−1 finished playing at 5(k−1) + 4 → each of segments 2–15 is 1 s late', '14 stalls · 14 s (bad)'],
      ['Rebuffer ratio', '14 ÷ 74', '18.9%'],
      ['Average bitrate', 'all 1080p', '5.00 Mbps'],
      ['Quality switches', '', '0'],
      ['Data downloaded', '15 × 20 Mb = 300 Mb ÷ 8', '37.5 MB'],
    ],
    check: 'Check: last segment lands at 75 s, plays 4 s → ends at 79 = 5 (startup) + 60 + 14.',
  },
  {
    name: 'Train tunnel (Tunnel / Adaptive / 4 s / target 4 s)',
    intro: 'Full per-segment replay: see the table after these three.',
    rows: [
      ['Startup delay', '1.6 ÷ 4', '0.4 s (ok)'],
      ['Stalls', 'buffer 7.2 s at 13.2 runs out at 20.4; segment 6 lands at 21.2', '1 stall · 0.8 s (warn)'],
      ['Rebuffer ratio', '0.8 ÷ 60.8', '1.3% (warn)'],
      ['Average bitrate', '240p × 5 (8 Mb) + 480p × 1 (4 Mb) + 720p × 9 (90 Mb) = 102 Mb ÷ 60', '1.70 Mbps'],
      ['Quality switches', '240→720, 720→480, 480→240, 240→720', '4'],
      ['Data downloaded', '102 ÷ 8', '12.75 MB'],
    ],
    check: 'Check: playback ends at 43.7 + 17.5 = 61.2 = 0.4 + 60 + 0.8.',
  },
  {
    name: 'Slow 3G-ish, big segments (Slow / Fixed 1080p / 6 s / target 4 s)',
    intro: 'Each segment is 1080p × 6 s = 30 Mb at 1.5 Mbps = 20 s and brings 6 s of video.',
    rows: [
      ['Startup delay', '30 ÷ 1.5', '20 s (bad)'],
      ['Stalls', 'segment k lands at 20k; segment k−1 finished playing 14 s earlier → segments 2–10 each cost 14 s', '9 stalls · 126 s · longer than the clip itself (saturated)'],
      ['Rebuffer ratio', '126 ÷ 186', '67.7%'],
      ['Average bitrate', '', '5.00 Mbps'],
      ['Quality switches', '', '0'],
      ['Data downloaded', '10 × 30 = 300 Mb ÷ 8', '37.5 MB'],
    ],
    check: 'Check: last segment lands at 200 s, plays 6 s → 206 = 20 + 60 + 126.',
  },
];

/** Spec replay table for the Train tunnel preset (hand-worked, row for row). */
export const TUNNEL_REPLAY: { n: string; rung: string; mb: string; span: string; thr: string; next: string; buf: string }[] = [
  { n: '1', rung: '240p', mb: '1.6', span: '0 → 0.4', thr: '4', next: '3.2 → 720p', buf: '0 → 4 (play starts)' },
  { n: '2', rung: '720p', mb: '10', span: '0.4 → 2.9', thr: '4', next: '720p', buf: '1.5 → 5.5' },
  { n: '3', rung: '720p', mb: '10', span: '2.9 → 5.4', thr: '4', next: '720p', buf: '3.0 → 7.0' },
  { n: '4', rung: '720p', mb: '10', span: '5.4 → 7.9', thr: '4', next: '720p', buf: '4.5 → 8.5' },
  { n: '5', rung: '720p', mb: '10', span: '7.9 → 13.2 (8.4 Mb by t = 10, 1.6 Mb ÷ 0.5 = 3.2 s)', thr: '10 ÷ 5.3 = 1.887', next: '1.51 → 480p', buf: '3.2 → 7.2' },
  { n: '6', rung: '480p', mb: '4', span: '13.2 → 21.2 (4 ÷ 0.5 = 8 s)', thr: '0.5', next: '0.4 → 240p', buf: 'empty at 20.4: stall 0.8 s → 4 (resume)' },
  { n: '7', rung: '240p', mb: '1.6', span: '21.2 → 24.4', thr: '0.5', next: '240p', buf: '0.8 → 4.8' },
  { n: '8', rung: '240p', mb: '1.6', span: '24.4 → 27.6', thr: '0.5', next: '240p', buf: '1.6 → 5.6' },
  { n: '9', rung: '240p', mb: '1.6', span: '27.6 → 30.1 (1.2 Mb by t = 30, 0.4 Mb ÷ 4 = 0.1 s)', thr: '1.6 ÷ 2.5 = 0.64', next: '0.512 → 240p', buf: '3.1 → 7.1' },
  { n: '10', rung: '240p', mb: '1.6', span: '30.1 → 30.5', thr: '4', next: '720p', buf: '6.7 → 10.7' },
  { n: '11', rung: '720p', mb: '10', span: '30.5 → 33.0', thr: '4', next: '720p', buf: '8.2 → 12.2' },
  { n: '12', rung: '720p', mb: '10', span: '33.0 → 35.5', thr: '4', next: '720p', buf: '9.7 → 13.7' },
  { n: '13', rung: '720p', mb: '10', span: '35.5 → 38.0', thr: '4', next: '720p', buf: '11.2 → 15.2' },
  { n: '14', rung: '720p', mb: '10', span: '38.0 → 40.5', thr: '4', next: '720p', buf: '12.7 → 16.7' },
  { n: '15', rung: '720p', mb: '10', span: 'waits for the cap (16.7 + 4 > 20) until 41.2; 41.2 → 43.7', thr: '4', next: '–', buf: '13.5 → 17.5' },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Steady 4 Mbps, Adaptive, 4 s, target 4 → segment 1 240p in 0.4 s, then 14 × 720p at 2.5 s each (buffer +1.5 s per segment; the 20 s cap delays the last downloads but changes no total) → startup 0.4 s, 0 stalls, rebuffer 0%, avg (1.6 + 14 × 10) ÷ 60 = 2.36 Mbps, 1 switch, 141.6 ÷ 8 = 17.7 MB.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Pinned to 1080p')}: {b('5 s')} to start and {b('14 stalls')} (14 s). Switch Player to <em>Adaptive</em>: {b('0.4 s')}, {b('0 stalls')},{' '}
    {b('2.36 Mbps')}, and {b('17.7 MB')} instead of 37.5. Then <em>Fixed 480p</em>: {b('1 s')}, 0 stalls, but only {b('1.00 Mbps')} on a link that could
    carry 720p.
  </>,
  <>
    Load {b('Train tunnel')}: {b('1 stall of 0.8 s')}, 4 switches, 1.70 Mbps. Set Segment length to <em>2 s</em>: {b('0 stalls')} and 1.68 Mbps, because
    the big segment caught by the tunnel is half as big. Set it to <em>6 s</em>: {b('1 stall of 6.2 s')}. Now set Player to <em>Fixed 1080p</em> (4 s
    segments): {b('14 stalls, 31.5 s')}.
  </>,
  <>
    Load {b('Slow 3G-ish, big segments')}: {b('20 s')} to start, {b('126 s')} of stalls. Raise Startup buffer target to 12: {b('40 s')} to start and still{' '}
    {b('4 stalls, 112 s')}: a bigger buffer can&apos;t fix a link slower than the video. Switch Player to <em>Adaptive</em>: {b('5.6 s')}, {b('0 stalls')},{' '}
    {b('0.94 Mbps')}, {b('7.05 MB')}. Set the target back to 4: {b('1.6 s')}.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) Adaptive = the default state. Fixed 480p: 4 Mb ÷ 4 = 1 s per segment, buffer +3 s each; 15 × 4 Mb = 60 Mb = 7.5 MB, 1.00 Mbps. (2) 2 s segments: target 4 needs 2 segments → 240p 0.8 Mb (0.2 s) + 720p 5 Mb (1.25 s) = startup 1.45 s; segments 9 (720p, 8.95 → 11.6, measured 1.887) and 10 (480p, 11.6 → 15.6) land with ≥ 3.85 s still buffered; 240p segments of 0.8 Mb take 1.6 s for 2 s of video, so the buffer grows through the tunnel. Rungs: 240p × 11 (8.8 Mb), 480p × 1 (2 Mb), 720p × 18 (90 Mb) = 100.8 Mb → 1.68 Mbps, 12.6 MB, 4 switches. 6 s segments: segment 4 (720p, 15 Mb) starts at 8.1 with 10.5 s buffered; 7.6 Mb by t = 10, 7.4 Mb ÷ 0.5 = 14.8 s → lands at 24.8; buffer empty at 18.6 → stall 6.2 s; rungs 240p × 3, 480p × 1, 720p × 6 = 103.2 Mb → 1.72 Mbps, 12.9 MB, 4 switches. Fixed 1080p in the tunnel: 300 Mb; 40 Mb by t = 10, 10 Mb by t = 30, last 250 Mb ÷ 4 = 62.5 s → last segment lands at 92.5, ends 96.5 = 5 + 60 + 31.5; 14 stalls. (3) Target 12, 6 s segments, Fixed 1080p: 2 segments needed → start at 40; plays to 52; resume needs 2 more segments (lands at 80) → stalls of 28 s at 52, 92, 132, 172: 4 × 28 = 112; ends 212. Adaptive, target 12: 240p 2.4 Mb ÷ 1.5 = 1.6 s, then 0.8 × 1.5 = 1.2 → 480p, 6 Mb ÷ 1.5 = 4 s → start at 5.6 s; 480p segments arrive in 4 s per 6 s of video, so the buffer only grows. Rungs 240p × 1 + 480p × 9 = 2.4 + 54 = 56.4 Mb → 0.94 Mbps, 7.05 MB, 1 switch. Target 4: start at 1.6 s.';

// ---------------------------------------------------------------- Compare & Bridge

export const RULE_OF_THUMB: ReactNode[] = [
  'Never serve one file to everyone: transcode once into a 3–5 rung ladder, cut it into 2–6 s segments, and let the player choose the rung per segment.',
  'A rung plays smoothly only if its bitrate stays under what the network delivers; the buffer just buys time, so start low and step up.',
  'Transcoding is paid once per upload, delivery on every view: size workers from upload minutes per hour, and put the segments on a CDN because egress is the bill that grows.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'HLS (Apple) and MPEG-DASH',
    kind: <>The two common streaming formats: a manifest ({code('.m3u8')} / {code('.mpd')}) plus segment files over plain HTTP</>,
    good: 'Works with any web server or CDN; HLS plays natively on iPhones and Safari, DASH is an open standard',
    watch: 'Two formats can mean two manifests; CMAF lets both share one set of segments (indicative)',
  },
  {
    tool: 'FFmpeg (oss)',
    kind: 'Command-line tool that decodes and encodes nearly every codec and can write HLS/DASH output',
    good: 'Building a ladder and segments yourself on your own background workers',
    watch: 'You own everything around it: the job queue, retries, scaling the workers and checking the output',
  },
  {
    tool: 'AWS Elemental MediaConvert (managed)',
    kind: 'A transcoding service: submit a job pointing at an uploaded file, get a ladder and segments back in object storage',
    good: 'No encoding servers to run; pay per output minute',
    watch: 'Pricing multiplies with resolution and codec, so a big ladder costs several times one rung (indicative); delivery is a separate CDN bill',
  },
  {
    tool: 'Mux / Cloudflare Stream (managed)',
    kind: 'Whole video platforms: upload API, transcoding, storage, CDN delivery and a player',
    good: 'A working video feature in an afternoon; priced per minute stored and delivered',
    watch: 'Per-minute pricing gets expensive at large scale compared with running your own pipeline (indicative); less control over the ladder',
  },
  {
    tool: 'hls.js / Video.js / Shaka Player (oss)',
    kind: 'Browser players that read HLS or DASH manifests and run adaptive bitrate',
    good: 'Drop-in ABR, buffer management and quality menus',
    watch: 'Default ABR settings (startup rung, buffer targets) matter a lot and are worth tuning on real networks',
  },
  {
    tool: 'Netflix Open Connect (publicly described)',
    kind: "Netflix's own CDN: cache servers placed inside internet providers' networks, filled with popular titles overnight",
    good: 'Serving most bytes from very close to viewers, off peak-time links',
    watch: "Only makes sense at enormous scale; it is M12's topic, not something you install",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-12-video-streaming',
  translations: [
    { intuition: 'Smaller cups when the hose weakens', mastery: 'ABR policy: throughput-based vs buffer-based selection (BOLA), safety factors, rebuffer ratio as the QoE metric' },
    { intuition: 'Encode each upload once, in the background', mastery: 'Transcoding DAG on preemptible (spot) workers: chunked tasks, priority lane for a fast-start rung' },
    { intuition: 'One ladder of cups for every video', mastery: 'Per-title (and per-shot) encoding ladders on the quality-vs-bitrate convex hull' },
    { intuition: 'Every rung costs storage for every video', mastery: 'Rendition count × catalog size; lazy or just-in-time top rungs for the long tail' },
    { intuition: 'Publish the playlist only when its files exist', mastery: 'Write-once segment keys and atomic manifest publish, so retried tasks never mix encodes' },
    { intuition: 'Segments are plain files a CDN serves', mastery: 'Head/tail delivery: ISP-embedded caches with off-peak prefill, Zipf popularity, cost per 1,000 minutes delivered' },
  ],
  changes: [
    'Encoding one 2-hour film as one task would take hours and be lost whenever a cheap spot worker is reclaimed, so videos are cut into short chunks encoded in parallel, with a fast low rung published first.',
    'Ladders are chosen per video (a cartoon needs fewer bits than sports) and top rungs are encoded only for videos that become popular, because rungs × catalog is the storage and encode bill.',
    'Delivery dominates: the most popular videos are pre-placed in caches inside internet providers overnight, and player telemetry (startup time, rebuffer ratio, bitrate) is what teams tune ABR against.',
  ],
};

// ---------------------------------------------------------------- Practice & Glossary

const Q = 'f21-video-streaming-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      'CampusTube\'s player always plays 1080p (5 Mbps) "for the best picture". Students on the campus shuttle, where the network swings between 1 and 4 Mbps, complain the video keeps freezing. What is the best fix?',
    options: [
      { id: 'a', text: "A. Make the player adaptive: pick each segment's rung from the last segment's measured speed, with a safety margin.", correct: true },
      { id: 'b', text: 'B. Buy a bigger origin server so segments are sent faster.' },
      { id: 'c', text: 'C. Switch to 10-second segments so there are fewer requests.' },
      { id: 'd', text: 'D. Transcode uploads faster with more background workers.' },
    ],
    hint: "Where is the bottleneck: the server, the encoder, or the student's link?",
    explanation: (
      <>
        At 1&ndash;4 Mbps a 5 Mbps rung arrives slower than it plays, so the buffer drains whatever the server does; letting the player step down to 480p or
        720p is the only thing that matches the link (A). A bigger server (B) can&apos;t make the shuttle&apos;s link faster. Longer segments (C) make it
        worse: each 1080p segment is 50 Mb, the player reacts to a dip even later, and startup grows to 12.5 s at 4 Mbps. Transcoding speed (D) only decides
        how soon after upload a video is ready; it has nothing to do with playback.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      "A viewer's player holds 6 s of buffer and is playing 720p (2.5 Mbps) in 4 s segments. Their speed drops to a steady 2 Mbps and the player keeps choosing 720p. What happens?",
    options: [
      { id: 'a', text: 'A. Nothing: 2 Mbps is close enough to 2.5 Mbps.' },
      { id: 'b', text: 'B. It stalls immediately, because 2 < 2.5.' },
      {
        id: 'c',
        text: 'C. Each segment takes 10 ÷ 2 = 5 s to bring 4 s of video, so the buffer loses 1 s per segment and runs dry after about 6 segments (≈ 30 s), unless the player steps down.',
        correct: true,
      },
      { id: 'd', text: 'D. The buffer lasts forever because the player downloads ahead.' },
    ],
    hint: 'Work out the download time of one 10 Mb segment and compare it with the 4 s it plays for.',
    explanation: (
      <>
        10 Mb &divide; 2 Mbps = 5 s per 4 s of video: &minus;1 s of buffer per segment, so 6 s of buffer last 6 segments, 6 &times; 5 = 30 s (C). An ABR
        player would see 2 &times; 0.8 = 1.6 Mbps and drop to 480p, which takes 2 s per segment and refills the buffer. A ignores that any shortfall drains
        the buffer steadily. B forgets the 6 s already held: the buffer delays the stall, it doesn&apos;t prevent it. D is backwards: downloading
        &quot;ahead&quot; is impossible when each download is slower than playback.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'Each upload is transcoded into a 4-rung ladder: 0.4 + 1 + 2.5 + 5 = 8.9 Mbps. How much storage do the segments of one 20-minute video take?',
    options: [
      { id: 'a', text: 'A. About 22 MB.' },
      { id: 'b', text: 'B. 750 MB.' },
      { id: 'c', text: 'C. About 1,335 MB.', correct: true },
      { id: 'd', text: 'D. About 10,680 MB.' },
    ],
    hint: 'Sum of bitrates × seconds gives megabits; then convert to bytes.',
    explanation: (
      <>
        8.9 Mbps &times; 1,200 s = 10,680 Mb &divide; 8 = {b('1,335 MB')} (C), about 1.3 GB, before keeping the original upload. A uses 20 minutes as 20
        seconds (8.9 &times; 20 &divide; 8 = 22.25). B counts only the 1080p rung (5 &times; 1,200 &divide; 8). D forgets that 8 bits make a byte (F08).
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A player uses 6 s segments and starts every video at 1080p (5 Mbps). Viewers on 3 Mbps links wait about 10 s before anything plays. Which change cuts startup the most?',
    options: [
      { id: 'a', text: 'A. Raise the startup buffer target from 6 s to 12 s.' },
      { id: 'b', text: 'B. Start with the lowest rung, then let ABR step up after the first segment.', correct: true },
      { id: 'c', text: 'C. Switch to 10 s segments.' },
      { id: 'd', text: 'D. Add another CDN edge near the viewers.' },
    ],
    hint: "Startup is the first segment's size ÷ the viewer's bandwidth. Which option makes that first download smaller?",
    explanation: (
      <>
        Startup = 30 Mb &divide; 3 Mbps = 10 s. A 240p first segment is 0.4 &times; 6 = 2.4 Mb &divide; 3 = {b('0.8 s')}, and ABR then picks the best rung
        the link can sustain: 0.8 &times; 3 = 2.4 Mbps &rarr; 480p (720p would need 3.125 Mbps measured) (B). Only the first 6 s look worse, and 1080p was
        never sustainable on a 3 Mbps link anyway. A doubles the wait to 20 s. C makes the first segment 50 Mb: 16.7 s. D can shave a round trip (F01) off
        the request, but the 30 Mb still crawls through the viewer&apos;s own 3 Mbps link.
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusTube&quot; hosts recorded lectures for one university&apos;s {b('10,000')} students today and plans for {b('1,000,000')} students across
      100 universities. Choose the ladder and segment length, size the transcode workers, estimate storage per year, and compute peak egress in exam week,
      explaining why a CDN carries it. Show the arithmetic, and compare the one-time transcode cost with what one popular lecture costs to deliver.
    </>
  ),
  numbers: (
    <>
      Numbers (indicative). 10,000 students: {b('40')} lectures uploaded per teaching day, {b('50 min')} each, {b('200')} teaching days a year. At 1,000,000
      students everything scales 100&times;. Lectures are uploaded during a 10-hour teaching day and should be ready within about an hour. Uploads arrive at
      1080p, 5 Mbps, and the original is kept. Ladder: 240p 0.4, 480p 1, 720p 2.5, 1080p 5 Mbps. One worker encodes the ladder at 2 worker-minutes per minute
      of video; run workers at &le; 70%. Exam-week peak: 20% of students watching at once, averaging 2.5 Mbps. One origin server can send about 10 Gbps; a CDN
      keeps 98% of segment requests off the origin (F12/F20 ideas).
    </>
  ),
  walkthrough: [
    <>
      {b('Why not one MP4.')} Students watch on phones over campus Wi-Fi and on laptops at home; one 5 Mbps file stalls on anything slower. Use the 4-rung
      ladder with {b('4 s segments')} and HLS (plays everywhere, including iPhones): a 50-min lecture is 750 segments per rung, 3,000 files. 2 s would
      double the files; 6 s would react slower to Wi-Fi dips.
    </>,
    <>
      {b('Storage per lecture.')} Ladder 8.9 Mbps &times; 3,000 s = 26,700 Mb &divide; 8 = {b('3,337.5 MB')}; original 5 &times; 3,000 &divide; 8 ={' '}
      {b('1,875 MB')}; total {b('5,212.5 MB ≈ 5.2 GB')}. Object storage keeps its own copies (F20), so no &times; 3 here. Dropping 1080p (slides read
      fine at 720p) would cut the ladder by 56%, to 1,462.5 MB.
    </>,
    <>
      {b('Storage per year.')} 10,000 students: 40 &times; 200 = 8,000 lectures &times; 5.2125 GB = {b('41.7 TB/year')}. 1,000,000 students: 800,000
      lectures &rarr; {b('4.17 PB/year')}, and it accumulates every year.
    </>,
    <>
      {b('Transcode workers.')} 10,000: 40 &times; 50 = 2,000 video-min/day &times; 2 = 4,000 worker-min over 600 teaching minutes = 6.67 busy &divide; 0.7
      = 9.5 &rarr; {b('10 workers')}. 1,000,000: 400,000 worker-min &divide; 600 = 666.7 &rarr; &divide; 0.7 = {b('953 workers')}. Jobs go on a queue (F14)
      and workers retry failed jobs (F06). One worker needs 100 min for one lecture, so &quot;ready within an hour&quot; means splitting each lecture
      across several workers (named only: M12&apos;s chunked encoding).
    </>,
    <>
      {b('Peak egress.')} 10,000: 20% = 2,000 viewers &times; 2.5 Mbps = {b('5 Gbps')}. 1,000,000: 200,000 &times; 2.5 = {b('500 Gbps')}: 50 origin servers
      at 10 Gbps just to send bytes. With the CDN keeping 98% off the origin, the origin sends 500 &times; 0.02 = {b('10 Gbps')}, about one server&apos;s
      worth. Exam week makes this easy for a CDN: a whole course rewatches the same few lectures.
    </>,
    <>
      {b('Player settings.')} Start at 240p (1.6 Mb &divide; 4 Mbps = 0.4 s on decent Wi-Fi), startup target 4 s, ABR with a 0.8 safety factor, buffer cap
      around 20&ndash;30 s.
    </>,
    <>
      {b('Once vs every view.')} One lecture costs 100 worker-minutes to encode, once. If 300 students watch it fully at 2.5 Mbps: 2.5 &times; 3,000
      &divide; 8 = 937.5 MB each, {b('281 GB')} delivered. Delivery, not encoding, is the bill that grows with popularity, which is why the segments sit
      behind a CDN.
    </>,
  ],
  rubric: [
    "You explained why one file fails (bitrate vs the viewer's link) and picked a ladder and segment length with a reason.",
    'You computed storage per lecture from the sum of ladder bitrates × duration, converted bits to bytes, and scaled it per year.',
    'You sized transcode workers from video-minutes per hour × worker-minutes per video-minute, with headroom.',
    'You computed peak egress as concurrent viewers × average bitrate and showed what the CDN takes off the origin.',
    'You contrasted the one-time encode with per-view delivery using numbers.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Bitrate', def: 'How many bits one second of video takes, e.g. 5 Mbps for 1080p (indicative); to play without stopping, the network must deliver at least this many bits each second.' },
  { term: 'Codec', def: 'The method that compresses video into bits and back, such as H.264 (plays almost everywhere) or AV1 (smaller files, slower to encode); encoder and player must use the same one.' },
  { term: 'Transcoding', def: 'Decoding an uploaded video and re-encoding it into new versions (different resolutions, bitrates or codecs); it runs once per upload, on background workers.' },
  { term: 'Bitrate ladder', def: 'The set of versions one video is transcoded into, each a "rung" with its own resolution and bitrate, e.g. 240p 0.4, 480p 1, 720p 2.5 and 1080p 5 Mbps (indicative).' },
  { term: 'Segment', def: 'A short piece of one rung, typically 2–6 s of video, stored as its own small file; players download segments one at a time and can switch rung at every segment boundary.' },
  { term: 'Manifest', def: "A small text file (an HLS playlist or a DASH MPD) that lists a video's rungs and, for each, the URLs of its segments in order; the player reads it first." },
  { term: 'Playback buffer', def: 'Video the player has downloaded but not yet played, measured in seconds; each segment that arrives adds its length and playing drains it 1 s per second.' },
  { term: 'Rebuffering', def: 'A stall during playback because the buffer ran empty; the spinner shows until enough video arrives to resume.' },
  { term: 'Startup delay', def: "Time from pressing play to the first frame: how long it takes to download enough segments to reach the player's startup target." },
  { term: 'Adaptive bitrate (ABR)', def: "The player chooses each next segment's rung from what it has measured, here the highest rung whose bitrate is at most 0.8 × the last segment's measured throughput, stepping down before the buffer runs dry." },
];
