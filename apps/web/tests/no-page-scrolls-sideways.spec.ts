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

/**
 * EVERY ROUTE THAT CAN BE REACHED WITHOUT A SEEDED ROW ID.
 *
 * Was eleven, chosen as "every page a table can appear on". That was a PROXY
 * for the premise — the rule is that no page body scrolls sideways, and a
 * table is only the commonest cause. A canvas, a composed grid, a print
 * preview, a long unbroken monospace string and a flex row that refuses to
 * wrap all do it too, and none of them is a <table>.
 *
 * `/embroidery` is the one that makes the point: a 1,347-line route with a
 * canvas and a thread rail, and it was in none of the three route-scanning
 * specs in this suite.
 *
 * ── THE FIVE THAT ARE NOT HERE, AND WHY ──
 *
 *   /                                        a redirect to /scene, no body
 *   /characters/[id]                         needs a character row
 *   /characters/[id]/costumes/[id]/sheet     needs a character AND a costume
 *   /measurements/specs/[id]                 needs a specification
 *   /measurements/specs/[id]/print           needs a specification
 *
 * The four parameterised routes are asserted at width in their own specs,
 * which already seed the rows they need. Named here rather than silently
 * missing, so the gap is a decision somebody can see.
 */
const PAGES = ['/costume', '/cast', '/summary', '/history', '/scene',
  '/dashboard', '/budget', '/budget/actuals', '/vendors', '/moodboards', '/houses', '/settings',
  '/projects', '/characters', '/measurements', '/measurements/specs',
  '/measurements/families', '/measurements/analytics',
  '/embroidery', '/content', '/scene/character',
  /* A wide grid by design: it must scroll INSIDE itself, never the page. */
  '/scene/flow',
  /* The two print surfaces. They are designed for paper and must ALSO not
     scroll sideways on the screen somebody proofreads them on. */
  '/breakdown/print', '/breakdown/print/character'];

/**
 * The four breakpoints, from `breakpoints-are-the-chosen-four.spec.ts`.
 *
 * 1700 is included even though nothing is expected to overflow there, because
 * "the wide case is obviously fine" is how the narrow case stopped being
 * checked: the previous version of this test ran at ONE width.
 */
const WIDTHS = [700, 900, 1280, 1700];

interface TableReport {
  cls: string;
  width: number;
  parentWidth: number | null;
  hasScroller: boolean;
}

test.describe('no page scrolls sideways because of a table', () => {
  test('no route scrolls sideways at any of the four widths', async ({ page, context }) => {
    /* 18 routes at 4 widths, each waiting on real content. */
    test.setTimeout(600_000);
    const org = await seedOrg('table-overflow');
    await useSession(context, org);

    // A breakdown, so the tables have data. An empty page has no tables and
    // would pass this test while proving nothing.
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    /*
     * NARROW FIRST, because that is where the bug lives. At a wide viewport
     * every table fits and the check is vacuous — /cast's tables had 56px of
     * headroom at 1512px and none at all below ~1450.
     */
    let tablesSeen = 0;
    let pagesSeen = 0;
    for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      /*
       * WAIT ON CONTENT, NOT ON A CLOCK. This was `waitForTimeout(1500)`, and
       * a fixed sleep before a one-shot `page.evaluate` is the exact shape
       * this repo has recorded four sightings of: on a slow run the read lands
       * before the rows render, the page reports no tables, and the test goes
       * GREEN having measured nothing. With 18 routes at 4 widths it would
       * also have added four and a half minutes of sleeping.
       *
       * The wait is on `main` having real content rather than on any one test
       * id, because these routes render different components and a per-route
       * selector list would rot the moment a page is restyled — the reasoning
       * `no-model-claims.spec.ts` already uses for the same problem.
       *
       * And the route's skeleton gone first (Prompt 15j): until it is, the page
       * is still held back behind it, and a measurement would be of the
       * skeleton — green, having measured nothing.
       */
      await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 20_000 });
      await expect(page.locator('main')).not.toBeEmpty({ timeout: 20_000 });
      pagesSeen += 1;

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
          `${path} at ${width}px: <table class="${t.cls}"> has no scrolling `
          + 'ancestor. A wide '
          + 'table must scroll itself — see .table-scroll.',
        ).toBe(true);
      }

      expect(
        result.pageScrollsSideways,
        `${path} at ${width}px: the document scrolls sideways (${result.scrollWidth} > `
        + `${result.clientWidth}). Something is wider than the viewport.`,
      ).toBe(false);
    }

    }

    /*
     * NON-VACUITY, on both axes. If no page rendered a table the table loop
     * asserted nothing; if the route loop never ran, neither did anything
     * else. Enumerated against the lists rather than against a literal, so
     * adding a route or a width cannot leave a stale expected total behind —
     * the mistake `scripts/no-skips.mts` was rewritten to remove.
     */
    expect(tablesSeen, 'no tables rendered anywhere — this test proved nothing')
      .toBeGreaterThan(0);
    expect(
      pagesSeen,
      'not every route was visited at every width',
    ).toBe(PAGES.length * WIDTHS.length);
  });
});
