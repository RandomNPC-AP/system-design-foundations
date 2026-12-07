import { useMemo, useState, type ReactNode } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, CONSTANTS, CONTROL_HELP, DEFAULT_NOTE, DOWN_UNUSED, FAILURE_RULES, FORMULAS, FORMULA_HEAD, FORMULA_NOTE, IDEA,
  MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, SCRIPTS,
} from './data';
import {
  DEFAULTS, fmtMs, simulate,
  type Approach, type BoxTone, type DownKey, type Failure, type RowTone, type SimInput, type SimResult, type Tone,
} from './sim';

const APPROACH_OPTIONS: { value: Approach; label: string }[] = [
  { value: 'naive', label: 'Naive calls' },
  { value: '2pc', label: '2PC' },
  { value: 'saga', label: 'Saga' },
  { value: 'outbox', label: 'Saga + outbox' },
];
const FAILURE_OPTIONS: { value: Failure; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'oos', label: 'Out of stock' },
  { value: 'paydown', label: 'Payment down' },
  { value: 'crashmid', label: 'Crash mid-checkout' },
  { value: 'crashpub', label: 'Crash before publish' },
];
const DOWN_OPTIONS: { value: DownKey; label: string }[] = [
  { value: '10s', label: '10 s' },
  { value: '1min', label: '1 min' },
  { value: '10min', label: '10 min' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};
const BOX_STYLE: Record<BoxTone, string> = {
  agree: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  later: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  disagree: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
};
const ROW_STYLE: Record<RowTone, string> = {
  run: 'text-sky-300',
  wait: 'text-amber-300',
  fail: 'text-rose-300',
  commit: 'text-emerald-300',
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

function ServiceStrip({ sim }: { sim: SimResult }) {
  const coordinating = (k: string): boolean => k === 'orders';
  const [orders, payments, inventory, email] = sim.boxes;
  const boxes = [orders, payments, inventory];
  return (
    <Panel
      title="Services: final state"
      note="Emerald: matches the others. Amber: matched only later, inside the window. Rose: disagrees forever. Sky outline: the box that is coordinating."
    >
      <div className="flex flex-wrap items-stretch gap-2">
        {boxes.map((b) => (
          <div
            key={b.key}
            className={cn(
              'min-w-32 flex-1 rounded-md border px-2 py-1.5 text-xs',
              BOX_STYLE[b.tone],
              coordinating(b.key) && 'outline outline-1 outline-offset-2 outline-sky-400',
            )}
          >
            <div className="flex items-center justify-between gap-1 font-medium">
              {b.title}
              {b.key === 'inventory' && sim.inDoubt && (
                <span className="rounded border border-rose-500/60 bg-rose-500/10 px-1 text-[11px] text-rose-400">locked: in doubt</span>
              )}
            </div>
            <div className="font-mono text-[11px] tabular-nums">{b.state}</div>
          </div>
        ))}
        {sim.a === 'outbox' && (
          <div className="min-w-32 flex-1 rounded-md border border-sky-500/40 bg-sky-500/5 px-2 py-1.5 text-xs text-sky-300">
            <div className="font-medium">Outbox relay</div>
            <div className="font-mono text-[11px] tabular-nums">publishes every 1 s</div>
          </div>
        )}
        <div className={cn('min-w-32 flex-1 rounded-md border px-2 py-1.5 text-xs', BOX_STYLE[email.tone])}>
          <div className="font-medium">{email.title}</div>
          <div className="font-mono text-[11px] tabular-nums">{email.state}</div>
        </div>
      </div>
    </Panel>
  );
}

function Timeline({ sim }: { sim: SimResult }) {
  return (
    <Panel title="Timeline: one row per step" note="Sky: ran. Amber: waiting, timed out or compensating. Rose: crash or failed step. Emerald: final commit.">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-1.5 font-medium">Step</th>
              <th className="p-1.5 font-medium">Service</th>
              <th className="p-1.5 font-medium">What happened</th>
              <th className="p-1.5 text-right font-medium">Done at (ms)</th>
            </tr>
          </thead>
          <tbody>
            {sim.rows.map((r, i) => (
              <tr key={i} className="border-t border-zinc-800 align-top">
                <td className={cn('p-1.5 font-mono tabular-nums', ROW_STYLE[r.tone])}>{r.step}</td>
                <td className="p-1.5 text-zinc-100">{r.service}</td>
                <td className={cn('p-1.5', ROW_STYLE[r.tone])}>{r.what}</td>
                <td className={cn('p-1.5 text-right font-mono tabular-nums', ROW_STYLE[r.tone])}>
                  {r.at === null ? '—' : r.at.toLocaleString('en-US')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function WindowBar({ sim }: { sim: SimResult }) {
  const never = sim.W === null;
  const total = Math.max(sim.F, 1);
  const startPct = Math.min(100, (sim.windowStart / total) * 100);
  const widthPct = never ? 100 - startPct : Math.min(100 - startPct, ((sim.W ?? 0) / total) * 100);
  return (
    <Panel title="Consistency window" note="From the first commit outside Orders to the moment every service agrees.">
      <div className="relative h-5 rounded-sm border border-zinc-800 bg-zinc-950">
        {(never || (sim.W ?? 0) > 0) && (
          <div
            className={cn('absolute inset-y-1 motion-reduce:transition-none', never ? 'bg-rose-500/60' : 'bg-amber-500/60')}
            style={{ left: `${startPct}%`, width: `${Math.max(widthPct, 0.8)}%` }}
          />
        )}
      </div>
      <div className="flex justify-between font-mono text-[11px] tabular-nums text-zinc-500">
        <span>0</span>
        <span>{fmtMs(sim.F)}</span>
      </div>
      {never ? (
        <p className="text-xs text-rose-400">window: never (the services never agree)</p>
      ) : sim.W === 0 ? (
        <p className="text-xs text-emerald-400">window: 0 ms (nothing outside Orders ever committed, or all committed together)</p>
      ) : (
        <p className="text-xs text-amber-400">
          window: <span className="font-mono tabular-nums">{fmtMs(sim.W ?? 0)}</span>
        </p>
      )}
    </Panel>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const isCrash = sim.f === 'crashmid' || sim.f === 'crashpub';

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed scripts and rules</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {CONSTANTS.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-sky-400">Step scripts and failures</summary>
          <div className="mt-2 space-y-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">Approach</th>
                  <th className="p-1.5 font-medium">Happy-path steps (cost)</th>
                  <th className="p-1.5 font-medium">On a failed step</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {SCRIPTS.map((s) => (
                  <tr key={s.approach} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5 text-zinc-100">{s.approach}</td>
                    <td className="p-1.5 font-mono tabular-nums">{s.happy}</td>
                    <td className="p-1.5">{s.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">Failure</th>
                  <th className="p-1.5 font-medium">What happens</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {FAILURE_RULES.map((s) => (
                  <tr key={s.failure} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5 text-zinc-100">{s.failure}</td>
                    <td className="p-1.5">{s.what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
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
        <ControlField label="Approach" help={CONTROL_HELP.approach}>
          <Segmented value={input.approach} options={APPROACH_OPTIONS} onChange={(approach) => patch({ approach })} />
        </ControlField>
        <ControlField label="Failure" help={CONTROL_HELP.failure}>
          <Segmented value={input.failure} options={FAILURE_OPTIONS} onChange={(failure) => patch({ failure })} />
        </ControlField>
        <ControlField
          label="Call round trip (r)"
          help={CONTROL_HELP.rtt}
          value={<span className="font-mono tabular-nums">{sim.r} ms</span>}
        >
          <Slider aria-label="Call round trip" value={sim.r} min={10} max={100} step={10} onChange={(rtt) => patch({ rtt })} />
        </ControlField>
        <ControlField
          label="Crashed process down for (D)"
          help={CONTROL_HELP.down}
          value={isCrash ? undefined : DOWN_UNUSED}
        >
          <Segmented value={input.down} options={DOWN_OPTIONS} onChange={(down) => patch({ down })} />
        </ControlField>
      </div>

      <ServiceStrip sim={sim} />
      <Timeline sim={sim} />
      <WindowBar sim={sim} />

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
                  <tr className="border-t border-zinc-800 align-top">
                    <td className="p-1.5">Steps</td>
                    <td className="p-1.5 font-mono tabular-nums" colSpan={2}>
                      {t.steps}
                    </td>
                  </tr>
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

      <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <summary className="cursor-pointer text-xs font-medium text-sky-400">Every approach and failure, as formulas</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-zinc-500">
                {FORMULA_HEAD.map((h) => (
                  <th key={h} className="p-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {FORMULAS.map((r, i) => (
                <tr key={i} className="border-t border-zinc-800 align-top">
                  {r.map((c, j) => (
                    <td key={j} className={j < 2 ? 'p-1.5 text-zinc-100' : 'p-1.5 font-mono tabular-nums'}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-500">{FORMULA_NOTE}</p>
        </div>
      </details>
    </div>
  );
}
