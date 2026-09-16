/**
 * THE PLACES COLUMN NAMES ITS PLACES, AND THE NUMBERS MEAN ONE THING.
 *
 * ── WHAT THIS REPLACES ──
 *
 * The column showed a count with the names behind a hover panel, and this file
 * used to test that panel. The panel is gone: the count is the part the eye
 * needs least, and a costume director deciding whether a span is over-merged
 * needs to see WHICH places it covers.
 *
 * ── THE OVERFLOW LESSON SURVIVES THE PANEL THAT TAUGHT IT ──
 *
 * The old defect was two location names printed over each other. Measured at
 * the time, force-showing all 36 grids:
 *
 *     rowsWithOverlap        0 of 36
 *     rowsWithClippedText   26 of 36
 *
 * ZERO boxes overlapped by bounding rect; twenty-six had text whose
 * `scrollWidth` exceeded its own box — the names were painting outside their
 * cells, over their neighbours. Boxes laid out correctly, text escaping them.
 *
 * That failure mode is not a property of popovers. It is a property of long
 * proper nouns in a narrow column, and the names now live in a TABLE CELL,
 * which is narrower. So the measurement is kept and pointed at the new
 * surface.
 *
 * ── AND THE NUMBERS ARE THE IDENTITY ──
 *
 * Project-wide, so `#2` is the same place on every row. A number assigned per
 * row would be a position, and a position means something different on every
 * line — the identity rule, in a new costume.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

async function setRates(orgId: string, projectId: string, userId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function workspace(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.goto(at('/costume'));
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('places are named in the cell', () => {
  test('renders the names, not just a count', async ({ page, context }) => {
    const org = await seedOrg('places-named');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    // First touch of the rows: `workspace()` waited for the TABLE, and the
    // table is not the places inside it. Wait, then read.
    const places = page.getByTestId('place');
    await expect(places.first(), 'no places rendered — nothing below is a test')
      .toBeVisible({ timeout: 15_000 });

    // A NAME, not a number dressed as one. An empty label would pass a
    // presence check and tell a reader nothing.
    const first = (await places.first().innerText()).trim();
    expect(first.replace(/^\d+\s*/, '').length, 'a place rendered with no name')
      .toBeGreaterThan(0);

    // The count survives alongside, because the range is where the doubt lives.
    expect(await page.getByTestId('places-count').count()).toBeGreaterThan(0);
  });

  test('the same place carries the same number on every row', async ({ page, context }) => {
    /*
     * THE CLAIM THE NUMBERING MAKES. If `#2` were assigned per row it would
     * name a different location on each line, and a reader comparing two rows
     * would draw a conclusion the data does not support.
     */
    const org = await seedOrg('places-numbered');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const pairs = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="place"]')].map((el) => ({
        number: el.getAttribute('data-place-number') ?? '',
        name: (el.querySelector('.place__name')?.textContent ?? '').trim(),
      })));
    expect(pairs.length, 'no places rendered').toBeGreaterThan(0);

    const nameFor = new Map<string, string>();
    for (const p of pairs) {
      const seen = nameFor.get(p.number);
      if (seen === undefined) { nameFor.set(p.number, p.name); continue; }
      expect(
        p.name,
        `#${p.number} is "${seen}" on one row and "${p.name}" on another — the `
        + 'number is being assigned per row rather than per script',
      ).toBe(seen);
    }

    // AND THE CONVERSE: one name must not collect two numbers.
    const numberFor = new Map<string, string>();
    for (const p of pairs) {
      const seen = numberFor.get(p.name);
      if (seen === undefined) { numberFor.set(p.name, p.number); continue; }
      expect(p.number, `"${p.name}" is #${seen} on one row and #${p.number} on another`)
        .toBe(seen);
    }

    /*
     * NON-VACUITY. If every place appeared exactly once the loops above
     * compared nothing — the claim is about a place recurring across rows.
     */
    const repeats = pairs.length - new Set(pairs.map((p) => p.number)).size;
    expect(repeats, 'no place appeared on more than one row, so stability was never tested')
      .toBeGreaterThan(0);
  });

  test('a name never paints outside its own box', async ({ page, context }) => {
    /*
     * THE MEASUREMENT THAT DIAGNOSED THE ORIGINAL DEFECT, kept and repointed.
     * Twenty-six of thirty-six rows had `scrollWidth` beyond their box, which
     * is what put two names on top of each other. Names in a table cell are a
     * narrower target than the panel was.
     */
    const org = await seedOrg('places-overflow');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);
    // Narrow, because that is where a long proper noun escapes.
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.waitForTimeout(500);

    const report = await page.evaluate(() => {
      const names = [...document.querySelectorAll('.place__name')];
      let clipped = 0;
      let longest = '';
      for (const el of names) {
        if (el.scrollWidth > el.clientWidth + 1) clipped += 1;
        const text = el.textContent ?? '';
        if (text.length > longest.length) longest = text;
      }
      const doc = document.documentElement;
      return {
        names: names.length,
        clipped,
        longest,
        pageScrollsSideways: doc.scrollWidth > doc.clientWidth + 1,
      };
    });

    expect(report.names, 'no names rendered — nothing measured').toBeGreaterThan(0);
    expect(
      report.clipped,
      `${report.clipped} of ${report.names} names paint outside their box `
      + `(longest: "${report.longest}"). That is what printed two names over `
      + 'each other before.',
    ).toBe(0);
    expect(
      report.pageScrollsSideways,
      'the named places pushed the page sideways',
    ).toBe(false);
  });

  test('a place that may be another place says so, and neither is merged away', async ({
    page, context,
  }) => {
    const org = await seedOrg('places-disputed');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    /*
     * ── THE AMBIGUITY MUST SURVIVE NUMBERING ──
     *
     * Numbering forces a decision about whether two sluglines are one physical
     * location. The honest answer is to number BOTH and mark the doubt: merging
     * loses a place nobody decided to lose, and splitting silently asserts two
     * where the tool does not know.
     *
     * Whether this fixture contains a disputed pair is not guaranteed — on the
     * real script it was 1 costume in 56 — so the assertion is CONDITIONAL on
     * the data, and says plainly when it did not fire rather than passing
     * silently as though it had.
     */
    /*
     * ── A RACE IN A SKIP CONDITION IS THE WORST PLACE FOR ONE ──
     *
     * `rangeRows === 0` decides whether this test asserts anything at all. A
     * one-shot `count()` that reads the DOM before the disputed rows render
     * returns 0, the test RETURNS, and it passes having checked nothing — while
     * printing a line claiming the fixture has no disputed premises, which
     * would be false.
     *
     * That is worse than a flake. A flake goes red and gets looked at; this
     * goes green and gets believed.
     *
     * The wait is on the table that CONTAINS both, because the honest question
     * is "has this page finished rendering its rows", and neither locator can
     * answer it — the absence of a disputed row is a legitimate outcome and
     * cannot be waited for.
     */
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('budget-row').first()).toBeVisible({ timeout: 15_000 });

    const marks = await page.getByTestId('place-may-be-same').count();
    const rangeRows = await page.getByTestId('costume-places-disputed').count();

    if (rangeRows === 0) {
      console.log('[places] no disputed premises in this fixture — the mark was not exercised');
      return;
    }

    expect(
      marks,
      'a row reports a range, so at least one place must be marked as possibly '
      + 'the same as another. A range with nothing marked is a count that has '
      + 'lost track of which places it doubts.',
    ).toBeGreaterThan(0);

    // AND BOTH SIDES ARE STILL THERE. A merge would have removed one.
    const text = (await page.getByTestId('place-may-be-same').first().innerText()).trim();
    expect(text, 'the mark must name WHICH place this may be').toMatch(/#\d+/);
  });
});
