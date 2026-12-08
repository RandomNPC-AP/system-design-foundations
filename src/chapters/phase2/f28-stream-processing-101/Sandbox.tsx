import { useMemo, useState, type ReactNode } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import {
  BASIS_OPTIONS, CRASH_AT, CRASH_OPTIONS, DEFAULTS, END_AT, LATENESS_OPTIONS, LATE_TAP_IDS, TAPS, WINDOW_OPTIONS,
  fmtClock, fmtSigned, simulate,
  type SimInput, type SimResult, type Tone,
} from './sim';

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

const X0 = 24;
const XW = 592;
const Y_EVENT = 34;
const Y_ARRIVAL = 104;
const xOf = (t: number) => X0 + (Math.min(Math.max(t, 0), END_AT) / END_AT) * XW;

function Timeline({ sim }: { sim: SimResult }) {
  const activeY = sim.pt ? Y_ARRIVAL : Y_EVENT;
  return (
    <Panel
      title="Timeline: event time vs arrival time"
      note="Amber lines: taps 5, 10 and 12 arrive late. Sky dots are the row the job groups by. Hollow rose dot: dropped. Amber ring: added as a correction. Hover a dot for details."
    >
      <svg viewBox="0 0 640 140" className="w-full" role="img" aria-label="Taps on an event-time row and an arrival-time row from 10:00 to 10:05">
        {[0, 60, 120, 180, 240, 300].map((t) => (
          <g key={t}>
            <line x1={xOf(t)} x2={xOf(t)} y1={14} y2={118} className="stroke-zinc-700" strokeDasharray="3 3" />
            <text x={xOf(t)} y={134} textAnchor="middle" className="fill-zinc-500 font-mono text-[10px]">
              {fmtClock(t).slice(0, 5)}
            </text>
          </g>
        ))}
        <text x={X0} y={10} className="fill-zinc-500 text-[10px]">
          event time row
        </text>
        <text x={X0} y={Y_ARRIVAL + 18} className="fill-zinc-500 text-[10px]">
          arrival row
        </text>
        <line x1={X0} x2={X0 + XW} y1={Y_EVENT} y2={Y_EVENT} className="stroke-zinc-800" />
        <line x1={X0} x2={X0 + XW} y1={Y_ARRIVAL} y2={Y_ARRIVAL} className="stroke-zinc-800" />
        {sim.wmFinal !== null && (
          <g>
            <line x1={xOf(sim.wmFinal)} x2={xOf(sim.wmFinal)} y1={Y_EVENT - 16} y2={Y_EVENT + 16} className="stroke-sky-400" strokeWidth={2} />
            <text x={xOf(sim.wmFinal) - 4} y={Y_EVENT - 20} textAnchor="end" className="fill-sky-400 text-[10px]">
              watermark = newest − 10 s
            </text>
          </g>
        )}
        {sim.input.crash !== 'none' && (
          <g>
            <line x1={xOf(CRASH_AT)} x2={xOf(CRASH_AT)} y1={14} y2={118} className="stroke-rose-500" strokeWidth={1.5} />
            <text x={xOf(CRASH_AT) + 3} y={24} className="fill-rose-400 text-[10px]">
              crash 10:02:50
            </text>
          </g>
        )}
        {TAPS.map((t) => (
          <line
            key={`l${t.id}`}
            x1={xOf(t.et)}
            x2={xOf(t.at)}
            y1={Y_EVENT}
            y2={Y_ARRIVAL}
            className={LATE_TAP_IDS.includes(t.id) ? 'stroke-amber-500/70' : 'stroke-zinc-700'}
            strokeWidth={LATE_TAP_IDS.includes(t.id) ? 1.25 : 0.75}
          />
        ))}
        {TAPS.map((t) => {
          const st = sim.taps[t.id - 1];
          const lateTap = LATE_TAP_IDS.includes(t.id);
          const title = `Tap ${t.id} (${t.user}): tapped ${fmtClock(t.et)}, arrived ${fmtClock(t.at)}${
            st.wmAtArrival !== null ? `, watermark at arrival ${fmtClock(st.wmAtArrival)}` : ''
          }${st.dropped ? ', dropped from at least one window' : ''}${st.late ? ', added late as a correction' : ''}`;
          return (
            <g key={t.id}>
              {[Y_EVENT, Y_ARRIVAL].map((y) => {
                const x = xOf(y === Y_EVENT ? t.et : t.at);
                const active = y === activeY;
                const hollow = active && st.dropped;
                return (
                  <g key={y}>
                    {active && st.late && <circle cx={x} cy={y} r={7} className="fill-none stroke-amber-400" strokeWidth={1.5} />}
                    <circle
                      cx={x}
                      cy={y}
                      r={4}
                      className={cn(
                        hollow ? 'fill-zinc-950 stroke-rose-400' : active ? (lateTap ? 'fill-amber-400 stroke-amber-400' : 'fill-sky-400 stroke-sky-400') : 'fill-zinc-700 stroke-zinc-600',
                      )}
                      strokeWidth={1.5}
                    >
                      <title>{title}</title>
                    </circle>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </Panel>
  );
}

function CrashStrip({ sim }: { sim: SimResult }) {
  if (sim.input.crash === 'none') return null;
  return (
    <div className="rounded-lg border border-rose-500/40 bg-rose-500/5 p-2.5 font-mono text-xs tabular-nums text-rose-300">
      crash 10:02:50 → restore {sim.crashFrom} → replay {sim.replayed} taps
      {sim.resentRows > 0 ? ` · ${sim.resentRows} rows re-sent` : ' · nothing re-sent'}
    </div>
  );
}

function WindowTable({ sim }: { sim: SimResult }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
      <table className="w-full text-left text-xs">
        <caption className="p-2 text-left font-medium text-zinc-100">Windows: counted vs true</caption>
        <thead>
          <tr className="text-zinc-500">
            {['Window', 'True', 'Counted', 'Sent at (first result)', 'Corrections'].map((h) => (
              <th key={h} className="p-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {sim.windows.map((w) => (
            <tr key={w.key} className="border-t border-zinc-800 align-top">
              <td className="p-2 font-mono tabular-nums text-zinc-100">{w.label}</td>
              <td className="p-2 font-mono tabular-nums">{w.truth}</td>
              <td className={cn('p-2 font-mono tabular-nums', w.right ? 'text-emerald-400' : 'text-rose-400')}>
                {w.counted}
                {!w.right && ` (${fmtSigned(w.diff)})`}
              </td>
              <td className="p-2 font-mono tabular-nums">
                {w.firstAt === null ? '—' : `${w.firstCount} at ${fmtClock(w.firstAt)}${w.firstAtEnd ? ' (end)' : ''}`}
              </td>
              <td className="p-2 font-mono tabular-nums">
                {w.corrections.map((c) => (
                  <div key={c.at} className="text-amber-400">
                    {fmtSigned(c.delta)}
                    {c.tap !== null ? ` (tap ${c.tap})` : ''} at {fmtClock(c.at)}
                  </div>
                ))}
                {w.droppedTaps.map((d) => (
                  <div key={d.tap} className="text-rose-400">
                    tap {d.tap} dropped at {fmtClock(d.at)}
                  </div>
                ))}
                {w.resent && (
                  <div className="text-rose-400">
                    re-sent at {fmtClock(CRASH_AT)}
                    {sim.input.crash === 'ckptUpsert' ? ' (overwrites)' : ''}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
            title={p.blurb}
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
          label="Window"
          help="Fixed one-minute buckets, or overlapping two-minute buckets so each tap counts in two."
        >
          <Segmented value={sim.input.window} options={WINDOW_OPTIONS} onChange={(window) => patch({ window })} />
        </ControlField>
        <ControlField
          label="Time basis"
          help="Put each tap in the window of when the job received it, or of when the student tapped."
        >
          <Segmented value={sim.input.basis} options={BASIS_OPTIONS} onChange={(basis) => patch({ basis })} />
        </ControlField>
        <ControlField
          label="Allowed lateness"
          help="How long a window stays open for late taps after its first result is sent."
          value={sim.pt ? <span className="text-zinc-500">not used: processing time never waits</span> : undefined}
        >
          <Segmented value={sim.input.lateness} options={LATENESS_OPTIONS} onChange={(lateness) => patch({ lateness })} />
        </ControlField>
        <ControlField
          label="Crash at 10:02:50"
          help="Whether the job crashes, whether it saved a checkpoint, and whether the sink adds rows or overwrites them."
        >
          <Segmented value={sim.input.crash} options={CRASH_OPTIONS} onChange={(crash) => patch({ crash })} />
        </ControlField>
      </div>

      <Timeline sim={sim} />
      <CrashStrip sim={sim} />
      <WindowTable sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="text-[11px] text-zinc-500">{m.hint}</dd>}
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
        <div className="mt-3 space-y-5">
          {PRESET_TABLES.map((t) => (
            <div key={t.name} className="space-y-2 overflow-x-auto">
              <h4 className="text-xs font-medium text-zinc-100">{t.name}</h4>
              {t.intro && <p className="text-xs text-zinc-400">{t.intro}</p>}
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-zinc-500">
                    {t.windowHead.map((h) => (
                      <th key={h} className="p-1.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {t.windowRows.map((r, i) => (
                    <tr key={i} className="border-t border-zinc-800 align-top">
                      {r.map((c, j) => (
                        <td key={j} className="p-1.5 font-mono tabular-nums">
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-zinc-500">
                    <th className="p-1.5 font-medium">Metric</th>
                    <th className="p-1.5 font-medium">Arithmetic</th>
                    <th className="p-1.5 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {t.metricRows.map(([q, a, v]) => (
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
