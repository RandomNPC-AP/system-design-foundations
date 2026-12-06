import type { ReactNode } from 'react';

export function Section({ title, lede, children }: { title: string; lede?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
        {lede && <p className="mt-0.5 text-sm text-zinc-400">{lede}</p>}
      </div>
      {children}
    </section>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-prose space-y-2 text-sm leading-relaxed text-zinc-300">{children}</div>;
}
