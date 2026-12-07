export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
export type Money = 'float' | 'cents';
export type Book = 'column' | 'double';
export type KeyMode = 'none' | 'tap' | 'order';
export type Hook = 'naive' | 'safe';

export interface SimInput {
  money: Money;
  book: Book;
  key: KeyMode;
  hook: Hook;
}

export interface Metric {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

export type ChipTone = 'ok' | 'warn' | 'bad';

export interface OrderChip {
  order: number;
  item: string;
  tone: ChipTone;
  tags: string[];
}

export type DeliveryTone = 'normal' | 'skip' | 'bad';

export interface Delivery {
  id: string; // evt_c5
  kind: 'captured' | 'refunded';
  order: number;
  repeat: boolean;
  label: string; // outcome text
  tone: DeliveryTone;
}

export type ReconClass = 'matched' | 'duplicate' | 'missing' | 'amount';

export interface ReconRow {
  label: string;
  provider: number | null; // cents
  ledger: number | null; // cents (rounded from ledger amount), null when absent
  cls: ReconClass;
}

export interface SimResult {
  input: SimInput;
  captures: number;
  fees: number;
  refund: number;
  payout: number;
  booksC: number;
  booksRaw: number;
  offC: number;
  doubleCharged: number;
  doubleOrders: number[];
  ledgerSum: number | null; // cents; null = can't check
  wrongOrders: number[];
  reportRows: number;
  recon: { duplicate: number; missing: number; amount: number } | null;
  accounts: { customers: number; provider_balance: number; fees: number; bank: number } | null; // cents
  chips: OrderChip[];
  deliveries: Delivery[];
  reconRows: ReconRow[] | null;
  metrics: Metric[];
  events: string[];
}

// All constants are indicative toy numbers.
export const PRICES_D = [15.0, 4.35, 0.29, 12.0, 2.5, 1.15, 8.0, 3.2, 6.0, 0.6];
export const PRICES_C = [1500, 435, 29, 1200, 250, 115, 800, 320, 600, 60];
export const ITEMS = ['T-shirt', 'Badge set', 'Sticker', 'Event ticket', 'Tote bag', 'Keyring', 'Mug', 'Notebook', 'Poster', 'Pin'];
export const REFUNDED = 9;

export const DEFAULTS: SimInput = { money: 'cents', book: 'double', key: 'order', hook: 'safe' };

export const fee = (a: number): number => Math.floor((2 * a + 50) / 100) + 10;

function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback;
}

/** Whole cents to "$45.03". */
export function fmtMoney(cents: number): string {
  const c = Math.round(finite(cents));
  const sign = c < 0 ? '-' : '';
  const a = Math.abs(c);
  return `${sign}$${Math.floor(a / 100).toLocaleString('en-US')}.${String(a % 100).padStart(2, '0')}`;
}

export const fmtCents = (c: number): string => `${Math.round(finite(c)).toLocaleString('en-US')}¢`;

/** `835¢ ($8.35)` when at least 100¢, else `209¢`... below 100 stays plain. */
export function fmtOff(c: number): string {
  const a = Math.abs(Math.round(finite(c)));
  return a >= 100 ? `${a.toLocaleString('en-US')}¢ (${fmtMoney(a)})` : `${a}¢`;
}

interface Event {
  id: string;
  kind: 'captured' | 'refunded';
  order: number; // 1-based
  extra: boolean; // 4b / 7b
  repeat: boolean;
}

export function normalise(i: Partial<SimInput>): SimInput {
  return {
    money: i.money === 'float' ? 'float' : 'cents',
    book: i.book === 'column' ? 'column' : 'double',
    key: i.key === 'none' || i.key === 'tap' ? i.key : 'order',
    hook: i.hook === 'naive' ? 'naive' : 'safe',
  };
}

export function simulate(raw: Partial<SimInput>): SimResult {
  const input = normalise(raw);
  const float = input.money === 'float';
  const double = input.book === 'double';
  const safe = input.hook === 'safe';
  const key = input.key;

  const sent = (o: number): number => (float ? Math.floor(PRICES_D[o - 1] * 100) : PRICES_C[o - 1]);
  const ours = (o: number): number => (float ? PRICES_D[o - 1] : PRICES_C[o - 1]);

  // 1. Provider side (always integer cents)
  const extra4 = key === 'none';
  const extra7 = key !== 'order';
  interface Charge { order: number; extra: boolean; amount: number; fee: number }
  const charges: Charge[] = [];
  for (let o = 1; o <= 10; o += 1) {
    charges.push({ order: o, extra: false, amount: sent(o), fee: fee(sent(o)) });
    if (o === 4 && extra4) charges.push({ order: 4, extra: true, amount: sent(4), fee: fee(sent(4)) });
    if (o === 7 && extra7) charges.push({ order: 7, extra: true, amount: sent(7), fee: fee(sent(7)) });
  }
  const refund = sent(REFUNDED);
  const captures = charges.reduce((s, c) => s + c.amount, 0);
  const fees = charges.reduce((s, c) => s + c.fee, 0);
  const payout = captures - fees - refund;
  const reportRows = charges.length + 1;
  const doubleCharged = charges.length - 10;
  const doubleOrders = [extra4 ? 4 : 0, extra7 ? 7 : 0].filter((x) => x > 0);

  // 2. Deliveries in fixed order
  const evs: Event[] = [];
  const cap = (o: number, extra = false, repeat = false): Event => ({ id: `c${o}${extra ? 'b' : ''}`, kind: 'captured', order: o, extra, repeat });
  evs.push(cap(1), cap(2), cap(3), cap(4));
  if (extra4) evs.push(cap(4, true));
  evs.push(cap(5), cap(6), cap(5, false, true), cap(7));
  if (extra7) evs.push(cap(7, true));
  evs.push(cap(8), { id: 'r9', kind: 'refunded', order: 9, extra: false, repeat: false }, cap(9), cap(10));

  const seen = new Set<string>();
  const state = new Array<number>(10).fill(0); // 0 created, 1 captured, 2 refunded
  const entries: number[] = []; // all entries, posting order (dollars under float, cents otherwise)
  const pbEntries: number[] = [];
  const acct = { customers: 0, provider_balance: 0, fees: 0, bank: 0 };
  let balance = 0;
  const deliveries: Delivery[] = [];
  const ledgerAmount = new Map<string, number>(); // charge key -> posted ledger amount (price)
  const ledgerTimes = new Map<string, number>();

  const chargeFee = (o: number, extra: boolean): number => (charges.find((c) => c.order === o && c.extra === extra) as Charge).fee;

  for (const e of evs) {
    const label = `evt_${e.id}`;
    if (safe && seen.has(e.id)) {
      deliveries.push({ id: label, kind: e.kind, order: e.order, repeat: true, label: 'skipped (seen)', tone: 'skip' });
      continue;
    }
    seen.add(e.id);
    let text = 'posted';
    let tone: DeliveryTone = 'normal';
    if (e.kind === 'captured') {
      const p = ours(e.order);
      const f = chargeFee(e.order, e.extra);
      const fv = float ? f / 100 : f;
      if (double) {
        entries.push(-p, p, -fv, fv);
        pbEntries.push(p, -fv);
        acct.customers += -p;
        acct.provider_balance += p;
        acct.provider_balance += -fv;
        acct.fees += fv;
      } else {
        balance += p;
      }
      state[e.order - 1] = safe ? Math.max(state[e.order - 1], 1) : 1;
      const k = `${e.order}${e.extra ? 'b' : ''}`;
      ledgerAmount.set(k, p);
      ledgerTimes.set(k, (ledgerTimes.get(k) ?? 0) + 1);
      if (e.repeat) {
        text = 'posted again';
        tone = 'bad';
      }
    } else if (safe || state[8] === 1) {
      const p = ours(9);
      if (double) {
        entries.push(p, -p);
        pbEntries.push(-p);
        acct.customers += p;
        acct.provider_balance += -p;
      } else {
        balance -= p;
      }
      state[8] = 2;
      text = safe ?'posted · state stays refunded' : 'posted';
    } else {
      text = 'dropped';
      tone = 'bad';
    }
    deliveries.push({ id: label, kind: e.kind, order: e.order, repeat: e.repeat, label: text, tone });
  }

  // 3. Outputs
  const books = double ? pbEntries.reduce((s, x) => s + x, 0) : balance;
  const booksC = Math.round(finite(float ? books * 100 : books));
  const offC = booksC - payout;
  const ledgerSumRaw = entries.reduce((s, x) => s + x, 0);
  const ledgerSum = double ? Math.round(finite(float ? ledgerSumRaw * 100 : ledgerSumRaw)) : null;
  const wrongOrders: number[] = [];
  for (let o = 1; o <= 10; o += 1) {
    const want = o === REFUNDED ? 2 : 1;
    if (state[o - 1] !== want) wrongOrders.push(o);
  }

  // Reconciliation
  let recon: SimResult['recon'] = null;
  let reconRows: ReconRow[] | null = null;
  if (double) {
    reconRows = [];
    for (const c of charges) {
      const k = `${c.order}${c.extra ? 'b' : ''}`;
      const times = ledgerTimes.get(k) ?? 0;
      const lc = ledgerAmount.has(k) ? Math.round(finite((ledgerAmount.get(k) as number) * (float ? 100 : 1))) : null;
      const lbl = c.extra ? `order ${c.order} · 2nd charge` : `order ${c.order}`;
      let cls: ReconClass = 'matched';
      if (times === 0) cls = 'missing';
      else if (c.extra || times > 1) cls = 'duplicate';
      else if (lc !== c.amount) cls = 'amount';
      reconRows.push({ label: lbl, provider: c.amount, ledger: lc, cls });
    }
    const refundPosted = state[8] === 2;
    reconRows.push({
      label: 'refund order 9',
      provider: refund,
      ledger: refundPosted ? Math.round(finite(ours(9) * (float ? 100 : 1))) : null,
      cls: refundPosted ? 'matched' : 'missing',
    });
    recon = {
      duplicate: reconRows.filter((r) => r.cls === 'duplicate').length,
      missing: reconRows.filter((r) => r.cls === 'missing').length,
      amount: reconRows.filter((r) => r.cls === 'amount').length,
    };
  }

  // Chips
  const chips: OrderChip[] = [];
  for (let o = 1; o <= 10; o += 1) {
    const tags: string[] = [];
    let tone: ChipTone = 'ok';
    if (doubleOrders.includes(o)) {
      tags.push('charged ×2');
      tone = 'bad';
    }
    if (wrongOrders.includes(o)) {
      tags.push('shows captured · refunded at provider');
      tone = 'bad';
    }
    if (float && sent(o) !== PRICES_C[o - 1]) {
      tags.push(`${sent(o)}¢ sent for ${PRICES_C[o - 1]}¢`);
      if (tone === 'ok') tone = 'warn';
    }
    chips.push({ order: o, item: ITEMS[o - 1], tone, tags });
  }

  // Metrics
  const reconMismatches = recon ? recon.duplicate + recon.missing + recon.amount : 0;
  const metrics: Metric[] = [];
  metrics.push({
    label: 'Provider pays out',
    value: fmtMoney(payout),
    tone: 'neutral',
    hint: `captures ${captures}¢ − fees ${fees}¢ − refund ${refund}¢`,
  });
  metrics.push({
    label: 'Your books expect',
    value: `${fmtMoney(booksC)} · ${offC === 0 ? 'matches' : `${fmtOff(offC)} off`}`,
    tone: offC === 0 ? 'ok' : 'bad',
    hint: float ? `raw books value: ${String(books)}` : undefined,
  });
  metrics.push({
    label: 'Customers charged twice',
    value: String(doubleCharged),
    tone: doubleCharged === 0 ? 'ok' : 'bad',
    hint: doubleCharged > 0 ? doubleOrders.map((o) => `order ${o}`).join(', ') : undefined,
  });
  metrics.push({
    label: 'Ledger sums to zero',
    value: ledgerSum === null ? "can't check: one column has no other side" : ledgerSum === 0 ? 'yes · 0¢' : `no · ${ledgerSum}¢`,
    tone: ledgerSum === null ? 'warn' : ledgerSum === 0 ? 'ok' : 'bad',
  });
  metrics.push({
    label: 'Order states',
    value:
      wrongOrders.length === 0
        ? '10 of 10 correct'
        : `${10 - wrongOrders.length} of 10 · ${wrongOrders.map((o) => `order ${o}`).join(', ')} shows captured, refunded at provider`,
    tone: wrongOrders.length === 0 ? 'ok' : 'bad',
  });
  metrics.push({
    label: 'Reconciliation',
    value: recon
      ? reconMismatches === 0
        ? `0 mismatches in ${reportRows} provider rows`
        : `${reconMismatches} mismatches in ${reportRows} rows: ${recon.duplicate} duplicate · ${recon.missing} missing · ${recon.amount} amount`
      : `totals only: off by ${Math.abs(offC)}¢, rows unknown`,
    tone: recon ? (reconMismatches === 0 ? 'ok' : 'bad') : 'warn',
  });

  // Events
  const events: string[] = [];
  if (float) {
    events.push(
      'Prices are floats: 4.35 × 100 = 434.99999999999994, 0.29 × 100 = 28.999999999999996 and 1.15 × 100 = 114.99999999999999, so Math.floor sent 434¢, 28¢ and 114¢: three customers charged 1¢ less than your records say.',
    );
    if (double) {
      events.push('Your ledger holds 45.03000000000001-style doubles: never compare them with ===; round to cents first, or better, store cents.');
    }
  }
  if (!double) {
    events.push(
      `One balance column added each sale's price but the provider kept ${fees}¢ in fees before paying out; nothing in a single column records them, so the books expect ${fees}¢ too much.`,
    );
    events.push(`With one number there is nothing to match row by row: reconciliation can only say the day is ${Math.abs(offC)}¢ off, not which orders.`);
  } else {
    events.push(
      'Every movement was written as entries that sum to zero, with fees as their own entries: the ledger total is 0 and each account balance is a sum of its entries.',
    );
  }
  if (key === 'none') {
    events.push(
      "No idempotency key: the library's resend for order 4 and the second tap on order 7 each became a new charge. 2 customers paid twice; the provider and your books agree, so only reconciliation notices.",
    );
  } else if (key === 'tap') {
    events.push(
      "A new key per tap caught the library's resend of order 4 (same tap, same key) but not the second tap on order 7 (new tap, new key): 1 customer paid twice.",
    );
  } else {
    events.push(
      'One key per order, sent to the provider on every attempt: the resend and the second tap returned the first charge. 0 double charges.',
    );
  }
  if (!safe) {
    events.push('The captured event for order 5 arrived twice and was posted twice: your books count $2.50 (minus a 15¢ fee) that you never received.');
    events.push(
      'The refund for order 9 arrived before its capture; the naive handler ignored a refund for an order it hadn\'t seen captured, then marked it captured. 600¢ refunded at the provider is missing from your books, and the order shows paid.',
    );
  } else {
    events.push(
      "Order 5's repeated event id was skipped. Order 9's refund was posted when it arrived and its later capture was posted too, but the state stayed refunded: states only move forward.",
    );
  }
  if (recon && reconMismatches > 0) {
    events.push(
      `Next morning's reconciliation matched ${reportRows} provider rows and flagged ${recon.duplicate} duplicate, ${recon.missing} missing and ${recon.amount} amount mismatches; each is fixed with a new entry, never an UPDATE.`,
    );
  }
  if (double && ledgerSum === 0 && offC !== 0) {
    events.push('The ledger sums to zero but is still wrong: a balanced group posted twice is still balanced. Zero proves no one-sided entry, not that every entry is real.');
  }
  if (!float && double && key === 'order' && safe) {
    events.push('Cents, double entries, one key per order and a forward-only handler: books match the provider to the cent and every report row is ticked.');
  }

  return {
    input,
    captures,
    fees,
    refund,
    payout,
    booksC,
    booksRaw: books,
    offC,
    doubleCharged,
    doubleOrders,
    ledgerSum,
    wrongOrders,
    reportRows,
    recon,
    accounts: double
      ? (() => {
          const k = float ? 100 : 1;
          const r = (x: number) => Math.round(finite(x * k));
          return { customers: r(acct.customers), provider_balance: r(acct.provider_balance), fees: r(acct.fees), bank: 0 };
        })()
      : null,
    chips,
    deliveries,
    reconRows,
    metrics,
    events,
  };
}
