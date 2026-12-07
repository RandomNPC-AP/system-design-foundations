import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  minor:
    'The smallest unit a currency is counted in, such as the cent for dollars or the penny for pounds; money is stored as a whole number of these (1,500 cents), never as a decimal float.',
  double:
    "A ledger where every movement of money is written as two or more entries in different accounts that add up to zero (money leaves one account and arrives in another), so a missing or extra line shows up as a total that isn't zero.",
  reversing:
    'A new ledger entry group that exactly undoes an earlier wrong one (same accounts, opposite signs); the wrong entries stay in the history and the correct ones are added after it.',
  provider:
    'A company (Stripe, Adyen, PayPal Braintree, Square) that talks to card networks and banks for you: it checks cards, moves the money, keeps a fee and pays the rest into your bank account later.',
  intent:
    "The provider's record of one payment you intend to take (amount in minor units, currency, your order id); it moves through states such as authorized, captured and refunded.",
  auth: 'The card\'s bank approving a payment and holding the amount on the card; no money has moved to you yet, and an unused hold expires after some days.',
  capture: 'Telling the provider to actually take an authorized amount; only now does money move towards you (and the fee is charged).',
  settlement:
    'The provider paying the money it collected for you, minus its fees and refunds, into your bank account, usually a day or more after capture, together with a report listing what each payout contains.',
  webhook:
    'An HTTP request the provider sends to your server when something happens (payment captured, refunded); it is retried until you answer OK, so it can arrive late, more than once, or out of order.',
  recon:
    "Comparing your own ledger, row by row, with an outside record (the provider's report or the bank statement) and flagging every difference: a row missing on one side, a row counted twice, or an amount that differs.",
} as const;

type DefKey = keyof typeof DEFS;

function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;
const b = (s: ReactNode) => <strong className="font-medium text-zinc-100">{s}</strong>;

export const SUMMARY =
  'Keep money as whole cents, write every movement twice so the books always add up to zero, follow a card payment from authorize to settled, make Pay safe to press twice, cope with provider messages that arrive twice or out of order, and tick your books against the provider report every morning.';

/** A small table used inside cards and toy sections. */
export function MiniTable({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption?: string }) {
  return (
    <div className="my-2 overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950/40">
      <table className="w-full text-left text-xs">
        {caption && <caption className="p-1.5 text-left font-medium text-zinc-100">{caption}</caption>}
        <thead>
          <tr className="text-zinc-500">
            {head.map((h) => (
              <th key={h} className="p-1.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-zinc-800 align-top">
              {r.map((c, j) => (
                <td key={j} className={j === 0 ? 'p-1.5 text-zinc-100' : 'p-1.5 font-mono tabular-nums'}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const PREREQS: ReactNode[] = [
  'From F18: a transaction saves several writes all together or not at all; the debit and credit of a transfer belong in one.',
  'From F19: an idempotency key is created once per checkout and sent with every Pay request and retry, so a repeat returns the first result.',
  'From F14 and F15: queues and providers deliver at least once, so the same message can arrive twice, and a dedupe key lets you skip the repeat.',
];

export const TOY_NOTE: ReactNode = (
  <>
    All fees, settlement delays, refund and duplication rates are {b('indicative')} toy constants, chosen so the arithmetic is easy to check by hand. The
    provider fee in this chapter is {b('2% + 10¢')} (real card fees are often nearer 3% + 30¢, indicative). Every float result quoted is the exact output
    of JavaScript double arithmetic, checked with Node.
  </>
);

export const ANALOGY: ReactNode =
  'The parent volunteer who runs the school-trip money writes every £20 payment twice: once as "out of the Smith family\'s column" and once as "into the trip fund", so every page adds up to zero and a forgotten line shows up at once. A mistake is never rubbed out; it gets a new correcting line underneath, so anyone can see what happened. At the end of the month the treasurer ticks each line against the bank statement, and a parent who taps "pay" twice on the school app must still pay only once. The analogy breaks down on speed and distance: the "bank statement" comes from a provider you don\'t control, and its letters can arrive twice or in the wrong order.';

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: "Money bugs are silent. A float adds 0.1 + 0.2 and gets 0.30000000000000004; a balance column that is overwritten keeps no trace of why it changed; a retried \"Pay\" charges a student twice; the provider's message that a payment was refunded arrives before the one saying it was paid.",
  },
  {
    label: 'Fix',
    body: "Store whole cents. Record every movement as entries that sum to zero, never edit them, and derive balances by adding entries up. Give each charge one idempotency key that the provider also sees. Handle provider messages by event id and only ever move a payment forward. Every morning, match your ledger row by row against the provider's report.",
  },
  {
    label: 'When not to use it',
    body: "A club collecting £5 subs in cash once a term needs a spreadsheet, not a ledger service. Even with a provider, a small shop can lean on the provider's dashboard until it must answer \"where did this cent go?\"",
  },
];

/* ---------- Toy setup and tables (Learn) ---------- */

export interface ToyTable {
  title: string;
  note?: ReactNode;
  head: string[];
  rows: ReactNode[][];
}

export const TOY_SETUP: ReactNode = (
  <>
    Toy setup: ClubHub (F01, F20) now has a shop for club merch. {b('Ana')} buys a chess-club T-shirt for {b('$15.00 = 1,500 cents')}. The shop takes cards
    through a <T k="provider">payment provider</T> that charges {b('2% + 10¢')} per captured charge (1,500 × 2% = 30 + 10 = {b('40¢')}) and pays out{' '}
    {b('2 days')} later. The shop&apos;s ledger has four accounts (columns of money). A minus means money left that account, a plus means it arrived.
  </>
);

export const TOY_TABLES: ToyTable[] = [
  {
    title: 'The four accounts',
    head: ['Account', 'What it tracks'],
    rows: [
      [code('customers'), 'money customers have paid us (goes negative as they pay)'],
      [code('provider_balance'), "money the provider holds for us and hasn't paid out yet"],
      [code('fees'), 'fees the provider kept'],
      [code('bank'), 'money in our real bank account'],
    ],
  },
  {
    title: "Ana's capture and payout: entries by group",
    note: 'Group 1 is written in one local transaction (F18). Add every entry in the ledger: always 0. Money leaving an account is a minus, arriving is a plus.',
    head: ['Group', 'Account', 'Amount (¢)', 'Why'],
    rows: [
      ['G1', 'customers', '−1,500', 'Ana paid'],
      ['G1', 'provider_balance', '+1,500', 'provider holds it'],
      ['G1', 'provider_balance', '−40', 'provider keeps its fee'],
      ['G1', 'fees', '+40', 'the fee, as its own entry'],
      ['', 'sum of G1', '0', '−1,500 + 1,500 − 40 + 40'],
      ['G2', 'provider_balance', '−1,460', '2 days later: payout'],
      ['G2', 'bank', '+1,460', 'arrives in our bank'],
      ['', 'provider_balance now', '0', '1,500 − 40 − 1,460'],
    ],
  },
  {
    title: 'Floats vs whole cents (card 1)',
    note: 'Each float result is the exact output of JavaScript doubles checked with Node. In cents every line is exact.',
    head: ['Sum', 'Float result', 'In cents'],
    rows: [
      ['0.1 + 0.2', '0.30000000000000004 (so === 0.3 is false)', '10 + 20 = 30'],
      ['0.1 added 1,000 times', '99.9999999999986', '10 × 1,000 = 100,000'],
      ['0.29 × 100, then Math.floor', '28.999999999999996 → 28¢', '29'],
      ['$10.00 split 3 ways', '—', '333 + 333 + 334 = 1,000'],
    ],
  },
  {
    title: 'Fixing a wrong entry with reversing entries (card 3)',
    note: 'Staff posted 1,050 instead of 1,500. provider_balance = 1,050 − 1,050 + 1,500 = 1,500, and the 6 rows show what went wrong and when. An UPDATE to 1,500 would give the same number with 0 rows of history.',
    head: ['Group', 'Account', 'Amount (¢)', 'Role'],
    rows: [
      ['G7', 'customers', '−1,050', 'the mistake'],
      ['G7', 'provider_balance', '+1,050', 'the mistake'],
      ['G8', 'customers', '+1,050', 'reversal of G7'],
      ['G8', 'provider_balance', '−1,050', 'reversal of G7'],
      ['G9', 'customers', '−1,500', 'the correct entry'],
      ['G9', 'provider_balance', '+1,500', 'the correct entry'],
    ],
  },
  {
    title: "Day-1 settlement arithmetic (card 5)",
    note: 'Three shirts captured, one refunded the same day (this toy provider keeps its 40¢ fee). If you recorded only sales you would expect 3,000¢ and wonder where 120¢ went.',
    head: ['Line', 'Arithmetic', 'Cents'],
    rows: [
      ['Captured', '3 × 1,500', '4,500'],
      ['Fees', '3 × 40', '120'],
      ['Refund', '1 × 1,500', '1,500'],
      ['Payout on day 3', '4,500 − 120 − 1,500', '2,880'],
    ],
  },
  {
    title: "Yesterday's reconciliation (card 8): ticking 10 captures",
    note: 'Provider total 5,308¢; ledger total 5,239¢: off by 69¢ (= −320 + 250 + 1). The total alone cannot tell you which orders; the rows find 3 mismatches.',
    head: ['Order', 'Provider report', 'Your ledger', 'Result'],
    rows: [
      ['1, 2, 4, 6, 7, 9, 10', '1,500 · 435 · 1,200 · 115 · 800 · 600 · 60', 'same', '7 matched'],
      ['3', '28', '29', 'amount differs by 1¢'],
      ['5', '250', '250, 250', 'duplicate'],
      ['8', '320', '—', 'missing (webhook lost)'],
    ],
  },
];

export const TRACE_TITLE = "Toy setup: Ana's $15.00 T-shirt, order 41.";

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Create intent',
    detail: (
      <>
        The shop saves order 41 and asks the provider for a <T k="intent">payment intent</T> of {b('1,500')} cents (an integer in the{' '}
        <T k="minor">minor unit</T>, never {code('15.0')}), sending idempotency key {code('order-41')}. Ledger: {b('0')} entries; nothing has moved yet.
      </>
    ),
  },
  {
    label: 'Authorize',
    detail: (
      <>
        Ana enters her card. The provider checks it with her bank and puts a {b('1,500¢')} hold on her card (an <T k="auth">authorization</T>). She sees
        &quot;pending&quot;; the shop still has {b('$0')}. Ledger: still {b('0')} entries.
      </>
    ),
  },
  {
    label: 'Capture',
    detail: (
      <>
        The T-shirt ships, so the shop captures (<T k="capture">capture</T>). The provider takes 1,500¢ and keeps a 40¢ fee, then calls the shop&apos;s{' '}
        <T k="webhook">webhook</T> (event {code('evt_9')}). One transaction writes 4 entries to the <T k="double">double-entry ledger</T>: customers{' '}
        {b('−1,500')}, provider_balance {b('+1,500')}, provider_balance {b('−40')}, fees {b('+40')}. Sum: {b('0')}.
      </>
    ),
  },
  {
    label: 'Same event again',
    detail: (
      <>
        The provider didn&apos;t get the shop&apos;s &quot;OK&quot; in time and resends {code('evt_9')}. The shop finds {code('evt_9')} already recorded and
        skips it: {b('0')} new entries, provider_balance stays {b('1,460')}.
      </>
    ),
  },
  {
    label: 'Settle and tick',
    detail: (
      <>
        2 days later <T k="settlement">settlement</T> pays {b('1,460¢')} into the bank: provider_balance {b('−1,460')}, bank {b('+1,460')}, so
        provider_balance is {b('0')}. Next morning&apos;s <T k="recon">reconciliation</T> finds the capture, the fee and the payout in the provider&apos;s
        report: {b('3')} rows matched, {b('0')} mismatches.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: '1. Money is whole cents, never floats',
    definition: (
      <>
        Store every amount as an integer count of the currency&apos;s <T k="minor">minor unit</T>: $15.00 is {code('1500')} cents in a {code('BIGINT')}{' '}
        column. A float (floating-point number) stores binary fractions, and most decimal amounts like 0.1 can&apos;t be written exactly in binary, so every
        sum is very slightly off.
      </>
    ),
    example: (
      <>
        {code('0.1 + 0.2')} gives {b('0.30000000000000004')}, so {code('0.1 + 0.2 === 0.3')} is {b('false')}. Adding 0.1 a thousand times gives{' '}
        {b('99.9999999999986')}, not 100. Convert $0.29 to cents with {code('Math.floor(0.29 * 100)')}: 0.29 × 100 is {b('28.999999999999996')}, so you
        charge {b('28¢')}. In cents: 10 + 20 = 30, 1,000 × 10 = 100,000, and 29 is 29.
      </>
    ),
    gotcha: (
      <>
        Dividing still needs a rule. Split $10.00 three ways: 1,000 ÷ 3 = 333 remainder 1, so the shares are {b('333, 333 and 334')}, adding back to exactly
        1,000. And not every currency has 100 minor units (the yen has none, some have 1,000; named only), so store the currency next to the amount.
      </>
    ),
  },
  {
    title: '2. Double-entry: every movement written twice',
    definition: (
      <>
        A <T k="double">double-entry ledger</T> records each movement as a group of entries in different accounts that sum to zero: money leaves one account
        (−) and arrives in another (+). Accountants call the two sides debit and credit; this chapter uses − and + to keep the arithmetic plain.
      </>
    ),
    example: (
      <>
        Ana&apos;s capture: customers −1,500, provider_balance +1,500, provider_balance −40, fees +40 → −1,500 + 1,500 − 40 + 40 = {b('0')}. Write all 4
        entries in one local transaction (F18) so none is ever saved alone. Add up every entry in the ledger: always {b('0')}. If someone&apos;s code writes
        only the +1,500, the total becomes {b('+1,500')} and an alarm can say so.
      </>
    ),
    gotcha:
      'Zero proves the entries balance, not that they are right. Posting the same capture twice adds two balanced groups: the total is still 0 but you think you have twice the money. That is what reconciliation (card 8) catches.',
  },
  {
    title: '3. Balances are sums; mistakes get a reversing entry',
    definition: (
      <>
        An account&apos;s balance is never stored as the truth; it is derived: {code("SELECT SUM(amount) FROM entries WHERE account = 'provider_balance'")}.
        Entries are append-only. A mistake is fixed with a <T k="reversing">reversing entry</T>: a new group with the opposite signs, followed by the correct
        one. You never run {code('UPDATE')} or {code('DELETE')} on entries.
      </>
    ),
    example: (
      <>
        Staff posted Ana&apos;s shirt as 1,050 instead of 1,500: group G7 = customers −1,050, provider_balance +1,050. Fix: G8 = customers +1,050,
        provider_balance −1,050 (the reversal), then G9 = customers −1,500, provider_balance +1,500. provider_balance = 1,050 − 1,050 + 1,500 ={' '}
        {b('1,500')}, and the {b('6')} rows show what went wrong and when. An {code('UPDATE')} to 1,500 would give the same number with {b('0')} rows of
        history.
      </>
    ),
    gotcha:
      'Summing millions of entries on every page view is slow, so real systems also keep a cached balance per account, updated in the same transaction as the entries (F18). The cache is a convenience; the entries stay the truth, and the cache can be rebuilt from them.',
  },
  {
    title: '4. The provider, the payment intent, and authorize vs capture',
    definition: (
      <>
        You can&apos;t take money from a card yourself; a <T k="provider">payment provider</T> does, the way F15&apos;s notification provider delivers
        pushes. You start with a <T k="intent">payment intent</T>, the provider&apos;s record of one payment. <T k="auth">Authorization</T> checks the card
        and holds the money; <T k="capture">capture</T> actually takes it.
      </>
    ),
    example: (
      <>
        A pre-order for a $15.00 shirt that ships in 3 days: authorize {b('1,500¢')} today (the hold), capture when it ships. If it turns out to be out of
        stock, cancel the authorization: the hold disappears, {b('0')} money moved, {b('0¢')} fee, nothing to refund. Capture immediately and cancel later,
        and you must refund 1,500¢ and (with this toy provider) still lose the {b('40¢')} fee.
      </>
    ),
    gotcha:
      'A hold doesn\'t last forever: unused authorizations expire after some days (often about 7, indicative), so capture soon or authorize again. And "authorized" is not "paid": ship only after capture succeeds.',
  },
  {
    title: '5. Settlement, refunds and fees as their own entries',
    definition: (
      <>
        After capture the money sits with the provider. <T k="settlement">Settlement</T> is the provider paying it into your bank, minus fees and refunds,
        days later, with a settlement report listing every row. A refund sends captured money back to the customer. Each is its own entry group, and a fee
        is never hidden inside another number.
      </>
    ),
    example: (
      <>
        Day 1: three shirts captured, 3 × 1,500 = 4,500¢, fees 3 × 40 = 120¢; one is refunded the same day (−1,500¢; this toy provider keeps its 40¢ fee).
        Payout on day 3: 4,500 − 120 − 1,500 = {b('2,880¢')}. Entries for the payout: provider_balance −2,880, bank +2,880. If you recorded only sales, you
        would expect {b('3,000¢')} and wonder where {b('120¢')} went.
      </>
    ),
    gotcha:
      "Fee rules differ: some providers keep the fee on a refund, some fees depend on the card, and some are charged monthly. Take the fee from the provider's event or report, not from your own formula, and post it as its own entry.",
  },
  {
    title: '6. An idempotency key on "charge"',
    definition: (
      <>
        F19&apos;s idempotency key, made once per order and reused on every retry, protects your own database. For a payment the same key is{' '}
        {b('also sent to the provider')} (Stripe&apos;s {code('Idempotency-Key')} header). The provider stores it with the result, so a second &quot;charge
        1,500¢&quot; with key {code('order-41')} returns the first charge instead of making a new one, even if your server crashed before saving the first
        reply.
      </>
    ),
    example: (
      <>
        Ana taps Pay, the phone times out after 10 s and the app resends; she then taps Pay again: {b('3')} requests. No key: up to {b('3')} charges,
        4,500¢. A new key per tap: the resend is caught, the second tap isn&apos;t: {b('2')} charges. Key {code('order-41')} on all three: {b('1')} charge
        of 1,500¢, and the other two get the same answer.
      </>
    ),
    gotcha:
      'Checking "does order 41 already have a payment?" in your database first is not enough: two requests can both check before either saves (F19\'s race), and a crash after the provider charged but before you saved leaves no row to find. Providers also forget keys after a while (about 24 hours at Stripe, indicative), so a retry days later counts as new.',
  },
  {
    title: '7. Webhooks: late, twice, or out of order',
    definition: (
      <>
        The provider tells you what happened by calling your server: a <T k="webhook">webhook</T>. It retries until you answer {code('200 OK')}, so the same
        event can arrive twice (at least once, F14), and two events can arrive in either order. Handle each event once by its event id (a dedupe key, F15),
        and let a payment&apos;s state only move forward: created → authorized → captured → refunded.
      </>
    ),
    example: (
      <>
        Order 9 ($6.00) is captured, then refunded a minute later. Deliveries: {code('refunded')}, then {code('captured')}. A naive handler that ignores a
        refund for an order it hasn&apos;t seen captured drops the refund, then marks the order {b('captured')}: the shop thinks it is owed {b('600¢')} more
        and the order shows &quot;paid&quot;. The safe handler records both events (both moved money) and keeps the state at {b('refunded')}, since captured
        comes before refunded.
      </>
    ),
    gotcha:
      'Answer the webhook fast and do slow work afterwards (F06): a handler that takes 30 s gets the event resent while it is still working. Some providers resend for days (about 3 at Stripe, indicative), so keep processed event ids at least that long.',
  },
  {
    title: '8. Reconciliation: tick every line against the provider',
    definition: (
      <>
        <T k="recon">Reconciliation</T> is the treasurer ticking lines against the bank statement. Every morning, match each row of the provider&apos;s
        report to your ledger by payment id and flag three kinds of mismatch: {b('missing')} (on one side only), {b('duplicate')} (counted twice),{' '}
        {b('amount differs')}. Someone then fixes each with a new entry.
      </>
    ),
    example: (
      <>
        Yesterday&apos;s 10 captures:
        <MiniTable
          head={['Order', 'Provider report', 'Your ledger', 'Result']}
          rows={[
            ['1, 2, 4, 6, 7, 9, 10', '1,500 · 435 · 1,200 · 115 · 800 · 600 · 60', 'same', '7 matched'],
            ['3', '28', '29', 'amount differs by 1¢'],
            ['5', '250', '250, 250', 'duplicate'],
            ['8', '320', '—', 'missing (webhook lost)'],
          ]}
        />
        Provider total 5,308¢; ledger total 5,239¢: off by {b('69¢')} (= −320 + 250 + 1). The total alone can&apos;t tell you which orders; the rows find{' '}
        {b('3')} mismatches.
      </>
    ),
    gotcha:
      'Matching only daily or monthly totals hides errors that cancel out: a $6.00 order posted twice and another $6.00 order never posted give identical totals. Match row by row, and do it daily: a student charged twice notices within days, not at month end.',
  },
];

export const MYTHS: { myth: string; truth: ReactNode }[] = [
  {
    myth: 'Use a float for money and round when you display it.',
    truth: (
      <>
        The rounding happens too late: code that turns $0.29 into cents with {code('Math.floor(0.29 * 100)')} charges 28¢, and in the sandbox three such
        prices leave your books 3¢ away from the provider&apos;s. Store integers in cents from the start.
      </>
    ),
  },
  {
    myth: "When the provider says 'payment succeeded', the money is in the bank.",
    truth: (
      <>
        It is captured at the provider. It reaches your bank days later, minus fees and refunds: Ana&apos;s $15.00 arrives as {b('$14.60')}, two days later.
      </>
    ),
  },
  {
    myth: 'Each webhook arrives once, in the order things happened.',
    truth: (
      <>
        Webhooks are retried until you answer, so duplicates are normal, and a refund can arrive before the capture it undoes. In the sandbox a naive
        handler double-counts one $2.50 order and loses one $6.00 refund: {b('835¢')} off.
      </>
    ),
  },
  {
    myth: "If our total matches the provider's total, our books are right.",
    truth: (
      <>
        Errors can cancel: one order posted twice and another never posted give the same total. Only matching row by row finds both.
      </>
    ),
  },
];

/* ---------- Play ---------- */

export const CONCEPT =
  "ClubHub shop's Friday. You choose how amounts are stored, how the books are kept, how the Pay button's idempotency key is made, and how the webhook handler treats repeated and out-of-order events. The sandbox replays the same fixed day of 10 orders and shows what the provider actually charged and pays out, what your books think you are owed, how many customers were charged twice, whether the ledger still sums to zero, each order's final state, and what the next morning's reconciliation finds.";

export const IDEA: ReactNode =
  'cents, double entries, one key per order and a forward-only webhook handler each remove one class of money bug, and reconciliation is how you find whichever one you forgot.';

export const FLOAT_NOTE =
  'Float dollars is how float money bugs typically look: amounts sent with Math.floor(price × 100), and the ledger posting our own float price rather than the provider\'s cents. A careful float user would use Math.round and see no truncation on this day, but would still drift on long sums.';

export const SCRIPT_NOTE: ReactNode = (
  <>
    Fee per captured charge, in integer cents (indicative): {code('fee(A) = floor((2 × A + 50) / 100) + 10')} (2% rounded to the nearest cent, halves up,
    plus 10¢). The provider keeps the fee when an order is refunded. The payout is sent the next business day; the sandbox shows the day&apos;s settlement
    report. Float × 100 values, checked in Node: 4.35 × 100 = 434.99999999999994; 0.29 × 100 = 28.999999999999996; 1.15 × 100 = 114.99999999999999; the
    other seven are exact. The three truncated amounts keep the same fee: 434 → 19, 28 → 11, 114 → 12.
  </>
);

export const SCRIPT_HEAD = ['Order', 'Item', 'Price', 'Cents', 'Math.floor(price × 100)', 'Fee', 'What happens'];
export const SCRIPT_ROWS: string[][] = [
  ['1', 'T-shirt', '$15.00', '1,500', '1,500', '40', 'normal'],
  ['2', 'Badge set', '$4.35', '435', '434', '19', 'normal'],
  ['3', 'Sticker', '$0.29', '29', '28', '11', 'normal'],
  ['4', 'Event ticket', '$12.00', '1,200', '1,200', '34', 'the request times out; the HTTP library resends the same request once'],
  ['5', 'Tote bag', '$2.50', '250', '250', '15', 'its captured webhook is delivered twice'],
  ['6', 'Keyring', '$1.15', '115', '114', '12', 'normal'],
  ['7', 'Mug', '$8.00', '800', '800', '26', 'the customer double-taps Pay (two taps)'],
  ['8', 'Notebook', '$3.20', '320', '320', '16', 'normal'],
  ['9', 'Poster', '$6.00', '600', '600', '22', 'refunded in full the same day; its refunded webhook arrives before its captured one'],
  ['10', 'Pin', '$0.60', '60', '60', '11', 'normal'],
  ['', 'Total', '', '5,309', '5,306', '206', ''],
];

export const DELIVERY_ORDER =
  'c1, c2, c3, c4, [c4b], c5, c6, c5 (repeat), c7, [c7b], c8, r9, c9, c10. One captured event per provider charge, one refunded event; the extra charges 4b and 7b exist only when the key setting lets them through.';

export const CONTROL_HELP = {
  money: 'Store prices as decimal floats (and convert with Math.floor(price × 100) when charging) or as whole cents.',
  book: 'One balance number updated per payment (fees not recorded), or entries that sum to zero with fees as their own entries.',
  key: 'What the app sends to the provider with each charge; a repeat with a known key returns the first charge.',
  hook: 'How your server treats repeated and out-of-order provider events.',
};

export const BOOK_NOTE =
  'The single column models the first version people usually write: balance += amount on each captured webhook. A column that also subtracted fees would match the payout; its remaining weaknesses (no history, totals-only reconciliation, no zero check) show in the metrics and events. The bank account stays at 0 here because the payout is shown as a number, not as entries.';

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Floats and one balance column', input: { money: 'float', book: 'column', key: 'order', hook: 'safe' } },
  { name: 'Retries without a key', input: { money: 'cents', book: 'double', key: 'none', hook: 'safe' } },
  { name: 'Naive webhook handler', input: { money: 'cents', book: 'double', key: 'order', hook: 'naive' } },
];

export const PRESET_TABLES: { name: string; rows: [string, string, string][] }[] = [
  {
    name: 'Floats and one balance column (Float dollars / Balance column / One key per order / Dedupe + forward-only)',
    rows: [
      ['Provider charges', '10 charges; amounts sent 5,309 − 3 (orders 2, 3, 6 truncated) = 5,306; fees 206', ''],
      ['Provider pays out', '5,306 − 206 − 600', '$45.00'],
      [
        'Your books expect',
        'balance = 15 + 4.35 + 0.29 + 12 + 2.5 + 1.15 + 8 + 3.2 + 6 + 0.6 − 6 = 47.09 (double: 47.09) → 4,709¢; 4,709 − 4,500',
        '$47.09 · 209¢ ($2.09) off (bad): 206¢ of unrecorded fees + 3¢ of truncation',
      ],
      ['Customers charged twice', 'one key per order', '0'],
      ['Ledger sums to zero', 'single column', "can't check (warn)"],
      ['Order states', 'safe handler', '10 of 10 correct'],
      ['Reconciliation', 'column', 'totals only: off by 209¢, rows unknown (warn)'],
    ],
  },
  {
    name: 'Retries without a key (Integer cents / Double-entry / No key / Dedupe + forward-only)',
    rows: [
      ['Provider charges', '12: orders 1–10 + 4b (1,200¢, fee 34) + 7b (800¢, fee 26); captures 5,309 + 2,000 = 7,309; fees 206 + 60 = 266', ''],
      ['Provider pays out', '7,309 − 266 − 600', '$64.43'],
      ['Your books expect', 'each capture event posted once, including 4b and 7b: provider_balance = 7,309 − 266 − 600 = 6,443', '$64.43 · matches (ok)'],
      ['Customers charged twice', '12 − 10', '2 (order 4, order 7) (bad)'],
      ['Ledger sums to zero', 'every group balanced', 'yes · 0¢'],
      ['Order states', '', '10 of 10 correct'],
      ['Reconciliation', '13 report rows; orders 4 and 7 each have 2 captures', '2 mismatches in 13 rows: 2 duplicate · 0 missing · 0 amount (bad)'],
    ],
  },
  {
    name: 'Naive webhook handler (Integer cents / Double-entry / One key per order / Naive)',
    rows: [
      ['Provider charges', '10 charges, 5,309¢, fees 206', ''],
      ['Provider pays out', '5,309 − 206 − 600', '$45.03'],
      [
        'Your books expect',
        'captures posted 5,309 + 250 (c5 twice) = 5,559; fees posted 206 + 15 = 221; refund r9 ignored (order 9 not yet captured) → 5,559 − 221 = 5,338; 5,338 − 4,503 = 835 = (250 − 15) + 600',
        '$53.38 · 835¢ ($8.35) off (bad)',
      ],
      ['Customers charged twice', '', '0'],
      ['Ledger sums to zero', 'every posted group balanced', 'yes · 0¢ (the bug is invisible to this check)'],
      ['Order states', 'r9 ignored, then c9 sets captured', '9 of 10 · order 9 shows captured, refunded at provider (bad)'],
      ['Reconciliation', '11 report rows; c5 in ledger twice; r9 in report, not in ledger', '2 mismatches in 11 rows: 1 duplicate · 1 missing · 0 amount (bad)'],
    ],
  },
];

export const DEFAULT_NOTE =
  'Default state (no preset): Integer cents, Double-entry, One key per order, Dedupe + forward-only → provider pays $45.03, books $45.03 · matches, charged twice 0, ledger yes · 0¢, states 10 of 10 correct, reconciliation 0 mismatches in 11 provider rows.';

export const MISSIONS: ReactNode[] = [
  <>
    Load {b('Floats and one balance column')}: your books expect {b('$47.09')} but the provider pays {b('$45.00')}: {b('209¢')} off, and reconciliation
    can only say &quot;totals differ&quot;. Switch Money type to <em>Integer cents</em>: {b('206¢')} off, exactly the day&apos;s fees. Switch Bookkeeping to{' '}
    <em>Double-entry ledger</em>: {b('0¢')}, the ledger sums to {b('0')} and reconciliation ticks all {b('11')} rows.
  </>,
  <>
    Load {b('Retries without a key')}: books and provider agree ({b('$64.43')}), yet {b('2')} customers were charged twice; only reconciliation&apos;s{' '}
    {b('2 duplicates')} reveal it. Set the key to <em>New key per tap</em>: {b('1')} (the double-tapped order 7; the library&apos;s resend reused its
    key). Set <em>One key per order</em>: {b('0')}, and the payout drops to {b('$45.03')}.
  </>,
  <>
    Load {b('Naive webhook handler')}: {b('835¢')} off and order 9 shows &quot;captured&quot; although it was refunded. Switch the handler to{' '}
    <em>Dedupe by event id + forward-only</em>: {b('0¢')}, {b('10 of 10')} states. Now switch Money type to <em>Float dollars</em>: the provider pays{' '}
    {b('$45.00')}, your books say {b('45.03000000000001')}, {b('3¢')} off, and reconciliation flags {b('3')} amount mismatches (orders 2, 3, 6).
  </>,
];

export const MISSION_ARITHMETIC =
  'Arithmetic for the missions (rows of the outcome table below). (1) float/column/order/safe: 4,709 − 4,500 = 209; cents/column/order/safe: 4,709 − 4,503 = 206 = Σ fees; cents/double/order/safe: 4,503 − 4,503 = 0. (2) cents/double/tap/safe: charges 11, payout 5,309 + 800 − (206 + 26) − 600 = 5,277; double-charged 1. order: 4,503. (3) cents/double/order/safe: 0; float/double/order/safe: payout 5,306 − 206 − 600 = 4,500, books round(45.03000000000001 × 100) = 4,503, off 3.';

export const OUTCOME_NOTE =
  'The ledger sum is 0 in every double-entry row (also under float, because each group\'s + and − cancel exactly as they are added in order) and "can\'t check" in every column row. Raw float books (double-entry, safe, none / tap / order key): 64.42999999999999, 52.77000000000001, 45.03000000000001. Recon = duplicate / missing / amount; T = totals only.';

/* ---------- Compare & Bridge ---------- */

export const RULE_OF_THUMB: string[] = [
  'Store money as integer minor units with a currency, record every movement as entries that sum to zero in one local transaction, and fix mistakes with reversing entries, never UPDATE.',
  'Authorize when the customer pays, capture when you deliver, send one idempotency key per order to the provider, and treat webhooks as possibly repeated and out of order: dedupe by event id, move states only forward.',
  "Reconcile row by row against the provider's report every day, record fees and refunds as their own entries, and give every mismatch an owner.",
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: ReactNode; good: ReactNode; watch: ReactNode }[] = [
  {
    tool: 'Stripe (managed)',
    kind: 'Payment provider with PaymentIntents (authorize, capture, refund), an Idempotency-Key header and signed webhooks',
    good: 'Clear API and docs; separate authorize and capture; test mode; daily payout reports',
    watch: 'Keys may be forgotten after about 24 h; webhooks are retried for days and not guaranteed in order; amounts are integers in minor units',
  },
  {
    tool: 'Adyen / PayPal Braintree (managed)',
    kind: 'Payment providers popular with larger merchants and marketplaces',
    good: 'Many countries and payment methods; detailed settlement reports',
    watch: "Different names for the same steps; notification and key rules differ from Stripe's, so read their docs rather than assume",
  },
  {
    tool: 'Square (managed)',
    kind: 'Payments for in-person and online sellers, card readers included',
    good: 'Cafés and shops with physical tills plus online orders',
    watch: 'Fees and payout timing depend on plan and country; reconcile in-person and online together',
  },
  {
    tool: 'TigerBeetle (oss)',
    kind: 'A database built only for double-entry accounting: accounts and transfers that always balance',
    good: 'Very high transfer rates; balance checks and idempotent transfer ids built in',
    watch: 'Not a general database: store order details elsewhere; a new system for the team to run',
  },
  {
    tool: 'Modern Treasury / Formance (managed / oss)',
    kind: 'Ledger services you call over an API, with reconciliation tools',
    good: 'Double-entry ledgers without building your own; payment and bank matching',
    watch: 'Another vendor in the money path; you still design accounts and fix mismatches yourself',
  },
  {
    tool: 'PostgreSQL BIGINT cents (oss)',
    kind: <>Your own entries table: {code('(group_id, account, amount_cents BIGINT, currency, created_at)')}</>,
    good: 'Fits the database you already run; one local transaction per entry group; NUMERIC if you need fractions of a cent',
    watch: 'Nothing stops an UPDATE unless you revoke it; summing millions of entries needs a cached balance; never REAL / DOUBLE PRECISION for money',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-18-payments-ledger',
  translations: [
    { intuition: '"Write every £20 twice so the page sums to zero"', mastery: 'Double-entry journal: lines per journal entry sum to zero; clearing accounts that must return to zero' },
    { intuition: '"Never rub out; add a correcting line"', mastery: 'Append-only immutable journal; reversing entries; balances derived or cached with a version' },
    { intuition: '"Tapping Pay twice charges once"', mastery: 'Purchase-scoped idempotency key, PSP key retention window, unknown outcome as an explicit state' },
    { intuition: '"The provider\'s letters can come twice or out of order"', mastery: 'At-least-once, unordered webhooks; dedupe by event id; monotonic payment state machine' },
    { intuition: '"Hold now, take the money when it ships"', mastery: "Authorize at checkout, capture at the pivot (M17's ordering, applied)" },
    {
      intuition: '"Tick each line against the bank statement"',
      mastery: 'Per-transaction reconciliation; three-way match ledger ↔ PSP report ↔ bank settlement; categorised breaks with owners',
    },
  ],
  changes: [
    "One account (the shop's provider balance) receives every sale, so it becomes a hot row; real ledgers split it into sub-accounts or batch postings.",
    'A timeout leaves the charge\'s outcome unknown, so "unknown" becomes a real payment state that a sweeper resolves by asking the provider with the same key, before the provider forgets it.',
    "Reconciliation runs hourly against both the provider's report and the bank's settlement, with categorised breaks, aged-break alerts and an owner for every one.",
  ],
};

/* ---------- Practice ---------- */

const Q = 'f27-payments-ledger-101-q';

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${Q}1`,
    kind: 'scenario',
    question:
      "A campus café app stores prices as JavaScript numbers in dollars and sends Math.floor(price * 100) to its payment provider. Finance finds that a $1.15 muffin is often charged as $1.14, and the daily total in the app never exactly equals the provider's. What is the best fix?",
    options: [
      { id: 'a', text: 'A. Use Math.round(price * 100) instead of Math.floor and keep prices as floats.' },
      { id: 'b', text: 'B. Store prices and every amount as integer cents (115) end to end, converting to dollars only for display.', correct: true },
      { id: 'c', text: 'C. Store prices with more decimal places, such as 1.150000, so the float is more exact.' },
      { id: 'd', text: "D. Allow a 1¢ tolerance per order when comparing the app's total with the provider's." },
    ],
    hint: 'Can 1.15 be stored exactly as a binary fraction? What can be stored exactly?',
    explanation:
      "Integers are exact, so 115 + 435 is always 550 and nothing is lost on the way to the provider (B). A fixes this truncation, but sums of floats still drift (1,000 × 0.1 = 99.9999999999986) and every comparison needs care. C changes nothing: 1.15 and 1.150000 are the same double. D hides the bug and also hides real 1¢ mismatches that reconciliation should find.",
  },
  {
    id: `${Q}2`,
    kind: 'scenario',
    question:
      "The café's checkout calls the provider's \"charge\" endpoint. On a slow network the app times out after 10 s, shows \"Try again\", and the student taps Pay again. Some students are charged twice. Which change makes the charge happen once?",
    options: [
      { id: 'a', text: 'A. When the app times out, mark the payment as failed so the student can safely pay again.' },
      { id: 'b', text: 'B. Before charging, check your database for an existing payment for the order and skip the call if there is one.' },
      {
        id: 'c',
        text: 'C. Create one idempotency key when the order is created, save it with the order, and send it to the provider on every charge attempt for that order.',
        correct: true,
      },
      { id: 'd', text: 'D. Create a new idempotency key for each tap of Pay.' },
    ],
    hint: 'Who knows whether the first charge went through, and what must stay the same across both attempts?',
    explanation:
      'The provider stores the key with the first charge, so any later request with the same key returns that charge instead of making a new one, even if your server never saw the first reply (C). A is the classic trap: a timeout means "unknown", and the first charge may have succeeded. B races (two requests can both find nothing) and fails when the first charge succeeded but was never saved. D gives each tap a new key, so the provider sees two different charges.',
  },
  {
    id: `${Q}3`,
    kind: 'scenario',
    question:
      'A $6.00 order is captured and refunded a minute later. Afterwards the order page says "Paid", and the shop\'s books expect $6.00 more than the provider pays out. The logs show the refunded webhook arrived before the captured one, and the handler sets status = event.type. What is the best fix?',
    options: [
      { id: 'a', text: 'A. Ask the provider to send webhooks strictly in order.' },
      {
        id: 'b',
        text: 'B. Record each event once by its event id, post its ledger entries, and only move the status forward (created → captured → refunded), never backward.',
        correct: true,
      },
      { id: 'c', text: 'C. Sort events by their timestamp before applying them, then process them in a single worker.' },
      { id: 'd', text: "D. Ignore webhooks and only read the provider's settlement report the next day." },
    ],
    hint: 'Which order of states is possible for a payment? What should a "captured" event do to a refunded order?',
    explanation:
      "Both events describe real money movements, so both are posted once, and a forward-only status keeps the later state (B). A: providers retry deliveries and don't promise order, so you can't rely on it. C still fails when the earlier event arrives after you've processed the later one, and timestamps can be coarse (one-second resolution) or equal. D makes the shop wait a day to learn a payment succeeded and still needs the same handling for the report.",
  },
  {
    id: `${Q}4`,
    kind: 'scenario',
    question:
      'A café pre-order app takes payment when a student orders at 08:00 for pickup at 12:30. About 5% of orders are cancelled by the café (sold out) before pickup, and the provider keeps its fee when a captured payment is refunded. When should the app take the money?',
    options: [
      { id: 'a', text: 'A. Capture at 08:00; refund the 5% that are cancelled.' },
      {
        id: 'b',
        text: 'B. Authorize at 08:00 (hold the amount on the card); capture when the order is handed over; cancel the authorization if the café cancels.',
        correct: true,
      },
      { id: 'c', text: "C. Don't contact the provider until 12:30, then charge the card when the student collects." },
      { id: 'd', text: 'D. Authorize at 08:00 and treat the authorization as payment received; never capture.' },
    ],
    hint: 'Which step actually moves money and triggers the fee, and which one only reserves it?',
    explanation:
      "Authorizing checks the card and holds the money at order time; capturing at pickup takes it; a cancelled order just drops the hold, with no refund and no fee (B). A works but pays a fee on every cancelled order and makes students wait days for refunds. C risks a declined card after the food is made. D never takes the money: an authorization expires after some days and nothing reaches your bank.",
  },
];

export const DESIGN = {
  prompt:
    '"QuadCafé" is a campus café pre-order app with 10,000 users today and a plan for 1,000,000 (many campuses). Students pay by card through a payment provider. Design the ledger accounts and entries for a purchase, its fee and a refund; the idempotency key; webhook handling; and the daily reconciliation. Compute ledger rows per day and storage per year at both sizes, and expected duplicate webhooks per day. Show the arithmetic.',
  numbers:
    'Numbers (indicative): 0.4 orders per user per day; average order $5.00 = 500¢; provider fee 2% + 10¢ (500 × 2% = 10 + 10 = 20¢ per order); 2% of orders refunded; 2 webhook events per order (authorized, captured) plus 1 per refund; 1% of webhook deliveries are duplicates; one payout per day; one ledger entry row ≈ 100 B; 40% of orders in the lunch hour. 1 MB = 1,000,000 B (F08).',
  walkthrough: [
    'Volumes. 10,000 × 0.4 = 4,000 orders/day, $20,000 of sales, fees 4,000 × 20¢ = $800/day, refunds 2% = 80/day. At 1,000,000: 400,000 orders/day, 8,000 refunds, $80,000 of fees/day. Lunch peak: 0.4 × 4,000 ÷ 3,600 = 0.44 orders/s today; 160,000 ÷ 3,600 = 44.4/s at 1M.',
    'Accounts. customers, provider_balance, fees, bank (an accountant would also split revenue and sales tax; named only). Every amount is a BIGINT in cents with a currency column.',
    "Entries. Purchase captured: customers −500, provider_balance +500. Fee: provider_balance −20, fees +20. Refund: customers +500, provider_balance −500 (fee kept). Payout: provider_balance −N, bank +N. Each group is written in one local transaction (F18) together with the order's status; entries are never updated, and corrections are reversing entries.",
    'Authorize and capture. Authorize at order time, capture at pickup, cancel the authorization for café-cancelled orders (no refund, no fee).',
    'Idempotency key. order_id is created when the order is placed and saved with it; every authorize and capture call sends it to the provider; a unique constraint on (order_id, step) in your payments table catches your own repeats too (F19).',
    "Webhooks. Verify the provider's signature, insert the event id into processed_events (unique) in the same transaction as its entries, answer 200 fast, and move order states only forward. Keep event ids at least as long as the provider retries (days). Events/day: 4,000 × 2 + 80 = 8,080; duplicates at 1% ≈ 81/day. At 1M: 808,000 events, ≈ 8,080 duplicates/day, every one skipped.",
    'Ledger rows. Per order 4 rows (2 purchase + 2 fee); per refund 2; payout 2 per day. Today: 4,000 × 4 + 80 × 2 + 2 = 16,162 rows/day × 100 B = 1.62 MB/day, × 365 ≈ 590 MB/year. At 1M: 400,000 × 4 + 8,000 × 2 + 2 = 1,616,002 rows/day ≈ 161.6 MB/day ≈ 59 GB/year: still one PostgreSQL database, with a cached balance per account.',
    "Reconciliation. Every morning, load the provider's report (today ≈ 4,000 captures + 80 refunds + 1 payout ≈ 4,081 rows; at 1M ≈ 408,001), match each row to ledger entries by provider payment id, and flag missing, duplicate and amount-differs rows to a named person. Check that the payout equals captures − fees − refunds for that day. Fix each mismatch with a new entry.",
    'At 1M users. provider_balance gets 2 groups per order: at 44.4 orders/s that is about 89 writes/s to one account\'s cached balance at lunch; fine for now, and splitting it into sub-accounts is M18. Reconciliation moves from "a script" to a job with alerts.',
  ] as string[],
  rubric: [
    'You stored every amount as integer cents and wrote each movement (purchase, fee, refund, payout) as entries that sum to zero, in one local transaction.',
    'You kept entries append-only and named reversing entries as the only way to fix a mistake.',
    'You authorized at order time and captured at pickup, and said what a café cancellation costs (nothing) versus a refund (the fee).',
    'Your idempotency key is made per order, saved, and sent to the provider on every attempt; webhooks are deduped by event id with forward-only states.',
    'You computed ledger rows/day and storage/year at both sizes and expected duplicate webhooks/day, and described a daily row-by-row reconciliation with the three mismatch classes.',
  ] as string[],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Minor unit', def: DEFS.minor },
  { term: 'Double-entry ledger', def: DEFS.double },
  { term: 'Reversing entry', def: DEFS.reversing },
  { term: 'Payment provider', def: DEFS.provider },
  { term: 'Payment intent', def: DEFS.intent },
  { term: 'Authorization', def: DEFS.auth },
  { term: 'Capture', def: DEFS.capture },
  { term: 'Settlement', def: DEFS.settlement },
  { term: 'Webhook', def: DEFS.webhook },
  { term: 'Reconciliation', def: DEFS.recon },
];
