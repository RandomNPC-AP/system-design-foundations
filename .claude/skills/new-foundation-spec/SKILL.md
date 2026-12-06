---
name: new-foundation-spec
description: Write content/<slug>/spec.md for one System Design Foundations module (F01–F33), with all 4 tabs. Use when the user runs /new-foundation-spec <slug>.
argument-hint: <slug>
---

# New foundation spec

Argument: `<slug>`, e.g. `f10-sharding-101`. One module per call; never several.

## Steps

1. Read `AGENTS.md` (teaching rules, tab layout) and `ROADMAP.md`. Find the row for `<slug>`; stop and say so if it is missing. Note its ID, title, phase and Mastery bridge.
2. If `content/<slug>/spec.md` exists, read it and ask before overwriting.
3. If the module bridges to Mastery, read that Mastery chapter's spec if reachable (`content/<mastery-slug>/spec.md` in the Mastery repo); otherwise rely on the roadmap row. Do not copy Staff-level depth; this is the bridge *down*.
4. Write `content/<slug>/spec.md` with the structure below. Audience: knows arrays, hash maps, loops, RAM vs. disk, basic SQL; zero distributed-systems background. Plain conversational English; intuition before jargon; toy numbers (3 servers, 10 keys) before production scale; no walls of text.
5. Do not touch `ROADMAP.md` status. Report the path and any open questions.

## spec.md structure

Front matter: `slug`, `id`, `title`, `phase`, `bridges_to` (Mastery slug(s) or none).

### Tab 1: Learn
1. **Before You Start**: 2–3 prerequisites (earlier F-modules or CS basics), one line each.
2. **Everyday Analogy**: 2–3 sentences, a non-computing situation.
3. **Why This Exists**: ≤150 words in three labelled parts: Problem / Fix / When not to use it.
4. **Follow One Request**: 4–5 steps for `StepTrace`; each a label (1–4 words) and a detail with a concrete tiny number.
5. **Step-by-Step Building Blocks**: 6–8 cards, each `title` + `definition` + `example` (toy numbers, worked by hand) + `gotcha`.
6. **Common Beginner Myths**: 3–4 items, each "Myth → what is actually true".

### Tab 2: Play
- Deterministic sandbox description: what the diagram shows and the model behind it (pure `simulate()`, seeded if random).
- **2–4 controls max**, each with name, range, default and a 1-line plain-English help.
- **3 presets** (name → control values).
- **3 "Try This in 60 Seconds" missions**, one line each: what to do and what you should notice.
- Output rules: every metric clamped; no `NaN`/`Infinity`; show a label for saturation; each failure gets a one-line why.

### Tab 3: Compare & Bridge
- **Rule of Thumb**: exactly 3 lines.
- **Tools table**: 4–6 mainstream tools; columns: tool, what it is, good at, watch out. Indicative claims only.
- **Mastery Vocabulary Bridge**: 3–6 rows *plain-English intuition → Mastery term*; 3 bullets on what changes at massive scale; Mastery chapter slug.

### Tab 4: Practice & Glossary
- **3–4 scenario MCQs**: question, 3–4 options (exactly one correct), `hint`, `explanation` covering every option.
- **1 mini-design prompt**: a realistic 10k-user system (state the numbers), with a short walkthrough answer in steps.
- **Glossary**: 6–10 terms, one plain-English sentence each. Every `Term` used in the chapter must appear here.

## Quality bar
Every number is checkable by hand. No unexplained jargon on first use. Each section is within its stated size limit.
