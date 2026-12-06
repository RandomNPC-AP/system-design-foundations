import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider, Toggle } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CONCEPT, DEFAULT_NOTE, IDEA, MISSIONS, MISSION_ARITHMETIC, PRESETS, PRESET_TABLES, WORKLOAD, WORKLOAD_NOTE } from './data';
import { DEFAULTS, KEYS, fmtBytes, fmtInt, fmtKeys, fmtUs, simulate, type Engine, type SimInput, type SimResult, type Tone } from './sim';

const ENGINE_CHOICES: { value: Engine; label: string }[] = [
  { value: 'btree', label: 'B-tree' },
  { value: 'lsm', label: 'LSM tree' },
];
const KEY_CHOICES = KEYS.map((k) => ({ value: String(k), label: fmtKeys(k) }));

const TONE_STYLE: Record<Tone, string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  neutral: 'text-zinc-100',
};

type BoxTone = 'sky' | 'amber' | 'emerald' | 'idle';
const BOX_STYLE: Record<BoxTone, string> = {
  sky: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
  amber: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  emerald: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300',
  idle: 'border-zinc-800 bg-zinc-950 text-zinc-500',
};

function Box({ label, sub, tone }: { label: string; sub?: string; tone: BoxTone }) {
  return (
    <div className={cn('rounded-md border px-2 py-1 text-center text-xs', BOX_STYLE[tone])}>
      <div>{label}</div>
      {sub && <div className="font-mono text-[11px] tabular-nums opacity-80">{sub}</div>}
    </div>
  );
}

function Arrow({ tone }: { tone: 'sky' | 'amber' }) {
  return <ArrowRight className={cn('mx-1 size-3.5 shrink-0', tone === 'sky' ? 'text-sky-400' : 'text-amber-400')} aria-hidden />;
}

function Panel({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <h3 className="text-xs font-medium text-zinc-100">{title}</h3>
      {children}
      {note && <p className="text-xs text-zinc-500">{note}</p>}
    </div>
  );
}

function pageCount(i: number): string {
  return fmtInt(100 ** i);
}

function BTreeDiagram({ sim }: { sim: SimResult }) {
  const rows = Array.from({ length: sim.depth }, (_, i) => i);
  return (
    <Panel
      title="B-tree"
      note="Sky rows stay in RAM; only the leaf row is read from disk. Same single disk read for a point lookup and for a 10-key range."
    >
      <div className="space-y-1.5">
        {rows.map((i) => {
          const leaf = i === sim.depth - 1;
          const label = i === 0 && !leaf ? 'Root' : leaf ? 'Leaf pages' : 'Branch pages';
          return (
            <div key={i} className="flex items-center gap-2">
              <div
                className={cn(
                  'flex min-w-0 flex-1 items-center justify-between rounded-md border px-2 py-1 text-xs',
                  leaf ? BOX_STYLE.emerald : BOX_STYLE.sky,
                )}
              >
                <span>
                  Level {i + 1}: {label}
                </span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">{pageCount(i)} {i === 0 ? 'page' : 'pages'}</span>
              </div>
              <span className={cn('w-20 shrink-0 font-mono text-[11px]', leaf ? 'text-emerald-400' : 'text-sky-400')}>
                {leaf ? '1 disk read' : 'in RAM'}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function LsmDiagram({ sim }: { sim: SimResult }) {
  const files = Array.from({ length: sim.files }, (_, i) => i);
  return (
    <Panel
      title="LSM tree"
      note={
        sim.bloom
          ? 'The key lives in the oldest file (emerald). Filters let a point lookup skip the newer files; a range read cannot use them.'
          : 'No filters: a point lookup checks every file, newest to oldest, until it reaches the oldest one (emerald).'
      }
    >
      <div className="flex flex-wrap items-start gap-3">
        <Box label="Memtable (RAM)" sub="checked first" tone="sky" />
        <div className="space-y-1">
          <div className="text-[11px] text-zinc-500">newest → oldest</div>
          {files.map((i) => {
            const oldest = i === sim.files - 1;
            return (
              <div key={i} className="flex items-center gap-2">
                <div className={cn('w-40 rounded-md border px-2 py-1 text-xs', oldest ? BOX_STYLE.emerald : BOX_STYLE.idle)}>
                  <span className="font-mono tabular-nums">File {i + 1}</span>
                  {oldest && <span className="text-[11px] opacity-80"> · holds the key</span>}
                </div>
                {sim.bloom && (
                  <span
                    className={cn(
                      'rounded border px-1.5 py-0.5 font-mono text-[11px]',
                      oldest ? 'border-amber-500/40 text-amber-400' : 'border-zinc-700 text-zinc-500',
                    )}
                  >
                    {oldest ? 'maybe' : 'skip'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

function WritePath({ sim }: { sim: SimResult }) {
  return (
    <Panel
      title="Write path"
      note={sim.engine === 'btree' ? 'Amber = random page I/O.' : 'Sky = sequential I/O, all in order.'}
    >
      <div className="overflow-x-auto">
        {sim.engine === 'btree' ? (
          <div className="flex min-w-max items-center">
            <Box label="log append" sub="40 B" tone="sky" />
            <Arrow tone="amber" />
            <Box label="read leaf" sub="100 µs" tone="amber" />
            <Arrow tone="amber" />
            <Box label="write 4 KB page" sub="100 µs" tone="amber" />
          </div>
        ) : (
          <div className="flex min-w-max items-center">
            <Box label="log" sub="40 B" tone="sky" />
            <Arrow tone="sky" />
            <Box label="memtable" sub="RAM" tone="sky" />
            <Arrow tone="sky" />
            <Box label="flush" sub="sorted file" tone="sky" />
            <Arrow tone="sky" />
            <Box label={`${sim.levels} merges`} sub={`${fmtInt(sim.seqB)} B in all`} tone="sky" />
          </div>
        )}
      </div>
    </Panel>
  );
}

function DiskBar({ sim }: { sim: SimResult }) {
  const scale = Math.max(sim.busy, 1);
  const wShown = Math.min(sim.busyWrite, 1);
  const rShown = Math.min(sim.busyRead, 1 - wShown);
  const over = Math.max(sim.busy - 1, 0);
  const w = (x: number) => `${(x / scale) * 100}%`;
  return (
    <Panel title="Disk busy per second at 6,000 ops/s">
      <div className="relative h-5 w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
        <div className="flex h-full">
          <div className="h-full bg-sky-500/60 motion-reduce:transition-none" style={{ width: w(wShown) }} />
          <div className="h-full bg-emerald-500/60 motion-reduce:transition-none" style={{ width: w(rShown) }} />
          <div className="h-full bg-rose-500/70 motion-reduce:transition-none" style={{ width: w(over) }} />
        </div>
        <div className="absolute inset-y-0 border-l border-zinc-300/60" style={{ left: w(1) }} aria-hidden />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-sky-500/60" />
          writes <span className="font-mono tabular-nums">{(sim.busyWrite * 100).toFixed(1)}%</span>
        </span>
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-emerald-500/60" />
          reads <span className="font-mono tabular-nums">{(sim.busyRead * 100).toFixed(1)}%</span>
        </span>
        <span className={sim.saturated ? 'text-rose-400' : undefined}>
          {sim.saturated ? (
            <>
              <span className="mr-1 inline-block size-2 rounded-sm bg-rose-500/70" />
              over capacity by <span className="font-mono tabular-nums">{(over * 100).toFixed(1)}%</span> (saturated)
            </>
          ) : (
            'under 100%'
          )}
        </span>
        <span className="text-zinc-500">white line = 100% of one disk</span>
      </div>
    </Panel>
  );
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const btree = input.engine === 'btree';
  const wPct = Math.round(sim.w * 100);

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>
      <p className="max-w-prose text-sm text-zinc-300">One idea: {IDEA}</p>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-xs font-medium text-zinc-100">Fixed workload</h3>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
          {WORKLOAD.map((w, i) => (
            <li key={i}>{w}</li>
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
        <ControlField label="Engine" help="Update pages in place, or collect writes in RAM and merge sorted files later.">
          <Segmented value={input.engine} options={ENGINE_CHOICES} onChange={(engine) => patch({ engine })} />
        </ControlField>
        <ControlField
          label="Writes (% of operations)"
          help="Share of the 6,000 ops/s that are updates; the rest are reads."
          value={<span className="font-mono tabular-nums">{wPct}%</span>}
        >
          <Slider aria-label="Writes percent" value={wPct} min={0} max={100} step={10} onChange={(writesPct) => patch({ writesPct })} />
        </ControlField>
        <ControlField label="Keys stored" help="How many keys the engine holds; sets B-tree depth and the number of LSM levels.">
          <Segmented value={String(sim.n)} options={KEY_CHOICES} onChange={(k) => patch({ keys: Number(k) })} />
        </ControlField>
        <ControlField
          label="Bloom filters"
          help='LSM only: let each file say "definitely not here" so a point lookup can skip it.'
          value={btree ? <span className="text-zinc-500">not used: a B-tree has one place to look</span> : undefined}
        >
          <Toggle checked={input.bloom} onChange={(bloom) => patch({ bloom })}>
            {input.bloom ? 'on' : 'off'}
          </Toggle>
        </ControlField>
      </div>

      {btree ? <BTreeDiagram sim={sim} /> : <LsmDiagram sim={sim} />}
      <WritePath sim={sim} />
      <DiskBar sim={sim} />

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_STYLE[m.tone])}>{m.value}</dd>
            {m.hint && <dd className="font-mono text-[11px] tabular-nums text-zinc-500">{m.hint}</dd>}
          </div>
        ))}
      </dl>
      <p className="font-mono text-[11px] tabular-nums text-zinc-500">
        Read {fmtUs(sim.readUs)} · write {fmtUs(sim.writeUs)} · branch-page RAM {fmtBytes(sim.branchRam)} · bloom RAM {fmtBytes(sim.bloomRam)} · {fmtInt(sim.maxOps)} max ops/s
      </p>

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
