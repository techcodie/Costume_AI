'use client';

/**
 * ON A PHONE THE CHAT CORNER'S ROUND BUTTON STEPS ASIDE WHILE THE PAGE IS READ DOWNWARDS.
 *
 * His launcher floats at the bottom right of every page. On a 390px phone it stood over the page's own controls —
 * "Check continuity" in Scene Studio, the Families link on Sizes & Measurements — and a person scrolling to reach
 * one found the button over it. The page already keeps room under its last row (app/studio-app.css), so nothing is
 * under it for good; this makes sure nothing is under it while a person is reading either.
 *
 * While the page scrolls down, `data-chat-aside` is set on <html> and the launcher slides off the right edge (the
 * stylesheet does it, phones only, and not at all under reduced motion — there it fades). It comes back as soon as
 * the page scrolls up, reaches its top or its foot, or the launcher has keyboard focus: always one small upward
 * swipe away. An open chat window is never moved.
 *
 * Only its position: the chat itself, its words and its window, are StudioChat's.
 */
import { useEffect } from 'react';

const ASIDE = 'chatAside';

export function ChatCornerAside(): null {
  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let frame = 0;
    const settle = (): void => {
      frame = 0;
      const y = window.scrollY;
      const atFoot = y + window.innerHeight >= root.scrollHeight - 8;
      if (y <= 8 || atFoot || y < last - 4) delete root.dataset[ASIDE];
      else if (y > last + 4) root.dataset[ASIDE] = 'true';
      last = y;
    };
    const onScroll = (): void => { if (frame === 0) frame = requestAnimationFrame(settle); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
      delete root.dataset[ASIDE];
    };
  }, []);
  return null;
}
