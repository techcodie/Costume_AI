/**
 * ══ WHAT EACH COLOUR COSTS, ON THE SCREEN AND NOT ONLY IN THE MODEL ══
 *
 * `stitch-model-is-physical.spec.ts` asserts the arithmetic by calling
 * `measureDesign` directly, with no browser. That is the right place for the
 * physics and the wrong place for this: a model that computes two components
 * correctly and a screen that renders one of them, or renders the wrong row's,
 * is a correct model and a wrong product.
 *
 * So these drive the surface. Every claim below has a specific defect behind
 * it, and three of the four are defects this branch created and then avoided:
 *
 *   THE TWO COMPONENTS   the surface path is exact given the placed size; the
 *                        penetration allowance is an assumption about cloth.
 *                        Printed as one figure a workshop cannot discount the
 *                        half it knows better than we do, so they are printed
 *                        apart — and then they have to ADD UP, or the screen
 *                        has three numbers and two of them are decoration.
 *
 *   THE ROW'S OWN FIGURE `perThread` is sorted by length descending, so entry
 *                        0 is not palette row 0. The obvious repair — match on
 *                        `threadKey` — is ALSO wrong, because two palette
 *                        colours can be nearest the same spool. The test for
 *                        that is to CREATE the collision and watch the two
 *                        rows stay different, which is CLAUDE.md's "a second
 *                        context is the only detector": a key match is correct
 *                        on every design where no two colours collide, which
 *                        is most of them.
 *
 *   SCALE                a sleeve badge and a back panel differ by sixteen
 *                        times in area and used to report identical figures.
 *                        The assertion is on the RATIO, not on a magnitude,
 *                        because a magnitude is satisfied by any two numbers.
 *
 *   THE CAP             `SATIN_CAP_MM` is 10mm and `buildPlan` decides satin
 *                        in design pixels, so three of six presets place a
 *                        column past the engine's own limit. The note has to
 *                        appear at the sizes that exceed it AND stay away from
 *                        the ones that do not — a note that is always on is
 *                        not a measurement.
 */
import { test, expect, type Page } from '@playwright/test';

import postgres from 'postgres';

import { SATIN_CAP_MM } from '../lib/embroidery';
import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/** The same authored artwork the other embroidery specs use: three flat
 * colours in known shares, white being the ground that is lifted away. */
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

async function seedCharacter(org: Seeded): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1)`;
  } finally { await sql.end({ timeout: 5 }); }
}

async function upload(page: Page): Promise<void> {
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await designBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  /* FIRST TOUCH OF ASYNC-RENDERED CONTENT, and a LOWER BOUND so that a file
     swallowed before hydration fails rather than reading an empty plan and
     passing. */
  await expect.poll(async () => {
    const raw = await page.getByTestId('emb-canvas').getAttribute('data-plan');
    return (JSON.parse(raw ?? '{"stitches":0}') as { stitches: number }).stitches;
  }).toBeGreaterThan(200);
}

/**
 * `"1.23 m"` to `1.23`.
 *
 * THE FALLBACK IS OUTSIDE THE PERMITTED RANGE. Every assertion below wants a
 * positive length, so a failed read must produce something no assertion can be
 * satisfied by. `0` would pass `toBeCloseTo(0 + 0)` in the sum test and pass
 * every "these two differ" test as a pair of zeroes.
 */
function metres(text: string | null): number {
  const m = /(-?[\d.]+)\s*m/.exec(text ?? '');
  return m === null ? -1 : Number(m[1]);
}

/** Which palette rows ended up worked, by the index each row renders. The
 * ground is not among them: with background removal on, the biggest colour in
 * this artwork is the white it was drawn on and it is deliberately unstitched. */
async function workedRows(page: Page): Promise<number[]> {
  const boxes = page.locator('[data-testid^="emb-thread-mm-"]');
  /* AUTO-RETRYING FIRST. This artwork has three colours and one ground, so
     two rows are worked — asserted as a count rather than read, because a
     read that lands early returns zero and every loop below would then run
     over nothing and pass. */
  await expect(boxes).toHaveCount(2);
  const ids = await boxes.evaluateAll(
    (nodes) => nodes.map((n) => n.getAttribute('data-testid') ?? ''),
  );
  return ids.map((id) => Number(id.replace('emb-thread-mm-', '')));
}

async function figures(page: Page, i: number): Promise<
  { total: number; surface: number; penetration: number }
> {
  const id = String(i);
  return {
    total: metres(await page.getByTestId(`emb-thread-total-${id}`).textContent()),
    surface: metres(await page.getByTestId(`emb-thread-surface-${id}`).textContent()),
    penetration: metres(await page.getByTestId(`emb-thread-penetration-${id}`).textContent()),
  };
}

test.describe('what each colour costs', () => {
  let seeded: Seeded;

  test.beforeEach(async ({ page, context }) => {
    seeded = await seedOrg('emb-figures');
    await useSession(context, seeded);
    await seedCharacter(seeded);
    await page.goto('/embroidery');
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await upload(page);
  });

  test('every worked colour prints two components that add up to its total', async ({ page }) => {
    const rows = await workedRows(page);
    expect(rows, 'no worked rows, so the loop below would assert nothing').not.toHaveLength(0);

    for (const i of rows) {
      const f = await figures(page, i);
      expect(f.surface, `row ${String(i)} printed no surface figure`).toBeGreaterThan(0);
      expect(f.penetration, `row ${String(i)} printed no penetration figure`).toBeGreaterThan(0);
      /* Three figures each rounded to 2dp, so the sum can be out by 0.015.
         The tolerance is derived from the printing, not chosen to pass. */
      expect(
        f.surface + f.penetration,
        `row ${String(i)}: ${String(f.surface)} + ${String(f.penetration)} is not the `
        + `${String(f.total)} the row calls the total, so one of the three is decoration`,
      ).toBeCloseTo(f.total, 1);
    }
  });

  test('the figures tell the colours apart', async ({ page }) => {
    const rows = await workedRows(page);
    const totals = [];
    for (const i of rows) totals.push((await figures(page, i)).total);

    expect(totals.length, 'nothing to compare').toBeGreaterThan(1);
    /* A screen that prints the SAME figure on every row satisfies the sum test
       above perfectly. This artwork is a disc and a bar, which are not the
       same amount of work, so two identical figures mean the apportionment is
       not reaching the rows. */
    expect(
      new Set(totals.map((t) => t.toFixed(2))).size,
      `every row reports ${String(totals[0])} m — the figures are not per colour`,
    ).toBeGreaterThan(1);
  });

  test('two colours on one cone keep their own figures', async ({ page }) => {
    const rows = await workedRows(page);
    expect(rows.length, 'need two worked rows to collide them').toBe(2);
    const [a, b] = rows as [number, number];

    const before = await figures(page, a);

    /* THE COLLISION, CREATED ON PURPOSE. Matching a row to its figures by
       thread key is correct until two rows hold the same key, and then both
       rows render whichever entry `find` reached first. */
    await page.getByTestId(`emb-thread-${String(a)}-red`).click();
    await page.getByTestId(`emb-thread-${String(b)}-red`).click();

    /* Both rows say so. A buying figure that has to be added to another one is
       a different fact from a buying figure, and nothing else on screen says
       the two lines are one cone. */
    await expect(page.getByTestId(`emb-thread-shared-${String(a)}`)).toBeVisible();
    await expect(page.getByTestId(`emb-thread-shared-${String(b)}`)).toBeVisible();

    const fa = await figures(page, a);
    const fb = await figures(page, b);
    expect(
      fa.total,
      'both rows now report the same length for one cone, which is what a '
      + 'key-matched lookup does: the two rows cover different amounts of the '
      + 'artwork and cannot consume the same thread',
    ).not.toBeCloseTo(fb.total, 2);

    /* And the collision changed only the SPOOL, not the work. A thread picker
       that moved the quantity would mean the figures follow the cone rather
       than the colour. */
    expect(fa.total, 'choosing a different spool changed how much thread the '
      + 'same marks take').toBeCloseTo(before.total, 1);
  });

  test('every figure grows with the area, not with the width', async ({ page }) => {
    await page.getByTestId('emb-placement-sleeve').click();
    const rows = await workedRows(page);
    const small = [];
    for (const i of rows) small.push(await figures(page, i));

    await page.getByTestId('emb-placement-back').click();
    /* The figures are recomputed on the client from the same plan, so this
       waits for the rendered value to move rather than reading straight after
       a click. */
    await expect
      .poll(async () => (await figures(page, rows[0] ?? 0)).total)
      .toBeGreaterThan((small[0]?.total ?? 0) * 2);

    const big = [];
    for (const i of rows) big.push(await figures(page, i));

    expect(small.length, 'no rows measured').toBeGreaterThan(0);
    for (let k = 0; k < rows.length; k += 1) {
      const s = small[k];
      const l = big[k];
      if (s === undefined || l === undefined) throw new Error('row vanished between placements');
      /*
       * SLEEVE 0.11 TO BACK 0.44 IS FOUR TIMES THE WIDTH AND SIXTEEN TIMES THE
       * AREA. Thread follows the area, because the density is held in real
       * millimetres — which is what re-digitising does, and what the engine's
       * own 10mm satin cap implies. A ratio near 4 would mean the screen
       * reports a design filled sixteen times more sparsely the larger it is
       * placed, and a workshop quoting from it runs short by that factor.
       */
      expect(
        l.total / s.total,
        `row ${String(rows[k])} scaled by ${(l.total / s.total).toFixed(1)}x from a sleeve `
        + 'to a back. 4x means thread is following the WIDTH and the estimate '
        + 'is short on every large placement.',
      ).toBeCloseTo(16, 0);
      /* Both components scale, or the split drifts from the total it sums to
         at exactly the sizes that matter most. */
      expect(l.surface / s.surface, `row ${String(rows[k])}: surface`).toBeCloseTo(16, 0);
      expect(l.penetration / s.penetration, `row ${String(rows[k])}: penetration`)
        .toBeCloseTo(16, 0);
    }
  });

  test('the satin cap is announced where it is passed and nowhere else', async ({ page }) => {
    await page.getByTestId('emb-placement-sleeve').click();
    /* A 53mm sleeve badge puts the widest column at about 5mm. The note must
       be ABSENT — a warning that is always on measures nothing, and this is
       the half of the claim that an always-on note would fake. */
    await expect(page.getByTestId('emb-satin-cap-note')).toBeHidden();

    await page.getByTestId('emb-placement-back').click();
    await expect(page.getByTestId('emb-satin-cap-note')).toBeVisible();

    const column = Number(
      /([\d.]+)/.exec(await page.getByTestId('emb-satin-column').textContent() ?? '')?.[1] ?? -1,
    );
    expect(column, 'the note appeared without a measured column in it')
      .toBeGreaterThan(SATIN_CAP_MM);

    /* AND IT COMES BACK OFF. A note that latches is a note about history. */
    await page.getByTestId('emb-placement-sleeve').click();
    await expect(page.getByTestId('emb-satin-cap-note')).toBeHidden();
  });

  test('the all-colours total is the sum of the two parts printed under it', async ({ page }) => {
    await expect(page.getByTestId('emb-thread-split')).toBeVisible();
    const total = metres(await page.getByTestId('emb-thread-total').textContent());
    const surface = metres(await page.getByTestId('emb-surface-total').textContent());
    const penetration = metres(await page.getByTestId('emb-penetration-total').textContent());

    expect(surface, 'no surface total').toBeGreaterThan(0);
    expect(penetration, 'no penetration total').toBeGreaterThan(0);
    expect(
      surface + penetration,
      'the summary strip prints a total that is not its own two parts added up',
    ).toBeCloseTo(total, 1);

    /* THE ASSUMPTION IS NAMED BESIDE THE FIGURE IT MOVES. Without it the
       penetration metre is a number with no provenance, which is the thing
       this surface refuses to print. */
    await expect(page.getByTestId('emb-penetration-basis')).toContainText('0.5 mm');
  });

  test('the sum of the rows is the all-colours total', async ({ page }) => {
    const rows = await workedRows(page);
    let sum = 0;
    for (const i of rows) sum += (await figures(page, i)).total;
    expect(rows, 'nothing summed').not.toHaveLength(0);

    const total = metres(await page.getByTestId('emb-thread-total').textContent());
    /*
     * THE ROWS ARE AN APPORTIONMENT AND THE TOTAL IS EXACT, so they are not
     * required to be equal to the last millimetre — the spans per row are
     * rounded and the shares are taken from span length rather than from the
     * mask. They ARE required to be the same quantity: a workshop that orders
     * row by row must end up with what the summary said the design takes.
     *
     * 2% is the apportionment's own rounding, not a tolerance chosen to pass:
     * at most one span per row is lost to Math.round, against thousands.
     */
    expect(
      sum,
      `the rows add to ${sum.toFixed(2)} m and the summary says ${total.toFixed(2)} m. `
      + 'A workshop ordering row by row would buy a different amount from one '
      + 'reading the total.',
    ).toBeGreaterThan(total * 0.98);
    expect(sum).toBeLessThan(total * 1.02);
  });
});
