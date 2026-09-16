/**
 * THE GRID IS COMPOSED BY US, AND COMPLETENESS IS STRUCTURAL.
 *
 * ── THE CLAIM WORTH TESTING ──
 *
 * Sixteen listed means sixteen cells means sixteen images. Not a caption a
 * reader checks by counting shapes — the length of the array being rendered.
 * The model cannot add a seventeenth object because it never sees more than
 * one garment.
 *
 * That kills the invented-jacket defect BY CONSTRUCTION. It ran at one plate in
 * nine — a second tailored jacket nobody asked for, under a caption reading
 * "11 garments" that looked correct.
 *
 * ── AND THE CELL FLOOR IS MEASURED, NOT CHOSEN ──
 *
 * Measured with real generated images at a 200px floor:
 *
 *     1280  4 columns  217px
 *     1366  4 columns  239px
 *     1440  5 columns  203px   <- a WIDER window gave SMALLER cells
 *
 * The floor is 240px because of that third line. A test asserting "the grid
 * rendered" passes over a 203px cell, which is why this asserts the width.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedLooks, seedOrg, useSession, OWNER_URL, } from './fixtures';

/** Enough garments, across enough layers, that ordering and count both matter. */
const ITEMS = [
  { item: 'wool overcoat', layer: 'outer', worn: true },
  { item: 'cotton shirt', layer: 'base', worn: true },
  { item: 'leather boots', layer: 'footwear', worn: true },
  { item: 'wool scarf', layer: 'accessory', worn: true },
  { item: 'flat cap', layer: 'headwear', worn: true },
  { item: 'knitted waistcoat', layer: 'mid', worn: true },
];

/** The layer enum, which is the record's own ordering. */
const LAYER_ORDER = ['base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified'];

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

async function openACostume(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(at('/costume'));
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
  const total = await page.getByTestId('budget-open').count();
  expect(total, 'no costumes derived — nothing below is a test').toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    await page.goto(at('/costume'));
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').nth(i).click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    const grid = page.getByTestId('garment-grid');
    try {
      await expect(grid).toBeVisible({ timeout: 5_000 });
      return;
    } catch {
      // No garments on this costume. Next.
    }
  }
  throw new Error('no costume rendered a grid — nothing below is a test');
}

async function ready(page: import('@playwright/test').Page, org: {
  orgId: string; projectId: string; userId: string;
}): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await seedLooks(page, org.orgId, ITEMS);
  await setRates(org.orgId, org.projectId, org.userId);
  await openACostume(page);
}

test.describe('the composed grid', () => {
  test('one cell per garment, and the count IS the cells', async ({ page, context }) => {
    const org = await seedOrg('grid-complete');
    await useSession(context, org);
    await ready(page, org);

    /*
     * A RETRYING ASSERTION, NOT A SNAPSHOT. `count()` reads the DOM once and
     * this is the first touch of the cells — `ready()` waits for the grid, and
     * the grid is not the cells. `toHaveCount` makes the same claim and waits
     * for it, so the only way it fails is the way that means something.
     */
    const cells = page.getByTestId('grid-cell');
    await expect(cells, 'no cells rendered').toHaveCount(ITEMS.length);

    /*
     * THE STRUCTURAL CLAIM. The header's count and the number of cells are the
     * same array, so they cannot disagree — asserted because the thing being
     * replaced was a caption that COULD disagree, and once did.
     */
    const header = await page.getByTestId('grid-count').innerText();
    expect(
      header,
      'the header count must be the number of cells, not a separate figure',
    ).toContain(String(ITEMS.length));

    // EVERY seeded garment has exactly one cell. Matched by item, not position.
    const rendered = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="grid-cell"]')]
        .map((el) => el.getAttribute('data-item') ?? ''));
    for (const g of ITEMS) {
      expect(
        rendered.filter((r) => r === g.item).length,
        `${g.item} must have exactly one cell`,
      ).toBe(1);
    }
    // AND NOTHING ELSE. A seventeenth cell is the defect this design removes.
    expect(rendered.filter((r) => !ITEMS.some((g) => g.item === r)))
      .toEqual([]);
  });

  test('cells are ordered by the layer enum', async ({ page, context }) => {
    /*
     * The record's own ordering. Sorting by anything else would make the grid
     * disagree with the table it is a view of — two orderings of one set,
     * which is the reason the numbered list does not survive.
     */
    const org = await seedOrg('grid-order');
    await useSession(context, org);
    await ready(page, org);

    /*
     * ── THE NON-VACUITY GUARD, AND WHY IT IS NOT OPTIONAL HERE ──
     *
     * Every assertion below is true of an EMPTY list. `[].every(...)` is
     * `true`, and a loop from 1 over a zero-length array does not run. So a
     * read that lands before the cells render passes this test having measured
     * nothing at all — and prints no clue that it did.
     *
     * That is the same failure as a race in a skip condition: it goes green and
     * gets believed. The wait removes the race and the count assertion removes
     * the vacuity; neither alone is enough.
     */
    await expect(page.getByTestId('grid-cell').first()).toBeVisible({ timeout: 15_000 });
    const layers = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="grid-cell"]')]
        .map((el) => el.getAttribute('data-layer') ?? 'unspecified'));
    expect(layers.length, 'no cells read — every assertion below is true of nothing')
      .toBeGreaterThan(1);
    const ranks = layers.map((l) => LAYER_ORDER.indexOf(l));
    expect(ranks.every((r) => r >= 0), `unknown layer in ${layers.join(', ')}`).toBe(true);
    for (let i = 1; i < ranks.length; i += 1) {
      expect(
        ranks[i] ?? 0,
        `cells are out of layer order: ${layers.join(' → ')}`,
      ).toBeGreaterThanOrEqual(ranks[i - 1] ?? 0);
    }
  });

  test('an empty cell is a state, with its name and a way to fill it', async ({
    page, context,
  }) => {
    /*
     * A plate cannot show what it is missing — it is complete or it does not
     * exist. Sixteen cells with four filled is both the honest shape and the
     * useful one, so the grid doubles as the progress view.
     */
    const org = await seedOrg('grid-empty');
    await useSession(context, org);
    await ready(page, org);

    const empty = page.locator('[data-testid="grid-cell"][data-filled="false"]');
    await expect(empty, 'a fresh costume has no images, so every cell is empty')
      .toHaveCount(ITEMS.length);

    // The NAME is on the cell whether or not there is a picture.
    const name = (await empty.first().getByTestId('grid-name').innerText()).trim();
    expect(name.length, 'an empty cell must still say which garment it is')
      .toBeGreaterThan(0);
    await expect(empty.first().getByTestId('grid-generate')).toBeVisible();
  });

  test('the cell never falls below the measured floor', async ({ page, context }) => {
    /*
     * A test asserting "the grid rendered" passes at 203px, which is the size
     * a wider window produced before the floor was raised. So the width is
     * asserted, and the actual numbers are printed — the assertion holds
     * anywhere above the floor and the sizes are the thing worth knowing.
     */
    const org = await seedOrg('grid-cell-size');
    await useSession(context, org);
    await ready(page, org);

    const FLOOR = 240;
    const measured: { width: number; columns: number; cell: number }[] = [];
    for (const width of [1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      const seen = await page.evaluate(() => {
        const cells = [...document.querySelectorAll('[data-testid="grid-cell"]')];
        if (cells.length === 0) return null;
        const widths = cells.map((c) => c.getBoundingClientRect().width);
        const tops = cells.map((c) => Math.round(c.getBoundingClientRect().top));
        const firstRow = tops.filter((t) => t === tops[0]).length;
        return { cell: Math.min(...widths), columns: firstRow };
      });
      expect(seen, `no cells at ${width}`).not.toBeNull();
      if (seen === null) continue;
      measured.push({ width, columns: seen.columns, cell: Math.round(seen.cell) });
    }

    for (const m of measured) {
      expect(
        m.cell,
        `${m.width}px: cells are ${m.cell}px, below the ${FLOOR}px floor. A watch `
        + 'fills 95% of its frame and is the commonest accessory in the data; a '
        + 'cell under the floor makes it unreadable.',
      ).toBeGreaterThanOrEqual(FLOOR);
    }

    /*
     * ── AND WIDENING MUST NOT SHRINK, ACROSS THE LAPTOP RANGE ──
     *
     * Measured at a 200px floor, 1440 gave 5 columns of 203px against 1280's
     * 4 of 217; raising the floor to 240 only moved the crossover, giving 240
     * against 271. Adding a column ALWAYS shrinks every cell at the point it
     * is added, so no `auto-fill` floor makes this monotonic — only a fixed
     * column count does, which is what the CSS now uses across 1280–1440.
     */
    const at1280 = measured.find((m) => m.width === 1280)?.cell ?? 0;
    const at1440 = measured.find((m) => m.width === 1440)?.cell ?? 0;
    expect(
      at1440,
      `widening 1280 -> 1440 shrank the cell from ${at1280}px to ${at1440}px`,
    ).toBeGreaterThanOrEqual(at1280);

    console.log(`[grid] cell size: ${measured
      .map((m) => `${m.width}->${m.cell}px (${m.columns} col)`).join(', ')}`);
  });

  test('physical items is a SEPARATE figure, absent when there are no states', async ({
    page, context,
  }) => {
    /*
     * ── THE 267/644 DEFECT, GUARDED IN ADVANCE ──
     *
     * A garment count and a physical-item count are two facts. 12 garments
     * with one blood double is 12 garments and 13 items; one number standing
     * for both is the defect that arrived in a header last time.
     *
     * With no states, every garment is one item — so the figure is redundant
     * and must NOT render. A count that is always shown teaches people to stop
     * reading it.
     */
    const org = await seedOrg('grid-items');
    await useSession(context, org);
    await ready(page, org);

    await expect(page.getByTestId('grid-cell')).toHaveCount(ITEMS.length);

    await expect(
      page.getByTestId('grid-physical-items'),
      'with no states every garment is one item, so the figure is redundant',
    ).toHaveCount(0);
    await expect(
      page.getByTestId('grid-states'),
      'no garment has an extra state, so no cell may claim one',
    ).toHaveCount(0);

    // AND THE GARMENT COUNT IS UNPOLLUTED — it counts garments, not items.
    await expect(page.getByTestId('grid-count')).toContainText(String(ITEMS.length));
  });

  test('the header sums the fill cost beside what is left', async ({ page, context }) => {
    /*
     * Sixteen clicks feel like sixteen small decisions precisely because
     * nobody sums them. Summed at the top, beside the remaining ceiling, so
     * the decision is made with the total visible rather than at the boundary
     * where a ceiling refuses.
     */
    const org = await seedOrg('grid-cost');
    await useSession(context, org);
    await ready(page, org);

    const cost = page.getByTestId('grid-cost');
    await expect(cost).toBeVisible();
    const text = (await cost.innerText()).trim();
    // BOTH halves, and both as figures rather than words.
    expect(text, 'the header must show what filling costs').toMatch(/\$\d/);

    /*
     * AND EVERY SPENDING CONTROL CARRIES ITS OWN PRICE. The grid is the
     * primary way to spend now, and a grid-level total is explicitly not a
     * substitute for the per-cell figure — that is the estimate defect.
     */
    const price = page.getByTestId('grid-price').first();
    await expect(price, 'a cell that spends must show what it costs').toBeVisible();
    await expect(price, 'unknown must read as unknown, never as a number')
      .toHaveText(/\$\d|cost unknown/);
    expect(text, 'and what is left under the ceiling').toMatch(/remaining/i);
    expect(
      text,
      'an unknown figure must not render as a number — see the UNKNOWN rule',
    ).not.toMatch(/\$NaN|\$undefined/);
  });

  test('the WORD path carries the mark here, exactly as on the record', async ({
    page, context,
  }) => {
    /*
     * ── ONE FACT, ONE MEANING, ON BOTH SCREENS ──
     *
     * The degraded path is the marked one everywhere. Marking whichever path
     * is currently rarer would invert as designers assign colours, and would
     * mean the same product marked OPPOSITE things on two screens — someone
     * moving between them would misread it.
     *
     * Quiet in the grid rather than a badge, because at 89% word-path a badge
     * is noise; the proportion goes on the header instead.
     */
    const org = await seedOrg('grid-mark');
    await useSession(context, org);
    await ready(page, org);

    const wordCells = page.locator('[data-testid="grid-cell"][data-render-path="word"]');
    expect(
      await wordCells.count(),
      'a fresh costume has no chosen colours, so every cell is on the word path',
    ).toBeGreaterThan(0);
    await expect(wordCells.first().getByTestId('grid-word-path')).toHaveCount(1);

    // The SWATCH path must NOT be marked — marking both says nothing.
    const swatchCells = page.locator('[data-testid="grid-cell"][data-render-path="swatch"]');
    for (let i = 0; i < await swatchCells.count(); i += 1) {
      await expect(
        swatchCells.nth(i).getByTestId('grid-word-path'),
        'a swatch-path cell must not carry the word-path mark',
      ).toHaveCount(0);
    }

    // AND THE PROPORTION IS ON THE HEADER, which reads right at any ratio.
    await expect(page.getByTestId('grid-from-colour'))
      .toContainText(/\d+ of \d+ from a chosen colour/);

    /*
     * ── AND IT DOES NOT CALL THE WRITER'S COLOUR A CHOSEN ONE ──
     *
     * `pathForGarment` returns `swatch` for a colour the SCRIPT specified as
     * well as one a designer chose, and measured, 46 of 1045 garments are the
     * former with 0 also chosen. Counting them together is the specified/chosen
     * merge committed in a header figure.
     */
    const chosenCount = Number(
      /(\d+) of/.exec(await page.getByTestId('grid-from-colour').innerText())?.[1] ?? '-1',
    );
    expect(chosenCount, 'a fresh costume has no CHOSEN colours').toBe(0);
  });

  test('the detail is reachable from an UNGENERATED cell, and is not duplicated', async ({
    page, context,
  }) => {
    /*
     * The grid replaces the GALLERY, not the detail. A cell is too small for
     * the prompt editor, the record summary and the provenance, and none of
     * those may disappear — so clicking a cell opens that garment below.
     */
    const org = await seedOrg('grid-detail');
    await useSession(context, org);
    await ready(page, org);

    // Nothing open to begin with: a page of sixteen editors is the gallery.
    await expect(page.getByTestId('garment-detail')).toHaveCount(0);

    /*
     * With no images, cells carry the generate button rather than an open
     * button — clicking that would SPEND. The detail is opened from a filled
     * cell, so with none the assertion is that the affordance is absent
     * rather than broken, and it says so.
     */
    /*
     * ── THE UNGENERATED CASE IS THE ONE THAT MATTERS ──
     *
     * There is no fake image provider, so every cell here is empty — which is
     * exactly the state where the first build had NO way into the detail: the
     * cell's only control was Generate, and editing a prompt BEFORE spending
     * was unreachable. The name is the way in, filled or not, and that is what
     * this asserts rather than a path the fixture cannot produce.
     */
    await expect(page.getByTestId('grid-generate').first()).toBeVisible();
    await page.getByTestId('grid-name').first().click();
    await expect(
      page.getByTestId('garment-detail'),
      'an ungenerated garment must still open — that is when the prompt editor matters',
    ).toBeVisible();

    // The editor exists ONCE. A page of sixteen editors is the gallery again.
    await expect(page.getByTestId('prompt-editor')).toHaveCount(1);
  });
});
