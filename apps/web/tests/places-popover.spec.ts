/**
 * THE PLACES POPOVER DOES NOT OVERLAP ITSELF.
 *
 * ── WHAT THE DEFECT ACTUALLY WAS, MEASURED ──
 *
 * A screenshot showed two location names printed on top of each other. The
 * obvious reading is grid blowout — grid children default to `min-width: auto`
 * so a long name refuses to shrink — but that is not what was happening, and
 * checking mattered.
 *
 * Every grid was force-shown and measured statically, with no hover involved:
 *
 *     rowsWithOverlap        0 of 36
 *     rowsWithClippedText   26 of 36
 *     rowsOverflowingRight   0
 *
 * ZERO boxes overlapped by bounding rect. Twenty-six rows had text whose
 * `scrollWidth` exceeded its own box — each name was painting OUTSIDE its cell,
 * over its neighbour. That distinction is the whole diagnosis: the boxes were
 * laid out correctly and the text was escaping them.
 *
 * Three causes together: `minmax(9rem, 1fr)` supplied an explicit minimum which
 * overrides `min-width: auto`, so tracks could neither grow nor shrink and every
 * grid came out at exactly 268px; `white-space: nowrap` stopped the text
 * wrapping out of the overflow; and an absolutely positioned box with no width
 * left `1fr` resolving against a container that has none.
 *
 * It is LAYOUT, not timing. The panel was replaced with a positioned one in the
 * previous commit, so a rect read on hover before a scroll container settled was
 * a live hypothesis — and it is ruled out, because the clipping is present with
 * the panel force-shown and never hovered.
 *
 * ── WHY THE STRINGS HERE ARE INVENTED ──
 *
 * The dimensions are real and measured from the database: the longest location
 * is 27 characters and the largest single row holds 14 of them. The STRINGS are
 * not, and must not be — real location names are script material, and CLAUDE.md
 * forbids them in a test fixture as firmly as in a commit message. So the
 * fixture uses corpus vocabulary padded to the measured lengths, which
 * exercises the same layout without carrying the same words.
 */
import { expect, test } from '@playwright/test';

/** Measured from the database: longest 27 chars, largest row 14 locations. */
const LONGEST_REAL = 27;
const MOST_ON_ONE_ROW = 14;

/**
 * Anonymised names at the real dimensions, longest first so the hardest case
 * is also the first one rendered.
 */
const NAMES = [
  'VESNA’S LONG UPPER LANDING'.padEnd(LONGEST_REAL, 'X'),
  'DRAGUTIN’S TAVERN CELLAR'.padEnd(LONGEST_REAL - 2, 'X'),
  'THE ADMINISTRATION WING',
  'NOVEMBER STATION PLAZA',
  'THE LOWER BOOKSHOP',
  'THE SECOND CARRIAGE',
  'THE WAITING ROOM',
  'THE TELEGRAPH OFFICE',
  'THE RAIL YARD',
  'THE RIVER ROAD',
  'THE CELLAR',
  'THE LOBBY',
  'THE BAR',
  'PIER',
];

test.describe('the places popover', () => {
  test('no two names overlap, at the longest real name and the largest real count',
    async ({ page }) => {
      expect(NAMES.length, 'the fixture must match the measured worst case')
        .toBe(MOST_ON_ONE_ROW);
      expect(Math.max(...NAMES.map((n) => n.length))).toBe(LONGEST_REAL);

      /*
       * Rendered against the REAL stylesheet, pulled from the running app, so
       * this tests the shipped CSS rather than a copy of it. A test with its
       * own styles would pass while the page overlapped.
       */
      await page.goto('/costume');
      const css = await page.evaluate(async () => {
        const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
          .map((l) => (l as HTMLLinkElement).href);
        const inline = [...document.querySelectorAll('style')].map((s) => s.textContent ?? '');
        const fetched = await Promise.all(links.map((h) => fetch(h).then((r) => r.text())));
        return [...inline, ...fetched].join('\n');
      });
      expect(css, 'the app stylesheet must contain the popover rules').toContain('.places__grid');

      await page.setContent(`<!doctype html><html><head><style>${css}</style></head>
        <body><div style="padding:40px">
          <span class="places" tabindex="0" data-testid="t">
            <span class="budget__places">${NAMES.length} places</span>
            <span class="places__grid" data-testid="g">
              ${NAMES.map((n) => `<span class="places__name">${n}</span>`).join('')}
            </span>
          </span>
        </div></body></html>`);

      // Force-shown, deliberately: the question is layout, and hovering would
      // reintroduce the timing this measurement already ruled out.
      await page.addStyleTag({
        content: '.places__grid{visibility:visible!important;opacity:1!important;transition:none!important}',
      });

      const result = await page.evaluate(() => {
        const names = [...document.querySelectorAll('.places__name')];
        const boxes = names.map((n) => {
          const r = n.getBoundingClientRect();
          return { text: n.textContent ?? '', r, clipped: n.scrollWidth > r.width + 1 };
        });
        const overlaps: string[] = [];
        for (let a = 0; a < boxes.length; a += 1) {
          for (let b = a + 1; b < boxes.length; b += 1) {
            const A = boxes[a];
            const B = boxes[b];
            if (A === undefined || B === undefined) continue;
            if (A.r.left < B.r.right && B.r.left < A.r.right
              && A.r.top < B.r.bottom && B.r.top < A.r.bottom) {
              overlaps.push(`${A.text.trim()} / ${B.text.trim()}`);
            }
          }
        }
        const grid = document.querySelector('.places__grid');
        return {
          overlaps,
          clipped: boxes.filter((b) => b.clipped).map((b) => b.text.trim()),
          rendered: boxes.length,
          gridWidth: Math.round(grid?.getBoundingClientRect().width ?? 0),
        };
      });

      expect(result.rendered, 'every name must be rendered').toBe(MOST_ON_ONE_ROW);

      /*
       * BOUNDING RECTS, not a stylesheet read. `gap: 12px` being present in the
       * CSS is not evidence that nothing overlaps — the previous version had a
       * gap and overlapped anyway, because the text left its box.
       */
      expect(result.overlaps, `names overlap: ${result.overlaps.join(' | ')}`).toEqual([]);

      /*
       * AND NOTHING CLIPS. This is the assertion that would have caught the
       * original defect: zero overlaps was already TRUE while it was broken,
       * so overlap alone is not a sufficient test of it.
       */
      expect(
        result.clipped,
        `text overflows its own box, which is what painted over the neighbour: `
        + `${result.clipped.join(' | ')}`,
      ).toEqual([]);
    });

  test('the grid is content-sized rather than pinned to one width', async ({ page }) => {
    /*
     * The pinned 268px was the mechanism. A short list and a long list must not
     * come out the same width — if they do, the tracks are not sizing to
     * content and the long one is overflowing again.
     */
    await page.goto('/costume');
    const css = await page.evaluate(async () => {
      const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
        .map((l) => (l as HTMLLinkElement).href);
      const inline = [...document.querySelectorAll('style')].map((s) => s.textContent ?? '');
      const fetched = await Promise.all(links.map((h) => fetch(h).then((r) => r.text())));
      return [...inline, ...fetched].join('\n');
    });

    const widthFor = async (names: string[]): Promise<number> => {
      await page.setContent(`<!doctype html><html><head><style>${css}</style></head>
        <body><div style="padding:40px"><span class="places">
          <span class="places__grid" data-testid="g">
            ${names.map((n) => `<span class="places__name">${n}</span>`).join('')}
          </span></span></div></body></html>`);
      await page.addStyleTag({
        content: '.places__grid{visibility:visible!important;opacity:1!important}',
      });
      return page.evaluate(() =>
        Math.round(document.querySelector('.places__grid')?.getBoundingClientRect().width ?? 0));
    };

    const short = await widthFor(['PIER', 'BAR']);
    const long = await widthFor(NAMES);
    expect(
      long,
      `short list ${short}px, long list ${long}px — equal means the tracks are pinned`,
    ).toBeGreaterThan(short);
  });
});
