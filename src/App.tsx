import { Route, Routes } from 'react-router';
import { Sidebar } from '@/components/layout/Sidebar';
import { ChapterPage } from '@/pages/ChapterPage';
import { Home } from '@/pages/Home';
import { NotFoundPage } from '@/pages/NotFoundPage';

export default function App() {
  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-4xl">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/chapter/:chapterId" element={<ChapterPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}
