import { BridgeCard } from '@/components/ui/BridgeCard';
import { ChapterShell } from '@/components/ui/ChapterShell';
import { ConceptCardGroup } from '@/components/ui/ConceptCard';
import { QuizCard } from '@/components/ui/QuizCard';
import { Prose, Section } from '@/components/ui/Section';
import { StepTrace } from '@/components/ui/StepTrace';
import Sandbox from './Sandbox';
import {
  ANALOGY, BRIDGE, CARDS, DESIGN, GLOSSARY, LADDER_ROWS, MYTHS, PREREQS, QUIZZES, RULE_OF_THUMB,
  TOOLS, TOOLS_NOTE, TOY_BULLETS, TOY_CAPTION, TOY_NOTE, TRACE_STEPS, TRACE_TITLE, WHY,
} from './data';

const ID = 'f21-video-streaming-101';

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

    <Section title="Follow one request" lede="Trace one clip through a tunnel by hand.">
      <div className="space-y-3">
        <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/40">
          <table className="w-full text-left text-sm">
            <caption className="p-2 text-left text-xs text-zinc-500">{TOY_CAPTION}</caption>
            <thead>
              <tr className="text-xs text-zinc-500">
                <th className="p-2 font-medium">Rung</th>
                <th className="p-2 font-medium">Resolution</th>
                <th className="p-2 font-medium">Bitrate (indicative)</th>
                <th className="p-2 font-medium">One 4 s segment</th>
                <th className="p-2 font-medium">Size in MB (÷ 8)</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {LADDER_ROWS.map((r) => (
                <tr key={r.rung} className="border-t border-zinc-800 align-top">
                  <td className="p-2 font-mono tabular-nums">{r.rung}</td>
                  <td className="p-2 text-zinc-100">{r.res}</td>
                  <td className="p-2 font-mono tabular-nums">{r.mbps}</td>
                  <td className="p-2 font-mono tabular-nums">{r.seg}</td>
                  <td className="p-2 font-mono tabular-nums">{r.mb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm text-zinc-300">
          {TOY_BULLETS.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
        <p className="max-w-prose text-xs text-zinc-500">{TOY_NOTE}</p>
        <StepTrace title={TRACE_TITLE} steps={TRACE_STEPS} />
      </div>
    </Section>

    <Section title="Building blocks" lede="Open a card, then read the toy example by hand.">
      <ConceptCardGroup cards={CARDS} />
    </Section>

    <Section title="Common beginner myths">
      <ul className="max-w-prose space-y-2 text-sm text-zinc-300">
        {MYTHS.map((m) => (
          <li key={m.myth} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-2.5">
            <span className="font-medium text-rose-400">Myth: </span>
            &quot;{m.myth}&quot;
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
  <Section
    title="Press play on a 60-second clip"
    lede="Pick the network, player, segment length and startup target, then read the stalls, startup and quality on the timeline."
  >
    <Sandbox />
  </Section>
);

const compare = (
  <div className="space-y-8">
    <Section title="Rule of thumb">
      <ol className="max-w-prose list-decimal space-y-1 pl-5 text-sm text-zinc-300">
        {RULE_OF_THUMB.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ol>
    </Section>

    <Section title="Mainstream tools and real systems" lede={TOOLS_NOTE}>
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

    <Section title="Mini design: CampusTube" lede="Answer on paper first, then open the walkthrough.">
      <div className="max-w-prose space-y-3 text-sm text-zinc-300">
        <p>{DESIGN.prompt}</p>
        <p>{DESIGN.numbers}</p>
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

export default function F21VideoStreaming101() {
  return <ChapterShell chapterId={ID} learn={learn} play={play} compare={compare} practice={practice} />;
}
