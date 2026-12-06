import { useMemo, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, DEFAULT_NOTE, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE,
} from './data';
import { DEFAULTS, INSERTS, LOADS, PAGES, fmtInt, simulate, type Scheme, type SimInput, type SimResult, type Tone } from './sim';

const SCHEMES: { value: Scheme; label: string }[] = [
  { value: 'auto', label: 'Auto-increment' },
  { value: 'uuid', label: 'UUID v4' },
  { value: 'snowflake', label: 'Snowflake' },
];

const LOAD_CHOICES = LOADS.map((l) => ({ value: String(l), label: l.toLocaleString('en-US') }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

// Learn example: 1000 | 3 | 5 -> 4,194,316,293 (below 2^53).
const EX_TS = 1000;
const EX_MACHINE = 3;
const EX_SEQ = 5;
const EX_ID = EX_TS * 4194304 + EX_MACHINE * 4096 + EX_SEQ;

function Generators({ sim }: { sim: SimResult }) {
  const drawn = Math.min(sim.machines, 8);
  const more = sim.machines - drawn;
  const auto = sim.scheme === 'auto';
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Who makes the ids</h3>
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: drawn }, (_, i) => (
          <div key={i} className="rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-center text-xs text-sky-300">
            <div className="font-mono tabular-nums">M{i}</div>
            {!auto && <div className="font-mono text-[11px] tabular-nums text-zinc-300">id</div>}
            {i === 1 && sim.hasSkew && (
              <div className="mt-0.5 rounded border border-amber-500/40 bg-amber-500/10 px-1 font-mono text-[11px] tabular-nums text-amber-300">
                +{sim.skew} ms
              </div>
            )}
          </div>
        ))}
        {more > 0 && <span className="font-mono text-xs tabular-nums text-zinc-500">+{more} more</span>}
      </div>
      {auto && (
        <div className="flex flex-col items-start gap-1">
          <div className={cn('flex items-center gap-1 text-[11px]', sim.saturated ? 'text-rose-400' : 'text-sky-400')}>
            <ArrowDown className="size-3.5" aria-hidden />
            <span className="font-mono tabular-nums">{fmtInt(sim.load)}/s</span>
          </div>
          <div
            className={cn(
              'rounded-md border px-2 py-1 text-xs',
              sim.saturated ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : 'border-sky-500/50 bg-sky-500/10 text-sky-300',
            )}
          >
            Database counter{sim.saturated ? ' (saturated)' : ''}
          </div>
        </div>
      )}
      {!auto && <p className="text-xs text-zinc-500">Each machine makes its own ids: no shared box to wait on.</p>}
    </div>
  );
}

function BitStrip() {
  const seg = (label: string, value: string, cls: string, flex: string) => (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', cls, flex)}>
      <div className="text-zinc-400">{label}</div>
      <div className="font-mono tabular-nums">{value}</div>
    </div>
  );
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Snowflake bit layout (64 bits)</h3>
      <div className="flex items-stretch gap-1 overflow-x-auto">
        {seg('sign', '0', 'border-zinc-800 text-zinc-500', 'w-10 shrink-0')}
        {seg('41 bits ms', String(EX_TS), 'border-sky-500/50 bg-sky-500/10 text-sky-300', 'min-w-28 flex-[4]')}
        {seg('10 bits machine', String(EX_MACHINE), 'border-sky-500/50 bg-sky-500/10 text-sky-300', 'min-w-24 flex-[2]')}
        {seg('12 bits seq', String(EX_SEQ), 'border-sky-500/50 bg-sky-500/10 text-sky-300', 'min-w-24 flex-[2]')}
      </div>
      <p className="font-mono text-xs tabular-nums text-zinc-300">
        {EX_TS} | {EX_MACHINE} | {EX_SEQ} → {EX_ID.toLocaleString('en-US')}
      </p>
    </div>
  );
}

function OrderLane({ sim }: { sim: SimResult }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Order test: 8 question → reply pairs</h3>
      <div className="flex justify-between text-[11px] text-zinc-500" style={{ maxWidth: 220 }}>
        <span>true order</span>
        <span>order by id</span>
      </div>
      <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2" aria-label="Question and reply pairs, true order against order by id">
        {sim.pairs.map((d, i) => {
          const sw = sim.swapped[i];
          const stroke = sw ? '#fb7185' : '#34d399';
          return (
            <li key={d} className="flex items-center gap-2 text-xs">
              <span className="w-14 shrink-0 font-mono tabular-nums text-zinc-400">Δ {d} ms</span>
              <svg width="120" height="30" viewBox="0 0 120 30" role="img" aria-label={sw ? 'reply sorts before question' : 'in order'}>
                <text x="0" y="9" fontSize="9" fill="#a1a1aa">Q</text>
                <text x="0" y="27" fontSize="9" fill="#a1a1aa">R</text>
                <text x="112" y="9" fontSize="9" fill="#a1a1aa">{sw ? 'R' : 'Q'}</text>
                <text x="112" y="27" fontSize="9" fill="#a1a1aa">{sw ? 'Q' : 'R'}</text>
                <line x1="12" y1="6" x2="108" y2={sw ? 24 : 6} stroke={stroke} strokeWidth="1.5" />
                <line x1="12" y1="24" x2="108" y2={sw ? 6 : 24} stroke={stroke} strokeWidth="1.5" />
              </svg>
              <span className={cn('text-[11px]', sw ? 'text-rose-400' : 'text-emerald-400')}>{sw ? 'reply first' : 'in order'}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-zinc-500">
        Each question is made on M1 and its reply on M0, Δ ms later.{' '}
        {sim.misApprox ? 'UUID v4: the swaps shown are illustrative; on average half of pairs swap.' : 'Rose = the reply sorts before its question.'}
      </p>
    </div>
  );
}

function IndexStrip({ sim }: { sim: SimResult }) {
  const scattered = sim.scheme === 'uuid';
  const dots = Array.from({ length: INSERTS }, (_, i) => (scattered ? (i * 6151) % PAGES : PAGES - 1));
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Primary-key index: 10,000 pages, next 100 inserts</h3>
      <div className="relative h-6 rounded-sm border border-zinc-800 bg-zinc-950" role="img" aria-label={scattered ? '100 inserts spread across the index' : '100 inserts on the last page'}>
        {scattered ? (
          dots.map((p, i) => (
            <span key={i} className="absolute top-1/2 size-1 -translate-y-1/2 rounded-full bg-rose-400" style={{ left: `${(p / PAGES) * 100}%` }} />
          ))
        ) : (
          <span className="absolute right-0 top-0 h-full w-1.5 bg-emerald-400" />
        )}
      </div>
      <div className="flex justify-between text-[11px] text-zinc-500">
        <span>first page</span>
        <span>last page</span>
      </div>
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

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed workload</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {WORKLOAD.map((w) => (
            <li key={w}>{w}</li>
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

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <ControlField
            label="ID scheme"
            help="How a new row gets its id: one database counter, 122 random bits, or time + machine + counter."
          >
            <Segmented value={sim.scheme} options={SCHEMES} onChange={(scheme) => patch({ scheme })} />
          </ControlField>
          <ControlField label="Load (IDs per second)" help="How many new ids the whole app needs each second.">
            <Segmented value={String(sim.load)} options={LOAD_CHOICES} onChange={(l) => patch({ load: Number(l) })} />
          </ControlField>
          <ControlField
            label="Machines"
            help="App servers making ids (Auto-increment ignores this: one database makes every id)."
            value={
              sim.scheme === 'auto' ? (
                <span className="text-zinc-500">not used: one database counter</span>
              ) : (
                <span className="font-mono tabular-nums">{sim.machines}</span>
              )
            }
          >
            <Slider aria-label="Machines" value={sim.machines} min={1} max={16} step={1} onChange={(machines) => patch({ machines })} />
          </ControlField>
          <ControlField
            label="Clock skew (ms)"
            help="How far M1's clock runs ahead of the others; NTP later steps it back by this much."
            value={<span className="font-mono tabular-nums">{sim.skew} ms</span>}
          >
            <Slider aria-label="Clock skew in milliseconds" value={sim.skew} min={0} max={100} step={10} onChange={(skew) => patch({ skew })} />
          </ControlField>
        </div>
        <Generators sim={sim} />
      </div>

      {sim.scheme === 'snowflake' && <BitStrip />}

      <div className="grid gap-4 md:grid-cols-2">
        <OrderLane sim={sim} />
        <IndexStrip sim={sim} />
      </div>

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      {sim.events.length > 0 && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
          <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
            {sim.events.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Try this in 60 seconds</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          {MISSIONS.map((m) => (
            <li key={m}>{m}</li>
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
