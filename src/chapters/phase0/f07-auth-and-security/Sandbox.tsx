import { useMemo, useState } from 'react';
import { Database, KeyRound, Server, Smartphone } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { MISSIONS, PLAY_DEFAULTS, PRESETS } from './data';
import { simulate, type Lifetime, type Mechanism, type RequestRate, type SimInput } from './sim';

const MECH_OPTIONS: { value: Mechanism; label: string }[] = [
  { value: 'session', label: 'Server session' },
  { value: 'jwt', label: 'JWT' },
];

type RpsValue = '100' | '1000' | '10000' | '100000';
const RPS_OPTIONS: { value: RpsValue; label: string }[] = [
  { value: '100', label: '100' },
  { value: '1000', label: '1,000' },
  { value: '10000', label: '10,000' },
  { value: '100000', label: '100,000' },
];

type LifeValue = '1' | '5' | '15' | '60' | '1440';
const LIFE_OPTIONS: { value: LifeValue; label: string }[] = [
  { value: '1', label: '1 min' },
  { value: '5', label: '5 min' },
  { value: '15', label: '15 min' },
  { value: '60', label: '60 min' },
  { value: '1440', label: '1 day' },
];

const TICKS = 20;

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(PLAY_DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const jwt = input.mechanism === 'jwt';
  const A = input.attempts;
  const lifeLabel = LIFE_OPTIONS.find((o) => o.value === String(input.lifetimeMin))?.label ?? '';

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
          <ControlField
            label="Mechanism"
            help="How servers know who sent a request: look it up in the store, or check a signed token."
          >
            <Segmented value={input.mechanism} options={MECH_OPTIONS} onChange={(mechanism) => patch({ mechanism })} />
          </ControlField>
          <ControlField label="Requests per second" help="Total requests per second across all servers.">
            <Segmented
              value={String(input.rps) as RpsValue}
              options={RPS_OPTIONS}
              onChange={(v) => patch({ rps: Number(v) as RequestRate })}
            />
          </ControlField>
          <ControlField
            label="Access-token lifetime"
            help={
              jwt
                ? 'How long a JWT works before it must be refreshed.'
                : 'How long a JWT works before it must be refreshed (applies to JWT only; ignored for server sessions).'
            }
            value={<span className="font-mono tabular-nums">{jwt ? lifeLabel : `${lifeLabel} (not used by sessions)`}</span>}
          >
            <Segmented
              value={String(input.lifetimeMin) as LifeValue}
              options={LIFE_OPTIONS}
              onChange={(v) => patch({ lifetimeMin: Number(v) as Lifetime })}
            />
          </ControlField>
          <ControlField
            label="Login attempts per minute"
            help="How many password tries one account gets per clock minute (0 = no limit)."
            value={<span className="font-mono tabular-nums">{A === 0 ? '0 (off)' : A}</span>}
          >
            <Slider
              aria-label="Login attempts per minute per account"
              value={A}
              min={0}
              max={20}
              step={1}
              onChange={(attempts) => patch({ attempts })}
            />
          </ControlField>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <span className="text-xs font-medium text-zinc-100">Phone, servers and store</span>
          <div
            className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950 p-3"
            role="img"
            aria-label={
              jwt
                ? 'Phone sends requests to 3 servers that check tokens themselves; only occasional refreshes reach the store'
                : 'Phone sends requests to 3 servers; every request makes a lookup in the session store'
            }
          >
            <Smartphone className="size-3.5 text-zinc-400" />
            <div className="flex flex-col gap-1.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="flex items-center gap-2 text-xs text-zinc-400">
                  <Server className="size-3.5 text-sky-400" />
                  <span>App {n}</span>
                  {jwt ? <KeyRound className="size-3.5 text-emerald-400" /> : null}
                  <span
                    className={cn(
                      'h-px w-10 sm:w-16',
                      jwt ? 'border-t border-dashed border-sky-500/50' : 'bg-sky-500/70',
                      sim.saturated && 'bg-rose-500/70',
                      !jwt && !sim.saturated && 'motion-safe:animate-pulse',
                    )}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-col items-center gap-1 text-xs text-zinc-400">
              <Database className={cn('size-5', sim.saturated ? 'text-rose-400' : 'text-sky-400')} />
              <span>{jwt ? 'Refresh store' : 'Session store'}</span>
            </div>
          </div>
          <p className="text-xs text-zinc-500">
            {jwt
              ? 'Each server checks the token with its own key; only occasional refreshes reach the store.'
              : 'Every request makes one lookup in the shared store, so revocation is instant.'}
          </p>

          <div className="space-y-1.5 rounded-md border border-zinc-800 bg-zinc-950 p-3" role="img" aria-label={`Login door: ${A === 0 ? 'no limit' : `${A} attempts allowed per 60-second window`}`}>
            <div className="text-xs text-zinc-500">Login door: two 60 s windows, up to 20 attempt ticks each</div>
            <div className="flex items-center gap-3">
              {['10:00', '10:01'].map((w, wi) => (
                <div key={w} className="flex-1 space-y-1">
                  <div className="flex gap-0.5">
                    {Array.from({ length: TICKS }, (_, i) => {
                      const allowed = A === 0 || (wi === 0 ? i >= TICKS - A : i < A);
                      return (
                        <span
                          key={i}
                          className={cn('h-3 flex-1 rounded-sm', allowed ? (A === 0 ? 'bg-rose-500/70' : 'bg-amber-500/70') : 'bg-zinc-800')}
                        />
                      );
                    })}
                  </div>
                  <div className="font-mono text-[10px] tabular-nums text-zinc-500">{w} window</div>
                </div>
              ))}
            </div>
            <div className="text-xs text-zinc-400">
              {A === 0
                ? 'No limit: every try is allowed.'
                : `Ticks at the end of 10:00 and the start of 10:01 sit side by side: ${sim.edgeLabel}.`}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <Metric label="Lookups / request" value={String(sim.lookupsPerReq)} />
            <Metric label="Store lookups" value={sim.storeLookupsLabel} />
            <Metric label="Store load" value={sim.storeLoadLabel} tone={sim.saturated ? 'bad' : sim.storePct >= 80 ? 'warn' : 'ok'} />
            <Metric
              label="Revocation window"
              value={sim.revocationLabel}
              tone={!jwt ? 'ok' : sim.revocationMin >= 60 ? 'bad' : 'warn'}
            />
            <Metric label="Refreshes" value={sim.refreshLabel} />
            <Metric label="Lookups saved vs sessions" value={sim.savedLabel} />
            <Metric label="Guesses / account / day" value={sim.guessesLabel} tone={A === 0 ? 'bad' : A > 10 ? 'warn' : 'ok'} />
            <Metric label="Time for 10,000 common passwords" value={sim.listTimeLabel} tone={A === 0 ? 'bad' : 'ok'} />
            <Metric label="Window-edge burst" value={sim.edgeLabel} tone={A === 0 ? 'bad' : 'warn'} />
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
