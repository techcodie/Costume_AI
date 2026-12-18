'use client';
/**
 * THE TEACHER'S FAQ (his `__FAQ`): six theme cards; "Read more" opens one in
 * place with its questions, one answer open at a time; "✕ Collapse" or
 * Escape closes it. "Ask Costume AI" opens the assistant in the corner
 * (/ask when there is none — signed out), "Schedule a call" Customer care.
 *
 * Answers are lib/about.ts's: his where they are true of this app, and the
 * one that quotes a phone number reads the care phone the page was given.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { FAQ, getInTouch } from '../../lib/about';
import { FAQ_GLYPHS } from '../../lib/about-globe';
import { W, useWord } from '../site/Words';
import { SvgNodes } from './SvgNodes';

function FaqGlyph({ i, colour }: { i: number; colour: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke={colour} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <SvgNodes nodes={FAQ_GLYPHS[i % FAQ_GLYPHS.length] ?? []} />
    </svg>
  );
}

/** "Read more", named for the theme it opens: the theme's saved title, as its card shows it. */
function ReadMore({ title, count, onOpen }: { title: string; count: number; onOpen: () => void }): React.ReactElement {
  const named = useWord('us.faq', title);
  return (
    <button data-w-view type="button" className="sv-fq-rm" onClick={onOpen} aria-label={`Read more about ${named}`} data-testid="about-faq-open">
      <b>+</b> Read more <em>{count} question{count === 1 ? '' : 's'}</em>
    </button>
  );
}

export function FaqCards({ phone }: { phone: string | null }): React.ReactElement {
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [openQ, setOpenQ] = useState(0);
  useEffect(() => {
    if (openCard === null) return;
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpenCard(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [openCard]);
  const ask = (): void => {
    const corner = document.querySelector<HTMLButtonElement>('[data-testid="ai-helper-toggle"]');
    if (corner !== null) corner.click(); else window.location.assign('/ask');
  };
  return (
    <section id="faq" className={`sv-fq${openCard === null ? '' : ' sv-fq-open'}`} data-testid="about-faq">
      <div className="sv-ab-ey sv-rv"><W s="us.faq">FAQ</W></div>
      <h2 className="sv-rv sv-d1"><W s="us.faq">Everything you wanted</W><br /><W s="us.faq">to</W> <em><W s="us.faq">ask</W></em> <W s="us.faq">about us</W></h2>
      <p className="sv-ab-lead sv-rv sv-d2"><W s="us.faq">Plans, closets and teams. Pick a theme to read the answers here, or ask the assistant directly.</W></p>
      <div className="sv-fq-g sv-rv sv-d3">
        {FAQ.map((t, i) => (
          <article key={t.title} className={`sv-fq-c${openCard === i ? ' sv-sel' : ''}`} style={{ '--sv-c': t.colour } as React.CSSProperties}
            data-testid="about-faq-card" data-theme={t.title} data-open={openCard === i}>
            <span className="sv-fq-ic"><FaqGlyph i={i} colour={t.colour} /></span>
            <h3><W s="us.faq">{t.title}</W></h3>
            <p><W s="us.faq">{t.lead}</W></p>
            <ReadMore title={t.title} count={t.questions.length} onOpen={() => { setOpenCard(i); setOpenQ(0); }} />
            <div className="sv-fq-x">
              <div className="sv-fq-xh">
                <span className="sv-fq-ic"><FaqGlyph i={i} colour={t.colour} /></span>
                <div><h3><W s="us.faq">{t.title}</W></h3><small>{t.questions.length} QUESTION{t.questions.length === 1 ? '' : 'S'}</small></div>
                <button data-w-view type="button" className="sv-fq-cl" onClick={() => setOpenCard(null)} aria-label="Collapse" data-testid="about-faq-close">✕ Collapse</button>
              </div>
              <div className="sv-fq-ql">
                {t.questions.map((q, k) => (
                  <div key={q.q} className={`sv-fq-q${openCard === i && openQ === k ? ' sv-on' : ''}`} data-testid="about-faq-question" data-q={q.q} data-open={openCard === i && openQ === k}>
                    <button data-w-view type="button" aria-expanded={openCard === i && openQ === k} onClick={() => setOpenQ(openQ === k ? -1 : k)}><span><W s="us.faq.q">{q.q}</W></span><i>+</i></button>
                    <div className="sv-fq-a"><p data-testid="about-faq-answer">{q.phone === true ? getInTouch(phone) : <W s="us.faq.a">{q.a}</W>}</p></div>
                  </div>
                ))}
              </div>
              <div className="sv-fq-ft">
                <span><W s="us.faq">Still curious?</W></span>
                <button type="button" className="sv-fq-b sv-g" onClick={ask}><W s="us.faq">Ask Costume AI</W></button>
                <Link className="sv-fq-b sv-a" href="/care?call=1#call"><W s="us.faq">Schedule a call</W></Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
