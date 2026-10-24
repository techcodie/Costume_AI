/**
 * ══ NUMERIC BODY MEASUREMENTS — PHASE 4 ══
 *
 * The body stops being described in proportions of a reference and starts being
 * described in centimetres and inches. Three claims carry the phase:
 *
 *   1. every measurement says what KIND of quantity it is, and they are not
 *      interchangeable — a bust is a loop, a shoulder is a span, a stature is
 *      a vertical;
 *   2. the number is the SPECIFICATION's, not a second copy of it, so editing
 *      here is editing the same measurement the table and the croquis read —
 *      which is where persistence comes from;
 *   3. nothing turns a circumference into a front width.
 *
 * ── WHY THE PERSISTENCE TEST RELOADS ──
 *
 * A value that survives a tab switch has proved only that React kept it. The
 * claim is that it reached the database, and the only honest way to show that
 * is to throw the page away and ask the server again.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1400, height: 1400 } });

const GW = 40;
const GH = 56;
const CM_PER_INCH = 2.54;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

async function newSpec(page: Page, name: string): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  return page.url();
}

/** Draw one measurement and tag it to a region, through the real controls. */
async function measure(page: Page, row: number, key: string, region: string): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, row);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, 12, row),
  ]);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    page.getByTestId(`region-${key}`).selectOption(region),
  ]);
}

async function openMeasure(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-points').click();
  await page.getByTestId('body-point-tool-measure').click();
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
}

const field = (page: Page, id: string) => page.getByTestId(`body-measure-input-${id}`);
const note = (page: Page, id: string) => page.getByTestId(`body-measure-note-${id}`);
const kind = (page: Page, id: string) => page.getByTestId(`body-measure-kind-${id}`);

test.describe('numeric body measurements', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-measure'));
  });

  test('every measurement declares what kind of quantity it is', async ({ page }) => {
    await newSpec(page, 'Semantics');
    await openMeasure(page);

    /*
     * THE CENTRAL CLAIM OF THE PHASE. A bust and a shoulder width are not the
     * same kind of number, and a model that called both "width" would be the
     * horizontal-pixel-distance mistake wearing a unit.
     */
    await expect(kind(page, 'height')).toHaveText('Height');
    await expect(kind(page, 'shoulder-width')).toHaveText('Width');
    await expect(kind(page, 'bust')).toHaveText('Circumference');
    await expect(kind(page, 'upper-bust')).toHaveText('Circumference');
    await expect(kind(page, 'under-bust')).toHaveText('Circumference');
    await expect(kind(page, 'waist')).toHaveText('Circumference');
    await expect(kind(page, 'hip')).toHaveText('Circumference');
    await expect(kind(page, 'thigh')).toHaveText('Circumference');
    await expect(kind(page, 'arm')).toHaveText('Point to point');
    await expect(kind(page, 'leg-length')).toHaveText('Vertical distance');

    /* All ten are present — the guard, so the assertions above cannot be
       satisfied by a panel that renders three fields. (Nine in Phase 4; leg
       length arrived with the Phase 5 vertical model.) */
    await expect(page.locator('.bodypt__measure-field')).toHaveCount(10);

    /* Grouped as the character form is — Basic, Upper body, Lower body — with
       every field still under its own id, and the body type in Basic. */
    const inSection = async (section: string, count: number): Promise<(string | null)[]> => {
      const fields = page.getByTestId(`body-measure-section-${section}`).locator('.bodypt__measure-field');
      await expect(fields).toHaveCount(count);
      return fields.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    };
    expect(await inSection('basic', 1)).toEqual(['body-measure-height']);
    await expect(page.getByTestId('body-measure-section-basic').getByTestId('body-type')).toBeVisible();
    expect(await inSection('upper', 6)).toEqual([
      'body-measure-shoulder-width', 'body-measure-upper-bust', 'body-measure-bust',
      'body-measure-under-bust', 'body-measure-waist', 'body-measure-arm',
    ]);
    expect(await inSection('lower', 3)).toEqual([
      'body-measure-hip', 'body-measure-thigh', 'body-measure-leg-length',
    ]);
    await expect(page.getByRole('group', { name: 'Upper body measurements' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Lower body measurements' })).toBeVisible();

    /* And the surface states what the front width it shows actually is. */
    await expect(page.getByTestId('body-measure-note')).toContainText('projection');
    await expect(page.getByTestId('body-measure-note'))
      .toContainText('never the circumference itself');
  });

  test('a value is edited as a number, in the unit on screen', async ({ page }) => {
    await newSpec(page, 'Numbers');
    await measure(page, 12, 'AB', 'chest');
    await openMeasure(page);

    /* The measurement drawn above is 10 grid units at the spec's default
       scale, and the panel reads it in inches. Whatever it is, it is the same
       number the table holds — asserted below by changing it. */
    await expect(page.getByTestId('body-measure-unit-bust')).toHaveText('in');

    /* The brief's own example: a bust of 36in taken to 38in. */
    await field(page, 'bust').fill('36');
    await expect.poll(async () => field(page, 'bust').inputValue()).toBe('36');
    await field(page, 'bust').fill('38');
    await field(page, 'bust').blur();

    /* 38in is 96.5cm, and the panel round-trips it rather than storing the
       inches somebody typed — one canonical unit, converted for display. */
    await page.getByTestId('body-grid-unit-cm').click();
    await expect(page.getByTestId('body-measure-unit-bust')).toHaveText('cm');
    await expect.poll(async () => Number(await field(page, 'bust').inputValue()))
      .toBeCloseTo(38 * CM_PER_INCH, 1);
  });

  test('the body starts in the specification’s unit, and follows it', async ({ page }) => {
    await newSpec(page, 'Units follow');
    await measure(page, 12, 'AB', 'chest');
    await page.getByTestId('actor-mode-points').click();
    await page.getByTestId('body-point-tool-measure').click();
    await expect(page.getByTestId('body-measure-bar')).toBeVisible();

    /* A new specification is in centimetres, and the body panels say so too.
       They used to start in inches whatever the header said, so one number
       changed unit between two parts of the same page. */
    await expect(page.getByTestId('spec-unit-current')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('spec-unit-standard')).toHaveAttribute('data-unit', 'cm');
    await expect(page.getByTestId('body-measure-unit-bust')).toHaveText('cm');
    await expect(page.getByTestId('body-grid-unit-cm')).toHaveAttribute('aria-pressed', 'true');

    /* Changing the header changes the body with it — both directions. US is
       inches, UK is centimetres. */
    await page.getByTestId('spec-unit-us').click();
    await expect(page.getByTestId('body-measure-unit-bust')).toHaveText('in');
    await expect(page.getByTestId('body-grid-unit-in')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('spec-unit-uk').click();
    await expect(page.getByTestId('body-measure-unit-bust')).toHaveText('cm');
    await expect(page.getByTestId('body-grid-unit-cm')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a measurement edited here is the specification\'s own, and survives a reload', async ({ page }) => {
    const url = await newSpec(page, 'Persistence');
    await measure(page, 12, 'AB', 'chest');
    await openMeasure(page);

    await expect(note(page, 'bust')).toContainText('Saved on this specification');
    await field(page, 'bust').fill('38');
    await field(page, 'bust').blur();
    /* The write is debounced and batched — wait for it to actually leave. */
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');

    /*
     * THROW THE PAGE AWAY AND ASK AGAIN. Anything short of this proves only
     * that React held the value.
     */
    await page.goto(url);
    await openMeasure(page);
    await expect.poll(async () => Number(await field(page, 'bust').inputValue()))
      .toBeCloseTo(38, 1);

    /* And it is ONE number, not two: the measurement table shows it as well.
       This is a generic size chart, so the table's field is the BASE-size cell
       (`value-…` exists only in character mode), read in the spec's own unit —
       centimetres. 38in is 96.52cm, stored at the product's one decimal. */
    await expect(page.getByTestId('base-AB')).toHaveValue(/^96\.5/);
  });

  test('a measurement with no home in the stored vocabulary says so — and one with a home does not', async ({ page }) => {
    await newSpec(page, 'Unstored');
    await openMeasure(page);

    /*
     * TWO DIFFERENT ABSENCES, AND THEY MUST NOT READ THE SAME.
     *
     * Leg length has nowhere to be filed — `BodyRegion` has no vertical for
     * it — so that is a schema limit to report. Everything else has a region
     * and simply nothing tagged to it yet — a measurement to go and take.
     * Telling somebody no column exists when one is waiting for them is a
     * small false statement, and small false statements are how a surface
     * stops being believed.
     *
     * Height and the two bust bands moved from the first group to the second
     * with 0068. They are places a tape goes now, so the note sends a person
     * to the table instead of telling them the product cannot keep it.
     */
    await expect(note(page, 'leg-length')).toContainText('no column stores it yet');

    for (const id of ['height', 'upper-bust', 'under-bust', 'waist', 'hip']) {
      await expect(note(page, id)).toContainText('add a measurement in the table');
      await expect(note(page, id)).not.toContainText('no column stores it yet');
    }

    /* An unmeasured measurement is still a real number for the session. */
    await field(page, 'height').fill('70');
    await expect.poll(async () => field(page, 'height').inputValue()).toBe('70');
  });

  test('height and the bust bands are stored where every other measurement is, and survive a reload', async ({ page }) => {
    /*
     * THE CENTRAL CLAIM OF 0068. Before it the `region-…` select had no
     * 'height' option, the API refused the word, and the Body tab's Height was
     * a number the session held and the page forgot. The proof is the one the
     * chest test above uses: throw the page away and ask the server again.
     */
    const url = await newSpec(page, 'Stature');
    await measure(page, 12, 'AB', 'height');
    await measure(page, 16, 'CD', 'upper-bust');
    await measure(page, 20, 'EF', 'under-bust');
    await openMeasure(page);

    const patched = () => page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');
    const stored: ReadonlyArray<readonly [string, string]> = [['height', '66'], ['upper-bust', '34'], ['under-bust', '30']];
    for (const [id, inches] of stored) {
      await expect(note(page, id)).toContainText('Saved on this specification');
      await field(page, id).fill(inches);
      await field(page, id).blur();
      /* The write is debounced and batched — wait for it to actually leave. */
      await patched();
    }

    await page.goto(url);
    await openMeasure(page);
    for (const [id, inches] of stored) {
      await expect(note(page, id)).toContainText('Saved on this specification');
      await expect.poll(async () => Number(await field(page, id).inputValue())).toBeCloseTo(Number(inches), 1);
    }
    /* ONE number, not two: the table's base cell carries the height, in the
       specification's own unit. 66in is 167.64cm at the product's one decimal. */
    await expect(page.getByTestId('base-AB')).toHaveValue(/^167\.6/);
  });

  test('a height stored on one specification is not on another', async ({ page }) => {
    await newSpec(page, 'Tall');
    await measure(page, 12, 'AB', 'height');
    await openMeasure(page);
    await field(page, 'height').fill('70');
    await field(page, 'height').blur();
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');

    /* A second specification in the same org: the region exists for it too,
       and nothing is tagged to it — its own absence, not the first one's number. */
    await newSpec(page, 'Short');
    await openMeasure(page);
    await expect(note(page, 'height')).toContainText('add a measurement in the table');
    await expect(field(page, 'height')).toHaveValue('');
  });

  test('a value that could not be a body is refused, not clamped', async ({ page }) => {
    await newSpec(page, 'Validation');
    await measure(page, 12, 'AB', 'chest');
    await openMeasure(page);

    await field(page, 'bust').fill('36');
    await field(page, 'bust').blur();

    /* 920in where 92cm was meant is a plausible keystroke. Clamping it to the
       bound would put a measurement on a fitting sheet that nobody took, so it
       is refused and the message names the likeliest cause. */
    await field(page, 'bust').fill('920');
    await expect(page.getByTestId('body-measure-error-bust')).toContainText('check the unit');
    await expect(field(page, 'bust')).toHaveAttribute('aria-invalid', 'true');

    await field(page, 'bust').fill('2');
    await expect(page.getByTestId('body-measure-error-bust')).toContainText('check the unit');

    await field(page, 'bust').fill('xyz');
    await expect(page.getByTestId('body-measure-error-bust')).toContainText('Enter a number');

    /* THE REFUSED VALUES NEVER REACHED THE MODEL — and leaving the field no
       longer hides that they were refused. The typed text and the reason stay
       until the next edit (a refusal that vanished on blur was indistinguishable
       from a value that was never typed); what is STORED is still 36in. */
    await field(page, 'bust').blur();
    await expect(field(page, 'bust')).toHaveValue('xyz');
    await expect(page.getByTestId('body-measure-error-bust')).toContainText('Enter a number');
    await expect(field(page, 'bust')).toHaveAttribute('aria-invalid', 'true');
    const raw = await page.getByTestId('body-point-canvas').getAttribute('data-body');
    const measured = (JSON.parse(raw ?? '{"measured":{}}') as { measured: Record<string, number> }).measured;
    expect(measured['bust']).toBeCloseTo(36 * 2.54, 1);
    /* The next edit clears it, and a valid one is what the field keeps. */
    await field(page, 'bust').fill('36');
    await field(page, 'bust').blur();
    await expect(page.getByTestId('body-measure-error-bust')).toHaveCount(0);
    await expect.poll(async () => Number(await field(page, 'bust').inputValue()))
      .toBeCloseTo(36, 1);
  });

  test('a circumference is never a front width', async ({ page }) => {
    await newSpec(page, 'Girth');
    await measure(page, 12, 'AB', 'chest');
    await openMeasure(page);

    /* In CENTIMETRES, deliberately. The claim is about halving, and inches
       would put the product's cm rounding in the way: 36in is stored as 91.4cm
       and its half reads 17.99in — correct, and a test of the rounding rather
       than of the half. */
    await page.getByTestId('body-grid-unit-cm').click();
    await field(page, 'bust').fill('92');
    await field(page, 'bust').blur();

    /*
     * HALF A GIRTH IS OFFERED, AND IT IS NAMED A HALF.
     *
     * 92cm round the body is 46cm of loop per side. The body is NOT 46cm wide
     * across the front — the loop goes round a shape with depth. Since Phase 5
     * the surface does offer a front width, and the claim moves with it: that
     * width is labelled a PROJECTION, and it is narrower than the half girth,
     * because an elliptical section with depth is narrower than a flat ribbon.
     */
    await expect(note(page, 'bust')).toContainText('half 46cm');
    await expect(note(page, 'bust')).toContainText('(projected)');
    const text = (await note(page, 'bust').textContent()) ?? '';
    const front = Number(/front ≈ ([\d.]+)cm/.exec(text)?.[1] ?? 'NaN');
    expect(front).toBeGreaterThan(0);
    expect(front).toBeLessThan(46);
    /* A width is already a width, and a stature has none — neither is ever
       shown as a projection. */
    await expect(note(page, 'shoulder-width')).not.toContainText('projected');

    /* A stature has no half, because half a height is not a quantity anybody
       measures — offering one would invite it to be drawn. */
    await field(page, 'height').fill('170');
    await expect(note(page, 'height')).not.toContainText('half');
    await expect(note(page, 'shoulder-width')).not.toContainText('half');
  });

  test('several measurements on one region are reported, not silently averaged into', async ({ page }) => {
    await newSpec(page, 'Ambiguous');
    await measure(page, 12, 'AB', 'chest');
    await measure(page, 16, 'CD', 'chest');
    await openMeasure(page);

    /* The drawing needs one number per region and takes the mean. A mean has
       no single home to write back to, so picking one of them would put a
       typed value into whichever row happened to sort first. */
    await expect(note(page, 'bust')).toContainText('Several measurements carry this region');
    await expect(field(page, 'bust')).toBeDisabled();
  });

  test('the numeric panel leaves the other surfaces working', async ({ page }) => {
    await newSpec(page, 'Coexistence');
    await measure(page, 12, 'AB', 'chest');
    await openMeasure(page);
    await field(page, 'bust').fill('38');
    await field(page, 'bust').blur();
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');

    /* The croquis reads the same measurement, so it must have moved with it. */
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('body-simulation-panel')).toBeVisible();

    /* And the photo projection still draws. */
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();

    /* Place and Shape are untouched by the new tool. */
    await page.getByTestId('actor-mode-points').click();
    await page.getByTestId('body-point-tool-shape').click();
    await expect(page.getByTestId('body-shape-bar')).toBeVisible();
    await page.getByTestId('body-point-tool-place').click();
    await expect(page.getByTestId('body-point-left-shoulder')).toBeEnabled();
  });
});
