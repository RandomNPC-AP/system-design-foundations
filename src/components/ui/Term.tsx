import type { ReactNode } from 'react';

export interface TermProps {
  /** Plain-English definition, one or two short sentences. */
  def: string;
  children: ReactNode;
}

/** Inline jargon with a dotted underline; hover or focus shows the definition. */
export function Term({ def, children }: TermProps) {
  return (
    <span className="group relative inline-block">
      <span
        tabIndex={0}
        className="cursor-help border-b border-dotted border-sky-400/70 text-zinc-100 outline-none focus-visible:border-solid"
      >
        {children}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-1.5 w-64 rounded-md border border-zinc-700 bg-zinc-900 p-2 text-xs font-normal leading-relaxed text-zinc-300 opacity-0 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 motion-reduce:transition-none"
      >
        {def}
      </span>
    </span>
  );
}
