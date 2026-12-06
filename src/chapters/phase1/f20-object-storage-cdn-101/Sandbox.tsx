import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import { DEFAULTS, fmtMs, fmtTB, simulate, type Distance, type SimResult, type SizeKey, type Tone, type UploadPath } from './sim';

const DISTANCE_CHOICES: { value: Distance; label: string }[] = [
  { value: 'city', label: 'Same city' },
  { value: 'continent', label: 'Same continent' },
  { value: 'world', label: 'Other side of the world' },
];
const SIZE_CHOICES: { value: SizeKey; label: string }[] = [
  { value: '50KB', label: '50 KB thumbnail' },
  { value: '2MB', label: '2 MB photo' },
  { value: '200MB', label: '200 MB recording' },
];
const PATH_CHOICES: { value: UploadPath; label: string }[] = [
  { value: 'proxy', label: 'Through app server' },
  { value: 'presigned', label: 'Presigned direct' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

type NodeTone = 'sky' | 'amber' | 'rose' | 'emerald' | 'idle';

const NODE_STYLE: Record<NodeTone, string> = {
  sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
  emerald: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  idle: 'border-zinc-800 bg-zinc-950 text-zinc-500',
};

function Node({ label, sub, tone, dashed }: { label: string; sub?: string; tone: NodeTone; dashed?: boolean }) {
  return (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', NODE_STYLE[tone], dashed && 'border-dashed')}>
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Edge({ label, tone, dashed }: { label?: string; tone: 'sky' | 'amber' | 'rose' | 'idle'; dashed?: boolean }) {
  const color = tone === 'sky' ? 'text-sky-400' : tone === 'amber' ? 'text-amber-400' : tone === 'rose' ? 'text-rose-400' : 'text-zinc-600';
  return (
    <div className={cn('flex min-w-20 flex-col items-center px-1 text-[11px]', color)}>
      {label && <span className="font-mono tabular-nums">{label}</span>}
      <span className="flex w-full items-center justify-center">
        {dashed && <span className="mr-0.5 h-px w-4 border-t border-dashed border-zinc-600" aria-hidden />}
        <ArrowRight className="size-3.5" aria-hidden />
      </span>
    </div>
  );
}

function HitGrid({ hit }: { hit: number }) {
  return (
    <div className="grid w-fit grid-cols-10 gap-0.5" role="img" aria-label={`${hit} of 100 downloads answered by an edge, ${100 - hit} fetched from the origin`}>
      {Array.from({ length: 100 }, (_, i) => (
        <span key={i} className={cn('size-1.5 rounded-full', i < hit ? 'bg-emerald-400' : 'bg-amber-400')} />
      ))}
    </div>
  );
}

function DeliveryStrip({ sim }: { sim: SimResult }) {
  const originTone = sim.originRps > 0 ? 'sky' : 'idle';
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Delivery strip</h3>
      <div className="flex flex-wrap items-center gap-4">
        <div className="overflow-x-auto">
          <div className="flex min-w-max items-center">
            <Node label="Users" sub={sim.distance === 'city' ? 'same city' : sim.distance === 'continent' ? 'same continent' : 'far side of the world'} tone="sky" />
            <Edge tone="sky" label="100 downloads/s · 10 ms" />
            <Node label="Edge location" sub={`${sim.hit}% hit`} tone="emerald" />
            <Edge tone={originTone} dashed={sim.originRps === 0} label={`${sim.originRps}/s · ${sim.rttO} ms`} />
            <Node label="Origin bucket" sub={`${sim.originRps}/s`} tone={sim.originRps > 0 ? 'sky' : 'idle'} />
          </div>
        </div>
        <HitGrid hit={sim.hit} />
      </div>
      <p className="text-xs text-zinc-500">
        Emerald dots = edge hits, amber = misses that go to the origin. The edge &rarr; origin arrow is sky when traffic reaches the origin.
      </p>
    </div>
  );
}

function TimeBar({ label, rtt, total, max, tone }: { label: string; rtt: number; total: number; max: number; tone: 'emerald' | 'rose' }) {
  const denom = Math.max(max, 1);
  const w = (x: number) => `${Math.min(100, Math.max(0, (x / denom) * 100))}%`;
  const rttColor = tone === 'emerald' ? 'bg-emerald-500' : 'bg-rose-500';
  const xferColor = tone === 'emerald' ? 'bg-emerald-500/40' : 'bg-rose-500/40';
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-xs">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono tabular-nums text-zinc-100">{fmtMs(total)}</span>
      </div>
      <div className="flex h-2.5 w-full rounded bg-zinc-950">
        <div className={cn('h-full rounded-l', rttColor)} style={{ width: w(rtt) }} />
        <div className={cn('h-full', xferColor)} style={{ width: w(Math.max(0, total - rtt)) }} />
      </div>
    </div>
  );
}

function TimeBars({ sim }: { sim: SimResult }) {
  const avgPct = Math.min(100, Math.max(0, (sim.tAvg / Math.max(sim.tO, 1)) * 100));
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Time per download</h3>
      <div className="relative space-y-2">
        <TimeBar label="Edge hit" rtt={10} total={sim.tE} max={sim.tO} tone="emerald" />
        <TimeBar label="Origin fetch" rtt={sim.rttO} total={sim.tO} max={sim.tO} tone="rose" />
        <div className="relative h-4">
          <div className="absolute inset-y-0 w-px bg-sky-400" style={{ left: `${avgPct}%` }} aria-hidden />
          <span
            className="absolute top-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-sky-400"
            style={{ left: `${avgPct}%`, transform: avgPct > 70 ? 'translateX(-100%)' : 'translateX(4px)' }}
          >
            average {fmtMs(sim.tAvg)}
          </span>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Solid = round trip, faded = transfer. Bar widths share one scale (the origin fetch); the sky marker is the average.</p>
    </div>
  );
}

function UploadDoor({ sim }: { sim: SimResult }) {
  const fill = Math.min(100, sim.nicUtil * 100);
  const appTone: NodeTone = sim.saturated ? 'rose' : 'sky';
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Upload door</h3>
      <div className="overflow-x-auto">
        {sim.proxy ? (
          <div className="flex min-w-max items-center">
            <Node label="Browser" tone="sky" />
            <Edge tone={sim.saturated ? 'rose' : 'sky'} label={`${sim.sMb} MB in`} />
            <div className={cn('w-40 space-y-1 rounded-md border px-2 py-1 text-center text-xs', NODE_STYLE[appTone])}>
              <div>App server</div>
              <div className="h-1.5 w-full rounded bg-zinc-950">
                <div className={cn('h-full rounded', sim.saturated ? 'bg-rose-500' : 'bg-sky-500')} style={{ width: `${fill}%` }} />
              </div>
              <div className="font-mono text-[11px] tabular-nums opacity-80">
                {sim.saturated ? `${Math.round(sim.nicUtil * 100).toLocaleString('en-US')}% (saturated)` : `${Math.round(sim.nicUtil * 100)}% of 125 MB/s`}
              </div>
            </div>
            <Edge tone={sim.saturated ? 'rose' : 'sky'} label={`${sim.sMb} MB out`} />
            <Node label="Bucket" tone="emerald" />
          </div>
        ) : (
          <div className="flex min-w-max items-center">
            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center">
                <Node label="Browser" tone="sky" />
                <Edge tone="sky" label={`${sim.sMb} MB direct`} />
                <Node label="Bucket" tone="emerald" />
              </div>
              <div className="flex items-center gap-1.5">
                <Node label="App server: signs URL" sub="0 MB/s of files" tone="idle" dashed />
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        The app-server box fills to its network-card use at peak (10 uploads/s) and turns rose when saturated. Direct uploads leave it only the dashed
        signing box.
      </p>
    </div>
  );
}

function DiskBars({ sim }: { sim: SimResult }) {
  const max = Math.max(sim.copiesTB, 1e-9);
  const rows: { label: string; tb: number; color: string }[] = [
    { label: 'Logical files', tb: sim.logicalTB, color: 'bg-zinc-500' },
    { label: '3 full copies (3×)', tb: sim.copiesTB, color: 'bg-amber-500' },
    { label: 'Erasure 6 + 3 (1.5×)', tb: sim.ecTB, color: 'bg-emerald-500' },
  ];
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Raw disk after one year of uploads</h3>
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.label} className="space-y-0.5">
            <div className="flex justify-between text-xs">
              <span className="text-zinc-300">{r.label}</span>
              <span className="font-mono tabular-nums text-zinc-100">{fmtTB(r.tb)}</span>
            </div>
            <div className="h-2 w-full rounded bg-zinc-950">
              <div className={cn('h-full rounded', r.color)} style={{ width: `${Math.min(100, (r.tb / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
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
        <ControlField
          label="Edge hit ratio"
          help="Share of downloads an edge answers from its own copy; 0% behaves like having no CDN."
          value={<span className="font-mono tabular-nums">{sim.hit}%</span>}
        >
          <Slider aria-label="Edge hit ratio" value={sim.hit} min={0} max={99} step={1} onChange={(hit) => patch({ hit })} />
        </ControlField>
        <ControlField label="Users' distance" help="How far your users are from the origin bucket; the nearest edge is always 10 ms away.">
          <Segmented value={sim.distance} options={DISTANCE_CHOICES} onChange={(distance) => patch({ distance })} />
        </ControlField>
        <ControlField label="File size" help="Size of every file being uploaded and downloaded in this run.">
          <Segmented value={sim.size} options={SIZE_CHOICES} onChange={(size) => patch({ size })} />
        </ControlField>
        <ControlField label="Upload path" help="Whether upload bytes pass through your app server or go straight from the browser to the bucket.">
          <Segmented value={sim.path} options={PATH_CHOICES} onChange={(path) => patch({ path })} />
        </ControlField>
      </div>

      <DeliveryStrip sim={sim} />
      <TimeBars sim={sim} />
      <UploadDoor sim={sim} />
      <DiskBars sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>
              {m.value}
              {m.accent && <span className="text-emerald-400"> {m.accent}</span>}
            </dd>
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
