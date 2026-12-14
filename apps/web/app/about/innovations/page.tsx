/**
 * ABOUT US · INNOVATIONS — the teacher's `__INN` page as his 7 December file
 * draws it: "How the 16 ideas connect — One script in, one connected studio
 * out" with Consult us and what the studio is built to change; the map of how
 * the ideas connect; his "16 ideas" banner, a stage that plays each idea;
 * each idea with its points and its moving picture; Services, moved here from
 * the overview; and "Put together". Open to anybody.
 *
 * His 30 November hero, with its jump chips and four counters, is what the
 * banner replaced. Its counters (transcription modes 3, scene lenses 3,
 * credits per image 5, approval steps 4) were never drawn: none is a count
 * this app can stand behind. "16 ideas" is the list's own length.
 *
 * Its words are sir's to change in Live editing (0228): each text is a <W>, and
 * what was published replaces the design's own words for it, never the design.
 * With `?words=edit`, for an admin Live editing opens it for, the texts are
 * places to type (components/site/Words.tsx).
 */
import type { Metadata } from 'next';
import { Fragment } from 'react';

import { AboutFrame } from '../../../components/about/AboutFrame';
import { BuiltToChange } from '../../../components/about/BuiltToChange';
import { W, WordsProvider } from '../../../components/site/Words';
import { readPageWords } from '../../../lib/site-words-server';
import { IdeaMap } from '../../../components/about/IdeaMap';
import { IdeasBanner } from '../../../components/about/IdeasBanner';
import { InnovationViz } from '../../../components/about/InnovationViz';
import { ServicesSection } from '../../../components/about/ServicesSection';
import { ABOUT_COLOUR, INNOVATION_FLOW, INNOVATIONS } from '../../../lib/about';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Innovations · About us · CostumeAI Studio' };

export default async function Innovations({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const words = await readPageWords('innovations', (await searchParams)['words'] === 'edit');
  return (
    <AboutFrame current="inn" title="Innovations">
      <WordsProvider page="innovations" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null}>
        <BuiltToChange />
        <IdeaMap />
        {/* The banner carries the page's heading, as the hero it replaced did. */}
        <IdeasBanner heading="h1" />
        {INNOVATIONS.map((f, i) => (
          <section key={f.id} className="sv-in-row" id={`in-${f.id}`} data-testid="about-innovation" data-idea={f.id}
            style={{ '--sv-c': f.colour, ...(i % 2 === 1 ? { background: ABOUT_COLOUR.cream } : {}) } as React.CSSProperties}>
            <div className="sv-tx sv-rv">
              <span className="sv-in-tag">{f.no} · <W s={`inn.idea.${f.id}`}>{f.title}</W></span>
              <h2><W s={`inn.idea.${f.id}`}>{f.lead}</W></h2>
              <ul className="sv-ab-b" style={{ '--sv-c': f.colour } as React.CSSProperties}>{f.bullets.map((b) => <li key={b}><W s={`inn.idea.${f.id}`}>{b}</W></li>)}</ul>
            </div>
            <div className="sv-viz sv-rv sv-d1" data-viz={f.id}><InnovationViz id={f.id} /></div>
          </section>
        ))}
        <ServicesSection />
        <section className="sv-in-close" data-testid="about-put-together">
          <div className="sv-ab-ey sv-rv"><W s="inn.close">Put together</W></div>
          <h2 className="sv-rv sv-d1"><W s="inn.close">One workspace.</W> <em><W s="inn.close">Every step</W></em> <W s="inn.close">connected.</W></h2>
          <div className="sv-in-flow sv-rv sv-d2">
            {INNOVATION_FLOW.map((t, i) => (
              <Fragment key={t}>{i > 0 ? <i>→</i> : null}<span style={{ '--sv-i': i } as React.CSSProperties}><W s="inn.flow">{t}</W></span></Fragment>
            ))}
          </div>
        </section>
      </WordsProvider>
    </AboutFrame>
  );
}
