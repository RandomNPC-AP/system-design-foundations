import type { ReactNode } from 'react';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/cn';

export interface TabDef {
  id: string;
  label: string;
  content: ReactNode;
}

/** Panels stay mounted (hidden when inactive) so state survives tab switches. Active tab persists at sdf:tab:<storageKey>. */
export function Tabs({ tabs, storageKey }: { tabs: TabDef[]; storageKey: string }) {
  const [saved, setSaved] = usePersistentState<string>(`tab:${storageKey}`, tabs[0].id);
  const active = tabs.some((t) => t.id === saved) ? saved : tabs[0].id;

  return (
    <div>
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-zinc-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={t.id === active}
            onClick={() => setSaved(t.id)}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm',
              t.id === active ? 'border-sky-400 text-zinc-100' : 'border-transparent text-zinc-400 hover:text-zinc-200',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" hidden={t.id !== active} className="space-y-6 pt-5">
          {t.content}
        </div>
      ))}
    </div>
  );
}
