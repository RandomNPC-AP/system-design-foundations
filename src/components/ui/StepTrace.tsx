import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export interface TraceStep {
  /** 1–4 words, e.g. 'Browser asks DNS'. */
  label: string;
  /** One short line with a tiny concrete number or example. */
  detail?: ReactNode;
}

export interface StepTraceProps {
  title?: string;
  /** 4–5 steps. */
  steps: TraceStep[];
}

/** Compact horizontal request walkthrough. Wraps on narrow screens. */
export function StepTrace({ title, steps }: StepTraceProps) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      {title && <div className="mb-2 text-xs font-medium text-zinc-400">{title}</div>}
      <ol className="flex flex-wrap items-stretch gap-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex items-stretch">
            <div className="flex min-w-32 max-w-48 flex-col gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                <span className="font-mono tabular-nums text-sky-400">{i + 1}</span>
                {s.label}
              </span>
              {s.detail && <span className="text-xs text-zinc-400">{s.detail}</span>}
            </div>
            {i < steps.length - 1 && (
              <ChevronRight className="mx-1 size-3.5 self-center text-zinc-600" aria-hidden />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
