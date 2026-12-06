import { useMemo, useState } from 'react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONSTANTS_NOTE, MISSIONS, PRESETS, QUERY_SQL } from './data';
import {
  INDEX_LABEL, MATCH_LABEL, ROW_OPTIONS, simulate, fmtInt,
  type IndexOpt, type MatchOpt, type SimInput, type Tone,
} from './sim';

const DEFAULTS: SimInput = { rows: 1_000_000, index: 'none', match: 'one', extra: 0 };

const ROW_SEG = ROW_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }));
const INDEX_SEG = (Object.keys(INDEX_LABEL) as IndexOpt[]).map((k) => ({ value: k, label: INDEX_LABEL[k] }));
const MATCH_SEG = (Object.keys(MATCH_LABEL) as MatchOpt[]).map((k) => ({ value: k, label: MATCH_LABEL[k] }));

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'text-zinc-100',
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
};

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const indexUsed = sim.plan === 'Index Scan';
  const treeLevels = Math.min(sim.depth, 24);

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
          <code className="block rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-zinc-300">{QUERY_SQL}</code>
          <ControlField label="Table rows" help="How many students are in the table." value={<span className="font-mono tabular-nums">{fmtInt(sim.n)}</span>}>
            <Segmented value={String(input.rows)} options={ROW_SEG} onChange={(v) => patch({ rows: Number(v) })} />
          </ControlField>
          <ControlField label="Index" help="Which index exists to help this query.">
            <Segmented value={input.index} options={INDEX_SEG} onChange={(index) => patch({ index })} />
          </ControlField>
          <ControlField label="Matching rows" help="Share of the table that is CS and year 2.">
            <Segmented value={input.match} options={MATCH_SEG} onChange={(match) => patch({ match })} />
          </ControlField>
          <ControlField
            label="Extra indexes"
            help="Other indexes on the table that this query never uses."
            value={<span className="font-mono tabular-nums">{input.extra}</span>}
          >
            <Slider aria-label="Extra indexes" value={input.extra} min={0} max={5} step={1} onChange={(extra) => patch({ extra })} />
          </ControlField>
          <p className="text-xs text-zinc-500">{CONSTANTS_NOTE}</p>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium text-zinc-100">Table strip (100 cells, each {fmtInt(sim.n / 100)} rows)</span>
              <span className="text-zinc-500">
                <span className="text-sky-400">examined</span> / <span className="text-emerald-400">returned</span>
              </span>
            </div>
            <div className="grid grid-cols-[repeat(50,minmax(0,1fr))] gap-px" role="img" aria-label={`${sim.examinedCells} of 100 cells examined, ${sim.returnedCells} returned`}>
              {Array.from({ length: 100 }, (_, i) => {
                const examined = i < sim.examinedCells;
                const returned = i < sim.returnedCells;
                return (
                  <div
                    key={i}
                    className={cn('h-3 rounded-[1px]', returned ? 'bg-emerald-400' : examined ? 'bg-sky-500/70' : 'bg-zinc-800')}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-zinc-100">Index tree ({sim.depth} levels)</div>
            {input.index === 'none' ? (
              <p className="text-xs text-zinc-500">No index on this table.</p>
            ) : (
              <div className={cn('flex flex-wrap gap-0.5', !indexUsed && 'opacity-30')} aria-label={indexUsed ? 'Index used' : 'Index exists but is not used'}>
                {Array.from({ length: treeLevels }, (_, i) => (
                  <div key={i} className="h-4 w-4 rounded-sm border border-sky-500/50 bg-sky-500/20 text-center font-mono text-[10px] leading-4 tabular-nums text-sky-200">
                    {i + 1}
                  </div>
                ))}
                {sim.depth > treeLevels && <span className="font-mono text-xs text-zinc-500">…</span>}
              </div>
            )}
            <p className="mt-1 text-xs text-zinc-500">
              {indexUsed ? 'Index used: one comparison per level.' : input.index === 'none' ? '' : 'Index exists but is not used by this plan.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-100">Cost estimate</div>
            <Bar label="Scan estimate" value={sim.scanLabel} frac={sim.scanBar} chosen={!indexUsed} />
            {sim.usable ? (
              <Bar label="Index estimate" value={sim.indexLabel} frac={sim.indexBar} chosen={indexUsed} />
            ) : (
              <p className="text-xs text-zinc-500">No usable index for this query, so no index estimate.</p>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs text-zinc-500">Simplified EXPLAIN (simplified; real output has more fields)</div>
            <code className="block overflow-x-auto whitespace-pre rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-sky-300">{sim.explain}</code>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-950 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_CLASS[m.tone])}>{m.value}</dd>
          </div>
        ))}
      </dl>

      {sim.events.length > 0 && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <h3 className="text-sm font-medium text-zinc-100">Explain why</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-zinc-400">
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
      </div>
    </div>
  );
}

function Bar({ label, value, frac, chosen }: { label: string; value: string; frac: number; chosen: boolean }) {
  return (
    <div className="text-xs">
      <div className="flex justify-between">
        <span className="text-zinc-300">
          {label}
          {chosen && <span className="ml-1.5 text-emerald-400">chosen</span>}
        </span>
        <span className="font-mono tabular-nums text-zinc-100">{value}</span>
      </div>
      <div className="mt-0.5 h-2 w-full overflow-hidden rounded-sm bg-zinc-950">
        <div
          className={cn('h-full transition-[width] motion-reduce:transition-none', chosen ? 'bg-emerald-400' : 'bg-zinc-600')}
          style={{ width: `${Math.max(frac * 100, 0.5)}%` }}
        />
      </div>
    </div>
  );
}
