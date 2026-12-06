import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, CRASH_NOT_USED, DEFAULT_NOTE, ENGINE_NOTE, FIX_NOT_USED, FIX_OPTIONS, FIX_TABLE, LEVEL_OPTIONS, MISSIONS, MISSION_ARITHMETIC,
  PRESETS, PRESET_TABLES, RULES, SCENARIO_OPTIONS, SCRIPTS, TOY_TABLE, UNLUCKY_NOTE,
} from './data';
import { DEFAULTS, simulate, type CellTone, type Fix, type Level, type Scenario, type SimInput, type Tone } from './sim';

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const CELL_STYLE: Record<CellTone, string> = {
  idle: 'text-zinc-600',
  ran: 'bg-sky-500/10 text-sky-300',
  wait: 'bg-amber-500/10 text-amber-300',
  bad: 'bg-rose-500/10 text-rose-300',
  commit: 'bg-emerald-500/10 text-emerald-300',
};

const code = (s: string) => <code className="font-mono text-xs">{s}</code>;

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const isTransfer = input.scenario === 'transfer';

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-xs text-zinc-500">{UNLUCKY_NOTE}</p>

      <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <summary className="cursor-pointer text-xs font-medium text-sky-400">Fixed data, scripts and rules</summary>
        <div className="mt-3 space-y-4 text-xs text-zinc-300">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="pb-1 text-left font-medium text-zinc-100">Data</caption>
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">Name</th>
                  <th className="p-1.5 font-medium">Table and rows</th>
                  <th className="p-1.5 font-medium">The rule that must hold</th>
                </tr>
              </thead>
              <tbody>
                {TOY_TABLE.map((r) => (
                  <tr key={r.name} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5 text-zinc-100">{r.name}</td>
                    <td className="p-1.5">{r.rows}</td>
                    <td className="p-1.5">{r.rule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="pb-1 text-left font-medium text-zinc-100">Scripts</caption>
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">Scenario</th>
                  <th className="p-1.5 font-medium">T1</th>
                  <th className="p-1.5 font-medium">T2</th>
                </tr>
              </thead>
              <tbody>
                {SCRIPTS.map((r) => (
                  <tr key={r.scenario} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5 text-zinc-100">{r.scenario}</td>
                    <td className="p-1.5">{r.t1}</td>
                    <td className="p-1.5">{r.t2}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="pb-1 text-left font-medium text-zinc-100">Fix variants (Like counter and Two doctors only)</caption>
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">Fix</th>
                  <th className="p-1.5 font-medium">Like counter</th>
                  <th className="p-1.5 font-medium">Two doctors</th>
                </tr>
              </thead>
              <tbody>
                {FIX_TABLE.map((r) => (
                  <tr key={r.fix} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5 text-zinc-100">{r.fix}</td>
                    <td className="p-1.5">{r.counter}</td>
                    <td className="p-1.5">{r.doctors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h4 className="pb-1 font-medium text-zinc-100">Rules</h4>
            <ol className="list-decimal space-y-1 pl-5">
              {RULES.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ol>
            <p className="mt-2 text-zinc-500">{ENGINE_NOTE}</p>
          </div>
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
        <ControlField label="Scenario" help="Which pair of transactions runs at the same time.">
          <div className="overflow-x-auto">
            <Segmented<Scenario> value={input.scenario} options={[...SCENARIO_OPTIONS]} onChange={(scenario) => patch({ scenario })} />
          </div>
        </ControlField>
        <ControlField label="Isolation level" help="How much each transaction may see of the other; None means no BEGIN at all.">
          <div className="overflow-x-auto">
            <Segmented<Level> value={input.level} options={[...LEVEL_OPTIONS]} onChange={(level) => patch({ level })} />
          </div>
        </ControlField>
        <ControlField
          label="Fix"
          help="How the app's SQL is written; used by Like counter and Two doctors."
          value={isTransfer ? FIX_NOT_USED : undefined}
        >
          <div className={cn('overflow-x-auto', isTransfer && 'opacity-50')}>
            <Segmented<Fix> value={input.fix} options={[...FIX_OPTIONS]} onChange={(fix) => patch({ fix })} />
          </div>
        </ControlField>
        <ControlField
          label="T1 crashes mid-transfer"
          help="T1 dies after debiting A, before crediting B; used by Transfer + audit."
          value={isTransfer ? undefined : CRASH_NOT_USED}
        >
          <div className={cn(!isTransfer && 'opacity-50')}>
            <Toggle checked={input.crash} onChange={(crash) => patch({ crash })}>
              T1 crashes before crediting B
            </Toggle>
          </div>
        </ControlField>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Timeline: T1 and T2 step by step</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-separate border-spacing-y-1 text-left text-xs">
            <thead>
              <tr className="text-zinc-500">
                <th className="px-2 font-medium">Step</th>
                <th className="px-2 font-medium">T1</th>
                <th className="px-2 font-medium">{input.scenario === 'transfer' ? 'T2 (auditor)' : 'T2'}</th>
                <th className="px-2 font-medium">Committed values</th>
              </tr>
            </thead>
            <tbody>
              {sim.timeline.map((r) => (
                <tr key={r.step} className="align-top">
                  <td className="px-2 py-1 font-mono tabular-nums text-zinc-500">{r.step}</td>
                  <td className={cn('rounded-l px-2 py-1 font-mono tabular-nums', CELL_STYLE[r.tone1])}>{r.t1}</td>
                  <td className={cn('px-2 py-1 font-mono tabular-nums', CELL_STYLE[r.tone2])}>{r.t2}</td>
                  <td className="rounded-r px-2 py-1 font-mono tabular-nums text-zinc-300">{r.committed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-500">
          Sky = ran, amber = waiting for a lock, rose = rolled back (serialization failure or crash) or the read or write that caused the anomaly, emerald =
          COMMIT that succeeded. &mdash; = nothing happens.
        </p>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Data: final committed values and what they should be</h3>
        <ul className="flex flex-wrap gap-2 text-xs">
          {sim.strip.map((s) => (
            <li key={s.label} className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1">
              <span className="text-zinc-500">{s.label} </span>
              <span className={cn('font-mono tabular-nums', s.bad ? 'text-rose-400' : 'text-zinc-100')}>{s.value}</span>
              {s.expected !== undefined && (
                <span className="font-mono tabular-nums text-zinc-500">
                  {' '}
                  (expected <span className={s.bad ? 'text-rose-400' : 'text-zinc-400'}>{s.expected}</span>)
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2" title={m.hint}>
            <dt className={cn('text-zinc-500', m.hint && 'underline decoration-dotted underline-offset-2')}>{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="text-[11px] text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Why this happened</h3>
        <ul className="mt-1.5 space-y-1 text-xs text-zinc-400">
          {sim.events.length === 0 && <li>Nothing went wrong in this timeline: the two transactions did not interfere.</li>}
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
                    <th className="p-1.5 font-medium">Why</th>
                    <th className="p-1.5 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {t.rows.map(([q, a, v]) => (
                    <tr key={q} className="border-t border-zinc-800 align-top">
                      <td className="p-1.5">{q}</td>
                      <td className="p-1.5">{a}</td>
                      <td className="p-1.5 font-mono tabular-nums text-zinc-100">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="text-xs text-zinc-500">{MISSION_ARITHMETIC}</p>
          <p className="text-xs text-zinc-500">
            Every value comes from a fixed outcome table of 40 combinations (10 transfer, 15 like counter, 15 two doctors); the timelines above are replayed
            under the six rules, not looked up. {code('Level = None')} uses autocommit, so there is no BEGIN or COMMIT row.
          </p>
        </div>
      </details>
    </div>
  );
}
