import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ControlField } from '@/components/ui/ControlField';
import { Segmented, Slider } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { CITY_NOTE, CONCEPT, CONSTANTS_NOTE, LAYOUTS, LAYOUT_NOTE, MISSIONS, PRESETS } from './data';
import {
  MODELS, MODEL_LABEL, QUERIES, QUERY_LABEL, USER_OPTIONS, fmtInt, simulate,
  type Fit, type Model, type Query, type SimInput, type SimResult, type Tone,
} from './sim';

const DEFAULTS: SimInput = { model: 'relational', query: 'profile', items: 10, users: 100_000 };

const MODEL_SEG = MODELS.map((m) => ({ value: m, label: MODEL_LABEL[m] }));
const QUERY_SEG = QUERIES.map((q) => ({ value: q, label: QUERY_LABEL[q] }));
const USER_SEG = USER_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }));

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'text-zinc-100',
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
};

const FIT_CLASS: Record<Fit, string> = {
  good: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400',
  okay: 'border-amber-500/40 bg-amber-500/10 text-amber-400',
  poor: 'border-rose-500/40 bg-rose-500/10 text-rose-400',
};

const MAX_ITEMS = 12;
const MAX_LANES = 5;

interface Item {
  label: string;
  hot: boolean;
}
interface Group {
  title: string;
  total: number;
  make: (i: number) => Item;
}

function groupsFor(input: SimInput, sim: SimResult): Group[] {
  const { query } = input;
  const { N, L, n } = sim;
  const post = query === 'post';
  const profile = query === 'profile';
  const fof = query === 'fof';
  const city = query === 'city';
  const postId = (i: number) => `p${N - i}`;

  switch (input.model) {
    case 'relational':
      return [
        { title: 'users', total: city ? n : 1, make: (i) => ({ label: i === 0 ? 'asha' : `user ${i + 1}`, hot: profile || city }) },
        { title: 'posts (index user_id, created_at)', total: N, make: (i) => ({ label: postId(i), hot: post ? i === 0 : profile && i < L }) },
        { title: 'friendships', total: N, make: (i) => ({ label: `asha → f${i + 1}`, hot: fof }) },
      ];
    case 'keyValue':
      return [
        {
          title: 'user:<id> values',
          total: city ? n : fof ? 1 + N : 1,
          make: (i) => ({ label: i === 0 ? 'user:asha' : `user:${i}`, hot: !post }),
        },
        { title: 'post:<id> values', total: N, make: (i) => ({ label: `post:${postId(i)}`, hot: post ? i === 0 : profile && i < L }) },
      ];
    case 'document':
      return [
        {
          title: 'user documents read',
          total: city ? n : fof ? 1 + N : 1,
          make: (i) => ({ label: i === 0 ? 'doc asha' : `doc ${i}`, hot: true }),
        },
        {
          title: 'inside each document (all loaded)',
          total: 2 + N,
          make: (i) => ({ label: i === 0 ? 'profile' : i === 1 ? `friends[${N}]` : postId(i - 2), hot: true }),
        },
      ];
    case 'wideColumn':
      return [
        {
          title: 'user_page[asha], newest first',
          total: 1 + N,
          make: (i) => ({ label: i === 0 ? 'profile' : postId(i - 1), hot: profile && i <= L }),
        },
        { title: 'posts_by_id', total: N, make: (i) => ({ label: postId(i), hot: post && i === 0 }) },
        { title: 'friends_by_user[asha]', total: N, make: (i) => ({ label: `f${i + 1}`, hot: fof }) },
        ...(city ? [{ title: 'users_by_id (every partition)', total: n, make: (i: number) => ({ label: `user ${i + 1}`, hot: true }) }] : []),
      ];
    case 'graph':
      return [];
  }
}

export default function Sandbox() {
  const [input, setInput] = useState<SimInput>(DEFAULTS);
  const sim = useMemo(() => simulate(input), [input]);
  const patch = (p: Partial<SimInput>) => setInput((prev) => ({ ...prev, ...p }));
  const groups = useMemo(() => groupsFor(input, sim), [input, sim]);
  const lanes = Math.min(sim.rt, MAX_LANES);
  const fitMetric = sim.metrics[4];

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-zinc-300">{CONCEPT}</p>

      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
        <table className="w-full text-left text-xs">
          <caption className="p-2 text-left text-zinc-500">{LAYOUT_NOTE}</caption>
          <tbody className="text-zinc-300">
            {LAYOUTS.map((l) => (
              <tr key={l.key} className={cn('border-t border-zinc-800 align-top', l.key === input.model && 'bg-sky-500/10')}>
                <td className={cn('whitespace-nowrap p-2 font-medium', l.key === input.model ? 'text-sky-300' : 'text-zinc-100')}>{l.model}</td>
                <td className="p-2">{l.layout}</td>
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
          <ControlField label="Model" help="How the data is stored.">
            <Segmented<Model> value={input.model} options={MODEL_SEG} onChange={(model) => patch({ model })} />
          </ControlField>
          <ControlField label="Main query" help="The request your app makes most often.">
            <Segmented<Query> value={input.query} options={QUERY_SEG} onChange={(query) => patch({ query })} />
          </ControlField>
          <ControlField
            label="Items per user (N)"
            help="Posts per user, and also friends per user."
            value={<span className="font-mono tabular-nums">{fmtInt(sim.N)}</span>}
          >
            <Slider aria-label="Items per user (N)" value={input.items} min={2} max={500} step={1} onChange={(items) => patch({ items })} />
          </ControlField>
          <ControlField label="Users (n)" help="How many users are stored." value={<span className="font-mono tabular-nums">{fmtInt(sim.n)}</span>}>
            <Segmented value={String(input.users)} options={USER_SEG} onChange={(v) => patch({ users: Number(v) })} />
          </ControlField>
          <p className="text-xs text-zinc-500">{CITY_NOTE}</p>
          <p className="text-xs text-zinc-500">{CONSTANTS_NOTE}</p>
        </div>

        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <div>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium text-zinc-100">Data shape: {MODEL_LABEL[input.model]}</span>
              <span className="text-zinc-500">
                <span className="text-sky-400">read by this request</span>
              </span>
            </div>
            {input.model === 'graph' ? (
              <GraphSketch input={input} sim={sim} />
            ) : (
              <div className="space-y-2">
                {groups.map((g) => (
                  <GroupView key={g.title} group={g} />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-zinc-100">Round-trip lanes</div>
            <div className="space-y-1">
              {Array.from({ length: lanes }, (_, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-20 shrink-0 font-mono tabular-nums text-zinc-500">Round trip {i + 1}</span>
                  <div className="flex flex-1 items-center gap-1 rounded-sm border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                    <span>app</span>
                    <ArrowRight className="size-3.5 opacity-70" aria-hidden />
                    <span>database</span>
                    <ArrowRight className="size-3.5 opacity-70" aria-hidden />
                    <span>app</span>
                  </div>
                </div>
              ))}
              {sim.rt > MAX_LANES && <div className="font-mono text-xs tabular-nums text-zinc-500">+ {fmtInt(sim.rt - MAX_LANES)} more</div>}
            </div>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-xs md:grid-cols-5">
        {sim.metrics.map((m) => (
          <div key={m.label} className="rounded-md border border-zinc-800 bg-zinc-950 p-2">
            <dt className="text-zinc-500">{m.label}</dt>
            <dd className={cn('font-mono tabular-nums', TONE_CLASS[m.tone])}>
              {m === fitMetric ? (
                <span className={cn('inline-block rounded-full border px-2 py-0.5', FIT_CLASS[sim.fit])}>{m.value}</span>
              ) : (
                m.value
              )}
            </dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
        <h3 className="text-sm font-medium text-zinc-100">Fit grid</h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          Verdicts at N = {fmtInt(sim.N)} and n = {fmtInt(sim.n)}. Click a cell to set Model and Main query.
        </p>
        <table className="mt-2 w-full text-left text-xs">
          <thead>
            <tr className="text-zinc-500">
              <th className="p-1 font-medium">Model</th>
              {QUERIES.map((q) => (
                <th key={q} className="p-1 font-medium">{QUERY_LABEL[q]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODELS.map((m) => (
              <tr key={m} className="border-t border-zinc-800">
                <th className="p-1 font-medium text-zinc-100">{MODEL_LABEL[m]}</th>
                {QUERIES.map((q) => {
                  const cell = simulate({ ...input, model: m, query: q });
                  const current = m === input.model && q === input.query;
                  return (
                    <td key={q} className="p-1">
                      <button
                        type="button"
                        onClick={() => patch({ model: m, query: q })}
                        aria-label={`${MODEL_LABEL[m]}, ${QUERY_LABEL[q]}: ${cell.fit}`}
                        className={cn(
                          'w-full rounded-md border px-2 py-1 font-mono tabular-nums',
                          FIT_CLASS[cell.fit],
                          current && 'outline outline-2 outline-sky-400',
                        )}
                      >
                        {cell.fit}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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

function GroupView({ group }: { group: Group }) {
  const shown = Math.min(group.total, MAX_ITEMS);
  return (
    <div>
      <div className="mb-0.5 text-xs text-zinc-500">
        {group.title} <span className="font-mono tabular-nums">({fmtInt(group.total)})</span>
      </div>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: shown }, (_, i) => {
          const item = group.make(i);
          return (
            <span
              key={i}
              className={cn(
                'rounded-sm border px-1.5 py-0.5 font-mono text-xs tabular-nums',
                item.hot ? 'border-sky-500/50 bg-sky-500/20 text-sky-200' : 'border-zinc-800 bg-zinc-950 text-zinc-500',
              )}
            >
              {item.label}
            </span>
          );
        })}
        {group.total > shown && (
          <span className="px-1 py-0.5 font-mono text-xs tabular-nums text-zinc-500">+ {fmtInt(group.total - shown)} more</span>
        )}
      </div>
    </div>
  );
}

function GraphSketch({ input, sim }: { input: SimInput; sim: SimResult }) {
  const { query } = input;
  const friends = Math.min(sim.N, 6);
  const posts = Math.min(sim.N, 6);
  const userHot = query !== 'post';
  const friendHot = query === 'fof';
  const postHot = (i: number) => (query === 'post' ? i === 0 : query === 'profile');
  const y = (i: number, count: number) => 14 + (i * 112) / Math.max(count - 1, 1);
  const stroke = (hot: boolean) => (hot ? 'stroke-sky-400' : 'stroke-zinc-700');
  const fill = (hot: boolean) => (hot ? 'fill-sky-500/30 stroke-sky-400' : 'fill-zinc-900 stroke-zinc-700');

  return (
    <div>
      <svg viewBox="0 0 360 140" className="w-full" role="img" aria-label="Graph sketch: one user node with FRIEND and POSTED edges">
        {Array.from({ length: friends }, (_, i) => (
          <g key={`f${i}`}>
            <line x1={180} y1={70} x2={50} y2={y(i, friends)} className={stroke(friendHot)} strokeWidth={1} />
            <circle cx={50} cy={y(i, friends)} r={7} className={fill(friendHot)} strokeWidth={1} />
          </g>
        ))}
        {Array.from({ length: posts }, (_, i) => (
          <g key={`p${i}`}>
            <line x1={180} y1={70} x2={310} y2={y(i, posts)} className={stroke(postHot(i))} strokeWidth={1} />
            <rect x={303} y={y(i, posts) - 6} width={14} height={12} rx={2} className={fill(postHot(i))} strokeWidth={1} />
          </g>
        ))}
        <circle cx={180} cy={70} r={11} className={fill(userHot)} strokeWidth={1.5} />
        <text x={180} y={74} textAnchor="middle" className="fill-zinc-100 font-mono text-xs">asha</text>
        <text x={50} y={136} textAnchor="middle" className="fill-zinc-500 text-xs">FRIEND</text>
        <text x={310} y={136} textAnchor="middle" className="fill-zinc-500 text-xs">POSTED</text>
      </svg>
      <div className="flex justify-between font-mono text-xs tabular-nums text-zinc-500">
        <span>{sim.N > friends ? `+ ${fmtInt(sim.N - friends)} more` : ''}</span>
        <span>{sim.N > posts ? `+ ${fmtInt(sim.N - posts)} more` : ''}</span>
      </div>
      {query === 'city' && <p className="text-xs text-zinc-500">All {fmtInt(sim.n)} User nodes are read.</p>}
    </div>
  );
}
