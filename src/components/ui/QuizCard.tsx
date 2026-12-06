import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/cn';

export interface QuizOption {
  id: string;
  text: ReactNode;
  /** Exactly one option should be correct. */
  correct?: boolean;
}

export interface QuizCardProps {
  /** Prefix with the chapter id. Persisted at sdf:quiz:<id>. */
  id: string;
  /** 'scenario' = a short situation, then "what would you do?". Default 'mcq'. */
  kind?: 'mcq' | 'scenario';
  question: ReactNode;
  options: QuizOption[];
  /** Nudge without giving the answer away. */
  hint: ReactNode;
  /** Why the right answer is right and why the others are not. */
  explanation: ReactNode;
}

interface QuizState {
  picked: string | null;
  hint: boolean;
  explained: boolean;
}

const INITIAL: QuizState = { picked: null, hint: false, explained: false };

export function QuizCard({ id, kind = 'mcq', question, options, hint, explanation }: QuizCardProps) {
  const [s, setS] = usePersistentState<QuizState>(`quiz:${id}`, INITIAL);
  const answered = s.picked !== null;

  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm text-zinc-100">{question}</div>
        <span className="shrink-0 text-xs text-zinc-500">{kind === 'scenario' ? 'Scenario' : 'Quiz'}</span>
      </div>

      <div className="space-y-1.5">
        {options.map((o) => {
          const chosen = s.picked === o.id;
          const good = answered && o.correct;
          const bad = answered && chosen && !o.correct;
          return (
            <button
              key={o.id}
              type="button"
              disabled={answered}
              onClick={() => setS((p) => ({ ...p, picked: o.id }))}
              className={cn(
                'flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left text-sm text-zinc-300',
                !answered && 'border-zinc-800 hover:border-sky-500/60',
                good && 'border-emerald-500/50 bg-emerald-500/10',
                bad && 'border-rose-500/50 bg-rose-500/10',
                answered && !good && !bad && 'border-zinc-800 opacity-60',
              )}
            >
              <span className="mt-0.5 size-3.5 shrink-0">
                {good && <Check className="size-3.5 text-emerald-400" />}
                {bad && <X className="size-3.5 text-rose-400" />}
              </span>
              {o.text}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        {!s.hint && (
          <button type="button" className="text-amber-400 hover:underline" onClick={() => setS((p) => ({ ...p, hint: true }))}>
            Show hint
          </button>
        )}
        {s.hint && !s.explained && (
          <button type="button" className="text-sky-400 hover:underline" onClick={() => setS((p) => ({ ...p, explained: true }))}>
            Show full explanation
          </button>
        )}
        {(answered || s.hint) && (
          <button type="button" className="text-zinc-500 hover:text-zinc-300" onClick={() => setS(INITIAL)}>
            Reset
          </button>
        )}
      </div>

      {s.hint && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-zinc-300">
          <span className="font-medium text-amber-400">Hint: </span>
          {hint}
        </p>
      )}
      {s.explained && (
        <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-300">
          <span className="font-medium text-zinc-100">Explanation: </span>
          {explanation}
        </div>
      )}
    </div>
  );
}
