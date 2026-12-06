import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { Check, Circle, Compass, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { PHASES } from '@/data/roadmap';
import { useProgress } from '@/lib/progress';
import { useRoadmapStatus } from '@/lib/roadmapStatus';
import { cn } from '@/lib/cn';

const STORAGE_KEY = 'sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function Sidebar() {
  const { statuses } = useRoadmapStatus();
  const { toggle } = useProgress();
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  }, [collapsed]);

  const completedCount = statuses.filter((s) => s.isBuilt && s.isCompleted).length;
  const builtCount = statuses.filter((s) => s.isBuilt).length;

  return (
    <nav
      aria-label="Course navigation"
      className={cn(
        'hidden shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 transition-[width] duration-200 md:flex',
        collapsed ? 'w-12 items-center p-2' : 'w-64 overflow-y-auto p-3',
      )}
    >
      <div className={cn('mb-3 flex items-center', collapsed ? 'flex-col gap-2' : 'justify-between gap-2')}>
        {!collapsed && (
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2 px-2 py-1.5 text-sm font-medium text-zinc-100 hover:text-sky-400"
          >
            <Compass className="size-3.5 shrink-0 opacity-70" aria-hidden />
            <span className="truncate">Roadmap / Home</span>
          </Link>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-3.5" aria-hidden />
          ) : (
            <PanelLeftClose className="size-3.5" aria-hidden />
          )}
        </button>

        {collapsed && (
          <Link
            to="/"
            aria-label="Roadmap / Home"
            title="Roadmap / Home"
            className="rounded p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-sky-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          >
            <Compass className="size-3.5 opacity-80" aria-hidden />
          </Link>
        )}
      </div>

      {collapsed ? (
        <div
          title={`${completedCount} of ${builtCount} built modules completed`}
          className="mt-auto pb-1 font-mono text-[10px] tabular-nums text-zinc-500"
        >
          {completedCount}/{builtCount}
        </div>
      ) : (
        PHASES.map((p) => {
          const items = statuses.filter((s) => s.module.phase === p.id);
          return (
            <div key={p.id} className="mb-4">
              <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{p.label}</div>
              <ul>
                {items.map(({ module: m, isBuilt, isCompleted }) => (
                  <li key={m.id} className="flex items-center gap-1.5 px-1">
                    {isBuilt ? (
                      <input
                        type="checkbox"
                        checked={isCompleted}
                        onChange={() => toggle(m.slug)}
                        aria-label={`Mark ${m.title} complete`}
                        className="accent-emerald-400"
                      />
                    ) : (
                      <Circle className="size-3 shrink-0 text-zinc-700" aria-hidden />
                    )}
                    {isBuilt ? (
                      <NavLink
                        to={`/chapter/${m.slug}`}
                        className={({ isActive }) =>
                          cn(
                            'flex-1 truncate rounded px-1.5 py-1 text-xs hover:bg-zinc-900',
                            isActive ? 'bg-zinc-900 text-sky-400' : 'text-zinc-300',
                          )
                        }
                      >
                        <span className="font-mono tabular-nums text-zinc-500">{m.id}</span> {m.title}
                      </NavLink>
                    ) : (
                      <span className="flex-1 truncate px-1.5 py-1 text-xs text-zinc-600">
                        <span className="font-mono tabular-nums">{m.id}</span> {m.title}
                      </span>
                    )}
                    {isCompleted && <Check className="size-3 text-emerald-400" aria-hidden />}
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
    </nav>
  );
}