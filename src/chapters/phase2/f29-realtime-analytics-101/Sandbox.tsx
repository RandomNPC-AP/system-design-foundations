import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Database, Server } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  DEFAULTS, ROW_CAP, SALTS, STRATEGY_LABEL, WORKER_CAP, fmtInt, fmtMB, fmtRate, simulate,
  type SimInput, type SimResult, type Strategy, type Tone,
} from './sim';

const STRATEGY_CHOICES = (Object.keys(STRATEGY_LABEL) as Strategy[]).map((s) => ({ value: s, label: STRATEGY_LABEL[s] }));
const SALT_CHOICES = SALTS.map((k) => ({ value: String(k), label: String(k) }));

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

/** Load bar out of `cap`: sky <= 70%, amber <= 100%, rose past 100% with overflow drawn outside the bar. */
function LoadBar({ load, cap, tags }: { load: number; cap: number; tags?: string[] }) {
  const u = load / cap;
  const over = u > 1;
  const color = over ? 'bg-rose-500/70' : u > 0.7 ? 'bg-amber-500/70' : 'bg-sky-500/60';
  const overflowPct = Math.min(100, (u - 1) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-4 flex-1 rounded-sm border border-zinc-800 bg-zinc-950">
        <div className={cn('absolute inset-y-0 left-0 motion-reduce:transition-none', color)} style={{ width: `${Math.min(100, u * 100)}%` }} />
        {over && (
          <div
            className="absolute inset-y-0 left-full border border-l-0 border-rose-500/60 bg-rose-500/30"
            style={{ width: `${Math.max(4, overflowPct * 0.5)}%` }}
            aria-hidden
          />
        )}
      </div>
      <span className={cn('w-28 shrink-0 font-mono text-[11px] tabular-nums', over ? 'text-rose-400' : u > 0.7 ? 'text-amber-400' : 'text-sky-400')}>
        {fmtRate(load)}/s{over ? ' saturated' : ''}
      </span>
      <span className="w-24 shrink-0 truncate font-mono text-[11px] tabular-nums text-zinc-500">{tags && tags.length > 0 ? tags.join(' ') : ''}</span>
    </div>
  );
}

function Pipeline({ sim }: { sim: SimResult }) {
  const isClick = sim.s === 'click';
  return (
    <Panel title="Click events to database">
      <div className="flex flex-wrap items-center gap-2">
        <div className="rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
          Click events <span className="font-mono tabular-nums">{fmtInt(sim.e)}/s</span>
        </div>
        <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
        {isClick ? (
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-1 text-xs text-zinc-300">
              <Database className="size-3.5 opacity-70" aria-hidden />
              Database <span className="font-mono tabular-nums text-zinc-500">{fmtRate(sim.dbW)}/s of 5,000/s</span>
            </div>
            <LoadBar load={sim.dbW} cap={5000} />
            <div className="text-[11px] text-zinc-500">
              {sim.kEff === 1 ? 'row ad 42' : `${sim.kEff} rows ad 42 (42#0 … 42#${sim.kEff - 1})`}, each:
            </div>
            <LoadBar load={sim.hotRow} cap={ROW_CAP} />
          </div>
        ) : (
          <>
            <div className="min-w-0 flex-1 space-y-1">
              {sim.workerLoads.map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex w-8 shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-zinc-500">
                    <Server className="size-3.5 opacity-70" aria-hidden />W{i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <LoadBar load={l} cap={WORKER_CAP} tags={sim.workerTags[i]} />
                  </div>
                  {sim.s === 'dedupe' && (
                    <span className="hidden shrink-0 rounded border border-emerald-500/40 px-1 font-mono text-[11px] tabular-nums text-emerald-400 sm:inline">
                      seen ids · {fmtMB(sim.memPerWorker)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <ArrowRight className="size-3.5 shrink-0 text-sky-400" aria-hidden />
            <div className="rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
              <div>Summary table</div>
              <div className="font-mono text-[11px] tabular-nums opacity-80">{fmtInt(sim.rowsMin)} rows/min</div>
            </div>
          </>
        )}
      </div>
      <p className="font-mono text-[11px] tabular-nums text-zinc-400">
        last hour of ad 42: {fmtInt(sim.dashRows)} rows read · raw clicks: {fmtInt(sim.rawRows)}
      </p>
    </Panel>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const saltValue = sim.hPct === 0 ? 'no hot ad: salting only adds rows' : `${input.salt} ${input.salt === 1 ? 'key' : 'keys'}`;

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
          label="Click events per second (E)"
          help="Events arriving at peak, including the 2% that repeat an earlier click."
          value={<span className="font-mono tabular-nums">{fmtInt(sim.e)}/s</span>}
        >
          <Slider aria-label="Click events per second" value={sim.e} min={1000} max={20000} step={1000} onChange={(rate) => patch({ rate })} />
        </ControlField>
        <ControlField
          label="Strategy"
          help="Write every click to the database, count per ad per minute on 8 workers, or also drop repeated click ids."
          value={STRATEGY_LABEL[sim.s]}
        >
          <Segmented value={sim.s} options={STRATEGY_CHOICES} onChange={(strategy) => patch({ strategy })} />
        </ControlField>
        <ControlField
          label="Hottest ad share (h)"
          help="Share of all events that go to ad #42; the rest spread over 1,000 other ads."
          value={<span className="font-mono tabular-nums">{sim.hPct}%</span>}
        >
          <Slider aria-label="Hottest ad share" value={sim.hPct} min={0} max={80} step={10} onChange={(share) => patch({ share })} />
        </ControlField>
        <ControlField
          label="Salt keys (k)"
          help="How many sub-keys (or rows) ad #42 is split into; readers add them back up."
          value={saltValue}
        >
          <Segmented value={String(input.salt)} options={SALT_CHOICES} onChange={(v) => patch({ salt: Number(v) })} />
        </ControlField>
      </div>

      <Pipeline sim={sim} />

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
