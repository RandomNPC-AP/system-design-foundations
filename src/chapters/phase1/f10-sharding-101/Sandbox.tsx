import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, PRESETS, RING_NOTE, RULES } from './data';
import { K, TOKENS, simulate, type Segment, type SimInput, type SimResult, type Strategy, type Tone } from './sim';

const DEFAULTS: SimInput = { strategy: 'mod', shards: 3, add: false, hotPct: 0 };

const STRATEGIES: { value: Strategy; label: string }[] = [
  { value: 'range', label: 'Range' },
  { value: 'mod', label: 'Hash mod N' },
  { value: 'ring', label: 'Hash ring' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const BAR_SCALE = 900; // keys: the tallest possible bar is 840
const BAR_H = 96; // px

function blockStyle(shard: number, newShard: boolean): string {
  if (newShard) return 'bg-amber-500/30 text-amber-200 border-amber-500/50';
  return shard % 2 === 0 ? 'bg-sky-500/25 text-sky-200 border-sky-500/40' : 'bg-sky-500/10 text-sky-300 border-sky-500/30';
}

function RangeStrip({ segments, add, n }: { segments: Segment[]; add: boolean; n: number }) {
  return (
    <div>
      <div className="flex h-9 w-full overflow-hidden rounded-md border border-zinc-800" role="img" aria-label="IDs 0 to 1,679 cut into blocks per shard">
        {segments.map((s) => (
          <div
            key={`${s.shard}-${s.from}`}
            style={{ width: `${(s.size / K) * 100}%` }}
            className={cn('flex flex-col items-center justify-center overflow-hidden border-r text-[10px] leading-tight last:border-r-0', blockStyle(s.shard, add && s.shard === n))}
          >
            <span className="font-mono tabular-nums">S{s.shard}</span>
            <span className="font-mono tabular-nums opacity-70">
              {s.from}-{s.to}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        ID axis 0 to 1,679, oldest left, newest right. Every new sign-up (1,680 and up) lands in the right-most block.
      </p>
    </div>
  );
}

function ModStrip({ neff, add, n }: { neff: number; add: boolean; n: number }) {
  return (
    <div>
      <div className="flex gap-1.5" role="img" aria-label={`${neff} buckets by remainder`}>
        {Array.from({ length: neff }, (_, r) => (
          <div
            key={r}
            className={cn('flex-1 rounded-md border px-1 py-1.5 text-center font-mono text-[11px] tabular-nums', blockStyle(r, add && r === n))}
          >
            <div>
              p mod {neff} = {r}
            </div>
            <div className="opacity-70">S{r}</div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-zinc-500">Neighbouring IDs get far-apart hash values p, so they land in different buckets.</p>
    </div>
  );
}

function polar(cx: number, cy: number, r: number, frac: number): [number, number] {
  const a = frac * 2 * Math.PI - Math.PI / 2;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function RingStrip({ sim, add, n }: { sim: SimResult; add: boolean; n: number }) {
  const cx = 110;
  const cy = 110;
  const r = 78;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 220 220" className="size-48 shrink-0" role="img" aria-label="Hash ring with shard positions">
        {sim.segments.map((s) => {
          const f0 = s.from / K;
          const f1 = (s.to + 1) / K;
          const [x0, y0] = polar(cx, cy, r, f0);
          const [x1, y1] = polar(cx, cy, r, f1);
          const large = f1 - f0 > 0.5 ? 1 : 0;
          const isNew = add && s.shard === n;
          const stroke = isNew ? '#f59e0b' : s.shard % 2 === 0 ? '#0ea5e9' : '#38bdf8';
          return (
            <path
              key={`${s.shard}-${s.from}`}
              d={`M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`}
              fill="none"
              stroke={stroke}
              strokeOpacity={s.shard % 2 === 0 || isNew ? 0.55 : 0.28}
              strokeWidth={14}
            />
          );
        })}
        {sim.tokens.map((t, i) => {
          const [x, y] = polar(cx, cy, r, t / K);
          const [lx, ly] = polar(cx, cy, r + 22, t / K);
          const isNew = add && i === n;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={5} fill={isNew ? '#f59e0b' : '#38bdf8'} stroke="#09090b" strokeWidth={1.5} />
              <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={10} className="fill-zinc-300 font-mono">
                S{i}
              </text>
            </g>
          );
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize={10} className="fill-zinc-500">
          hash value p
        </text>
        <text x={cx} y={cy + 9} textAnchor="middle" fontSize={10} className="fill-zinc-500 font-mono">
          0 at top, clockwise
        </text>
      </svg>
      <ul className="space-y-0.5 text-xs text-zinc-400">
        {sim.tokens.map((t, i) => (
          <li key={i} className="font-mono tabular-nums">
            <span className={add && i === n ? 'text-amber-400' : 'text-sky-400'}>S{i}</span> at position {t}
          </li>
        ))}
        <li className="max-w-xs pt-1 font-sans text-zinc-500">{RING_NOTE}</li>
      </ul>
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const n = Math.min(8, Math.max(2, Math.round(input.shards)));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-2 font-medium">Strategy</th>
              <th className="p-2 font-medium">Rule (before adding)</th>
              <th className="p-2 font-medium">Adding one shard (N → N + 1)</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {RULES.map((r) => (
              <tr key={r.strategy} className="border-t border-zinc-800 align-top">
                <td className="p-2 font-medium text-zinc-100">{r.strategy}</td>
                <td className="p-2">{r.before}</td>
                <td className="p-2">{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
          <ControlField label="Strategy" help="How a student's ID picks a shard.">
            <Segmented value={input.strategy} options={STRATEGIES} onChange={(strategy) => patch({ strategy })} />
          </ControlField>
          <ControlField
            label="Shards (N)"
            help="How many shards the data is split across."
            value={<span className="font-mono tabular-nums">{n}</span>}
          >
            <Slider aria-label="Number of shards" value={n} min={2} max={8} step={1} onChange={(shards) => patch({ shards })} />
          </ControlField>
          <ControlField label="Add one shard" help="Show the layout after adding shard N + 1 and count the keys that move.">
            <Toggle checked={input.add} onChange={(add) => patch({ add })}>
              Add shard S{n}
            </Toggle>
          </ControlField>
          <ControlField
            label="Hot-key share"
            help="Share of all reads that go to one celebrity student, ID 0."
            value={<span className="font-mono tabular-nums">{input.hotPct}%</span>}
          >
            <Slider aria-label="Hot-key share of reads in percent" value={input.hotPct} min={0} max={50} step={5} onChange={(hotPct) => patch({ hotPct })} />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">Layout</h3>
          {input.strategy === 'range' && <RangeStrip segments={sim.segments} add={input.add} n={n} />}
          {input.strategy === 'mod' && <ModStrip neff={sim.neff} add={input.add} n={n} />}
          {input.strategy === 'ring' && <RingStrip sim={sim} add={input.add} n={n} />}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Keys per shard</h3>
        <ul className="flex items-end gap-2" aria-label="Keys held by each shard">
          {sim.keys.map((k, i) => {
            const hot = i === sim.busiestIdx && sim.saturated;
            const keptH = (sim.kept[i] / BAR_SCALE) * BAR_H;
            const gainedH = (sim.gained[i] / BAR_SCALE) * BAR_H;
            return (
              <li key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="font-mono text-xs tabular-nums text-zinc-300">{k.toLocaleString()}</span>
                <div
                  className="flex w-full max-w-14 flex-col justify-end overflow-hidden rounded-sm border border-zinc-800 bg-zinc-950"
                  style={{ height: BAR_H }}
                  role="img"
                  aria-label={`S${i}: ${k} keys${sim.gained[i] > 0 ? `, ${sim.gained[i]} arrived by moving` : ''}`}
                >
                  <div className="bg-amber-500/70 transition-[height] motion-reduce:transition-none" style={{ height: gainedH }} />
                  <div className={cn('transition-[height] motion-reduce:transition-none', hot ? 'bg-rose-500/70' : 'bg-sky-500/70')} style={{ height: keptH }} />
                </div>
                <span className={cn('font-mono text-xs tabular-nums', hot ? 'text-rose-400' : 'text-zinc-400')}>S{i}</span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">{Math.round(sim.loads[i])}/s</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-zinc-500">
          Bar height = keys held (sky). Amber = keys that arrived by moving when a shard was added. Rose = the busiest shard when it is over
          its 400 reads/s capacity. Numbers under each bar are reads/s.
        </p>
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
        <p className="mt-2 text-xs text-zinc-500">
          Capacities are indicative toy numbers. Ring positions: {TOKENS.join(', ')}.
        </p>
      </div>
    </div>
  );
}
