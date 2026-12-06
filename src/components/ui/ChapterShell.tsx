import type { ReactNode } from 'react';
import { useProgress } from '@/lib/progress';
import { Tabs } from './Tabs';

export interface ChapterShellProps {
  /** Chapter id (= roadmap slug). Keys completion and the active tab. */
  chapterId: string;
  learn: ReactNode;
  play: ReactNode;
  /** Rule of thumb, tools table, Mastery vocabulary bridge (BridgeCard last). */
  compare: ReactNode;
  /** Quizzes, mini-design prompt, glossary. */
  practice: ReactNode;
}

/** The mandatory 4-tab chapter layout plus the completion toggle (sdf:progress:v1). */
export function ChapterShell({ chapterId, learn, play, compare, practice }: ChapterShellProps) {
  const { isCompleted, toggle } = useProgress();
  return (
    <div className="space-y-4">
      <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-zinc-300">
        <input type="checkbox" checked={isCompleted(chapterId)} onChange={() => toggle(chapterId)} className="accent-emerald-400" />
        Mark complete
      </label>
      <Tabs
        storageKey={chapterId}
        tabs={[
          { id: 'learn', label: 'Learn', content: learn },
          { id: 'play', label: 'Play', content: play },
          { id: 'compare', label: 'Compare & Bridge', content: compare },
          { id: 'practice', label: 'Practice & Glossary', content: practice },
        ]}
      />
    </div>
  );
}
