import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { MISSIONS, PRESETS } from './data';
import { simulate, type Connection, type SimInput } from './sim';

const DEFAULTS: SimInput = { rtt: 50, loss: 0, dnsCached: false, connection: 'new13' };

const SEGMENT_STYLE: Record<string, string> = {
  dns: 'bg-sky-500/30 text-sky-200',
  tcp: 'bg-sky-500/45 text-sky-100',
  tls: 'bg-sky-500/60 text-sky-50',
  http: 'bg-sky-400 text-zinc-950',
  server: 'bg-zinc-600 text-zinc-100',
  loss: 'bg-amber-500/70 text-zinc-950',
};

const CONNECTION_OPTIONS: { value: Connection; label: string }[] = [
  { value: 'new12', label: 'New, TLS 1.2' },
  { value: 'new13', label: 'New, TLS 1.3' },
  { value: 'reused', label: 'Reused' },
];

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const total = Math.max(sim.totalMs, 1);

  return (
    <div className="space-y-4">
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
            label="Round-trip time"
            help="How long a message takes to go there and back."
            value={<span className="font-mono tabular-nums">{input.rtt} ms</span>}
          >
            <Slider aria-label="Round-trip time in milliseconds" value={input.rtt} min={10} max={300} step={10} onChange={(rtt) => patch({ rtt })} />
          </ControlField>
          <ControlField
            label="Packet loss"
            help="Share of messages dropped on the way."
            value={<span className="font-mono tabular-nums">{input.loss}%</span>}
          >
            <Slider aria-label="Packet loss percent" value={input.loss} min={0} max={20} step={1} onChange={(loss) => patch({ loss })} />
          </ControlField>
          <ControlField label="DNS answer cached" help="Whether your laptop already knows the IP.">
            <Toggle checked={input.dnsCached} onChange={(dnsCached) => patch({ dnsCached })}>
              Cached
            </Toggle>
          </ControlField>
          <ControlField label="Connection" help="Whether TCP and TLS must be set up first.">
            <Segmented value={input.connection} options={CONNECTION_OPTIONS} onChange={(connection) => patch({ connection })} />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-zinc-100">One HTTPS request</span>
            <span className={cn('font-mono text-sm tabular-nums', sim.saturated ? 'text-rose-400' : 'text-sky-400')}>{sim.totalLabel}</span>
          </div>

          <div className="flex h-8 w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950" role="img" aria-label={`Timeline, total ${sim.totalLabel}`}>
            {sim.segments
              .filter((s) => s.ms > 0)
              .map((s) => (
                <div
                  key={s.id}
                  className={cn('flex items-center justify-center overflow-hidden text-xs', SEGMENT_STYLE[s.id])}
                  style={{ width: `${(s.ms / total) * 100}%` }}
                  title={`${s.label}: ${Math.round(s.ms)} ms`}
                >
                  {(s.ms / total) * 100 > 12 && s.label}
                </div>
              ))}
          </div>

          <table className="w-full text-left text-xs">
            <tbody className="text-zinc-300">
              {sim.segments.map((s) => (
                <tr key={s.id} className="border-t border-zinc-800">
                  <td className="py-1">{s.label}</td>
                  <td className="py-1 text-right font-mono tabular-nums">{Math.round(s.ms)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="grid grid-cols-3 gap-2 text-xs">
            <Metric label="Round trips" value={String(sim.rounds)} />
            <Metric label="Setup share" value={`${Math.round(sim.setupShare * 100)}%`} tone={sim.setupShare > 0.5 ? 'warn' : 'ok'} />
            <Metric label="Loss penalty" value={`${Math.round(sim.lossMs)} ms`} tone={sim.lossMs > 0 ? 'warn' : 'ok'} />
          </dl>

          {sim.events.length > 0 && (
            <ul className="space-y-1 text-xs text-zinc-400">
              {sim.events.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Try this in 60 seconds</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          {MISSIONS.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Metric({ label, value, tone = 'ok' }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className={cn('font-mono tabular-nums', tone === 'warn' ? 'text-amber-400' : 'text-zinc-100')}>{value}</dd>
    </div>
  );
}
