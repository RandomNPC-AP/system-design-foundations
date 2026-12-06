import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  channel: 'A way to reach a person: mobile push, SMS, email, or an in-app message shown next time they open the app.',
  push: "A short message that pops up on a phone even when your app is closed, delivered by Apple's or Google's push service.",
  deviceToken:
    'An id issued for one app on one phone, used as the address for push notifications; it changes or dies when the app is reinstalled or removed.',
  provider:
    'A third-party service that does the last step of delivery for one channel: APNs or FCM for push, an SMS gateway, an email service. It has its own rate limit and error codes.',
  backoff: 'Retrying after waits that double each time (1 s, 2 s, 4 s …), up to a cap, so a struggling provider gets breathing room.',
  dedupeKey:
    'A key built from who and what, such as user + event (+ channel), recorded once a message is sent and checked before every send, so a repeat is skipped.',
  freqCap:
    'A per-user limit on how many notifications of a kind you send in a period, such as 3 club pushes a day; the rest are dropped or saved for a digest.',
  quiet: 'A per-user time window (say 22:00–07:00) when non-urgent notifications are held and sent afterwards.',
  lane: 'A separate queue for urgent messages that workers always empty first, so an urgent message never waits behind a big low-priority batch.',
  receipt:
    'A message from the provider, arriving later, saying what happened to one notification: delivered to the device, bounced, or opened.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Follow one event from class cancelled to a buzz on a phone: preferences, channels, device tokens, provider limits, retries, duplicates, priority and the gap between sent and seen.';

export const PREREQS: ReactNode[] = [
  'From F06: a background worker does slow jobs after the user already has a reply, and a job that may run twice must be idempotent (safe to repeat).',
  'From F14: a queue hands each message to a worker at least once: if the worker crashes before saying "done", the message is handed out again, and messages that keep failing can be parked in a dead-letter queue.',
  <>
    From F07 and F08: a service can limit you to so many requests per second (a rate limit, refusing the rest with {code('429')}), and time = work &divide;
    rate (10,000 jobs at 100/s = 100 s).
  </>,
];

export const TOY_NOTE: ReactNode = (
  <>
    All provider limits, failure rates, delivery and open rates in this chapter are {b('indicative')} toy numbers, chosen so the arithmetic is easy to
    check by hand. Real providers and apps vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'The school office keeps a card for each family saying "text, email or call" and "not after 9 pm", and when snow closes the school it must reach 3,000 families with only two phone lines: at 30 s a call that is 4 calls a minute, so 750 minutes, most of a day. If a line drops mid-call, they ring that family back later, waiting a bit longer each time, and tick each name on the list so nobody is called twice. When a lockdown alert comes in, it jumps ahead of the bake-sale reminder. The analogy breaks down on speed: providers send hundreds or thousands of messages a second, but the limit still exists and still turns a big list into minutes.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "Your app needs to tell people things when they are not looking at it: a class is cancelled, a login code, a weekly digest. You can't reach a phone directly; Apple, Google, SMS gateways and email providers do the last step, each with its own limits and failures. Done naively, people get messages twice, at 3 am, or a login code arrives after it expired.",
  },
  {
    label: 'Fix',
    body: 'One notification service turns each event into messages: it checks preferences and quiet hours, picks channels, fills a template, and hands messages to per-channel queues. Workers send to providers at their allowed rate, retry temporary errors with growing waits, skip anything already sent, and put urgent messages in their own lane.',
  },
  {
    label: 'When not to use it',
    body: 'A club app sending a few emails a day can call an email provider straight from a background worker (F06).',
  },
];

export const TOY_CAPTION =
  'Toy dataset: a campus app. At 07:30 the timetable service reports that CS 101 at 10:00 is cancelled. 40 students are enrolled. We follow Maya.';

export const TOY_TABLE: { setting: string; value: string }[] = [
  { setting: 'Channels on for "class updates"', value: 'push on, email on, SMS off' },
  { setting: 'Quiet hours', value: '22:00–07:00' },
  { setting: 'Phones with the app', value: '2 (phone A, used daily; phone B, app deleted last month)' },
  { setting: 'Marketing cap', value: 'at most 3 club pushes a day' },
];

export const TOY_NOTE_2 =
  "The other 39 students have their own settings; across all 40, 28 have the app (one phone each, except Maya's 2) and 5 turned email off for class updates.";

export const TRACE_TITLE = 'Toy setup: the CS 101 cancellation, following Maya.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Event arrives',
    detail: (
      <>
        07:30: the timetable service sends one event, {code('class_cancelled(cs101, 2026-12-07)')}. The notification service looks up the 40 enrolled
        students; we follow Maya.
      </>
    ),
  },
  {
    label: 'Check her settings',
    detail: (
      <>
        Push on, email on, SMS off: 2 channels. 07:30 is outside her quiet hours (22:00&ndash;07:00). The dedupe key{' '}
        {code('maya:class_cancelled:cs101:2026-12-07')} is not in the sent table, so go on.
      </>
    ),
  },
  {
    label: 'Fill and queue',
    detail:
      'Template "{course} at {time} is cancelled" gives "CS 101 at 10:00 is cancelled". Maya has 2 device tokens, so 2 messages go to the push queue and 1 to the email queue: 3 messages from 1 event.',
  },
  {
    label: 'Hand to providers',
    detail:
      'Phone A: accepted. Phone B: "unregistered" (app deleted), so its token is deleted and not retried. Email: "try again later", retried after 1 s: accepted. 4 sends, 2 accepted.',
  },
  {
    label: 'Track it',
    detail:
      'Phone A reports delivered at 07:30:01 and opened at 07:42; the email is delivered but never opened. Accepted 2, delivered 2, opened 1: sent is not seen.',
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. From event to messages',
    definition: (
      <>
        Other services don&apos;t send notifications themselves; they report an event (&quot;class cancelled&quot;) to one notification service. It finds
        who should hear, reads each person&apos;s preferences and opt-outs, picks each <T k="channel">channel</T> (push, SMS, email, in-app), fills a
        template (fixed text with blanks like {code('{course}')}) and puts one message per channel into that channel&apos;s queue (F14). In-app
        messages are shown when the app is open (see F02).
      </>
    ),
    example: (
      <>
        CS 101 cancelled, 40 students. 28 have the app on 29 phones (Maya has 2) &rarr; {b('29')} push messages. 40 &minus; 5 who turned email off for
        class updates &rarr; {b('35')} emails. One event &rarr; 29 + 35 = {b('64')} messages, and no SMS because nobody turned it on.
      </>
    ),
    gotcha:
      'If every team calls the providers directly, every team must re-implement opt-outs, quiet hours and templates, and someone forgets. Keep them in one place. Some messages can\'t be switched off (a login code, a security alert); marketing must always honour "unsubscribe".',
  },
  {
    title: '2. Push, device tokens and providers',
    definition: (
      <>
        A <T k="push">push notification</T> can&apos;t go straight to a phone: Apple (APNs) or Google (FCM) keeps the connection to every phone. Your app
        gets a <T k="deviceToken">device token</T> per phone and sends to that token through a <T k="provider">notification provider</T>. SMS and email
        work the same way through an SMS gateway or an email service.
      </>
    ),
    example: (
      <>
        10,000 students, 7,000 with the app, 1.2 phones each on average &rarr; 7,000 &times; 1.2 = {b('8,400')} tokens. If 5% go stale in a year
        (indicative: reinstalls, new phones) that is {b('420')} tokens that answer &quot;unregistered&quot; on every broadcast.
      </>
    ),
    gotcha: (
      <>
        &quot;Unregistered&quot; is a permanent error: the token will never work again, so delete it at once. Retrying 420 dead tokens 4 times each
        wastes {b('1,680')} sends per broadcast of your provider limit, and providers may slow down senders that keep hitting dead tokens.
      </>
    ),
  },
  {
    title: '3. Provider limits and broadcast time',
    definition: (
      <>
        Each provider accepts only so many messages per second from your account (a rate limit, F07). Sending to everyone at once (a broadcast)
        therefore takes time = recipients &divide; send rate, however fast your own workers are.
      </>
    ),
    example: (
      <>
        8,400 tokens at 100/s = {b('84 s')} for the last student. A snow-day text to 3,000 families through an SMS gateway allowing 10/s (indicative) ={' '}
        {b('300 s')} = 5 minutes. Your 4 workers can do 400/s, but with the provider at 100/s, 300/s of that sits idle.
      </>
    ),
    gotcha: (
      <>
        Adding workers past the provider&apos;s limit only produces {code('429 Too Many Requests')} replies. To go faster, ask the provider for a higher
        limit ahead of time, or send to fewer people at once. Compare F13: there the bottleneck was your own feed writes; here it is someone else&apos;s
        limit.
      </>
    ),
  },
  {
    title: '4. Retries with growing waits, then a dead-letter list',
    definition: (
      <>
        A temporary error (timeout, &quot;try again later&quot;, {code('429')}) is retried; a permanent one (dead token, invalid email address) is not.{' '}
        <T k="backoff">Exponential backoff</T> waits longer before each retry, 1 s, 2 s, 4 s, and stops after a fixed number of attempts; what still fails
        goes to a dead-letter list (F14&apos;s dead-letter queue) for a person or a later job.
      </>
    ),
    example: (
      <>
        10,000 sends, 10% fail on each try: {b('1,000')} retried after 1 s, {b('100')} after 2 s, {b('10')} after 4 s, and {b('1')} fails all 4 attempts
        &rarr; dead-letter list. Total sends: 10,000 + 1,000 + 100 + 10 = {b('11,110')}; waiting adds 1 + 2 + 4 = {b('7 s')}.
      </>
    ),
    gotcha:
      "Retrying instantly in a loop hammers a provider that is already struggling, and every retry spends your rate limit. Real systems also add a little randomness to each wait (jitter) so retries don't all land in the same second; overload and retry storms are F32.",
  },
  {
    title: '5. Double notifications and the dedupe key',
    definition: (
      <>
        Queues deliver at least once (F14), and callers retry, so the same message can reach a worker twice. A <T k="dedupeKey">dedupe key</T> built from
        the user and the event ({code('maya:snow_day:2026-12-07')}) is checked before sending and recorded right after the provider accepts. A message
        whose key is already there is skipped: the send becomes idempotent (F06).
      </>
    ),
    example: (
      <>
        A worker sends a batch of {b('200')} snow-day pushes, recording each key as it goes, then crashes before telling the queue &quot;done&quot;. The
        queue hands the batch out again. Without keys: 200 students get it twice. With keys: all 200 are found and skipped, {b('0')} duplicates and 200
        fewer sends. 10,000 keys &times; about 50 B &asymp; {b('500 KB')} (indicative), kept for a week.
      </>
    ),
    gotcha:
      'Build the key from the event, not a random id made when the message was queued: if the timetable service times out and reports the event again, a new random id never matches. And a crash in the instant between "provider accepted" and "key recorded" can still send one message twice; dedupe makes duplicates rare, not impossible.',
  },
  {
    title: '6. Frequency caps, quiet hours and digests',
    definition: (
      <>
        A <T k="freqCap">frequency cap</T> limits how many notifications of one kind a person gets per day. <T k="quiet">Quiet hours</T> hold non-urgent
        messages overnight. A digest bundles many small updates into one message.
      </>
    ),
    example: (
      <>
        Maya is in 12 clubs, each posting once a day: 12 pushes. With a cap of 3: {b('3')} pushes + {b('9')} updates in one evening digest = {b('4')}{' '}
        notifications instead of 12. A club post at 23:10 is held until 07:00, {b('7 h 50 min')} later.
      </>
    ),
    gotcha: (
      <>
        Urgent messages (login codes, a campus lockdown) skip caps and quiet hours. And if every held message is released at exactly 07:00, you&apos;ve
        built a new broadcast: 8,400 tokens at 100/s = 84 s of everyone else&apos;s sending, so spread the release over a few minutes.
      </>
    ),
  },
  {
    title: '7. Priority lanes',
    definition: (
      <>
        Messages wait in the queue in arrival order, so a login code behind a 10,000-message digest waits for all of it. A <T k="lane">priority lane</T>{' '}
        is a separate queue for urgent messages that workers always check first.
      </>
    ),
    example: (
      <>
        A 10,000-push digest is queued at 0 s; sending at 100/s it finishes at 100 s. A login code arrives at 10 s. One queue: it waits 100 &minus; 10 ={' '}
        {b('90 s')}, but the code expires after 60 s. Its own lane: it takes the next free send slot, 1 &divide; 100 = {b('0.01 s')}.
      </>
    ),
    gotcha:
      'A "priority: high" field on messages in the same queue does nothing; workers still take the oldest first. And both lanes share the provider\'s one limit, so very large systems also reserve part of that limit for urgent traffic (M06).',
  },
  {
    title: '8. Sent, delivered, opened',
    definition: (
      <>
        &quot;Sent&quot; means the provider accepted the message. Later the provider calls your server back (a webhook) with a{' '}
        <T k="receipt">delivery receipt</T>: delivered, bounced, opened. Each step loses people, so track all three.
      </>
    ),
    example: (
      <>
        {b('10,000')} accepted &rarr; about 90% reach a phone = {b('9,000')} delivered &rarr; about 10% of those opened = {b('900')} (both rates
        indicative). A push to a phone that is off for a week may expire on the way and never arrive.
      </>
    ),
    gotcha:
      'Receipts arrive late and can arrive twice (they are at-least-once too), so count each (notification, status) pair once. Email "opened" relies on a tiny image loading, which many mail apps block, so treat it as a rough signal.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Sent means the student saw it.',
    truth:
      'In the sandbox\'s snow-day preset, 9,999 are accepted, about 8,999 reach a phone and about 900 are opened. "Sent" is the provider saying "got it", not a person reading it.',
  },
  {
    myth: 'More workers will send the broadcast faster.',
    truth: (
      <>
        With the provider at 100/s, 10,000 pushes take 100 s whether you run 4 workers or 40. Past the provider&apos;s limit, extra workers only collect{' '}
        {code('429')} replies.
      </>
    ),
  },
  {
    myth: 'Mark the login code priority: high and it will jump the line.',
    truth:
      'In one queue, workers take the oldest message first, so the code still waits behind the broadcast (92 s in the sandbox). Urgent messages need their own queue.',
  },
  {
    myth: 'To be safe, send every notification on every channel.',
    truth:
      "10,000 students × 3 channels = 30,000 messages; at about 1 cent per SMS (indicative) that's $100 per alert in texts alone, and people who get everything three times mute the app or unsubscribe.",
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT: ReactNode =
  "You pick how many students get a broadcast, how many messages per second the push provider allows, how often a send fails with a temporary error, and which safeguards are on. The sandbox works out how long the broadcast takes, the retry waves and dead letters, how many students get it twice after a worker crash, how long an urgent login code waits, and the sent, delivered, opened funnel. One idea: the provider's limit sets how long a broadcast takes; retries, duplicates and urgent messages all compete for that same limit.";

export const WORKLOAD: string[] = [
  'One broadcast, push only, one device token per student, all queued at t = 0 s. No quiet hours, caps or stale tokens apply (they are taught in cards 2 and 6).',
  "4 send workers together can send 400/s; the provider allows R/s. Actual send rate S = min(R, 400). Workers pace themselves to the provider's limit, so there are no 429 errors in the model.",
  'Temporary errors are an exact share, not random: in every wave, exactly f of the sends (rounded to whole messages) fail with "try again later" and are retried.',
  'Retries: at most 4 attempts per message. Waits before attempts 2, 3 and 4: 1 s, 2 s, 4 s. Each retry wave starts after the previous wave has finished plus its wait. Messages that fail attempt 4 go to the dead-letter list.',
  'Worker crash: at t = 5 s a worker crashes after the provider accepted a batch of 200 messages but before it told the queue "done". Each message\'s dedupe key is recorded right after the provider accepts it; the batch is acknowledged only at the end. The queue hands the 200 out again; they rejoin wave 1, which therefore has N + 200 sends without dedupe. Redelivered sends always succeed.',
  'Login code: one urgent message arrives at t = 10 s. It expires after 60 s; the goal is under 5 s.',
  'Funnel: about 90% of accepted notifications reach a phone, and about 10% of those are opened.',
];

export const WORKLOAD_NOTE =
  'All figures are indicative toy constants chosen so the arithmetic is easy to check by hand. Real providers and apps vary widely.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Snow day, one queue', input: { n: 10_000, r: 100, fp: 10, mode: 'none' } },
  { name: 'Flaky provider', input: { n: 20_000, r: 200, fp: 30, mode: 'both' } },
  { name: 'Festival blast, fast provider', input: { n: 50_000, r: 500, fp: 10, mode: 'dedupe' } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Snow day, one queue (10,000 / 100/s / 10% / None)',
    rows: [
      ['Send rate', 'min(100, 400) = 100; 100 < 400', '100/s · provider throttled (saturated)'],
      ['Duplicates', 'min(200, 10,000, 100 × 5 = 500) = 200; dedupe off', '200'],
      ['Retry waves', '10,000 × 0.1 = 1,000; × 0.1 = 100; × 0.1 = 10; × 0.1 = 1', '1,110 retries · 1 dead-lettered (warn: 0.01%)'],
      ['Waves', '1: 0 → 10,200 ÷ 100 = 102 s · 2: 103 → 113 s · 3: 115 → 116 s · 4: 120 → 120.1 s', ''],
      ['Time to send everything', 'first pass 10,000 ÷ 100 = 100 s', '120.1 s (≈ 2.0 min) (warn)'],
      ['Login code', 'arrives at 10 s inside wave 1 (0–102 s): 102 − 10 = 92 s; 92 × 100 = 9,200 messages ahead', '92 s · expired (60 s code) (bad)'],
      ['Funnel', 'accepted 10,000 − 1 = 9,999; × 90 / 100 = 8,999.1 → 8,999; × 10 / 100 = 899.9 → 900', '9,999 sent · 8,999 delivered · 900 opened'],
      ['Provider sends used', '10,000 + 200 + 1,110', '11,310'],
    ],
  },
  {
    name: 'Flaky provider (20,000 / 200/s / 30% / Both)',
    rows: [
      ['Send rate', 'min(200, 400) = 200 < 400', '200/s · provider throttled (saturated)'],
      ['Duplicates', 'dedupe on', '0 · 200 skipped by dedupe key'],
      ['Retry waves', '20,000 × 0.3 = 6,000; × 0.3 = 1,800; × 0.3 = 540; × 0.3 = 162', '8,340 retries · 162 dead-lettered (bad: 0.81%)'],
      ['Waves', '1: 0 → 20,000 ÷ 200 = 100 s · 2: 101 → 131 s · 3: 133 → 142 s · 4: 146 → 146 + 2.7 = 148.7 s', ''],
      ['Time to send everything', 'first pass 100 s', '148.7 s (≈ 2.5 min) (warn)'],
      ['Login code', 'own lane', '0 s · own lane (ok)'],
      ['Funnel', 'accepted 20,000 − 162 = 19,838; × 0.9 = 17,854.2 → 17,854; × 0.1 = 1,785.4 → 1,785', '19,838 sent · 17,854 delivered · 1,785 opened'],
      ['Provider sends used', '20,000 + 0 + 8,340', '28,340'],
    ],
  },
  {
    name: 'Festival blast, fast provider (50,000 / 500/s / 10% / Dedupe key)',
    rows: [
      ['Send rate', 'min(500, 400) = 400; 500 ≥ 400', '400/s · worker-limited (ok)'],
      ['Duplicates', 'dedupe on; min(200, 50,000, 2,000) = 200', '0 · 200 skipped by dedupe key'],
      ['Retry waves', '50,000 × 0.1 = 5,000; 500; 50; 5', '5,550 retries · 5 dead-lettered (warn: 0.01%)'],
      ['Waves', '1: 0 → 50,000 ÷ 400 = 125 s · 2: 126 → 138.5 s · 3: 140.5 → 141.75 s · 4: 145.75 → 145.875 s', ''],
      ['Time to send everything', 'first pass 125 s', '145.9 s (≈ 2.4 min) (warn)'],
      ['Login code', 'no lanes; inside wave 1 (0–125 s): 125 − 10 = 115 s; 115 × 400 = 46,000 ahead', '115 s · expired (60 s code) (bad)'],
      ['Funnel', 'accepted 49,995; × 90 / 100 = 44,995.5 → 44,996; × 10 / 100 = 4,499.6 → 4,500', '49,995 sent · 44,996 delivered · 4,500 opened'],
      ['Provider sends used', '50,000 + 0 + 5,550', '55,550'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): N 10,000, R 100/s, f 0%, None gives 100/s · provider throttled (saturated); duplicates 200; 0 retries · 0 dead-lettered; one wave 10,200 ÷ 100 = 102.0 s; login code 102 − 10 = 92 s · expired (60 s code); funnel 10,000 sent · 9,000 delivered · 900 opened.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Snow day, one queue')}: the login code waits {b('92 s')} behind 9,200 broadcast messages and expires, and {b('200')} students get the alert
    twice. Switch Safeguards to <em>Priority lanes</em>: the code waits {b('0 s')}, but the 200 duplicates stay. Now pick <em>Both</em>: duplicates{' '}
    {b('0')}, and the broadcast finishes in {b('118.1 s')} instead of 120.1 s, because 200 repeat sends no longer use the provider&apos;s limit.
  </>,
  <>
    Load {b('Festival blast, fast provider')}: the provider allows 500/s but your workers manage 400/s ({b('worker-limited')}), so 50,000 take{' '}
    {b('145.9 s')}. Set Provider limit to <em>100/s</em>: the label flips to {b('provider throttled (saturated)')}, time jumps to {b('562.5 s')}{' '}
    (&asymp; 9.4 min) and the login code, still in one queue, waits {b('490 s')}. Broadcast time is recipients &divide; the slower of the two limits.
  </>,
  <>
    Load {b('Flaky provider')}: 30% failures mean {b('8,340')} retries and {b('162')} students dead-lettered. Drop Temporary failures to 10%:{' '}
    {b('2,220')} retries, {b('2')} dead-lettered, and the time falls from {b('148.7 s')} to {b('118.1 s')}. Each retry wave is f times the one before,
    so dead letters are N &times; f&#8308;.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) Lanes: urgent wait 0; everything else unchanged (120.1 s, 200 duplicates). Both: wave 1 = 10,000 ÷ 100 = 100 s; wave 2 101 → 111 s; wave 3 113 → 114 s; wave 4 118 → 118.1 s; provider sends 10,000 + 1,110 = 11,110 (was 11,310). (2) R 100: S = 100; wave 1 = 50,000 ÷ 100 = 500 s; wave 2 501 → 551 s; wave 3 553 → 558 s; wave 4 562 → 562.5 s; urgent 500 − 10 = 490 s. (3) f 10%, N 20,000, S 200: waves 2,000, 200, 20; dead 2; retries 2,220; wave 1 100 s; wave 2 101 → 111 s; wave 3 113 → 114 s; wave 4 118 → 118.1 s; funnel 19,998 sent · 17,998 delivered · 1,800 opened.';

// ---------------------------------------------------------------- Compare & Bridge

export const RULE_OF_THUMB: ReactNode[] = [
  "Before promising \"everyone gets it at once\", work out recipients ÷ the provider's per-second limit: that limit, not your own workers, usually sets how long a broadcast takes.",
  "Assume every message can be sent twice: check a dedupe key built from (user, event) before sending, retry only temporary errors with doubling waits and a cap, then dead-letter what's left.",
  'Give urgent messages their own queue, hold everything else to quiet hours and frequency caps, and measure delivered and opened, not just sent.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources unless marked.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Firebase Cloud Messaging (FCM)',
    kind: "Google's push service for Android (and iOS and web via its SDK); you send to a device token or a topic",
    good: 'Free push at high volume; topics let one call reach many devices; a default limit of about 600,000 messages a minute per project (checked in M06, Dec 2026)',
    watch: (
      <>
        Replies {code('UNREGISTERED')} for dead tokens: delete them; messages to a phone that stays offline can expire before delivery
      </>
    ),
  },
  {
    tool: 'Apple Push Notification service (APNs)',
    kind: "Apple's push service, the only way to push to an iPhone",
    good: 'Reliable delivery to iOS with a priority setting (send now vs save battery)',
    watch: (
      <>
        Answers {code('410 Unregistered')} for a dead token; while a phone is offline it may keep only the latest notification for your app (indicative)
      </>
    ),
  },
  {
    tool: 'Amazon SNS',
    kind: 'A managed publish/subscribe service that can deliver to push (via APNs/FCM), SMS, email and queues',
    good: 'One API for several channels, and fan-out of one message to many subscribers',
    watch: 'Push still goes through APNs/FCM limits underneath; SMS has account spending limits and per-country rules',
  },
  {
    tool: 'Twilio (SMS)',
    kind: 'An SMS and voice API; you pay per message',
    good: 'Reaching people without the app; delivery status callbacks for each text',
    watch:
      'Costs about a cent or more per text (indicative); each sending number has a low per-second rate and carrier registration rules, so big SMS broadcasts are slow',
  },
  {
    tool: 'Amazon SES / SendGrid (email)',
    kind: 'Email-sending services with bounce, complaint and open tracking',
    good: 'Cheap bulk email, templates, delivery receipts by webhook',
    watch: 'New accounts start with low sending limits; too many bounces or spam complaints and the provider pauses your sending',
  },
  {
    tool: 'OneSignal (or similar)',
    kind: 'A hosted service on top of APNs/FCM/email/SMS with segments, scheduling and dashboards',
    good: 'Getting push, in-app and email running without building a pipeline; built-in delivery and open stats',
    watch: "Vendor lock-in and per-user pricing at scale; your users' tokens and preferences live in someone else's system",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-06-notification-system',
  translations: [
    { intuition: 'Each phone has its own address, and it goes stale', mastery: 'Device-token lifecycle: prune on 410 Unregistered / UNREGISTERED' },
    { intuition: 'The provider only takes so many a second', mastery: 'Provider quota Q as the bottleneck; blast duration = N ÷ (Q − reserved share)' },
    {
      intuition: 'Tick the list so nobody gets it twice',
      mastery: 'Idempotency key derived from the business event (user, event, channel, template version); the duplicate floor',
    },
    { intuition: 'The lockdown alert jumps the queue', mastery: 'Traffic-class isolation: transactional vs promotional lanes plus a quota reservation' },
    { intuition: 'Wait longer each time it fails, then give up', mastery: 'Backoff honouring Retry-After against a shared quota; DLQ' },
    { intuition: "Sent isn't seen", mastery: 'Delivery funnel built from at-least-once webhooks, deduplicated by (notification id, event type)' },
  ],
  changes: [
    'Priority has to exist at the provider too: both lanes spend the same provider limit, so a share of it is reserved for urgent messages, or urgent traffic uses a separate provider account.',
    'A broadcast to tens of millions takes minutes even at high limits, so it is planned: the limit is raised in advance, sending is spread by time zone or segment, and messages that would arrive too late are dropped instead of sent.',
    'Every hop (caller, queue, provider, receipts) delivers at least once, so dedupe keys come from the business event, delivery counts are deduplicated separately, and a small, measured duplicate rate is accepted rather than "exactly once" being promised.',
  ],
};

// ---------------------------------------------------------------- Practice & Glossary

const Q = 'f15-notifications-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      "A university sends a \"campus closed\" push to 60,000 phones. The push provider accepts 500 messages per second from your account, and your send workers could do 2,000 per second. Ignoring failures, how long until the last phone's message is sent?",
    options: [
      { id: 'a', text: 'A. 30 s, because the workers send 2,000 a second.' },
      { id: 'b', text: 'B. 120 s.', correct: true },
      { id: 'c', text: 'C. 24 s, because the workers and the provider together handle 2,500 a second.' },
      { id: 'd', text: 'D. Almost instantly: push is asynchronous, so the provider queues everything for you.' },
    ],
    hint: 'Time = recipients ÷ send rate. Which of the two rates actually limits you?',
    explanation: (
      <>
        The slower limit wins: 60,000 &divide; 500 = <strong>120 s</strong> (B). A uses the workers&apos; rate, but the provider refuses everything
        above 500/s with {code('429')}, so the extra 1,500/s achieve nothing. C adds two limits that are in a chain, not side by side; every message must
        pass both. D is wrong: the provider&apos;s limit applies to what it accepts from you, so it won&apos;t take 60,000 in one go; you must pace
        sending yourself.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'Students report getting the "exam room changed" push twice. Logs show two things: the exam service timed out calling the notification service and reported the same event again, and a send worker restarted in the middle of a batch. What is the best fix?',
    options: [
      {
        id: 'a',
        text: 'A. Before sending, check a dedupe key built from (user, exam-change event, channel), and record it right after the provider accepts the message.',
        correct: true,
      },
      { id: 'b', text: 'B. Have workers delete each message from the queue before sending it, so it can never be handed out twice.' },
      { id: 'c', text: 'C. Give each message a random id when it is queued and skip any id already sent.' },
      { id: 'd', text: 'D. Add more retries with exponential backoff so sends succeed the first time.' },
    ],
    hint: 'Which of these still matches when the same event is reported twice and gets queued twice?',
    explanation: (
      <>
        A key built from the user and the event is the same however many times the event is reported or the message is handed out, so both repeats are
        skipped (A). B trades duplicates for losses: a worker that crashes after deleting but before sending loses the message for good. C catches the
        worker restart (the queue hands out the same message with the same id) but not the exam service&apos;s second report, which creates a new
        message with a new random id. D is unrelated: backoff spaces out retries of failed sends; it doesn&apos;t stop a successful send from being
        repeated.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'Every Monday at 09:00 a 20,000-push events digest goes out through a provider allowing 200/s. Students who log in on Monday morning complain that their 2-step login codes arrive minutes late and expire. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Add priority: high to login-code messages in the existing queue.' },
      { id: 'b', text: 'B. Put login codes in their own queue that workers always empty first.', correct: true },
      { id: 'c', text: 'C. Add more send workers.' },
      { id: 'd', text: "D. When a login code hasn't arrived in 30 s, automatically send it again." },
    ],
    hint: 'The digest takes 20,000 ÷ 200 = 100 s. Where does a code that arrives at 09:00:20 sit?',
    explanation: (
      <>
        A code queued at 09:00:20 sits behind the remaining 16,000 digest messages, about 80 s at 200/s; its own lane lets it take the next free send
        slot (B). A does nothing because workers still take the oldest message first in one queue. C can&apos;t help: the provider&apos;s 200/s limit,
        not the workers, is full. D adds more messages to the same slow queue, and the student may end up with two different codes, one of which no longer
        works.
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A year after launch, 15% of your 10,000 push sends per broadcast come back "unregistered". Your workers treat that like any failure and retry 3 more times with backoff. Your provider allows 500/s. What should change?',
    options: [
      { id: 'a', text: 'A. Delete the token on the first "unregistered" and don\'t retry it.', correct: true },
      { id: 'b', text: 'B. Keep retrying, but with longer waits: 10 s, 20 s, 40 s.' },
      { id: 'c', text: 'C. Automatically switch those students to SMS for every future notification.' },
      { id: 'd', text: 'D. Nothing: the provider rejects them for free, so they cost you nothing.' },
    ],
    hint: 'Is "unregistered" a temporary or a permanent error? Count the sends it uses.',
    explanation: (
      <>
        &quot;Unregistered&quot; is permanent: the app was deleted or the token replaced, so it will never work (A). B still spends 1,500 &times; 3 =
        4,500 wasted sends per broadcast, now spread over more time. C sends paid texts to people who never agreed to SMS and may have simply uninstalled
        the app. D is wrong: 1,500 first tries + 4,500 retries = 6,000 sends, which is 12 s of your 500/s limit on every broadcast, and providers may slow
        senders that keep hitting dead tokens.
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; requirements: string[]; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusPing&quot; sends two kinds of notification to students: {b('class-cancellation alerts')} (urgent: a class has up to 300 students, and
      they must hear within {b('10 s')}) and a {b('weekly events digest')} (marketing). It has {b('10,000')} users today and plans for{' '}
      {b('1,000,000')}. {b('70%')} of users have the app, with {b('1.2')} phones each on average; everyone has an email address. The digest goes by email
      to the {b('80%')} who haven&apos;t unsubscribed, and by push to the {b('50%')} of app phones that opted in to digest pushes. Class alerts go by
      push to every app phone of an enrolled student and by email to enrolled students without the app. Choose channels, queues and priorities, the dedupe
      key, the retry policy, quiet hours and caps, and compute how long the 1,000,000-user digest takes and how long an urgent alert waits.
    </>
  ),
  requirements: [
    'Your push provider plan allows 1,000 pushes/s; your email provider plan allows 100 emails/s (indicative).',
    'Quiet hours are 22:00–07:00.',
    'A dedupe key with its timestamp takes about 50 B.',
  ],
  walkthrough: [
    <>
      {b('Channels and counts.')} Phones: 10,000 &times; 0.7 &times; 1.2 = {b('8,400')} today, 1,000,000 &times; 0.7 &times; 1.2 = {b('840,000')} at
      scale. Digest: push to 50% of phones (4,200 &rarr; {b('420,000')}) and email to 80% of users (8,000 &rarr; {b('800,000')}). A class alert for 300
      students: 210 with the app &times; 1.2 = {b('252')} pushes, and {b('90')} emails for the 90 without it. No SMS: it costs money per text and nobody
      needs it for these two message types.
    </>,
    <>
      {b('Today (10,000 users).')} Digest push 4,200 &divide; 1,000 = {b('4.2 s')}; digest email 8,000 &divide; 100 = {b('80 s')}. Even in one queue an
      alert waits at most 80 s; one background worker per channel (F06) is enough, but set up the lanes now so growth doesn&apos;t break alerts.
    </>,
    <>
      {b('At 1,000,000 with one queue per channel.')} The push digest takes 420,000 &divide; 1,000 = {b('420 s (7 min)')}; an alert arriving just after
      it starts waits up to 7 minutes: far over 10 s. Email is worse: 800,000 &divide; 100 = {b('8,000 s (≈ 2.2 h)')}.
    </>,
    <>
      {b('Priority lanes, and leave room at the provider.')} Each channel gets an urgent lane and a digest lane; workers always empty the urgent lane
      first. Because both lanes share one provider limit, cap the digest at 800 pushes/s and 80 emails/s, leaving 200/s and 20/s for alerts. Alert: 252
      &divide; 200 = {b('1.26 s')} for pushes, 90 &divide; 20 = {b('4.5 s')} for emails: both under 10 s.
    </>,
    <>
      {b('Digest time with the cap.')} Push: 420,000 &divide; 800 = {b('525 s (8.75 min)')}. Email: 800,000 &divide; 80 = {b('10,000 s (≈ 2.8 h)')}.
      Start at 07:00 when quiet hours end; email finishes around 09:47. If that&apos;s too slow, ask the email provider for a higher limit ahead of
      time.
    </>,
    <>
      {b('Dedupe key.')} {code('(user_id, event_id, channel)')}, e.g. {code('u42:class_cancelled:cs101:2026-12-07:push')} and{' '}
      {code('u42:digest:2026-w50:email')}, built from the event (never a random id made when queuing), checked before each send, recorded right after the
      provider accepts, kept 7 days. Weekly digest keys: 420,000 + 800,000 = 1,220,000 &times; 50 B &asymp; {b('61 MB')}, plus alerts.
    </>,
    <>
      {b('Retries.')} Temporary errors (timeout, {code('429')}, &quot;try again later&quot;): digest up to 5 attempts with waits of 1, 2, 4, 8 s, then
      the dead-letter list. Alerts: 3 attempts (waits 1 s, 2 s), because a late alert is useless; if a push fails, fall back to email. Permanent errors:
      delete the token on &quot;unregistered&quot;, mark an email address bad after a hard bounce, and never retry them.
    </>,
    <>
      {b('Quiet hours, caps and digests.')} The digest and club pushes respect quiet hours and a cap of 3 club pushes a day; extra club updates roll into
      the digest. Class alerts skip both caps and quiet hours. Held messages are released gradually from 07:00, not all at 07:00:00.
    </>,
    <>
      {b('Snow day stretch.')} If every class is cancelled, don&apos;t send up to 4 class alerts per student: send {b('one')} &quot;campus closed&quot;
      per student (key {code('user:campus_closed:date')}). 840,000 pushes at the full 1,000/s (pause the digest) = {b('840 s (14 min)')}; email to
      everyone at 100/s would take 10,000 s, so push first and ask for a temporary limit increase.
    </>,
    <>
      {b('Tracking.')} Record sent, delivered and opened per type from receipts, counted once per (notification, status). Watch alert time from event to
      provider acceptance (goal &lt; 10 s), dead-letter counts, and the share of &quot;unregistered&quot; tokens.
    </>,
  ],
  rubric: [
    'You turned users into phones, pushes and emails with the stated percentages at both 10,000 and 1,000,000 users.',
    'You computed broadcast time as recipients ÷ provider limit for each channel, and showed why one queue breaks the 10 s alert goal at scale.',
    'You gave alerts their own lane and left part of the provider limit free for them, with the alert time worked out.',
    'Your dedupe key comes from (user, event, channel), and you said when it is checked and when it is recorded.',
    'You separated temporary errors (backoff, cap, dead-letter list) from permanent ones (delete the token), and applied quiet hours and caps only to non-urgent messages.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Channel', def: DEFS.channel },
  { term: 'Push notification', def: DEFS.push },
  { term: 'Device token', def: DEFS.deviceToken },
  { term: 'Notification provider', def: DEFS.provider },
  { term: 'Exponential backoff', def: DEFS.backoff },
  { term: 'Dedupe key', def: DEFS.dedupeKey },
  { term: 'Frequency cap', def: DEFS.freqCap },
  { term: 'Quiet hours', def: DEFS.quiet },
  { term: 'Priority lane', def: DEFS.lane },
  { term: 'Delivery receipt', def: DEFS.receipt },
];
