import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { PHASES, type PhaseId } from '@/data/roadmap';
import { useRoadmapStatus } from '@/lib/roadmapStatus';
import { cn } from '@/lib/cn';

type Filter = 'all' | PhaseId;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  ...PHASES.map((p) => ({ id: p.id as Filter, label: p.label })),
];

export function Home() {
  const { statuses, stats, nextUp, hasStarted } = useRoadmapStatus();
  const [filter, setFilter] = useState<Filter>('all');
  const visible = statuses.filter((s) => filter === 'all' || s.module.phase === filter);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100">System Design Foundations</h1>
          <p className="mt-0.5 text-sm text-zinc-400">A college-level bridge to System Design Mastery: intuition first, toy numbers first.</p>
        </div>
        {nextUp ? (
          <Link
            to={`/chapter/${nextUp.module.slug}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/20 px-3 py-1.5 text-sm text-sky-300 hover:bg-sky-500/30"
          >
            {hasStarted ? 'Continue learning' : 'Start learning'}: <span className="font-mono">{nextUp.module.id}</span>
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <span className="rounded-md border border-zinc-800 px-3 py-1.5 text-sm text-zinc-500">No chapters built yet</span>
        )}
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        {PHASES.map((p) => {
          const s = stats(p.id);
          return (
            <div key={p.id} className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="text-sm font-medium text-zinc-100">{p.label}</div>
              <Bar label="Built" value={s.built} total={s.total} color="bg-sky-400" />
              <Bar label="Completed" value={s.completed} total={s.total} color="bg-emerald-400" />
            </div>
          );
        })}
      </div>

      <div role="tablist" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={String(f.id)}
            role="tab"
            type="button"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs',
              filter === f.id ? 'border-sky-500/60 bg-sky-500/15 text-sky-300' : 'border-zinc-800 text-zinc-400 hover:text-zinc-200',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map(({ module: m, isBuilt, isCompleted }) => (
          <ModuleCard key={m.id} id={m.id} slug={m.slug} title={m.title} bridgeLabel={m.bridgeLabel} isBuilt={isBuilt} isCompleted={isCompleted} />
        ))}
      </div>
    </div>
  );
}

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total === 0 ? 0 : (value / total) * 100;
  return (
    <div>
      <div className="flex justify-between text-xs text-zinc-400">
        <span>{label}</span>
        <span className="font-mono tabular-nums">{value}/{total}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-800">
        <div className={cn('h-full', color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ModuleCard(props: {
  id: string; slug: string; title: string; bridgeLabel: string; isBuilt: boolean; isCompleted: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const command = `/new-foundation-spec ${props.slug}`;
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs tabular-nums text-zinc-500">{props.id}</span>
        {props.isBuilt ? (
          props.isCompleted ? (
            <span className="flex items-center gap-1 text-xs text-emerald-400"><Check className="size-3.5" aria-hidden />Completed</span>
          ) : (
            <span className="text-xs text-sky-400">Built</span>
          )
        ) : (
          <span className="text-xs text-zinc-500">
            Planned{props.bridgeLabel && <> · bridges to <span className="font-mono text-violet-400">{props.bridgeLabel}</span></>}
          </span>
        )}
      </div>
      <div className={cn('mt-1 text-sm font-medium', props.isBuilt ? 'text-zinc-100' : 'text-zinc-400')}>{props.title}</div>
    </>
  );

  if (props.isBuilt) {
    return (
      <Link to={`/chapter/${props.slug}`} className="block rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 hover:border-sky-500/60">
        {body}
      </Link>
    );
  }
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/20 p-3">
      {body}
      <button
        type="button"
        className="mt-2 flex items-center gap-1 font-mono text-xs text-zinc-500 hover:text-zinc-300"
        onClick={() => {
          void navigator.clipboard?.writeText(command).then(() => setCopied(true));
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Copy className="size-3.5 opacity-70" aria-hidden />
        {copied ? 'Copied' : command}
      </button>
    </div>
  );
}
