import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface ConceptCardProps {
  title: string;
  /** What it is, in plain words. */
  definition: ReactNode;
  /** A concrete example with tiny numbers. */
  example: ReactNode;
  /** The common misunderstanding or trap. */
  gotcha: ReactNode;
  /** Uncontrolled initial state. Default false. */
  defaultOpen?: boolean;
  /** Controlled mode: pass both. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ConceptCard({ title, definition, example, gotcha, defaultOpen = false, open, onOpenChange }: ConceptCardProps) {
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const toggle = () => {
    onOpenChange?.(!isOpen);
    if (open === undefined) setInner(!isOpen);
  };

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-zinc-100"
      >
        {title}
        <ChevronDown className={cn('size-3.5 opacity-70 transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
      </button>
      {isOpen && (
        <dl className="space-y-2 border-t border-zinc-800 px-3 py-2.5 text-sm text-zinc-300">
          <Slot label="What it is" tone="text-sky-400">{definition}</Slot>
          <Slot label="Example" tone="text-emerald-400">{example}</Slot>
          <Slot label="Watch out" tone="text-amber-400">{gotcha}</Slot>
        </dl>
      )}
    </div>
  );
}

function Slot({ label, tone, children }: { label: string; tone: string; children: ReactNode }) {
  return (
    <div>
      <dt className={cn('text-xs font-medium', tone)}>{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

export interface ConceptCardGroupProps {
  cards: Omit<ConceptCardProps, 'open' | 'onOpenChange' | 'defaultOpen'>[];
}

/** Renders cards with Expand all / Collapse all. */
export function ConceptCardGroup({ cards }: ConceptCardGroupProps) {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const set = (title: string, on: boolean) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(title);
      else next.delete(title);
      return next;
    });

  return (
    <div className="space-y-2">
      <div className="flex justify-end gap-3 text-xs">
        <button type="button" className="text-sky-400 hover:underline" onClick={() => setOpenIds(new Set(cards.map((c) => c.title)))}>
          Expand all
        </button>
        <button type="button" className="text-sky-400 hover:underline" onClick={() => setOpenIds(new Set())}>
          Collapse all
        </button>
      </div>
      {cards.map((c) => (
        <ConceptCard key={c.title} {...c} open={openIds.has(c.title)} onOpenChange={(o) => set(c.title, o)} />
      ))}
    </div>
  );
}
