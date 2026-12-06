import { useMemo, useState } from 'react';
import { ArrowRight, Clock } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import { DEFAULTS, fmtInt, simulate, type SimResult, type Tone } from './sim';

const K_CHOICES = [10_000, 50_000, 100_000].map((k) => ({ value: String(k), label: fmtInt(k) }));
const H_CHOICES = [5, 30, 60].map((h) => ({ value: String(h), label: `${h} s` }));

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

function Node({ label, sub, tone }: { label: string; sub?: string; tone: NodeTone }) {
  return (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', NODE_STYLE[tone])}>
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Edge({ label, tone }: { label?: string; tone: 'sky' | 'amber' | 'rose' | 'idle' }) {
  const color = tone === 'sky' ? 'text-sky-400' : tone === 'amber' ? 'text-amber-400' : tone === 'rose' ? 'text-rose-400' : 'text-zinc-600';
  return (
    <div className={cn('flex min-w-14 flex-col items-center px-1 text-[11px]', color)}>
      {label && <span className="font-mono tabular-nums">{label}</span>}
      <ArrowRight className="size-3.5" aria-hidden />
    </div>
  );
}

function Dots({ n, tone }: { n: number; tone: 'sky' | 'idle' }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={cn('size-1.5 rounded-full', tone === 'sky' ? 'bg-sky-400' : 'bg-zinc-600')} />
      ))}
    </span>
  );
}

const MAX_DRAWN = 8;

function Fleet({ sim }: { sim: SimResult }) {
  const drawn = Math.min(sim.servers, MAX_DRAWN);
  const more = sim.servers - drawn;
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Chat-server fleet</h3>
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: drawn }, (_, i) => (
          <div key={i} className="space-y-1 rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-center text-xs text-sky-300">
            <div>CS{i + 1}</div>
            <div className="font-mono text-[11px] tabular-nums opacity-80">{fmtInt(sim.perServer)} connections</div>
            <div className="flex justify-center">
              <Dots n={4} tone="sky" />
            </div>
          </div>
        ))}
        {more > 0 && <span className="font-mono text-xs tabular-nums text-zinc-500">+{more} more</span>}
      </div>
    </div>
  );
}

function MessagePath({ sim }: { sim: SimResult }) {
  const recipients = sim.g - 1;
  const live = Math.ceil(recipients / 2);
  const later = recipients - live;
  const group = sim.g > 2;
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">One message&apos;s path</h3>
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center">
          <Node label="Sender phone" sub="on CS1" tone="sky" />
          <Edge tone="sky" label="25 ms" />
          <Node label="Conversation history" sub={`seq +1 · ${fmtInt(sim.storeWrites)}/s`} tone="emerald" />
          <Edge tone="sky" label="5 ms" />
          <Node label="Connection registry" sub="user → server" tone="sky" />
          <Edge tone="sky" label="1 ms" />
          {sim.servers > 1 ? (
            <>
              <Node label="Other chat server" sub={`${(sim.share * 100).toFixed(1)}% of live deliveries`} tone="sky" />
              <Edge tone="sky" label="+2 ms" />
            </>
          ) : (
            <>
              <Node label="Same chat server" sub="no hop" tone="sky" />
              <Edge tone="sky" label="25 ms" />
            </>
          )}
          {group ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 rounded-md border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
                <Dots n={Math.min(live, 8)} tone="sky" />
                <span className="font-mono tabular-nums">{live} live</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-400">
                <Dots n={Math.min(later, 8)} tone="idle" />
                <span className="font-mono tabular-nums">{later}</span> wait for sync + push (F15)
              </div>
            </div>
          ) : (
            <Node label="Recipient phone" sub="live" tone="emerald" />
          )}
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Sky = flowing, emerald = stored. With group size above 2 the path ends in G &minus; 1 recipient dots: half live (sky), half grey and waiting for
        sync.
      </p>
    </div>
  );
}

function PresenceLane({ sim }: { sim: SimResult }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">Presence lane</h3>
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center">
          <Node label="Online phones" sub={fmtInt(sim.u)} tone="sky" />
          <Edge
            tone={sim.saturated ? 'rose' : 'sky'}
            label={sim.saturated ? `${fmtInt(sim.hbPerS)}/s heartbeats · over capacity (saturated)` : `${fmtInt(sim.hbPerS)}/s heartbeats`}
          />
          <Node label="Presence store" sub="50,000/s" tone={sim.saturated ? 'rose' : 'emerald'} />
          <div className="ml-4 flex items-center gap-1.5 text-xs text-amber-400">
            <Clock className="size-3.5 opacity-70" aria-hidden />
            <span className="font-mono tabular-nums">stale &quot;online&quot; up to {sim.staleS} s</span>
          </div>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Rose = presence store over capacity. Amber clock = how long a dead phone can still show online.</p>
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
          label="Online users at peak (U)"
          help="Phones holding an open connection at the busiest moment; each sends a message a minute."
          value={<span className="font-mono tabular-nums">{fmtInt(sim.u)}</span>}
        >
          <Slider aria-label="Online users at peak" value={sim.u} min={10_000} max={1_000_000} step={10_000} onChange={(u) => patch({ u })} />
        </ControlField>
        <ControlField label="Connections per chat server (K)" help="How many open connections one chat server holds comfortably (indicative).">
          <Segmented value={String(sim.k)} options={K_CHOICES} onChange={(k) => patch({ k: Number(k) })} />
        </ControlField>
        <ControlField label="Heartbeat interval (H)" help='How often each phone says "still here"; offline after 3 missed beats.'>
          <Segmented value={String(sim.h)} options={H_CHOICES} onChange={(h) => patch({ h: Number(h) })} />
        </ControlField>
        <ControlField
          label="Group size (G)"
          help="Members in a typical conversation; 2 is a one-to-one chat."
          value={<span className="font-mono tabular-nums">{sim.g}</span>}
        >
          <Slider aria-label="Group size" value={sim.g} min={2} max={50} step={1} onChange={(g) => patch({ g })} />
        </ControlField>
      </div>

      <Fleet sim={sim} />
      <MessagePath sim={sim} />
      <PresenceLane sim={sim} />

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
