import { cn } from '@/lib/cn';
import type { ReactNode } from 'react';

/** Bare inputs. Put them inside <ControlField> to add a label and helper line. */
export function Slider(props: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; 'aria-label': string;
}) {
  const { value, min, max, step = 1, onChange } = props;
  return (
    <input
      type="range"
      aria-label={props['aria-label']}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-sky-400"
    />
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-300">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} className="accent-sky-400" />
      {props.children}
    </label>
  );
}

export function Segmented<T extends string>(props: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-zinc-800 p-0.5">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => props.onChange(o.value)}
          className={cn('rounded px-2 py-1 text-xs', o.value === props.value ? 'bg-sky-500/20 text-sky-300' : 'text-zinc-400 hover:text-zinc-200')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
