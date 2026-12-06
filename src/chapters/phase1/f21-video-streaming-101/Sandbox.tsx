import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import {
  CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, STORAGE_CAPTION, STORAGE_ROWS, TUNNEL_REPLAY, WORKLOAD,
  WORKLOAD_NOTE,
} from './data';
import { DEFAULTS, LADDER, MAX_BUF_S, bwAt, fmtS, simulate, type ModeId, type NetId, type SimResult, type Tone } from './sim';

const NET_OPTIONS: { value: NetId; label: string }[] = [
  { value: 'steady', label: 'Steady 4 Mbps' },
  { value: 'tunnel', label: 'Train tunnel' },
  { value: 'slow', label: 'Slow 3G-ish' },
];
const MODE_OPTIONS: { value: ModeId; label: string }[] = [
  { value: 'fixed1080', label: 'Fixed 1080p' },
  { value: 'fixed480', label: 'Fixed 480p' },
  { value: 'adaptive', label: 'Adaptive' },
];
const SEG_CHOICES = [2, 4, 6].map((s) => ({ value: String(s), label: `${s} s` }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const RUNG_FILL = ['fill-sky-200', 'fill-sky-300', 'fill-sky-500', 'fill-sky-700'];
const RUNG_SWATCH = ['bg-sky-200', 'bg-sky-300', 'bg-sky-500', 'bg-sky-700'];

const W = 720;
const PAD_L = 44;
const PAD_R = 10;
const PLOT_W = W - PAD_L - PAD_R;

function Timeline({ sim }: { sim: SimResult }) {
  const tMax = Math.max(70, Math.ceil(sim.endT / 10) * 10);
  const x = (t: number) => PAD_L + (Math.min(t, tMax) / tMax) * PLOT_W;

  // panel geometry
  const bwTop = 14;
  const bwH = 34;
  const segTop = bwTop + bwH + 22;
  const segH = 26;
  const bufTop = segTop + segH + 30;
  const bufH = 90;
  const H = bufTop + bufH + 24;
  const yBuf = (v: number) => bufTop + bufH - (Math.min(v, 22) / 22) * bufH;

  const ticks: number[] = [];
  for (let t = 0; t <= tMax; t += 10) ticks.push(t);

  const bwBars = Array.from({ length: Math.ceil(tMax) }, (_, s) => s);
  const poly = sim.points.map((p) => `${x(p.t).toFixed(1)},${yBuf(p.buf).toFixed(1)}`).join(' ');
  const startupTo = sim.startupS;

  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Replay timeline (wall clock, seconds)</h3>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] w-full" role="img" aria-label="Bandwidth, segment downloads and buffer level over time">
          {/* Bandwidth strip */}
          <text x={PAD_L - 6} y={bwTop + 10} textAnchor="end" className="fill-zinc-500 text-[10px]">Mbps</text>
          {bwBars.map((s) => {
            const bw = bwAt(sim.net, s);
            const h = (bw / 4) * bwH;
            const dip = sim.net === 'tunnel' && s >= 10 && s < 30;
            return (
              <rect
                key={s}
                x={x(s)}
                y={bwTop + bwH - h}
                width={Math.max(PLOT_W / tMax - 0.5, 0.5)}
                height={h}
                className={dip ? 'fill-amber-500/70' : 'fill-zinc-600'}
              />
            );
          })}
          <text x={PAD_L + 2} y={bwTop + 8} className="fill-zinc-300 font-mono text-[10px]">bandwidth: 4 Mbps scale</text>

          {/* Segment lane */}
          <text x={PAD_L - 6} y={segTop + 17} textAnchor="end" className="fill-zinc-500 text-[10px]">segments</text>
          {sim.segs.map((s) => {
            const w = x(s.finish) - x(s.start);
            return (
              <g key={s.i}>
                <rect x={x(s.start)} y={segTop} width={Math.max(w - 0.5, 0.5)} height={segH} className={RUNG_FILL[s.rung]} />
                {w >= 22 && (
                  <text x={x(s.start) + w / 2} y={segTop + 16} textAnchor="middle" className={cn('font-mono text-[9px]', s.rung >= 2 ? 'fill-zinc-950' : 'fill-zinc-900')}>
                    {LADDER[s.rung].name}
                  </text>
                )}
                {w >= 22 && (
                  <text x={x(s.start) + w / 2} y={segTop + segH + 10} textAnchor="middle" className="fill-zinc-500 font-mono text-[8px]">
                    {fmtS(s.thr)}
                  </text>
                )}
              </g>
            );
          })}
          <text x={PAD_L + 2} y={segTop + segH + 22} className="fill-zinc-500 text-[9px]">measured Mbps under each segment (wide enough to label)</text>

          {/* Buffer */}
          <text x={PAD_L - 6} y={bufTop + 10} textAnchor="end" className="fill-zinc-500 text-[10px]">buffer s</text>
          {startupTo > 0 && (
            <g>
              <rect x={x(0)} y={bufTop} width={Math.max(x(startupTo) - x(0), 1)} height={bufH} className="fill-zinc-600/40" />
              {x(startupTo) - x(0) > 36 && <text x={x(0) + 3} y={bufTop + 12} className="fill-zinc-300 text-[10px]">starting</text>}
            </g>
          )}
          {sim.stallBands.map((b, i) => (
            <g key={i}>
              <rect x={x(b.from)} y={bufTop} width={Math.max(x(b.to) - x(b.from), 1)} height={bufH} className="fill-rose-500/25" />
              {x(b.to) - x(b.from) > 90 && (
                <text x={x(b.from) + 3} y={bufTop + 12} className="fill-rose-400 text-[10px]">stalled (buffer empty)</text>
              )}
            </g>
          ))}
          <line x1={PAD_L} x2={W - PAD_R} y1={yBuf(MAX_BUF_S)} y2={yBuf(MAX_BUF_S)} className="stroke-zinc-500" strokeDasharray="4 3" />
          <text x={W - PAD_R} y={yBuf(MAX_BUF_S) - 2} textAnchor="end" className="fill-zinc-500 font-mono text-[9px]">cap 20 s</text>
          <line x1={PAD_L} x2={W - PAD_R} y1={yBuf(sim.target)} y2={yBuf(sim.target)} className="stroke-amber-500/70" strokeDasharray="4 3" />
          <text x={W - PAD_R} y={yBuf(sim.target) - 2} textAnchor="end" className="fill-amber-400 font-mono text-[9px]">startup target {sim.target} s</text>
          <polyline points={poly} fill="none" className="stroke-emerald-400" strokeWidth="1.5" />

          {/* Axis */}
          <line x1={PAD_L} x2={W - PAD_R} y1={bufTop + bufH} y2={bufTop + bufH} className="stroke-zinc-700" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={bufTop + bufH} y2={bufTop + bufH + 3} className="stroke-zinc-600" />
              <text x={x(t)} y={bufTop + bufH + 14} textAnchor="middle" className="fill-zinc-500 font-mono text-[9px]">{t}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
        {LADDER.map((l, i) => (
          <span key={l.name} className="flex items-center gap-1">
            <span className={cn('inline-block size-2.5 rounded-sm', RUNG_SWATCH[i])} aria-hidden />
            <span className="font-mono tabular-nums">{l.name}</span>
          </span>
        ))}
        <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-sm bg-amber-500/70" aria-hidden />tunnel seconds</span>
        <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-sm bg-emerald-400" aria-hidden />buffer</span>
        <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-sm bg-rose-500/40" aria-hidden />stalled</span>
      </div>
      <p className={cn('font-mono text-xs tabular-nums', sim.stallCount > 0 ? 'text-rose-400' : 'text-emerald-400')}>
        {sim.stallCount > 0
          ? `status: stalled (buffer empty) ${sim.stallCount} time${sim.stallCount === 1 ? '' : 's'}, replay ends at ${fmtS(sim.endT)} s`
          : `status: playing smoothly, replay ends at ${fmtS(sim.endT)} s`}
      </p>
    </div>
  );
}

function SegmentTable({ sim }: { sim: SimResult }) {
  return (
    <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3" open>
      <summary className="cursor-pointer text-xs font-medium text-sky-400">Per-segment timeline</summary>
      <div className="mt-2 max-h-80 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-1.5 font-medium">#</th>
              <th className="p-1.5 font-medium">Bandwidth at start</th>
              <th className="p-1.5 font-medium">Rung</th>
              <th className="p-1.5 font-medium">Download</th>
              <th className="p-1.5 font-medium">Measured</th>
              <th className="p-1.5 font-medium">Buffer before → after</th>
              <th className="p-1.5 font-medium">Stall</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums text-zinc-300">
            {sim.segs.map((s) => (
              <tr key={s.i} className="border-t border-zinc-800 align-top">
                <td className="p-1.5">{s.i}</td>
                <td className="p-1.5">{fmtS(s.bw)} Mbps</td>
                <td className="p-1.5 text-sky-300">{LADDER[s.rung].name}</td>
                <td className="p-1.5">
                  {fmtS(s.start)} → {fmtS(s.finish)} s{s.waitS > 0 ? ` (waited ${fmtS(s.waitS)})` : ''}
                </td>
                <td className="p-1.5">{fmtS(s.thr)} Mbps</td>
                <td className="p-1.5">
                  {fmtS(s.bufBefore)} → {fmtS(s.bufAfter)} s
                </td>
                <td className={cn('p-1.5', s.stallS > 0 ? 'text-rose-400' : 'text-zinc-600')}>
                  {s.stallS > 0 ? `${fmtS(s.stallS)} s from ${fmtS(s.stallAt)}` : '–'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function StoragePanel() {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Ladder storage (static, no control)</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-1.5 font-medium">Rung (Mbps)</th>
              <th className="p-1.5 font-medium">60 s clip</th>
              <th className="p-1.5 font-medium">10-minute video</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {STORAGE_ROWS.map((r) => (
              <tr key={r.rung} className={cn('border-t border-zinc-800', r.total && 'font-medium text-zinc-100')}>
                <td className="p-1.5">{r.rung}</td>
                <td className="p-1.5 font-mono tabular-nums">{r.clip}</td>
                <td className="p-1.5 font-mono tabular-nums">{r.ten}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-zinc-500">{STORAGE_CAPTION}</p>
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<typeof input>) => setInput((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>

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

      <div className="grid gap-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2">
        <ControlField label="Network" help="How fast segments arrive each second (the tunnel drops to 0.5 Mbps from 10 s to 30 s).">
          <Segmented value={sim.net} options={NET_OPTIONS} onChange={(net) => patch({ net })} />
        </ControlField>
        <ControlField label="Player" help="Always one rung, or pick each segment's rung from the last download's speed.">
          <Segmented value={sim.mode} options={MODE_OPTIONS} onChange={(mode) => patch({ mode })} />
        </ControlField>
        <ControlField label="Segment length" help="Seconds of video per file; shorter means more files but faster reactions.">
          <Segmented value={String(sim.segS)} options={SEG_CHOICES} onChange={(s) => patch({ segS: Number(s) })} />
        </ControlField>
        <ControlField
          label="Startup buffer target"
          help="Seconds of video the player wants before it starts, and again before it resumes after a stall."
          value={<span className="font-mono tabular-nums">{sim.target} s</span>}
        >
          <Slider aria-label="Startup buffer target" value={sim.target} min={2} max={12} step={2} onChange={(target) => patch({ target })} />
        </ControlField>
      </div>

      <Timeline sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>

      <SegmentTable sim={sim} />
      <StoragePanel />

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
            <div key={t.name} className="space-y-1">
              <div className="overflow-x-auto">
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
              <p className="text-xs text-zinc-500">{t.intro} {t.check}</p>
            </div>
          ))}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="pb-1 text-left font-medium text-zinc-100">
                Train tunnel: full replay (buffer shown just before → just after each arrival; playback starts at 0.4 s)
              </caption>
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1.5 font-medium">#</th>
                  <th className="p-1.5 font-medium">Rung</th>
                  <th className="p-1.5 font-medium">Mb</th>
                  <th className="p-1.5 font-medium">Download start → finish</th>
                  <th className="p-1.5 font-medium">Measured Mbps</th>
                  <th className="p-1.5 font-medium">Next rung (0.8 × measured)</th>
                  <th className="p-1.5 font-medium">Buffer before → after</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-zinc-300">
                {TUNNEL_REPLAY.map((r) => (
                  <tr key={r.n} className="border-t border-zinc-800 align-top">
                    <td className="p-1.5">{r.n}</td>
                    <td className="p-1.5">{r.rung}</td>
                    <td className="p-1.5">{r.mb}</td>
                    <td className="p-1.5">{r.span}</td>
                    <td className="p-1.5">{r.thr}</td>
                    <td className="p-1.5">{r.next}</td>
                    <td className="p-1.5">{r.buf}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-zinc-500">{MISSION_ARITHMETIC}</p>
        </div>
      </details>
    </div>
  );
}
