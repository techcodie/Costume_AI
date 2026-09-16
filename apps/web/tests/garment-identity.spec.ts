/**
 * ══ THE SAME JACKET IN THREE SCENES IS ONE JACKET ══
 *
 * Phase 8 made a costume several garments. Every one of them belonged to one
 * specification, so a leather jacket worn in scenes 12, 14 and 27 was three
 * unrelated rows that happened to be typed the same way — and no screen could
 * say whether the production owned one jacket or three.
 *
 * ── WHAT THESE TESTS ARE WATCHING FOR ──
 *
 * Each is aimed at a way reuse could come apart WITHOUT anything going red:
 *
 *   · adding the garment to a fourth scene quietly minting a fourth garment;
 *   · one scene's fit or allowance climbing into another scene, or into the
 *     garment itself;
 *   · a rename reaching two scenes and missing the third;
 *   · a garment's default overwriting a scene that deliberately differed;
 *   · hiding it in one scene hiding it everywhere;
 *   · deleting one scene's use of it deleting the garment;
 *   · the print sheet naming the same piece differently from the screen.
 *
 * ── AND WHY THE NUMBERS COME FROM `data-*-cm` ──
 *
 * The rendered text is formatted, rounded and unit-converted. The attributes
 * are centimetres to two places, always, so an assertion about the ARITHMETIC
 * is not silently also an assertion about the display unit.
 */
import { test, expect, type Page } from '@playwright/test';
import postgres from 'postgres';

import { at, OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

async function seedCharacter(org: Seeded, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name.toUpperCase()}, ${name}, 1, 1)
      returning id`;
    return character?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function newSpec(page: Page, name: string): Promise<string> {
  await page.goto(at('/measurements/specs'));
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
  return page.url().split('/').pop() ?? '';
}

/** Re-open a costume that already exists. Two specifications is what "two
 * scenes" IS in this product, so every isolation claim below is made by
 * actually leaving one and coming back to it. */
async function openSpec(page: Page, id: string): Promise<void> {
  await page.goto(at(`/measurements/specs/${id}`));
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

async function addMeasurement(
  page: Page, gy: number, endGx: number, key: string, name: string, region: string,
): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, gy);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, endGx, gy),
  ]);
  const input = page.getByTestId(`name-${key}`);
  await input.fill(name);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    input.blur(),
  ]);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    page.getByTestId(`region-${key}`).selectOption(region),
  ]);
}

/** Read first, skip if unchanged: autosave sends nothing when a field is filled
 * with the value it already holds, and a `waitForResponse` on that is a
 * ninety-second timeout reported as a broken measurement. */
async function setBody(page: Page, key: string, value: string): Promise<void> {
  const input = page.getByTestId(`value-${key}`);
  if ((await input.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    input.fill(value),
  ]);
}

/** A character specification with a chest, a waist and a thigh on it, so a
 * claim about a jacket and a claim about trousers are both about a region
 * somebody measured. */
async function actorRig(
  page: Page, org: Seeded, name: string, characterId: string,
): Promise<string> {
  const id = await newSpec(page, name);
  await page.getByTestId('spec-editor-character').selectOption(characterId);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
  const rows: [number, number, string, string, string][] = [
    [12, 12, 'AB', 'Chest Girth', 'chest'],
    [16, 10, 'CD', 'Waist Girth', 'waist'],
    [26, 8, 'EF', 'Thigh Girth', 'thigh'],
  ];
  for (const [gy, endGx, key, label, region] of rows) {
    await addMeasurement(page, gy, endGx, key, label, region);
  }
  for (const [key, cm] of [['AB', '100'], ['CD', '86'], ['EF', '58']] as const) {
    await setBody(page, key, cm);
  }
  return id;
}

/**
 * Wait for the row, THEN read its id.
 *
 * A response arriving is not the moment a component knows about it, and
 * `getAttribute` does not retry: reading the active garment straight after a
 * POST returns whatever was active before it, and every write that follows
 * lands on the wrong subject while looking entirely successful. Scoped to the
 * costume list because `data-garment-name` is also on the drawn SVG layer.
 */
async function rowId(page: Page, name: string): Promise<string> {
  const item = page.getByTestId('bodysim-costume').locator(`li[data-garment-name="${name}"]`);
  await expect(item).toHaveCount(1);
  const id = (await item.getAttribute('data-testid') ?? '').replace('bodysim-garment-', '');
  expect(id, 'the garment has no id').not.toBe('');
  return id;
}

interface Piece { garmentId: string; identityId: string }

/** Create a recurring garment AND use it here — the "Add to the production"
 * path, which is two facts and therefore two requests. */
async function addNewPiece(page: Page, name: string, type: string): Promise<Piece> {
  await page.getByTestId('bodysim-add-garment').click();
  await page.getByTestId('bodysim-new-garment-name').fill(name);
  await page.getByTestId('bodysim-new-garment-type').selectOption(type);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/garments') && r.request().method() === 'POST'),
    page.getByTestId('bodysim-add-reusable').click(),
  ]);
  const garmentId = await rowId(page, name);
  await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-garment', garmentId);
  const identityId = await page.getByTestId('bodysim-active-garment').getAttribute('data-identity') ?? '';
  expect(identityId, 'the new garment is not a recurring piece').not.toBe('');
  return { garmentId, identityId };
}

/** Use a garment the production already owns. Nothing is created but this
 * costume's fitting — which is the whole claim of the phase. */
async function useExisting(page: Page, identityId: string, name: string): Promise<string> {
  await page.getByTestId('bodysim-add-garment').click();
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/garments') && r.request().method() === 'POST'),
    page.getByTestId(`bodysim-use-garment-${identityId}`).click(),
  ]);
  return rowId(page, name);
}

/** A garment that exists in this costume and nowhere else — Phase 8's path,
 * still here, still the right answer for most garments. */
async function addSceneOnly(page: Page, name: string, type: string): Promise<string> {
  await page.getByTestId('bodysim-add-garment').click();
  await page.getByTestId('bodysim-new-garment-name').fill(name);
  await page.getByTestId('bodysim-new-garment-type').selectOption(type);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/garments') && r.request().method() === 'POST'),
    page.getByTestId('bodysim-add-once').click(),
  ]);
  return rowId(page, name);
}

async function selectGarment(page: Page, id: string): Promise<void> {
  await page.getByTestId(`bodysim-garment-select-${id}`).click();
  await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-garment', id);
}

/** THIS COSTUME's fit for a garment, written on the fitting. */
async function chooseFit(page: Page, id: string, fit: string): Promise<void> {
  await selectGarment(page, id);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/garments/${id}`) && r.request().method() === 'PATCH'),
    page.getByTestId(`bodysim-fit-${fit}`).click(),
  ]);
}

/** THE GARMENT's own default fit, which every costume that has not chosen one
 * follows. A different request to a different row, deliberately. */
async function chooseDefaultFit(page: Page, identityId: string, fit: string): Promise<void> {
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/garment-identities/${identityId}`)
      && r.request().method() === 'PATCH'),
    page.getByTestId(`bodysim-piece-fit-${fit}`).click(),
  ]);
}

/** An allowance, on whichever subject the scope switch names. One table, two
 * targets — and the switch is the only thing that decides which. */
async function setEase(
  page: Page, scope: 'scene' | 'garment', region: string, cm: string,
): Promise<void> {
  await page.getByTestId(`bodysim-ease-scope-${scope}`).click();
  await expect(page.getByTestId('bodysim-ease-table')).toHaveAttribute('data-ease-scope', scope);
  const field = page.getByTestId(`ease-input-${region}`);
  /*
   * A FIELD FILLED WITH THE VALUE IT ALREADY HOLDS SENDS NOTHING.
   *
   * The commit compares against the current allowance and returns early, so
   * the `waitForResponse` below becomes a ninety-second timeout reported as a
   * broken save. It is not hypothetical: a jacket at `relaxed` computes
   * 14 × 1.35 = 18.9, which rounds to exactly 19 — the number this test
   * originally chose to "override" it with. Read first and say so, rather than
   * discovering it as a timeout.
   */
  expect(
    await field.inputValue(),
    `the allowance is already ${cm} — this would assert nothing`,
  ).not.toBe(cm);
  await field.fill(cm);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/ease/${region}`) && r.request().method() === 'PUT'),
    field.blur(),
  ]);
}

interface Fit { body: number; ease: number; garment: number; status: string; source: string }

async function fitOf(page: Page, key: string): Promise<Fit> {
  const row = page.locator(`[data-row-key="${key}"]`);
  await expect(row).toBeVisible();
  const num = async (name: string): Promise<number> => {
    const raw = await row.getAttribute(name);
    // NaN, never 0 — a fallback inside the assertion's permitted range is how a
    // failed read turns into a green run that measured nothing.
    return raw === null || raw === '' ? Number.NaN : Number(raw);
  };
  return {
    body: await num('data-body-cm'),
    ease: await num('data-ease-cm'),
    garment: await num('data-garment-cm'),
    status: await row.getAttribute('data-fit-status') ?? '',
    source: await row.getAttribute('data-ease-source') ?? '',
  };
}

async function fitFor(page: Page, garmentId: string, key: string): Promise<Fit> {
  await selectGarment(page, garmentId);
  return fitOf(page, key);
}

interface LayerMetrics { id: string; name: string; fit: string; chestW: number }
interface Figure extends Record<string, unknown> { chestW: number; garments: LayerMetrics[] }

async function figure(page: Page): Promise<Figure> {
  const svg = page.getByTestId('bodysim-figure');
  await expect(svg).toBeVisible();
  return JSON.parse(await svg.getAttribute('data-metrics') ?? '{}') as Figure;
}

/**
 * How far one garment is drawn outside the body at the chest.
 *
 * The point of asking the DRAWING as well as the table: the two are separate
 * renderings of one allowance, and a drawing that quietly used the fit
 * profile's number instead of the garment's would look entirely plausible —
 * the same shape, the wrong size, and no arithmetic on screen to contradict it.
 */
async function chestGap(page: Page, name: string): Promise<number> {
  const f = await figure(page);
  const drawn = f.garments.find((l) => l.name === name);
  if (drawn === undefined) throw new Error(`${name} is not drawn`);
  return drawn.chestW - f.chestW;
}

test.describe('a garment that is worn in more than one scene', () => {
  /**
   * §58, §14, §3 · THE HEADLINE.
   *
   * One jacket, three costumes. The assertion is that the IDENTITY is the same
   * — not that the name is, which two separately typed garments would also
   * satisfy and which is exactly the state this phase exists to remove.
   */
  test('is one garment, however many costumes use it', async ({ page, context }) => {
    const org = await seedOrg('identity-reuse');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const twelve = await actorRig(page, org, 'Scene twelve', actor);
    const piece = await addNewPiece(page, 'Black Leather Jacket', 'jacket');

    const fourteen = await actorRig(page, org, 'Scene fourteen', actor);
    await useExisting(page, piece.identityId, 'Black Leather Jacket');
    const twentySeven = await actorRig(page, org, 'Scene twenty-seven', actor);
    await useExisting(page, piece.identityId, 'Black Leather Jacket');

    for (const specId of [twelve, fourteen, twentySeven]) {
      await openSpec(page, specId);
      const id = await rowId(page, 'Black Leather Jacket');
      await selectGarment(page, id);
      await expect(
        page.getByTestId('bodysim-active-garment'),
        'a costume is wearing a different jacket',
      ).toHaveAttribute('data-identity', piece.identityId);
    }

    /* And the production owns ONE of them. The picker is where a fourth scene
       would reach for it, so a second row here is the defect itself. */
    await page.getByTestId('bodysim-add-garment').click();
    await expect(page.getByTestId('bodysim-add-panel')
      .locator('[data-testid^="bodysim-use-garment-"]')).toHaveCount(1);
    await expect(page.getByTestId(`bodysim-use-garment-${piece.identityId}`))
      .toContainText('Used in 3');
    await page.getByTestId('bodysim-add-cancel').click();
  });

  /**
   * §15, §59, §70 · SCENE ISOLATION, WHICH IS MANDATORY.
   *
   * Three costumes of one jacket, three fits, and changing the middle one moves
   * neither of the others. Read back by reopening each costume rather than from
   * what was sent — the failure this catches writes the value successfully and
   * ALSO writes it somewhere it should not.
   */
  test('fits differently in each costume, and one change stays where it is made', async ({ page, context }) => {
    const org = await seedOrg('identity-fit');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const twelve = await actorRig(page, org, 'Twelve', actor);
    const piece = await addNewPiece(page, 'Wool Coat', 'jacket');
    await chooseDefaultFit(page, piece.identityId, 'regular');

    const fourteen = await actorRig(page, org, 'Fourteen', actor);
    const bFitting = await useExisting(page, piece.identityId, 'Wool Coat');
    await chooseFit(page, bFitting, 'relaxed');

    const twentySeven = await actorRig(page, org, 'TwentySeven', actor);
    const cFitting = await useExisting(page, piece.identityId, 'Wool Coat');
    await chooseFit(page, cFitting, 'fitted');

    const easeIn = async (specId: string): Promise<number> => {
      await openSpec(page, specId);
      const id = await rowId(page, 'Wool Coat');
      return (await fitFor(page, id, 'AB')).ease;
    };
    const twelveEase = await easeIn(twelve);
    const fourteenEase = await easeIn(fourteen);
    const twentySevenEase = await easeIn(twentySeven);

    /* Three different allowances out of one garment on one body — the fits are
       ordered, so a run where they all came out the same has not merely got
       one number wrong, it has lost the whole distinction. */
    expect(twentySevenEase).toBeLessThan(twelveEase);
    expect(twelveEase).toBeLessThan(fourteenEase);

    // Now move the middle one, and check the outer two never heard about it.
    await openSpec(page, fourteen);
    await chooseFit(page, await rowId(page, 'Wool Coat'), 'oversized');
    expect(await easeIn(fourteen)).toBeGreaterThan(fourteenEase);
    expect(await easeIn(twelve), 'scene 14 reached scene 12').toBeCloseTo(twelveEase, 5);
    expect(await easeIn(twentySeven), 'scene 14 reached scene 27').toBeCloseTo(twentySevenEase, 5);
  });

  /**
   * §7, §39, §41 · FOLLOWING IS NOT THE SAME AS CHOOSING.
   *
   * Two costumes showing "Regular" can be in different states, and the
   * difference is invisible until the garment's default changes: one moves and
   * the other does not. So the source is stated on screen, and the assertion is
   * about what happens AFTER the default changes rather than about the label.
   */
  test('follows the garment’s default until a costume says otherwise', async ({ page, context }) => {
    const org = await seedOrg('identity-inherit');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const following = await actorRig(page, org, 'Following', actor);
    const piece = await addNewPiece(page, 'Peacoat', 'jacket');
    await chooseDefaultFit(page, piece.identityId, 'regular');
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-fit-source', 'garment');
    await expect(page.getByTestId('bodysim-fit-source')).toContainText('Following');

    const chosen = await actorRig(page, org, 'Chosen', actor);
    const chosenFitting = await useExisting(page, piece.identityId, 'Peacoat');
    await chooseFit(page, chosenFitting, 'regular');
    /* The same VALUE, chosen rather than inherited — the pair this test is
       about, and the pair a label alone could not tell apart. */
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-fit-source', 'scene');
    await expect(page.getByTestId('bodysim-fit-source')).toContainText('This scene only');

    const easeIn = async (specId: string): Promise<number> => {
      await openSpec(page, specId);
      return (await fitFor(page, await rowId(page, 'Peacoat'), 'AB')).ease;
    };
    const before = await easeIn(following);
    expect(await easeIn(chosen)).toBeCloseTo(before, 5);

    // Change the garment's own default, from either costume — it is the same row.
    await openSpec(page, following);
    await selectGarment(page, await rowId(page, 'Peacoat'));
    await chooseDefaultFit(page, piece.identityId, 'oversized');

    expect(await easeIn(following), 'the follower did not follow').toBeGreaterThan(before);
    expect(await easeIn(chosen), 'the default overwrote a costume’s own choice')
      .toBeCloseTo(before, 5);

    /* And returning to it is a control, not a matter of guessing which button
       was the original. */
    await openSpec(page, chosen);
    await selectGarment(page, await rowId(page, 'Peacoat'));
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/garments/') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-fit-inherit').click(),
    ]);
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-fit-source', 'garment');
    expect(await easeIn(chosen)).toBeGreaterThan(before);
  });

  /**
   * §16, §40, §60 · THE SAME RULE FOR ALLOWANCES, and the reason the garment
   * has allowances of its own at all.
   *
   * 100cm chest. The garment says 13; scene 14 says 14. Both are read off the
   * table as `body + ease = garment`, which is the arithmetic a costume
   * supervisor does — and the body is identical in both, which is what says
   * there is still one actor.
   */
  test('carries its own allowances, which one costume may override', async ({ page, context }) => {
    const org = await seedOrg('identity-ease');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const twelve = await actorRig(page, org, 'EaseTwelve', actor);
    const piece = await addNewPiece(page, 'Trench', 'jacket');
    await setEase(page, 'garment', 'chest', '13');
    await expect(page.getByTestId('ease-source-chest')).toContainText('Set on this garment');

    const fourteen = await actorRig(page, org, 'EaseFourteen', actor);
    await useExisting(page, piece.identityId, 'Trench');
    await setEase(page, 'scene', 'chest', '14');

    const chest = async (specId: string): Promise<Fit> => {
      await openSpec(page, specId);
      return fitFor(page, await rowId(page, 'Trench'), 'AB');
    };
    const a = await chest(twelve);
    expect(a.body).toBeCloseTo(100, 5);
    expect(a.ease).toBeCloseTo(13, 5);
    expect(a.garment).toBeCloseTo(113, 5);
    expect(a.source, 'the garment’s own allowance is not marked as such').toBe('garment');

    const b = await chest(fourteen);
    expect(b.body, 'two costumes of one actor disagreed about the body').toBeCloseTo(100, 5);
    expect(b.ease).toBeCloseTo(14, 5);
    expect(b.garment).toBeCloseTo(114, 5);
    expect(b.source).toBe('override');

    /* §61 · Move the ACTOR, and both garment measurements move with it — one
       body, two allowances, and no second body anywhere. */
    for (const [specId, expected] of [[twelve, 133], [fourteen, 134]] as const) {
      await openSpec(page, specId);
      await setBody(page, 'AB', '120');
      const fit = await fitFor(page, await rowId(page, 'Trench'), 'AB');
      expect(fit.body).toBeCloseTo(120, 5);
      expect(fit.garment).toBeCloseTo(expected, 5);
    }

    /* And changing the garment's default moves the costume that follows it and
       leaves the one that altered it. */
    await openSpec(page, twelve);
    await selectGarment(page, await rowId(page, 'Trench'));
    await setEase(page, 'garment', 'chest', '9');
    expect((await chest(twelve)).garment).toBeCloseTo(129, 5);
    expect((await chest(fourteen)).garment, 'the default overwrote a costume’s own allowance')
      .toBeCloseTo(134, 5);

    /*
     * AND THE FIGURE AGREES WITH THE TABLE, in both costumes.
     *
     * Two renderings of one allowance: 9cm here and 14cm there, on the same
     * body, so the coat is drawn visibly further out in the costume that
     * altered it. A drawing that fell back to the fit profile's own number
     * would give both the same gap and read as perfectly correct.
     */
    await openSpec(page, twelve);
    const narrow = await chestGap(page, 'Trench');
    await openSpec(page, fourteen);
    const wide = await chestGap(page, 'Trench');
    expect(narrow).toBeGreaterThan(0);
    expect(wide, 'the drawing ignored the allowances the table is showing')
      .toBeGreaterThan(narrow + 1);
  });

  /**
   * §37, §63 · A RENAME HAS NOWHERE TO FAIL TO REACH.
   *
   * Not "propagation works" — there is no propagation. A costume's garment
   * stores no name of its own, so every scene reads the garment's. The fits are
   * checked too: a rename that quietly reset one would be worse than a rename
   * that did not land.
   */
  test('is renamed everywhere at once, and nothing else moves', async ({ page, context }) => {
    const org = await seedOrg('identity-rename');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const one = await actorRig(page, org, 'RenameOne', actor);
    const piece = await addNewPiece(page, 'Leather Jacket', 'jacket');
    const two = await actorRig(page, org, 'RenameTwo', actor);
    const twoFitting = await useExisting(page, piece.identityId, 'Leather Jacket');
    await chooseFit(page, twoFitting, 'oversized');
    const easeBefore = (await fitOf(page, 'AB')).ease;

    await openSpec(page, one);
    await selectGarment(page, await rowId(page, 'Leather Jacket'));
    const field = page.getByTestId('bodysim-piece-name');
    /* More than one character, deliberately: a test that types one keystroke
       passes against a field that remounts on every one of them. */
    await field.fill('Black Leather Jacket');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garment-identities/${piece.identityId}`)
        && r.request().method() === 'PATCH'),
      field.blur(),
    ]);
    await expect(page.getByTestId('bodysim-costume')
      .locator('li[data-garment-name="Black Leather Jacket"]')).toHaveCount(1);

    await openSpec(page, two);
    await expect(
      page.getByTestId('bodysim-costume').locator('li[data-garment-name="Black Leather Jacket"]'),
      'the rename reached one costume and not the other',
    ).toHaveCount(1);
    const after = await fitFor(page, await rowId(page, 'Black Leather Jacket'), 'AB');
    expect(after.ease, 'a rename moved an allowance').toBeCloseTo(easeBefore, 5);
  });

  /**
   * §56, §64, §55, §65 · VISIBILITY AND ORDER BELONG TO THE COSTUME.
   *
   * Both are things a costume person does while working on ONE scene, and both
   * would be catastrophic as properties of the garment: hiding the jacket to
   * look at the shirt in scene 14 must not undress scene 12.
   */
  test('is hidden and ordered per costume, never per garment', async ({ page, context }) => {
    const org = await seedOrg('identity-view');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const twelve = await actorRig(page, org, 'ViewTwelve', actor);
    const shirt = await addNewPiece(page, 'White Shirt', 'top');
    const jacket = await addNewPiece(page, 'Leather Jacket', 'jacket');

    /* Scene 14 puts them on in the OTHER order — same two garments, a different
       costume. Order is a fact about a scene, not about a jacket. */
    const fourteen = await actorRig(page, org, 'ViewFourteen', actor);
    await useExisting(page, jacket.identityId, 'Leather Jacket');
    await useExisting(page, shirt.identityId, 'White Shirt');

    const order = async (specId: string): Promise<string[]> => {
      await openSpec(page, specId);
      const f = await figure(page);
      return f.garments.map((l) => l.name);
    };
    expect(await order(twelve)).toEqual(['White Shirt', 'Leather Jacket']);
    expect(await order(fourteen), 'one costume’s layer order reached another')
      .toEqual(['Leather Jacket', 'White Shirt']);

    // Hide the jacket here, and only here.
    await openSpec(page, fourteen);
    const hiddenId = await rowId(page, 'Leather Jacket');
    /* ARMED BEFORE THE CLICK. Visibility is optimistic, so the attribute flips
       instantly and the PATCH can complete while that assertion runs — a
       listener attached afterwards would then wait for a response that has
       already been and gone. It timed out at 90s in CI and passed locally. */
    const hiddenSaved = page.waitForResponse((r) => r.url().includes(`/garments/${hiddenId}`)
      && r.request().method() === 'PATCH');
    await page.getByTestId(`bodysim-garment-visible-${hiddenId}`).click();
    await expect(page.getByTestId(`bodysim-garment-${hiddenId}`))
      .toHaveAttribute('data-visible', 'false');
    await hiddenSaved;

    expect(await order(fourteen)).toEqual(['White Shirt']);
    /* Hidden, not lost — it is still in the list, still configurable, and the
       checkbox must never read as a delete. */
    await expect(page.getByTestId(`bodysim-garment-${hiddenId}`)).toHaveCount(1);
    expect(await order(twelve), 'hiding a garment in one costume hid it in another')
      .toEqual(['White Shirt', 'Leather Jacket']);
  });

  /**
   * §36, §62 · DROPPING IT FROM ONE COSTUME IS NOT RETIRING IT.
   *
   * The reverse would take a jacket out of three scenes at once, and a costume
   * missing from a scene nobody was looking at reads exactly like a costume
   * nobody ever added.
   */
  test('survives being dropped from one costume', async ({ page, context }) => {
    const org = await seedOrg('identity-delete');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const kept = await actorRig(page, org, 'Kept', actor);
    const piece = await addNewPiece(page, 'Duffle Coat', 'jacket');
    const dropped = await actorRig(page, org, 'Dropped', actor);
    const doomed = await useExisting(page, piece.identityId, 'Duffle Coat');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${doomed}`)
        && r.request().method() === 'DELETE'),
      page.getByTestId(`bodysim-garment-remove-${doomed}`).click(),
    ]);
    await expect(page.getByTestId('bodysim-costume')
      .locator('li[data-garment-name="Duffle Coat"]')).toHaveCount(0);

    await openSpec(page, kept);
    await expect(
      page.getByTestId('bodysim-costume').locator('li[data-garment-name="Duffle Coat"]'),
      'dropping one costume’s garment removed it from another',
    ).toHaveCount(1);

    /* And it is still in the production's wardrobe, ready for a fourth scene. */
    await page.getByTestId('bodysim-add-garment').click();
    await expect(page.getByTestId(`bodysim-use-garment-${piece.identityId}`)).toHaveCount(1);
    await expect(page.getByTestId(`bodysim-use-garment-${piece.identityId}`)).toContainText('Used in 1');
  });

  /**
   * CUTTING A GARMENT LOOSE KEEPS WHAT IT SHOWED.
   *
   * A costume's garment stores no name and no fit while it follows a piece, so
   * unlinking has to write both in. Nothing visible may change at that moment —
   * only what a later change to the garment would reach.
   */
  test('can be turned back into a garment of one scene without losing anything', async ({ page, context }) => {
    const org = await seedOrg('identity-unlink');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const other = await actorRig(page, org, 'UnlinkOther', actor);
    const piece = await addNewPiece(page, 'Bomber', 'jacket');
    await chooseDefaultFit(page, piece.identityId, 'relaxed');

    const here = await actorRig(page, org, 'UnlinkHere', actor);
    const fitting = await useExisting(page, piece.identityId, 'Bomber');
    const before = await fitFor(page, fitting, 'AB');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${fitting}`)
        && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-unlink-garment').click(),
    ]);
    await expect(page.getByTestId('bodysim-piece')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-identity', '');

    const after = await fitOf(page, 'AB');
    expect(after.ease, 'unlinking moved an allowance').toBeCloseTo(before.ease, 5);
    expect(after.garment).toBeCloseTo(before.garment, 5);
    await expect(page.getByTestId('bodysim-costume')
      .locator('li[data-garment-name="Bomber"]')).toHaveCount(1);

    /* The garment itself is untouched — unlinking one costume is not retiring
       a piece the rest of the production is still wearing. */
    await openSpec(page, other);
    await expect(page.getByTestId('bodysim-costume')
      .locator('li[data-garment-name="Bomber"]')).toHaveCount(1);

    /* And it no longer follows: a change to the garment's default now reaches
       the other costume and not this one. */
    await selectGarment(page, await rowId(page, 'Bomber'));
    const otherBefore = (await fitOf(page, 'AB')).ease;
    await chooseDefaultFit(page, piece.identityId, 'oversized');
    await expect.poll(async () => (await fitOf(page, 'AB')).ease).toBeGreaterThan(otherBefore);

    await openSpec(page, here);
    expect((await fitFor(page, await rowId(page, 'Bomber'), 'AB')).ease)
      .toBeCloseTo(before.ease, 5);
  });

  /**
   * §28, §69 · THE PRODUCTION SHEET NAMES THE SAME PIECE THE SCREEN DOES.
   *
   * And it asks the same function for the numbers. The proof is arithmetic a
   * reader can do: the sheet's body, ease and garment are the screen's, to two
   * decimal places, for a costume that altered its allowance.
   */
  test('prints under its own name, with this scene’s fit and where else it is worn', async ({ page, context }) => {
    const org = await seedOrg('identity-print');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    const twelve = await actorRig(page, org, 'PrintTwelve', actor);
    const piece = await addNewPiece(page, 'Black Leather Jacket', 'jacket');

    const fourteen = await actorRig(page, org, 'PrintFourteen', actor);
    const fitting = await useExisting(page, piece.identityId, 'Black Leather Jacket');
    await chooseFit(page, fitting, 'relaxed');
    await setEase(page, 'scene', 'chest', '21');
    const screen = await fitFor(page, fitting, 'AB');

    await page.goto(at(`/measurements/specs/${fourteen}/print`));
    const section = page.getByTestId(`print-garment-${fitting}`);
    await expect(section).toBeVisible();
    await expect(section).toContainText('Black Leather Jacket');
    await expect(section, 'the sheet did not say whose decision the fit was')
      .toContainText('set for this costume');

    const row = page.getByTestId(`print-fit-${fitting}-AB`);
    await expect(row).toHaveAttribute('data-body-cm', screen.body.toFixed(2));
    await expect(row).toHaveAttribute('data-ease-cm', screen.ease.toFixed(2));
    await expect(row).toHaveAttribute('data-garment-cm', screen.garment.toFixed(2));
    expect(screen.garment).toBeCloseTo(121, 5);

    /* §29 · And the one thing a scene-specific sheet cannot say on its own:
       that this is the jacket from the other day, so nobody orders a second. */
    await expect(page.getByTestId(`print-garment-elsewhere-${fitting}`))
      .toContainText('PrintTwelve');
    expect(twelve).not.toBe(fourteen);
  });

  /**
   * §48, §68 · GENERIC SIZING STILL GRADES THE BODY FIRST.
   *
   * A reusable garment across a size chart: each size gets its own body, and
   * the SAME allowance is added to each. Grading is a body concern and a
   * garment identity is not graded.
   */
  test('derives every size of a size chart from that size’s body', async ({ page, context }) => {
    const org = await seedOrg('identity-generic');
    await useSession(context, org);

    /* No character here on purpose: this is the GENERIC path, a size chart
       rather than one actor, and it has to keep working. */
    await newSpec(page, 'Generic chart');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    /* A size chart has no single body value — it has a base and a grade, one
       cell per size. The base is what the sketch measured, and asserting it
       rather than typing it keeps this test honest about where it came from. */
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    const grade = page.getByTestId('grade-AB');
    await grade.fill('4');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      grade.blur(),
    ]);

    const piece = await addNewPiece(page, 'House Jacket', 'jacket');
    await setEase(page, 'garment', 'chest', '10');
    expect(piece.identityId).not.toBe('');

    /* Read from the SIZE CELLS, not from the row's own summary: the row
       reports the base size, and every other size is its own cell. */
    for (const [size, body] of [['XS', 92], ['S', 96], ['M', 100], ['L', 104], ['XL', 108]] as const) {
      const cell = page.locator(`[data-row-key="AB"] [data-testid="cell-AB-${size}"]`)
        .locator('xpath=..');
      await expect(cell).toHaveAttribute('data-body-cm', body.toFixed(2));
      await expect(cell, 'a size derived its garment from another size’s body')
        .toHaveAttribute('data-garment-cm', (body + 10).toFixed(2));
    }
    /* The allowance is the GARMENT's, once, and the same at every size —
       grading is a body concern and a recurring garment is not graded. */
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-ease-cm', '10.00');
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-ease-source', 'garment');
  });

  /**
   * §34, §66, §67 · EVERYTHING THAT CAME BEFORE STILL WORKS.
   *
   * A costume whose garment exists in one scene only is Phase 8's path, and it
   * has to keep behaving exactly as it did — no piece panel, its own name
   * editable in the list, and no scope switch, because there is nothing to
   * choose between.
   */
  test('leaves a scene-only garment exactly as it was', async ({ page, context }) => {
    const org = await seedOrg('identity-legacy');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');
    await actorRig(page, org, 'SceneOnly', actor);

    const id = await addSceneOnly(page, 'One-off Cape', 'jacket');
    await expect(page.getByTestId('bodysim-piece')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-ease-scope')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-identity', '');
    await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-fit-source', 'own');

    const fit = await fitOf(page, 'AB');
    expect(fit.status).toBe('applied');
    expect(fit.garment).toBeCloseTo(fit.body + fit.ease, 5);

    /* Its name is still its own, edited in the list — and typing more than one
       character, because a field that remounts per keystroke passes a test that
       types one. */
    const field = page.getByTestId(`bodysim-garment-name-${id}`);
    await field.fill('Renamed Cape');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${id}`) && r.request().method() === 'PATCH'),
      field.blur(),
    ]);
    await expect(page.getByTestId(`bodysim-garment-${id}`))
      .toHaveAttribute('data-garment-name', 'Renamed Cape');

    /*
     * And a costume with no rows at all is still its own single garment —
     * asserted on the DRAWING, not on the active-garment line.
     *
     * That line falls back to `specification` when there is no garment at all,
     * so it says the right thing whether the resolution produced one garment or
     * none: a version of `resolveGarments` returning an EMPTY list passed this
     * test until the layer count was added. Found by sabotage, which is the
     * only thing that could have found it — the assertion was green on exactly
     * the data it existed to refuse.
     */
    await actorRig(page, org, 'NoRows', actor);
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-garment', 'specification');
    const bare = await figure(page);
    expect(bare.garments, 'a costume with no garment rows drew no clothes').toHaveLength(1);
    expect(bare.garments[0]?.id).toBe('specification');
  });

  /**
   * §42, §43 · IT ALL SURVIVES A RELOAD.
   *
   * Not React state: the garment, the costume's fitting, its own fit, its own
   * allowance and the garment's default are all rows, and a reload is the only
   * thing that can tell the difference.
   */
  test('is still itself after a reload', async ({ page, context }) => {
    const org = await seedOrg('identity-reload');
    await useSession(context, org);
    /* ONE ACTOR, several scenes — which is the situation this whole phase is
       about. Every specification below measures the same person. */
    const actor = await seedCharacter(org, 'Hero');

    await actorRig(page, org, 'Reload', actor);
    const piece = await addNewPiece(page, 'Overcoat', 'jacket');
    await setEase(page, 'garment', 'chest', '12');
    const fitting = await rowId(page, 'Overcoat');
    await chooseFit(page, fitting, 'relaxed');
    await setEase(page, 'scene', 'waist', '15');
    const before = await fitFor(page, fitting, 'AB');

    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('body-simulation-panel')).toBeVisible();

    const sameRow = await rowId(page, 'Overcoat');
    expect(sameRow).toBe(fitting);
    await selectGarment(page, sameRow);
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-identity', piece.identityId);
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-fit-source', 'scene');

    const after = await fitOf(page, 'AB');
    expect(after.body).toBeCloseTo(before.body, 5);
    expect(after.ease).toBeCloseTo(before.ease, 5);
    expect(after.garment).toBeCloseTo(before.garment, 5);
    expect((await fitOf(page, 'CD')).ease, 'this costume’s own allowance did not survive')
      .toBeCloseTo(15, 5);
  });
});
