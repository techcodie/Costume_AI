/**
 * WHAT THE TOP OF A PAGE SAYS, READ FROM THE PAGE (page-tops.spec.ts).
 *
 * One read of the parts a person meets before a page's content: the breadcrumb, the head line, the first heading in
 * <main>, and the rows of tabs above the fold — with where each sits, so a run can also say where the content starts.
 * The decision about what counts as a repeat is not made here: it is lib/page-names.ts `repeatedNames`, which is pure
 * and unit-tested (unit/page-names.test.ts). This file only reads.
 *
 * ── WHAT IS A TAB ROW ──
 *
 * The app draws tab rows four ways: `role="tablist"`, a <nav> of links with one `aria-current`, his `*-tabs` bars of
 * buttons with an `sv-on`, and the shared SectionTabs (`.ptabs`). A row is any of those holding at least one tab, and
 * the selected tab is read from `aria-selected`, `aria-current`, `aria-pressed`, or one of the selected classes his
 * and the app's bars use. A row nested inside another row is read once, as the inner one.
 *
 * ── WHAT IS LEFT OUT, AND WHY ──
 *
 * The frame's own parts are not the page's top: the side menu, the bar, the banners (verify, plan, demo,
 * announcement, dev), the guide (closed unless opened, and a guide titled with the page's name is the point of it),
 * the chat corner, the Scripts tab, dialogs, and anything not drawn (no box, `visibility: hidden`, or the
 * visually-hidden pattern). Only what sits above the fold is read: the top of a page is what a person sees first.
 */
import type { Page } from '@playwright/test';

export interface TopCrumb { text: string; production: boolean; current: boolean }
export interface TopHeading { tag: string; text: string; top: number; bottom: number; testid: string | null }
export interface TopTabRow { tabs: string[]; selected: string | null; top: number; bottom: number; how: string; label: string | null }
export interface TopMark { testid: string; top: number; text: string }

export interface TopRead {
  /** The breadcrumb, Back left out; the production's own crumb is flagged. */
  crumbs: TopCrumb[];
  /** The shell's head line, where the page has one (`.pageshell__svhead`). */
  strip: { title: string; purpose: string; note: string; top: number; bottom: number } | null;
  /** Every drawn <h1> in <main>, in document order. */
  h1s: { text: string; top: number; inStrip: boolean }[];
  /** The page's one title: the head line's <h1>, else the first drawn <h1> in <main>. */
  title: string | null;
  /** The first heading in <main> after the title, outside the frame's parts, above the fold. */
  heading: string | null;
  /** Headings in <main> outside the frame's parts and the head line, above the fold, in document order. */
  headings: TopHeading[];
  /** Tab rows in <main> outside the frame's parts, above the fold, in document order. */
  tabRows: TopTabRow[];
  /** The bottom of the frame's top parts in <main>: banners, crumbs, head line. */
  shellBottom: number;
  /** Elements with a test id in <main>, outside the frame's parts, within the first 1300px: the before/after marks. */
  marks: TopMark[];
  viewport: { width: number; height: number };
}

/** The read itself. A one-shot DOM read: call it only after the page has settled (page-tops.spec.ts `settle`). */
export function readTop(page: Page): Promise<TopRead> {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    const main = document.querySelector('main#main') ?? document.querySelector('main');
    const FRAME = [
      '[data-testid="breadcrumbs"]', '.pageshell__svhead', '.pageshell__notices', '[data-testid="dev-banner"]',
      '[data-testid="announcements"]', '[data-testid="verify-banner"]', '[data-testid="plan-banner"]',
      '[data-testid="demo-banner"]', '[data-testid="section-guide"]', '[data-testid="ctxbar"]', '[data-testid="next-step"]',
      '[data-testid="sidebar"]', '[role="dialog"]', 'dialog', '[data-testid="script-viewer"]', '.pageshell__skip',
      /* A document drawn as it prints (a proposal's cover names its production): its headings are the paper's, not the
         page's top, and leaving them out of the paper would change what is printed. */
      '[data-printed-document]',
    ].join(',');
    const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
    const drawn = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let at: Element | null = el; at !== null; at = at.parentElement) {
        const cs = getComputedStyle(at);
        if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
        if (cs.position === 'absolute' && cs.clip === 'rect(0px, 0px, 0px, 0px)') return false;
      }
      return true;
    };
    const top = (el: Element): number => Math.round(el.getBoundingClientRect().top + window.scrollY);
    const bottom = (el: Element): number => Math.round(el.getBoundingClientRect().bottom + window.scrollY);
    const inFrame = (el: Element): boolean => el.closest(FRAME) !== null;
    /* The text a person reads: what is drawn, with what is hidden from sight left out. */
    const said = (el: Element): string => {
      const parts: string[] = [];
      const walk = (n: Node): void => {
        if (n.nodeType === Node.TEXT_NODE) { parts.push(n.textContent ?? ''); return; }
        if (!(n instanceof Element)) return;
        if (!drawn(n) && n !== el) return;
        if (n.tagName === 'svg' || n.tagName === 'STYLE' || n.tagName === 'SCRIPT') return;
        if (n.tagName === 'SELECT') {
          const s = n as HTMLSelectElement;
          parts.push(` ${s.selectedOptions[0]?.textContent ?? ''} `);
          return;
        }
        n.childNodes.forEach(walk);
        if (getComputedStyle(n).display !== 'inline') parts.push(' ');
      };
      walk(el);
      return clean(parts.join(''));
    };

    const crumbNav = document.querySelector('[data-testid="breadcrumbs"]');
    const crumbs = crumbNav === null || !drawn(crumbNav) ? [] : Array.from(crumbNav.querySelectorAll('ol > li'))
      .filter(drawn)
      .map((li) => ({
        text: said(li),
        production: li.matches('[data-testid="sidebar-production"]'),
        current: li.querySelector('[aria-current="page"]') !== null,
      }));

    const stripEl = main?.querySelector('.pageshell__svhead') ?? null;
    const strip = stripEl === null || !drawn(stripEl) ? null : {
      title: said(stripEl.querySelector('h1') ?? stripEl),
      purpose: said(stripEl.querySelector('[data-testid="page-purpose"]') ?? document.createElement('span')),
      note: said(stripEl.querySelector('.page-head__crumb') ?? document.createElement('span')),
      top: top(stripEl),
      bottom: bottom(stripEl),
    };

    const h1s = main === null ? [] : Array.from(main.querySelectorAll('h1')).filter(drawn)
      .map((h) => ({ text: said(h), top: top(h), inStrip: h.closest('.pageshell__svhead') !== null }));

    const headingEls = main === null ? [] : Array.from(main.querySelectorAll('h1, h2, h3, [role="heading"]'))
      .filter((h) => !inFrame(h) && drawn(h) && top(h) < vh);
    const headings = headingEls
      .map((h) => ({ tag: h.tagName.toLowerCase(), text: said(h), top: top(h), bottom: bottom(h), testid: h.getAttribute('data-testid') }));
    const titleEl = (stripEl === null ? null : stripEl.querySelector('h1'))
      ?? (main === null ? null : Array.from(main.querySelectorAll('h1')).find((h) => drawn(h) && !inFrame(h)) ?? null);
    /* After the title in document order: a heading above it (a hero's eyebrow) is not "the first heading under it". */
    const headingEl = headingEls.find((h) => h !== titleEl && (titleEl === null
      || (titleEl.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)) ?? null;

    /* Tab rows: the four ways the app draws one. */
    const ROW = '[role="tablist"], nav:not([data-testid="breadcrumbs"]), .ptabs, [class*="tabs"]';
    const TAB = '[role="tab"], a, button';
    const SELECTED_CLASS = /(^|\s)(sv-on|is-on|on|is-current|current|active|is-active|selected|is-selected|sel)(\s|$)/;
    const candidates = main === null ? [] : Array.from(main.querySelectorAll(ROW)).filter((row) => {
      if (inFrame(row) || !drawn(row) || top(row) >= vh) return false;
      // A class like `ptabs__count` or `sv-tabs-wrap` is a part of a row, not a row: only a class that ENDS in "tabs".
      if (!row.matches('[role="tablist"], nav, .ptabs') && !Array.from(row.classList).some((c) => /(^|[-_])tabs$/.test(c))) return false;
      return Array.from(row.querySelectorAll(TAB)).some(drawn);
    });
    const rows = candidates.filter((row) => !candidates.some((other) => other !== row && row.contains(other)));
    const tabRows = rows.map((row) => {
      const all = Array.from(row.querySelectorAll(TAB));
      // The outermost tab element: a button inside a link is one tab, not two.
      const items = all.filter((t) => drawn(t) && !all.some((o) => o !== t && o.contains(t)));
      const chosen = items.find((t) => t.getAttribute('aria-selected') === 'true')
        ?? items.find((t) => { const c = t.getAttribute('aria-current'); return c !== null && c !== 'false'; })
        ?? items.find((t) => t.getAttribute('aria-pressed') === 'true')
        ?? items.find((t) => SELECTED_CLASS.test(t.getAttribute('class') ?? ''));
      const how = row.getAttribute('role') === 'tablist' ? 'tablist' : row.tagName === 'NAV' ? 'nav' : `class:${Array.from(row.classList).find((c) => /tabs$/.test(c)) ?? '?'}`;
      return {
        tabs: items.map(said).filter((t) => t !== ''),
        selected: chosen === undefined ? null : said(chosen),
        top: top(row),
        bottom: bottom(row),
        how,
        label: row.getAttribute('aria-label'),
      };
    });

    const frameTop = main === null ? [] : Array.from(main.querySelectorAll(
      '[data-testid="breadcrumbs"], .pageshell__svhead, .pageshell__notices, [data-testid="verify-banner"], [data-testid="announcements"], [data-testid="dev-banner"]',
    )).filter(drawn);
    const shellBottom = frameTop.reduce((m, el) => Math.max(m, bottom(el)), main === null ? 0 : top(main));

    const marks = main === null ? [] : Array.from(main.querySelectorAll('[data-testid]'))
      .filter((el) => !inFrame(el) && drawn(el) && top(el) < 1300)
      .map((el) => ({ testid: el.getAttribute('data-testid') ?? '', top: top(el), text: clean(el.textContent).slice(0, 60) }));

    return {
      crumbs, strip, h1s, title: titleEl === null ? null : said(titleEl), heading: headingEl === null ? null : said(headingEl),
      headings, tabRows, shellBottom, marks, viewport: { width: window.innerWidth, height: vh },
    };
  });
}
