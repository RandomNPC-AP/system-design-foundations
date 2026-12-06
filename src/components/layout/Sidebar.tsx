import { Link, NavLink } from 'react-router';
import { Check, Circle, Compass } from 'lucide-react';
import { PHASES } from '@/data/roadmap';
import { useProgress } from '@/lib/progress';
import { useRoadmapStatus } from '@/lib/roadmapStatus';
import { cn } from '@/lib/cn';

export function Sidebar() {
  const { statuses } = useRoadmapStatus();
  const { toggle } = useProgress();

  return (
    <nav className="hidden w-64 shrink-0 overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-3 md:block">
      <Link to="/" className="mb-3 flex items-center gap-2 px-2 py-1.5 text-sm font-medium text-zinc-100 hover:text-sky-400">
        <Compass className="size-3.5 opacity-70" aria-hidden />
        Roadmap / Home
      </Link>

      {PHASES.map((p) => {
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
                        cn('flex-1 truncate rounded px-1.5 py-1 text-xs hover:bg-zinc-900', isActive ? 'bg-zinc-900 text-sky-400' : 'text-zinc-300')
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
      })}
    </nav>
  );
}
