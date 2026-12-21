'use client';
/**
 * THE TEACHER'S ABOUT US, ITS SMALL MOVING PARTS (his `wire()` for the About
 * pages): sections that rise into view (`.sv-rv` gains `.sv-in`), counters
 * that count up to their figure, the rotating word, accordions, sliders with
 * arrows, dots and a pause on hover, and the sub-nav that lights the section
 * on screen. Under `prefers-reduced-motion` nothing rises, counts or turns on
 * its own: every section is shown, every counter shows its figure.
 *
 * A counter's figure is rendered by the server; the count-up only animates
 * from zero to that same figure, so the number on the page is always the one
 * the page was given.
 */
import Link from 'next/link';
import { Children, useEffect, useRef, useState } from 'react';

import { ABOUT_NAV, ABOUT_WORDS } from '../../lib/about';
import { readReturnTo } from '../VisitRecorder';

const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts an element's text up from zero to its `data-cnt`, then leaves the figure it was given. */
function countUp(el: HTMLElement): void {
  const to = Number(el.dataset['cnt'] ?? '0');
  const suffix = el.dataset['suf'] ?? '';
  const t0 = performance.now();
  const step = (t: number): void => {
    const p = Math.min(1, (t - t0) / 1300);
    el.textContent = `${Math.round(to * (1 - Math.pow(1 - p, 3)))}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The page's root: reveals `.sv-rv` blocks and starts counters and visuals (`[data-viz]` gains `.sv-go`) as they come into view. */
export function Reveal({ children, className, testId }: { children: React.ReactNode; className: string; testId: string }): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const targets = [...root.querySelectorAll<HTMLElement>('.sv-rv, [data-viz], [data-cnt]')];
    if (still() || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => { el.classList.add('sv-in', 'sv-go'); });
      return;
    }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target as HTMLElement;
      el.classList.add('sv-in', 'sv-go');
      if (el.dataset['cnt'] !== undefined && el.dataset['done'] === undefined) { el.dataset['done'] = '1'; countUp(el); }
      io.unobserve(el);
    }), { threshold: 0.18 });
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className} data-testid={testId}>{children}</div>;
}

/** "One studio for every look in films / series / ads …": the word turns every 2.2 seconds. */
export function RotatingWord(): React.ReactElement {
  const [k, setK] = useState(0);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (still()) return;
    let swap: number | undefined;
    const id = window.setInterval(() => {
      setOut(true);
      swap = window.setTimeout(() => { setK((x) => (x + 1) % ABOUT_WORDS.length); setOut(false); }, 350);
    }, 2200);
    return () => { window.clearInterval(id); if (swap !== undefined) window.clearTimeout(swap); };
  }, []);
  return <span className={`sv-w${out ? ' sv-out' : ''}`} data-word>{ABOUT_WORDS[k]}</span>;
}

/** His accordion (`.sv-ab-ac`): one open at a time; the first open to start with. */
export function Accordion({ items, testId }: {
  /** `title` is the item's identity (its key and data-title); `label`, when given, is what is drawn for it (a typed-over title). */
  items: readonly { title: string; label?: React.ReactNode; body: React.ReactNode; icon?: string; colour: string }[];
  testId: string;
}): React.ReactElement {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <>
      {items.map((x, i) => (
        <div key={x.title} className={`sv-ac${open === i ? ' sv-open' : ''}`} style={{ '--sv-c': x.colour } as React.CSSProperties}
          data-testid={testId} data-open={open === i} data-title={x.title}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            {x.icon === undefined ? null : <span className="sv-ai">{x.icon}</span>}{x.label ?? x.title}<i>+</i>
          </button>
          <div className="sv-bd"><div>{x.body}</div></div>
        </div>
      ))}
    </>
  );
}

/** His slider (`.sv-ab-sl`): arrows, dots and "01 / 04"; moves every 5.5 seconds unless pointed at, or still. */
export function Slider({ id, children, controlsStyle }: { id: string; children: React.ReactNode; controlsStyle?: React.CSSProperties }): React.ReactElement {
  const slides = Children.toArray(children);
  const n = slides.length;
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (held || n < 2 || still()) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 5500);
    return () => window.clearInterval(t);
  }, [held, n, tick]);
  const go = (k: number): void => { setI(((k % n) + n) % n); setTick((x) => x + 1); };
  return (
    <>
      <div className="sv-ab-sl" role="region" aria-roledescription="carousel" aria-label="Slides" data-testid="about-slider" data-slider={id} data-index={i}
        onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
        <div className="sv-ab-tr" style={{ transform: `translateX(${-i * 100}%)` }}>
          {slides.map((s, k) => <div key={k} className="sv-sl" aria-hidden={k !== i}>{s}</div>)}
        </div>
      </div>
      <div className="sv-ab-sc" style={controlsStyle}>
        <button type="button" aria-label="Previous" onClick={() => go(i - 1)} data-testid="about-slider-prev" data-slider={id}>←</button>
        <button type="button" aria-label="Next" onClick={() => go(i + 1)} data-testid="about-slider-next" data-slider={id}>→</button>
        <span className="sv-ab-dots">{slides.map((_, k) => <i key={k} className={k === i ? 'sv-on' : undefined} onClick={() => go(k)} aria-hidden="true" />)}</span>
        <span className="sv-pg" data-testid="about-slider-page" data-slider={id}>{String(i + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>
      </div>
    </>
  );
}

/**
 * His sticky sub-nav, as links. On the overview page the section in view is
 * lit (`aria-current`), as his scroll handler lit it; elsewhere the page's own.
 */
export function AboutNav({ current, closeTo }: { current: string; closeTo: string }): React.ReactElement {
  const [lit, setLit] = useState(current);
  /*
   * ✕ Close goes back to the page this tab was on before About (components/VisitRecorder.tsx). With none, it goes to
   * `closeTo`: a member's home, or the sign-in for a visitor. Never `/`, which for a visitor IS About, and closing
   * would open the same page again.
   */
  const [back, setBack] = useState(closeTo);
  useEffect(() => { setBack(readReturnTo() ?? closeTo); }, [closeTo]);
  /* His nav sticks to the top of his overlay; here it sticks under the frame's own sticky bars, so it measures them.
     In Live editing the page is fixed over those bars (about.css) and scrolls itself, so there are none above it. */
  useEffect(() => {
    const measure = (): void => {
      const page = document.querySelector<HTMLElement>('.sv-abp');
      const covered = page !== null && getComputedStyle(page).position === 'fixed';
      const bars = covered ? [] : [...document.querySelectorAll<HTMLElement>('.sv-root .sv-tb.sv-own, .sv-root nav.sv-mrow')]
        .filter((el) => getComputedStyle(el).position === 'sticky');
      const bottom = Math.max(0, ...bars.map((el) => el.getBoundingClientRect().bottom));
      document.documentElement.style.setProperty('--about-top', `${Math.round(bottom)}px`);
    };
    measure();
    /* The browser jumped to a linked section (/about/us#faq) while the document loaded, before the bars above were
       measured, so it used the margin without them and the section sat that far under the bars. Measured now, the same
       jump lands below them. Instant: the visitor already arrived at this section, and a slide would be a second one. */
    let linked: HTMLElement | null = null;
    try {
      const id = decodeURIComponent(window.location.hash.slice(1));
      linked = id === '' ? null : document.getElementById(id);
    } catch {
      linked = null;
    }
    if (linked !== null && linked.closest('.sv-abp') !== null) linked.scrollIntoView({ block: 'start' });
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  useEffect(() => {
    /* Only /about/us is one page of sections; Home, Innovations and Demo Studio light their own link. */
    if (current === 'home' || current === 'inn' || current === 'demo') return;
    const ids = ['who', 'team', 'vision', 'faq', 'contact'];
    const onScroll = (): void => {
      let cur = 'who';
      const line = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--about-top') || '0') + 90;
      ids.forEach((s) => { const t = document.getElementById(s); if (t !== null && t.getBoundingClientRect().top <= line) cur = s; });
      setLit(cur);
    };
    onScroll();
    /* Capture: in Live editing the page scrolls inside itself, and an element's scroll never bubbles to the window. */
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', onScroll, { capture: true });
  }, [current]);
  return (
    <nav className="sv-ab-nav" aria-label="About us" data-testid="about-nav">
      <b>About us</b>
      {ABOUT_NAV.map((x) => (
        <Link key={x.key} href={x.href} className={`sv-l${x.key === lit ? ' sv-on' : ''}`} aria-current={x.key === lit ? 'location' : undefined}
          data-testid="about-nav-link" data-section={x.key}>{x.label}</Link>
      ))}
      <Link href={back} className="sv-x sv-l" data-testid="about-close">✕ Close</Link>
    </nav>
  );
}

/** The star-cast timeline's steps light one after another (his `data-ctl`), or all at once when still. */
export function CastSteps({ steps }: { steps: readonly { id: string; b: React.ReactNode; small: React.ReactNode }[] }): React.ReactElement {
  const [k, setK] = useState(steps.length);
  useEffect(() => {
    if (still()) return;
    setK(0);
    const t = window.setInterval(() => setK((x) => (x >= steps.length ? 0 : x + 1)), 1600);
    return () => window.clearInterval(t);
  }, [steps.length]);
  return (
    <ol className="sv-cph-tl">
      {steps.map((s, i) => (
        <li key={s.id} className={i < k ? 'sv-done' : i === k ? 'sv-cur' : undefined}><i /><div><b>{s.b}</b><small>{s.small}</small></div></li>
      ))}
    </ol>
  );
}
