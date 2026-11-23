/**
 * A WORD OF JARGON, UNDERLINED AND EXPLAINED.
 *
 * Dotted underline; the definition appears on hover AND on keyboard focus, and
 * is the element's accessible description, so a screen reader hears what a
 * mouse user sees. The definition is `lib/glossary.ts`'s, by key — the same
 * words the Help panel and the Students glossary print.
 *
 * Renders its children unchanged if the key is unknown: a missing definition
 * must not turn into an empty tooltip that looks like a broken one.
 *
 * ── INSIDE THE WINDOW ──
 *
 * The definition hangs from the word's left edge, up to 280px wide, so a word
 * near a phone's right edge pushed it past the screen and the page scrolled
 * sideways while it showed (before the deploy, 23 November 2026). As it is
 * about to show (pointer in, or focus) it is measured and moved left just
 * enough to keep `EDGE` from the window's edge, never past its left one.
 * Where it fits, nothing moves: the shift is 0.
 */
'use client';

import { useId } from 'react';

import { term } from '../lib/glossary';

/** The least room, in CSS pixels, kept between a shown definition and the window's edges. */
const EDGE = 8;

function keepInside(word: HTMLElement): void {
  const tip = word.querySelector<HTMLElement>('.term__tip');
  if (tip === null) return;
  /* The tip's left is the word's first line box (an inline's containing
     block), and its layout width ignores the transform that hides it, so both
     are known before it appears. */
  const start = (word.getClientRects()[0] ?? word.getBoundingClientRect()).left;
  const over = start + tip.offsetWidth - (document.documentElement.clientWidth - EDGE);
  const shift = over > 0 ? Math.max(-over, EDGE - start) : 0;
  tip.style.setProperty('--term-shift', `${Math.round(shift)}px`);
}

export function Term({ k, children }: { k: string; children: React.ReactNode }): React.ReactElement {
  const id = useId();
  const t = term(k);
  if (t === undefined) return <>{children}</>;
  return (
    <span
      className="term"
      tabIndex={0}
      aria-describedby={id}
      data-term={t.key}
      onPointerEnter={(e) => keepInside(e.currentTarget)}
      onFocus={(e) => keepInside(e.currentTarget)}
    >
      {children}
      <span className="term__tip" role="tooltip" id={id}>{t.definition}</span>
    </span>
  );
}
