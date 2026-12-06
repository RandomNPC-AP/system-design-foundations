import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, Users } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULTS, MISSIONS, MISSIONS_FOOTNOTE, PRESETS } from './data';
import { LAG_MAX, LAG_STEP, simulate, type LinkResult, type Mode, type NodeResult, type ReadFrom, type SimInput, type Tone } from './sim';

const MODES: { value: Mode; label: string }[] = [
  { value: 'async', label: 'Async' },
  { value: 'semi', label: 'Semi-sync (1 follower)' },
  { value: 'sync', label: 'Sync (all)' },
];

const READ_FROM: { value: ReadFrom; label: string }[] = [
  { value: 'leader', label: 'Leader' },
  { value: 'follower', label: 'Any follower' },
  { value: 'own', label: 'Leader for own writes' },
];

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

const ZONE: Record<NodeResult['id'], string> = {
  L0: 'zone A',
  F1: 'zone B · 2 ms away',
  F2: 'other region · 20 ms away',
};

function roleLabel(n: NodeResult): { text: string; style: string } {
  switch (n.role) {
    case 'down':
      return { text: 'down', style: 'text-rose-400' };
    case 'promoted':
      return { text: 'leader (promoted)', style: 'text-emerald-400' };
    case 'leader':
      return { text: 'leader', style: 'text-emerald-400' };
    default:
      return { text: 'follower', style: 'text-zinc-400' };
  }
}

function NodeBox({ node, incoming }: { node: NodeResult; incoming?: LinkResult }) {
  const role = roleLabel(node);
  const down = node.role === 'down';
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <div
        className={cn(
          'space-y-0.5 rounded-md border p-2 text-xs',
          down ? 'border-zinc-800 bg-zinc-950 opacity-60' : 'border-zinc-700 bg-zinc-950',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={cn('font-medium', down ? 'text-zinc-500 line-through' : 'text-zinc-100')}>{node.name}</span>
          <span className={cn('font-mono', role.style)}>{role.text}</span>
        </div>
        <div className="text-zinc-500">{ZONE[node.id]}</div>
        {node.lag !== null && (
          <div className="font-mono tabular-nums text-zinc-400">
            lag{' '}
            <span className={node.lag > 0 ? 'text-amber-400' : 'text-emerald-400'}>{node.lag} ms</span>
          </div>
        )}
        {node.readsHere && !down && (
          <div className="flex items-center gap-1 text-sky-400">
            <ArrowDown className="size-3.5 opacity-70" aria-hidden />
            serves reads
          </div>
        )}
      </div>
      {incoming && (
        <div
          className={cn(
            'flex items-center gap-1 rounded-md border px-1.5 py-1 font-mono text-xs tabular-nums',
            incoming.waits ? 'border-sky-500/40 text-sky-300' : 'border-amber-500/40 text-amber-300',
          )}
        >
          <ArrowRight className="size-3.5 shrink-0 opacity-70" aria-hidden />
          {incoming.from === 'F1' ? 'from F1: ' : ''}
          {incoming.label}
        </div>
      )}
    </div>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const syncMode = input.mode === 'sync';

  const linkTo = (id: NodeResult['id']) => sim.links.find((l) => l.to === id);

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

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
          <ControlField label="Replication mode" help='How many followers must confirm a write before the leader says "saved".'>
            <Segmented value={input.mode} options={MODES} onChange={(mode) => patch({ mode })} />
          </ControlField>
          <ControlField
            label="Replication lag"
            help="How far an async follower trails the leader."
            value={syncMode ? 'n/a in Sync' : <span className="font-mono tabular-nums">{input.lagMs.toLocaleString('en-US')} ms</span>}
          >
            <Slider
              aria-label="Replication lag in milliseconds"
              value={input.lagMs}
              min={0}
              max={LAG_MAX}
              step={LAG_STEP}
              onChange={(lagMs) => patch({ lagMs })}
            />
          </ControlField>
          <ControlField label="Read from" help="Where reads go; the last sends your reads to the leader for 5 s after you write.">
            <Segmented value={input.readFrom} options={READ_FROM} onChange={(readFrom) => patch({ readFrom })} />
          </ControlField>
          <ControlField label="Leader crash" help="Kill the leader and promote F1.">
            <Toggle checked={input.crashed} onChange={(crashed) => patch({ crashed })}>
              Crash the leader
            </Toggle>
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="flex items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-xs text-sky-300">
            <Users className="size-3.5 opacity-70" aria-hidden />
            Users
            <span className="font-mono tabular-nums">150 reads/s</span>
          </div>
          <div className="flex gap-2">
            {sim.nodes.map((n) => (
              <NodeBox key={n.id} node={n} incoming={n.id === 'L0' ? undefined : linkTo(n.id)} />
            ))}
          </div>
          <p className="font-mono text-xs tabular-nums text-zinc-500">
            {input.crashed ? 'all 10 writes/s land on F1 (promoted)' : 'all 10 writes/s land here (Leader)'} · write capacity 100/s
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.note && <dd className="font-mono tabular-nums text-rose-400">{m.note}</dd>}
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
          {MISSIONS.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-zinc-500">{MISSIONS_FOOTNOTE}</p>
      </div>
    </div>
  );
}
