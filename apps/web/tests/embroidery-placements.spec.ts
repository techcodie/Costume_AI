/**
 * ══ ONE DESIGN, WORKED IN SEVERAL PLACES ══
 *
 * A chest motif and a back panel are two pieces of work on one costume. A
 * workshop hoops them separately and prices them separately, and until 0076 the
 * record held a single placement, so whichever was saved last was the only one
 * that existed.
 *
 * ── WHAT THESE ASSERT, AND WHY IT IS NOT "THE LIST RENDERS" ──
 *
 * Three claims, and each has a defect it is written against:
 *
 *   IDENTITY      a placement is addressed by a minted id, never by its
 *                 position. CLAUDE.md has this mistake four times, and the
 *                 shape that applies here is the palette row keyed on mutable
 *                 content: React unmounted it on the first keystroke and the
 *                 field kept one character. A test that touches a list ONCE
 *                 passes against that, so the removal test below removes from
 *                 the MIDDLE and then checks the survivors by name.
 *
 *   HONEST COUNTS the per-placement stitch figure is the same on every row,
 *                 because the count does not change with scale — a known
 *                 defect in one direction, recorded in the studio's own
 *                 caption. Showing it per row without the label would let a
 *                 reader conclude a sleeve badge and a back panel take
 *                 identical work. A partially applied marker is worse than
 *                 none: the master breakdown marked one scene reference
 *                 "(position)" and left the identical figure unmarked beside
 *                 it on 94 rows.
 *
 *   NO SILENT LOSS one canvas is one side of a garment, so a back placement
 *                 cannot be drawn on a front view. The omission is published
 *                 rather than left to be inferred, because a placement missing
 *                 from a preview is the ABSENCE failure this repo keeps being
 *                 bitten by.
 */
import { test, expect, type Page } from '@playwright/test';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';

import { MAX_PLACEMENTS } from '../lib/embroidery';
import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/** The same authored artwork the studio spec uses: three flat colours in known
 * shares, so "the palette found the artwork" stays a checkable statement. */
async function designBytes(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 320, 320);
    g.fillStyle = '#1d3f7a';
    g.beginPath();
    g.arc(160, 160, 118, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d8b13a';
    g.fillRect(64, 142, 192, 38);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  });
  return Buffer.from(base64, 'base64');
}

async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1)
      returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

async function stitches(page: Page): Promise<number> {
  const raw = await page.getByTestId('emb-canvas').getAttribute('data-plan');
  return (JSON.parse(raw ?? '{"stitches":0}') as { stitches: number }).stitches;
}

async function upload(page: Page): Promise<void> {
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await designBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  /* FIRST TOUCH OF ASYNC-RENDERED CONTENT. The plan is built from an image
     that decodes asynchronously, so this waits rather than reading an empty
     one — and reads a LOWER BOUND, so a zero cannot satisfy it. */
  await expect.poll(async () => stitches(page)).toBeGreaterThan(200);
}

/** The placement rows, by the label each one renders. */
async function rows(page: Page): Promise<string[]> {
  await expect(page.getByTestId('emb-placement-row').first()).toBeVisible();
  return page.getByTestId('emb-placement-select').evaluateAll(
    (nodes) => nodes.map((n) => n.querySelector('.emb__place-where')?.textContent?.trim() ?? ''),
  );
}

test.describe('a design worked in more than one place', () => {
  let seeded: Seeded;

  test.beforeEach(async ({ page, context }) => {
    seeded = await seedOrg('emb-places');
    await useSession(context, seeded);
    await seedCharacter(seeded);
    await page.goto('/embroidery');
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await upload(page);
  });

  test('opens with one placement and no total, because one is not a sum', async ({ page }) => {
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(1);
    /* A "1 placements, N spans in total" line is arithmetic nobody
       asked for, and a total of one thing invites the reader to look for the
       other things. */
    await expect(page.getByTestId('emb-placements-note')).toHaveCount(0);
    /* The last placement cannot be removed: "worked nowhere" is not a state
       the record can hold, so the control says so by being disabled rather
       than by failing after the click. */
    await expect(page.getByTestId('emb-placement-remove')).toBeDisabled();
  });

  test('adding a placement proposes somewhere the design is not already worked', async ({ page }) => {
    const before = await rows(page);
    expect(before).toEqual(['Left chest']);

    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    /*
     * NOT A DUPLICATE. Two placements at identical coordinates draw exactly on
     * top of each other, so the preview would be unchanged and the only
     * evidence of the click would be a second row — which reads as the button
     * having failed and invites a second click.
     */
    const after = await rows(page);
    expect(after).toHaveLength(2);
    expect(new Set(after).size, 'the new placement duplicated the existing one').toBe(2);
    expect(after[0]).toBe('Left chest');
  });

  test('two adds in ONE batch both land, which two awaited clicks cannot prove', async ({ page }) => {
    /*
     * ══ TWO AWAITED CLICKS ARE NOT ONE RENDER BATCH ══
     *
     * This test exists because its absence was caught by planting the defect
     * it is about. `addPlacement` once recomputed the next list from a
     * closed-over `placements`, so two handlers running inside ONE React batch
     * both read the same array and the second addition was lost. Planting that
     * back made ZERO tests fail — every other add here uses
     * `await ...click()`, which yields, lets React flush, and hands the second
     * click a fresh closure. The hazard was real and nothing exercised it.
     *
     * CLAUDE.md records the same lesson in the palette row: a test that types
     * one character passes against a field that keeps only the first. Awaiting
     * between clicks is that mistake wearing different clothes.
     *
     * So both clicks are dispatched SYNCHRONOUSLY, in one task, with no
     * opportunity to re-render between them.
     */
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(1);

    await page.getByTestId('emb-placement-add').evaluate((node) => {
      if (!(node instanceof HTMLButtonElement)) throw new Error('the add control is not a button');
      node.click();
      node.click();
    });

    /* Three: the opening placement and both additions. Two would mean one
       click computed from a list that did not yet contain the other's work. */
    await expect(
      page.getByTestId('emb-placement-row'),
      'an add computed from a stale list, so one of the two was lost',
    ).toHaveCount(3);

    /* And they are three DISTINCT placements, not one placement listed twice:
       identity is minted per add, so a shared id would collapse them for React
       and for everything that removes one. */
    const ids = await page.getByTestId('emb-placement-row').evaluateAll(
      (nodes) => nodes.map((n) => n.getAttribute('data-placement-id') ?? ''),
    );
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size, 'two placements share one identity').toBe(3);
    expect(ids.some((id) => id === ''), 'a placement row has no identity').toBe(false);
  });

  /*
   * ══ THIS TEST USED TO ASSERT THE DEFECT, AND THE INVERSION IS THE POINT ══
   *
   * It read the plan's own span count and required EVERY row to print it, with
   * the comment explaining that the figure was a property of the artwork and
   * so could not differ. That was an accurate description of the product and
   * the product was wrong: a sleeve badge at 0.11 of the chest and a back panel
   * at 0.44 differ by sixteen times in area, and the "N placements, N x M spans
   * in total" line beneath was arithmetic over a constant.
   *
   * Each row is now measured at its own placement, so the claim inverts: the
   * figures must DIFFER down a list of different presets. Recorded rather than
   * quietly rewritten, because a diff that turns `toContain` into `not` with no
   * explanation is indistinguishable from somebody making a failing test pass.
   */
  test('every placement carries its own span figure, labelled, and they differ', async ({ page }) => {
    /*
     * THE PLAN IS READ BEFORE THE ADDS, AND THAT IS NOT AN ORDERING WHIM.
     *
     * Adding a placement switches the preview to the garment, which REMOVES
     * `emb-canvas` from the page — it is the design canvas, and the garment
     * view has its own. Reading `data-plan` afterwards waits ninety seconds for
     * an element that is deliberately gone.
     */
    const planned = await stitches(page);
    expect(planned, 'no plan to measure the rows from').toBeGreaterThan(200);

    await page.getByTestId('emb-placement-add').click();
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(3);

    /*
     * THE COUNT BEFORE THE ASSERTION OVER THE COLLECTION. Without it, a read
     * that returned nothing would satisfy every claim below — `[].every()` is
     * true, and CLAUDE.md records two specs that passed having looked at zero
     * elements.
     */
    const qualifiers = page.getByTestId('emb-placement-stitch-qualifier');
    await expect(qualifiers).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(qualifiers.nth(i)).toHaveText('spans');
    }

    const figures = await page.getByTestId('emb-placement-stitches').allInnerTexts();
    expect(figures).toHaveLength(3);
    const counts = figures.map(
      (t) => Number(/([\d,]+)/.exec(t)?.[1]?.replace(/,/g, '') ?? -1),
    );
    for (const n of counts) {
      /* -1 IS OUTSIDE THE PERMITTED RANGE. A `0` fallback would satisfy this
         and then collapse the distinctness check below into one value. */
      expect(n, 'a placement row printed no span figure').toBeGreaterThan(0);
    }

    /* `addPlacement` takes the first FREE preset, so three rows are three
       different presets at three different scales. Identical figures mean the
       measurement is not reaching the row. */
    expect(
      new Set(counts).size,
      `three placements at three scales all report ${String(counts[0])} spans, `
      + 'which is the figure being a property of the artwork rather than of '
      + 'the artwork at a size',
    ).toBe(3);
  });

  /*
   * INVERTED FOR THE SAME REASON AS THE TEST ABOVE. It asserted the total was
   * `planned x 2` and that the note EXPLAINED why the rows matched. Both halves
   * described a figure that multiplied a constant by a row count.
   *
   * What a total owes a reader is that the column adds up to it — somebody
   * who checks the arithmetic by hand has to get this number — so that is
   * what is asserted, from the rendered rows rather than from the model.
   */
  test('the total is the sum of the rows, and the rows add up to it', async ({ page }) => {
    /* Before the add, for the reason given in the test above: the add switches
       the preview to the garment and the design canvas goes with it. */
    const planned = await stitches(page);
    expect(planned, 'no plan to total').toBeGreaterThan(200);

    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    const note = page.getByTestId('emb-placements-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText('2 placements');
    await expect(note).toContainText('spans in total');

    /* ADDED FROM WHAT IS ON SCREEN. Recomputing the expectation from the model
       would let a rendering bug agree with itself: the claim is that a reader
       adding the visible column reaches the visible total. */
    const rows = page.getByTestId('emb-placement-stitches');
    await expect(rows).toHaveCount(2);
    const counts = (await rows.allInnerTexts()).map(
      (t) => Number(/([\d,]+)/.exec(t)?.[1]?.replace(/,/g, '') ?? -1),
    );
    expect(counts).toHaveLength(2);
    for (const n of counts) expect(n, 'a row printed no figure').toBeGreaterThan(0);

    const sum = counts.reduce((a, b) => a + b, 0);
    await expect(note).toContainText(sum.toLocaleString('en-US'));

    /* AND THE TOTAL IS NOT THE OLD ARITHMETIC. Two placements of equal size
       would make a sum and a doubling agree, so the presets have to differ —
       `addPlacement` takes the first free one, which they do.

       Guarded rather than assumed: if the two ever did come out equal, this
       test would be passing on a product where the constant-multiplication
       defect had come back. */
    expect(counts[0], 'the two placements measure the same, so the sum below '
      + 'cannot distinguish a real total from a doubled constant')
      .not.toBe(counts[1]);
    expect(sum, 'the total equals one row doubled').not.toBe((counts[0] ?? 0) * 2);
  });

  test('a placement is removed by identity, not by position', async ({ page }) => {
    /*
     * REMOVED FROM THE MIDDLE, and the survivors checked BY NAME. Removing the
     * last row passes against an index-based implementation, which is exactly
     * why this takes the middle one: off-by-one and
     * everything-shifts-up-by-one both survive a test that only ever removes
     * the end.
     */
    await page.getByTestId('emb-placement-add').click();
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(3);

    const before = await rows(page);
    expect(before).toHaveLength(3);
    const doomed = before[1] ?? '';
    expect(doomed).not.toBe('');

    const middle = page.getByTestId('emb-placement-row').nth(1);
    const id = await middle.getAttribute('data-placement-id');
    expect(id, 'a placement row carries no identity').toBeTruthy();

    await middle.getByTestId('emb-placement-remove').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    const after = await rows(page);
    expect(after, 'the wrong placement was removed').toEqual(
      before.filter((label) => label !== doomed),
    );
    await expect(
      page.locator(`[data-placement-id="${id ?? ''}"]`),
      'the removed placement is still in the list',
    ).toHaveCount(0);
  });

  test('a placement on the other side is counted, not silently dropped', async ({ page }) => {
    /* Left chest is a front placement; Back is not. One canvas is one face of
       a garment, so one of these cannot be drawn — and the one that cannot
       must be reported rather than left for somebody to notice. */
    await page.getByTestId('emb-placement-back').click();
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    const sides = await page.getByTestId('emb-placement-select').evaluateAll(
      (nodes) => nodes.map((n) => n.querySelector('.emb__place-side')?.textContent?.trim() ?? ''),
    );
    expect(sides).toHaveLength(2);
    expect(new Set(sides), 'both placements ended up on one face').toEqual(new Set(['front', 'back']));

    await expect(page.getByTestId('emb-placements-elsewhere')).toBeVisible();
    await expect(page.getByTestId('emb-placements-elsewhere')).toContainText('1 not shown here');
  });

  test('the cap is reached, said, and enforced rather than only declared', async ({ page }) => {
    /*
     * THE API CAPS AT TWELVE AND `embroidery-placements.test.ts` holds that.
     * This is the other half: the panel must stop OFFERING a thirteenth and say
     * why, rather than letting somebody click into a refusal. A disabled
     * control with no explanation is indistinguishable from a broken one.
     *
     * Clicking until the control goes away rather than clicking exactly eleven
     * times — a literal count here would be a second copy of MAX_PLACEMENTS
     * that drifts the moment the cap changes.
     */
    const add = page.getByTestId('emb-placement-add');
    for (let i = 0; i < 40 && await add.isEnabled(); i += 1) await add.click();

    await expect(add).toBeDisabled();
    const rows = await page.getByTestId('emb-placement-row').count();
    expect(rows, 'the cap is not a cap').toBe(12);

    const note = page.getByTestId('emb-placement-cap');
    await expect(note).toBeVisible();
    await expect(note).toContainText('12');

    /* And every one of them still carries its own labelled figure — the
       marker has to survive the list being long, which is exactly when a
       partially applied one would start to look like data. */
    await expect(page.getByTestId('emb-placement-stitch-qualifier')).toHaveCount(12);
  });

  test('choosing a preset re-sites the selected placement rather than adding one', async ({ page }) => {
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    const second = page.getByTestId('emb-placement-row').nth(1);
    const id = await second.getAttribute('data-placement-id');
    await second.getByTestId('emb-placement-select').click();

    await page.getByTestId('emb-placement-sleeve').click();

    /* Still two, and the one that moved is the SAME placement — its id did not
       change, because re-siting is not creating. */
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);
    await expect(page.locator(`[data-placement-id="${id ?? ''}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-placement-id="${id ?? ''}"]`)).toContainText('Sleeve');
  });
});

test.describe('undo and redo over the placements', () => {
  let seeded: Seeded;

  test.beforeEach(async ({ page, context }) => {
    seeded = await seedOrg('emb-undo');
    await useSession(context, seeded);
    await seedCharacter(seeded);
    await page.goto('/embroidery');
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await upload(page);
  });

  test('nothing to undo before anything has changed', async ({ page }) => {
    await expect(page.getByTestId('emb-placement-undo')).toBeDisabled();
    await expect(page.getByTestId('emb-placement-redo')).toBeDisabled();
  });

  test('an add is one step back, and forward again', async ({ page }) => {
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);
    const added = await rows(page);

    await expect(page.getByTestId('emb-placement-undo')).toBeEnabled();
    await page.getByTestId('emb-placement-undo').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(1);

    await expect(page.getByTestId('emb-placement-redo')).toBeEnabled();
    await page.getByTestId('emb-placement-redo').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);
    /* The SAME placements come back, by label — a redo that rebuilt a
       plausible second placement rather than restoring the one that was there
       would satisfy a count assertion. */
    expect(await rows(page)).toEqual(added);
  });

  test('a removal is undoable, and brings the placement back by identity', async ({ page }) => {
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);
    const id = await page.getByTestId('emb-placement-row').nth(1).getAttribute('data-placement-id');
    expect(id).toBeTruthy();

    await page.getByTestId('emb-placement-row').nth(1)
      .getByTestId('emb-placement-remove').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(1);

    await page.getByTestId('emb-placement-undo').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);
    await expect(
      page.locator(`[data-placement-id="${id ?? ''}"]`),
      'undo restored a placement, but not the one that was removed',
    ).toHaveCount(1);
  });

  test('a slider drag is ONE step, not one per value it passed through', async ({ page }) => {
    /*
     * ══ THE CLAIM IS STRUCTURAL, NOT TIMED ══
     *
     * CLAUDE.md: a fix that removes a race is verified by what became
     * IMPOSSIBLE, not by what became fast — and a coalescing window measured
     * in milliseconds is true on a fast machine and false on a loaded one. So
     * the gesture here is closed by an EVENT and this asserts the structure:
     * however many values the slider passed through, one undo returns to where
     * it started.
     *
     * Three separate keystrokes on the range input, which is more than one
     * change and cannot be mistaken for one — CLAUDE.md records that a test
     * typing a single character passes against the defect it was written for.
     */
    const scale = page.getByTestId('emb-scale');
    const before = await scale.inputValue();

    await scale.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');

    await expect.poll(async () => scale.inputValue()).not.toBe(before);
    const moved = await scale.inputValue();

    await page.getByTestId('emb-placement-undo').click();
    await expect.poll(async () => scale.inputValue()).toBe(before);

    /* And exactly one step: a second undo has nothing behind it, which is the
       assertion a per-keystroke stack fails. */
    await expect(page.getByTestId('emb-placement-undo')).toBeDisabled();

    await page.getByTestId('emb-placement-redo').click();
    await expect.poll(async () => scale.inputValue()).toBe(moved);
  });

  test('two different controls are two steps', async ({ page }) => {
    /* The gesture is labelled by field AND placement, so moving scale then
       rotation cannot collapse into one entry — which would make the first
       change unreachable. */
    const scale = page.getByTestId('emb-scale');
    const rotation = page.getByTestId('emb-rotation');
    const scale0 = await scale.inputValue();

    await scale.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => scale.inputValue()).not.toBe(scale0);
    const scale1 = await scale.inputValue();

    const rotation0 = await rotation.inputValue();
    await rotation.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => rotation.inputValue()).not.toBe(rotation0);

    await page.getByTestId('emb-placement-undo').click();
    await expect.poll(async () => rotation.inputValue()).toBe(rotation0);
    /* The scale change is still there — it was its own step. */
    expect(await scale.inputValue()).toBe(scale1);

    await page.getByTestId('emb-placement-undo').click();
    await expect.poll(async () => scale.inputValue()).toBe(scale0);
  });

  test('a new costume is a new document, so undo cannot cross into the last one', async ({ page }) => {
    await page.getByTestId('emb-placement-add').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(2);

    /* Reset is not an edit, it is a new start. Undo walking back into a design
       that was deliberately discarded would be restoring work the user chose
       to throw away. */
    await page.getByTestId('emb-reset').click();
    await expect(page.getByTestId('emb-placement-row')).toHaveCount(1);
    await expect(page.getByTestId('emb-placement-undo')).toBeDisabled();
    await expect(page.getByTestId('emb-placement-redo')).toBeDisabled();
  });
});

/**
 * ══ THE CAP IS ONE FACT, WRITTEN DOWN TWICE ══
 *
 * `MAX_PLACEMENTS` exists in `apps/web/lib/embroidery.ts` (where the studio
 * stops offering) and in `apps/api/src/routes/costumes.ts` (where the server
 * stops storing). The web package cannot import a Fastify route module, so the
 * duplication is unavoidable — but going UNNOTICED is not.
 *
 * ── WHY THIS IS NOT A TIDINESS TEST ──
 *
 * The two numbers fail ASYMMETRICALLY, and one direction is silent. If the API
 * cap were lowered to 8 and the studio kept offering 12, the normaliser would
 * `slice(0, 8)` and four placements a designer had positioned would be gone
 * from the saved costume, with a 200 and nothing on screen saying so. That is
 * the absence this whole branch exists to stop happening to `config`.
 *
 * The other direction merely annoys: a studio capped below the API's refuses
 * placements the server would have taken.
 *
 * This is the pattern `costume-errors-match-the-api.spec.ts` established for
 * the same reason — the API source read as text, because that file is the only
 * place the other number exists.
 */
const API_COSTUMES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..', '..', 'api', 'src', 'routes', 'costumes.ts',
);

test.describe('the placement cap agrees with the API that enforces it', () => {
  test('both numbers were read, and they are the same number', () => {
    const source = readFileSync(API_COSTUMES, 'utf8');
    /* THE PREMISE FIRST. A path that read nothing, or a rename that moved the
       constant, would otherwise report a mismatch whose real cause is this
       test rather than the cap. */
    expect(
      source.length,
      `no source was read at ${API_COSTUMES}; a mismatch below would be this path, not the cap`,
    ).toBeGreaterThan(1000);

    const found = /const MAX_PLACEMENTS = (\d+);/.exec(source);
    expect(
      found,
      'apps/api no longer declares MAX_PLACEMENTS under that name, so nothing here is '
      + 'checking the cap the server actually enforces. Find its new name and update this.',
    ).not.toBeNull();

    expect(
      Number(found?.[1]),
      'the studio offers a different number of placements than the API will store. If the '
      + "API's is LOWER, the extra placements are silently dropped on save.",
    ).toBe(MAX_PLACEMENTS);
  });
});
