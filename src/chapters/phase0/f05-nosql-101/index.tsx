import { BridgeCard } from '@/components/ui/BridgeCard';
import { ChapterShell } from '@/components/ui/ChapterShell';
import { ConceptCardGroup } from '@/components/ui/ConceptCard';
import { QuizCard } from '@/components/ui/QuizCard';
import { Prose, Section } from '@/components/ui/Section';
import { StepTrace } from '@/components/ui/StepTrace';
import Sandbox from './Sandbox';
import {
  ANALOGY, BRIDGE, CARDS, DESIGN, GLOSSARY, MYTHS, PREREQS, QUIZZES, RULE_OF_THUMB, SHAPES, SHAPES_NOTE,
  SHAPES_NOTICE, TOOLS, TOOLS_NOTE, TOY_DATASET, TOY_REQUESTS, TRACE_SETUP, TRACE_STEPS, TRACE_TITLE, WHY,
} from './data';

const ID = 'f05-nosql-101';

const learn = (
  <div className="space-y-8">
    <Section title="Before you start" lede="Three things you should already be comfortable with.">
      <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm text-zinc-300">
        {PREREQS.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ul>
    </Section>

    <Section title="Everyday analogy">
      <Prose>
        <p>{ANALOGY}</p>
      </Prose>
    </Section>

    <Section title="Why this exists">
      <div className="max-w-prose space-y-2 text-sm text-zinc-300">
        {WHY.map((w) => (
          <p key={w.label}>
            <span className="font-medium text-zinc-100">{w.label}. </span>
            {w.body}
          </p>
        ))}
      </div>
    </Section>

    <Section title="Toy dataset" lede="Every example in this chapter uses the same tiny app.">
      <div className="max-w-prose space-y-2 text-sm text-zinc-300">
        <p>{TOY_DATASET}</p>
        <p>Two requests:</p>
        <ul className="list-disc space-y-1 pl-5">
          {TOY_REQUESTS.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>
    </Section>

    <Section title="Follow one request" lede="Trace R1 through a wide-column table, step by step.">
      <p className="mb-2 max-w-prose text-sm text-zinc-300">{TRACE_SETUP}</p>
      <StepTrace title={TRACE_TITLE} steps={TRACE_STEPS} />
    </Section>

    <Section title="Same data, four shapes" lede={SHAPES_NOTE}>
      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th className="p-2 font-medium">Model</th>
              <th className="p-2 font-medium">How the toy data is stored</th>
              <th className="p-2 font-medium">R1: profile + 2 latest</th>
              <th className="p-2 font-medium">R2: friends of friends</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {SHAPES.map((s) => (
              <tr key={s.model} className="border-t border-zinc-800 align-top">
                <td className="p-2 font-medium text-zinc-100">{s.model}</td>
                <td className="p-2">{s.stored}</td>
                <td className="p-2">{s.r1}</td>
                <td className="p-2">{s.r2}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-prose text-xs text-zinc-400">{SHAPES_NOTICE}</p>
    </Section>

    <Section title="Building blocks" lede="Open a card, then read the toy example by hand.">
      <ConceptCardGroup cards={CARDS} />
    </Section>

    <Section title="Common beginner myths">
      <ul className="max-w-prose space-y-2 text-sm text-zinc-300">
        {MYTHS.map((m) => (
          <li key={m.myth} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-2.5">
            <span className="font-medium text-rose-400">Myth: </span>
            {m.myth}
            <br />
            <span className="font-medium text-emerald-400">Actually: </span>
            {m.truth}
          </li>
        ))}
      </ul>
    </Section>
  </div>
);

const play = (
  <Section title="Data Model Explorer" lede="Pick a model and the main question, then watch round trips, records and writes change.">
    <Sandbox />
  </Section>
);

const compare = (
  <div className="space-y-8">
    <Section title="Rule of thumb">
      <ol className="max-w-prose list-decimal space-y-1 pl-5 text-sm text-zinc-300">
        {RULE_OF_THUMB.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </Section>

    <Section title="Mainstream tools" lede={TOOLS_NOTE}>
      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th className="p-2 font-medium">Tool</th>
              <th className="p-2 font-medium">What it is</th>
              <th className="p-2 font-medium">Good at</th>
              <th className="p-2 font-medium">Watch out</th>
            </tr>
          </thead>
          <tbody className="text-zinc-300">
            {TOOLS.map((t) => (
              <tr key={t.tool} className="border-t border-zinc-800 align-top">
                <td className="p-2 font-medium text-zinc-100">{t.tool}</td>
                <td className="p-2">{t.kind}</td>
                <td className="p-2">{t.good}</td>
                <td className="p-2">{t.watch}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>

    <BridgeCard {...BRIDGE} />
  </div>
);

const practice = (
  <div className="space-y-8">
    <Section title="Scenario quizzes" lede="Pick an answer, then open the hint and the full explanation.">
      <div className="space-y-3">
        {QUIZZES.map((q) => (
          <QuizCard key={q.id} {...q} />
        ))}
      </div>
    </Section>

    <Section title={DESIGN.title} lede="Answer on paper first, then open the walkthrough.">
      <div className="max-w-prose space-y-3 text-sm text-zinc-300">
        <p>{DESIGN.prompt}</p>
        <ul className="list-disc space-y-0.5 pl-5">
          {DESIGN.requirements.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <summary className="cursor-pointer text-xs font-medium text-sky-400">Show walkthrough</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            {DESIGN.walkthrough.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </details>
        <details className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
          <summary className="cursor-pointer text-xs font-medium text-amber-400">Self-check</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {DESIGN.rubric.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      </div>
    </Section>

    <Section title="Glossary">
      <dl className="grid max-w-prose gap-2 text-sm">
        {GLOSSARY.map((g) => (
          <div key={g.term} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-2.5">
            <dt className="font-medium text-zinc-100">{g.term}</dt>
            <dd className="mt-0.5 text-zinc-300">{g.def}</dd>
          </div>
        ))}
      </dl>
    </Section>
  </div>
);

export default function F05Nosql101() {
  return <ChapterShell chapterId={ID} learn={learn} play={play} compare={compare} practice={practice} />;
}
