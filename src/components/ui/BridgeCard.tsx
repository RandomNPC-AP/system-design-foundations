import { ArrowUpRight } from 'lucide-react';

export interface BridgeTranslation {
  /** What you already understand, in plain words. */
  intuition: string;
  /** The formal term Mastery uses for it. */
  mastery: string;
}

export interface BridgeCardProps {
  /** Mastery chapter slug, e.g. 'mastery-01-partitioning'. */
  masterySlug: string;
  /** 3–6 rows: plain-English intuition → Mastery term. */
  translations: BridgeTranslation[];
  /** Exactly three things that change at massive scale, one line each. */
  changes: [string, string, string];
}

/** "Ready for Mastery?" card. Goes at the end of the Compare & Bridge tab. */
export function BridgeCard({ masterySlug, translations, changes }: BridgeCardProps) {
  return (
    <aside className="space-y-3 rounded-lg border border-violet-500/30 bg-violet-500/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-zinc-100">Ready for Mastery?</h3>
        <span className="flex items-center gap-1 font-mono text-xs text-violet-400">
          <ArrowUpRight className="size-3.5 opacity-70" aria-hidden />
          {masterySlug}
        </span>
      </div>

      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs text-zinc-500">
            <th className="pb-1 font-medium">Plain-English intuition</th>
            <th className="pb-1 font-medium">Mastery term</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {translations.map((t) => (
            <tr key={t.mastery} className="border-t border-violet-500/15">
              <td className="py-1 pr-3">{t.intuition}</td>
              <td className="py-1 font-mono text-xs text-violet-300">{t.mastery}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div>
        <p className="text-xs text-zinc-400">At massive scale, three things change:</p>
        <ul className="mt-1 space-y-1 text-sm text-zinc-300">
          {changes.map((c) => (
            <li key={c} className="flex gap-2">
              <span className="text-violet-400">•</span>
              {c}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
