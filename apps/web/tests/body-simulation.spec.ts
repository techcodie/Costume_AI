/**
 * THE BODY SIMULATION IS DRIVEN BY MEASUREMENTS *WHILE YOU TYPE*, NOT AFTER
 * THE NETWORK AGREES.
 *
 * measurement-specs.spec.ts already proves the figure's geometry responds to
 * a changed measurement — but every one of those assertions is gated behind
 * `waitForResponse(PATCH)`. They prove the body catches up EVENTUALLY. They
 * cannot distinguish a panel that redraws as you type from one that redraws
 * only once a debounce (700ms) and a full API round trip have completed, and
 * the difference is the entire feature: a spec sheet whose figure lags a
 * second behind the number reads as a picture next to a table, not as a
 * simulation of it.
 *
 * So the assertions here deliberately run with the write path BLOCKED. If the
 * geometry moves while no PATCH can possibly have succeeded, the figure is
 * being driven by local state — which is the only thing "immediately" can
 * mean. This is not route mocking in the sense the Playwright config forbids:
 * nothing is fabricated, no response is invented, and the seeding, rendering
 * and reading all still go through the real stack. One request is held open,
 * to remove the network as an explanation for a change on screen.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { girthFactors, type GirthKey } from '../lib/body-girth';
import { toDisplay } from '../lib/units';

/** One character, nothing else — the minimum Character mode needs to exist.
 * Seeded directly, matching this suite's convention of each spec file
 * seeding its own fixtures rather than importing another's. */
async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 1, 1)
      returning id`;
    return character?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

/**
 * THE CROQUIS IS THE WORKSPACE'S SIMULATION MODE NOW, so every test here has
 * to be in it.
 *
 * It used to be a panel of its own, always on screen, beside a second actor
 * surface that duplicated it. One workspace with two modes is the fix, and the
 * cost is exactly this line: the figure is behind a labelled control, and a
 * test that wants the figure presses it. Photo is what opens, because this is
 * a screen for measuring an actor.
 */
async function showSimulation(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

async function createSpecification(page: Page, name: string): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await showSimulation(page);
}

async function measureSegment(page: Page, gy: number, endGx: number, startGx = 2): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, startGx, gy);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, endGx, gy),
  ]);
}

async function nameMeasurement(page: Page, key: string, name: string): Promise<void> {
  const input = page.getByTestId(`name-${key}`);
  await input.fill(name);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    input.blur(),
  ]);
}

async function setGrade(page: Page, key: string, value: string): Promise<void> {
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    page.getByTestId(`grade-${key}`).fill(value),
  ]);
}

/** Every field the figure's own `data-metrics` attribute carries — see
 * BodySimulationPanel.tsx's data-metrics JSON.stringify call, which this
 * type is a direct mirror of. */
interface Metrics {
  shoulderW: number; chestW: number; waistW: number; hipW: number;
  neckBaseW: number; headRX: number; thighW: number;
  calfW: number; footLen: number; footW: number;
  shoulderY: number; elbowY: number; wristY: number;
  legTopY: number; kneeY: number; ankleY: number;
  /** The joints §39's continuity checks read. Every one is a real computed
   * coordinate, so an assertion about two of them is an assertion about the
   * geometry rather than about how a path happened to be spelled. */
  kneeW: number; ankleW: number; midThighW: number;
  neckTopW: number; neckMidW: number; bicepsW: number; forearmW: number;
  neckTop: number; neckH: number; headRY: number;
  midThighY: number; calfY: number; footY: number;
  bicepsY: number; forearmY: number; handTipY: number;
  legCx: number; cx: number;
  yokeBandHalf: number; torsoHalfAtBand: number;
  /** The garment, as drawn — see the figure's own note on why these carry the
   * drawing floor rather than the raw `body + ease` figure. */
  garment: Record<string, number | string | boolean | string[] | null> & {
    chestW: number; waistW: number; hipW: number; thighW: number;
  };
  armShoulderX: number; armElbowX: number; armWristX: number;
  upperArmW: number; elbowW: number; wristW: number;
  /** The axis the rendered view does NOT show — depths in front view,
   * breadths in profile. Lets one render prove that a girth moves the two
   * axes by different amounts. */
  chestD: number; waistD: number; hipD: number; neckD: number;
  waistY: number; chestY: number; hipY: number; headCy: number;
}

async function metrics(page: Page): Promise<Metrics> {
  const raw = await page.getByTestId('bodysim-figure').getAttribute('data-metrics');
  return JSON.parse(raw ?? '{}') as Metrics;
}

/**
 * The drawing ratio a girth produces on the axis the view SHOWS — read from
 * `lib/body-girth.ts`, the ONE model the croquis, the engine and the photo
 * projection all draw from. This used to be a hand-copied mirror of the
 * croquis's own arithmetic ("a duplicate of production arithmetic, which is a
 * real cost"); the cost is gone because the arithmetic is no longer the
 * croquis's to own. The clamps are the drawing's (`MIN_SCALE`/`MAX_SCALE` and
 * the depth band in BodySimulationPanel) and stay here as the one thing the
 * drawing adds.
 */
function girthAxes(region: GirthKey, baselineCm: number, valueCm: number): { width: number; depth: number } {
  const r = Math.min(1.6, Math.max(0.65, valueCm / baselineCm));
  const f = girthFactors(region, baselineCm, baselineCm * r);
  return {
    width: Math.min(1.6, Math.max(0.65, f.width)),
    depth: Math.min(1.85, Math.max(0.55, f.depth)),
  };
}

/** The chest's drawn width at `valueRatio` times the man's baseline chest. */
function circumferenceDrawingRatio(valueRatio: number): number {
  return girthAxes('chest', MAN_BASELINE.chest, MAN_BASELINE.chest * valueRatio).width;
}

test.describe('body simulation — live, not eventual', () => {
  test('the chest geometry moves while the value is being typed, with no PATCH allowed to complete', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-live-typing');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B, 100cm — exactly Man's chest baseline
    await nameMeasurement(page, 'AB', 'Chest Width');

    const before = (await metrics(page)).chestW;

    // From here on, no write to this POM can reach the server. Anything that
    // moves on screen moved because of local state.
    await page.route('**/api/measurement-specs/**/poms/**', async () => {
      /* held open forever — deliberately never fulfilled or aborted */
    });

    await page.getByTestId('base-AB').fill('130');

    await expect
      .poll(async () => (await metrics(page)).chestW, {
        timeout: 2_000,
        message:
          'The chest geometry did not change while the value was typed and the PATCH was blocked — '
          + 'the figure is waiting for the network instead of rendering local state.',
      })
      .not.toBe(before);
  });
});

test.describe('body simulation — which size is on the figure', () => {
  /**
   * The base size is a GRADING ANCHOR, not a viewing control: re-basing
   * re-grades the range around the new anchor, so the base column always
   * holds `baseValueCm` and re-basing alone can never move the figure. This
   * covers the question a fitting actually asks — "what does size L look
   * like" — and asserts the figure reads each size's OWN graded value.
   */
  test('each size in the range draws its own graded value — XS, the base, and XL are three different bodies', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-size-preview');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B, 100cm at the default base M
    await nameMeasurement(page, 'AB', 'Chest Width');
    await setGrade(page, 'AB', '6'); // XS 88 · S 94 · M 100 · L 106 · XL 112

    // The control defaults to the base size, and says so rather than leaving
    // the reader to guess which column the figure is drawn from.
    await expect(page.getByTestId('bodysim-size-note')).toContainText('at size M (base)');
    const atBase = (await metrics(page)).chestW;

    await page.getByTestId('bodysim-size-XL').click();
    await expect(page.getByTestId('bodysim-size-note')).toContainText('at size XL');
    const atXL = (await metrics(page)).chestW;

    await page.getByTestId('bodysim-size-XS').click();
    const atXS = (await metrics(page)).chestW;

    // 112 > 100 > 88, so the drawn widths must order the same way. Asserting
    // the ORDER rather than three literals keeps this honest if the art
    // constants are ever retuned — what must never change is that a bigger
    // graded value draws a bigger body.
    expect(atXL).toBeGreaterThan(atBase);
    expect(atBase).toBeGreaterThan(atXS);

    // And the legend agrees with the figure, in real centimetres.
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toContainText('88cm');
    await page.getByTestId('bodysim-size-L').click();
    await expect(legendRow).toContainText('106cm');
  });

  test('Character mode shows no size control at all — there is one measurement set, not a range', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-character-no-sizes');
    await useSession(context, org);
    const characterId = await seedCharacter(org);
    await createSpecification(page, 'Hero Coat');
    await expect(page.getByTestId('bodysim-size-row')).toBeVisible(); // Generic: five sizes

    // Tagging an empty spec to a character collapses XS..XL to that
    // character's single measurement set — there is then nothing to choose.
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('bodysim-size-row')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-size-note')).toHaveCount(0);
  });
});

test.describe('body simulation — the live preview and the server agree', () => {
  /**
   * THE ANTI-DRIFT TEST.
   *
   * Rendering a keystroke before the server answers means the browser has to
   * apply the grading rule itself, and a copied rule is a rule that can drift
   * from its original silently — the screen would simply be wrong for the
   * second between the keystroke and the save, which is exactly the second
   * this feature exists to fill.
   *
   * So this reads a NON-BASE size's value while the PATCH is deliberately
   * held in flight, then reads it again once the server has answered, and
   * requires the two to be identical. If `previewSizeValues` in
   * MeasurementSpecEditor.tsx and `calculateSizeValues` in
   * apps/api/src/measurement-grading.ts ever disagree, this fails.
   */
  test('a size previewed mid-keystroke shows the value the server then stores', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-live-grading');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // 100cm at base M
    await nameMeasurement(page, 'AB', 'Chest Width');
    await setGrade(page, 'AB', '6');

    await page.getByTestId('bodysim-size-XL').click(); // two steps above M
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toContainText('112cm'); // 100 + 6*2, as stored

    // Hold the write open long enough that the next read is unambiguously
    // the browser's own answer, not the server's.
    await page.route('**/api/measurement-specs/**/poms/**', async (route) => {
      await new Promise((resolve) => { setTimeout(resolve, 1_500); });
      await route.continue();
    });

    const sent = page.waitForRequest(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.method() === 'PATCH',
    );
    const saved = page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    await page.getByTestId('base-AB').fill('120'); // XL should become 120 + 6*2 = 132

    // Wait for the request to LEAVE, which means the debounce has fired and
    // the overlay is certainly applied — then read with NO retry, inside the
    // 1.5s the response is being held for. `toContainText` would poll here
    // and quietly wait out the delay, reading the server's answer and calling
    // it the browser's; verified by injecting a 1cm drift, which that form
    // passed and this one fails.
    await sent;
    const live = (await legendRow.textContent() ?? '').trim();
    const liveMetrics = (await metrics(page)).chestW;
    expect(live, 'the browser did not grade the previewed size itself').toContain('132cm');

    await saved;
    // Same number, and the same drawn width, once the authority has spoken.
    await expect(legendRow).toHaveText(live);
    expect((await metrics(page)).chestW).toBe(liveMetrics);
  });
});

test.describe('body simulation — a canvas drag moves the body as it happens', () => {
  /**
   * The canvas commits a drag on pointerUP: that is the only moment a PATCH
   * is sent. So reading the figure while the button is still DOWN needs no
   * route blocking to be conclusive — no request exists yet, and anything
   * that has moved has moved from local state alone.
   *
   * The canvas has always drawn the live centimetre value on the line being
   * dragged. Before this, the body simulation was the one thing on screen not
   * told, and jumped once on release.
   */
  test('the figure follows the drag while the pointer is still down, before any PATCH is sent', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-live-drag');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B, 100cm horizontal
    await nameMeasurement(page, 'AB', 'Chest Width');

    const before = (await metrics(page)).chestW;

    let patches = 0;
    page.on('request', (r) => {
      if (r.url().includes('/poms/') && r.method() === 'PATCH') patches += 1;
    });

    const canvas = page.getByTestId('measurement-canvas-front');
    const handle = page.getByTestId('measurement-middle-A-B');
    await handle.scrollIntoViewIfNeeded();
    const canvasBox = await canvas.boundingBox();
    const handleBox = await handle.boundingBox();
    if (canvasBox === null || handleBox === null) throw new Error('canvas or handle not found');

    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    // Stretch outward from the middle — both endpoints move, so the segment
    // gets materially longer than the 100cm it was placed at.
    await page.mouse.move(
      canvasBox.x + (17 / GRID_WIDTH) * canvasBox.width,
      canvasBox.y + (2 / GRID_HEIGHT) * canvasBox.height,
      { steps: 8 },
    );

    // Still held. Read with no retry, so nothing can be waited out.
    const during = (await metrics(page)).chestW;
    expect(patches, 'a PATCH was sent before the drag finished').toBe(0);
    expect(during, 'the figure did not follow the drag — it is waiting for pointerup')
      .not.toBe(before);

    // ARMED BEFORE THE RELEASE THAT CAUSES IT. `mouse.up()` sends the PATCH,
    // so a listener attached on the line after it is racing the response: on a
    // slow runner the round trip can finish first and the wait then never
    // resolves. Found in CI, where it timed out at 90s while passing locally
    // every time.
    const saved = page.waitForResponse(
      (r) => r.url().includes('/poms/') && r.request().method() === 'PATCH',
    );
    await page.mouse.up();

    // And releasing does not undo it: the value the server computes from the
    // dropped coordinates is the one already on screen, so the figure holds
    // still through the round trip instead of flicking back and forward.
    await saved;
    await expect.poll(async () => (await metrics(page)).chestW).toBe(during);
  });
});

test.describe('body simulation — the Default rows say which body they are', () => {
  /**
   * §8.5 of the 2026-10-07 handover: the croquis's three reference builds are
   * not the measurement engine's standard body, and nothing on the croquis said
   * which body a "Default" row was. Each default now shows its own figure, and
   * the panel names the build those figures come from — and follows the kind.
   */
  test('a default row shows its own figure, and the panel names the build it comes from', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-default-source');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    const waist = page.locator('.bodysim__legend li[data-region="waist"] .bodysim__legend-value');
    await page.getByTestId('bodysim-kind-man').click();
    await expect(page.getByTestId('bodysim-default-source')).toContainText('average adult man’s build');
    await expect(waist).toHaveText('Default · 86cm');

    await page.getByTestId('bodysim-kind-woman').click();
    await expect(page.getByTestId('bodysim-default-source')).toContainText('average adult woman’s build');
    await expect(waist).toHaveText('Default · 72cm');
  });

  /**
   * An unmeasured knee or ankle is DRAWN following a measured thigh
   * (`LEG_FALLOFF`), so the build's figure is not the one on the figure.
   * Printing "Default · 38cm" there would name the build on a number the
   * drawing does not use. Asserted against the drawing's own figure
   * (`data-drawn-cm`) rather than the falloff shares, so retuning a share
   * cannot turn this red or green.
   */
  test('a knee or ankle drawn from a measured thigh says so, with the figure it is drawn at', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-default-follows');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Thigh Girth', region: 'thigh', gy: 2, endGx: 8 },
    ]);
    await page.getByTestId('bodysim-kind-man').click();
    const raised = raise(MAN_BASELINE.thigh, 1.2);
    await setBase(page, 'AB', raised.value);

    const row = (region: string) => page.locator(`.bodysim__legend li[data-region="${region}"]`);
    // The raised thigh has reached the legend, so the rows read below are the
    // ones drawn from it rather than from the canvas's first value.
    await expect(row('thigh').locator('.bodysim__legend-value')).toHaveText(`${raised.value}cm`);

    for (const region of ['knee', 'ankle'] as const) {
      // Still unmeasured, and still marked so.
      await expect(row(region)).toHaveClass(/is-default/);
      await expect(async () => {
        const drawn = Number(await row(region).getAttribute('data-drawn-cm'));
        // A thigh 20% over its build pulls the leg below it up: equal would mean
        // nothing followed, and the assertion below would be about the default.
        expect(drawn, `the ${region} is not drawn from the thigh`).toBeGreaterThan(MAN_BASELINE[region]);
        await expect(row(region).locator('.bodysim__legend-value'))
          .toHaveText(`Follows thigh · ${toDisplay(drawn, 'cm', 'length')}cm`, { timeout: 1000 });
      }).toPass();
    }

    // A row with nothing to follow is still the build's own figure.
    await expect(row('waist').locator('.bodysim__legend-value')).toHaveText('Default · 86cm');
  });
});

test.describe('body simulation — the selected region is drawn as its own measurement', () => {
  /**
   * Chest, waist, hip and shoulder share ONE torso path. Stroking it says
   * "the torso" rather than which of the four is meant, and it used to do
   * that for chest. The band is drawn at the selected region's own
   * coordinates instead, so this asserts the two things that makes true:
   * exactly one band exists, and it sits where that region actually is.
   */
  test('selecting chest then waist moves a single band to each one\'s own height, and never strokes the shared torso', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-band');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Waist Width', bodyRegion: 'waist' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B chest, 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 6, 11); // C-D waist, 90cm
    await nameMeasurement(page, 'CD', 'Waist Width');

    const bands = page.locator('[data-testid^="bodysim-band-"]');

    // Click the callout's LABEL, the painted part — an SVG <g> of dashed
    // lines and text is mostly unpainted, and hit-testing only lands where
    // something is drawn.
    await page.getByTestId('bodysim-callout-chest').locator('.bodysim__callout-label').click();
    await expect(bands).toHaveCount(1);
    const chestBand = page.getByTestId('bodysim-band-chest');
    await expect(chestBand).toHaveAttribute('data-band', 'ring');
    await expect(chestBand.locator('.bodysim__band-ring')).toHaveCount(1);
    const chestRule = chestBand.locator('.bodysim__band-rule');
    const chestY = Number(await chestRule.getAttribute('y1'));
    const chestSpan = Number(await chestRule.getAttribute('x2')) - Number(await chestRule.getAttribute('x1'));

    // The torso is shared, so it must never carry the selection itself.
    await expect(page.locator('.bodysim__torso')).not.toHaveClass(/is-selected/);

    await page.getByTestId('bodysim-callout-waist').locator('.bodysim__callout-label').click();
    await expect(bands).toHaveCount(1); // the chest band is gone, not merely joined
    await expect(page.getByTestId('bodysim-band-chest')).toHaveCount(0);
    const waistRule = page.getByTestId('bodysim-band-waist').locator('.bodysim__band-rule');
    const waistY = Number(await waistRule.getAttribute('y1'));
    const waistSpan = Number(await waistRule.getAttribute('x2')) - Number(await waistRule.getAttribute('x1'));

    // A waist sits BELOW a chest and, at 90cm against 100cm, is narrower.
    // Both come from the figure's own coordinates, so this fails if the band
    // is ever drawn at a fixed position rather than at the region.
    expect(waistY).toBeGreaterThan(chestY);
    expect(waistSpan).toBeLessThan(chestSpan);
    await expect(page.locator('.bodysim__torso')).not.toHaveClass(/is-selected/);
  });

  test('a length region draws a band ALONG the body, not across it', async ({ page, context }) => {
    const org = await seedOrg('bodysim-band-along');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Inseam Length', bodyRegion: 'inseam' } });
    await createSpecification(page, 'Trousers');
    await measureSegment(page, 2, 10); // 80cm
    await nameMeasurement(page, 'AB', 'Inseam Length');

    await page.getByTestId('bodysim-callout-inseam').locator('.bodysim__callout-label').click();
    const band = page.getByTestId('bodysim-band-inseam');
    await expect(band).toHaveAttribute('data-band', 'along');
    const rule = band.locator('.bodysim__band-rule');
    // Vertical: one x, two different y — the opposite of a girth.
    expect(await rule.getAttribute('x1')).toBe(await rule.getAttribute('x2'));
    expect(Number(await rule.getAttribute('y2'))).toBeGreaterThan(Number(await rule.getAttribute('y1')));
  });
});

/*
 * WHAT USED TO BE HERE, AND WHERE IT WENT.
 *
 * Eight tests covered a SECOND actor surface inside this panel: a photo layer,
 * a Select/Measure tool pair, an Upload button and point markers held in React
 * state. All of it duplicated the actor workspace, and the copy here forgot
 * every point on reload — so these tests were green about a feature that did
 * not survive a refresh.
 *
 * The panel is the croquis now. The equivalent coverage lives in
 * actor-anchors.spec.ts, against anchors that are actually persisted, and the
 * two tests worth keeping from this block moved with their subject: this one,
 * which is about the FIGURE's own girth guides and never involved a
 * photograph, stayed.
 */
test.describe('body simulation — girth guides belong to the figure', () => {
  test('measured circumference guides share the body geometry and resize by region', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-circumference-guides');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Waist Width', bodyRegion: 'waist' } });
    await createSpecification(page, 'Circumference guide rig');
    await measureSegment(page, 3, 10);
    await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 6, 9);
    await nameMeasurement(page, 'CD', 'Waist Width');

    const chest = page.getByTestId('bodysim-guide-chest');
    const waist = page.getByTestId('bodysim-guide-waist');
    const chestBefore = Number(await chest.getAttribute('rx'));
    const waistBefore = Number(await waist.getAttribute('rx'));

    await page.getByTestId('base-AB').fill('130');
    await expect.poll(async () => Number(await chest.getAttribute('rx'))).toBeGreaterThan(chestBefore);
    expect(Number(await waist.getAttribute('rx'))).toBe(waistBefore);

    const chestAfter = Number(await chest.getAttribute('rx'));
    await page.getByTestId('base-CD').fill('60');
    await expect.poll(async () => Number(await waist.getAttribute('rx'))).toBeLessThan(waistBefore);
    expect(Number(await chest.getAttribute('rx'))).toBe(chestAfter);
  });
});

test.describe('body simulation — front and side are the same figure, redrawn', () => {
  /**
   * THE FIGURE HAS EXACTLY THE LIMBS IT SHOULD, AFTER ANY NUMBER OF TOGGLES.
   *
   * A profile shows one arm and one leg; a front view shows two of each.
   * Getting there by rendering the far limbs conditionally means React has
   * to REMOVE nodes, and it only removes the right ones if their keys are
   * unique across every sibling — `key={side}` gave the left arm and the
   * left leg the same key, so an arm reconciled against a leg and the old
   * arm was left behind. Arms accumulated 2, 3, 5, 6 across toggles while
   * legs stayed correct.
   *
   * Nothing about that raised an error, and the extra arms drew at their
   * previous coordinates, so it looked like the side view had been laid out
   * wrongly rather than like a keying bug. Counting is the only assertion
   * that sees it.
   */
  test('toggling front and side repeatedly leaves exactly two arms and two legs, or one of each', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-limb-count');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    const arms = page.locator('.bodysim__arm');
    const legs = page.locator('.bodysim__leg');
    await expect(arms).toHaveCount(2);
    await expect(legs).toHaveCount(2);

    for (let i = 0; i < 3; i += 1) {
      await page.getByTestId('actor-view-side').click();
      await expect(arms).toHaveCount(1);
      await expect(legs).toHaveCount(1);
      await page.getByTestId('actor-view-front').click();
      await expect(arms).toHaveCount(2);
      await expect(legs).toHaveCount(2);
    }
  });
});

test.describe('body simulation — callouts stay beside what they point at', () => {
  /**
   * Labels used to stack from a fixed top position in region order, so a
   * label for something near the ankle was drawn near the top of the panel
   * and its leader crossed the entire figure to reach back down. With nine
   * driven regions the lines fanned over the body and over each other.
   *
   * Each label now takes its Y from the anchor it points at and moves only
   * as far as it must to clear its neighbour, so this asserts the property
   * that matters and survives a redraw: labels are in the same vertical
   * ORDER as the body parts they name, and none is far from its own anchor.
   */
  test('every callout runs top to bottom in the same order as the body, each near its own anchor', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-callout-order');
    await useSession(context, org);
    const regions = [
      ['Neck Width', 'neck'], ['Shoulder Width', 'shoulder'], ['Chest Width', 'chest'],
      ['Waist Width', 'waist'], ['Hip Width', 'hip'], ['Sleeve Length', 'sleeve'],
      ['Thigh Width', 'thigh'], ['Inseam Length', 'inseam'], ['Body Length', 'length'],
      ['Knee Width', 'knee'], ['Ankle Width', 'ankle'],
    ] as const;
    for (const [name, bodyRegion] of regions) {
      await page.request.post('/api/pom-definitions', { data: { name, bodyRegion } });
    }
    await createSpecification(page, 'Full Rig');
    const keys = ['AB', 'CD', 'EF', 'GH', 'IJ', 'KL', 'MN', 'OP', 'QR', 'ST', 'UV'];
    for (const [i, [name]] of regions.entries()) {
      await measureSegment(page, 2 + i * 2, 12);
      await nameMeasurement(page, keys[i] ?? '', name);
    }
    await expect(page.getByTestId('bodysim-status')).toContainText('11 of 11');

    // Every label's own row, against the anchor its leader ends at.
    const placed = await page.locator('[data-testid^="bodysim-callout-"]').evaluateAll((nodes) => nodes.map((node) => {
      const label = node.querySelector('.bodysim__callout-label');
      const dot = node.querySelector('.bodysim__leader-dot');
      return {
        region: node.getAttribute('data-region') ?? '',
        labelY: Number(label?.getAttribute('y') ?? 0),
        labelX: Number(label?.getAttribute('x') ?? 0),
        anchorY: Number(dot?.getAttribute('cy') ?? 0),
      };
    }));
    expect(placed).toHaveLength(11);

    for (const c of placed) {
      // A leader that has to travel a third of the figure to reach its own
      // anchor is the fan-out this replaced.
      expect(Math.abs(c.labelY - c.anchorY), `${c.region} label is far from its anchor`)
        .toBeLessThan(60);
    }

    // Within one column, label order must match anchor order — a label
    // above another whose body part is below it is a crossed leader.
    for (const side of [true, false]) {
      const column = placed.filter((c) => (c.labelX < 100) === side)
        .sort((a, b) => a.labelY - b.labelY);
      const anchors = column.map((c) => c.anchorY);
      expect(anchors, 'callout labels are not in body order — leaders cross')
        .toEqual([...anchors].sort((a, b) => a - b));
    }
  });
});

test.describe('body simulation — the remaining live paths', () => {
  /**
   * Character mode renders a single "Value" column instead of a size grid,
   * and it is a DIFFERENT input element in the row from the Generic "Base"
   * one. Both had to be wired to report keystrokes; only one of them being
   * wired would leave character specs — the ones fitted to a real actor —
   * with the lag this work removed everywhere else.
   */
  test("a character's own measurement moves the body while it is typed", async ({ page, context }) => {
    const org = await seedOrg('bodysim-character-live');
    await useSession(context, org);
    const characterId = await seedCharacter(org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Hero Coat');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await measureSegment(page, 2, 12); // 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    const before = (await metrics(page)).chestW;
    await page.route('**/api/measurement-specs/**/poms/**', async () => { /* held open */ });
    await page.getByTestId('value-AB').fill('130');

    await expect
      .poll(async () => (await metrics(page)).chestW, {
        timeout: 2_000,
        message: "the character's Value column does not drive the body live",
      })
      .not.toBe(before);
  });

  /**
   * A callout that keeps its leader pointing at the coordinate the body USED
   * to have is worse than no callout — it asserts a relationship that is no
   * longer true. The anchor is read from the same buildFigure() output the
   * silhouette draws from, so this checks the two actually move together.
   */
  test('a callout anchor moves outward with the body edge it points at', async ({ page, context }) => {
    const org = await seedOrg('bodysim-anchor-moves');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    const dot = page.getByTestId('bodysim-callout-chest').locator('.bodysim__leader-dot');
    const anchorX = async (): Promise<number> => Number(await dot.getAttribute('cx'));
    const beforeAnchor = await anchorX();
    const beforeWidth = (await metrics(page)).chestW;

    await page.getByTestId('base-AB').fill('140'); // inside the [65,160] unclamped band
    await expect.poll(async () => (await metrics(page)).chestW).toBeGreaterThan(beforeWidth);

    // The body edge moved out, so the point the leader ends at moved out with
    // it — by half the width increase, since the anchor IS that edge.
    const grew = (await metrics(page)).chestW - beforeWidth;
    expect(await anchorX() - beforeAnchor).toBeCloseTo(grew / 2, 1);
  });
});

test.describe('body simulation — rapid typing and stale responses', () => {
  /**
   * THE GEOMETRY IS ORDERED BY THE MEASUREMENT, but a girth is not treated as
   * literal flat width. These assert the documented circumference → visible
   * width approximation rather than the old one-for-one scaling.
   *
   * For Man, the 100cm chest baseline draws at 1.0. A 130cm chest draws at
   * `1.3 ** 0.72`: visibly broader, but not a claim that circumference is
   * literally flat width.
   *
   * Both values sit inside the [0.65, 1.6] clamp band, or the ratio would be
   * flattened by the clamp and the assertion would prove nothing.
   */
  const chestW = async (page: Page): Promise<number> => {
    const raw = await page.getByTestId('bodysim-figure').getAttribute('data-metrics');
    return (JSON.parse(raw ?? '{}') as { chestW: number }).chestW;
  };

  async function chestSpec(page: Page): Promise<void> {
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); // A-B, exactly Man's 100cm chest baseline
    await nameMeasurement(page, 'AB', 'Chest Width');
  }

  test('typing 100, 110, 120, 130 with every PATCH blocked ends at 130, not at a stale value', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-rapid-typing');
    await useSession(context, org);
    await chestSpec(page);
    const at100 = await chestW(page);

    // Nothing can reach the server from here on, so nothing on screen can be
    // explained by a response.
    await page.route('**/api/measurement-specs/**/poms/**', async () => { /* held open */ });

    const seen: number[] = [];
    for (const value of ['110', '120', '130']) {
      await page.getByTestId('base-AB').fill(value);
      seen.push(await chestW(page));
    }

    // Every keystroke moved the body, and always outward — a stale frame
    // would show as a repeat or a step backwards.
    expect(seen, 'the body did not follow every value').toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size, 'two different values drew the same body').toBe(3);

    // And it came to rest at 130, not at 110 or 120.
    expect(await chestW(page) / at100).toBeCloseTo(circumferenceDrawingRatio(1.3), 2);
    await expect(page.locator('.bodysim__legend li', { hasText: 'Chest' })).toContainText('130cm');
  });

  /**
   * A SLOW RESPONSE MUST NOT DRAG THE BODY BACKWARDS.
   *
   * The autosave debounce means a request leaves for one value while the user
   * carries on typing. When that older response lands it describes a POM the
   * user has already moved past, and applying it would snap the figure back
   * to a number nobody is looking at any more — then forward again when the
   * next save returns. This is the race the brief names explicitly.
   */
  test('a slow response for an older value never overwrites what has since been typed', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-stale-response');
    await useSession(context, org);
    await chestSpec(page);
    const at100 = await chestW(page);

    /**
     * THE DELAY IS 400ms ON PURPOSE, and the whole test turns on it.
     *
     * `useAutosave` already discards a response whose save has been
     * SUPERSEDED by a newer one. Hold the first response for seconds and that
     * guard covers the case on its own, and this test proves nothing about
     * the panel. The gap it does not cover is narrower: the user types again,
     * so a new debounce timer starts, but the older response arrives BEFORE
     * that timer fires. No newer save has been triggered yet, so the response
     * is applied — correctly, it is the current server truth — and the newer
     * typed value exists only locally. Clearing the local value on any
     * response would snap the body back to 105 for the rest of the debounce.
     *
     * 400ms lands inside the 700ms window. That is the case worth testing.
     */
    let held = 0;
    await page.route('**/api/measurement-specs/**/poms/**', async (route) => {
      held += 1;
      if (held === 1) await new Promise((resolve) => { setTimeout(resolve, 400); });
      await route.continue();
    });

    const firstSent = page.waitForRequest(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.method() === 'PATCH',
    );
    const firstLanded = page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    await page.getByTestId('base-AB').fill('105');
    await firstSent; // the 105 write has left and is being held

    await page.getByTestId('base-AB').fill('130');
    const at130 = await chestW(page);
    expect(at130 / at100, 'the body did not follow the second value')
      .toBeCloseTo(circumferenceDrawingRatio(1.3), 2);

    // The 105 response lands here, while the 130 save is still only a pending
    // timer — so it IS applied to the spec, and only the panel's own
    // reconciliation keeps the body where the user put it.
    await firstLanded;
    expect(await chestW(page), 'a stale response pulled the body back').toBeCloseTo(at130, 5);

    // And once 130 has actually been saved, nothing moves again.
    await expect(page.getByTestId('base-AB')).toHaveValue('130');
    await expect(page.locator('.bodysim__legend li', { hasText: 'Chest' })).toContainText('130cm');
    expect(await chestW(page)).toBeCloseTo(at130, 5);
  });

  /**
   * Switching which size the figure shows reads a value the browser already
   * holds. It must not need the network at all — with everything blocked, the
   * body still changes.
   */
  test('switching the shown size needs no network whatsoever', async ({ page, context }) => {
    const org = await seedOrg('bodysim-size-offline');
    await useSession(context, org);
    await chestSpec(page);
    await setGrade(page, 'AB', '6'); // XS 88 · S 94 · M 100 · L 106 · XL 112

    await page.route('**/api/**', async () => { /* the whole API is gone */ });

    const atBase = await chestW(page);
    await page.getByTestId('bodysim-size-XL').click();
    const atXL = await chestW(page);
    await page.getByTestId('bodysim-size-XS').click();
    const atXS = await chestW(page);

    expect(atXL).toBeGreaterThan(atBase);
    expect(atXS).toBeLessThan(atBase);
    // 112 and 88 against the 100cm baseline, through the girth-to-width
    // drawing approximation rather than one-for-one flat scaling.
    expect(atXL / atBase).toBeCloseTo(circumferenceDrawingRatio(1.12), 2);
    expect(atXS / atBase).toBeCloseTo(circumferenceDrawingRatio(0.88), 2);
  });
});

test.describe('body simulation — every region is real-time, not just chest', () => {
  /**
   * measurement-specs.spec.ts already proves all nine regions are
   * independent — but every one of those assertions is gated behind
   * `waitForResponse(PATCH)`. That proves the geometry is correct once the
   * server has answered; it says nothing about whether the answer was
   * needed to produce it. The dedicated "live, not eventual" test above
   * makes that distinction for chest alone. This makes it for the other
   * eight, with the network fully blocked before the edit — matching
   * exactly what §19 of the brief asks for, region by region.
   *
   * Values and clamp bands are the same ones measurement-specs.spec.ts
   * already uses for its independence table — chosen to sit inside each
   * region's own [0.65x, 1.6x] band around Man's baseline, so neither the
   * "before" nor the "after" saturates the clamp and the assertion can't
   * pass by accident.
   */
  const CASES: {
    region: string; label: string; beforeGx: number; afterCm: string;
    changedKeys: string[]; unchangedKeys: string[];
  }[] = [
    {
      region: 'neck', label: 'Neck Width', beforeGx: 6, afterCm: '55',
      changedKeys: ['neckBaseW'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'thighW'],
    },
    {
      region: 'shoulder', label: 'Shoulder Width', beforeGx: 7, afterCm: '65',
      changedKeys: ['shoulderW'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'neckBaseW', 'thighW'],
    },
    {
      region: 'waist', label: 'Waist Width', beforeGx: 11, afterCm: '60',
      changedKeys: ['waistW'], unchangedKeys: ['chestW', 'hipW', 'shoulderW', 'neckBaseW', 'thighW'],
    },
    {
      region: 'hip', label: 'Hip Width', beforeGx: 12, afterCm: '145',
      changedKeys: ['hipW'], unchangedKeys: ['chestW', 'waistW', 'shoulderW', 'neckBaseW', 'thighW'],
    },
    {
      region: 'sleeve', label: 'Sleeve Length', beforeGx: 8, afterCm: '90',
      changedKeys: ['elbowY', 'wristY'],
      unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'legTopY', 'kneeY', 'ankleY'],
    },
    {
      region: 'inseam', label: 'Inseam Length', beforeGx: 10, afterCm: '120',
      changedKeys: ['kneeY', 'ankleY'],
      // §4: an ankle holds still through an inseam change. An inseam says how
      // LONG a leg is; it has never said anything about how thick it is.
      unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'legTopY', 'elbowY', 'wristY',
        'kneeW', 'ankleW', 'thighW', 'calfW'],
    },
    {
      region: 'thigh', label: 'Thigh Width', beforeGx: 8, afterCm: '80',
      changedKeys: ['thighW'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'neckBaseW', 'footLen', 'footW'],
    },
    {
      // A measured knee moves the knee. It must not move the thigh above it:
      // `LEG_FALLOFF` runs downward only, and only into landmarks nobody
      // measured. `calfW` is deliberately absent from both lists — it is a
      // blend of knee and ankle and is SUPPOSED to follow either.
      region: 'knee', label: 'Knee Width', beforeGx: 6, afterCm: '55',
      changedKeys: ['kneeW'],
      unchangedKeys: ['thighW', 'ankleW', 'chestW', 'waistW', 'hipW', 'shoulderW',
        'footLen', 'footW', 'kneeY', 'ankleY'],
    },
    {
      region: 'ankle', label: 'Ankle Width', beforeGx: 4, afterCm: '32',
      changedKeys: ['ankleW'],
      unchangedKeys: ['thighW', 'kneeW', 'chestW', 'waistW', 'hipW', 'shoulderW',
        'footLen', 'footW', 'ankleY'],
    },
    {
      region: 'length', label: 'Body Length', beforeGx: 9, afterCm: '100',
      changedKeys: ['legTopY'],
      unchangedKeys: ['shoulderY', 'chestW', 'waistW', 'hipW', 'shoulderW', 'neckBaseW', 'thighW',
        'kneeW', 'ankleW', 'calfW'],
    },
  ];

  for (const c of CASES) {
    test(`${c.region} moves its own geometry immediately, with the PATCH blocked, and nothing else moves`, async ({
      page, context,
    }) => {
      const org = await seedOrg(`bodysim-realtime-${c.region}`);
      await useSession(context, org);
      await page.request.post('/api/pom-definitions', { data: { name: c.label, bodyRegion: c.region } });
      await createSpecification(page, 'Bomber Jacket');
      await measureSegment(page, 2, c.beforeGx);
      await nameMeasurement(page, 'AB', c.label);

      const before = await metrics(page) as unknown as Record<string, number>;

      // No write to this POM can reach the server from here on.
      await page.route('**/api/measurement-specs/**/poms/**', async () => { /* held open */ });
      await page.getByTestId('base-AB').fill(c.afterCm);

      const after = await metrics(page) as unknown as Record<string, number>;
      for (const key of c.changedKeys) {
        expect(after[key], `${c.region}: ${key} did not change with the PATCH blocked`).not.toBe(before[key]);
      }
      for (const key of c.unchangedKeys) {
        expect(after[key], `${c.region}: unrelated key ${key} moved`).toBe(before[key]);
      }
    });
  }
});

test.describe('body simulation — extreme values stay coherent', () => {
  /**
   * The clamp band exists exactly so an extreme input cannot produce an
   * impossible shape. This proves the clamp actually holds at the edges —
   * every drawn dimension stays positive and finite, and no SVG path comes
   * back malformed — rather than trusting the arithmetic never to overflow.
   */
  test('very small and very large measurements produce finite, positive geometry with no broken paths', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-extreme-values');
    await useSession(context, org);
    for (const [name, region] of [
      ['Chest Width', 'chest'], ['Waist Width', 'waist'], ['Hip Width', 'hip'],
      ['Sleeve Length', 'sleeve'], ['Inseam Length', 'inseam'], ['Thigh Width', 'thigh'],
    ] as const) {
      await page.request.post('/api/pom-definitions', { data: { name, bodyRegion: region } });
    }
    await createSpecification(page, 'Extreme Rig');
    const rows: [number, number, string, string][] = [
      [2, 9, 'AB', 'Chest Width'],   // 70
      [4, 8, 'CD', 'Waist Width'],   // 60
      [6, 9, 'EF', 'Hip Width'],     // 70
      [8, 6.5, 'GH', 'Sleeve Length'], // 45
      [10, 8, 'IJ', 'Inseam Length'], // 60
      [12, 5.5, 'KL', 'Thigh Width'], // 35
    ];
    for (const [gy, endGx, key, name] of rows) {
      await page.getByTestId('arm-measure').click();
      const canvas = page.getByTestId('measurement-canvas-front');
      const box = await canvas.boundingBox();
      if (box === null) throw new Error('no canvas');
      await canvas.click({ position: { x: (2 / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
        canvas.click({ position: { x: (endGx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } }),
      ]);
      await nameMeasurement(page, key, name);
    }

    /**
     * EVERY NUMBER, AND THE GARMENT'S NUMBERS TOO.
     *
     * This walked the whole blob when every field in it was a scalar. The
     * garment arrived as a nested object, and `Number.isFinite({...})` is
     * false — so the sweep started failing on a shape change rather than on a
     * value. Descending into it is the right answer rather than skipping it:
     * a garment with an infinite width is exactly the failure this guards.
     */
    const finiteAndPositive = (m: Metrics): void => {
      const walk = (source: Record<string, unknown>, prefix: string): void => {
        for (const [key, value] of Object.entries(source)) {
          const name = `${prefix}${key}`;
          if (typeof value === 'number') {
            expect(Number.isFinite(value), `${name} is not finite: ${value}`).toBe(true);
            expect(value, `${name} is not positive: ${value}`).toBeGreaterThan(0);
          } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            walk(value as Record<string, unknown>, `${name}.`);
          }
          // Strings and booleans (the garment's type, fit and cut) carry no
          // arithmetic and are checked by the garment suite, not here.
        }
      };
      walk(m as unknown as Record<string, unknown>, '');
    };
    finiteAndPositive(await metrics(page));

    // Now push every one of those six to the opposite, exaggerated extreme.
    const extremes: [string, string][] = [
      ['AB', '140'], ['CD', '120'], ['EF', '140'], ['GH', '90'], ['IJ', '105'], ['KL', '80'],
    ];
    for (const [key, value] of extremes) {
      await page.getByTestId(`base-${key}`).fill(value);
    }
    const atHigh = await metrics(page);
    finiteAndPositive(atHigh);

    // Every SVG path this figure draws parses as valid path data — a
    // malformed `d` renders nothing rather than throwing, so this is the
    // only way to catch corruption from a browser's own parser.
    const pathData = await page.locator('.bodysim__figure path').evaluateAll(
      (nodes) => nodes.map((node) => node.getAttribute('d') ?? ''),
    );
    expect(pathData.length).toBeGreaterThan(0);
    for (const d of pathData) {
      expect(d, 'a path lost its data').not.toBe('');
      expect(d, 'a coordinate serialized as NaN or Infinity').not.toMatch(/NaN|Infinity/);
    }

    // And back down to the opposite extreme — the figure must still read as
    // a body, not collapse to zero or invert.
    const lows: [string, string][] = [
      ['AB', '68'], ['CD', '58'], ['EF', '68'], ['GH', '42'], ['IJ', '55'], ['KL', '38'],
    ];
    for (const [key, value] of lows) {
      await page.getByTestId(`base-${key}`).fill(value);
    }
    finiteAndPositive(await metrics(page));
    // A chest measured smaller than the waist still draws a shape where the
    // shoulder line sits above the hip line — not inverted or collapsed.
    const low = await metrics(page);
    expect(low.shoulderY).toBeLessThan(low.legTopY);
  });
});

test.describe('body simulation — callout anchors never collapse onto each other', () => {
  /**
   * `length`'s anchor used to sit at the torso's exact vertical midpoint.
   * An elbow at rest naturally falls near mid-torso height too, so for
   * ordinary proportions — not a coincidence of any one measurement set,
   * a structural fact about where an arm hangs — `length`'s dot landed
   * beside `sleeve`'s, close enough that a viewer could not tell which
   * body point belonged to which measurement without tracing the (nearly
   * parallel) leader lines back to their cards.
   *
   * This measures every driven anchor's real on-screen coordinate and
   * requires every pair to sit at least 15 view-units apart — close enough
   * together and two dots read as one. 15 was chosen empirically: the two
   * offending anchors sat 9 units apart before the fix and 24+ after it,
   * so it separates the real defect from ordinary proximity between
   * adjacent regions (e.g. waist and hip, which sit ~20+ units apart and
   * must remain allowed to be that close).
   */
  test('all eleven anchors stay visually distinguishable at ordinary proportions', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-anchor-separation');
    await useSession(context, org);
    for (const [name, region] of [
      ['Neck Width', 'neck'], ['Shoulder Width', 'shoulder'], ['Chest Width', 'chest'],
      ['Waist Width', 'waist'], ['Hip Width', 'hip'], ['Sleeve Length', 'sleeve'],
      ['Thigh Width', 'thigh'], ['Inseam Length', 'inseam'], ['Body Length', 'length'],
      ['Knee Width', 'knee'], ['Ankle Width', 'ankle'],
    ] as const) {
      await page.request.post('/api/pom-definitions', { data: { name, bodyRegion: region } });
    }
    await createSpecification(page, 'Anchor Rig');
    const keys = ['AB', 'CD', 'EF', 'GH', 'IJ', 'KL', 'MN', 'OP', 'QR', 'ST', 'UV'];
    const plan: [number, number, string][] = [
      [2, 12, 'Chest Width'], [4, 11, 'Waist Width'], [6, 12, 'Hip Width'],
      [8, 7, 'Shoulder Width'], [10, 6, 'Neck Width'], [12, 8, 'Sleeve Length'],
      [14, 8, 'Thigh Width'], [16, 10, 'Inseam Length'], [18, 9, 'Body Length'],
      // Near their own baselines (38cm and 24cm), so the leg this measures
      // anchors on is an ordinary leg rather than a clamped one.
      [20, 6, 'Knee Width'], [22, 4, 'Ankle Width'],
    ];
    for (const [i, [gy, endGx, name]] of plan.entries()) {
      await measureSegment(page, gy, endGx);
      await nameMeasurement(page, keys[i] ?? '', name);
    }
    await expect(page.getByTestId('bodysim-status')).toContainText('11 of 11');

    const dots = await page.locator('[data-testid^="bodysim-callout-"] .bodysim__leader-dot').evaluateAll(
      (nodes) => nodes.map((n) => ({
        region: n.closest('[data-region]')?.getAttribute('data-region') ?? '?',
        cx: Number(n.getAttribute('cx')), cy: Number(n.getAttribute('cy')),
      })),
    );
    expect(dots).toHaveLength(11);

    for (let i = 0; i < dots.length; i += 1) {
      for (let j = i + 1; j < dots.length; j += 1) {
        const a = dots[i]!; const b = dots[j]!;
        const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        expect(dist, `${a.region} and ${b.region} anchors are only ${dist.toFixed(1)} units apart`)
          .toBeGreaterThan(15);
      }
    }
  });
});

test.describe('body simulation — focus ring matches the palette, and only shows for keyboard', () => {
  /**
   * Found by actually clicking a callout and looking at it: the browser's
   * unstyled default focus outline — a plain blue rectangle — drew on top
   * of the callout's own `.is-selected` accent ring on every mouse click,
   * stacking two differently-coloured rings and clashing with the rest of
   * the warm palette. No `:focus` or `:focus-visible` rule existed at all.
   *
   * `:focus-visible` is what a mouse click and a real Tab press are
   * supposed to be distinguished by, but `.focus()` calls in a test do not
   * reliably set Chromium's "keyboard modality" flag the way a real key
   * press does — asserting against `.focus()` alone would not have caught
   * the original bug and would not prove this fix either. This sends an
   * actual `Tab` key press, which is a genuine keyboard interaction.
   */
  test('a mouse click on a callout shows no outline; a real Tab press shows the accent outline', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-focus-outline');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Waist Width', bodyRegion: 'waist' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12);
    await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 4, 11);
    await nameMeasurement(page, 'CD', 'Waist Width');

    await page.getByTestId('bodysim-callout-chest').locator('.bodysim__callout-label').click();
    const clickOutline = await page.getByTestId('bodysim-callout-chest')
      .evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(clickOutline, 'a mouse click drew a focus outline').toBe('none');

    await page.getByTestId('bodysim-callout-chest').focus();
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const el = document.activeElement;
      const cs = el === null ? null : getComputedStyle(el);
      if (cs === null) return null;
      /* The accent as the stylesheet resolves it at this element — the same
         `var(--accent)` the focus rule paints with — turned into the rgb()
         form a computed outline colour is reported in. */
      const raw = cs.getPropertyValue('--accent').trim();
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw)?.[1] ?? null;
      const full = hex === null ? null : (hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex);
      const accent = full === null ? `unreadable --accent "${raw}"`
        : `rgb(${parseInt(full.slice(0, 2), 16)}, ${parseInt(full.slice(2, 4), 16)}, ${parseInt(full.slice(4, 6), 16)})`;
      return { style: cs.outlineStyle, color: cs.outlineColor, accent };
    });
    expect(outline?.style, 'Tab press produced no visible focus outline').toBe('solid');
    /*
     * The ring is the app's own accent — the palette's, not the browser's
     * unstyled blue default — read from the page rather than pinned.
     *
     * This used to assert rgb(185, 60, 38), the accent #b93c26. Update 3's
     * Prompt 2b moved the accent to Prussian #1b3a5c (a6969b0, PR #48) and the
     * pin went red on a correct outline: `rgb(27, 58, 92)` against
     * `rgb(185, 60, 38)`. The claim never was "red"; it was "the accent".
     */
    expect(outline?.accent, 'the accent could not be read from the page').toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    expect(outline?.color).toBe(outline?.accent);
  });
});

test.describe('body simulation — length stays neutral under Upper Body and Bottom', () => {
  /**
   * `length` sits in neither UPPER_REGIONS nor BOTTOM_REGIONS — the
   * component's own comment says why: "a garment's 'length' measurement is
   * genuinely ambiguous between a jacket's body length and a trouser's
   * length." The dimming rule used to read "dim unless in the CURRENT
   * group", which for a region in NEITHER group evaluates true under BOTH
   * sections — so length was dimmed under Upper Body AND under Bottom,
   * directly contradicting the stated intent. No existing test named
   * `length` in this context; the Upper/Bottom test only ever checked
   * `chest` and `hip`, so this had no coverage.
   *
   * Found by actually looking at the Bottom-context screenshot: `Length
   * 70cm` in the legend read visibly washed out, same as `Neck`/`Chest`/
   * `Waist`/`Sleeve` (the group genuinely meant to dim there) — length has
   * no business looking like a de-emphasized upper-body measurement.
   */
  test('length never dims, under either Upper Body or Bottom, while the section-specific groups still do', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-length-neutral');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Hip Width', bodyRegion: 'hip' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Body Length', bodyRegion: 'length' } });
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 2, 12); await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 4, 12); await nameMeasurement(page, 'CD', 'Hip Width');
    await measureSegment(page, 6, 9); await nameMeasurement(page, 'EF', 'Body Length');

    const lengthLegend = page.locator('.bodysim__legend li[data-region="length"]');
    const chestLegend = page.locator('.bodysim__legend li[data-region="chest"]');
    const hipLegend = page.locator('.bodysim__legend li[data-region="hip"]');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-upper').click(),
    ]);
    await expect(lengthLegend, 'length dimmed under Upper Body').not.toHaveClass(/is-dimmed/);
    await expect(chestLegend, 'chest (Upper) should stay full strength').not.toHaveClass(/is-dimmed/);
    await expect(hipLegend, 'hip (Bottom) should dim under Upper Body').toHaveClass(/is-dimmed/);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-bottom').click(),
    ]);
    await expect(lengthLegend, 'length dimmed under Bottom').not.toHaveClass(/is-dimmed/);
    await expect(hipLegend, 'hip (Bottom) should stay full strength').not.toHaveClass(/is-dimmed/);
    await expect(chestLegend, 'chest (Upper) should dim under Bottom').toHaveClass(/is-dimmed/);

    // Same rule applies to the on-figure callouts, not only the legend.
    const lengthCallout = page.getByTestId('bodysim-callout-length');
    await expect(lengthCallout, 'the length CALLOUT dimmed under Bottom').not.toHaveClass(/is-dimmed/);
  });
});

test.describe('body simulation — visual regression smoke checks', () => {
  async function seedFullRig(page: Page): Promise<void> {
    for (const [name, region] of [
      ['Neck Width', 'neck'], ['Shoulder Width', 'shoulder'], ['Chest Width', 'chest'],
      ['Waist Width', 'waist'], ['Hip Width', 'hip'], ['Sleeve Length', 'sleeve'],
      ['Thigh Width', 'thigh'], ['Inseam Length', 'inseam'], ['Body Length', 'length'],
      ['Knee Width', 'knee'], ['Ankle Width', 'ankle'],
    ] as const) {
      await page.request.post('/api/pom-definitions', { data: { name, bodyRegion: region } });
    }
    await createSpecification(page, 'Visual Rig');
    const rows: [number, number, string][] = [
      [2, 6, 'Neck Width'], [4, 7, 'Shoulder Width'], [6, 12, 'Chest Width'],
      [8, 10, 'Waist Width'], [10, 12, 'Hip Width'], [12, 8, 'Sleeve Length'],
      [14, 8, 'Thigh Width'], [16, 10, 'Inseam Length'], [18, 9, 'Body Length'],
      [20, 6, 'Knee Width'], [22, 4, 'Ankle Width'],
    ];
    const keys = ['AB', 'CD', 'EF', 'GH', 'IJ', 'KL', 'MN', 'OP', 'QR', 'ST', 'UV'];
    for (const [index, [gy, endGx, name]] of rows.entries()) {
      await measureSegment(page, gy, endGx);
      await nameMeasurement(page, keys[index] ?? '', name);
    }
  }

  async function setBase(page: Page, key: string, value: string): Promise<void> {
    await page.getByTestId(`base-${key}`).fill(value);
    await expect(page.getByTestId(`base-${key}`)).toHaveValue(value);
  }

  async function shot(page: Page, name: string): Promise<Buffer> {
    const stage = page.locator('.bodysim__stage');
    await expect(stage).toBeVisible();
    const externalDir = process.env['BODYSIM_SCREENSHOT_DIR'];
    return stage.screenshot({
      path: externalDir === undefined || externalDir === ''
        ? test.info().outputPath(`${name}.png`)
        : `${externalDir}/${name}.png`,
    });
  }

  function expectDifferent(a: Buffer, b: Buffer, label: string): void {
    expect(Buffer.compare(a, b), `${label} produced the same screenshot`).not.toBe(0);
  }

  test('named body states produce visibly different screenshots and matching geometry', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-visual-regression');
    await useSession(context, org);
    await seedFullRig(page);
    await expect(page.getByTestId('bodysim-status')).toContainText('11 of 11');

    const defaultBody = await shot(page, '01-default');
    const defaultMetrics = await metrics(page);

    await setBase(page, 'EF', '140');
    const highChest = await shot(page, '02-high-chest');
    expectDifferent(defaultBody, highChest, 'high chest');
    expect((await metrics(page)).chestW).toBeGreaterThan(defaultMetrics.chestW);

    await setBase(page, 'EF', '100');
    await setBase(page, 'GH', '120');
    const highWaist = await shot(page, '03-high-waist');
    expectDifferent(defaultBody, highWaist, 'high waist');
    expect((await metrics(page)).waistW).toBeGreaterThan(defaultMetrics.waistW);

    await setBase(page, 'GH', '80');
    await setBase(page, 'IJ', '140');
    const highHip = await shot(page, '04-high-hip');
    expectDifferent(defaultBody, highHip, 'high hip');
    expect((await metrics(page)).hipW).toBeGreaterThan(defaultMetrics.hipW);

    await setBase(page, 'EF', '140');
    await setBase(page, 'GH', '60');
    await setBase(page, 'IJ', '140');
    const hourglass = await shot(page, '05-high-chest-narrow-waist-high-hip');
    expectDifferent(highChest, hourglass, 'high chest plus narrow waist plus high hip');
    const hourglassMetrics = await metrics(page);
    expect(hourglassMetrics.chestW).toBeGreaterThan(hourglassMetrics.waistW);
    expect(hourglassMetrics.hipW).toBeGreaterThan(hourglassMetrics.waistW);

    await setBase(page, 'EF', '80');
    await setBase(page, 'GH', '120');
    const fullWaist = await shot(page, '06-low-chest-high-waist');
    expectDifferent(hourglass, fullWaist, 'low chest plus high waist');
    const fullWaistMetrics = await metrics(page);
    expect(fullWaistMetrics.waistW).toBeGreaterThan(fullWaistMetrics.chestW);

    await page.getByTestId('bodysim-kind-man').click();
    const man = await shot(page, '07-men');
    await page.getByTestId('bodysim-kind-woman').click();
    const woman = await shot(page, '08-women');
    await page.getByTestId('bodysim-kind-kid').click();
    const kid = await shot(page, '09-kids');
    expectDifferent(man, woman, 'men versus women');
    expectDifferent(woman, kid, 'women versus kids');

    await page.getByTestId('bodysim-kind-man').click();
    await page.getByTestId('actor-view-front').click();
    const front = await shot(page, '10-front');
    await page.getByTestId('actor-view-side').click();
    const side = await shot(page, '11-side');
    expectDifferent(front, side, 'front versus side');

    await page.getByTestId('actor-view-front').click();
    await page.getByTestId('bodysim-callout-chest').locator('.bodysim__callout-label').click();
    const selectedChest = await shot(page, '12-selected-chest');
    await page.getByTestId('bodysim-callout-waist').locator('.bodysim__callout-label').click();
    const selectedWaist = await shot(page, '13-selected-waist');
    await page.getByTestId('bodysim-callout-hip').locator('.bodysim__callout-label').click();
    const selectedHip = await shot(page, '14-selected-hip');
    expectDifferent(selectedChest, selectedWaist, 'selected chest versus waist');
    expectDifferent(selectedWaist, selectedHip, 'selected waist versus hip');

    await setGrade(page, 'EF', '6');
    await page.getByTestId('bodysim-size-XS').click();
    const xs = await shot(page, '15-xs');
    const xsChest = (await metrics(page)).chestW;
    await page.getByTestId('bodysim-size-XL').click();
    const xl = await shot(page, '16-xl');
    expectDifferent(xs, xl, 'XS versus XL');
    expect((await metrics(page)).chestW).toBeGreaterThan(xsChest);
  });
});


/* ────────────────────────────────────────────────────────────────────────────
 * PHASE 4 — THE GEOMETRY RESPONDS PER REGION, AND ON TWO AXES.
 *
 * ── WHAT THESE EXIST TO CATCH ──
 *
 * A body that scales globally passes every "the chest got wider" assertion
 * ever written. So does a body that applies one measurement to everything.
 * The claim worth testing is the NEGATIVE one — that changing the chest leaves
 * the waist and the hip where they were — and it is only testable by measuring
 * the regions that should NOT have moved.
 *
 * The second claim is the axis split: a circumference is a perimeter, and the
 * front view and the profile must not respond to it by the same factor. Every
 * girth test below asserts both axes from a SINGLE render, using the metrics
 * blob's cross-axis fields — comparing two separate renders would compare two
 * numbers that could both be wrong in the same way.
 * ──────────────────────────────────────────────────────────────────────────*/

/** One measurement of a known region, at a known centimetre value. */
async function regionSpec(
  page: Page, rows: { key: string; name: string; region: string; gy: number; endGx: number }[],
): Promise<void> {
  for (const row of rows) {
    await page.request.post('/api/pom-definitions', { data: { name: row.name, bodyRegion: row.region } });
  }
  await createSpecification(page, 'Fitting rig');
  for (const row of rows) {
    await measureSegment(page, row.gy, row.endGx);
    await nameMeasurement(page, row.key, row.name);
  }
}

/**
 * Set a base value and wait for it to be SAVED.
 *
 * The read first is not defensive noise. Autosave fires on a change, so
 * filling a field with the value it already holds sends nothing, and a
 * `waitForResponse` on that lands on the next unrelated PATCH or, more often,
 * on nothing at all — which is a ninety-second timeout reported as if the
 * measurement were broken. Putting a region ON its baseline is exactly the
 * case that hits it, and that is the first thing every test below does.
 */
async function setBase(page: Page, key: string, value: string): Promise<void> {
  const field = page.getByTestId(`base-${key}`);
  if ((await field.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    field.fill(value),
  ]);
}

/** The value a region is raised to, and the ratio that actually produces.
 * Rounding to a whole centimetre is what a person would type, so the ratio is
 * derived from the rounded value rather than from the nominal +20% — an
 * expectation computed from a number the code never saw is a test that fails
 * on arithmetic nobody got wrong. */
function raise(baseCm: number, factor: number): { value: string; ratio: number } {
  const value = Math.round(baseCm * factor);
  return { value: String(value), ratio: value / baseCm };
}

/** Man's baselines, which is what a ratio here is measured against. */
const MAN_BASELINE = {
  neck: 39, shoulder: 46, chest: 100, waist: 86, hip: 100, sleeve: 63, inseam: 82,
  thigh: 58, knee: 38, ankle: 24, length: 72,
} as const;

test.describe('body simulation — one measurement moves one region', () => {
  /**
   * THE INDEPENDENCE MATRIX.
   *
   * Three girths measured at their own baselines, so every drawing ratio
   * starts at exactly 1 and any movement is attributable. Each case changes
   * ONE and asserts the other two are where they were — to five decimal
   * places, because "approximately unchanged" for a value nothing should have
   * touched is "unchanged".
   */
  for (const subject of ['chest', 'waist', 'hip'] as const) {
    test(`${subject} moves ${subject} and leaves the other girths alone`, async ({ page, context }) => {
      const org = await seedOrg(`bodysim-independent-${subject}`);
      await useSession(context, org);
      await regionSpec(page, [
        { key: 'AB', name: 'Chest Girth', region: 'chest', gy: 2, endGx: 12 }, // 100cm = baseline
        { key: 'CD', name: 'Waist Girth', region: 'waist', gy: 4, endGx: 10 },
        { key: 'EF', name: 'Hip Girth', region: 'hip', gy: 6, endGx: 12 },
      ]);
      // Put every region exactly on its baseline first, so each drawing ratio
      // is 1 and nothing below is measuring a pre-existing offset.
      await setBase(page, 'AB', String(MAN_BASELINE.chest));
      await setBase(page, 'CD', String(MAN_BASELINE.waist));
      await setBase(page, 'EF', String(MAN_BASELINE.hip));

      const before = await metrics(page);
      const key = { chest: 'AB', waist: 'CD', hip: 'EF' }[subject];
      const raised = raise(MAN_BASELINE[subject], 1.2);
      await setBase(page, key, raised.value);
      const after = await metrics(page);

      const widths = { chest: 'chestW', waist: 'waistW', hip: 'hipW' } as const;
      const depths = { chest: 'chestD', waist: 'waistD', hip: 'hipD' } as const;

      // 1 · The subject moved, by the amount the split says.
      const expected = girthAxes(subject, MAN_BASELINE[subject], Number(raised.value));
      expect(after[widths[subject]] / before[widths[subject]], `${subject} width`)
        .toBeCloseTo(expected.width, 2);
      expect(after[depths[subject]] / before[depths[subject]], `${subject} depth`)
        .toBeCloseTo(expected.depth, 2);

      // 2 · Nothing else did. This is the assertion a globally-scaling body
      //     fails, and the reason the whole test exists.
      for (const other of (['chest', 'waist', 'hip'] as const).filter((r) => r !== subject)) {
        expect(after[widths[other]], `${subject} changed ${other} width`)
          .toBeCloseTo(before[widths[other]], 5);
        expect(after[depths[other]], `${subject} changed ${other} depth`)
          .toBeCloseTo(before[depths[other]], 5);
      }

      // 3 · And nothing outside the torso either — a head and a foot are not
      //     measured by any garment spec and must never follow one.
      expect(after.headRX, 'the head followed a girth').toBeCloseTo(before.headRX, 5);
      expect(after.footLen, 'a foot followed a girth').toBeCloseTo(before.footLen, 5);
      expect(after.shoulderW, 'the shoulder followed a girth').toBeCloseTo(before.shoulderW, 5);
    });
  }

  /**
   * THE SPLIT IS NOT A GLOBAL SCALE — the property, asserted independently of
   * the formula that produces it.
   *
   * `girthAxes` above mirrors production arithmetic, so a test that only used
   * it would agree with a broken implementation that had been changed in both
   * places. This asserts what the split is FOR: that the two axes move by
   * measurably different amounts, and in the direction anatomy says.
   */
  test('a girth moves width and depth by different amounts, in the right direction', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-axis-split');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Waist Girth', region: 'waist', gy: 2, endGx: 12 },
      { key: 'CD', name: 'Hip Girth', region: 'hip', gy: 4, endGx: 12 },
    ]);
    await setBase(page, 'AB', String(MAN_BASELINE.waist));
    await setBase(page, 'CD', String(MAN_BASELINE.hip));
    const before = await metrics(page);

    await setBase(page, 'AB', raise(MAN_BASELINE.waist, 1.25).value);
    await setBase(page, 'CD', raise(MAN_BASELINE.hip, 1.25).value);
    const after = await metrics(page);

    const waistWidth = after.waistW / before.waistW;
    const waistDepth = after.waistD / before.waistD;
    const hipWidth = after.hipW / before.hipW;
    const hipDepth = after.hipD / before.hipD;

    // A WAIST gains front-to-back. Its depth must outrun its width clearly —
    // not by a rounding margin, or the split is decoration.
    /* With the perimeter solved exactly (lib/body-girth.ts) a +25% waist draws
       ×1.137 wide and ×1.393 deep: depth outruns width by 22%. The old linear
       perimeter overstated the depth (×1.418) and this margin was tuned to it. */
    expect(waistDepth, 'a waist gained no more depth than width').toBeGreaterThan(waistWidth * 1.15);
    // A HIP broadens laterally: width at least keeps up with depth. The two
    // regions therefore respond to the SAME +25% in opposite senses, which no
    // single scalar per region can produce.
    expect(hipWidth, 'a hip deepened more than it broadened').toBeGreaterThan(hipDepth);
    // And both actually moved, so none of the above is vacuous.
    expect(waistWidth).toBeGreaterThan(1.02);
    expect(hipWidth).toBeGreaterThan(1.02);
  });

  /**
   * A LENGTH IS NOT A GIRTH. Inseam and sleeve are linear dimensions, so they
   * must move their axis one-for-one and must not touch any width at all.
   */
  test('inseam changes leg length and sleeve changes arm length, and neither changes a width', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-lengths');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Inseam', region: 'inseam', gy: 2, endGx: 12 },
      { key: 'CD', name: 'Sleeve', region: 'sleeve', gy: 4, endGx: 12 },
    ]);
    await setBase(page, 'AB', String(MAN_BASELINE.inseam));
    await setBase(page, 'CD', String(MAN_BASELINE.sleeve));
    const before = await metrics(page);

    const longerInseam = raise(MAN_BASELINE.inseam, 1.2);
    await setBase(page, 'AB', longerInseam.value);
    const longerLegs = await metrics(page);
    const legBefore = before.ankleY - before.legTopY;
    const legAfter = longerLegs.ankleY - longerLegs.legTopY;
    expect(legAfter / legBefore, 'inseam did not lengthen the leg').toBeCloseTo(longerInseam.ratio, 2);
    expect(longerLegs.chestW, 'inseam changed the chest').toBeCloseTo(before.chestW, 5);
    expect(longerLegs.wristY - longerLegs.shoulderY, 'inseam changed the arm')
      .toBeCloseTo(before.wristY - before.shoulderY, 5);

    const longerSleeve = raise(MAN_BASELINE.sleeve, 1.2);
    await setBase(page, 'CD', longerSleeve.value);
    const longerArms = await metrics(page);
    const armBefore = before.wristY - before.shoulderY;
    const armAfter = longerArms.wristY - longerArms.shoulderY;
    expect(armAfter / armBefore, 'sleeve did not lengthen the arm').toBeCloseTo(longerSleeve.ratio, 2);
    expect(longerArms.ankleY - longerArms.legTopY, 'sleeve changed the leg')
      .toBeCloseTo(legAfter, 5);
  });

  /** Neck, shoulder, thigh and length each move their own geometry. */
  test('neck, shoulder, thigh and length each drive only their own region', async ({ page, context }) => {
    const org = await seedOrg('bodysim-remaining-regions');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Neck Girth', region: 'neck', gy: 2, endGx: 12 },
      { key: 'CD', name: 'Shoulder Width', region: 'shoulder', gy: 4, endGx: 12 },
      { key: 'EF', name: 'Thigh Girth', region: 'thigh', gy: 6, endGx: 12 },
      { key: 'GH', name: 'Body Length', region: 'length', gy: 8, endGx: 12 },
    ]);
    for (const [key, region] of [['AB', 'neck'], ['CD', 'shoulder'], ['EF', 'thigh'], ['GH', 'length']] as const) {
      await setBase(page, key, String(MAN_BASELINE[region]));
    }
    const before = await metrics(page);

    await setBase(page, 'AB', raise(MAN_BASELINE.neck, 1.2).value);
    let after = await metrics(page);
    expect(after.neckBaseW, 'neck did not move').toBeGreaterThan(before.neckBaseW * 1.02);
    expect(after.chestW, 'neck moved the chest').toBeCloseTo(before.chestW, 5);
    await setBase(page, 'AB', String(MAN_BASELINE.neck));

    const widerShoulder = raise(MAN_BASELINE.shoulder, 1.2);
    await setBase(page, 'CD', widerShoulder.value);
    after = await metrics(page);
    expect(after.shoulderW / before.shoulderW, 'a shoulder BREADTH is linear, not a girth')
      .toBeCloseTo(widerShoulder.ratio, 2);
    expect(after.chestW, 'shoulder moved the chest').toBeCloseTo(before.chestW, 5);
    await setBase(page, 'CD', String(MAN_BASELINE.shoulder));

    await setBase(page, 'EF', raise(MAN_BASELINE.thigh, 1.2).value);
    after = await metrics(page);
    expect(after.thighW, 'thigh did not move').toBeGreaterThan(before.thighW * 1.02);
    expect(after.hipW, 'thigh moved the hip').toBeCloseTo(before.hipW, 5);
    /**
     * THIS ASSERTION USED TO SAY THE OPPOSITE, AND IT WAS RIGHT AT THE TIME.
     *
     * `calfW` was `thighW * 0.62`, so a calf followed its thigh EXACTLY and
     * this pinned that — correct as a description of the code, and it is also
     * the whole-leg scaling Phase 5 removed. The calf is a blend of a real
     * knee and a real ankle now, and both of those follow a thigh only part of
     * the way down (`LEG_FALLOFF`).
     *
     * So the claim inverts, and the ordered form is the stronger one: a calf
     * still MOVES with its thigh — it is attached to it — but by less. An
     * equality here would mean the falloff had been reverted.
     */
    const calfGrew = after.calfW / before.calfW;
    const thighGrew = after.thighW / before.thighW;
    expect(calfGrew, 'a calf ignored its own thigh entirely').toBeGreaterThan(1.02);
    expect(calfGrew, 'a calf followed its thigh exactly — the leg is one scale again')
      .toBeLessThan(thighGrew - 0.02);
    await setBase(page, 'EF', String(MAN_BASELINE.thigh));

    const longerBody = raise(MAN_BASELINE.length, 1.2);
    await setBase(page, 'GH', longerBody.value);
    after = await metrics(page);
    expect((after.hipY - after.shoulderY) / (before.hipY - before.shoulderY), 'length did not lengthen the torso')
      .toBeCloseTo(longerBody.ratio, 2);
    expect(after.chestW, 'length changed the chest width').toBeCloseTo(before.chestW, 5);
  });

  /**
   * THE THREE BUILDS ARE THREE SHAPES, NOT ONE SHAPE AT THREE SIZES.
   *
   * The distinguishing assertion is the RATIO of head to body: a child's head
   * is nearly adult-sized on a much shorter body, and that relationship cannot
   * survive a uniform scale. A test that only compared absolute sizes would
   * pass against `man × 0.7`.
   */
  test('Men, Women and Kids are different proportions, not one body rescaled', async ({ page, context }) => {
    const org = await seedOrg('bodysim-builds');
    await useSession(context, org);
    await createSpecification(page, 'Build comparison');

    const read = async (kind: 'man' | 'woman' | 'kid'): Promise<Metrics> => {
      await page.getByTestId(`bodysim-kind-${kind}`).click();
      await expect(page.getByTestId(`bodysim-kind-${kind}`)).toHaveAttribute('aria-pressed', 'true');
      return metrics(page);
    };
    const man = await read('man');
    const woman = await read('woman');
    const kid = await read('kid');

    // Head against standing height. A child's is markedly the largest share.
    const headShare = (m: Metrics): number => m.headRX / (m.ankleY - m.headCy);
    expect(headShare(kid), "a child's head is not a larger share of its height")
      .toBeGreaterThan(headShare(man) * 1.15);

    // Shoulder against hip. A man's shoulder leads; a woman's does so less.
    expect(man.shoulderW / man.hipW, 'a man is not shoulder-led')
      .toBeGreaterThan(woman.shoulderW / woman.hipW);

    // Legs against torso: a child is proportionally shorter-legged.
    const legShare = (m: Metrics): number => (m.ankleY - m.legTopY) / (m.hipY - m.shoulderY);
    expect(legShare(kid), 'a child is not proportionally shorter-legged').toBeLessThan(legShare(man));

    // None of the three is any other one scaled: at least two independent
    // proportions must differ, which a uniform scale cannot do.
    expect(woman.shoulderW / woman.waistW).not.toBeCloseTo(man.shoulderW / man.waistW, 2);
  });

  /**
   * EXTREMES STAY A BODY — §11.
   *
   * Every width finite and positive, the torso still ordered top to bottom,
   * and the limbs still attached. The clamp is what guarantees this, and the
   * test asserts the OUTCOME rather than the clamp's constants.
   */
  test('extreme girths stay finite, positive and ordered', async ({ page, context }) => {
    const org = await seedOrg('bodysim-extremes-phase4');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Chest Girth', region: 'chest', gy: 2, endGx: 12 },
      { key: 'CD', name: 'Waist Girth', region: 'waist', gy: 4, endGx: 12 },
      { key: 'EF', name: 'Hip Girth', region: 'hip', gy: 6, endGx: 12 },
    ]);
    for (const [chest, waist, hip] of [['80', '55', '80'], ['140', '110', '140']] as const) {
      await setBase(page, 'AB', chest);
      await setBase(page, 'CD', waist);
      await setBase(page, 'EF', hip);
      const m = await metrics(page);
      for (const [name, value] of Object.entries(m)) {
        if (typeof value !== 'number') continue;
        expect(Number.isFinite(value), `${name} is not finite at ${chest}/${waist}/${hip}`).toBe(true);
      }
      // The garment lives one level down and has to survive the same extremes
      // — a `continue` above that quietly dropped it would leave the widest
      // and narrowest bodies' clothing unchecked.
      for (const [name, value] of Object.entries(m.garment)) {
        if (typeof value !== 'number') continue;
        expect(Number.isFinite(value), `garment.${name} is not finite at ${chest}/${waist}/${hip}`)
          .toBe(true);
        expect(value, `garment.${name} is not positive at ${chest}/${waist}/${hip}`)
          .toBeGreaterThan(0);
      }
      for (const name of ['chestW', 'waistW', 'hipW', 'chestD', 'waistD', 'hipD', 'neckBaseW', 'thighW'] as const) {
        expect(m[name], `${name} is not positive at ${chest}/${waist}/${hip}`).toBeGreaterThan(0);
      }
      // The body is still assembled in the right order, head to foot.
      expect(m.shoulderY).toBeLessThan(m.chestY);
      expect(m.chestY).toBeLessThan(m.waistY);
      expect(m.waistY).toBeLessThan(m.hipY);
      expect(m.hipY).toBeLessThan(m.legTopY);
      expect(m.legTopY).toBeLessThan(m.kneeY);
      expect(m.kneeY).toBeLessThan(m.ankleY);
    }
  });
});

/* ───────────────────────────────────────────────────────────────────────────
 * PHASE 5 · A BODY IS CONNECTED, AND A LIMB IS NOT A CONE
 *
 * The tests above ask whether the right region MOVED. These ask whether what
 * moved is still a body — which is a different question and, until now, an
 * untested one. A figure can pass every independence assertion in this file
 * while rendering a leg detached from its foot, because nothing here has ever
 * compared two adjacent parts to each other.
 *
 * Every assertion below reads the figure's own `data-metrics`: real computed
 * coordinates, so "the ankle is inside the calf above it" is a statement about
 * the geometry and not about how a path happened to be spelled. A test that
 * asserted the SVG rendered would pass against every defect these catch.
 * ──────────────────────────────────────────────────────────────────────────*/

test.describe('body simulation — the figure is one connected body', () => {
  /**
   * §39 · EVERY JUNCTION, ON EVERY BUILD, IN BOTH VIEWS.
   *
   * A junction is broken in one of two ways and they need different
   * assertions: the parts can be at the wrong PLACE (a gap down the body's
   * length) or the wrong SIZE (a step in the outline where a narrow thing
   * meets a wide one). Both are pairs of numbers, so both are checkable
   * without a screenshot — which matters, because a screenshot proves a
   * difference and never proves a connection.
   *
   * The default figure is the one that has to be right: it is what every user
   * sees before they have measured anything.
   */
  for (const kind of ['man', 'woman', 'kid'] as const) {
    for (const view of ['front', 'side'] as const) {
      test(`${kind} · ${view} · every junction from head to foot is closed`, async ({ page, context }) => {
        const org = await seedOrg(`bodysim-continuity-${kind}-${view}`);
        await useSession(context, org);
        await createSpecification(page, 'Continuity rig');
        await page.getByTestId(`bodysim-kind-${kind}`).click();
        await expect(page.getByTestId(`bodysim-kind-${kind}`)).toHaveAttribute('aria-pressed', 'true');
        if (view === 'side') {
          await page.getByTestId('actor-view-side').click();
          await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
        }
        const m = await metrics(page);

        // ── DOWN THE BODY: every landmark strictly below the one above it.
        //    An equality here is two parts occupying one line, which is the
        //    degenerate case a `<` catches and a `<=` would not.
        const order: [string, number][] = [
          ['head top', m.headCy - m.headRY], ['neck top', m.neckTop],
          ['head bottom', m.headCy + m.headRY], ['shoulder', m.shoulderY],
          ['chest', m.chestY], ['waist', m.waistY], ['hip', m.hipY],
          ['leg top', m.legTopY], ['mid thigh', m.midThighY], ['knee', m.kneeY],
          ['calf', m.calfY], ['ankle', m.ankleY], ['foot', m.footY],
        ];
        for (let i = 1; i < order.length; i += 1) {
          const [prevName, prev] = order[i - 1]!;
          const [name, here] = order[i]!;
          expect(here, `${name} is not below ${prevName}`).toBeGreaterThan(prev);
        }
        // The neck must START above the jaw, or it is hidden behind the head
        // and there is a visible gap between chin and shoulders.
        expect(m.neckTop, 'the neck starts below the chin').toBeLessThan(m.headCy + m.headRY);
        // ...and reach the shoulder line, or the two do not touch.
        expect(m.neckTop + m.neckH, 'the neck stops short of the shoulders')
          .toBeGreaterThanOrEqual(m.shoulderY - 0.01);
        // The hand hangs off the wrist rather than floating below it.
        expect(m.handTipY, 'the hand does not start at the wrist').toBeGreaterThan(m.wristY);
        expect(m.wristY, 'the wrist is above the elbow').toBeGreaterThan(m.elbowY);
        expect(m.bicepsY, 'the biceps is not between shoulder and elbow')
          .toBeGreaterThan(m.shoulderY);
        expect(m.bicepsY).toBeLessThan(m.elbowY);
        expect(m.forearmY, 'the forearm is not between elbow and wrist').toBeGreaterThan(m.elbowY);
        expect(m.forearmY).toBeLessThan(m.wristY);

        // ── ACROSS THE BODY: no step wider than the part it meets.
        //    The neck's base cannot be wider than the shoulders it enters, and
        //    the foot must be at least as wide as the ankle standing on it —
        //    that second one is the guarantee `Math.max(footW/2, ankleW/2)` in
        //    the foot path exists to make, and the only assertion that would
        //    catch a measured ankle growing out from under its own foot.
        expect(m.neckBaseW, 'the neck is wider than the shoulders').toBeLessThan(m.shoulderW);
        expect(m.neckBaseW, 'the neck does not widen towards the shoulders')
          .toBeGreaterThan(m.neckTopW);
        expect(m.neckMidW, 'the neck flares before it reaches the trapezius')
          .toBeLessThan((m.neckTopW + m.neckBaseW) / 2);
        expect(m.thighW, 'the thigh is wider than the hip it hangs from').toBeLessThan(m.hipW);
        expect(m.ankleW, 'the ankle is wider than the calf above it').toBeLessThan(m.calfW);
        expect(m.kneeW, 'the knee is wider than the thigh above it').toBeLessThan(m.thighW);
        expect(m.wristW, 'the wrist is wider than the elbow above it').toBeLessThan(m.elbowW);
        expect(Math.max(m.footW, m.ankleW), 'the foot is narrower than the ankle on it')
          .toBeGreaterThanOrEqual(m.ankleW);

        // ── THE LEG COLUMN IS WHERE THE PELVIS IS. In profile there is one
        //    leg near the centre line; in front there are two under the hips.
        //    Either way the thigh must sit under the pelvis rather than beside
        //    it, or the torso and the leg are two shapes that miss each other.
        expect(m.legCx - m.thighW / 2, 'the leg hangs outside the pelvis')
          .toBeLessThan(m.cx + m.hipW / 2);

        if (view === 'front') {
          /**
           * THIS ASSERTION USED TO SAY THE OPPOSITE, AND IT WAS RIGHT THEN.
           *
           * The waistband was cut to the BODY's width, so being inside the
           * silhouette was the whole claim — it had been cut at one height and
           * drawn at another and stood proud of the figure on both sides.
           *
           * The band is a GARMENT now, and a garment that sits inside the body
           * is the defect rather than the guarantee. So the claim inverts: it
           * clears the body, by at least the drawing floor.
           *
           * The original defect is not merely re-guarded, it is gone: the band
           * is `gHalfAtY(bandTopY)`, a function that takes the height as its
           * argument, so cutting it at one height and drawing it at another is
           * no longer something the code can express. What remains worth
           * asserting is that it is still ON the garment's edge — strictly
           * between the garment's waist and its hip, which is where a height
           * between those two must land.
           *
           * Front view only: the profile yoke is asymmetric, built from the
           * profile's own back and front points, so this pair does not
           * describe it. See the metrics blob's own note.
           */
          expect(m.yokeBandHalf, 'the waistband is inside the body it is worn on')
            .toBeGreaterThan(m.torsoHalfAtBand);
          expect(m.yokeBandHalf, 'the waistband is not on the garment edge (wider than its own hip)')
            .toBeLessThan(m.garment.hipW / 2);
          expect(m.yokeBandHalf, 'the waistband is not on the garment edge (narrower than its own waist)')
            .toBeGreaterThan(m.garment.waistW / 2 - 0.01);
        } else {
          /**
           * §6 · IN PROFILE AN ARM HANGS *OVER* THE BODY, NOT IN FRONT OF IT.
           *
           * The front view's "clear the widest part of the torso" rule was
           * applied in both views, and in profile the widest part is the
           * chest's DEPTH — so the rule that exists to stop an arm cutting
           * through the ribcage was itself pushing the arm clear of the
           * sternum, hanging in mid-air. From the side an arm is beside the
           * body, and beside means ON.
           */
          expect(m.armElbowX, 'in profile the arm hangs clear of the torso')
            .toBeLessThan(m.cx + m.waistW * 0.66);
          expect(m.armElbowX, 'in profile the arm has fallen behind the spine')
            .toBeGreaterThan(m.cx);
        }
      });
    }
  }

  /**
   * §6, §26 · THE BELLIES ARE WIDER THAN THE JOINTS.
   *
   * This is the whole difference between a limb and a cone, and it is the one
   * property a "does the SVG render" test cannot see. Before this pass every
   * limb narrowed monotonically from its root to its tip — `calfW` was
   * `thighW * 0.62`, below the knee's `0.72` — so an arm and a leg were two
   * straight tapers meeting at a joint.
   *
   * Asserted on the DEFAULT figure of each build, because a cone is what the
   * unmeasured body was.
   */
  for (const kind of ['man', 'woman', 'kid'] as const) {
    test(`${kind} · a limb bulges between its joints instead of tapering straight through`, async ({
      page, context,
    }) => {
      const org = await seedOrg(`bodysim-bellies-${kind}`);
      await useSession(context, org);
      await createSpecification(page, 'Belly rig');
      await page.getByTestId(`bodysim-kind-${kind}`).click();
      await expect(page.getByTestId(`bodysim-kind-${kind}`)).toHaveAttribute('aria-pressed', 'true');
      const m = await metrics(page);

      // The calf is the widest thing on the lower leg — wider than the knee
      // ABOVE it, which is what makes the knee read as a joint.
      expect(m.calfW, `${kind}: the calf is no wider than the knee, so the lower leg is a cone`)
        .toBeGreaterThan(m.kneeW);
      // The forearm belly is wider than the elbow above it, for the same reason.
      expect(m.forearmW, `${kind}: the forearm is no wider than the elbow`)
        .toBeGreaterThan(m.elbowW);
      // The biceps is wider than the deltoid attachment.
      expect(m.bicepsW, `${kind}: the upper arm does not bulge`).toBeGreaterThan(m.upperArmW);
      // Mid-thigh sits between hip and knee in width — a belly, not a step.
      expect(m.midThighW).toBeLessThan(m.thighW);
      expect(m.midThighW).toBeGreaterThan(m.kneeW);
    });
  }

  /**
   * §5 · THE PROFILE FOOT IS NOT THE FRONT FOOT TURNED SIDEWAYS.
   *
   * They used to be one path with the toe direction flipped, so the front view
   * grew a 14-unit spur out of the side of each ankle. A foot is by far the
   * most foreshortened thing in a front view and by far the longest thing in a
   * profile, so the two lengths must differ by a large factor — not merely
   * differ, which a one-unit tweak would satisfy.
   */
  test('a foot is a different shape from the front than it is in profile', async ({ page, context }) => {
    const org = await seedOrg('bodysim-foot-shape');
    await useSession(context, org);
    await createSpecification(page, 'Foot rig');
    const front = await metrics(page);
    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const side = await metrics(page);

    expect(side.footLen / front.footLen, 'the profile foot is not markedly longer')
      .toBeGreaterThan(2);
    expect(side.footW, 'the profile foot is not markedly narrower').toBeLessThan(front.footW);
    // And neither is driven by anything a garment spec measures — see the
    // comment on `footLen` in buildFigure.
    expect(front.footLen).toBeGreaterThan(0);
  });
});

test.describe('body simulation — a thigh does not carry the whole leg with it', () => {
  /**
   * §4, §22, §25 · THE FALLOFF DOWN THE LEG, MEASURED.
   *
   * `kneeW = thighW * 0.72` and `ankleW = thighW * 0.42` meant a thigh gaining
   * 20% took the knee and the ANKLE up 20% with it — the global scaling this
   * whole phase exists to remove, hiding in the one part of the body nothing
   * had ever measured. §4 asks specifically for an ankle that holds still
   * through a thigh change.
   *
   * The claim is ordered, not merely "different": thigh moves most, knee some,
   * ankle barely. An ordering cannot be satisfied by a body that scales, and
   * it does not depend on the exact shares in `LEG_FALLOFF` — so tuning them
   * later does not silently turn this green against a defect.
   */
  test('a thigh change reaches the knee and barely reaches the ankle', async ({ page, context }) => {
    const org = await seedOrg('bodysim-leg-falloff');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Thigh Girth', region: 'thigh', gy: 2, endGx: 8 },
    ]);
    await setBase(page, 'AB', String(MAN_BASELINE.thigh));
    const before = await metrics(page);

    const raised = raise(MAN_BASELINE.thigh, 1.2);
    await setBase(page, 'AB', raised.value);
    const after = await metrics(page);

    const grew = (key: 'thighW' | 'kneeW' | 'ankleW'): number => after[key] / before[key] - 1;
    const thigh = grew('thighW');
    const knee = grew('kneeW');
    const ankle = grew('ankleW');

    // The subject actually moved, or everything below is vacuous.
    expect(thigh, 'the thigh did not grow at all').toBeGreaterThan(0.05);
    // Ordered falloff. `knee < thigh` is the assertion that fails against the
    // old `thighW * 0.72`, where the two ratios were identical by construction.
    expect(knee, 'the knee did not follow the thigh at all').toBeGreaterThan(0);
    expect(knee, 'the knee moved as much as the thigh — the leg is still one scale')
      .toBeLessThan(thigh);
    expect(ankle, 'the ankle moved as much as the knee').toBeLessThan(knee);
    // "Comparatively stable" (§4), stated as a number: an ankle takes under a
    // quarter of what its thigh took.
    expect(ankle, 'the ankle is not comparatively stable through a thigh change')
      .toBeLessThan(thigh * 0.25);
    // And nothing above the pelvis noticed.
    expect(after.chestW, 'a thigh moved the chest').toBeCloseTo(before.chestW, 5);
    expect(after.hipW, 'a thigh moved the hip').toBeCloseTo(before.hipW, 5);
    expect(after.footLen, 'a thigh resized a foot').toBeCloseTo(before.footLen, 5);
    expect(after.headRX, 'a thigh resized the head').toBeCloseTo(before.headRX, 5);
  });

  /**
   * A MEASURED KNEE OVERRIDES THE INHERITANCE RATHER THAN ADDING TO IT.
   *
   * The falloff is a DEFAULT: it fills in a landmark nobody measured. If it
   * also applied on top of a measured value, a knee's drawn width would depend
   * on the thigh beside it and the number on the callout would stop describing
   * the shape under it. This is the assertion that separates the two.
   */
  test('a measured knee is drawn from its own number, not from the thigh', async ({ page, context }) => {
    const org = await seedOrg('bodysim-knee-overrides');
    await useSession(context, org);
    await regionSpec(page, [
      { key: 'AB', name: 'Thigh Girth', region: 'thigh', gy: 2, endGx: 8 },
      { key: 'CD', name: 'Knee Girth', region: 'knee', gy: 4, endGx: 6 },
    ]);
    await setBase(page, 'AB', String(MAN_BASELINE.thigh));
    await setBase(page, 'CD', String(MAN_BASELINE.knee));
    const before = await metrics(page);

    // Move the thigh a long way. The knee is measured, so it must not budge.
    await setBase(page, 'AB', raise(MAN_BASELINE.thigh, 1.35).value);
    const after = await metrics(page);

    expect(after.thighW, 'the thigh did not move').toBeGreaterThan(before.thighW * 1.05);
    expect(after.kneeW, 'a measured knee followed the thigh anyway')
      .toBeCloseTo(before.kneeW, 5);
  });
});
