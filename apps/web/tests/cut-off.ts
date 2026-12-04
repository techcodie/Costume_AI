/**
 * WHAT A PHONE CANNOT SEE: the elements that reach past the right edge of the
 * window.
 *
 * `scrollWidth - clientWidth` catches only content that makes the PAGE scroll
 * sideways. Content cut off by an ancestor's `overflow: hidden` does not, and it
 * is just as gone: a production's page passed that check at 390px while its last
 * figure and half of its character cards were cut off (4 December 2026). So this
 * asks every element where it ends.
 *
 * Left out, because they are meant to be where they are: anything inside a box
 * that scrolls sideways itself (a row of tabs), anything fixed to the window or
 * inside something that is (the assistant's button, a folded side menu), and
 * anything wholly off-screen. Only the outermost element of each overflow is
 * named, with how far past the edge it reaches.
 *
 * A ONE-SHOT READ: wait for the content to be on the page before asking, or an
 * empty page answers "nothing is cut off" (CLAUDE.md). Callers poll it.
 */
import type { Page } from '@playwright/test';

export async function cutOffAtRight(page: Page, within = 'body'): Promise<string[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (root === null) return [`${selector} is not on the page`];
    const edge = document.documentElement.clientWidth;
    const exempt = (el: Element): boolean => {
      for (let p: Element | null = el; p !== null; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.position === 'fixed') return true;
        if (p !== el && (s.overflowX === 'auto' || s.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const over = new Set<Element>();
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right <= edge + 1 || r.left >= edge - 1 || r.right <= 0) continue;
      if (getComputedStyle(el).visibility === 'hidden' || exempt(el)) continue;
      over.add(el);
    }
    const name = (el: Element): string => {
      const id = el.getAttribute('data-testid');
      const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => c !== '').slice(0, 3).join('.');
      return `${el.tagName.toLowerCase()}${id === null ? '' : `[${id}]`}${cls === '' ? '' : `.${cls}`}`;
    };
    return [...over]
      .filter((el) => el.parentElement === null || !over.has(el.parentElement))
      .map((el) => `${name(el)} +${Math.round(el.getBoundingClientRect().right - edge)}px`);
  }, within);
}
