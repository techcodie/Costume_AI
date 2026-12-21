'use client';

/**
 * HIS MENU ROW SAYS WHEN IT HAS MORE THAN THE WINDOW SHOWS.
 *
 * Below about 1280px his nine entries are wider than the window and the row scrolls sideways (app/studio-app.css).
 * On a phone it simply stopped at the glass mid-word ("FREELANCE GI…"), which reads as a broken layout rather than
 * as "there is more" — a fade alone was too faint to say it. So the row says which ways it can scroll, on its own
 * element (`data-more`: none, start, end or both), and a round arrow is drawn at each edge that has more, over a
 * fade. Pressing one scrolls the row by most of its width. The arrows are for a pointer only: every entry is a link a
 * keyboard reaches with Tab, and the browser scrolls the row to it, so to a keyboard or a screen reader the arrows
 * would be two more stops that do nothing an entry does not.
 *
 * Mounted inside the row's <nav>; it finds the scrolling element beside it, so the shell needs no ref for it.
 */
import { useEffect, useRef, useState } from 'react';

type More = 'none' | 'start' | 'end' | 'both';

function moreOf(el: HTMLElement): More {
  const left = el.scrollLeft > 2;
  const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  return left && right ? 'both' : left ? 'start' : right ? 'end' : 'none';
}

export function MenuRowMore(): React.ReactElement {
  const here = useRef<HTMLSpanElement>(null);
  const [more, setMore] = useState<More>('none');

  useEffect(() => {
    const nav = here.current?.closest('nav');
    const row = nav?.querySelector<HTMLElement>('.sv-cl') ?? null;
    if (nav === null || nav === undefined || row === null) return undefined;
    let frame = 0;
    const read = (): void => {
      frame = 0;
      const now = moreOf(row);
      nav.dataset['more'] = now;
      setMore(now);
    };
    const soon = (): void => { if (frame === 0) frame = requestAnimationFrame(read); };
    read();
    row.addEventListener('scroll', soon, { passive: true });
    const sized = new ResizeObserver(soon);
    sized.observe(row);
    const first = row.firstElementChild;
    if (first !== null) sized.observe(first);
    return () => {
      row.removeEventListener('scroll', soon);
      sized.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      delete nav.dataset['more'];
    };
  }, []);

  const scroll = (way: 1 | -1): void => {
    const row = here.current?.closest('nav')?.querySelector<HTMLElement>('.sv-cl') ?? null;
    if (row === null) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({ left: way * Math.max(120, row.clientWidth * 0.7), behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <span ref={here} className="sv-mrow-more" data-testid="menubar-more" data-more={more}>
      <button type="button" className="sv-mrow-go is-start" tabIndex={-1} aria-hidden="true"
        hidden={more !== 'start' && more !== 'both'} onClick={() => scroll(-1)} data-testid="menubar-more-start">‹</button>
      <button type="button" className="sv-mrow-go is-end" tabIndex={-1} aria-hidden="true"
        hidden={more !== 'end' && more !== 'both'} onClick={() => scroll(1)} data-testid="menubar-more-end">›</button>
    </span>
  );
}
