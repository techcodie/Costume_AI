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
import { SvgNodes } from './SvgNodes';

function FaqGlyph({ i, colour }: { i: number; colour: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke={colour} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <SvgNodes nodes={FAQ_GLYPHS[i % FAQ_GLYPHS.length] ?? []} />
    </svg>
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
      <div className="sv-ab-ey sv-rv">FAQ</div>
      <h2 className="sv-rv sv-d1">Everything you wanted<br />to <em>ask</em> about us</h2>
      <p className="sv-ab-lead sv-rv sv-d2">Plans, closets and teams. Pick a theme to read the answers here, or ask the assistant directly.</p>
      <div className="sv-fq-g sv-rv sv-d3">
        {FAQ.map((t, i) => (
          <article key={t.title} className={`sv-fq-c${openCard === i ? ' sv-sel' : ''}`} style={{ '--sv-c': t.colour } as React.CSSProperties}
            data-testid="about-faq-card" data-theme={t.title} data-open={openCard === i}>
            <span className="sv-fq-ic"><FaqGlyph i={i} colour={t.colour} /></span>
            <h3>{t.title}</h3>
            <p>{t.lead}</p>
            <button type="button" className="sv-fq-rm" onClick={() => { setOpenCard(i); setOpenQ(0); }} aria-label={`Read more about ${t.title}`} data-testid="about-faq-open">
              <b>+</b> Read more <em>{t.questions.length} question{t.questions.length === 1 ? '' : 's'}</em>
            </button>
            <div className="sv-fq-x">
              <div className="sv-fq-xh">
                <span className="sv-fq-ic"><FaqGlyph i={i} colour={t.colour} /></span>
                <div><h3>{t.title}</h3><small>{t.questions.length} QUESTION{t.questions.length === 1 ? '' : 'S'}</small></div>
                <button type="button" className="sv-fq-cl" onClick={() => setOpenCard(null)} aria-label="Collapse" data-testid="about-faq-close">✕ Collapse</button>
              </div>
              <div className="sv-fq-ql">
                {t.questions.map((q, k) => (
                  <div key={q.q} className={`sv-fq-q${openCard === i && openQ === k ? ' sv-on' : ''}`} data-testid="about-faq-question" data-q={q.q} data-open={openCard === i && openQ === k}>
                    <button type="button" aria-expanded={openCard === i && openQ === k} onClick={() => setOpenQ(openQ === k ? -1 : k)}><span>{q.q}</span><i>+</i></button>
                    <div className="sv-fq-a"><p data-testid="about-faq-answer">{q.phone === true ? getInTouch(phone) : q.a}</p></div>
                  </div>
                ))}
              </div>
              <div className="sv-fq-ft">
                <span>Still curious?</span>
                <button type="button" className="sv-fq-b sv-g" onClick={ask}>Ask Costume AI</button>
                <Link className="sv-fq-b sv-a" href="/care?call=1#call">Schedule a call</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
