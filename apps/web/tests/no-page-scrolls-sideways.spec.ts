/**
 * A WIDE TABLE IS THE TABLE'S PROBLEM, NEVER THE PAGE'S.
 *
 * ── WHY THIS IS A SWEEP AND NOT A FIX ──
 *
 * `.budget__scroll` was the only horizontal scroller in the app, so seven other
 * tables had no scrolling ancestor at all. Measured on the live page before
 * fixing: /cast's three sat at 1126px inside a 1182px parent — 56px of
 * headroom — and would have pushed the whole page sideways below about 1450px.
 * The costume record's and the costume detail's had none either.
 *
 * Fixing eight tables fixes eight tables. This fails on the ninth, which is the
 * one nobody will remember, and it is the reason the rule is written as a test
 * rather than as a convention.
 *
 * ── AND IT ASSERTS THE PAGE, NOT ONLY THE WRAPPER ──
 *
 * A wrapper that exists but does not actually contain the table is a wrapper
 * that passes a structural check and fails a person. So both are checked: every
 * table has a scrolling ancestor, AND the document itself does not scroll
 * sideways.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** Every page a table can appear on. */
const PAGES = ['/costume', '/cast', '/summary', '/history', '/scene',
  '/dashboard', '/budget', '/vendors', '/moodboards', '/houses', '/settings'];

interface TableReport {
  cls: string;
  width: number;
  parentWidth: number | null;
  hasScroller: boolean;
}

test.describe('no page scrolls sideways because of a table', () => {
  test('every table on every page scrolls itself', async ({ page, context }) => {
    const org = await seedOrg('table-overflow');
    await useSession(context, org);

    // A breakdown, so the tables have data. An empty page has no tables and
    // would pass this test while proving nothing.
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    /*
     * NARROW, because that is where the bug lives. At a wide viewport every
     * table fits and the check is vacuous — /cast's tables had 56px of headroom
     * at 1512px and none at all below ~1450.
     */
    await page.setViewportSize({ width: 900, height: 900 });

    let tablesSeen = 0;
    for (const path of PAGES) {
      await page.goto(path);
      // Give the client half a chance to render its tables.
      await page.waitForTimeout(1500);

      const result = await page.evaluate(() => {
        const doc = document.documentElement;
        const tables: TableReport[] = [...document.querySelectorAll('table')].map((t) => {
          let hasScroller = false;
          for (let el = t.parentElement; el !== null && el !== document.body; el = el.parentElement) {
            const ox = getComputedStyle(el).overflowX;
            if (ox === 'auto' || ox === 'scroll') { hasScroller = true; break; }
          }
          const p = t.parentElement;
          return {
            cls: t.className === '' ? '(nested)' : t.className,
            width: t.scrollWidth,
            parentWidth: p === null ? null : p.clientWidth,
            hasScroller,
          };
        });
        return {
          tables,
          pageScrollsSideways: doc.scrollWidth > doc.clientWidth + 1,
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
        };
      }) as {
        tables: TableReport[];
        pageScrollsSideways: boolean;
        scrollWidth: number;
        clientWidth: number;
      };

      tablesSeen += result.tables.length;

      for (const t of result.tables) {
        expect(
          t.hasScroller,
          `${path}: <table class="${t.cls}"> has no scrolling ancestor. A wide `
          + 'table must scroll itself — see .table-scroll.',
        ).toBe(true);
      }

      expect(
        result.pageScrollsSideways,
        `${path}: the document scrolls sideways (${result.scrollWidth} > `
        + `${result.clientWidth}). Something is wider than the viewport.`,
      ).toBe(false);
    }

    /*
     * NON-VACUITY. If no page rendered a table, the loop above asserted
     * nothing at all and would stay green through any regression.
     */
    expect(tablesSeen, 'no tables rendered anywhere — this test proved nothing')
      .toBeGreaterThan(0);
  });
});
