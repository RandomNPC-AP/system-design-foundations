import { chapters } from '@/chapters/registry';
import { ROADMAP, type PhaseId, type RoadmapModule } from '@/data/roadmap';
import { useProgress } from './progress';

export interface ModuleStatus {
  module: RoadmapModule;
  isBuilt: boolean;
  isCompleted: boolean;
}

export interface PhaseStats {
  total: number;
  built: number;
  completed: number;
}

const builtSlugs = new Set(chapters.map((c) => c.id));

/** Derives built / completed state. Nothing here is stored in roadmap.ts. */
export function useRoadmapStatus() {
  const { isCompleted } = useProgress();

  const statuses: ModuleStatus[] = ROADMAP.map((module) => ({
    module,
    isBuilt: builtSlugs.has(module.slug),
    isCompleted: isCompleted(module.slug),
  }));

  const stats = (phase: PhaseId): PhaseStats => {
    const inPhase = statuses.filter((s) => s.module.phase === phase);
    return {
      total: inPhase.length,
      built: inPhase.filter((s) => s.isBuilt).length,
      completed: inPhase.filter((s) => s.isBuilt && s.isCompleted).length,
    };
  };

  const built = statuses.filter((s) => s.isBuilt);
  const nextUp = built.find((s) => !s.isCompleted) ?? null;
  const hasStarted = built.some((s) => s.isCompleted);

  return { statuses, stats, nextUp, hasStarted };
}
