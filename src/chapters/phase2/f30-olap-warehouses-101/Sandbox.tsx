import { useMemo, useState, type ReactNode } from 'react';
import { Database, Server } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  COLS, DATES_NAMES, DEFAULTS, STORAGE_NAMES, fmtBytes, fmtInt, simulate,
  type Dates, type SimInput, type SimResult, type Storage, type Tone,
} from './sim';

const STORAGE_CHOICES = (Object.keys(STORAGE_NAMES) as Storage[]).map((s) => ({ value: s, label: STORAGE_NAMES[s] }));
const DATES_CHOICES = (Object.keys(DATES_NAMES) as Dates[]).map((d) => ({ value: d, label: DATES_NAMES[d] }));
const WORKER_CHOICES = ['1', '4', '16', '64'].map((w) => ({ value: w, label: w }));
const MAX_BOXES = 16;

const COL_NAMES = [
  'order_date', 'amount_cents', 'order_id', 'student_id', 'shop_id', 'payment_method', 'status',
  'col_08', 'col_09', 'col_10', 'col_11', 'col_12', 'col_13', 'col_14', 'col_15', 'col_16', 'col_17', 'col_18', 'col_19', 'col_20',
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

const X0 = 62;
const Y0 = 74;
const CW = 18;
const CH = 14;

function TableGrid({ sim }: { sim: SimResult }) {
  const { storage, k, dates } = sim;
  const bandRead = (m: number) => (dates === 'all' || dates === 'monthNo' ? true : m === 11);
  const bandNeeded = (m: number) => (dates === 'all' ? true : m === 11);
  const colRead = (c: number) => storage === 'row' || c < k;
  const cells: ReactNode[] = [];
  for (let m = 0; m < 12; m++) {
    for (let c = 0; c < COLS; c++) {
      const x = X0 + c * CW;
      const y = Y0 + m * CH;
      const read = bandRead(m) && colRead(c);
      const discarded = read && dates === 'monthNo' && m < 11;
      const needed = storage === 'row' && c < k && bandNeeded(m);
      const sliver = dates === 'dayPart' && m === 11 && colRead(c);
      cells.push(
        <g key={`${m}-${c}`}>
          <rect x={x} y={y} width={CW - 1} height={CH - 1} className={read ? 'fill-sky-500/60' : 'fill-zinc-800/70'} />
          {sliver && <rect x={x} y={y + CH - 1 - 2} width={CW - 1} height={2} className="fill-sky-400" />}
          {discarded && <rect x={x} y={y} width={CW - 1} height={CH - 1} fill="url(#f30-hatch)" />}
          {needed && <rect x={x} y={y} width={CW - 1} height={CH - 1} fill="none" strokeWidth={1.2} className="stroke-emerald-400" />}
        </g>,
      );
    }
  }
  return (
    <Panel
      title="Table grid: 20 columns × 12 month bands"
      note="Sky: bytes read. Zinc: skipped. Hatched sky: read, then thrown away. Emerald outline (row store): the columns the query needs."
    >
      <svg viewBox="0 0 490 250" className="w-full max-w-2xl" role="img" aria-label="Which cells of the orders table are read">
        <defs>
          <pattern id="f30-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" className="fill-zinc-950/40" />
            <line x1="0" y1="0" x2="0" y2="4" strokeWidth="2" className="stroke-zinc-950" />
          </pattern>
        </defs>
        {COL_NAMES.map((name, c) => (
          <text
            key={name}
            x={X0 + c * CW + CW / 2}
            y={Y0 - 4}
            transform={`rotate(-55 ${X0 + c * CW + CW / 2} ${Y0 - 4})`}
            className={cn('font-mono', c < k ? 'fill-sky-400' : 'fill-zinc-500')}
            fontSize="7"
          >
            {name}
          </text>
        ))}
        {MONTHS.map((mo, m) => (
          <text key={mo} x={X0 - 6} y={Y0 + m * CH + CH - 4} textAnchor="end" className="fill-zinc-500 font-mono" fontSize="8">
            {mo}
          </text>
        ))}
        {cells}
        {dates === 'monthNo' && (
          <g>
            <rect x={X0 + 80} y={Y0 + 5 * CH} width={200} height={16} rx={2} className="fill-zinc-950/90 stroke-zinc-700" />
            <text x={X0 + 180} y={Y0 + 5 * CH + 11} textAnchor="middle" className="fill-zinc-100 font-mono" fontSize="9">
              read, then thrown away
            </text>
          </g>
        )}
        {dates === 'dayPart' && (
          <text x={X0 + COLS * CW + 4} y={Y0 + 11 * CH + 10} className="fill-sky-400 font-mono" fontSize="8">
            1 day
          </text>
        )}
      </svg>
    </Panel>
  );
}

function CompressionBar({ sim }: { sim: SimResult }) {
  const raw = sim.k * 10;
  const comp = sim.k * 2;
  return (
    <Panel title="Compression per row (column + compression)" note="Indicative average: 10 B per value raw, 2 B compressed (5×).">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="w-44 shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">raw {raw} B/row</span>
          <div className="h-3 flex-1 rounded-sm bg-zinc-950">
            <div className="h-3 rounded-sm bg-sky-500/30 motion-reduce:transition-none" style={{ width: '100%' }} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-44 shrink-0 font-mono text-[11px] tabular-nums text-sky-400">compressed {comp} B/row</span>
          <div className="h-3 flex-1 rounded-sm bg-zinc-950">
            <div className="h-3 rounded-sm bg-sky-500/70 motion-reduce:transition-none" style={{ width: `${(comp / raw) * 100}%` }} />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Workers({ sim }: { sim: SimResult }) {
  if (sim.storage === 'row') {
    return (
      <Panel title="Scan workers">
        <div className="inline-flex items-center gap-2 rounded-md border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-300">
          <Server className="size-3.5 opacity-70" aria-hidden />
          production DB · 1 machine
          <span className="font-mono tabular-nums">{fmtBytes(sim.bytes)}</span>
        </div>
      </Panel>
    );
  }
  const shown = Math.min(sim.w, MAX_BOXES);
  const share = fmtBytes(sim.bytes / sim.w);
  return (
    <Panel title="Scan workers">
      <div className="flex flex-wrap items-center gap-1.5">
        {Array.from({ length: shown }, (_, i) => (
          <div key={i} className="rounded-sm border border-sky-500/50 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-sky-300">
            {share}
          </div>
        ))}
        {sim.w > MAX_BOXES && <span className="font-mono text-[11px] tabular-nums text-zinc-500">+ {sim.w - MAX_BOXES} more</span>}
      </div>
      <p className="font-mono text-[11px] tabular-nums text-zinc-400">
        {sim.w} workers × 400 MB/s, each reading bytes ÷ {sim.w} = {share}
      </p>
    </Panel>
  );
}

function ProductionPanel({ sim }: { sim: SimResult }) {
  const hot = sim.saturationLabel !== null;
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-lg border p-3 text-xs',
        hot ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : 'border-emerald-500/40 bg-emerald-500/5 text-emerald-300',
      )}
    >
      <Database className="size-3.5 opacity-70" aria-hidden />
      <span className="font-medium">Production DB · 16 GB cache · 30 checkouts/s</span>
      <span className="font-mono tabular-nums">{sim.saturationLabel ?? 'untouched: the warehouse reads last night’s copy'}</span>
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const isRow = sim.storage === 'row';

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed workload</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {WORKLOAD.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
        <p className="mt-1.5 text-xs text-zinc-500">{WORKLOAD_NOTE}</p>
      </div>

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
        <ControlField
          label="Storage"
          help="Run on the production row store, or on a warehouse that stores each column on its own, optionally compressed."
          value={STORAGE_NAMES[sim.storage]}
        >
          <Segmented<Storage> value={sim.storage} options={STORAGE_CHOICES} onChange={(storage) => patch({ storage })} />
        </ControlField>
        <ControlField
          label="Columns the query reads"
          help="How many of the 20 columns the query names; SELECT * is 20."
          value={isRow ? `${sim.k} needed · all 20 read (whole rows)` : `${sim.k} of 20`}
        >
          <Slider aria-label="Columns the query reads" value={sim.k} min={1} max={COLS} step={1} onChange={(cols) => patch({ cols })} />
        </ControlField>
        <ControlField
          label="Dates"
          help="Which dates the query wants, and whether the table is split by day so the rest can be skipped."
          value={DATES_NAMES[sim.dates]}
        >
          <Segmented<Dates> value={sim.dates} options={DATES_CHOICES} onChange={(dates) => patch({ dates })} />
        </ControlField>
        <ControlField
          label="Scan workers"
          help="How many workers share the scan in the warehouse, each reading 400 MB/s."
          value={isRow ? 'not used: the production DB is one machine' : `${sim.w} × 400 MB/s`}
        >
          <Segmented value={String(isRow ? input.workers : sim.w)} options={WORKER_CHOICES} onChange={(v) => patch({ workers: Number(v) })} />
        </ControlField>
      </div>

      <TableGrid sim={sim} />
      {sim.storage === 'comp' && <CompressionBar sim={sim} />}
      <Workers sim={sim} />
      <ProductionPanel sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>
      <p className="font-mono text-[11px] tabular-nums text-zinc-500">
        Table: {fmtInt(100_000_000)} rows × 200 B = {fmtBytes(20_000_000_000)} raw
      </p>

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
        <summary className="cursor-pointer text-xs font-medium text-sky-400">Worked arithmetic for the presets and missions</summary>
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
        </div>
      </details>
    </div>
  );
}
