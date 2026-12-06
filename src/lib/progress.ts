import { usePersistentState } from './storage';

/** Completed chapter ids, persisted at sdf:progress:v1. */
export function useProgress() {
  const [done, setDone] = usePersistentState<string[]>('progress:v1', []);
  const isCompleted = (id: string) => done.includes(id);
  const toggle = (id: string) =>
    setDone((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  return { completed: done, isCompleted, toggle };
}
