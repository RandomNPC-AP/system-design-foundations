import type { ReactNode } from 'react';

export interface ControlFieldProps {
  label: string;
  /** One line in plain English: what moving this does. */
  help: string;
  /** Optional current value, shown right-aligned in mono. */
  value?: ReactNode;
  /** A Slider, Toggle, Segmented or any input. No extra props are forwarded to it. */
  children: ReactNode;
}

/** Wraps a simulator control with a label and a one-line helper subtitle. */
export function ControlField({ label, help, value, children }: ControlFieldProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-zinc-100">{label}</span>
        {value !== undefined && <span className="font-mono text-xs tabular-nums text-sky-400">{value}</span>}
      </div>
      <p className="text-xs text-zinc-500">{help}</p>
      {children}
    </div>
  );
}
