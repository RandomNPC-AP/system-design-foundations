import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  tenant:
    'One customer organisation that shares your product and pipeline with others (a club, a company); every event and row carries its tenant_id so its data, limits and bill stay separate.',
  lake: 'Cheap object storage holding raw event files exactly as they arrived, in folders by date and tenant, kept for months or years so any day can be re-read.',
  elt: 'Extract, Load, Transform: land the raw data first, then clean and reshape it with scheduled jobs; the older ETL transformed before storing, so the raw data was lost.',
  quarantine:
    'A separate place where events that fail the schema check are parked with the reason, so they never reach dashboards and can be fixed and replayed later.',
  evolution:
    'Changing the shape of an event over time (adding a field, versioning a renamed one) without breaking jobs and dashboards that still expect the old shape.',
  freshness:
    "How old the newest data on a dashboard can be: the sum of every stage's wait, from the tap on the phone to the chart.",
  noisy:
    'One tenant whose sudden heavy use of shared machinery (a pipeline, a warehouse) makes every other tenant slower.',
  quota:
    "A per-tenant ceiling on events per second accepted by the ingestion API; anything above it is refused with 429 and retried later, so one tenant's flood can't fill the shared pipeline.",
  rls: "A database rule attached to a table that adds a filter like tenant_id = the logged-in tenant to every query automatically, so a forgotten WHERE can't show another tenant's rows.",
  backfill:
    'Re-running a fixed transform over old raw data (say the last 10 days) and overwriting the results, to repair numbers a bug got wrong.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Follow one tap from a phone to a chart on a customer dashboard: batch it, check it, buffer it, land it raw in a lake by date and tenant, transform it on a schedule and load a warehouse. Then keep 50 customers apart with quotas, a filter the database enforces, a bill per tenant and re-runs from raw files.';

export const PREREQS: ReactNode[] = [
  'From F14: a queue lets the sender get "saved" in milliseconds while consumers catch up at their own pace, and messages that keep failing are parked in a dead-letter queue.',
  <>
    From F20: object storage keeps whole files cheaply under a key like {code('raw/date=2026-12-06/tenant=bakery/10-01.json')}, and the slashes are only
    characters in the name.
  </>,
  <>
    From F25 and F07: a scheduled job runs at its next time slot (up to one interval late), and a rate limit counts requests per key and answers{' '}
    {code('429')} above the limit.
  </>,
];

export const TOY_NOTE: ReactNode = (
  <>
    All event rates, sizes, capacities, schedules, run times, prices and freshness promises are {b('indicative')} toy constants (stated in the Play tab),
    chosen so the arithmetic is easy to check by hand. Real pipelines vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'A city recycling service sends lorries round many neighbourhoods on a schedule, tips everything into a big holding yard in bays labelled by date and street, and runs the sorting plant in shifts that send clean materials to the depot; a broken fridge found in a bin is set aside with a tag instead of jamming the conveyor. When one street puts out 20 skips after a festival, the service caps what it collects from that street per round, so every other street still gets its collection on time, and each neighbourhood gets its own monthly report and its own bill. The analogy breaks down on speed and scale: the pipeline\'s "lorries" run every minute, the yard holds billions of items, and a whole year of them can be sorted again if the plant had a fault.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "Your product shows 50 customer organisations dashboards built from their users' taps. Writing every tap straight into the database behind those dashboards mixes customers' data, lets one malformed event break a report, and turns one customer's flood into everybody's slowdown. And when a counting bug is found, the original taps are gone.",
  },
  {
    label: 'Fix',
    body: "A pipeline of stages. Phones send batches to an ingestion API that checks each event and stamps its tenant; a queue absorbs bursts; raw files land in cheap object storage by date and tenant; scheduled jobs clean them and load a warehouse; each tenant's dashboard sees only its own rows. Per-tenant quotas stop one tenant filling the pipe, and the raw files let you re-run any day.",
  },
  {
    label: 'When not to use it',
    body: 'One app, 10,000 users and a few charts: a nightly SQL query on a read replica is enough.',
  },
];

/* ---------- Toy tables (Learn) ---------- */

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: {b('TapTrack')}, a product-analytics service, collects tap events from three customer apps, its <T k="tenant">tenants</T>: F14&apos;s campus
    bakery ({code('bakery')}), F20&apos;s ClubHub ({code('clubhub')}) and F22&apos;s StepCount ({code('stepcount')}). Each event is about {b('500 B')} of
    JSON: {code('tenant_id')}, {code('event')} name, {code('user_id')}, {code('ts')} and a few fields. Phones send a batch every {b('60 s')}; the loader
    writes a lake file every {b('1 min')}; the transform job runs {b('hourly')} and takes {b('6 min')} (it chews through data 10× faster than it arrives,
    so a run takes one tenth of its schedule); loading into the warehouse takes {b('1 min')}.
  </>
);

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'TapTrack tenants and daily volume',
    note: '10,000 events × 500 B = 5 MB/day of raw data.',
    head: ['Tenant', 'Events/day', 'Share'],
    rows: [
      ['bakery', '2,000', '20%'],
      ['clubhub', '3,000', '30%'],
      ['stepcount', '5,000', '50%'],
      ['Total', '10,000 (5 MB/day raw)', '100%'],
    ],
  },
];

export const TRACE_TITLE = 'Toy setup: TapTrack, hourly schedule. Ana taps "Order cake" in the bakery app at 10:00:12.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Phone batches',
    detail: (
      <>
        The SDK keeps Ana&apos;s tap with her other taps and sends them every 60 s: at {b('10:01:00')}, one request carries {b('6')} events ({b('3 KB')})
        instead of 6 requests.
      </>
    ),
  },
  {
    label: 'Check and stamp',
    detail: (
      <>
        The ingestion API reads the app&apos;s API key → {code('tenant_id = bakery')}, checks each event&apos;s shape: {b('6')} pass, {b('0')} quarantined.
        It writes them to the queue (F14) and replies {code('202 Accepted')} in about {b('5 ms')}.
      </>
    ),
  },
  {
    label: 'Land raw',
    detail: (
      <>
        The loader drains the queue and writes a file every minute: {code('raw/date=2026-12-06/tenant=bakery/10-01.json')} at {b('10:02:00')}. The raw
        event is now kept, unchanged, for years.
      </>
    ),
  },
  {
    label: 'Transform',
    detail: (
      <>
        The hourly job starts at {b('11:00')}, reads every file for 10:00 to 10:59, drops 0 bad rows and writes{' '}
        {code('hourly_orders(tenant_id = bakery, hour = 10:00, product = cake, orders = 31)')}. It runs {b('6 min')}: done at {b('11:06')}.
      </>
    ),
  },
  {
    label: 'Load and show',
    detail: (
      <>
        Loading into the warehouse takes {b('1 min')}. At {b('11:07')} the bakery owner&apos;s dashboard shows 31 cakes for 10:00, filtered to{' '}
        {code('bakery')} by the database itself. Ana&apos;s tap took {b('66 min 48 s')} to appear.
      </>
    ),
  },
];

/* ---------- Concept cards ---------- */

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Tenants: many customers, one pipeline',
    definition: (
      <>
        A <T k="tenant">tenant</T> is one customer organisation using your product alongside others. Every event and every row carries a{' '}
        {code('tenant_id')}, so each tenant&apos;s data, limits and bill can be kept apart while they all share one pipeline.
      </>
    ),
    example: (
      <>
        TapTrack&apos;s bill is {b('$50')}/month. Split by events (cost attribution): bakery 2,000 ÷ 10,000 = 20% → {b('$10')}, clubhub 30% → {b('$15')},
        stepcount 50% → {b('$25')}. That split only works because every row says whose it is.
      </>
    ),
    gotcha: (
      <>
        Take {code('tenant_id')} from the API key the request was sent with, never from the event body: an app that writes{' '}
        {code('"tenant_id": "clubhub"')} into bakery&apos;s events would otherwise put rows into another customer&apos;s dashboard. And a split by events
        is rough: a tenant with few events but heavy dashboards costs more than its share (M22 measures compute instead).
      </>
    ),
  },
  {
    title: 'Collect, buffer, land: the raw data lake',
    definition: (
      <>
        The phone&apos;s SDK batches events; an ingestion API checks and stamps them and writes them to a queue (F14), so a burst waits instead of failing;
        a loader writes the queue&apos;s contents as files into a <T k="lake">data lake</T>: a bucket (F20) of raw files, in folders by date and tenant,
        kept unchanged for a long time.
      </>
    ),
    example: (
      <>
        A phone with 30 taps a minute sends {b('1')} request of 15 KB instead of {b('30')}. 10,000 such phones: 10,000 requests/min instead of 300,000.
        Path {code('raw/date=2026-12-06/tenant=bakery/10-01.json')}: &quot;bakery&apos;s events on Dec 6&quot; means reading one folder. Raw size: 10,000
        events × 500 B = {b('5 MB/day')}, {b('1.8 GB/year')}.
      </>
    ),
    gotcha: (
      <>
        Lake tools call these date and tenant folders &quot;partitions&quot;; they are not F14&apos;s Kafka partitions, so this chapter says folders. One
        file per tenant per minute is 3 × 1,440 = {b('4,320')} files a day: many small files make later reads slow, so jobs merge them into hourly files
        (M22 / F30 territory, named only).
      </>
    ),
  },
  {
    title: 'ELT: transform on a schedule, load the warehouse',
    definition: (
      <>
        <T k="elt">ELT</T> means land the raw data first, then transform it. A scheduled job (F25) reads a slice of raw files, drops bad rows, reshapes them
        into tidy tables keyed by {code('tenant_id')}, and loads them into the warehouse (F30) that dashboards query. The older ETL transformed before
        storing, so only the cleaned result survived.
      </>
    ),
    example: (
      <>
        The 10:00 hourly run reads bakery&apos;s 60 minute-files, about 2,000 ÷ 24 ≈ {b('83')} raw events, and writes {b('1')} row per (tenant, hour,
        product): {code('(bakery, 10:00, cake, 31)')}. Hourly means {b('24')} runs a day; every 5 minutes means {b('288')}.
      </>
    ),
    gotcha:
      'The transform is code, and code has bugs. Because ELT keeps the raw events, a bug costs a re-run (card 8); with ETL the original taps are gone and the wrong numbers stay wrong forever.',
  },
  {
    title: 'Schema checks, quarantine and schema evolution',
    definition: (
      <>
        The lake is schema-on-read (F05): it stores whatever arrives. So the ingestion API checks each event against its registered shape and sends
        failures to <T k="quarantine">quarantine</T>: F14&apos;s dead-letter queue, for events. Shapes still change over time;{' '}
        <T k="evolution">schema evolution</T> is changing them without breaking old jobs.
      </>
    ),
    example: (
      <>
        1,000 events arrive; 3 fail: no {code('tenant_id')}, {code('"quantity": "abc"')}, event name {code('ordr_placed')}. {b('997')} go on; {b('3')} land
        in {code('quarantine/date=2026-12-06/')} with a reason each. Bakery v2 adds an optional {code('coupon_code')}: old jobs ignore it, {b('0')} break.
        Renaming {code('product')} → {code('item')} instead: the old job reads {code('product')} = empty for {b('100%')} of new events, and every chart
        says &quot;unknown product&quot;.
      </>
    ),
    gotcha: (
      <>
        Add optional fields freely; never rename or remove one in place. Add the new name, send both for a deprecation window (say 30 days), then version
        the event ({code('order_placed.v2')}). And watch quarantine: a parked event nobody fixes and replays is data loss with extra steps (F14).
      </>
    ),
  },
  {
    title: 'Data freshness is the sum of the stages',
    definition: (
      <>
        <T k="freshness">Data freshness</T> is how old the newest data on a dashboard can be. Add every stage&apos;s wait: SDK batch + lake file + waiting
        for the next transform run + the run itself + the load.
      </>
    ),
    example: (
      <>
        Hourly: worst = 1 + 1 + 60 + 6 + 1 = {b('69 min')}; typical (half of each wait) = 0.5 + 0.5 + 30 + 6 + 1 = {b('38 min')}. Every 5 min: worst 1 + 1
        + 5 + 0.5 + 1 = {b('8.5 min')}, typical {b('5 min')}. Daily: worst {b('26 h 27 min')}. The schedule dominates every time.
      </>
    ),
    gotcha:
      "A dashboard that refreshes every 10 s still shows data up to 69 minutes old on an hourly schedule. Faster schedules cost real money (288 runs a day instead of 24, and more small files), so set the schedule from what the tenant needs: a monthly report doesn't need 5-minute runs.",
  },
  {
    title: 'The noisy neighbour, quotas and fair scheduling',
    definition: (
      <>
        A shared pipeline is first-come, first-served, so a <T k="noisy">noisy neighbour</T>, one tenant suddenly sending far more than usual, makes
        everyone else wait behind its events. An <T k="quota">ingest quota</T> caps each tenant&apos;s events per second at the door (F07&apos;s limit per
        key; the limiter&apos;s algorithm is F33&apos;s).
      </>
    ),
    example: (
      <>
        Sandbox numbers: 50 tenants × 20 events/s = 1,000/s into a pipeline that lands 1,200/s. One tenant floods at 20× = 400/s for an hour: 1,380/s, so
        180/s pile up → {b('648,000')} events by the end, and a quiet tenant&apos;s event waits 648,000 ÷ 1,200 = {b('540 s')} behind them. A quota of
        100/s each: the pipeline takes 1,080/s, nobody waits, and the flooding tenant&apos;s extra 300/s are held on its users&apos; phones and sent later.
      </>
    ),
    gotcha: (
      <>
        The same idea applies to transform jobs. If a tenant&apos;s own heavy job (50 min) runs first, two small tenants&apos; 2-minute jobs finish at 52
        and 54 min; taking turns per tenant (F25&apos;s fair share) finishes them at 2 and 4 min and the big one at 54. Tell tenants their quota, or a{' '}
        {code('429')} looks like an outage to them.
      </>
    ),
  },
  {
    title: 'Isolation: shared tables or a database each, and row-level security',
    definition: (
      <>
        Shared tables put every tenant in the same tables with a {code('tenant_id')} column: cheap, one job run serves everyone. A schema (or database) per
        tenant gives each its own copy: strong walls, but every job and every change runs once per tenant. With shared tables,{' '}
        <T k="rls">row-level security</T> makes the database add {code('tenant_id = the logged-in tenant')} to every query.
      </>
    ),
    example: (
      <>
        50 tenants, 20 tables, hourly runs, 1 min start-up per run (indicative). Shared: {b('24')} runs and {b('24 min')} of start-up a day, 20 tables. Per
        tenant: 50 × 24 = {b('1,200')} runs, {b('20 h')} of start-up a day, and {b('1,000')} tables to change when a column is added. With row-level
        security, bakery&apos;s login running {code('SELECT count(*) FROM hourly_orders')} sees its {b('24')} rows, not all {b('72')}.
      </>
    ),
    gotcha: (
      <>
        Filtering in the dashboard code is not enough: one forgotten {code('WHERE')} in one support query shows a customer everyone&apos;s rows. Put the
        rule in the database. Keep a separate database for the one tenant that pays for it or is legally required to (M22 calls these pooled vs siloed).
      </>
    ),
  },
  {
    title: 'Backfill: re-run from the raw lake',
    definition: (
      <>
        A <T k="backfill">backfill</T> re-runs a fixed transform over old raw files and overwrites the results it got wrong. It only works because the lake
        kept the raw events (card 3).
      </>
    ),
    example: (
      <>
        On day 10 you learn the hourly job counted cancelled orders as orders for the last {b('7')} days. Fix the code, then re-run 7 × 24 = {b('168')}{' '}
        hourly runs at 6 min each = 1,008 min, {b('16.8 h')} one at a time, or {b('4.2 h')} with 4 workers. Each run replaces its hour&apos;s rows (
        {code('date = …, hour = …')}), so a run that is retried doesn&apos;t double-count (idempotent, F02).
      </>
    ),
    gotcha:
      "Run backfills in their own lane with capped workers; in the same first-come line, 16.8 h of old work sits in front of every tenant's live runs. And raw retention bounds what you can fix: if raw files are deleted after 30 days, a 40-day-old bug can't be repaired.",
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: "The dashboard refreshes every 10 seconds, so it's live.",
    truth: (
      <>
        The refresh only re-reads the warehouse. With an hourly transform the newest data is up to {b('69 min')} old however often the page refreshes; to
        promise 15 minutes, change the schedule, not the page.
      </>
    ),
  },
  {
    myth: 'A tenant that floods the pipeline only slows itself down.',
    truth: (
      <>
        In a shared first-come line everyone waits behind its events: one tenant at 20× for an hour adds {b('9 min')} to all 49 others (Play). A per-tenant
        quota moves the wait onto the tenant that caused it.
      </>
    ),
  },
  {
    myth: "Every query filters by tenant_id, so tenants can't see each other's data.",
    truth: (
      <>
        Every query <em>you remembered to write that way</em>. One support query or new chart without the {code('WHERE')} leaks all 50 tenants&apos; rows.
        Row-level security adds the filter inside the database, for every query.
      </>
    ),
  },
  {
    myth: "Renaming a field is the app team's business; the pipeline just stores what it gets.",
    truth:
      'The lake stores it, but every transform and chart still reads the old name and quietly gets empty values. Add the new field, send both for a deprecation window, then retire the old one.',
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  "You set how hard one tenant floods the shared pipeline, whether each tenant has an ingest quota, how often the transform job runs, and whether events are checked at the door. The sandbox shows how full the pipeline is, how long quiet tenants wait behind the flood, what the flooding tenant pays when it is capped, how fresh dashboards are against the promise for that schedule, how many bad events reach charts, and how big the raw lake and each tenant's bill are.";

export const IDEA: ReactNode =
  "a shared pipeline is one first-come line: without a per-tenant quota, one tenant's flood is everyone's delay, and freshness is the sum of the stages, set mostly by the transform schedule.";

export const WORKLOAD: ReactNode[] = [
  <>
    {b('Tenants:')} {b('50')}, each sending {b('20')} events/s normally: {b('1,000')} events/s in total, {b('86,400,000')} a day. Events are {b('500 B')}.
  </>,
  <>
    {b('Pipeline capacity:')} the ingestion API, queue consumers and lake loader together land {b('1,200')} events/s; everything past that waits in the
    queue, first come, first served.
  </>,
  <>
    {b('The flood:')} one tenant (the noisy one) sends {b('m × 20')} events/s for {b('1 hour')} (a festival), then returns to 20/s. All its events
    eventually arrive: throttled ones are kept on users&apos; phones by the SDK and retried with backoff (F15).
  </>,
  <>
    {b('Quota (when on):')} {b('100')} events/s per tenant (5× usual). Above it, the ingestion API answers {code('429')}; after the flood the noisy tenant
    can send its held-back events with its spare quota of 100 − 20 = {b('80')}/s.
  </>,
  <>
    {b('Bad events:')} {b('0.1%')} of events are malformed (no {code('tenant_id')}, wrong types, unknown names).
  </>,
  <>
    {b('Freshness stages:')} SDK batch 1 min + lake file 1 min (worst 2, typical 1) + wait for the next transform run (worst S, typical S ÷ 2) + transform
    run S ÷ 10 + load 1 min. The run time doesn&apos;t grow with the flood (stated simplification).
  </>,
  <>
    {b('Freshness promise per schedule:')} every 5 min → {b('15 min')}; hourly → {b('90 min')}; daily → {b('30 h')}.
  </>,
  <>
    {b('Cost:')} {b('$1.00 per million events')} through the whole pipeline (indicative), split by each tenant&apos;s events.
  </>,
];

export const WORKLOAD_NOTE =
  'All figures are indicative toy constants. Quiet tenants send 20 events/s all day; only the noisy tenant changes, for one hour.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Festival flood, no quota', input: { spike: 20, quota: false, schedule: '5m', check: true } },
  { name: 'Festival flood with quotas', input: { spike: 20, quota: true, schedule: '5m', check: true } },
  { name: 'Nightly batch, no schema check', input: { spike: 1, quota: false, schedule: '24h', check: false } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Festival flood, no quota (20×, off, every 5 min, check on)',
    rows: [
      ['Ingest load', '980 + 20 × 20 = 1,380; 1,380 ÷ 1,200 = 1.15; excess 180', '115.0% of capacity · backlog grows 180 events/s (saturated)'],
      ["Quiet tenants' extra wait", '180 × 3,600 = 648,000; 648,000 ÷ 1,200 = 540 s; 648,000 ÷ 200 = 3,240 s', '9.0 min · backlog 648,000 · clears 54.0 min after the flood'],
      ['Noisy tenant held back', 'no quota', '0 · no quota'],
      ['Freshness', '2 + 5 + 0.5 + 1 = 8.5; + 9.0 = 17.5 > 15; typical 1 + 2.5 + 0.5 + 1 = 5', 'worst 17.5 min · typical 5.0 min · promise 15.0 min'],
      ['Bad events', 'daily = 86,400,000 + 380 × 3,600 = 87,768,000; × 0.001', '87,768/day quarantined · 0 reach dashboards'],
      ['Raw lake and bill', '87,768,000 × 500 B = 43.884 GB; $87.768; noisy 1,728,000 + 1,368,000 = 3,096,000 → 3.53%', '43.9 GB/day · $87.77/day · noisy tenant 3.53% ($3.10) vs $1.73 per quiet tenant'],
    ],
  },
  {
    name: 'Festival flood with quotas (20×, on, every 5 min, check on)',
    rows: [
      ['Ingest load', '980 + min(400, 100) = 1,080; 1,080 ÷ 1,200 = 0.9', '1,080 of 1,200 events/s (90.0%)'],
      ["Quiet tenants' extra wait", 'excess 0', '0 min · no backlog'],
      ['Noisy tenant held back', '(400 − 100) × 3,600 = 1,080,000; ÷ 80 = 13,500 s = 225 min', '1,080,000 events held on phones · caught up 3 h 45 min after the flood'],
      ['Freshness', '8.5, no extra', 'worst 8.5 min · typical 5.0 min · promise 15.0 min'],
      ['Bad events', 'as preset 1', '87,768/day quarantined · 0 reach dashboards'],
      ['Raw lake and bill', 'as preset 1 (all events still arrive)', '43.9 GB/day · $87.77/day · noisy tenant 3.53% ($3.10) vs $1.73 per quiet tenant'],
    ],
  },
  {
    name: 'Nightly batch, no schema check (1×, off, daily, check off)',
    rows: [
      ['Ingest load', '980 + 20 = 1,000; ÷ 1,200 = 0.8333', '1,000 of 1,200 events/s (83.3%)'],
      ["Quiet tenants' extra wait", 'excess 0', '0 min · no backlog'],
      ['Noisy tenant held back', 'no quota', '0 · no quota'],
      ['Freshness', '2 + 1,440 + 144 + 1 = 1,587 min; typical 1 + 720 + 144 + 1 = 866 min; promise 1,800', 'worst 26 h 27 min · typical 14 h 26 min · promise 30 h 0 min'],
      ['Bad events', '86,400,000 × 0.001', '86,400/day reach dashboards'],
      ['Raw lake and bill', '86,400,000 × 500 B = 43.2 GB; $86.40; 1,728,000 ÷ 86,400,000 = 2.00%', '43.2 GB/day · $86.40/day · noisy tenant 2.00% ($1.73) vs $1.73 per quiet tenant'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): 1×, quota off, Hourly, check on: 1,000 of 1,200 events/s (83.3%); 0 min · no backlog; 0 · no quota; freshness worst 1 h 9 min · typical 38.0 min · promise 1 h 30 min (2 + 60 + 6 + 1 = 69; 1 + 30 + 6 + 1 = 38); 86,400/day quarantined; 43.2 GB/day · $86.40/day · noisy tenant 2.00% ($1.73) vs $1.73 per quiet tenant.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Festival flood, no quota')}: quiet tenants&apos; worst freshness is {b('17.5 min')}, past the 15-min promise, though none of them sent anything
    extra. Switch the schedule to {b('Hourly')}: {b('1 h 18 min')} against 1 h 30 min, and {b('Daily')}: {b('26 h 36 min')} against 30 h. Back on{' '}
    {b('Every 5 min')}, slide the spike to {b('11')}: load {b('100.0%')}, no backlog, {b('8.5 min')}; at {b('12')}: {b('101.7%')} (saturated),{' '}
    {b('1.0 min')} extra, {b('9.5 min')}. The same 9-minute backlog breaks a tight promise and vanishes in a daily batch.
  </>,
  <>
    Load {b('Festival flood with quotas')}: quiet tenants are back to {b('8.5 min')} and the pipeline runs at {b('90.0%')}; the flooding tenant has{' '}
    {b('1,080,000')} events held back and catches up {b('3 h 45 min')} after the flood. Slide the spike to {b('5')}: {b('0')} held, it is exactly at its
    quota. At {b('6')}: {b('72,000')} held, caught up in {b('15.0 min')}. Turn the quota off at 6×: {b('91.7%')}, no backlog; the quota only bites on the
    tenant above it, and only matters for everyone else from 12× up.
  </>,
  <>
    Load {b('Nightly batch, no schema check')}: {b('86,400')} malformed events a day reach dashboards. Turn the schema check on: {b('0')} reach them,{' '}
    {b('86,400')} are quarantined. Switch to {b('Every 5 min')}: worst freshness {b('26 h 27 min → 8.5 min')} with the same {b('43.2 GB/day')} lake. Now
    slide the spike to {b('20')}: everyone&apos;s worst goes to {b('17.5 min')}, yet the flooding tenant&apos;s share of the bill only moves{' '}
    {b('2.00% → 3.53%')} ({b('$1.73 → $3.10')}): a bill by volume doesn&apos;t show who delayed whom.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) Hourly 69 + 9 = 78 min = 1 h 18 min ≤ 90; daily 1,587 + 9 = 1,596 min = 26 h 36 min ≤ 1,800 (both warn: extra > 0 but within promise). m 11: 980 + 220 = 1,200 → 100.0%, excess 0. m 12: 980 + 240 = 1,220 → 101.67%; excess 20 × 3,600 = 72,000; ÷ 1,200 = 60 s; 8.5 + 1 = 9.5 min; drain 72,000 ÷ 200 = 360 s = 6.0 min. (2) m 5: noisy 100 = quota, held 0, in 1,080. m 6: noisy 120, held 20 × 3,600 = 72,000, ÷ 80 = 900 s = 15.0 min. Quota off, m 6: 980 + 120 = 1,100 → 91.67%. (3) Daily, check on: 86,400 quarantined. 5 min, m 1: 8.5 min, 43.2 GB. m 20: as preset 1, 17.5 min, share 3,096,000 ÷ 87,768,000 = 3.53%, $3.10.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Land raw events in the lake by date and tenant and keep them; transform from raw, so a bug costs a backfill, not your data.',
  'Stamp tenant_id from the API key, give every tenant an ingest quota sized so no single tenant can fill the shared pipeline, and enforce tenant filtering in the database with row-level security.',
  'Set the transform schedule from the freshness tenants need and add up the stages: the schedule usually dominates, and 5-minute runs cost 12× the runs of hourly ones.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Segment / RudderStack (collect)',
    kind: 'Event-collection SDKs and an ingestion API that batch events and forward them to many destinations (RudderStack is open source)',
    good: 'One SDK in the app, many destinations; tracking plans that check event shapes',
    watch: 'Priced per event or per tracked user (indicative), so volume floods cost money; schema checks only help if the plan is kept up to date',
  },
  {
    tool: 'Apache Kafka / Amazon Kinesis Data Firehose (buffer)',
    kind: 'Kafka: a log that buffers events (F14). Firehose: a managed service that buffers a stream and writes batches of files to S3',
    good: 'Absorbing bursts; Firehose lands files every few minutes with no consumers to run',
    watch: "A buffer doesn't add capacity (F14); Firehose's file interval sets a floor on freshness; per-tenant limits are yours to build",
  },
  {
    tool: 'Amazon S3 + Apache Iceberg / Delta Lake (lake)',
    kind: 'Object storage (F20) holding the raw files, plus a table format that tracks which files make up a table',
    good: "Cheap, durable storage for years of raw events; date and tenant folders; overwriting one day's results atomically for backfills",
    watch: 'Many small files slow every read, so merge them; lifecycle rules (F20) move old raw files to cheaper tiers',
  },
  {
    tool: 'dbt + Apache Airflow (transform and schedule)',
    kind: 'dbt: SQL transforms with tests, run in the warehouse. Airflow: a workflow scheduler that runs jobs in order on a schedule (F25 named it)',
    good: 'Versioned, tested transforms; re-running a date range is one command (a backfill)',
    watch: "One shared job for all tenants needs fair scheduling of heavy work; a failing upstream task delays every tenant's dashboard",
  },
  {
    tool: 'Snowflake / BigQuery (warehouse)',
    kind: 'Managed columnar warehouses (F30) that dashboards query',
    good: 'Row-level security policies and per-tenant views; separate compute pools for heavy jobs',
    watch: "Billed by compute time or bytes scanned (indicative), so one tenant's heavy queries need caps (M22)",
  },
  {
    tool: 'Metabase / Looker (dashboards)',
    kind: 'Tools that draw charts from warehouse queries (Metabase is open source)',
    good: "Embedding a tenant's dashboard in your product, passing its tenant to the query",
    watch: 'The chart is only as fresh as the last transform run; filters set only in the dashboard are not a security boundary',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-22-multitenant-analytics',
  translations: [
    {
      intuition: '"Every tenant in the same tables with a tenant_id column"',
      mastery: 'Pooled tenancy model, vs bridged (compute split by tier) and siloed (a stack per tenant), chosen per resource',
    },
    {
      intuition: '"One street\'s 20 skips make every other street miss collection"',
      mastery: 'Noisy neighbour / whale tenant; blast radius per resource (pipeline, compute, storage, bill, data access)',
    },
    {
      intuition: '"Cap what each tenant can send per second"',
      mastery: 'Per-tenant quotas and compute caps, slot reservations and workload groups, admission control',
    },
    {
      intuition: '"Each neighbourhood gets its own bill"',
      mastery: 'Cost attribution: showback and chargeback from measured compute (slot-seconds), not rows stored',
    },
    {
      intuition: '"Sort last week\'s yard again after fixing the plant"',
      mastery: 'Backfill and reprocessing in a separate, capped lane so it never sits in front of live data',
    },
    {
      intuition: '"The database adds WHERE tenant_id for you"',
      mastery: 'Row-level security and authorized views; data contracts for schema changes',
    },
  ],
  changes: [
    'Bills follow compute, not volume: a tenant with 40% of the rows can use most of the query compute, so costs are measured per query and per tenant, and splitting by events misattributes much of the bill.',
    "Isolation becomes a choice per resource and per pricing tier: shared storage and pipeline, reserved compute per tier, a cap on any one tenant's share, and a separate stack only for the few tenants whose size or contract justifies its fixed cost.",
    "Deleting a person's data must reach every copy (raw queue, lake files, old table snapshots, warehouse, backups) within a legal deadline, and schema changes go through checked contracts before they reach the pipeline.",
  ],
};

/* ---------- Practice ---------- */

const Q = 'f31-analytics-pipeline-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question: (
      <>
        A shared analytics pipeline lands {b('1,200')} events/s and normally gets {b('1,000')}/s from 50 tenants. One tenant&apos;s app ships a bug that
        sends {b('20×')} its usual events for an hour, and every other tenant&apos;s dashboards fall behind. What is the best lasting fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Permanently size the pipeline for every tenant at 20×: 20,000 events/s.' },
      {
        id: 'b',
        text: 'B. Give every tenant an ingest quota at the ingestion API (say 100 events/s), answer 429 above it, and let the SDK hold and retry the extra events.',
        correct: true,
      },
      { id: 'c', text: 'C. Make the dashboards refresh every 10 seconds instead of every minute.' },
      { id: 'd', text: "D. Delete the flooding tenant's events whenever the pipeline is over 100%." },
    ],
    hint: 'Who should wait when one tenant sends far more than usual?',
    explanation:
      "A per-tenant quota caps any one tenant's share at the door, so the pipeline tops out at 980 + 100 = 1,080/s and the 49 others never queue; the flooding tenant's extra events wait on its own users' phones and arrive later (B). A works but pays for 20,000/s of capacity that sits idle 99% of the time, and a tenant can still flood above it. C re-reads a warehouse that hasn't been updated; it changes nothing about the backlog. D silently loses a paying customer's real data; throttling delays it instead.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      'A pipeline: the SDK sends every 1 min, lake files are written every 1 min, the transform runs hourly and takes 6 min, loading takes 1 min. A customer complains their dashboard shows nothing newer than 65 minutes ago. What do you tell them?',
    options: [
      { id: 'a', text: 'A. Something is broken: the data should be at most 6 minutes old.' },
      {
        id: 'b',
        text: 'B. That is expected: the worst case is 1 + 1 + 60 + 6 + 1 = 69 min. To promise 15 minutes, run the transform every 5 min (worst 8.5 min).',
        correct: true,
      },
      { id: 'c', text: 'C. That is expected, and making the dashboard refresh faster will bring it under 15 minutes.' },
      { id: 'd', text: 'D. Something is broken: the worst case is 60 min, one schedule interval.' },
    ],
    hint: "Add up every stage's worst wait, including waiting for the next run.",
    explanation:
      "Freshness is the sum of the stages: an event that just missed a run waits almost 60 min for the next, plus the run, the load and the collection steps, so 65 min is within the 69-min worst case (B). A counts only the run time and forgets the wait for the run. C: the dashboard can only show what the warehouse has; refreshing it doesn't change the schedule. D counts only the schedule and forgets the other 9 minutes of stages.",
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'On day 10 you find the hourly transform counted cancelled RSVPs as attendance for the past 7 days. The raw events are in the lake, kept for 1 year. What should you do?',
    options: [
      { id: 'a', text: 'A. Fix the code; numbers from now on will be right, and old dashboards will catch up on their own.' },
      {
        id: 'b',
        text: "B. Fix the code, then backfill: re-run the transform over those 7 days of raw files, overwriting each hour's results, in a separate lane so live runs aren't stuck behind it.",
        correct: true,
      },
      { id: 'c', text: 'C. Ask each tenant to make their apps re-send the last 7 days of events.' },
      { id: 'd', text: 'D. Fix the wrong rows in the warehouse by hand with UPDATE statements.' },
    ],
    hint: 'What did ELT keep that makes this repairable?',
    explanation:
      "The raw events are untouched in the lake, so re-running the fixed transform rebuilds the 168 hourly results; overwriting (not appending) makes a retried run harmless, and a separate lane keeps 16.8 h of old work from delaying every tenant's live runs (B). A leaves 7 days of wrong history on every dashboard forever. C is impossible for most apps (the phones no longer hold those events) and unnecessary, since you already have them. D is error-prone, untestable, and wrong again the next time anyone re-runs the job.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      "50 tenants share warehouse tables with a tenant_id column. A new support dashboard is built with a query that forgot WHERE tenant_id = …, and one customer sees totals that include other customers' events. What prevents this class of mistake best?",
    options: [
      { id: 'a', text: 'A. Move every tenant into its own database: 50 copies of every table and every job run.' },
      {
        id: 'b',
        text: 'B. A row-level security policy on the tables, so the database adds tenant_id = the logged-in tenant to every query, whoever wrote it.',
        correct: true,
      },
      { id: 'c', text: 'C. Rename the tenant_id column so it is harder to forget.' },
      { id: 'd', text: 'D. Ask code reviewers to check every new query for the WHERE clause.' },
    ],
    hint: 'Which option still works for a query nobody reviewed?',
    explanation:
      "Row-level security puts the filter inside the database, so even a careless or brand-new query only sees the logged-in tenant's rows (B). A also prevents leaks but multiplies job runs and table changes by 50 (1,200 runs a day instead of 24 hourly); keep it for the rare tenant that pays for it or legally needs it. C changes nothing about who can read what. D helps but depends on people never missing one query, which is exactly what failed here.",
  },
];

export const DESIGN: { title: string; prompt: ReactNode; numbers: ReactNode; walkthrough: ReactNode[]; rubric: string[] } = {
  title: 'Mini design: CampusPulse',
  prompt: (
    <>
      &quot;CampusPulse&quot; gives student clubs and departments dashboards of their own event attendance: check-ins, RSVPs and page views. It has{' '}
      {b('10,000')} users today and plans for {b('1,000,000')} across many campuses. Tenants: {b('40')} student clubs and {b('10')} departments ({b('50')}).
      Design the pipeline stages, the lake folders, the tenant isolation choice, the quotas, a freshness budget for &quot;today&apos;s attendance within 15
      minutes&quot;, and a backfill plan. Compute raw storage per year, warehouse size, and the biggest tenant&apos;s share. Show the arithmetic.
    </>
  ),
  numbers: (
    <>
      Numbers (indicative). {b('20')} events per user per day, {b('500 B')} each raw; the warehouse keeps cleaned rows at about {b('100 B')} each (columnar
      compression, F30). Peak = 10× the daily average (F08). The biggest tenant, Athletics (every gym check-in), sends {b('30%')} of events; the other 49
      share 70% (about 1.43% each). Pipeline cost {b('$1 per million events')}. Each job run has {b('1 min')} of start-up. A transform chews through data
      10× faster than it arrives (a 5-min slice in 30 s, one day of data in 2.4 h on one worker).
    </>
  ),
  walkthrough: [
    <>
      {b('Volume.')} 10k users: 10,000 × 20 = {b('200,000')} events/day ÷ 86,400 = 2.3/s, peak ≈ {b('23/s')}. 1M users: {b('20,000,000')}/day ÷ 86,400 =
      231.5/s, peak ≈ {b('2,315/s')}. Athletics at 1M: 6,000,000/day → 69.4/s, peak ≈ {b('694/s')}.
    </>,
    <>
      {b('Stages.')} SDK batches every 60 s → ingestion API (API key → {code('tenant_id')}, schema check, quarantine) → queue (F14) → loader writes minute
      files to {code('raw/date=…/tenant=…/')} → transform every 5 min (dbt-style SQL, scheduled as in F25) → warehouse tables keyed by{' '}
      {code('(tenant_id, date)')} → embedded dashboards. Today a single small queue and pipeline is plenty; the same shape scales.
    </>,
    <>
      {b('Storage.')} Raw: 10k: 200,000 × 500 B = 100 MB/day → {b('36.5 GB/year')}; 1M: 10 GB/day → {b('3.65 TB/year')}, of which Athletics is 30% ={' '}
      {b('1.095 TB')}. Warehouse: 10k: 20 MB/day → {b('7.3 GB/year')}; 1M: 2 GB/day → {b('730 GB/year')}. Keep raw at least 1 year (for backfills), moved
      to a cheaper storage tier after 90 days with a lifecycle rule (F20).
    </>,
    <>
      {b('Freshness budget (15 min).')} SDK batch 1 + lake file 1 + wait for the 5-min run 5 + run 0.5 + load 1 = {b('8.5 min')} worst, leaving{' '}
      {b('6.5 min')} for queue delays. That is 288 runs a day; hourly (69 min worst) can&apos;t meet the target.
    </>,
    <>
      {b('Quotas.')} Build the pipeline for {b('3,000')} events/s (1.3× the 1M peak). Quota {b('300')}/s per tenant, {b('1,000')}/s for Athletics. Worst
      single flood: Athletics at 1,000 + the others&apos; peak 2,315 − 694 = 1,621 → {b('2,621/s < 3,000')}; a club at 300 + the others&apos; peak ≈ 2,315 −
      33 = 2,282 → {b('2,582/s < 3,000')}. No single tenant can make the others queue. At 10k users the same 300/s quota still catches a buggy app looping
      on events.
    </>,
    <>
      {b('Isolation and privacy.')} Shared tables with {code('tenant_id')} and a row-level security policy for all 50; dashboards connect with a login
      scoped to the tenant. A schema per tenant would mean 50 × 288 = {b('14,400')} runs a day and {b('240 h')} of start-up time a day, against{' '}
      {b('288')} runs and {b('4.8 h')}. Keep a separate database only for a tenant that legally needs one (say a counselling service).
    </>,
    <>
      {b('Fair scheduling and backfill.')} One shared run per 5 minutes serves all tenants; heavy per-tenant jobs (a department&apos;s term report) take
      turns per tenant (F25&apos;s fair share). Backfill: fix the transform, re-run each affected day from raw files, overwriting that day&apos;s results.
      At 1M, one day of data takes {b('2.4 h')} on one worker, so 30 days = {b('72 h')} on one worker or {b('36 h')} on a backfill lane of {b('2')}{' '}
      workers, while the live 5-min runs keep their own worker.
    </>,
    <>
      {b('Bill.')} 1M users: 20M events/day × $1/M = {b('$20/day')} ($7,300/year). Athletics 30% = {b('$6/day')} ($2,190/year); an average other tenant 14
      ÷ 49 ≈ {b('$0.29/day')}. Show each tenant its own usage; note that by-volume billing ignores dashboard query cost (M22).
    </>,
  ],
  rubric: [
    'You listed the stages in order and put the schema check and the tenant_id stamp at the door, with bad events quarantined, not dropped.',
    "You computed volume, peak, raw storage per year (36.5 GB → 3.65 TB), warehouse size (7.3 → 730 GB) and the biggest tenant's share (30%, 1.095 TB, $6/day).",
    'You built a freshness budget by adding the stages (8.5 min worst for a 15-min target) and chose the schedule from it.',
    "You sized per-tenant quotas so any one tenant flooding still fits under the pipeline's capacity, with the arithmetic.",
    'You chose shared tables with row-level security, compared job runs against a schema per tenant, and planned a backfill from raw files in its own lane.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Tenant', def: DEFS.tenant },
  { term: 'Data lake', def: DEFS.lake },
  { term: 'ELT', def: DEFS.elt },
  { term: 'Quarantine', def: DEFS.quarantine },
  { term: 'Schema evolution', def: DEFS.evolution },
  { term: 'Data freshness', def: DEFS.freshness },
  { term: 'Noisy neighbour', def: DEFS.noisy },
  { term: 'Ingest quota', def: DEFS.quota },
  { term: 'Row-level security', def: DEFS.rls },
  { term: 'Backfill', def: DEFS.backfill },
];
