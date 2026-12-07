/**
 * ABOUT US · INNOVATIONS — the teacher's `__INN` page (30 November): his
 * sixteen ideas, the map of how they connect, each idea with its points and
 * its moving picture, and "Put together". Open to anybody.
 *
 * His 7 December file puts his "16 ideas" banner where this hero was; the
 * banner carries the count and a tag per idea. His hero carried four counters — transcription modes 3, scene lenses 3,
 * credits per image 5, approval steps 4. None is a count this app can stand
 * behind (Video transcription takes an uploaded video or a YouTube link;
 * Scene Studio's views are not three lenses; images are counted per plan, not
 * priced in credits; no approval chain has four fixed steps), so the row is
 * not drawn. "16 ideas" is the list's own length.
 */
import type { Metadata } from 'next';
import { Fragment } from 'react';

import { AboutFrame } from '../../../components/about/AboutFrame';
import { CmsPageView } from '../../../components/site/CmsPageView';
import { readSitePage } from '../../../lib/site-server';
import { IdeaMap } from '../../../components/about/IdeaMap';
import { IdeasBanner } from '../../../components/about/IdeasBanner';
import { InnovationViz } from '../../../components/about/InnovationViz';
import { ABOUT_COLOUR, INNOVATION_FLOW, INNOVATIONS } from '../../../lib/about';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Innovations · About us · CostumeAI Studio' };

export default async function Innovations(): Promise<React.ReactElement> {
  /* Sir's CMS: once an admin publishes "Innovations" (/innovations), that is what visitors see here; this page is the fallback. */
  const cms = await readSitePage('innovations');
  if (cms.state === 'ok') return <AboutFrame current="inn" title="Innovations"><CmsPageView page={cms.page} /></AboutFrame>;
  return (
    <AboutFrame current="inn" title="Innovations">
      <IdeaMap />
      {/* His 7 December "16 ideas" banner, where his hero was: it carries the page's heading. */}
      <IdeasBanner heading="h1" />
      {INNOVATIONS.map((f, i) => (
        <section key={f.id} className="sv-in-row" id={`in-${f.id}`} data-testid="about-innovation" data-idea={f.id}
          style={{ '--sv-c': f.colour, ...(i % 2 === 1 ? { background: ABOUT_COLOUR.cream } : {}) } as React.CSSProperties}>
          <div className="sv-tx sv-rv">
            <span className="sv-in-tag">{f.no} · {f.title}</span>
            <h2>{f.lead}</h2>
            <ul className="sv-ab-b" style={{ '--sv-c': f.colour } as React.CSSProperties}>{f.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
          </div>
          <div className="sv-viz sv-rv sv-d1" data-viz={f.id}><InnovationViz id={f.id} /></div>
        </section>
      ))}
      <section className="sv-in-close">
        <div className="sv-ab-ey sv-rv">Put together</div>
        <h2 className="sv-rv sv-d1">One workspace. <em>Every step</em> connected.</h2>
        <div className="sv-in-flow sv-rv sv-d2">
          {INNOVATION_FLOW.map((t, i) => (
            <Fragment key={t}>{i > 0 ? <i>→</i> : null}<span style={{ '--sv-i': i } as React.CSSProperties}>{t}</span></Fragment>
          ))}
        </div>
      </section>
    </AboutFrame>
  );
}
