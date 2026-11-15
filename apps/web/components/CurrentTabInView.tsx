'use client';

/**
 * A tab strip that scrolls sideways — the Tailor Network's nine tabs and the
 * desk's ten, at phone width — opens with its CURRENT tab in view, so the page
 * never starts with the tab it is on hidden off to the right. Moves the strip
 * only, never the page, and only when the strip actually overflows.
 */
import { useEffect } from 'react';

export function CurrentTabInView({ stripId }: { stripId: string }): null {
  useEffect(() => {
    const strip = document.getElementById(stripId);
    const tab = strip?.querySelector<HTMLElement>('[aria-current="page"]') ?? null;
    if (strip === null || tab === null || strip.scrollWidth <= strip.clientWidth) return;
    const offset = tab.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollLeft += offset - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [stripId]);
  return null;
}
