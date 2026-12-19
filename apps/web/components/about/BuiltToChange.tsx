'use client';
/**
 * "HOW THE 16 IDEAS CONNECT — One script in, one connected studio out" (his
 * 7 December `QB`, at the top of Innovations): his words, his Consult us
 * pill, and his carousel beside them.
 *
 * His carousel was "what working teams say": quotations credited to job
 * titles. Nobody said them, and on a public page a quotation credited to a
 * role reads as a real testimonial, so each card is what the studio is built
 * to change, in our words — no quotation marks, no credit — and names the
 * part of the studio it is about where his credit was (lib/about.ts CHANGES).
 * It moves on every 5.2 seconds while on screen and not pointed at; not
 * under less motion.
 */
import { useEffect, useRef, useState } from 'react';

import { CHANGES, CHANGES_LEAD, CHANGES_NOTE, IDEA_MAP } from '../../lib/about';
import { W } from '../site/Words';
import { PillLink } from './PillLink';

const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function ChangeCarousel(): React.ReactElement {
  const [k, setK] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const n = CHANGES.length;
  const show = (j: number): void => setK(((j % n) + n) % n);
  useEffect(() => {
    const el = box.current;
    if (el === null || still()) return;
    let seen = false;
    const io = new IntersectionObserver((es) => es.forEach((e) => { seen = e.isIntersecting; }), { threshold: 0.2 });
    io.observe(el);
    const t = window.setInterval(() => { if (seen && !held.current && !document.hidden) setK((x) => (x + 1) % n); }, 5200);
    return () => { window.clearInterval(t); io.disconnect(); };
  }, [n]);
  return (
    <div ref={box} className="sv-qbn-c" data-testid="about-changes" data-index={k}
      onPointerEnter={() => { held.current = true; }} onPointerLeave={() => { held.current = false; }}>
      <div className="sv-qbn-vp">
        <div className="sv-qbn-tr" style={{ transform: `translateX(-${k * 100}%)` }}>
          {CHANGES.map((c, i) => (
            <div key={c.id} className="sv-qbn-q" aria-hidden={i !== k} data-testid="about-change" data-change={c.id}>
              <p className="sv-qbn-say"><W s="inn.change">{c.text}</W></p>
              <footer><b style={{ background: c.colour }}>{c.area.charAt(0)}</b><W s="inn.change">{c.area}</W></footer>
            </div>
          ))}
        </div>
      </div>
      <div className="sv-qbn-ct">
        <div className="sv-qbn-d" aria-hidden="true">{CHANGES.map((c, i) => <i key={c.id} className={i === k ? 'sv-on' : undefined} />)}</div>
        <button data-w-view type="button" aria-label="Previous" onClick={() => show(k - 1)} data-testid="about-changes-prev">‹</button>
        <button data-w-view type="button" aria-label="Next" onClick={() => show(k + 1)} data-testid="about-changes-next">›</button>
      </div>
      <div className="sv-qbn-n"><W s="inn.change">{CHANGES_NOTE}</W></div>
    </div>
  );
}

export function BuiltToChange(): React.ReactElement {
  return (
    <section className="sv-qbn-w" id="ab-inn" data-testid="about-built-to-change">
      <div className="sv-qbn">
        <div>
          <div className="sv-ab-ey"><W s="inn.top">How the</W> {IDEA_MAP.length} <W s="inn.top">ideas connect</W></div>
          <h2><W s="inn.top">One script in,</W> <em><W s="inn.top">one connected studio</W></em> <W s="inn.top">out</W></h2>
          <p className="sv-ql"><W s="inn.top">{CHANGES_LEAD}</W></p>
          <PillLink href="/consult/ask" gold testId="about-inn-consult"><W s="inn.top">Consult us</W></PillLink>
        </div>
        <ChangeCarousel />
      </div>
    </section>
  );
}
