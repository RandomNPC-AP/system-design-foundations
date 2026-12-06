# System Design Foundations: agent guide

Single source of truth for every agent in this repo. `CLAUDE.md` contains only `@AGENTS.md`; put all rules and contracts **here**.

A college-level bridge to the companion System Design Mastery app. 33 modules (F01–F33) in 3 phases; see `ROADMAP.md`.
No backend; all state lives in `localStorage` (keys prefixed `sdf:`).

Stack: React 19 · TypeScript (strict) · Vite · Tailwind CSS 4 (`@import "tailwindcss"` + `@tailwindcss/vite`) · lucide-react · Recharts · react-router 7.

```
npm run dev
npm run build                            # tsc -b && vite build: must pass before any change is done
npx tsc --noEmit -p tsconfig.app.json    # the root tsconfig has files: [] and checks nothing
```

Skills: `/new-foundation-spec <slug>` writes `content/<slug>/spec.md`; `/build-foundation <slug>` builds the chapter from it.

## Teaching rules

- **Audience:** knows arrays, hash maps, loops, RAM vs. disk, basic SQL. Knows **nothing** about distributed systems.
- **Intuition before jargon.** Explain the idea in everyday words, then name it. First use of any technical term is wrapped in `<Term def="…">`.
- **Toy numbers first** (3 servers, 10 keys, 2 followers) and worked by hand, before any production-scale figure. Mark scale figures as indicative.
- **No walls of text.** Paragraph ≤ 3 sentences. Prefer `StepTrace`, `ConceptCard`, tables.
- Plain conversational English, one reader ("you"). Never send the reader to Google.
- Quizzes need a defensible explanation. Every chapter ends its Compare & Bridge tab with a `BridgeCard`.

## Chapter layout: exactly 4 tabs via `<ChapterShell>`

| Tab | Contents |
|---|---|
| `Learn` | Before You Start · Everyday Analogy · Why This Exists · Follow One Request (`StepTrace`) · Building Blocks (`ConceptCardGroup`) · Common Beginner Myths |
| `Play` | Deterministic sandbox, 2–4 controls (each in `ControlField`), 3 presets, 3 guided missions |
| `Compare & Bridge` | Rule of thumb · mainstream tools table · Mastery vocabulary bridge (`BridgeCard`) |
| `Practice & Glossary` | Scenario `QuizCard`s · one 10k-user mini-design prompt · 6–10 term glossary |

`ChapterPage` renders module id, title and summary; `ChapterShell` renders the completion toggle and tabs. Chapters never render either.

## Folder structure

```
ROADMAP.md                         33-module table; Status column maintained by /build-foundation
content/<slug>/spec.md             chapter spec (build input)
.claude/skills/                    new-foundation-spec, build-foundation
src/chapters/types.ts              ChapterMeta
src/chapters/registry.ts           chapters[]: the only place chapters are registered
src/chapters/phase<0|1|2>/<slug>/  index.tsx (default export) · data.tsx · Sandbox.tsx · sim.ts
src/data/roadmap.ts                static metadata: id, slug, title, phase, bridgeLabel, masterySlugs
src/lib/                           cn.ts, storage.ts, progress.ts, roadmapStatus.ts
src/components/ui/                 shared primitives (contracts below)
src/components/layout/Sidebar.tsx
src/pages/                         Home (/), ChapterPage (/chapter/:chapterId), NotFoundPage
```

`<slug>` is the chapter id, the spec folder, the chapter folder and the URL segment. Phase dir = `phase` + roadmap `phase`.

## Registering a chapter

Append to `chapters` in `registry.ts` (sidebar, home, routing, progress and code-splitting all derive from it; never add routes):

```ts
{ id: 'f01-internet-request', moduleId: 'F01', phase: 0, title: '…', summary: 'One line.',
  load: () => import('./phase0/f01-internet-request') }
```

Prefix every `QuizCard.id` and `ChapterShell.chapterId` with the slug (they key localStorage).

## Zero-drift rule

`src/data/roadmap.ts` holds only static curriculum facts. **Never** store `isBuilt` / `isCompleted` / `built` / `completed` there or in components.
- `isBuilt` = the slug is in `src/chapters/registry.ts`.
- `isCompleted` = `useProgress()` (`sdf:progress:v1`).
- Both come from `useRoadmapStatus()`. Next Up = first built-but-incomplete module in roadmap order.
- The `Status` column in `ROADMAP.md` is human documentation only; the app never reads it. Keep `roadmap.ts` and `ROADMAP.md` titles/slugs identical by hand.

## Design system

Dark only. Page `zinc-950`; panels `bg-zinc-900/40` + `border-zinc-800` + `rounded-lg`. Text: `zinc-100` headings, `zinc-300` body, `zinc-400/500` secondary.
Semantic color only: `sky` interactive/selected/flowing, `emerald` correct/healthy/complete, `amber` hints/warnings/presets, `rose` wrong/down, `violet` Mastery bridge.
Numbers are `font-mono tabular-nums`. Sizes `text-xs`/`text-sm`; headings `text-lg` (section), `text-2xl` (page). No hero sections, gradients, shadows, emoji.
Icons: lucide-react `size-3.5`. Respect `prefers-reduced-motion`. Use the `@/` alias outside the current folder.

Simulators: pure deterministic `simulate()` in `sim.ts` (seeded mulberry32 for randomness); metric values must never be `NaN`/`Infinity` (clamp, guard divisions, show a label like `>5s (saturated)`); every failure produces a one-line explanation of what happened and why.

## UI primitive contracts (`src/components/ui/`)

Use only these props. Never invent new ones; change the contract here in the same change if you must.

```ts
// Term.tsx: dotted-underline inline tooltip (hover + keyboard focus)
interface TermProps { def: string; children: ReactNode }

// StepTrace.tsx: horizontal walkthrough, 4–5 steps
interface TraceStep { label: string; detail?: ReactNode }
interface StepTraceProps { title?: string; steps: TraceStep[] }

// ConceptCard.tsx: 3 fixed slots
interface ConceptCardProps {
  title: string; definition: ReactNode; example: ReactNode /* toy numbers */; gotcha: ReactNode;
  defaultOpen?: boolean;                                   // uncontrolled, default false
  open?: boolean; onOpenChange?: (open: boolean) => void;  // controlled
}
// Cards + Expand all / Collapse all. Prefer over loose cards.
interface ConceptCardGroupProps { cards: Omit<ConceptCardProps, 'open' | 'onOpenChange' | 'defaultOpen'>[] }

// ControlField.tsx: label + 1-line help around any input; forwards nothing to the child
interface ControlFieldProps { label: string; help: string; value?: ReactNode; children: ReactNode }

// QuizCard.tsx: Show hint → Show full explanation (unlocks after hint). Persists at sdf:quiz:<id>
interface QuizOption { id: string; text: ReactNode; correct?: boolean }   // exactly one correct
interface QuizCardProps {
  id: string; kind?: 'mcq' | 'scenario' /* default 'mcq' */;
  question: ReactNode; options: QuizOption[]; hint: ReactNode; explanation: ReactNode;
}

// BridgeCard.tsx
interface BridgeTranslation { intuition: string; mastery: string }
interface BridgeCardProps {
  masterySlug: string; translations: BridgeTranslation[];   // 3–6 rows: plain English → Mastery term
  changes: [string, string, string];                        // exactly 3 things that change at scale
}

// ChapterShell.tsx
interface ChapterShellProps { chapterId: string; learn: ReactNode; play: ReactNode; compare: ReactNode; practice: ReactNode }

// Section.tsx
function Section(props: { title: string; lede?: ReactNode; children: ReactNode }): JSX.Element;
function Prose(props: { children: ReactNode }): JSX.Element;

// Tabs.tsx: panels stay mounted; active tab persists at sdf:tab:<storageKey>
interface TabDef { id: string; label: string; content: ReactNode }
function Tabs(props: { tabs: TabDef[]; storageKey: string }): JSX.Element;

// controls.tsx: bare inputs; wrap in <ControlField> for label/help
function Slider(props: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; 'aria-label': string }): JSX.Element;
function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }): JSX.Element;   // children = inline label
function Segmented<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }): JSX.Element;
```

## Persistence

Everything goes through `usePersistentState` in `src/lib/storage.ts`; never call `localStorage` directly. Keys are prefixed `sdf:`.
Current keys: `progress:v1`, `quiz:<id>`, `tab:<key>`. Bump the version suffix if a stored shape changes incompatibly.
