import type { ComponentType } from 'react';
import type { PhaseId } from '@/data/roadmap';

export interface ChapterMeta {
  /** Equals the roadmap slug, e.g. 'f01-how-the-web-works'. Used in the URL. */
  id: string;
  /** Roadmap id, e.g. 'F01'. */
  moduleId: string;
  phase: PhaseId;
  title: string;
  /** One plain-English sentence. */
  summary: string;
  load: () => Promise<{ default: ComponentType }>;
}
