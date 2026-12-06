import { useMemo, useState } from 'react';
import { Server, Smartphone } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { MISSIONS, PLAY_DEFAULTS, PRESETS } from './data';
import { simulate, type ClientCount, type Mode, type SimInput } from './sim';

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: 'short', label: 'Short poll' },
  { value: 'long', label: 'Long poll' },
  { value: 'sse', label: 'SSE' },
  { value: 'ws', label: 'WebSocket' },
];

type ClientValue = '1' | '100' | '1000' | '10000';

const CLIENT_OPTIONS: { value: ClientValue; label: string }[] = [
  { value: '1', label: '1' },
  { value: '100', label: '100' },
  { value: '1000', label: '1,000' },
  { value: '10000', label: '10,000' },
];

const MODE_NOTE: Record<Mode, string> = {
  short: 'Short arrows on a timer: phone asks, server answers at once.',
  long: 'Held request: the server answers only when there is news, then the phone asks again.',
  sse: 'One held line; the server writes news into it (server to phone only).',
  ws: 'One held two-way line; either side can send at any time.',
};

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(PLAY_DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const phones = Math.min(input.clients, 10);
  const held = input.mode !== 'short';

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
          onClick={() => setInput(PLAY_DEFAULTS)}
          className="rounded-md border border-zinc-800 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
        >
          Reset
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <ControlField label="Mode" help="How phones hear about new scores: ask on a timer, wait on hold, or be told.">
            <Segmented value={input.mode} options={MODE_OPTIONS} onChange={(mode) => patch({ mode })} />
          </ControlField>
          <ControlField
            label="Poll interval"
            help="How often each phone asks in short polling (ignored by the other modes)."
            value={<span className="font-mono tabular-nums">{input.interval} s</span>}
          >
            <Slider aria-label="Poll interval in seconds" value={input.interval} min={1} max={30} step={1} onChange={(interval) => patch({ interval })} />
          </ControlField>
          <ControlField
            label="Updates per minute"
            help="How often the score changes; updates are evenly spaced."
            value={<span className="font-mono tabular-nums">{input.updatesPerMin}</span>}
          >
            <Slider
              aria-label="Score updates per minute"
              value={input.updatesPerMin}
              min={0}
              max={60}
              step={1}
              onChange={(updatesPerMin) => patch({ updatesPerMin })}
            />
          </ControlField>
          <ControlField label="Clients" help="How many phones are watching the same match.">
            <Segmented
              value={String(input.clients) as ClientValue}
              options={CLIENT_OPTIONS}
              onChange={(v) => patch({ clients: Number(v) as ClientCount })}
            />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-zinc-100">Phones and server</span>
            <span className="font-mono text-xs tabular-nums text-zinc-400">
              {phones} icon{phones === 1 ? '' : 's'} = {input.clients.toLocaleString('en-US')} phone{input.clients === 1 ? '' : 's'}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950 p-3"
            role="img"
            aria-label={`${MODE_OPTIONS.find((o) => o.value === input.mode)?.label} between ${input.clients} phones and one server`}
          >
            <div className="flex flex-col gap-1">
              {Array.from({ length: phones }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Smartphone className="size-3.5 text-zinc-400" />
                  <span
                    className={cn(
                      'h-px w-16 sm:w-24',
                      held ? 'bg-sky-500/70' : 'border-t border-dashed border-sky-500/70',
                      sim.saturated && 'bg-rose-500/70',
                      sim.saturated && !held && 'border-rose-500/70',
                      !sim.saturated && 'motion-safe:animate-pulse',
                    )}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-col items-center gap-1 text-xs text-zinc-400">
              <Server className={cn('size-5', sim.saturated ? 'text-rose-400' : 'text-sky-400')} />
              <span>Server</span>
            </div>
          </div>
          <p className="text-xs text-zinc-500">{MODE_NOTE[input.mode]}</p>

          <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <Metric label="Requests / min" value={sim.requestsPerMin.toLocaleString('en-US')} />
            <Metric label={input.mode === 'short' || input.mode === 'long' ? 'Responses / min' : 'Pushes / min'} value={sim.messagesPerMin.toLocaleString('en-US')} />
            <Metric label="Wasted (empty)" value={`${Math.round(sim.wastedShare * 100)}%`} tone={sim.wastedShare >= 0.5 ? 'warn' : 'ok'} />
            <Metric label="Avg staleness" value={sim.staleLabel} />
            <Metric
              label="Connections held"
              value={`${sim.connectionsHeld.toLocaleString('en-US')} (${Math.round(sim.connPct)}% of budget)`}
              tone={sim.connPct >= 100 ? 'bad' : sim.connPct >= 80 ? 'warn' : 'ok'}
            />
            <Metric label="Server load" value={sim.loadLabel} tone={sim.saturated ? 'bad' : sim.loadPct >= 80 ? 'warn' : 'ok'} />
          </dl>

          <ul className="space-y-1 text-xs text-zinc-400">
            {sim.events.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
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

function Metric({ label, value, tone = 'ok' }: { label: string; value: string; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className={cn('font-mono tabular-nums', tone === 'bad' ? 'text-rose-400' : tone === 'warn' ? 'text-amber-400' : 'text-zinc-100')}>{value}</dd>
    </div>
  );
}
