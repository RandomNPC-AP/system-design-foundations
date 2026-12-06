import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  race: "Two buyers both check that a seat is free, both hear 'yes', and both book it, because nothing stops the second booking between the first one's check and its write.",
  unique:
    'A database rule that no two rows may have the same value in a column or set of columns, such as (show_id, seat_id); the database rejects the second insert with a duplicate-key error.',
  conditional:
    'An UPDATE whose WHERE clause includes the condition that must still be true, such as holder IS NULL, so it changes 1 row if the condition held and 0 rows if someone got there first.',
  pessimistic:
    'Locking a row before changing it (SELECT … FOR UPDATE) so anyone else who wants it waits until you commit; safe, but people queue for that row.',
  optimistic:
    "Not locking; instead reading a version number and writing only if it hasn't changed (UPDATE … WHERE version = 7), and retrying or giving up if 0 rows change.",
  contention:
    'How many requests want the same row at the same moment; with high contention most attempts wait (pessimistic) or fail and retry (optimistic).',
  hold: 'A temporary claim on a seat with an expiry time (hold_until), made before payment; it becomes a booking if the buyer pays in time and is free again once the time passes.',
  idem: 'A unique id the app creates once per checkout and sends with every Book or Pay request, including retries; the server stores it with the result, so a repeat returns the first result instead of booking again.',
  room: 'A holding page in front of the booking site that lines visitors up in arrival order and lets in a fixed number per second, so the database only sees the load it can handle.',
  overbook:
    'Deliberately selling more places than exist because some buyers reliably don\'t show up, with a rule for what happens when too many do; a business choice, not a bug.',
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Sell something scarce (a seat, a room, a 9:30 slot) without selling it twice: guard the race in the database, hold seats while people pay, make the Book button safe to press twice, and do the arithmetic for a 5,000-student rush on 500 seats.';

export const PREREQS: ReactNode[] = [
  <>
    From F04: a {code('UNIQUE')} column is backed by an index and the database refuses a second row with the same value; {code('UPDATE … WHERE …')}{' '}
    reports how many rows it changed.
  </>,
  'From F06: a race condition is a bug where the result depends on which of two requests gets there first, and an idempotent action is safe to repeat.',
  <>
    From F18 (Transactions &amp; ACID 101): what a transaction is, and that {code('SELECT … FOR UPDATE')} makes other transactions wait for a row. This
    chapter uses both; it doesn&apos;t re-explain them.
  </>,
];

export const TOY_NOTE: ReactNode = (
  <>
    All database speeds, lock times, abandonment rates and payment times in this chapter are {b('indicative')} toy constants (stated in the Play tab),
    chosen so the arithmetic is easy to check by hand. Real systems vary widely.
  </>
);

export const ANALOGY: ReactNode =
  'In a cinema with unreserved seats, two friends spot the same empty seat and both walk to it: each checked it was free, and both arrive. Putting your jacket on a seat holds it while you buy popcorn, but if you never come back the seat stays empty until an usher clears jackets left longer than 10 minutes. On premiere night an usher with a clipboard writes one name per seat and refuses a second, and a rope line outside lets 20 people in per minute so the lobby never jams. The analogy breaks down on speed: online, the two "walks" are 3 ms apart and thousands of people arrive in the same second.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: 'A seat, a hotel room or a 9:30 appointment exists once, but many people can click it in the same second. The obvious code, "is seat 12 free? then book it", lets two people both hear "yes" and both get a ticket. Buyers who wander off mid-payment keep seats nobody pays for.',
  },
  {
    label: 'Fix',
    body: (
      <>
        Let the database have the final word: a <T k="unique">unique constraint</T> or a <T k="conditional">conditional update</T> lets exactly one
        booking through and tells everyone else &quot;taken&quot;. <T k="hold">Hold</T> the seat for a few minutes while the buyer pays, give the Book
        button an <T k="idem">idempotency key</T>, and in a big on-sale put a <T k="room">virtual waiting room</T> in front that admits only as many
        buyers as the database can serve.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: 'If there are more seats than people (a 300-seat lecture hall, 80 students), skip holds and waiting rooms. Unnumbered tickets need only a counter with the same conditional update.',
  },
];

export const TOY_CAPTION =
  'Toy dataset: the campus cinema app sells numbered seats for show 7 (Friday 20:00). Seats are rows in a table, created when the show is set up (500 rows for show 7).';

export const TOY_SCHEMA = `seats(show_id, seat_id, holder, hold_until, status)      -- one row per seat; 500 rows for show 7
bookings(id, show_id, seat_id, user_id, created_at)      -- one row per confirmed ticket`;

export const TOY_COLUMNS = ['show_id', 'seat_id', 'holder', 'hold_until', 'status'];

export const TOY_ROWS: string[][] = [
  ['7', '12', 'NULL', 'NULL', 'open'],
  ['7', '13', 'NULL', 'NULL', 'open'],
];

export const TOY_NOTE_2 =
  'Ana and Ben both want seat 12. Their phones reach the server 3 ms apart. Holds last 10 minutes. Payment is a separate system (F27); here it is a black box that says "paid" or never answers.';

export const TRACE_TITLE = 'Toy setup: show 7, guard = conditional update, holds 10 minutes. Ana and Ben both tap seat 12 at 10:00:00.';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Both look',
    detail: (
      <>
        Ana&apos;s app reads seat 12 at {b('+0 ms')}, Ben&apos;s at {b('+3 ms')}: {code('holder')} is {code('NULL')} for both, so both seat maps show it free.
        Neither read reserves anything.
      </>
    ),
  },
  {
    label: 'Ana claims it',
    detail: (
      <>
        At {b('+10 ms')}: {code("UPDATE seats SET holder = 'ana', hold_until = '10:10' WHERE show_id = 7 AND seat_id = 12 AND holder IS NULL")} &rarr;{' '}
        {b('1 row')} changed. Ana sees &quot;Seat 12 held for you until 10:10&quot;.
      </>
    ),
  },
  {
    label: 'Ben loses cleanly',
    detail: (
      <>
        At {b('+12 ms')} the same statement for Ben finds {code("holder = 'ana'")}, so the {code('WHERE')} matches nothing &rarr; {b('0 rows')}. Ben sees
        &quot;Seat 12 was just taken&quot; and picks seat 13 ({b('1')} row).
      </>
    ),
  },
  {
    label: 'Ana double-taps Pay',
    detail: (
      <>
        Two Pay requests arrive {b('80 ms')} apart, both carrying idempotency key {code('chk-7f3')}. The first confirms the booking; the second finds{' '}
        {code('chk-7f3')} already recorded and returns the same booking: {b('1')} ticket, not 2.
      </>
    ),
  },
  {
    label: 'Ben walks away',
    detail: (
      <>
        Ben closes the app without paying. At {b('10:10')} his hold on seat 13 passes {code('hold_until')}, so the next buyer&apos;s{' '}
        {code('… AND (holder IS NULL OR hold_until < now())')} claims it. Seat 12 is Ana&apos;s; seat 13 was off sale for exactly {b('10')} minutes.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. The check-then-book race',
    definition: (
      <>
        The <T k="race">check-then-book race</T> is F06&apos;s race condition in booking shape: step 1 reads &quot;is seat 12 free?&quot;, step 2
        inserts a booking. Between the two steps, someone else can do their step 1.
      </>
    ),
    example: (
      <>
        Ana checks at 0 ms (free), Ben checks at 3 ms (free), Ana inserts at 10 ms, Ben inserts at 12 ms: {b('2')} bookings for seat 12. With {b('5')}{' '}
        buyers whose checks all land before the first insert, the seat is sold {b('5')} times: {b('4')} people too many show up on Friday.
      </>
    ),
    gotcha:
      "Putting both steps in one transaction doesn't fix it by default: each buyer inserts a different booking row, so nothing collides (F18 explains why). Seat maps can be cached (F12), but the final check must happen in the database, in the same statement as the write.",
  },
  {
    title: '2. Guard 1: a unique constraint',
    definition: (
      <>
        A <T k="unique">unique constraint</T> on {code('bookings(show_id, seat_id)')} makes the database refuse a second row for the same seat of the same
        show. The losing insert fails with a duplicate key error, which your code turns into &quot;taken, pick another&quot;.
      </>
    ),
    example: (
      <>
        5 buyers insert {code('(7, 12)')} at once: the first succeeds and {b('4')} get the error, so {b('1')} ticket exists. The constraint is enforced by
        an index (F04), so checking costs about one index lookup, not a scan of all 500 bookings.
      </>
    ),
    gotcha: (
      <>
        Put the show in the key. {code('UNIQUE (seat_id)')} alone would forbid selling seat 12 for Saturday&apos;s show too. And catch the error: shown
        raw, it&apos;s a {code('500')} page that tells Ben nothing.
      </>
    ),
  },
  {
    title: '3. Guard 2: a conditional update',
    definition: (
      <>
        A <T k="conditional">conditional update</T> puts the check inside the write:{' '}
        {code('UPDATE seats SET holder = ? WHERE show_id = 7 AND seat_id = 12 AND holder IS NULL')}. The database runs check and write as one step, so only
        one buyer can turn {code('NULL')} into a name.
      </>
    ),
    example: (
      <>
        5 buyers send it within 10 ms: the first gets {b('1 row')} affected; the other {b('4')} get {b('0 rows')}, because by their turn {code('holder')}{' '}
        isn&apos;t {code('NULL')}. {b('1')} ticket, {b('5')} statements, no waiting.
      </>
    ),
    gotcha:
      'You must read the rows-affected count (how many rows the statement changed). Code that ignores it says "booked!" to all 5 buyers, which is no guard at all. It also needs one row per seat to exist before the sale (500 rows for show 7).',
  },
  {
    title: '4. Pessimistic vs optimistic: wait in line or try and check',
    definition: (
      <>
        <T k="pessimistic">Pessimistic locking</T> takes the row first ({code('SELECT … FOR UPDATE')}, F18) and makes everyone else wait.{' '}
        <T k="optimistic">Optimistic locking</T> doesn&apos;t wait: read {code('version = 7')}, then {code('UPDATE … SET version = 8 WHERE … AND version = 7')},
        and treat 0 rows as &quot;someone beat me&quot;. Card 3&apos;s {code('holder IS NULL')} is the same idea with the holder as the version. Which wins
        depends on <T k="contention">contention</T>.
      </>
    ),
    example: (
      <>
        Seat 12, 5 buyers, each holding the lock {b('50 ms')} (indicative): pessimistic serves them one by one, so the last waits 4 &times; 50 = {b('200 ms')},
        then sees &quot;taken&quot;. With a shared counter instead (500 unnumbered tickets) and optimistic retries, 5 buyers do 5 + 4 + 3 + 2 + 1 ={' '}
        {b('15')} attempts to get 5 tickets; 20 buyers do 20 &times; 21 &divide; 2 = {b('210')} attempts. On a quiet Tuesday with 1 clash in 1,000
        bookings, optimistic wastes {b('1')} attempt.
      </>
    ),
    gotcha: (
      <>
        Optimistic is cheap when clashes are rare; pessimistic is calmer when many fight over one row. Either way, never hold a lock while the buyer pays: 3
        minutes of lock is 3 minutes of everyone waiting. For &quot;any seat in row B&quot;, {code('FOR UPDATE SKIP LOCKED')} lets each buyer skip rows
        others have locked instead of queuing behind them.
      </>
    ),
  },
  {
    title: '5. Temporary holds with an expiry',
    definition: (
      <>
        A <T k="hold">hold</T> claims a seat for a few minutes while the buyer pays: {code("holder = 'ana', hold_until = now + 10 min")}. Pay in time and
        it becomes a booking; walk away and the seat is free again when the time passes. Check the expiry inside the query,{' '}
        {code('… WHERE holder IS NULL OR hold_until < now()')} (lazy expiry), so nobody waits for a cleanup job.
      </>
    ),
    example: (
      <>
        500 seats all held in the first seconds, and {b('20%')} of holders never pay (indicative): {b('100')} seats show &quot;taken&quot; but earn nothing
        for 10 minutes. They come back at 10:10 and are held again; 20% of those ({b('20')}) abandon, then {b('4')}. After {b('3')} rounds of 10 minutes,
        the last seats sell at about {b('10:30')}. Holds of 30 minutes push that to about 11:30.
      </>
    ),
    gotcha: (
      <>
        Too short hurts payers: if 10% of buyers need 3 minutes for a bank check (indicative), 2-minute holds throw out {b('50')} of 500 people
        mid-payment. When payment returns, confirm with {code("… WHERE holder = 'ana' AND hold_until > now()")}; 0 rows means the hold expired and the
        payment must be refunded (F27).
      </>
    ),
  },
  {
    title: '6. The idempotency key on the Book button',
    definition: (
      <>
        An <T k="idem">idempotency key</T> is an id the app makes <strong className="font-medium text-zinc-100">once per checkout</strong> and sends with
        every Book or Pay request, including retries. The server records it with a unique constraint next to the result; a request whose key is already
        there gets the stored result back. F15&apos;s dedupe key did this for sends; here it protects writes.
      </>
    ),
    example: (
      <>
        Ana double-taps Pay (2 requests, 80 ms apart), and her phone retries once after a 3 s timeout: {b('3')} requests. Without a key: up to {b('3')}{' '}
        charges and 3 bookings. With key {code('chk-7f3')} on all three: {b('1')} booking, and the other 2 return it. 5,000 keys &times; about 200 B ={' '}
        {b('1 MB')} a day (indicative), kept 24 h.
      </>
    ),
    gotcha:
      "A new key per tap is useless: each tap looks new. Make the key when the checkout page opens and reuse it on every retry; F15 built its key from the event for the same reason. Disabling the button helps but can't stop network retries or a second tab.",
  },
  {
    title: '7. The virtual waiting room',
    definition: (
      <>
        A <T k="room">virtual waiting room</T> lines everyone up in arrival order and admits a fixed number per second (the admit rate) to the real booking
        pages. Set the rate from what the database can serve, not from how many people are waiting. It is a single line by arrival, not a per-user rate
        limit (F07, F33).
      </>
    ),
    example: (
      <>
        5,000 students, 500 seats. Each admitted buyer costs {b('5')} database queries (seat map, hold, confirm…); the database handles {b('1,000')}/s
        (indicative), so at most 1,000 &divide; 5 = {b('200')} buyers/s. At {b('50')}/s: 250 queries/s ({b('25%')}), seats all held after 500 &divide; 50 ={' '}
        {b('10 s')}, last student admitted after 5,000 &divide; 50 = {b('100 s')}. No line: 5,000 in 10 s = 500/s &times; 5 = {b('2,500')} queries/s, 2.5&times;
        what the database can do.
      </>
    ),
    gotcha: (
      <>
        A line doesn&apos;t make seats: {b('4,500')} students still go home empty-handed, whatever the rate. Tell them as soon as every seat is held, and
        that some holds may come back at 10:10.
      </>
    ),
  },
  {
    title: '8. Overbooking: selling more on purpose',
    definition: (
      <>
        <T k="overbook">Overbooking</T> is selling more places than exist, on purpose, because some people reliably don&apos;t show up. Airlines and hotels
        do it; numbered concert seats don&apos;t. It uses the same guard with a bigger limit.
      </>
    ),
    example: (
      <>
        A 180-seat flight where 5% don&apos;t show: sell up to 180 &times; 1.05 = {b('189')}. Expected travellers: 189 &times; 0.95 = {b('179.55')}, under
        180. The guard: {code('UPDATE flights SET booked = booked + 1 WHERE id = 42 AND booked < 189')}. If 182 turn up, {b('2')} are moved to a later
        flight and paid compensation.
      </>
    ),
    gotcha:
      'Overbooking is a written rule with a limit and a plan for the extra people. Selling seat 12 twice because of a race is a bug, not overbooking: nobody chose it, and nobody planned for it.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Check that the seat is free, then book it; that\'s safe.',
    truth: (
      <>
        Both buyers&apos; checks can finish before either write. In the sandbox&apos;s <em>Seat 12, no guard</em> preset, 5 buyers checking within a few
        milliseconds get {b('5')} tickets for one seat.
      </>
    ),
  },
  {
    myth: "Disable the button after one click and duplicates can't happen.",
    truth:
      'The app may retry after a timeout, the user may open a second tab, or the first request may succeed after the phone gave up. Only the server can recognise a repeat: send an idempotency key.',
  },
  {
    myth: 'Longer holds are kinder to buyers.',
    truth: (
      <>
        With 20% abandoning, 30-minute holds keep {b('100')} seats unsold for 30 minutes and push the last sale to about {b('90')} minutes after opening,
        versus about {b('30')} with 10-minute holds.
      </>
    ),
  },
  {
    myth: 'A waiting room gets more people tickets.',
    truth: (
      <>
        500 seats sell 500 tickets with or without a line. The room keeps the database under its limit and gives a fair order; with no line, {b('3,000')}{' '}
        students got error pages instead (sandbox: <em>Doors open, no waiting room</em>).
      </>
    ),
  },
];

// ---------------------------------------------------------------- Play

export const CONCEPT: ReactNode = (
  <>
    Two panels share one page. <strong className="font-medium text-zinc-100">Seat 12 race:</strong> you pick the guard and how many buyers click seat 12
    in the same few milliseconds; the panel shows how many tickets exist for seat 12, how many buyers are told &quot;taken&quot;, and how long the last
    one waited. <strong className="font-medium text-zinc-100">The 10:00 drop:</strong> 5,000 students want 500 seats; you pick the hold time and the
    waiting room&apos;s admit rate; the panel shows database load, error pages, how long the last student waits in line, seats stuck in abandoned holds
    and when the last seat finally sells. One idea: only a check inside the database write stops a double sale, and an on-sale is timed by two numbers you
    choose: the admit rate (bounded by the database) and the hold length (bounded by slow payers).
  </>
);

export const WORKLOAD: string[] = [
  'Race: k buyers send their booking for seat 12 within the same 10 ms, every check landing before the first write. Each holds the seat-row lock 50 ms under Lock (read, decide, write or give up, commit, including round trips). Losers are told "taken" and don\'t retry seat 12.',
  'Drop: 5,000 students want 500 seats, one seat each. With the waiting room off, all 5,000 arrive in the first 10 s (500/s). With it on, students enter at the admit rate R per second.',
  'Each admitted student costs 5 database queries. The database handles 1,000 queries/s, so it serves at most 200 students/s; students beyond that get an error page (the model does not add their refreshes).',
  '20% of holds are abandoned (never paid). 10% of buyers need 3 minutes to pay (bank check); if holds are shorter than that, they lose the hold too, raising abandonment to 30%.',
  'Abandoned seats come back exactly when their hold expires (lazy expiry) and are taken again within seconds by students still trying (counted as 0 s). Each round, the same share of the re-held seats is abandoned, rounded down; the sale is done when fewer than 1 seat would be abandoned.',
  "The drop panel's numbers don't depend on the guard or k; the race panel shows what happens on any one popular seat.",
];

export const WORKLOAD_NOTE =
  'All figures are indicative toy constants chosen so the arithmetic is easy to check by hand. Real databases, payment times and crowds vary widely.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Seat 12, no guard', input: { guard: 'none', k: 5, t: 10, r: 50 } },
  { name: 'Doors open, no waiting room', input: { guard: 'conditional', k: 10, t: 10, r: 0 } },
  { name: 'Short holds, long lock line', input: { guard: 'lock', k: 20, t: 2, r: 200 } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Seat 12, no guard (None / 5 / 10 min / 50)',
    rows: [
      ['Tickets for seat 12', 'none: k = 5; 5 − 1', '5 · 4 double-sold (bad)'],
      ["Last buyer's lock wait", 'not Lock', '0 ms · no waiting'],
      ['Database load', '50 × 5 = 250; ÷ 1,000', '250 of 1,000 queries/s · 25% (ok)'],
      ['Error pages', '50 ≤ 200', '0'],
      ['Last student in line', '5,000 ÷ 50', '100 s (warn)'],
      ['Seats stuck', 'fill 500 ÷ 50 = 10 s; A = 20: 500 × 0.2 = 100, then 20, 4', '100 for 10 min (124 holds over 3 rounds)'],
      ['Last seat sold after', '10 + 3 × 10 × 60 = 10 + 1,800', '1,810 s · 30.2 min (bad)'],
    ],
  },
  {
    name: 'Doors open, no waiting room (Conditional update / 10 / 10 min / off)',
    rows: [
      ['Tickets for seat 12', 'conditional: 1; 10 − 1', '1 · 9 told "taken" (ok)'],
      ["Last buyer's lock wait", 'not Lock', '0 ms · no waiting'],
      ['Database load', 'rate = 5,000 ÷ 10 = 500/s; × 5 = 2,500', '2,500 of 1,000 queries/s · database overloaded (saturated)'],
      ['Error pages', 'served = min(500, 200) = 200; (500 − 200) × 10 s', '3,000 (bad)'],
      ['Last student in line', 'off', 'no line · everyone at once'],
      ['Seats stuck', 'fill 500 ÷ 200 = 2.5 s; A = 20', '100 for 10 min'],
      ['Last seat sold after', '2.5 + 1,800', '1,802.5 s · 30.0 min (bad)'],
    ],
  },
  {
    name: 'Short holds, long lock line (Lock / 20 / 2 min / 200)',
    rows: [
      ['Tickets for seat 12', 'lock: 1; 20 − 1', '1 · 19 told "taken" (ok)'],
      ["Last buyer's lock wait", '19 × 50', '950 ms (warn)'],
      ['Database load', '200 × 5 = 1,000; ÷ 1,000', '1,000 of 1,000 queries/s · 100% (warn; not saturated: 1,000 is not > 1,000)'],
      ['Error pages', '200 ≤ 200', '0'],
      ['Last student in line', '5,000 ÷ 200', '25 s (ok)'],
      ['Seats stuck', 'T = 2 < 3 → A = 30: 150, 45, 13, 3; kicked = 500 × 10%', '150 for 2 min · 50 payers timed out (bad)'],
      ['Last seat sold after', 'fill 500 ÷ 200 = 2.5; 2.5 + 4 × 2 × 60 = 2.5 + 480', '482.5 s (ok)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Unique constraint, k 5, 10 min, R 50 gives 1 · 4 told "taken"; lock wait 0 ms; database 250 of 1,000 · 25%; error pages 0; last in line 100 s; stuck 100 for 10 min; last seat 1,810 s · 30.2 min.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Seat 12, no guard')}: {b('5')} tickets for one seat. Switch Guard to <em>Unique constraint</em>: {b('1')} ticket, {b('4')} told
    &quot;taken&quot;. Switch to <em>Lock (FOR UPDATE)</em> and slide k to 20: still {b('1')} ticket, but the last buyer waited {b('950 ms')} before
    hearing &quot;taken&quot;. Every guard sells seat 12 once; they differ in how the losers find out.
  </>,
  <>
    Load {b('Doors open, no waiting room')}: {b('2,500')} queries/s against 1,000 and {b('3,000')} error pages. Set the admit rate to {b('200')}:{' '}
    {b('100%')}, {b('0')} errors, the last student waits {b('25 s')}. Try {b('250')}: saturated again, {b('1,000')} error pages (50/s &times; 20 s).
    Settle on {b('100')}: {b('50%')}, last student waits {b('50 s')}. The admit rate comes from the database, not the crowd.
  </>,
  <>
    Load {b('Short holds, long lock line')}: the last seat sells after {b('482.5 s')}, but {b('50')} paying students timed out mid-payment. Set Hold
    time to <em>5 min</em>: {b('0')} timed out, {b('100')} stuck for 5 min, last seat after {b('902.5 s (15.0 min)')}. Set <em>30 min</em>:{' '}
    {b('5,402.5 s (90.0 min)')}. The shortest hold that slow payers can finish wins.
  </>,
];

export const MISSION_ARITHMETIC =
  'Mission arithmetic. (1) Unique: tickets 1, rejected 4; Lock with k 20: waitMs 19 × 50 = 950, rejected 19. (2) R 200: 1,000 queries/s, served 200, errors 0, line 5,000 ÷ 200 = 25 s. R 250: 1,250 > 1,000; served 200; errPerS 50; arrivalS 5,000 ÷ 250 = 20 s; 1,000 error pages; line 20 s. R 100: 500 queries/s = 50%; line 50 s; fill 5 s; sell-out 5 + 1,800 = 1,805 s. (3) T 5: 5 ≥ 3 → A = 20, kicked 0, returns 3; 2.5 + 3 × 300 = 902.5 s. T 30: 2.5 + 3 × 1,800 = 5,402.5 s.';

// ---------------------------------------------------------------- Compare & Bridge

export const RULE_OF_THUMB: ReactNode[] = [
  'Never trust "check, then book": put the check inside the database write (a unique constraint or UPDATE … WHERE holder IS NULL) and read the rows-affected count.',
  'Hold seats for the shortest time your slowest normal payer needs, check the expiry in the query itself, and confirm the booking only if the hold is still yours.',
  'Give every checkout one idempotency key reused on every retry, and on a big sale admit buyers at a rate set by database capacity ÷ queries per buyer, with headroom.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'PostgreSQL / MySQL (oss)',
    kind: (
      <>
        Relational databases with {code('UNIQUE')} constraints, {code('UPDATE … WHERE')} row counts, {code('SELECT … FOR UPDATE')}, and{' '}
        {code('SKIP LOCKED')} (Postgres 9.5+, MySQL 8.0+)
      </>
    ),
    good: (
      <>
        The whole booking guard in one place; Postgres also has {code('EXCLUDE')} constraints that stop two room bookings with overlapping dates
      </>
    ),
    watch: 'A lock held across a slow call blocks everyone behind it; lock waits time out (MySQL\'s default is about 50 s, indicative)',
  },
  {
    tool: 'Redis SET key value NX EX 600 (oss)',
    kind: 'Sets a key only if it doesn\'t exist, with an expiry in seconds: a one-step hold that removes itself',
    good: 'Very fast holds and "who has seat 12 right now" lookups during an on-sale',
    watch: "Lives in memory; a crash or failover can lose a recent key, so it can't be the only guard: the database constraint still decides",
  },
  {
    tool: 'Amazon DynamoDB conditional writes (managed)',
    kind: (
      <>
        Writes with a {code('ConditionExpression')} such as {code('attribute_not_exists(holder)')}; a failed condition returns an error instead of writing
      </>
    ),
    good: 'Conditional-update guards on a key-value store without running a database',
    watch: (
      <>
        Its TTL feature deletes expired items lazily (can take days, indicative), so check {code('hold_until')} in the condition, not by waiting for TTL
      </>
    ),
  },
  {
    tool: 'Cloudflare Waiting Room / Queue-it (managed)',
    kind: 'Hosted virtual waiting rooms in front of your site; you set how many visitors to let in per minute or how many may be active at once',
    good: 'Arrival-order lines with no code in your app; the queue page stays up even if your site struggles',
    watch: 'You still choose the rate: set it from database capacity; per-visitor pricing and plan limits (indicative); bots join lines too',
  },
  {
    tool: 'Ticketmaster Smart Queue / Verified Fan (publicly described)',
    kind: "A ticket seller's waiting room, with pre-registration so only verified fans get a code and a place in line (indicative)",
    good: 'Very large on-sales; filtering bots before they reach the line',
    watch:
      "The 2022 Eras Tour on-sale drew far more traffic than planned and the site struggled (indicative): a line can't create seats, and millions still go home without tickets",
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-10-reservation-system',
  translations: [
    {
      intuition: 'Two friends both walk to the empty seat',
      mastery: 'Check-then-insert race: the phantom / write-skew shape on a row that doesn\'t exist yet (M09 applied)',
    },
    {
      intuition: 'The usher writes one name per seat',
      mastery: 'Database-enforced invariant: unique (event_id, seat_id), conditional UPDATE with a row-count check, EXCLUDE for date ranges',
    },
    {
      intuition: 'Jacket on the seat, cleared after 10 minutes',
      mastery: 'Hold lifecycle with a TTL and lazy expiry in the availability predicate; stranded inventory from abandoned holds',
    },
    { intuition: 'Same button press, same booking', mastery: 'Idempotent reserve API keyed by a client idempotency key' },
    {
      intuition: 'The rope line lets in what the lobby can hold',
      mastery: 'Admission control: release rate = target utilisation × DB capacity ÷ attempts per buyer, closed when inventory runs out',
    },
    { intuition: 'Sell 189 seats on a 180-seat plane', mastery: 'Overbooking policy: reserved + n ≤ total × (1 + overbook %) with a walk / bump plan' },
  ],
  changes: [
    '"Best available" makes every buyer want the same first open row, so real systems use SKIP LOCKED or one ordered writer per event, and split inventory across databases by event.',
    "The waiting room becomes signed tokens checked at the edge, with bots filtered before the line and the line closed once the remaining seats can't reach your position.",
    'Inventory sold through partners (travel sites, resellers) lags behind the real count, so the last rooms can be oversold; overbooking limits and nightly reconciliation become business policy.',
  ],
};

// ---------------------------------------------------------------- Practice & Glossary

const Q = 'f19-booking-system-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question: (
      <>
        A campus theatre app books seats with {code('SELECT holder FROM seats WHERE show_id = ? AND seat_id = ?')}, and if it&apos;s empty,{' '}
        {code('INSERT INTO bookings (show_id, seat_id, user_id) …')}. On opening night, two students turned up with tickets for seat 12. What is the best
        fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Run the SELECT a second time just before the INSERT, to be sure the seat is still free.' },
      {
        id: 'b',
        text: 'B. Add UNIQUE (show_id, seat_id) to bookings and turn the duplicate-key error into "Seat taken, pick another".',
        correct: true,
      },
      { id: 'c', text: 'C. Cache the seat map in Redis (F12) so the availability check is faster and the gap is smaller.' },
      { id: 'd', text: 'D. Add UNIQUE (seat_id) to bookings.' },
    ],
    hint: 'Where must the check happen so that nothing can slip in between the check and the write?',
    explanation: (
      <>
        The constraint makes the database itself refuse the second row for the same seat of the same show, however close together the two inserts are (B).
        A still leaves a gap between the second check and the insert: smaller, not gone. C makes the check faster but still separate from the write, and a
        cached copy can even be stale; seat maps can be cached, but the final check must hit the database. D stops the double sale but also stops seat 12
        ever being sold for a second show.
      </>
    ),
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question: (
      <>
        To be safe, the booking code runs {code('BEGIN; SELECT * FROM seats WHERE … FOR UPDATE;')}, then shows the payment page and waits for the student
        to finish (up to {b('3 minutes')}) before {code('UPDATE … ; COMMIT')}. The app has a connection pool of {b('20')} (F06). At 10:00, 20 students are
        on the payment page at once. What happens, and what is the fix?
      </>
    ),
    options: [
      { id: 'a', text: 'A. Nothing goes wrong: FOR UPDATE guarantees there\'s no double sale.' },
      {
        id: 'b',
        text: 'B. All 20 connections are held for up to 3 minutes, so every other request in the app waits for a connection; instead write a hold (holder, hold_until = now + 10 min) in a short transaction that commits in milliseconds, and confirm with a conditional update after payment.',
        correct: true,
      },
      { id: 'c', text: 'C. Switch to optimistic locking, but keep the transaction open during payment.' },
      { id: 'd', text: 'D. Raise the pool to 200 connections so the payers don\'t block anyone.' },
    ],
    hint: 'What does each payer keep while the transaction is open, and for how long?',
    explanation: (
      <>
        An open transaction holds its connection and its row lock until {code('COMMIT')}, so 20 slow payers take the whole pool for minutes (B). A short
        hold transaction frees both at once and the expiry still protects the seat. A is right about double sales and wrong about everything else: no other
        page can reach the database. C removes the lock but still keeps 20 connections busy for 3 minutes. D just moves the queue: the database has fixed
        cores (F06&apos;s myth), and anyone wanting a seat being paid for still waits minutes for its lock.
      </>
    ),
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'Students report being charged twice for one ticket. Logs show two Pay requests 80 ms apart from the same phone, and sometimes a third after a 3 s timeout. Which fix makes Pay safe?',
    options: [
      { id: 'a', text: 'A. Disable the Pay button after the first tap.' },
      { id: 'b', text: 'B. Have the app create a new idempotency key on each tap and send it with the request.' },
      {
        id: 'c',
        text: 'C. Have the app create one idempotency key when the checkout page opens, send it on every Pay request and retry, and have the server store it (unique) with the result and return that result for a repeat.',
        correct: true,
      },
      { id: 'd', text: 'D. Add UNIQUE (user_id, show_id) to bookings.' },
    ],
    hint: 'What must be the same across the double tap and the retry for the server to recognise a repeat?',
    explanation: (
      <>
        One key per checkout, reused on every attempt, lets the server see all three requests as one booking and return the first result (C). A stops the
        double tap but not the timeout retry, a second tab, or a request that succeeded after the phone gave up. B gives each tap a fresh key, so every
        request looks new: nothing is caught. D blocks the duplicate but also stops a student from ever buying a second ticket for a friend, and it says
        nothing about the double charge on the payment side (F27).
      </>
    ),
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question: (
      <>
        {b('8,000')} fans want {b('800')} seats at noon. Each admitted fan costs {b('4')} database queries, the database handles {b('2,000')} queries/s,
        and you want it at most {b('80%')} busy. What admit rate should the waiting room use, and how long does the last fan in line wait?
      </>
    ),
    options: [
      { id: 'a', text: 'A. 2,000 fans/s: the database handles 2,000 per second; the line clears in 4 s.' },
      { id: 'b', text: 'B. 400 fans/s; the last fan is admitted after 20 s.', correct: true },
      { id: 'c', text: 'C. 500 fans/s; the last fan is admitted after 16 s.' },
      { id: 'd', text: 'D. 40 fans/s, to be extra safe; the last fan is admitted after 200 s.' },
    ],
    hint: 'Queries per second the database should see ÷ queries per fan = fans per second.',
    explanation: (
      <>
        2,000 &times; 0.8 = 1,600 queries/s &divide; 4 = <strong>400</strong> fans/s; 8,000 &divide; 400 = <strong>20 s</strong> (B). A counts fans as if
        each were one query: 2,000 fans/s &times; 4 = 8,000 queries/s, 4&times; capacity. C is the 100% ceiling (2,000 &divide; 4) with no room for
        refreshes or a slow query. D is safe but makes fans wait 10&times; longer for no reason, and all 800 seats are held after just 20 s anyway.
      </>
    ),
  },
];

export const DESIGN: { prompt: ReactNode; requirements: string[]; walkthrough: ReactNode[]; rubric: string[] } = {
  prompt: (
    <>
      &quot;CampusTix&quot; sells tickets for campus events. It has {b('10,000')} users today and plans for {b('1,000,000')} (many campuses). The spring
      concert has {b('500')} numbered seats and goes on sale at {b('10:00')}; {b('5,000')} students try in the first minute, most within the first 10 s.
      Choose the guard, the hold length, the idempotency key, the waiting room&apos;s admit rate, and say how long the line takes, when every seat is held,
      how many students go home without a seat and when the last seat sells. Then redo the numbers for a {b('5,000')}-seat arena show at 1,000,000 users
      with {b('100,000')} students in the first minute.
    </>
  ),
  requirements: [
    'One PostgreSQL primary handles 1,000 queries/s; run it at ≤ 80% (indicative).',
    'Each admitted student costs 5 queries (seat map 2, hold 1, confirm 1, idempotency record 1).',
    '20% of holds are never paid; 10% of buyers need 3 minutes to pay.',
    'An idempotency record is about 200 B. Payment is a separate system (F27).',
  ],
  walkthrough: [
    <>
      {b('Without a waiting room.')} 5,000 in 10 s = {b('500')} students/s &times; 5 = {b('2,500')} queries/s, 2.5&times; what the database can do: about
      300 students/s get error pages and hit refresh, making it worse.
    </>,
    <>
      {b('Admit rate.')} 1,000 &times; 0.8 = 800 queries/s &divide; 5 = {b('160')} students/s. The last student is admitted after 5,000 &divide; 160 ={' '}
      {b('31.25 s')}; every seat is held after 500 &divide; 160 = {b('3.125 s')}. {b('4,500')} students can&apos;t get a seat: once all seats are held,
      the page says so and that some holds may return at 10:10.
    </>,
    <>
      {b('Guard.')} Create 500 rows in {code('seats')} when the concert is set up. Hold with{' '}
      {code("UPDATE seats SET holder = ?, hold_until = now() + interval '10 min' WHERE show_id = ? AND seat_id = ? AND (holder IS NULL OR hold_until < now())")}{' '}
      and treat 0 rows as &quot;taken&quot;. Keep {code('UNIQUE (show_id, seat_id)')} on {code('bookings')} as a backstop. No {code('FOR UPDATE')} held
      across payment; with 1 statement per hold there&apos;s nothing to wait for.
    </>,
    <>
      {b('Hold length.')} {b('10 minutes')}: over the 3 minutes slow payers need (2 minutes would time out 10% = {b('50')} students), and short enough to
      sell out in about half an hour. Abandoned holds: 500 &times; 0.2 = {b('100')} seats stuck until 10:10, then 20 until 10:20, then 4 until 10:30: last
      seat at about {b('10:30')} (3.1 s + 3 &times; 10 min = {b('1,803.1 s')}). Confirm after payment with{' '}
      {code('… WHERE holder = me AND hold_until > now()')}; 0 rows means refund (F27).
    </>,
    <>
      {b('Idempotency key.')} The app creates {code('checkout_id')} when the seat page opens and sends it on Hold and Pay, including retries. The server
      stores {code('idempotency_keys(key PRIMARY KEY, result, created_at)')} and returns the stored result for a repeat; keep 24 h: 5,000 &times; 200 B ={' '}
      {b('1 MB')}.
    </>,
    <>
      {b('At 1,000,000 users.')} Serve the seat map from a cache (F12), so each student costs 3 queries (hold, confirm, key), not 5: 800 &divide; 3 ={' '}
      {b('266.7')} students/s. 100,000 &divide; 266.7 = {b('375 s')} (6.25 min) for the last in line; all 5,000 seats held after 5,000 &divide; 266.7 ={' '}
      {b('18.75 s')}; {b('95,000')} go home without a seat, so close the line once every seat is held instead of making them wait 6 minutes for
      &quot;sold out&quot;. 20% abandon: {b('1,000')} seats back at +10 min. Use a hosted waiting room; splitting inventory across databases and bot
      filtering are M10.
    </>,
  ],
  rubric: [
    'You put the availability check inside the database write (conditional update or unique constraint) and said what the loser sees.',
    'You derived the admit rate from database capacity × headroom ÷ queries per student, and computed the line time and the time to hold every seat.',
    'You chose a hold length from the slow payers\' time and computed the seats stuck in abandoned holds and when the last seat sells.',
    'Your idempotency key is created once per checkout, reused on retries, stored with a unique constraint and kept for a stated time.',
    'You stated how many students go home without a seat and when they are told, at both 10,000 and 1,000,000 users.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Check-then-book race', def: DEFS.race },
  { term: 'Unique constraint', def: DEFS.unique },
  { term: 'Conditional update', def: DEFS.conditional },
  { term: 'Pessimistic locking', def: DEFS.pessimistic },
  { term: 'Optimistic locking', def: DEFS.optimistic },
  { term: 'Contention', def: DEFS.contention },
  { term: 'Hold', def: DEFS.hold },
  { term: 'Idempotency key', def: DEFS.idem },
  { term: 'Virtual waiting room', def: DEFS.room },
  { term: 'Overbooking', def: DEFS.overbook },
];
