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
      // Wholly off-screen, or showing under 4px at the edge (a slider's next slide), is not content cut off.
      if (r.width === 0 || r.height === 0 || r.right <= edge + 1 || r.left >= edge - 4 || r.right <= 0) continue;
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
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${name(el)} +${Math.round(r.right - edge)}px at y=${Math.round(r.top + window.scrollY)}`;
      });
  }, within);
}

/**
 * THE SAME READ, WITH DECORATION EXCUSED AND COUNTED. Art that bleeds past the window's edge on purpose (the sky's
 * clouds, a sign-in page's backdrop picture) is not content cut off: it carries nothing a reader needs. Decoration
 * here is what the page itself declares as such: an element inside `aria-hidden="true"`, or a picture with an empty
 * `alt` (or role presentation or none). Slides past the edge of a carousel or a ticker the page marks as one
 * (`aria-roledescription="carousel"`, `role="marquee"`) are excused under `carousel`. Anything else that crosses the
 * edge is still a finding. The excused count is
 * returned, so an excuse that starts swallowing real breaks shows up as a number (tests/no-break-verdict.ts
 * CUT_EXCUSES). Only the no-break sweep uses it; every other caller of cutOffAtRight keeps the strict read.
 */
export async function cutOffAtRightExcusingDecoration(page: Page, within = 'body'): Promise<{ lines: string[]; decoration: number; carousel: number }> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (root === null) return { lines: [`${selector} is not on the page`], decoration: 0, carousel: 0 };
    const edge = document.documentElement.clientWidth;
    const exempt = (el: Element): boolean => {
      for (let p: Element | null = el; p !== null; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.position === 'fixed') return true;
        if (p !== el && (s.overflowX === 'auto' || s.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const carousel = (el: Element): boolean => el.closest('[aria-roledescription="carousel"], [role="marquee"]') !== null;
    const decorative = (el: Element): boolean => {
      if (el.closest('[aria-hidden="true"]') !== null) return true;
      const role = el.getAttribute('role');
      return el.tagName === 'IMG' && (el.getAttribute('alt') === '' || role === 'presentation' || role === 'none');
    };
    const over = new Set<Element>();
    let decoration = 0;
    let slides = 0;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right <= edge + 1 || r.left >= edge - 4 || r.right <= 0) continue;
      if (getComputedStyle(el).visibility === 'hidden' || exempt(el)) continue;
      if (decorative(el)) { decoration += 1; continue; }
      if (carousel(el)) { slides += 1; continue; }
      over.add(el);
    }
    const name = (el: Element): string => {
      const id = el.getAttribute('data-testid');
      const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => c !== '').slice(0, 3).join('.');
      return `${el.tagName.toLowerCase()}${id === null ? '' : `[${id}]`}${cls === '' ? '' : `.${cls}`}`;
    };
    const lines = [...over]
      .filter((el) => el.parentElement === null || !over.has(el.parentElement))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${name(el)} +${Math.round(r.right - edge)}px at y=${Math.round(r.top + window.scrollY)}`;
      });
    return { lines, decoration, carousel: slides };
  }, within);
}

/**
 * WHAT A PHONE SQUEEZES: text that has room for a word or two a line. His
 * layouts drawn for a 1500px stage keep their six columns at 390px, where a
 * sentence stands in a column 55px wide, a few letters a line: nothing is cut
 * off, so `cutOffAtRight` cannot see it, and nobody can read it either.
 *
 * Named: an element whose own text runs to 12 characters or more, laid out
 * under 64px wide and four lines tall or more, unless it is fixed to the window.
 * Squeezed inside a sideways scroller is still squeezed, so that is not exempt.
 * The same one-shot read as above: wait for the content first.
 */
export async function squeezedText(page: Page, within = 'body'): Promise<string[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (root === null) return [`${selector} is not on the page`];
    const fixed = (el: Element): boolean => {
      for (let p: Element | null = el; p !== null; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return true;
      return false;
    };
    const out: string[] = [];
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => (n.textContent ?? '').trim()).join(' ');
      if (own.length < 12) continue;
      // What a closed <details> holds is not on screen, wherever the browser lays it out.
      if (el.closest('details:not([open])') !== null && el.closest('summary') === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.width >= 64) continue;
      const st = getComputedStyle(el);
      const line = Number.parseFloat(st.lineHeight) || Number.parseFloat(st.fontSize) * 1.3;
      if (r.height / line < 4 || st.visibility === 'hidden' || fixed(el)) continue;
      const id = el.getAttribute('data-testid');
      out.push(`${el.tagName.toLowerCase()}${id === null ? '' : `[${id}]`} "${own.slice(0, 24)}" ${Math.round(r.width)}px wide at y=${Math.round(r.top + window.scrollY)}`);
    }
    return out;
  }, within);
}

/**
 * The rules `clippedText` knows how to apply, by name. tests/no-break-verdict.ts CLIP_EXCUSES gives the reason for
 * each, and the unit test holds the two lists equal: a rule with no reason, or a reason with no rule, fails.
 */
export const CLIP_RULES_IMPLEMENTED = ['ellipsis-with-title', 'visually-hidden', 'aria-hidden', 'carousel', 'native-control', 'frame-root'] as const;

export interface Clipped {
  /** Elements with text of their own that were on the page and measured. Zero means nothing was looked at. */
  examined: number;
  findings: { element: string; detail: string }[];
  /** How many times each rule excused something, so an excuse that starts hiding real breaks shows as a number. */
  excused: Record<string, number>;
}

/**
 * WHAT A BOX CUTS OFF INSIDE THE PAGE: text that runs past the side of an element that hides its overflow.
 *
 * `cutOffAtRight` asks where elements end against the WINDOW. A card with `overflow: hidden` that cuts its own
 * title in half ends inside the window, so it never sees that; nor can the page's scroll width, which a clipped
 * box does not grow. His frame's root clips sideways too (`.sv-root`, studio-app.css), so on every framed page the
 * document-level checks cannot fail at all.
 *
 * Named: each element whose computed overflow-x is hidden or clip, whose content is wider than it (by more than
 * 2px), and which holds a text node that ends more than 2px past its right edge or starts more than 2px before its
 * left — once per element, with how many of its texts are cut and by how much at worst. Also named: text that
 * starts left of the window while part of it is on screen. Left out: anything inside a box that scrolls sideways
 * (the text can be reached), a box folded to nothing (a closed side menu is hidden, not cut), and whatever the
 * rules handed in excuse — only those, each counted.
 *
 * The same one-shot read as above: wait for the content first.
 */
export async function clippedText(page: Page, within = 'body', rules: readonly string[] = CLIP_RULES_IMPLEMENTED): Promise<Clipped> {
  return page.evaluate(({ selector, on }) => {
    const root = document.querySelector(selector);
    if (root === null) return { examined: 0, findings: [{ element: selector, detail: 'is not on the page' }], excused: {} };
    const rulesOn = new Set(on);
    const excused: Record<string, number> = {};
    const excuse = (rule: string): boolean => {
      if (!rulesOn.has(rule)) return false;
      excused[rule] = (excused[rule] ?? 0) + 1;
      return true;
    };
    const name = (el: Element): string => {
      const id = el.getAttribute('data-testid');
      const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => c !== '').slice(0, 3).join('.');
      return `${el.tagName.toLowerCase()}${id === null ? '' : `[${id}]`}${cls === '' ? '' : `.${cls}`}`;
    };
    const textOf = (n: Node): string => (n.textContent ?? '').replace(/\s+/g, ' ').trim();
    /* Between a text and the box that clips it (exclusive): a box that scrolls sideways, or is fixed, keeps it reachable. */
    const reachable = (from: Element | null, upTo: Element | null): boolean => {
      for (let p = from; p !== null && p !== upTo; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.position === 'fixed') return true;
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const visuallyHidden = (from: Element | null): boolean => {
      for (let p = from; p !== null; p = p.parentElement) {
        const s = getComputedStyle(p);
        const r = p.getBoundingClientRect();
        // A `display: contents` wrapper has no box of its own (0×0) and hides nothing; it is not a 1px hiding box.
        if (s.display !== 'contents' && r.width <= 1 && r.height <= 1) return true;
        if (s.position === 'absolute' && s.clip !== 'auto' && s.clip !== '') return true;
        if (/inset\(50%/.test(s.clipPath)) return true;
      }
      return false;
    };
    const excusedText = (text: Text, box: Element): boolean => {
      const parent = text.parentElement;
      if (parent?.closest('input, textarea, select') != null && excuse('native-control')) return true;
      if (parent?.closest('[aria-hidden="true"]') != null && excuse('aria-hidden')) return true;
      // A carousel or a ticker shows one part at a time and hides the rest on purpose; the page says which it is.
      if (parent?.closest('[aria-roledescription="carousel"], [role="marquee"]') != null && excuse('carousel')) return true;
      if (visuallyHidden(parent) && excuse('visually-hidden')) return true;
      for (let p: Element | null = parent; p !== null; p = p === box ? null : p.parentElement) {
        const title = (p.getAttribute('title') ?? '').replace(/\s+/g, ' ').trim();
        if (getComputedStyle(p).textOverflow === 'ellipsis' && title !== '' && title.includes(textOf(text).slice(0, 12))) {
          if (excuse('ellipsis-with-title')) return true;
        }
      }
      return false;
    };
    const textsUnder = (el: Element): Text[] => {
      const out: Text[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) if (textOf(n) !== '') out.push(n as Text);
      return out;
    };
    const rectOf = (t: Text): DOMRect | null => {
      const range = document.createRange();
      range.selectNodeContents(t);
      const r = range.getBoundingClientRect();
      return r.width === 0 && r.height === 0 ? null : r;
    };

    const findings: { element: string; detail: string }[] = [];
    let examined = 0;
    const all = Array.from(root.querySelectorAll('*'));
    for (const el of all) {
      const own = Array.from(el.childNodes).filter((n): n is Text => n.nodeType === Node.TEXT_NODE && textOf(n) !== '');
      if (own.length === 0) continue;
      const st = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || st.visibility === 'hidden') continue;
      examined += 1;
      // Text starting left of the window while some of it is on screen: its start cannot be read or scrolled to.
      for (const t of own) {
        const r = rectOf(t);
        if (r === null || r.left >= -2 || r.right <= 0 || reachable(el, null) || excusedText(t, el)) continue;
        findings.push({ element: name(el), detail: `"${textOf(t).slice(0, 32)}" starts ${Math.round(-r.left)}px left of the window` });
      }
    }
    for (const box of all) {
      const st = getComputedStyle(box);
      if (st.overflowX !== 'hidden' && st.overflowX !== 'clip') continue;
      if (box.scrollWidth <= box.clientWidth + 2) continue;
      // Folded to nothing (a closed side menu, a collapsed panel): hidden on purpose, not cut.
      if (box.clientWidth < 2 || box.clientHeight < 2 || st.visibility === 'hidden') continue;
      if (box.matches('.sv-root') && excuse('frame-root')) continue;
      const r = box.getBoundingClientRect();
      const left = r.left + box.clientLeft;
      const right = left + box.clientWidth;
      let cut = 0;
      let worst = 0;
      let first = '';
      for (const t of textsUnder(box)) {
        const tr = rectOf(t);
        if (tr === null) continue;
        const past = Math.max(tr.right - right, left - tr.left);
        if (past <= 2 || reachable(t.parentElement, box) || excusedText(t, box)) continue;
        cut += 1;
        if (past > worst) { worst = past; first = `${textOf(t).slice(0, 32)}" in ${t.parentElement === null ? '?' : name(t.parentElement)}`; }
      }
      if (cut > 0) findings.push({ element: name(box), detail: `cuts ${cut} text${cut === 1 ? '' : 's'}, at worst ${Math.round(worst)}px: "${first}` });
    }
    return { examined, findings, excused };
  }, { selector: within, on: [...rules] });
}
