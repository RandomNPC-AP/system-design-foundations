import { Suspense, lazy, useMemo } from 'react';
import { useParams } from 'react-router';
import { findChapter } from '@/chapters/registry';
import { NotFoundPage } from './NotFoundPage';

export function ChapterPage() {
  const { chapterId } = useParams();
  const chapter = findChapter(chapterId);
  const Body = useMemo(() => (chapter ? lazy(chapter.load) : null), [chapter]);

  if (!chapter || !Body) return <NotFoundPage />;

  return (
    <article className="space-y-5">
      <header className="space-y-1">
        <div className="font-mono text-xs tabular-nums text-zinc-500">{chapter.moduleId}</div>
        <h1 className="text-2xl font-semibold text-zinc-100">{chapter.title}</h1>
        <p className="text-sm text-zinc-400">{chapter.summary}</p>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Body />
      </Suspense>
    </article>
  );
}
