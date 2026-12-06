import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, MISSIONS, PRESETS, SETUP_NOTES } from './data';
import {
  ADD_1, ADD_2, CART_START, COPIES, LAT, simulate,
  type Conflict, type Copy, type DownOption, type SimInput, type Tone,
} from './sim';

const DEFAULTS: SimInput = { w: 2, r: 2, down: 'None', conflict: 'lww' };

const DOWN_OPTIONS: { value: DownOption; label: string }[] = [
  { value: 'None', label: 'None' },
  { value: 'A', label: 'A' },
  { value: 'C', label: 'C' },
  { value: 'A + B', label: 'A + B' },
];

const CONFLICT_OPTIONS: { value: Conflict; label: string }[] = [
  { value: 'lww', label: 'Last write wins' },
  { value: 'both', label: 'Keep both' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const BOX_Y: Record<Copy, number> = { A: 8, B: 58, C: 108 };

function CopyDiagram({ down, waitFor }: { down: Copy[]; waitFor: Copy[] }) {
  return (
    <svg viewBox="0 0 360 160" className="w-full max-w-md" role="img" aria-label="Coordinator connected to copies A, B and C, fastest first">
      <rect x={10} y={58} width={90} height={44} rx={6} className="fill-zinc-900 stroke-zinc-700" />
      <text x={55} y={77} textAnchor="middle" fontSize={11} className="fill-zinc-100">
        Coordinator
      </text>
      <text x={55} y={92} textAnchor="middle" fontSize={10} className="fill-zinc-500">
        any node
      </text>
      {COPIES.map((c) => {
        const isDown = down.includes(c);
        const waits = waitFor.includes(c);
        const y = BOX_Y[c];
        const stroke = isDown ? 'stroke-rose-500/70' : waits ? 'stroke-sky-400' : 'stroke-zinc-700';
        return (
          <g key={c}>
            <line
              x1={100}
              y1={80}
              x2={230}
              y2={y + 22}
              strokeWidth={1.5}
              strokeDasharray={isDown ? '4 4' : undefined}
              className={isDown ? 'stroke-rose-500/60' : waits ? 'stroke-sky-400' : 'stroke-zinc-600'}
            />
            {isDown && (
              <text x={165} y={(80 + y + 22) / 2 - 4} textAnchor="middle" fontSize={11} className="fill-rose-400 font-mono">
                ×
              </text>
            )}
            <rect x={230} y={y} width={120} height={44} rx={6} strokeWidth={waits && !isDown ? 2 : 1} className={cn('fill-zinc-900', stroke)} />
            <text
              x={290}
              y={y + 19}
              textAnchor="middle"
              fontSize={12}
              textDecoration={isDown ? 'line-through' : undefined}
              className={cn('font-mono', isDown ? 'fill-rose-400' : 'fill-zinc-100')}
            >
              {c} · {LAT[c]} ms
            </text>
            <text x={290} y={y + 34} textAnchor="middle" fontSize={10} className={isDown ? 'fill-rose-400' : waits ? 'fill-sky-400' : 'fill-zinc-500'}>
              {isDown ? 'down' : waits ? 'write waits for this' : 'reply not awaited'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function setName(s: Copy[]): string {
  return `{${s.join(', ')}}`;
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

      <ul className="max-w-prose list-disc space-y-1 pl-5 text-xs text-zinc-400">
        {SETUP_NOTES.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>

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
            label="Write quorum (W)"
            help="How many copies must confirm before a write counts as saved."
            value={<span className="font-mono tabular-nums">{sim.w}</span>}
          >
            <Slider aria-label="Write quorum W" value={sim.w} min={1} max={3} step={1} onChange={(w) => patch({ w })} />
          </ControlField>
          <ControlField
            label="Read quorum (R)"
            help="How many copies a read waits for before returning the newest answer."
            value={<span className="font-mono tabular-nums">{sim.r}</span>}
          >
            <Slider aria-label="Read quorum R" value={sim.r} min={1} max={3} step={1} onChange={(r) => patch({ r })} />
          </ControlField>
          <ControlField label="Copies down" help="Which copies are unreachable right now.">
            <Segmented value={input.down} options={DOWN_OPTIONS} onChange={(down) => patch({ down })} />
          </ControlField>
          <ControlField label="On conflict" help="What the store does when two writes to the same key clash.">
            <Segmented value={input.conflict} options={CONFLICT_OPTIONS} onChange={(conflict) => patch({ conflict })} />
          </ControlField>
        </div>

        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-xs font-medium text-zinc-100">Copies of cart:asha, fastest first</h3>
          <CopyDiagram down={sim.down} waitFor={sim.waitFor} />
          <p className="text-xs text-zinc-500">
            Sky outline = the {sim.w} fastest live {sim.w === 1 ? 'copy' : 'copies'} a write waits for. Rose = down.
          </p>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Overlap grid</h3>
        {sim.canWrite && sim.canRead ? (
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead>
                <tr className="text-zinc-500">
                  <th className="p-1 text-left font-medium">Write set \ read set</th>
                  {sim.readSets.map((rs) => (
                    <th key={rs.join('')} className="p-1 font-mono font-medium tabular-nums">
                      {setName(rs)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sim.writeSets.map((ws) => (
                  <tr key={ws.join('')}>
                    <th className="p-1 text-left font-mono font-medium tabular-nums text-zinc-400">{setName(ws)}</th>
                    {sim.readSets.map((rs) => {
                      const shares = rs.some((c) => ws.includes(c));
                      return (
                        <td
                          key={rs.join('')}
                          className={cn(
                            'border border-zinc-950 p-1 text-center font-mono tabular-nums',
                            shares ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/25 text-rose-300',
                          )}
                        >
                          {shares ? 'shares' : 'stale'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">No grid: {sim.canWrite ? 'reads' : 'writes'} are unavailable with these copies down.</p>
        )}
        <p className="text-xs text-zinc-500">
          Rows = every set of {sim.w} live {sim.w === 1 ? 'copy' : 'copies'} a write could land on; columns = every set of {sim.r} live{' '}
          {sim.r === 1 ? 'copy' : 'copies'} a read could ask. Emerald = the sets share a copy; rose = they don&apos;t, so that read is stale.
          The rose share is the stale-read chance.
        </p>
      </div>

      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Cart lane</h3>
        <ul className="space-y-1 font-mono text-xs tabular-nums text-zinc-300">
          <li>Start: [{CART_START.join(', ')}]</li>
          <li>
            Phone adds {ADD_1.item}: clicked {ADD_1.clicked}, stamp {ADD_1.stamp}
          </li>
          <li>
            Laptop adds {ADD_2.item}: clicked {ADD_2.clicked}, stamp {ADD_2.stamp} (clock 50 ms slow)
          </li>
          <li className={cn(sim.cart === null ? 'text-zinc-500' : input.conflict === 'both' ? 'text-emerald-400' : 'text-rose-400')}>
            After {input.conflict === 'both' ? 'keeping both' : 'last-write-wins'}:{' '}
            {sim.cart === null ? '— (writes refused)' : `[${sim.cart.join(', ')}]`}
          </li>
        </ul>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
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
        <p className="mt-2 text-xs text-zinc-500">Latencies are indicative toy constants.</p>
      </div>
    </div>
  );
}
