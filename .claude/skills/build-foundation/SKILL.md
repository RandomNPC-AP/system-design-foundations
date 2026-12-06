---
name: build-foundation
description: Build one System Design Foundations chapter from content/<slug>/spec.md, register it, mark it built in ROADMAP.md, and verify. Use when the user runs /build-foundation <slug>.
argument-hint: <slug>
---

# Build foundation chapter

Argument: `<slug>`, e.g. `f10-sharding-101`. One chapter per call.

## Steps

1. Read `AGENTS.md` (contracts, design system, zero-drift rule) and `content/<slug>/spec.md`. If the spec is missing, tell the user to run `/new-foundation-spec <slug>` and stop.
2. Look up the module in `src/data/roadmap.ts` for id, phase and title. Phase dir = `phase<phase>`.
3. Create `src/chapters/phase<N>/<slug>/`:
   - `data.tsx`: building-block cards, myths, tools table rows, bridge translations, quizzes, glossary, mini-design prompt, presets, missions.
   - `sim.ts`: pure deterministic `simulate()`; seeded mulberry32 for any randomness; clamp every value (`finite()` guard, no `NaN`/`Infinity`); every failure yields a one-line explanation.
   - `Sandbox.tsx`: the Play tab: 2–4 controls, each in `ControlField` wrapping a bare `Slider`/`Toggle`/`Segmented`; 3 preset buttons; 3 guided missions.
   - `index.tsx`: default export rendering `<ChapterShell chapterId="<slug>" learn play compare practice />`. No title, no completion toggle.
4. Render **all** of the spec: nothing dropped. Record any deliberate deviation at the bottom of the spec. Use only the prop contracts in `AGENTS.md`; do not invent props. Wrap first use of every jargon word in `<Term>`.
5. Register in `src/chapters/registry.ts` with `id`, `moduleId`, `phase`, `title`, `summary`, `load: () => import('./phase<N>/<slug>')`. Do not edit `roadmap.ts` or `App.tsx`.
6. In `ROADMAP.md` change that row's Status from `[ ]` to `[x] Built`.
7. Verify: `npx tsc --noEmit -p tsconfig.app.json && npm run build`. Fix every error; do not finish red.
8. Report what was built and anything that deviated from the spec.
