import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  BOOK_NOTE, CONCEPT, CONTROL_HELP, DEFAULT_NOTE, DELIVERY_ORDER, FLOAT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, OUTCOME_NOTE, PRESETS,
  PRESET_TABLES, SCRIPT_HEAD, SCRIPT_NOTE, SCRIPT_ROWS,
} from './data';
import {
  DEFAULTS, fmtCents, fmtMoney, simulate,
  type Book, type ChipTone, type DeliveryTone, type Hook, type KeyMode, type Money, type ReconClass, type SimInput, type SimResult, type Tone,
} from './sim';

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const CHIP_STYLE: Record<ChipTone, string> = {
  ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  warn: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  bad: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
};

const DELIVERY_STYLE: Record<DeliveryTone, string> = {
  normal: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  skip: 'border-zinc-700 bg-zinc-800/50 text-zinc-400',
  bad: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
};

const RECON_STYLE: Record<ReconClass, string> = {
  matched: 'text-emerald-400',
  duplicate: 'text-rose-400',
  missing: 'text-rose-400',
  amount: 'text-rose-400',
};

const RECON_TEXT: Record<ReconClass, string> = {
  matched: 'matched',
  duplicate: 'duplicate',
  missing: 'missing',
  amount: 'amount differs',
};

const MONEY_OPTIONS: { value: Money; label: string }[] = [
  { value: 'float', label: 'Float dollars' },
  { value: 'cents', label: 'Integer cents' },
];
const BOOK_OPTIONS: { value: Book; label: string }[] = [
  { value: 'column', label: 'Balance column (UPDATE)' },
  { value: 'double', label: 'Double-entry ledger' },
];
const KEY_OPTIONS: { value: KeyMode; label: string }[] = [
  { value: 'none', label: 'No key' },
  { value: 'tap', label: 'New key per tap' },
  { value: 'order', label: 'One key per order' },
];
const HOOK_OPTIONS: { value: Hook; label: string }[] = [
  { value: 'naive', label: 'Naive (apply as it arrives)' },
  { value: 'safe', label: 'Dedupe by event id + forward-only' },
];

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function OrderStrip({ sim }: { sim: SimResult }) {
  return (
    <Panel title="Orders" note="Emerald: correct. Amber: a float truncation. Rose: a double charge or a wrong state.">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {sim.chips.map((c) => (
          <div key={c.order} className={cn('rounded-md border px-2 py-1 text-xs', CHIP_STYLE[c.tone])}>
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono tabular-nums">#{c.order}</span>
              {c.tone === 'ok' ? <Check className="size-3.5 opacity-70" aria-hidden /> : <X className="size-3.5 opacity-70" aria-hidden />}
            </div>
            <div className="truncate text-[11px] opacity-80">{c.item}</div>
            {c.tags.map((t) => (
              <div key={t} className="font-mono text-[11px] tabular-nums">
                {t}
              </div>
            ))}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function WebhookStream({ sim }: { sim: SimResult }) {
  return (
    <Panel title={`Webhook stream (${sim.deliveries.length} deliveries, arrival order)`}>
      <div className="flex flex-wrap items-stretch gap-1.5">
        {sim.deliveries.map((d, i) => (
          <div key={i} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight className="size-3.5 shrink-0 text-zinc-600" aria-hidden />}
            <div className={cn('rounded-md border px-2 py-1 text-xs', DELIVERY_STYLE[d.tone])}>
              <div className="font-mono tabular-nums">{d.id}</div>
              <div className="text-[11px] opacity-80">{d.label}</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Books({ sim }: { sim: SimResult }) {
  const a = sim.accounts;
  return (
    <Panel title="Books" note={sim.input.book === 'column' ? BOOK_NOTE : undefined}>
      {a ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-zinc-500">
                <th className="p-1.5 font-medium">customers</th>
                <th className="p-1.5 font-medium">provider_balance</th>
                <th className="p-1.5 font-medium">fees</th>
                <th className="p-1.5 font-medium">bank</th>
                <th className="p-1.5 font-medium">total</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-zinc-100">
              <tr className="border-t border-zinc-800">
                <td className="p-1.5">{fmtCents(a.customers)}</td>
                <td className="p-1.5 text-sky-300">{fmtCents(a.provider_balance)}</td>
                <td className="p-1.5">{fmtCents(a.fees)}</td>
                <td className="p-1.5">{fmtCents(a.bank)}</td>
                <td className={cn('p-1.5', sim.ledgerSum === 0 ? 'text-emerald-400' : 'text-rose-400')}>{fmtCents(sim.ledgerSum ?? 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="inline-block rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
          <div className="text-[11px] opacity-80">balance</div>
          <div className="font-mono tabular-nums">{fmtMoney(sim.booksC)}</div>
        </div>
      )}
    </Panel>
  );
}

function Recon({ sim }: { sim: SimResult }) {
  return (
    <Panel title="Next morning's reconciliation">
      {sim.reconRows ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-zinc-500">
                <th className="p-1.5 font-medium">Provider report row</th>
                <th className="p-1.5 font-medium">Provider</th>
                <th className="p-1.5 font-medium">Your ledger</th>
                <th className="p-1.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {sim.reconRows.map((r) => (
                <tr key={r.label} className="border-t border-zinc-800">
                  <td className="p-1.5 text-zinc-100">{r.label}</td>
                  <td className="p-1.5 font-mono tabular-nums">{r.provider === null ? '—' : fmtCents(r.provider)}</td>
                  <td className="p-1.5 font-mono tabular-nums">{r.ledger === null ? '—' : fmtCents(r.ledger)}</td>
                  <td className={cn('p-1.5 font-mono tabular-nums', RECON_STYLE[r.cls])}>{RECON_TEXT[r.cls]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-1.5 font-medium">Row</th>
              <th className="p-1.5 font-medium">Provider pays</th>
              <th className="p-1.5 font-medium">Your balance</th>
              <th className="p-1.5 font-medium">Result</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            <tr className="border-t border-zinc-800">
              <td className="p-1.5 text-zinc-100">day total</td>
              <td className="p-1.5 font-mono tabular-nums">{fmtCents(sim.payout)}</td>
              <td className="p-1.5 font-mono tabular-nums">{fmtCents(sim.booksC)}</td>
              <td className={cn('p-1.5 font-mono tabular-nums', sim.offC === 0 ? 'text-emerald-400' : 'text-amber-400')}>
                {sim.offC === 0 ? 'totals match' : `off by ${Math.abs(sim.offC)}¢, rows unknown`}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </Panel>
  );
}

const TABLE_ROWS: SimInput[] = (() => {
  const out: SimInput[] = [];
  for (const book of ['double', 'column'] as const)
    for (const money of ['cents', 'float'] as const)
      for (const key of ['none', 'tap', 'order'] as const)
        for (const hook of ['naive', 'safe'] as const) out.push({ money, book, key, hook });
  return out;
})();

function OutcomeTable() {
  const rows = useMemo(() => TABLE_ROWS.map((i) => ({ i, r: simulate(i) })), []);
  const sorted = [...rows].sort((x, y) => {
    const m = (v: SimInput) => (v.money === 'cents' ? 0 : 1);
    const bk = (v: SimInput) => (v.book === 'double' ? 0 : 1);
    return m(x.i) - m(y.i) || bk(x.i) - bk(y.i);
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="pb-1 text-left font-medium text-zinc-100">All 24 combinations (computed by the same model)</caption>
        <thead>
          <tr className="text-zinc-500">
            {['Money', 'Books', 'Key', 'Handler', 'Pays', 'Books', 'Off', '×2', 'States wrong', 'Recon', 'Rows'].map((h, i) => (
              <th key={i} className="p-1.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums text-zinc-300">
          {sorted.map(({ i, r }) => (
            <tr key={`${i.money}${i.book}${i.key}${i.hook}`} className="border-t border-zinc-800">
              <td className="p-1.5">{i.money}</td>
              <td className="p-1.5">{i.book}</td>
              <td className="p-1.5">{i.key}</td>
              <td className="p-1.5">{i.hook === 'safe' ? 'safe' : 'naive'}</td>
              <td className="p-1.5">{r.payout.toLocaleString('en-US')}</td>
              <td className="p-1.5">{r.booksC.toLocaleString('en-US')}</td>
              <td className="p-1.5">{r.offC.toLocaleString('en-US')}</td>
              <td className="p-1.5">{r.doubleCharged}</td>
              <td className="p-1.5">{r.wrongOrders.length}</td>
              <td className="p-1.5">{r.recon ? `${r.recon.duplicate} / ${r.recon.missing} / ${r.recon.amount}` : 'T'}</td>
              <td className="p-1.5">{r.reportRows}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-xs text-zinc-500">{OUTCOME_NOTE}</p>
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>
      <p className="max-w-prose text-xs text-zinc-500">{FLOAT_NOTE}</p>

      <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <summary className="cursor-pointer text-xs font-medium text-sky-400">The scripted day (fixed, no randomness)</summary>
        <div className="mt-3 space-y-3 text-xs text-zinc-300">
          <p className="max-w-prose">{SCRIPT_NOTE}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-zinc-500">
                  {SCRIPT_HEAD.map((h) => (
                    <th key={h} className="p-1.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SCRIPT_ROWS.map((r, i) => (
                  <tr key={i} className="border-t border-zinc-800 align-top">
                    {r.map((c, j) => (
                      <td key={j} className={cn('p-1.5', j > 0 && j < 6 ? 'font-mono tabular-nums' : '', i === SCRIPT_ROWS.length - 1 ? 'text-zinc-100' : '')}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="font-mono text-[11px] tabular-nums text-zinc-400">Webhook delivery order: {DELIVERY_ORDER}</p>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Presets</span>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => setInput(p.input)}
            className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-300 hover:bg-amber-500/20"
          >
            {p.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setInput(DEFAULTS)}
          className="rounded-md border border-zinc-800 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
        >
          Reset
        </button>
      </div>

      <div className="grid gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2">
        <ControlField label="Money type" help={CONTROL_HELP.money}>
          <Segmented value={sim.input.money} options={MONEY_OPTIONS} onChange={(money) => patch({ money })} />
        </ControlField>
        <ControlField label="Bookkeeping" help={CONTROL_HELP.book}>
          <Segmented value={sim.input.book} options={BOOK_OPTIONS} onChange={(book) => patch({ book })} />
        </ControlField>
        <ControlField label="Idempotency key" help={CONTROL_HELP.key}>
          <Segmented value={sim.input.key} options={KEY_OPTIONS} onChange={(key) => patch({ key })} />
        </ControlField>
        <ControlField label="Webhook handler" help={CONTROL_HELP.hook}>
          <Segmented value={sim.input.hook} options={HOOK_OPTIONS} onChange={(hook) => patch({ hook })} />
        </ControlField>
      </div>

      <OrderStrip sim={sim} />
      <WebhookStream sim={sim} />
      <Books sim={sim} />
      <Recon sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
        <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
          {sim.events.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Try this in 60 seconds</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          {MISSIONS.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-zinc-500">{DEFAULT_NOTE}</p>
      </div>

      <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <summary className="cursor-pointer text-xs font-medium text-sky-400">Worked arithmetic for the presets, missions and all 24 outcomes</summary>
        <div className="mt-3 space-y-4">
          {PRESET_TABLES.map((t) => (
            <div key={t.name} className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="pb-1 text-left font-medium text-zinc-100">{t.name}</caption>
                <thead>
                  <tr className="text-zinc-500">
                    <th className="p-1.5 font-medium">Quantity</th>
                    <th className="p-1.5 font-medium">Arithmetic</th>
                    <th className="p-1.5 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {t.rows.map(([q, a, v]) => (
                    <tr key={q} className="border-t border-zinc-800 align-top">
                      <td className="p-1.5">{q}</td>
                      <td className="p-1.5 font-mono tabular-nums">{a}</td>
                      <td className="p-1.5 font-mono tabular-nums text-zinc-100">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="text-xs text-zinc-500">{MISSION_ARITHMETIC}</p>
          <OutcomeTable />
        </div>
      </details>
    </div>
  );
}
