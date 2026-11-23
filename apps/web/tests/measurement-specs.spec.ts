/**
 * Garment measurement specifications — end to end, against the real stack.
 *
 * Same discipline as characters.spec.ts: apps/api/test/measurement-specs.test.ts
 * proves the API's grading, override and sketch-distance arithmetic are
 * correct; this proves the BROWSER drives them correctly — the two-click
 * canvas interaction (now across three simultaneous front/side/back panels),
 * the debounced autosave, the calculated-vs-override distinction, the
 * bidirectional sketch/table selection, the cm/in toggle, grid/zoom controls,
 * and the categorized POM picker are all client-side behaviour no
 * integration test touches.
 *
 * `gridClick` converts a GRID position to a click on a named panel's actual
 * rendered bounding box — resistant to whatever pixel-per-unit constant or
 * zoom level the canvas currently uses, which matters here specifically
 * because zoom changes that ratio on purpose (see the "zoom" describe block).
 */
import { createHash } from 'node:crypto';

import postgres from 'postgres';
import { expect, test, type Page, type Response } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

type View = 'front' | 'side' | 'back';
const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

/** A script, one scene, and one character — the minimal real fixture the
 * optional Scene picker and Character mode tests need. Same shape
 * characters.spec.ts's own `seedCast` uses; duplicated rather than
 * imported, matching this codebase's existing convention of each spec file
 * seeding its own fixtures independently. */
/**
 * A SCENE FINGERPRINT THE PARSER COULD ACTUALLY HAVE EMITTED.
 *
 * This fixture seeded `fp-<orgId>`, which is not a fingerprint — the parser's
 * is `sha256(...).slice(0, 32)`, 32 lowercase hex characters
 * (`packages/screenplay-parser/src/scenes.ts`). It did not matter until
 * migration 0070 moved `measurement_specifications` off the scene ROW UUID
 * onto the derived `p:<fingerprint>` key, with a CHECK pinning that shape and
 * a read that joins `('p:' || scenes.fingerprint) = scene_key`. A synthetic
 * value cannot satisfy either, so the spec's scene link resolved to no scene
 * and the picker rendered its clear button with no slug beside it.
 *
 * The same fixture flaw was found and fixed in `apps/api/test/`
 * (`dc40db3`); this is the web half of it. Fixed here rather than by
 * loosening the constraint or the join: the column is right and the fixture
 * was seeding something no parse could produce.
 */
function sceneFingerprint(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 32);
}

async function seedSceneAndCharacter(org: Seeded): Promise<{ sceneId: string; sceneSlug: string; characterId: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}::uuid, ${org.projectId}::uuid,
              ${org.orgId.replace(/-/g, '').slice(0, 64).padEnd(64, '0')}, 'fountain', 'e2e')
      returning id`;
    const slug = 'INT. WAR ROOM - NIGHT';
    const [scene] = await sql<{ id: string }[]>`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, fingerprint,
        slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, 0, 1000,
        ${sceneFingerprint(org.orgId)}, ${`sfp-${org.orgId}`}, 0, ${slug},
        ${sql.array(['WAR ROOM'])}, 'The room is cold.', 'slug.intext.v1'
      ) returning id`;
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 1, 1)
      returning id`;
    return { sceneId: scene?.id ?? '', sceneSlug: slug, characterId: character?.id ?? '' };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * The croquis lives in the actor workspace's Simulation mode. Photo is what
 * opens — this is a screen for measuring an actor — so a test that wants the
 * figure asks for it, which is one labelled click rather than a second panel
 * permanently on screen.
 */
async function showSimulation(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

async function createSpecification(page: Page, name: string): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  // Default size range (XS, S, M, L, XL) and base (M) are left as-is.
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
}

/**
 * Wait until every header save has FINISHED, read off the header's own badge,
 * which says Saved only when no header field is unsent or in flight.
 *
 * A state, not a sleep. These tests used to wait a fixed 2s and reload, which
 * stands in for "the saves are done" only while the host keeps time: one
 * stalled run took 29s to come back from that 2s, the debounce fired just as
 * late, and the reload read the server 51ms after the name's PATCH left — a
 * red that looked like a lost edit and was a reload racing a save on the wire.
 * Waiting for the state cannot let a defect through either: a save the code
 * never sends is not sent however long anybody waits.
 */
async function headerSaved(page: Page): Promise<void> {
  await expect(page.getByTestId('spec-header-save')).toHaveText('Saved', { timeout: 60_000 });
}

/** A click at a GRID position on the named panel, converted through that
 * panel's OWN current rendered size — correct at any zoom level, because it
 * is computed at click time rather than assuming a fixed pixels-per-unit. */
async function gridClick(page: Page, view: View, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId(`measurement-canvas-${view}`);
  const box = await canvas.boundingBox();
  if (box === null) throw new Error(`${view} canvas not found`);
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

/**
 * Arms "Measure", clicks two points on the given panel, and waits for the
 * POM this creates. Grid (2, gy) → (endGx, gy) — a horizontal line, so its
 * length in grid units is exactly `endGx - 2`, which at the spec's default
 * 10cm/unit scale is `(endGx - 2) * 10` centimetres.
 */
async function measureSegment(page: Page, view: View, gy: number, endGx: number, startGx = 2): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, view, startGx, gy);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, view, endGx, gy),
  ]);
}

async function measureOnCanvas(page: Page, view: View = 'front'): Promise<void> {
  await measureSegment(page, view, 2, 12); // 10 units = 100cm
}

/**
 * Drags an SVG point handle to a GRID position using real mouse events —
 * the component listens for pointerdown/move/up, not HTML5 drag-and-drop, so
 * Playwright's `dragTo()` (which simulates the latter) would not fire any of
 * them. Grid → page-pixel conversion uses the panel's actual rendered
 * bounding box, the same box the component's own `toGrid()` measures against,
 * so this stays correct regardless of zoom or any other CSS scaling.
 */
async function dragHandle(
  page: Page, view: View, handleTestId: string, toGridX: number, toGridY: number,
): Promise<void> {
  const canvas = page.getByTestId(`measurement-canvas-${view}`);
  const handle = page.getByTestId(handleTestId);
  // `page.mouse` works in raw viewport coordinates and, unlike a locator
  // action such as `.click()`, does NOT auto-scroll its target into view
  // first. Filling the grade/tolerance/cell inputs just before a drag (as
  // the override-preservation test does) can leave the browser having
  // auto-scrolled the focused input into view, carrying the canvas off the
  // TOP of the viewport. Scrolling the HANDLE into view specifically is what
  // a real user reaching for that exact point on the page would cause, and
  // is the only scroll target precise enough to guarantee a positive,
  // on-screen bounding box below.
  await handle.scrollIntoViewIfNeeded();
  const canvasBox = await canvas.boundingBox();
  const handleBox = await handle.boundingBox();
  if (canvasBox === null || handleBox === null) throw new Error('canvas or handle not found');
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    canvasBox.x + (toGridX / GRID_WIDTH) * canvasBox.width,
    canvasBox.y + (toGridY / GRID_HEIGHT) * canvasBox.height,
    { steps: 5 },
  );
  await page.mouse.up();
}

async function nameMeasurement(page: Page, rowTestId: string, name: string): Promise<void> {
  const input = page.getByTestId(`name-${rowTestId}`);
  await input.fill(name);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
    input.blur(),
  ]);
}

test.describe('the specifications list', () => {
  test('says there are none yet, and creates one from scratch', async ({ page, context }) => {
    const org = await seedOrg('specs-empty');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    await expect(page.getByTestId('empty-specs')).toBeVisible();

    await createSpecification(page, 'Bomber Jacket');
    await expect(page.getByTestId('spec-editor-name')).toHaveValue('Bomber Jacket');
    await expect(page.getByTestId('size-chip-M')).toContainText('(base)');
  });

  test('the cast measurements page links here', async ({ page, context }) => {
    const org = await seedOrg('specs-link');
    await useSession(context, org);
    await page.goto('/measurements');
    await page.getByRole('link', { name: /garment specifications/i }).click();
    await expect(page).toHaveURL(/\/measurements\/specs$/);
  });

  test('a newly created specification appears in the list with its category', async ({ page, context }) => {
    const org = await seedOrg('specs-list');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    await page.getByTestId('new-spec').click();
    await page.getByTestId('spec-name-input').fill('Trench Coat');
    await page.getByTestId('spec-new-category').fill('Jackets & Coats');
    await Promise.all([
      page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
      page.getByTestId('create-spec').click(),
    ]);

    await page.goto('/measurements/specs');
    const card = page.getByTestId('spec-card').filter({ hasText: 'Trench Coat' });
    await expect(card).toContainText('Jackets & Coats');
  });

  /*
   * A REFUSED CREATE AND AN EMPTY LIST ARE DIFFERENT THINGS.
   *
   * The refusal rendered correctly and carried no test id, so nothing could
   * see it — the same state every failure panel on this page's neighbours was
   * in before `unreadable-is-not-empty.spec.ts` was written. It is additive
   * rather than a replacement: the list is still legitimately empty, so
   * `empty-specs` stays, and the refusal appears beside it.
   */
  test('a refused create says it was refused, and the empty list still says it is empty',
    async ({ page, context }) => {
      const org = await seedOrg('specs-create-refused');
      await useSession(context, org);

      await page.route('**/api/measurement-specs', async (route) => {
        if (route.request().method() !== 'POST') { await route.continue(); return; }
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'the specification could not be created' }),
        });
      });

      await page.goto('/measurements/specs');

      /* NON-VACUITY, and it is the whole reason this is two assertions rather
         than one: the refusal marker must be ABSENT before the refused create,
         or a page that always rendered it would pass below. */
      await expect(page.getByTestId('empty-specs')).toBeVisible();
      await expect(page.getByTestId('spec-create-error')).toHaveCount(0);

      await page.getByTestId('new-spec').click();
      await page.getByTestId('spec-name-input').fill('Trench Coat');
      await page.getByTestId('create-spec').click();

      /* THE SERVER'S OWN WORDS, never a phrasing invented here. */
      await expect(page.getByTestId('spec-create-error'))
        .toContainText('the specification could not be created');

      /* AND IT DID NOT SUCCEED. A successful create pushes to the new
         specification's route, so still being on the list is the assertion
         that nothing was made. */
      await expect(page).toHaveURL(/\/measurements\/specs$/);

      /* THE FORM STAYS OPEN, which is why `empty-specs` is correctly absent
         here: it renders on `specs.length === 0 && !showForm`. An earlier
         version of this test asserted the empty panel was visible at this
         point and failed against a correct page — the same
         matching-on-behaviour-never-verified trap as inventing a test id.
         Staying open is the right behaviour: you retry from the form you
         are standing in. */
      await expect(page.getByTestId('new-spec-form')).toBeVisible();

      /* CLOSING IT BRINGS THE EMPTY STATE BACK, and that is the assertion
         that the refusal created nothing — a list that had gained a row would
         render `spec-cards` instead. */
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByTestId('empty-specs')).toBeVisible();
      await expect(page.getByTestId('spec-card')).toHaveCount(0);
    });
});

test.describe('one workspace: three views at once', () => {
  test('front, side and back all render simultaneously — no tab switch needed', async ({ page, context }) => {
    const org = await seedOrg('three-views');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('measurement-canvas-front')).toBeVisible();
    await expect(page.getByTestId('measurement-canvas-side')).toBeVisible();
    await expect(page.getByTestId('measurement-canvas-back')).toBeVisible();
  });

  test('the marker-label sequence is shared across views, not restarted per view', async ({ page, context }) => {
    const org = await seedOrg('cross-view-labels');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await measureSegment(page, 'front', 2, 12); // A-B, 100cm, on FRONT
    await measureSegment(page, 'side', 6, 7); // C-D, 50cm, on SIDE — continues the sequence
    await measureSegment(page, 'back', 10, 27); // E-F, 250cm, on BACK

    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-C-D')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-E-F')).toBeVisible();
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    await expect(page.getByTestId('base-CD')).toHaveValue('50');
    await expect(page.getByTestId('base-EF')).toHaveValue('250');
    // Each row records which panel it came from.
    await expect(page.locator('[data-testid="pom-row"]').filter({ hasText: 'A–B' })).toContainText('front');
    await expect(page.locator('[data-testid="pom-row"]').filter({ hasText: 'C–D' })).toContainText('side');
    await expect(page.locator('[data-testid="pom-row"]').filter({ hasText: 'E–F' })).toContainText('back');
  });

  test('clicking a different panel mid-measurement restarts the pending point there instead of crossing views', async ({
    page, context,
  }) => {
    const org = await seedOrg('switch-mid-measure');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await page.getByTestId('arm-measure').click();
    await gridClick(page, 'front', 2, 2); // first point on FRONT
    await expect(page.getByTestId('canvas-status-bar')).toHaveText('Click the second point.');

    // A click on a DIFFERENT panel restarts the pending point there instead
    // of pairing with the front click — a POM's two points share one
    // coordinate space, so nothing is created yet.
    await gridClick(page, 'side', 5, 5);
    await expect(page.getByTestId('canvas-status-bar')).toHaveText('Click the second point.'); // still armed, now pending on SIDE
    await expect(page.getByTestId('no-poms')).toBeVisible();

    // Completing on that SAME (side) panel finishes the measurement, on side alone.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 'side', 15, 5),
    ]);
    const created = page.getByTestId('pom-row').first();
    await expect(created).toContainText('side');
    await expect(page.getByTestId('base-AB')).toHaveValue('100'); // 10 units at side's own scale
  });
});

test.describe('the sketch workflow: click two points, get a POM', () => {
  test('a measurement line and a table row both appear immediately, with no page navigation', async ({
    page, context,
  }) => {
    const org = await seedOrg('sketch-create');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('no-poms')).toBeVisible();
    await measureOnCanvas(page);

    // The line, with its A/B markers, is on the front canvas.
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    // The row is in the table — same page, no navigation.
    await expect(page).toHaveURL(/\/measurements\/specs\/[0-9a-f-]+$/);
    await expect(page.getByTestId('no-poms')).toHaveCount(0);
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    // It starts unnamed — naming is the next, separate step.
    await expect(page.getByTestId('name-AB')).toHaveValue('');
  });

  test('naming a measurement after placing it updates the row without moving the line', async ({
    page, context,
  }) => {
    const org = await seedOrg('sketch-name');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    await nameMeasurement(page, 'AB', 'Chest');
    await expect(page.getByTestId('name-AB')).toHaveValue('Chest');
    // The geometric measurement is untouched by naming it.
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
  });

  test('a second measurement gets the next marker label pair', async ({ page, context }) => {
    const org = await seedOrg('sketch-labels');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await measureOnCanvas(page);

    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-C-D')).toBeVisible();
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    await expect(page.getByTestId('base-CD')).toHaveValue('100');
  });
});

test.describe('the categorized POM picker', () => {
  test('offers real, category-grouped suggestions and completes a row on selection', async ({ page, context }) => {
    const org = await seedOrg('pom-picker');
    await useSession(context, org);
    const category = await page.request.post('/api/measurement-categories', {
      data: { name: 'Outerwear / Jackets / Coats' },
    });
    const { id: categoryId } = await category.json() as { id: string };
    await page.request.post('/api/pom-definitions', {
      data: { name: 'Body Length', categoryId, description: '1cm below armhole' },
    });

    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    const nameInput = page.getByTestId('name-AB');
    await nameInput.click();
    const menu = page.getByTestId('name-AB-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Outerwear / Jackets / Coats');
    await expect(menu).toContainText('Body Length');
    await expect(menu).toContainText('1cm below armhole');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('name-AB-option-body_length').click(),
    ]);
    await expect(nameInput).toHaveValue('Body Length');
  });

  test('typing a name with no match still saves as free text on blur', async ({ page, context }) => {
    const org = await seedOrg('pom-picker-freetext');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    await nameMeasurement(page, 'AB', 'A Wholly Custom POM');
    await expect(page.getByTestId('name-AB')).toHaveValue('A Wholly Custom POM');
  });
});

test.describe('grid and zoom', () => {
  test('the grid toggle shows and hides the grid without touching any measurement', async ({ page, context }) => {
    const org = await seedOrg('grid-toggle');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    const grid = page.locator('[data-testid="measurement-canvas-front"] .canvas-grid');
    await expect(grid).toHaveCount(1);
    await page.getByTestId('toggle-grid').click();
    await expect(grid).toHaveCount(0);
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible(); // unaffected

    await page.getByTestId('toggle-grid').click();
    await expect(grid).toHaveCount(1);
  });

  test('zoom in and out change the displayed percentage and the panel size', async ({ page, context }) => {
    const org = await seedOrg('zoom-controls');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('zoom-pct')).toHaveText('100%');
    const before = await page.getByTestId('measurement-canvas-front').boundingBox();

    await page.getByTestId('zoom-in').click();
    await expect(page.getByTestId('zoom-pct')).toHaveText('115%');
    const after = await page.getByTestId('measurement-canvas-front').boundingBox();
    expect(after?.width ?? 0).toBeGreaterThan(before?.width ?? 0);

    await page.getByTestId('zoom-out').click();
    await page.getByTestId('zoom-out').click();
    await expect(page.getByTestId('zoom-pct')).toHaveText('85%');

    await page.getByTestId('zoom-fit').click();
    await expect(page.getByTestId('zoom-pct')).toHaveText(/^\d+%$/);
  });

  test('a click still lands on the correct grid square after zooming in', async ({ page, context }) => {
    const org = await seedOrg('zoom-click-accuracy');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await page.getByTestId('zoom-in').click();
    await page.getByTestId('zoom-in').click();
    await page.getByTestId('zoom-in').click();
    await expect(page.getByTestId('zoom-pct')).toHaveText('145%');

    await measureOnCanvas(page); // still grid (2,2)→(12,2): 100cm, regardless of zoom
    // A TOLERANT check, deliberately, for the same reason the middle-handle
    // stretch test below is: a real click is dispatched at integer device
    // pixels, and at a non-integer pixels-per-unit ratio (9 * 1.45 here) that
    // can round the achieved grid position a fraction of a unit short,
    // occasionally tipping `toGrid`'s own 0.1-unit rounding the other way —
    // observed as 99cm against a requested 100cm. That is sub-pixel click
    // rounding, not a `toGrid`/`distanceCm` bug (both are plain, verified
    // arithmetic). What this test exists to prove is that zoom does not
    // grossly mis-locate a click, not pixel-perfect centimetre equality.
    const base = await page.getByTestId('base-AB').inputValue();
    expect(Number(base)).toBeGreaterThanOrEqual(98);
    expect(Number(base)).toBeLessThanOrEqual(100);
  });
});

test.describe('scale: category default and manual override', () => {
  test('choosing a category with a known default nudges the scale on an empty, untouched spec', async ({
    page, context,
  }) => {
    const org = await seedOrg('scale-autoset');
    await useSession(context, org);
    await page.request.post('/api/measurement-categories', { data: { name: 'Tops' } });
    await createSpecification(page, 'Silk Blouse');

    await expect(page.getByTestId('spec-scale-input')).toHaveValue('10'); // system default, no category yet
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('spec-editor-category').selectOption({ label: 'Tops' }),
    ]);
    await expect(page.getByTestId('spec-scale-input')).toHaveValue('8');
    await expect(page.getByTestId('scale-auto-set')).toHaveText('Auto-Set For Tops');
  });

  test('the scale field can still be set manually', async ({ page, context }) => {
    const org = await seedOrg('scale-manual');
    await useSession(context, org);
    await createSpecification(page, 'Custom Scale Jacket');

    await page.getByTestId('spec-scale-input').fill('15');
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );
    await expect(page.getByTestId('spec-scale-input')).toHaveValue('15');
    await page.reload();
    await expect(page.getByTestId('spec-scale-input')).toHaveValue('15');
  });

  test('changing the scale never rescales an already-placed measurement', async ({ page, context }) => {
    const org = await seedOrg('scale-no-retroactive');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // base = 100cm at the default 10cm/unit scale

    await page.getByTestId('spec-scale-input').fill('20');
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );
    await expect(page.getByTestId('base-AB')).toHaveValue('100'); // unchanged
  });
});

test.describe('measure guide and how to use', () => {
  test('open simple help panels, one at a time', async ({ page, context }) => {
    const org = await seedOrg('guides');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await page.getByTestId('measure-guide-toggle').click();
    await expect(page.getByTestId('measure-guide-popover')).toBeVisible();

    await page.getByTestId('how-to-use-toggle').click();
    await expect(page.getByTestId('how-to-use-popover')).toBeVisible();
    await expect(page.getByTestId('measure-guide-popover')).toHaveCount(0);
  });
});

test.describe('the persistent status bar', () => {
  test('text tracks the measure tool: idle, first point, second point, just added', async ({ page, context }) => {
    const org = await seedOrg('status-bar');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('canvas-status-bar')).toHaveText(
      'Add POM: click two points — value auto-fills from the grid. Override in the table if needed.',
    );

    await page.getByTestId('arm-measure').click();
    await expect(page.getByTestId('canvas-status-bar')).toHaveText('Click the first point.');

    await gridClick(page, 'front', 2, 2);
    await expect(page.getByTestId('canvas-status-bar')).toHaveText('Click the second point.');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 'front', 12, 2),
    ]);
    await expect(page.getByTestId('canvas-status-bar')).toHaveText('Measurement added.');
  });
});

test.describe('bidirectional selection', () => {
  test('clicking the table row highlights its line on the canvas', async ({ page, context }) => {
    const org = await seedOrg('select-row');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    // A freshly placed measurement is selected automatically — the whole
    // point of the click completing is immediate feedback. Toggle it off
    // first so the row-click assertion below tests the actual behaviour
    // rather than a state the click coincidentally started in.
    //
    // Clicked on the "Points" cell specifically, not the row's default
    // center: every other cell holds an input, and those correctly stop the
    // click from toggling selection — a click meant to focus a field for
    // editing must not also flip what the canvas highlights.
    const line = page.getByTestId('sketch-measurement-A-B');
    const row = page.getByTestId('pom-row');
    const pointsCell = row.locator('td').first();
    await expect(line).toHaveClass(/is-selected/);
    await pointsCell.click();
    await expect(line).not.toHaveClass(/is-selected/);

    await pointsCell.click();
    await expect(line).toHaveClass(/is-selected/);
  });

  test('clicking the sketch line highlights its table row', async ({ page, context }) => {
    const org = await seedOrg('select-line');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    const row = page.getByTestId('pom-row');
    const line = page.getByTestId('sketch-measurement-A-B');
    await expect(row).toHaveClass(/is-selected/); // selected on creation
    await line.click();
    await expect(row).not.toHaveClass(/is-selected/); // toggled off

    await line.click();
    await expect(row).toHaveClass(/is-selected/);
  });
});

test.describe('the specification editor: grading, tolerance, overrides', () => {
  test('a grade calculates every size from the sketch-derived base, and Rules displays a signed increment', async ({
    page, context,
  }) => {
    const org = await seedOrg('spec-grading');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // base = 100cm

    const grade = page.getByTestId('grade-AB');
    await grade.fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    // Re-syncs from the server as a SIGNED increment, matching the reference's "+2"/"-1" style.
    await expect(grade).toHaveValue('+4');

    await expect(page.getByTestId('cell-AB-XS')).toHaveValue('92');
    await expect(page.getByTestId('cell-AB-S')).toHaveValue('96');
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('100');
    await expect(page.getByTestId('cell-AB-L')).toHaveValue('104');
    await expect(page.getByTestId('cell-AB-XL')).toHaveValue('108');

    const tolerance = page.getByTestId('tolerance-AB');
    await tolerance.fill('0.5');
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');
    await expect(tolerance).toHaveValue('0.5');
    // Tolerance never enters the arithmetic.
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('100');
    // A calculated cell carries no reset control — there is nothing to reset.
    await expect(page.getByTestId('reset-AB-M')).toHaveCount(0);
  });

  test('overriding a cell survives a grade change, dragging the endpoint, and a reload', async ({
    page, context,
  }) => {
    const org = await seedOrg('spec-override');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await page.getByTestId('grade-AB').fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );

    const mCell = page.getByTestId('cell-AB-M');
    await mCell.fill('97.5');
    await page.waitForResponse((r) => r.url().includes('/values/M') && r.request().method() === 'PATCH');
    await expect(page.getByTestId('reset-AB-M')).toBeVisible();

    // Changing the grade recalculates every OTHER size, but not the override.
    await page.getByTestId('grade-AB').fill('5');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    await expect(page.getByTestId('cell-AB-XL')).toHaveValue('110'); // 100 + 5*2
    await expect(mCell).toHaveValue('97.5'); // untouched

    await page.reload();
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('97.5');
    await expect(page.getByTestId('reset-AB-M')).toBeVisible();
    // The sketch line itself also survived the reload.
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();

    // Resetting recomputes it from the current base and grade.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/values/M') && r.request().method() === 'PATCH'),
      page.getByTestId('reset-AB-M').click(),
    ]);
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('100');
    await expect(page.getByTestId('reset-AB-M')).toHaveCount(0);
  });

  test('the US / UK standard converts display without changing the stored value', async ({ page, context }) => {
    const org = await seedOrg('spec-units');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // base = 100cm

    await page.getByTestId('spec-unit-us').click();
    // 100cm / 2.54 = 39.370..., displayed to two decimals in inches.
    await expect(page.getByTestId('base-AB')).toHaveValue('39.37');

    await page.getByTestId('spec-unit-uk').click();
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
  });

  test('adding a size to the range calculates it; removing one deletes its cell', async ({ page, context }) => {
    const org = await seedOrg('spec-range');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await page.getByTestId('grade-AB').fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );

    const isSpecPatch = (r: Response) =>
      r.url().includes('/measurement-specs/') && !r.url().includes('/poms')
        && r.request().method() === 'PATCH';

    await page.getByTestId('new-size-input').fill('XXL');
    await Promise.all([
      page.waitForResponse(isSpecPatch),
      page.getByTestId('add-size').click(),
    ]);
    await expect(page.getByTestId('cell-AB-XXL')).toHaveValue('112'); // 100 + 4*3

    await expect(page.getByTestId('size-chip-XS')).toBeVisible();
    const removeXs = page.locator('[data-testid="size-chip-XS"] + button');
    await Promise.all([
      page.waitForResponse(isSpecPatch),
      removeXs.click(),
    ]);
    await expect(page.getByTestId('size-chip-XS')).toHaveCount(0);
    await expect(page.getByTestId('cell-AB-XS')).toHaveCount(0);
  });

  test('deleting a measurement removes both the row and its sketch line', async ({ page, context }) => {
    const org = await seedOrg('spec-remove-pom');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'DELETE'),
      page.getByTestId('remove-pom-AB').click(),
    ]);
    await expect(page.getByTestId('sketch-measurement-A-B')).toHaveCount(0);
    await expect(page.getByTestId('no-poms')).toBeVisible();
  });

  test('deleting the specification returns to the list', async ({ page, context }) => {
    const org = await seedOrg('spec-delete');
    await useSession(context, org);
    await createSpecification(page, 'To Delete');
    await Promise.all([
      page.waitForURL(/\/measurements\/specs$/),
      page.getByTestId('delete-spec').click(),
    ]);
    const card = page.getByTestId('spec-card').filter({ hasText: 'To Delete' });
    await expect(card).toHaveCount(0);
  });
});

test.describe('closing the gap when a measurement is removed', () => {
  test('deleting the first measurement relabels the survivors, not their values', async ({ page, context }) => {
    const org = await seedOrg('relabel');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 'front', 2, 12); // A-B, 100cm
    await measureSegment(page, 'front', 6, 7); // C-D, 50cm
    await measureSegment(page, 'front', 10, 17); // E-F, 150cm

    await expect(page.getByTestId('sketch-measurement-C-D')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-E-F')).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'DELETE'),
      page.getByTestId('remove-pom-AB').click(),
    ]);

    // What was C-D is now A-B; what was E-F is now C-D — the gap closes.
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-C-D')).toBeVisible();
    await expect(page.getByTestId('sketch-measurement-E-F')).toHaveCount(0);
    // The VALUES prove these are the same two rows relabelled, not new ones.
    await expect(page.getByTestId('base-AB')).toHaveValue('50');
    await expect(page.getByTestId('base-CD')).toHaveValue('150');
  });
});

test.describe('stretching from the middle handle', () => {
  test('dragging the middle handle extends both ends symmetrically about the fixed center', async ({
    page, context,
  }) => {
    const org = await seedOrg('stretch-middle');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // A(2,2)–B(12,2): center (7,2), 100cm

    // Drag the middle handle from the centre (7,2) to grid (13,2): 6 units of
    // travel toward B along the original (horizontal) axis. The half-length
    // grows by that travel, 5 -> 11, and is held inside the grid at 7 — the
    // centre is 7 units from the left edge — so start (0,2), end (14,2):
    // 14 units = 140cm. (It used to set the half TO the cursor's distance from
    // the centre; see the collapse test below for why that was wrong.)
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 13, 2),
    ]);
    const patched = await response.json() as { baseValueCm: number; startX: number; endX: number };

    // A TOLERANT check, deliberately: `page.mouse` targets are rounded to
    // integer CSS pixels by the browser before this component ever sees
    // them, so the achieved grid position can land a fraction of a unit
    // short of the requested one — observed consistently at ~118cm against
    // a requested 120cm, a ~2% gap from sub-pixel rounding, not from the
    // stretch math itself (`computeStretch` is plain arithmetic, verified
    // separately by hand). What this test exists to prove is DIRECTION and
    // SYMMETRY — grew substantially past the original 100cm, and both
    // endpoints moved — not a specific pixel-perfect centimetre.
    expect(patched.baseValueCm).toBeGreaterThan(110);
    expect(patched.startX).toBeLessThan(2); // moved left of its original x=2
    expect(patched.endX).toBeGreaterThan(12); // moved right of its original x=12
    await expect(page.getByTestId('base-AB')).toHaveValue(String(patched.baseValueCm));
    // The endpoints moved symmetrically — neither marker stayed where it was.
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
  });

  /**
   * A NUDGE CHANGES A LONG LINE BY THE NUDGE — NOT TO IT.
   *
   * The defect (docs/body-production-2026-10-07.md §8.5): the stretch set each
   * half TO the cursor's distance from the centre, and the handle sits AT the
   * centre, so a small move on a long line collapsed it — 40px on a 160cm line
   * committed 52cm. Here a 160cm line is nudged one square toward B. Under the
   * old rule that is a 20cm line; now both ends move out one square, 180cm.
   * Then two squares toward A shortens it by four squares' worth, 140cm.
   *
   * Bands, not exact figures, for the reason the test above gives: the
   * pointer's landing is rounded to whole CSS pixels. The bands are far apart
   * enough to tell the two rules apart beyond any rounding.
   */
  test('a small nudge on the middle handle of a long line changes it by the nudge, not to it', async ({
    page, context,
  }) => {
    const org = await seedOrg('stretch-nudge');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureSegment(page, 'front', 2, 18); // A(2,2)–B(18,2): centre (10,2), 160cm
    await expect(page.getByTestId('base-AB')).toHaveValue('160');

    const [longer] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 11, 2), // one square toward B
    ]);
    const grown = await longer.json() as { baseValueCm: number; startX: number; endX: number };
    expect(grown.baseValueCm, 'a one-square nudge collapsed the line').toBeGreaterThan(170);
    expect(grown.baseValueCm).toBeLessThan(190);
    expect(grown.startX).toBeLessThan(2);
    expect(grown.endX).toBeGreaterThan(18);
    await expect(page.getByTestId('base-AB')).toHaveValue(String(grown.baseValueCm));

    const [shorter] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 8, 2), // two squares toward A
    ]);
    const shrunk = await shorter.json() as { baseValueCm: number };
    expect(shrunk.baseValueCm).toBeGreaterThan(130);
    expect(shrunk.baseValueCm).toBeLessThan(150);
  });

  test('pushing the middle handle far past A shortens to one step, never collapsing or flipping the line', async ({
    page, context,
  }) => {
    const org = await seedOrg('stretch-floor');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // A(2,2)–B(12,2), 100cm

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 0, 2), // 7 squares toward A: more than the half-length
    ]);
    const floored = await response.json() as { baseValueCm: number; startX: number; endX: number };
    // A stays left of B (no flip), and a line remains (no point): the floor is
    // one grid step each side of the fixed centre.
    expect(floored.startX).toBeLessThan(floored.endX);
    expect(floored.baseValueCm).toBeGreaterThan(0);
    expect(floored.baseValueCm).toBeLessThan(10);
  });

  /**
   * A PRESS AND RELEASE ON ONE SPOT IS A SELECTION, NOT A MEASUREMENT EDIT.
   *
   * The defect this pins was total and silent. `startDrag` seeded the drag
   * preview by projecting the POINTERDOWN position, and `endDrag` committed
   * whatever the preview held. For the middle handle the grab point IS the
   * midpoint, so the projection `t` came out zero, both endpoints collapsed
   * onto the centre, and the collapse was PATCHed: a single click on the
   * handle of a 100cm measurement stored 0cm. Measured in a browser before
   * the fix — (2,2)–(12,2) value 100 became (7,2)–(7,2) value 0.
   *
   * It is asserted on the SERVER's count of writes as well as on the value,
   * because "the number came back" and "nothing was written" are different
   * claims and only the second one rules out a silent round trip that
   * happened to land on the same figure.
   *
   * Both handle kinds, because they failed differently: the middle handle
   * annihilated the measurement, the endpoint markers nudged one end by up to
   * a rounding step — quieter, and worse for being plausible.
   */
  test('clicking a handle selects it and writes nothing — only a real drag edits the measurement', async ({
    page, context,
  }) => {
    const org = await seedOrg('click-is-not-a-drag');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // A(2,2)–B(12,2), 100cm

    await expect(page.getByTestId('base-AB')).toHaveValue('100');

    let patches = 0;
    page.on('request', (r) => {
      if (r.url().includes('/poms/') && r.method() === 'PATCH') patches += 1;
    });

    await page.getByTestId('measurement-middle-A-B').click();
    await expect(page.getByTestId('base-AB')).toHaveValue('100');

    await page.locator('[data-testid="sketch-measurement-A-B"] .measurement-marker')
      .first().click({ force: true });
    await expect(page.getByTestId('base-AB')).toHaveValue('100');

    expect(patches, 'a click on a handle wrote to the server').toBe(0);

    // And the drag itself still works, from the same untouched geometry.
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 13, 2),
    ]);
    const patched = await response.json() as { baseValueCm: number };
    expect(patched.baseValueCm).toBeGreaterThan(110);
  });

  test('an override survives a middle-handle stretch, the same as it survives a drag or a grade change', async ({
    page, context,
  }) => {
    const org = await seedOrg('stretch-override');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await page.getByTestId('grade-AB').fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );

    await page.getByTestId('cell-AB-L').fill('999');
    await page.waitForResponse((r) => r.url().includes('/values/L') && r.request().method() === 'PATCH');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 13, 2),
    ]);
    await expect(page.getByTestId('cell-AB-L')).toHaveValue('999');
    await expect(page.getByTestId('reset-AB-L')).toBeVisible();
  });
});

test.describe('undo and redo', () => {
  test('creating a measurement, then Undo, removes it from the sketch, table, and body simulation — Redo brings it all back', async ({
    page, context,
  }) => {
    const org = await seedOrg('undo-create');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page); // A-B, 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    await expect(page.getByTestId('pom-row')).toHaveCount(1);
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toHaveClass(/is-driven/);

    // Undo — the sketch line, table row, and body-sim legend all agree the
    // measurement never happened. Not just the row: the SAME shared state
    // every other feature in this file already reads.
    await page.getByTestId('undo-canvas').click();
    await expect(page.getByTestId('sketch-measurement-A-B')).toHaveCount(0);
    await expect(page.getByTestId('pom-row')).toHaveCount(0);
    await expect(legendRow).not.toHaveClass(/is-driven/);

    // Redo — the sketch line, table row, and value all come back. The name
    // does NOT: `recordAction`'s 'create' variant captures only the two
    // pointer-driven coordinates, never a name set afterward through a
    // separate, deliberate PATCH — matching the code's own doc comment on
    // why undo/redo is scoped to "the two actions a live pointer produces by
    // accident." Body-sim reads region from the POM's name, so a redone-but-
    // unnamed row honestly reads as un-driven, exactly the same as any other
    // fresh, not-yet-named measurement — proving sync, not breaking it.
    await page.getByTestId('redo-canvas').click();
    await expect(page.getByTestId('sketch-measurement-A-B')).toBeVisible();
    await expect(page.getByTestId('pom-row')).toHaveCount(1);
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    await expect(legendRow).not.toHaveClass(/is-driven/);
  });

  test('dragging the middle handle, then Undo restores the previous value; Redo re-applies the drag', async ({
    page, context,
  }) => {
    const org = await seedOrg('undo-drag');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // 100cm

    /*
     * THE VALUE THE APPLICATION COMMITTED, not a bet on how far the pointer
     * got. This assertion used to read `> 110`, and that is a magnitude
     * threshold on a physically-derived number: `computeStretch` projects the
     * cursor onto the original axis, so the centimetres it produces are a
     * direct function of where the pointer actually landed. `page.mouse`
     * targets are rounded to integer CSS pixels, and under load the browser
     * can process fewer of the intermediate `steps` — so the achieved stretch
     * varies run to run. It cleared 110 locally and on one CI run, and came in
     * under it on the next, with byte-identical code.
     *
     * That variance is irrelevant to what this test is FOR. This is the
     * undo/redo test: it has to prove the value round-trips, not that the drag
     * reached a particular size. So it now reads the committed number out of
     * the PATCH response — the same source the stretch test beside it already
     * trusts — and asserts the one property undo/redo actually depends on:
     * that the drag CHANGED something. A drag that changed nothing would make
     * the round-trip below vacuous, so this stays a real guard; it is simply
     * no longer a guard on a number the environment gets a vote in.
     */
    const [patch] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 13, 2),
    ]);
    const committedCm = (await patch.json() as { baseValueCm: number }).baseValueCm;
    expect(committedCm, 'the drag committed no change — undo/redo below would prove nothing')
      .not.toBe(100);

    const draggedValue = await page.getByTestId('base-AB').inputValue();
    // The field shows what was committed. Pinned so a redo comparing against
    // the DOM string below is comparing against the stored value, not a
    // separately-rounded rendering of it.
    expect(Number(draggedValue)).toBe(committedCm);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('undo-canvas').click(),
    ]);
    await expect(page.getByTestId('base-AB')).toHaveValue('100');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('redo-canvas').click(),
    ]);
    await expect(page.getByTestId('base-AB')).toHaveValue(draggedValue);
  });

  test('Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work the same as the toolbar Undo/Redo buttons', async ({ page, context }) => {
    const org = await seedOrg('undo-keyboard');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await expect(page.getByTestId('pom-row')).toHaveCount(1);

    // The shortcut handler deliberately skips while an input/select/textarea
    // has focus (see its own comment) — the Select tool button is a plain
    // button, so clicking it first proves the keystroke reaches the PAGE,
    // not a form field left focused by an earlier action.
    await page.getByTestId('select-tool').click();
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('pom-row')).toHaveCount(0);

    await page.keyboard.press('Control+Shift+z');
    await expect(page.getByTestId('pom-row')).toHaveCount(1);
  });

  test('the Undo/Redo toolbar buttons are disabled exactly when there is nothing to undo/redo', async ({
    page, context,
  }) => {
    const org = await seedOrg('undo-buttons-state');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('undo-canvas')).toBeDisabled();
    await expect(page.getByTestId('redo-canvas')).toBeDisabled();

    await measureOnCanvas(page);
    await expect(page.getByTestId('undo-canvas')).toBeEnabled();
    await expect(page.getByTestId('redo-canvas')).toBeDisabled();

    await page.getByTestId('undo-canvas').click();
    await expect(page.getByTestId('undo-canvas')).toBeDisabled();
    await expect(page.getByTestId('redo-canvas')).toBeEnabled();
  });
});

test.describe('uploading a reference photo', () => {
  // A 1×1 transparent PNG — the smallest byte sequence that is a real,
  // decodable PNG file, so this exercises an actual image upload rather
  // than an arbitrary blob wearing an image/png content-type.
  const ONE_PIXEL_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );

  test('uploading a photo for one view sets it as that panel\'s background', async ({ page, context }) => {
    const org = await seedOrg('upload-sketch');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await expect(page.getByTestId('canvas-reference-image-front')).toHaveCount(0);
    await expect(page.getByTestId('upload-sketch-image-front')).toHaveText('Upload front photo');

    await page.getByTestId('sketch-image-input-front').setInputFiles({
      name: 'front.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG,
    });
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );

    await expect(page.getByTestId('canvas-reference-image-front')).toBeVisible();

    // Reloading proves the image is actually persisted (a fresh presigned
    // URL, not a client-side object URL that would vanish with the tab).
    await page.reload();
    await expect(page.getByTestId('canvas-reference-image-front')).toBeVisible();
  });

  test('each technical view holds its own photo, independently — visible side by side, not behind a tab', async ({
    page, context,
  }) => {
    const org = await seedOrg('upload-per-view');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await page.getByTestId('sketch-image-input-front').setInputFiles({
      name: 'front.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG,
    });
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );

    // Both panels are on screen at once — the front one now has a photo,
    // the side one still shows the plain grid, with no navigation between them.
    await expect(page.getByTestId('canvas-reference-image-front')).toBeVisible();
    await expect(page.getByTestId('canvas-reference-image-side')).toHaveCount(0);
    await expect(page.getByTestId('canvas-reference-image-back')).toHaveCount(0);
  });

  test('Remove clears the actual saved reference image and returns that view to the grid — other views and measurement data are unaffected', async ({
    page, context,
  }) => {
    const org = await seedOrg('remove-sketch');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // a real measurement, to prove it survives untouched

    await page.getByTestId('sketch-image-input-front').setInputFiles({
      name: 'front.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG,
    });
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );
    await page.getByTestId('sketch-image-input-side').setInputFiles({
      name: 'side.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG,
    });
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );
    await expect(page.getByTestId('canvas-reference-image-front')).toBeVisible();
    await expect(page.getByTestId('canvas-reference-image-side')).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
      ),
      page.getByTestId('remove-sketch-image-front').click(),
    ]);
    await expect(page.getByTestId('canvas-reference-image-front')).toHaveCount(0);
    // Removing front never sent a value for side — it keeps its own photo.
    await expect(page.getByTestId('canvas-reference-image-side')).toBeVisible();
    // Back never had one, and this didn't give it one either.
    await expect(page.getByTestId('canvas-reference-image-back')).toHaveCount(0);

    // A real saved `null`, not a client-side hide — reload proves it stuck.
    await page.reload();
    await expect(page.getByTestId('canvas-reference-image-front')).toHaveCount(0);
    await expect(page.getByTestId('canvas-reference-image-side')).toBeVisible();

    // The measurement placed before any of this is completely untouched.
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
  });
});

test.describe('generic size chart vs character-specific measurements: one engine, two presentations', () => {
  test('switching to Character Measurements on a fresh spec collapses the grid to a single Value column', async ({
    page, context,
  }) => {
    const org = await seedOrg('mode-character');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Hero Costume');

    await expect(page.getByTestId('mode-generic')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

    // The old XS..XL range is gone — a character does not have sizes.
    await expect(page.getByTestId('size-chips')).toHaveCount(0);
    await expect(page.locator('.spec-table__heading')).toContainText('Character Measurements — Hero');

    await measureOnCanvas(page); // 100cm
    // One "Value" column, not a five-size grid — and no Rules column, since a
    // single-size range has nowhere to grade to.
    await expect(page.getByTestId('value-AB')).toHaveValue('100');
    await expect(page.getByTestId('grade-AB')).toHaveCount(0);
    // 'Type / Region' is present in BOTH presentations (0058): a character's
    // chest is still a circumference of the chest, so the semantics column is
    // not part of what collapsing the size grid removes.
    await expect(page.locator('[data-testid="spec-table"] thead th')).toHaveText(
      ['Points', 'POM', 'Type / Region', 'Body (cm)', 'Ease', 'Garment', 'Tolerance (±)', 'Notes', 'Remove'],
    );
  });

  test('switching back to Generic Size Chart on a still-empty spec restores the XS..XL range', async ({
    page, context,
  }) => {
    const org = await seedOrg('mode-back-to-generic');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Villain Costume');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('size-chips')).toHaveCount(0);

    await page.getByTestId('mode-generic').click();
    await expect(page.getByTestId('size-chip-XS')).toBeVisible();
    await expect(page.getByTestId('size-chip-XL')).toBeVisible();
    await expect(page.getByTestId('spec-editor-character')).toHaveValue('');
  });

  test('switching to Character on a populated Generic spec requires confirmation, and Cancel leaves everything untouched', async ({
    page, context,
  }) => {
    const org = await seedOrg('mode-confirm-generic-to-character');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Ensemble Jacket');
    await measureOnCanvas(page); // placed while still in generic (5-size) mode

    await page.getByTestId('spec-editor-character').selectOption(characterId);
    // Not applied yet — a populated multi-size spec must ask first, never
    // reinterpret the moment a character is picked.
    await expect(page.getByTestId('mode-switch-confirm')).toBeVisible();
    await expect(page.getByTestId('mode-generic')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('cell-AB-XS')).toBeVisible();

    await page.getByTestId('mode-switch-cancel').click();
    await expect(page.getByTestId('mode-switch-confirm')).toHaveCount(0);
    // Nothing was ever sent to the server: still Generic, still untagged,
    // still a full five-column grid.
    await expect(page.getByTestId('mode-generic')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('spec-editor-character')).toHaveValue('');
    await expect(page.getByTestId('cell-AB-XS')).toBeVisible();
    await expect(page.getByTestId('cell-AB-XL')).toBeVisible();
  });

  test('confirming the switch on a populated Generic spec tags the character WITHOUT collapsing the grid', async ({
    page, context,
  }) => {
    const org = await seedOrg('mode-confirm-generic-to-character-continue');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Ensemble Jacket');
    await measureOnCanvas(page); // placed while still in generic (5-size) mode

    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('mode-switch-continue').click(),
    ]);
    await expect(page.getByTestId('mode-switch-confirm')).toHaveCount(0);

    // The five-column grid survives untouched — tagging never collapses
    // real per-size data, confirmed or not.
    await expect(page.getByTestId('cell-AB-XS')).toBeVisible();
    await expect(page.getByTestId('cell-AB-XL')).toBeVisible();
    await expect(page.getByTestId('value-AB')).toHaveCount(0);

    // Honest state: the table is still SHAPED like a Generic chart, so that
    // chip stays the active one even though a character is now tagged —
    // the exact chip/table mismatch the previous report flagged can no
    // longer occur, because the chip reads the table's real shape now.
    await expect(page.getByTestId('mode-generic')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('mode-tag-note')).toContainText('Hero');
    await expect(page.getByTestId('spec-editor-character')).toHaveValue(characterId);
  });

  test('switching to Generic on a populated Character spec requires confirmation, then safely expands the range', async ({
    page, context,
  }) => {
    const org = await seedOrg('mode-confirm-character-to-generic');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Hero Costume');
    await Promise.all([
      // empty spec: applies immediately, but still debounced — wait for it
      // to land before measuring, or the POM would be created while the
      // spec is still generic-shaped underneath it.
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('spec-editor-character').selectOption(characterId),
    ]);
    await measureOnCanvas(page); // 100cm, on the now character-shaped spec

    await page.getByTestId('mode-generic').click();
    await expect(page.getByTestId('mode-switch-confirm')).toBeVisible();
    // Still untouched while the dialog is open — same rule, either direction.
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('value-AB')).toHaveValue('100');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('mode-switch-continue').click(),
    ]);
    await expect(page.getByTestId('mode-switch-confirm')).toHaveCount(0);
    await expect(page.getByTestId('mode-generic')).toHaveAttribute('aria-pressed', 'true');
    // Expanding is lossless: the character's own measured value seeds every
    // new size column — nothing was deleted to make room for the range.
    await expect(page.getByTestId('cell-AB-XS')).toHaveValue('100');
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('100');
    await expect(page.getByTestId('cell-AB-XL')).toHaveValue('100');
  });

  test('picking a different character before measuring re-labels the single Value column to that character', async ({
    page, context,
  }) => {
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    const org = await seedOrg('mode-switch-character');
    await useSession(context, org);
    const { characterId: heroId } = await seedSceneAndCharacter(org);
    let villainId = '';
    try {
      const [villain] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VILLAIN', 'Villain', 1, 1)
        returning id`;
      villainId = villain?.id ?? '';
    } finally {
      await sql.end({ timeout: 5 });
    }

    await createSpecification(page, 'Costume');
    await page.getByTestId('spec-editor-character').selectOption(heroId);
    await expect(page.locator('.spec-table__heading')).toContainText('Character Measurements — Hero');

    // Still no POMs placed — picking a DIFFERENT character re-labels the
    // range to the new character rather than leaving the old one's name
    // behind, the same non-destructive rule that governs generic ↔ character.
    await page.getByTestId('spec-editor-character').selectOption(villainId);
    await expect(page.locator('.spec-table__heading')).toContainText('Character Measurements — Villain');
  });
});

test.describe('character mode reuses the same canvas, selection, and body simulation — no second system', () => {
  test('canvas ↔ table selection and a drag-updated value both work on a character spec, on the same record', async ({
    page, context,
  }) => {
    const org = await seedOrg('character-canvas-link');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Hero Costume');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

    await measureOnCanvas(page); // A(2,2)–B(12,2), 100cm, selected on creation
    const line = page.getByTestId('sketch-measurement-A-B');
    const row = page.getByTestId('pom-row');
    const pointsCell = row.locator('td').first();

    // canvas -> table
    await expect(row).toHaveClass(/is-selected/);
    await line.click();
    await expect(row).not.toHaveClass(/is-selected/);
    await line.click();
    await expect(row).toHaveClass(/is-selected/);

    // table -> canvas
    await pointsCell.click();
    await expect(line).not.toHaveClass(/is-selected/);
    await pointsCell.click();
    await expect(line).toHaveClass(/is-selected/);

    // Stretching the SAME sketch line updates the character table's own
    // Value cell directly — proof it is one record, never a second/shadow one.
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      dragHandle(page, 'front', 'measurement-middle-A-B', 13, 2),
    ]);
    const patched = await response.json() as { baseValueCm: number };
    expect(patched.baseValueCm).toBeGreaterThan(110);
    await expect(page.getByTestId('value-AB')).toHaveValue(String(patched.baseValueCm));
  });

  test('body simulation legend shows the character\'s own value, and tracks an edit to it', async ({
    page, context,
  }) => {
    const org = await seedOrg('character-bodysim');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Hero Costume');
    await showSimulation(page);
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await measureOnCanvas(page); // 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    await expect(page.getByTestId('value-AB')).toHaveValue('100');
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toHaveClass(/is-driven/);
    await expect(legendRow).toContainText('100cm');

    // Edit the character's own measured value — the legend must track THIS
    // number, since a character spec has no size-chart column to fall back to.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('value-AB').fill('115'),
    ]);
    await page.getByTestId('value-AB').blur();
    await expect(legendRow).toContainText('115cm');
  });

  test('body simulation follows the SELECTED base size column in Generic mode, not always the first size', async ({
    page, context,
  }) => {
    const org = await seedOrg('generic-bodysim-base');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page); // base (M) = 100cm, every size starts at 100 with no grade set
    await nameMeasurement(page, 'AB', 'Chest Width');

    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toContainText('100cm'); // M, the default base

    // Give the L column its own distinct, hand-entered value — an override,
    // which recalculating the range on re-base leaves untouched.
    const lCell = page.getByTestId('cell-AB-L');
    await lCell.fill('130');
    await page.waitForResponse((r) => r.url().includes('/values/L') && r.request().method() === 'PATCH');

    // Re-basing to L must move the legend to L's own overridden number —
    // proof this reads the SPEC'S base size column, not always M and not
    // always the POM's own baseValueCm (still 100, unrelated to L's 130).
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('size-chip-L').click(),
    ]);
    await expect(legendRow).toContainText('130cm');
  });
});

test.describe('optional scene and location — independent of each other', () => {
  test('a spec works with neither scene nor location set', async ({ page, context }) => {
    const org = await seedOrg('no-context');
    await useSession(context, org);
    await createSpecification(page, 'Standalone Spec');
    await expect(page.getByTestId('scene-picker-script')).toHaveCount(0); // no scripts exist at all
    await expect(page.getByTestId('spec-editor-location')).toHaveValue('');
  });

  /**
   * The standalone-tool guarantee, made explicit and end-to-end — not just
   * inferred from the fact that most other tests in this file happen to run
   * against a `seedOrg` org, which never creates a script, scene, or
   * character on its own. Every other test in this file already exercises
   * this architecture accidentally; this one exercises it ON PURPOSE, in one
   * continuous flow, so the guarantee has a name and fails loudly on its own
   * if anything in the pipeline ever grows an accidental scene/character
   * dependency.
   */
  test('the full measurement pipeline — POM, grading, tolerance, override, body simulation, production sheet — works with zero scene/character context', async ({
    page, context,
  }) => {
    const org = await seedOrg('standalone-pipeline'); // no script, scene, or character exists anywhere in this org
    await useSession(context, org);
    await createSpecification(page, 'Standalone Bomber');
    await showSimulation(page);

    // Nothing to pick, and the UI says so rather than erroring.
    await expect(page.getByTestId('scene-picker-script')).toHaveCount(0);
    await expect(page.locator('.scene-picker__empty')).toBeVisible();
    await expect(page.getByTestId('mode-character')).toBeDisabled();
    await expect(page.getByTestId('spec-editor-character').locator('option')).toHaveText(['General size chart']);

    // POM: two points, a real calculated value.
    await measureOnCanvas(page); // base = 100cm
    await nameMeasurement(page, 'AB', 'Chest');
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('100');

    // Grading.
    await page.getByTestId('grade-AB').fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    await expect(page.getByTestId('cell-AB-XS')).toHaveValue('92');
    await expect(page.getByTestId('cell-AB-XL')).toHaveValue('108');

    // Tolerance.
    await page.getByTestId('tolerance-AB').fill('1');
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');

    // Override.
    await page.getByTestId('cell-AB-L').fill('110');
    await page.waitForResponse((r) => r.url().includes('/values/L') && r.request().method() === 'PATCH');
    await expect(page.getByTestId('reset-AB-L')).toBeVisible();

    // Body simulation — driven by the POM value alone, no scene/character involved.
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toHaveClass(/is-driven/);
    await expect(legendRow).toContainText('100cm');

    // Production sheet: Production House is the org's own name (always
    // present — it is not scene/character metadata); Scene, Character and
    // Location are all correctly absent, not blank placeholders.
    const [printPage] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await printPage.waitForLoadState();
    await expect(printPage.locator('.print-sheet__org')).toHaveText('standalone-pipeline');
    await expect(printPage.getByTestId('print-scene')).toHaveCount(0);
    await expect(printPage.getByTestId('print-character')).toHaveCount(0);
    await expect(printPage.getByTestId('print-location')).toHaveCount(0);
    const table = printPage.getByTestId('print-table');
    await expect(table).toContainText('Chest');
    await expect(table).toContainText('92'); // XS, graded
    await expect(table).toContainText('110'); // L, overridden
    await expect(table).toContainText('±1cm');
    await expect(printPage.getByTestId('print-now')).toBeVisible();
  });

  test('picking a script then a scene links it, and can be cleared', async ({ page, context }) => {
    const org = await seedOrg('scene-link');
    await useSession(context, org);
    const { sceneId, sceneSlug } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Scene-Linked Spec');

    await page.getByTestId('scene-picker-script').selectOption({ index: 1 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('scene-picker-scene').selectOption(sceneId),
    ]);
    await expect(page.getByTestId('scene-current')).toContainText(sceneSlug);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('scene-clear').click(),
    ]);
    await expect(page.getByTestId('scene-current')).toHaveCount(0);
    await expect(page.getByTestId('scene-picker-script')).toBeVisible();
  });

  test('location works as free text with NO scene at all — the supply-base case', async ({ page, context }) => {
    const org = await seedOrg('location-only');
    await useSession(context, org);
    await createSpecification(page, 'Vendor Fitting');

    await page.getByTestId('spec-editor-location').fill('Vendor warehouse, Bay 3');
    await page.waitForResponse(
      (r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH',
    );
    await page.reload();
    await expect(page.getByTestId('spec-editor-location')).toHaveValue('Vendor warehouse, Bay 3');
  });
});

test.describe('upper body / bottom section', () => {
  test('toggles on, and clicking the active one clears it back to ungrouped', async ({ page, context }) => {
    const org = await seedOrg('section-toggle');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-upper').click(),
    ]);
    await expect(page.getByTestId('section-upper')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('section-bottom')).toHaveAttribute('aria-pressed', 'false');

    /*
     * WAIT FOR *THIS* PATCH, NOT ANY PATCH TO THE SAME URL.
     *
     * `saveHeader` goes through the DEBOUNCED autosave path (700ms), and every
     * header field shares one hook instance — the character selection above and
     * this section click both emit `PATCH /api/measurement-specs/<id>` with no
     * `/poms` in the path. A URL-and-method matcher cannot tell them apart.
     *
     * So this raced: the wait was satisfied by the CHARACTER patch landing late,
     * the section patch was still inside its debounce, and the preview opened
     * against a spec that had a character and no section. Exactly what the
     * captured DOM showed — "Character: Hero" present, Section absent, along
     * with every other optional row.
     *
     * Matching on the RESPONSE BODY is what makes it unambiguous: only the
     * section patch comes back with the section set.
     */
    await Promise.all([
      page.waitForResponse(async (r) => {
        if (!r.url().includes('/measurement-specs/')) return false;
        if (r.url().includes('/poms')) return false;
        if (r.request().method() !== 'PATCH') return false;
        const body = await r.json().catch(() => null) as { section?: string } | null;
        return body?.section === 'bottom';
      }),
      page.getByTestId('section-bottom').click(),
    ]);
    await expect(page.getByTestId('section-bottom')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('section-upper')).toHaveAttribute('aria-pressed', 'false');

    await page.getByTestId('section-bottom').click(); // clicking the active one clears it
    await expect(page.getByTestId('section-bottom')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('body simulation: a real, redrawn placeholder — not a picture with a caption', () => {
  test('man/woman/kid selection persists across reload', async ({ page, context }) => {
    const org = await seedOrg('bodysim-kind');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);

    await expect(page.getByTestId('bodysim-kind-man')).toHaveAttribute('aria-pressed', 'true'); // default fallback
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-kind-kid').click(),
    ]);
    await expect(page.getByTestId('bodysim-kind-kid')).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    // Mode, view, tool and zoom are deliberately unpersisted — a specification
    // opens the same way however the last person left it. The body KIND is a
    // property of the spec and does persist, which is what this asserts.
    await showSimulation(page);
    await expect(page.getByTestId('bodysim-kind-kid')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a POM tagged to a body region visibly redraws the silhouette when its value changes — not just the number', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-reactive');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page); // base = 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    const figure = page.getByTestId('bodysim-figure');
    async function chestW(): Promise<number> {
      const raw = await figure.getAttribute('data-metrics');
      return (JSON.parse(raw ?? '{}') as { chestW?: number }).chestW ?? 0;
    }
    const before = await chestW();

    // The legend now shows this POM is DRIVING the chest region, not defaulting.
    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toHaveClass(/is-driven/);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('base-AB').fill('160'),
    ]);
    await page.getByTestId('base-AB').blur();
    // The actual SVG geometry (the real width this shape was drawn at)
    // changed, not just the table cell.
    await expect.poll(chestW).not.toBe(before);
  });

  test('a POM with no body-region tag or matching name leaves the silhouette at its default, honestly labelled', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-undriven');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Something Unrelated Xyz');

    const legendRow = page.locator('.bodysim__legend li', { hasText: 'Chest' });
    await expect(legendRow).toContainText('Default');
    await expect(legendRow).not.toHaveClass(/is-driven/);
  });

  test('shoulder and hip each drive their own SVG geometry independently — changing one never moves the other', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-independence');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Shoulder Width', bodyRegion: 'shoulder' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Hip Width', bodyRegion: 'hip' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);

    // 5 units = 50cm — deliberately WITHIN the [0.65x, 1.6x] geometry clamp
    // band around Man's 46cm shoulder baseline (29.9–73.6cm). The default
    // 10-unit/100cm segment `measureOnCanvas` elsewhere uses would already
    // saturate the clamp for a region this small, and a 160cm "after" value
    // would saturate it too — making before and after render IDENTICALLY
    // and the independence this test exists to prove untestable by accident.
    await measureSegment(page, 'front', 2, 7); // A-B, 50cm
    await nameMeasurement(page, 'AB', 'Shoulder Width');
    await measureSegment(page, 'front', 10, 12); // C-D, 100cm — exactly Man's hip baseline, unclamped
    await nameMeasurement(page, 'CD', 'Hip Width');

    // `data-metrics` on the figure's own <svg> carries the exact numbers it
    // was drawn from — shoulderW and hipW are two entirely separate fields,
    // computed by two entirely separate expressions in buildFigure(), so
    // reading them directly proves independence without depending on which
    // DOM elements happen to render them this version of the redesign.
    const figure = page.getByTestId('bodysim-figure');
    async function metrics(): Promise<{ shoulderW: number; hipW: number }> {
      const raw = await figure.getAttribute('data-metrics');
      return JSON.parse(raw ?? '{}') as { shoulderW: number; hipW: number };
    }
    const before = await metrics();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('base-AB').fill('65'), // 50 -> 65cm, still inside the unclamped band
    ]);
    await page.getByTestId('base-AB').blur();
    await expect.poll(async () => (await metrics()).shoulderW).not.toBe(before.shoulderW);
    // A shoulder change must not move hip width by even a fraction.
    expect((await metrics()).hipW).toBe(before.hipW);
    const afterShoulderChange = await metrics();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('base-CD').fill('145'), // 100 -> 145cm, safely inside the [65,160] clamp band
    ]);
    await page.getByTestId('base-CD').blur();
    await expect.poll(async () => (await metrics()).hipW).not.toBe(afterShoulderChange.hipW);
    // A hip change must not move shoulder width — still exactly where the
    // shoulder edit alone left it.
    expect((await metrics()).shoulderW).toBe(afterShoulderChange.shoulderW);
  });

  /**
   * The shoulder/hip test above proves independence between two regions
   * that share a torso path. This proves it for the remaining seven —
   * chest, waist, neck, sleeve, inseam, thigh, length — each read straight
   * from `data-metrics`, the same real-computed-geometry source the
   * shoulder/hip test uses, never a Bezier `d` string or a class name.
   * `before`/`after` are both chosen inside that region's own [0.65x, 1.6x]
   * unclamped band around Man's baseline (see BASELINES in
   * BodySimulationPanel.tsx) so the assertion can't pass by accident because
   * both values saturated to the same clamped edge.
   */
  const REGION_INDEPENDENCE_CASES: {
    region: string; label: string; beforeGx: number; afterCm: string;
    changedKeys: string[]; unchangedKeys: string[];
  }[] = [
    {
      region: 'chest', label: 'Chest Width', beforeGx: 12, afterCm: '140', // 100 -> 140cm, inside [65,160]
      changedKeys: ['chestW'], unchangedKeys: ['waistW', 'hipW', 'shoulderW', 'neckBaseW', 'thighW'],
    },
    {
      region: 'waist', label: 'Waist Width', beforeGx: 11, afterCm: '60', // 90 -> 60cm, inside [55.9,137.6]
      changedKeys: ['waistW'], unchangedKeys: ['chestW', 'hipW', 'shoulderW', 'neckBaseW', 'thighW'],
    },
    {
      region: 'neck', label: 'Neck Width', beforeGx: 6, afterCm: '55', // 40 -> 55cm, inside [25.35,62.4]
      changedKeys: ['neckBaseW'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'thighW'],
    },
    {
      region: 'sleeve', label: 'Sleeve Length', beforeGx: 8, afterCm: '90', // 60 -> 90cm, inside [40.95,100.8]
      changedKeys: ['elbowY', 'wristY'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'legTopY', 'kneeY', 'ankleY'],
    },
    {
      region: 'inseam', label: 'Inseam Length', beforeGx: 10, afterCm: '120', // 80 -> 120cm, inside [53.3,131.2]
      changedKeys: ['kneeY', 'ankleY'], unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'legTopY', 'elbowY', 'wristY'],
    },
    {
      region: 'thigh', label: 'Thigh Width', beforeGx: 8, afterCm: '80', // 60 -> 80cm, inside [37.7,92.8]
      // `footLen`/`footW` are in the unchanged list on purpose: they used to
      // be derived from thighW, so a wider thigh silently grew the shoes.
      // Nothing in a garment spec measures a foot.
      changedKeys: ['thighW', 'calfW'],
      unchangedKeys: ['chestW', 'waistW', 'hipW', 'shoulderW', 'neckBaseW', 'footLen', 'footW'],
    },
    {
      region: 'length', label: 'Body Length', beforeGx: 9, afterCm: '100', // 70 -> 100cm, inside [46.8,115.2]
      // Torso length moves where the LEG STARTS (legTopY, via hipY) but never
      // where the shoulder sits, and never any region's width.
      changedKeys: ['legTopY'], unchangedKeys: ['shoulderY', 'chestW', 'waistW', 'hipW', 'shoulderW', 'neckBaseW', 'thighW'],
    },
  ];

  for (const c of REGION_INDEPENDENCE_CASES) {
    test(`${c.region} changes only its own driven geometry — every other region's numbers stay byte-identical`, async ({
      page, context,
    }) => {
      const org = await seedOrg(`bodysim-${c.region}-independence`);
      await useSession(context, org);
      await page.request.post('/api/pom-definitions', { data: { name: c.label, bodyRegion: c.region } });
      await createSpecification(page, 'Bomber Jacket');
      await showSimulation(page);
      await measureSegment(page, 'front', 2, c.beforeGx);
      await nameMeasurement(page, 'AB', c.label);

      const figure = page.getByTestId('bodysim-figure');
      async function metrics(): Promise<Record<string, number>> {
        const raw = await figure.getAttribute('data-metrics');
        return JSON.parse(raw ?? '{}') as Record<string, number>;
      }
      const before = await metrics();

      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
        page.getByTestId('base-AB').fill(c.afterCm),
      ]);
      await page.getByTestId('base-AB').blur();
      const after = await metrics();

      for (const key of c.changedKeys) expect(after[key], `${key} should have changed`).not.toBe(before[key]);
      for (const key of c.unchangedKeys) expect(after[key], `${key} must stay fixed`).toBe(before[key]);
    });
  }

  test('Upper Body / Bottom dims the other group\'s callouts and legend rows — never hides or disables a measurement', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-section-context');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Hip Width', bodyRegion: 'hip' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureSegment(page, 'front', 2, 12); // A-B, chest, 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 'front', 10, 12); // C-D, hip, 100cm
    await nameMeasurement(page, 'CD', 'Hip Width');

    const chestCallout = page.getByTestId('bodysim-callout-chest');
    const hipCallout = page.getByTestId('bodysim-callout-hip');
    // The new semantic attributes, unrelated to any CSS class or SVG path.
    await expect(chestCallout).toHaveAttribute('data-driven', 'true');
    await expect(chestCallout).toHaveAttribute('data-region-value', '100');
    await expect(hipCallout).toHaveAttribute('data-region-value', '100');
    await expect(chestCallout).not.toHaveClass(/is-dimmed/);
    await expect(hipCallout).not.toHaveClass(/is-dimmed/);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-upper').click(),
    ]);
    await expect(page.getByTestId('bodysim-section-note')).toContainText('Upper Body');
    // Chest is Upper — stays full strength. Hip is Bottom — dims. Neither
    // one disappears: "dim", not "delete or disable".
    await expect(chestCallout).not.toHaveClass(/is-dimmed/);
    await expect(hipCallout).toHaveClass(/is-dimmed/);
    await expect(chestCallout).toBeVisible();
    await expect(hipCallout).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-bottom').click(),
    ]);
    await expect(page.getByTestId('bodysim-section-note')).toContainText('Bottom');
    await expect(hipCallout).not.toHaveClass(/is-dimmed/);
    await expect(chestCallout).toHaveClass(/is-dimmed/);

    // A dimmed callout is still a real, clickable measurement — dimming is
    // visual emphasis only, never a disabled control. Chest Width was
    // measured first, so it holds marker labels A-B (see measureSegment's
    // own doc comment); `name-AB`'s value is a text input, so the row is
    // found by containing that field, not by matching visible text.
    const chestRow = page.getByTestId('pom-row').filter({ has: page.getByTestId('name-AB') });
    await chestCallout.locator('.bodysim__callout-label').click();
    await expect(chestRow).toHaveClass(/is-selected/);

    // Clearing the section (click the active chip again) removes the dim.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-bottom').click(),
    ]);
    await expect(page.getByTestId('bodysim-section-note')).toHaveCount(0);
    await expect(chestCallout).not.toHaveClass(/is-dimmed/);
    await expect(hipCallout).not.toHaveClass(/is-dimmed/);
  });

  test('Men, Women, and Kids draw genuinely distinct default proportions — not one shape rescaled', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-kinds-distinct');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket'); // no POMs — pure baseline geometry per kind
    await showSimulation(page);

    const figure = page.getByTestId('bodysim-figure');
    async function widths(): Promise<{ shoulderW: number; hipW: number; headR: number }> {
      const raw = await figure.getAttribute('data-metrics');
      const parsed = JSON.parse(raw ?? '{}') as { shoulderW: number; hipW: number; headRX: number };
      return { shoulderW: parsed.shoulderW, hipW: parsed.hipW, headR: parsed.headRX };
    }

    // Men: shoulder measurably wider than hip.
    const man = await widths();
    expect(man.shoulderW).toBeGreaterThan(man.hipW);

    // Women: the relationship genuinely flips — hip wider than shoulder —
    // not just a smaller copy of the same shape.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-kind-woman').click(),
    ]);
    const woman = await widths();
    expect(woman.hipW).toBeGreaterThan(woman.shoulderW);
    expect(woman.shoulderW).not.toBeCloseTo(man.shoulderW, 1);

    // Kids: a genuinely smaller build, but the head is proportionally LARGER
    // relative to the shoulders — not merely everything shrunk uniformly.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-kind-kid').click(),
    ]);
    const kid = await widths();
    expect(kid.shoulderW).toBeLessThan(man.shoulderW);
    expect(kid.headR / kid.shoulderW).toBeGreaterThan(man.headR / man.shoulderW);
  });

  test('Front/Side is a real toggle — Side draws a genuinely different silhouette, not the front view relabelled', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-front-side');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);

    await expect(page.getByTestId('actor-view-front')).toHaveAttribute('aria-pressed', 'true');
    const frontD = await page.locator('.bodysim__torso').getAttribute('d');

    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const sideD = await page.locator('.bodysim__torso').getAttribute('d');
    expect(sideD).not.toBe(frontD);
  });

  test('on-figure callouts show driven regions with real leader lines and values, and clicking one selects that POM', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-callouts');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page); // base = 100cm
    await nameMeasurement(page, 'AB', 'Chest Width');

    const callout = page.locator('.bodysim__callout', { hasText: 'Chest' });
    await expect(callout).toBeVisible();
    await expect(callout).toContainText('100cm');

    // Deselect via the table (a freshly-placed POM starts selected), then
    // click the callout's own label — the same shared `selectedPomId` the
    // canvas and table already use, so this must select the row. (The
    // group's overall bounding box stretches all the way to the leader
    // line's far end at the body; clicking the readable label text is both
    // what a real user would do and a point guaranteed to land on the
    // callout's own hit area, not empty space partway along that line.)
    const row = page.getByTestId('pom-row');
    await row.locator('td').first().click(); // toggle off
    await expect(row).not.toHaveClass(/is-selected/);
    await callout.locator('.bodysim__callout-label').click();
    await expect(row).toHaveClass(/is-selected/);
  });

  test('the Measured / Default summary is derived from real POM state, never hardcoded', async ({ page, context }) => {
    const org = await seedOrg('bodysim-summary');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Waist Width', bodyRegion: 'waist' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);

    // Eleven, not nine: `knee` and `ankle` were places a tape goes with no
    // geometry to drive, and the croquis draws both now. The pair of counts
    // still has to SUM to the vocabulary, which is what this test is for.
    await expect(page.getByTestId('bodysim-measured-count')).toHaveText('0');
    await expect(page.getByTestId('bodysim-default-count')).toHaveText('11');

    await measureSegment(page, 'front', 2, 12); // A-B, chest
    await nameMeasurement(page, 'AB', 'Chest Width');
    await expect(page.getByTestId('bodysim-measured-count')).toHaveText('1');
    await expect(page.getByTestId('bodysim-default-count')).toHaveText('10');

    await measureSegment(page, 'front', 6, 11); // C-D, waist
    await nameMeasurement(page, 'CD', 'Waist Width');
    await expect(page.getByTestId('bodysim-measured-count')).toHaveText('2');
    await expect(page.getByTestId('bodysim-default-count')).toHaveText('9');
  });

  test('selecting a region that shares the torso path (shoulder) marks ONLY shoulder as selected — chest and neck stay unselected', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-selected-shared-path');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await page.request.post('/api/pom-definitions', { data: { name: 'Shoulder Width', bodyRegion: 'shoulder' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureSegment(page, 'front', 2, 12); // A-B, chest
    await nameMeasurement(page, 'AB', 'Chest Width');
    await measureSegment(page, 'front', 6, 7); // C-D, shoulder — selected on creation
    await nameMeasurement(page, 'CD', 'Shoulder Width');

    const shoulderCallout = page.getByTestId('bodysim-callout-shoulder');
    const chestCallout = page.getByTestId('bodysim-callout-chest');
    // `data-selected` is real state, read directly — not a CSS class or a
    // screenshot, so this survives any future restyle of what "selected"
    // looks like.
    await expect(shoulderCallout).toHaveAttribute('data-selected', 'true');
    await expect(chestCallout).toHaveAttribute('data-selected', 'false');

    const chestRow = page.getByTestId('pom-row').filter({ has: page.getByTestId('name-AB') });
    await chestRow.locator('td').first().click();
    await expect(chestCallout).toHaveAttribute('data-selected', 'true');
    await expect(shoulderCallout).toHaveAttribute('data-selected', 'false');
  });

  test('a callout is reachable and selectable by keyboard alone — Tab focus plus Enter, no mouse', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodysim-keyboard');
    await useSession(context, org);
    await page.request.post('/api/pom-definitions', { data: { name: 'Chest Width', bodyRegion: 'chest' } });
    await createSpecification(page, 'Bomber Jacket');
    await showSimulation(page);
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Chest Width');

    const row = page.getByTestId('pom-row');
    await row.locator('td').first().click(); // deselect the auto-selected row
    await expect(row).not.toHaveClass(/is-selected/);

    const callout = page.getByTestId('bodysim-callout-chest');
    await expect(callout).toHaveAttribute('role', 'button');
    await expect(callout).toHaveAttribute('tabindex', '0');
    await expect(callout).toHaveAccessibleName(/Chest.*100cm/);
    await callout.focus();
    await page.keyboard.press('Enter');
    await expect(row).toHaveClass(/is-selected/);
  });
});

test.describe('finalize: confirmed, non-destructive, and reversible', () => {
  test('a new specification starts as Draft, and Finalize requires confirmation before it locks editing', async ({
    page, context,
  }) => {
    const org = await seedOrg('finalize-confirm');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page); // base = 100cm

    // 1/2: starts as Draft, visibly.
    await expect(page.getByTestId('spec-status')).toHaveText('Draft');
    await expect(page.getByTestId('finalized-note')).toHaveCount(0);

    // 3/4: Finalize opens a confirmation rather than applying immediately —
    // and Cancel leaves the spec exactly as it was, still editable.
    await page.getByTestId('finalize-spec').click();
    await expect(page.getByTestId('finalize-confirm')).toBeVisible();
    await expect(page.getByTestId('spec-status')).toHaveText('Draft');
    await page.getByTestId('finalize-cancel').click();
    await expect(page.getByTestId('finalize-confirm')).toHaveCount(0);
    await expect(page.getByTestId('spec-status')).toHaveText('Draft');
    await expect(page.getByTestId('arm-measure')).toBeEnabled();

    // 5: Continuing actually changes the status — and nothing else.
    await page.getByTestId('finalize-spec').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('finalize-continue').click(),
    ]);
    await expect(page.getByTestId('finalize-confirm')).toHaveCount(0);
    await expect(page.getByTestId('spec-status')).toHaveText('Finalized');
    await expect(page.getByTestId('finalized-note')).toBeVisible();
    await expect(page.getByTestId('spec-editor-name')).toBeDisabled();
    await expect(page.getByTestId('arm-measure')).toBeDisabled();
    await expect(page.getByTestId('remove-pom-AB')).toHaveCount(0);
    // 11: finalizing is a status change, not a data transformation — the
    // measurement itself reads exactly as it did before finalizing.
    await expect(page.getByTestId('base-AB')).toHaveValue('100');

    // 10: reopening is the re-finalization path — immediate (no confirm,
    // since it only ever RESTORES editing), and it demotes back to Draft
    // in the same action, exactly what "Reopen to edit" already promised.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('finalize-spec').click(), // now reads "Reopen"
    ]);
    await expect(page.getByTestId('spec-status')).toHaveText('Draft');
    await expect(page.getByTestId('finalized-note')).toHaveCount(0);
    await expect(page.getByTestId('spec-editor-name')).toBeEnabled();
    await expect(page.getByTestId('arm-measure')).toBeEnabled();

    // Edit, then finalize again — the whole point of not trapping the user.
    await page.getByTestId('base-AB').fill('120');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('base-AB').blur(),
    ]);
    await page.getByTestId('finalize-spec').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('finalize-continue').click(),
    ]);
    await expect(page.getByTestId('spec-status')).toHaveText('Finalized');
    await expect(page.getByTestId('base-AB')).toHaveValue('120'); // the EDITED value, correctly carried through
  });

  test('the production sheet reflects Finalized after finalizing, and Draft again after reopening', async ({
    page, context,
  }) => {
    const org = await seedOrg('finalize-print-status');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    const openPrint = () => Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]).then(([p]) => p.waitForLoadState().then(() => p));

    let printPage = await openPrint();
    await expect(printPage.getByTestId('print-status')).toHaveText('Draft');
    await printPage.close();

    await page.getByTestId('finalize-spec').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('finalize-continue').click(),
    ]);

    printPage = await openPrint();
    await expect(printPage.getByTestId('print-status')).toHaveText('FINALIZED');
    // 8: still the correct generic table underneath the new status.
    await expect(printPage.getByTestId('print-table')).toContainText('100');
    await printPage.close();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('finalize-spec').click(), // Reopen
    ]);
    printPage = await openPrint();
    await expect(printPage.getByTestId('print-status')).toHaveText('Draft');
  });
});

test.describe('the printable production sheet', () => {
  test('shows the production house name, spec context, and the measurement table', async ({ page, context }) => {
    const org = await seedOrg('Print House Studios');
    await useSession(context, org);
    const { sceneId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Printable Jacket');
    await page.getByTestId('scene-picker-script').selectOption({ index: 1 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('scene-picker-scene').selectOption(sceneId),
    ]);
    await expect(page.getByTestId('scene-current')).toContainText('WAR ROOM');
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Chest');

    const [printPage] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await printPage.waitForLoadState();
    // The document's own <title> — a sensible default filename for the
    // browser's "Save as PDF", never a claim of controlling it exactly.
    await expect(printPage).toHaveTitle('CostumeAI_Printable-Jacket_SizeChart');
    await expect(printPage.locator('.print-sheet__org')).toHaveText('Print House Studios');
    await expect(printPage.locator('.print-sheet__title')).toHaveText('Printable Jacket');
    await expect(printPage.getByTestId('print-scene')).toContainText('WAR ROOM');
    await expect(printPage.getByTestId('print-table')).toContainText('Chest');
    await expect(printPage.getByTestId('print-table')).toContainText('100');
    await expect(printPage.getByTestId('print-now')).toBeVisible();
  });

  test('Generic: size columns, both point pairs, tolerance, notes and section all appear — and grading, a rename, and a new base value all reach a freshly opened preview', async ({
    page, context,
  }) => {
    const org = await seedOrg('print-generic-full');
    await useSession(context, org);
    await createSpecification(page, 'Bomber Jacket');

    await measureOnCanvas(page); // A-B, base 100cm
    await nameMeasurement(page, 'AB', 'Chest');
    await page.getByTestId('grade-AB').fill('4');
    await page.waitForResponse(
      (r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH',
    );
    await page.getByTestId('tolerance-AB').fill('1');
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');
    await page.getByTestId('notes-AB').fill('Check across shoulder blades');
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');

    await measureSegment(page, 'front', 10, 12); // second line -> C-D
    await nameMeasurement(page, 'CD', 'Waist');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-upper').click(),
    ]);

    const openPrint = () => Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]).then(([p]) => p.waitForLoadState().then(() => p));

    let printPage = await openPrint();
    const table = printPage.getByTestId('print-table');
    /* Type says what kind of quantity each value is; the base size is marked,
       and Grade carries each measurement's increment — a size chart is a
       graded table, and a tailor needs to see how it was graded. */
    await expect(table.locator('thead th')).toHaveText(
      ['Point of Measure', 'Points', 'Type', 'XS', 'S', 'M (base)', 'L', 'XL', 'Value source', 'Grade', 'Tolerance (±, as set)', 'Notes'],
    );
    await expect(printPage.getByTestId('print-grade-AB')).toHaveText('4cm per size');
    await expect(printPage.getByTestId('print-sheet-kind')).toHaveAttribute('data-kind', 'size-chart');
    await expect(table).toContainText('A–B'); // en dash, same pairing style the editor's own table uses
    await expect(table).toContainText('C–D');
    await expect(table).toContainText('Chest');
    await expect(table).toContainText('Waist');
    await expect(table).toContainText('±1cm'); // tolerance carries its own unit, not just the footer's
    await expect(table).toContainText('Check across shoulder blades');
    await expect(printPage.getByTestId('print-section')).toHaveText('Upper Body');
    // Grading reached the sheet: XS and XL differ, not just M.
    const chestRow = table.locator('tr', { hasText: 'Chest' });
    await expect(chestRow).toContainText('92');
    await expect(chestRow).toContainText('108');
    await printPage.close();

    // A rename and a new base value, made AFTER that preview was opened, must
    // reach a FRESH preview — the sheet always reads the current saved spec,
    // never a stale snapshot from when it first opened.
    await nameMeasurement(page, 'AB', 'Chest Width');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('base-AB').fill('150'),
    ]);
    await page.getByTestId('base-AB').blur();
    await expect(page.getByTestId('cell-AB-M')).toHaveValue('150');

    printPage = await openPrint();
    const renamedRow = printPage.getByTestId('print-table').locator('tr', { hasText: 'Chest Width' });
    await expect(renamedRow).toContainText('150');
  });

  test('a refused move is visible and carries the server\'s reason', async ({ page, context }) => {
    /*
     * THE SWALLOW THIS REPLACES. `handleMovePoints` did `.catch(() => {})`
     * under a comment claiming the failure was "surfaced via the row's own save
     * state on next edit" — and that path never went through `useAutosave`, so
     * there was no save state to surface it. A refused move vanished: no badge,
     * no console, and the row silently back at the server's value.
     *
     * It cost a CI investigation. The trace showed `PATCH /poms/… 400` with no
     * body, so which of the route's four rejection branches fired could not be
     * determined from the artifact. This makes the next red run say so.
     *
     * Same shape as `failure-visibility.spec.ts`: force a real refusal with
     * `page.route`, then assert the screen says so rather than rendering a
     * state that means something else.
     */
    const org = await seedOrg('move-refused');
    await useSession(context, org);
    await createSpecification(page, 'Refused Move');
    await measureOnCanvas(page);

    const logged: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); });

    // The server's own words, from a real rejection branch on this route.
    const REASON = 'that measurement is longer than this spec can store';
    await page.route('**/api/measurement-specs/*/poms/*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      const body = route.request().postDataJSON() as Record<string, unknown> | null;
      // ONLY the coordinate write — a rename or a value edit must still work,
      // or this would prove the page breaks rather than that it reports.
      if (body === null || body['startX'] === undefined) return route.fallback();
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: REASON }),
      });
    });

    // The existing helper: real pointer events, grid→pixel via the canvas's
    // own bounding box. Stretching the middle handle is what issues the
    // coordinate PATCH the route above refuses.
    await dragHandle(page, 'front', 'measurement-middle-A-B', 17, 2);

    // 1. THE USER SEES IT. The component already has this vocabulary —
    //    StatusBadge renders 'Save failed' for the error state.
    await expect(
      page.getByText('Save failed'),
      'a refused move left no trace on screen; the value rolls back with no explanation',
    ).toBeVisible({ timeout: 15_000 });

    // 2. THE LOG CARRIES THE REASON. This is the half that matters next time:
    //    a CI trace records the status, never the body.
    await expect.poll(
      () => logged.some((l) => l.includes(REASON)),
      { message: `the server's reason never reached the console. Saw: ${JSON.stringify(logged)}` },
    ).toBe(true);
  });

  test('typing in one text field does not discard a pending save from another', async ({
    page, context,
  }) => {
    /*
     * THE LOSS THIS PROVES. `useAutosave`'s own header says ONE INSTANCE PER
     * FIELD, and `saveHeader` was one instance shared by every header field.
     * `trigger` clears the pending timer and installs the NEW task, so a second
     * field typed inside the 700ms window does not merely delay the first — it
     * REPLACES it. The first field's PATCH is never sent at all.
     *
     * NO waitForResponse, deliberately. Waiting for a response would let the
     * debounce settle between the two fields and the test would pass against
     * the broken code — the same way it would have on the section test.
     *
     * The final read goes to the SERVER, not the editor's own state: `setSpec`
     * updates optimistically, so the browser shows both values whether or not
     * either was saved. Only a fresh document load can tell the difference.
     */
    const org = await seedOrg('autosave-per-field');
    await useSession(context, org);
    await createSpecification(page, 'Starting Name');

    // Two fields, inside one debounce window. No awaits between them.
    await page.getByTestId('spec-editor-name').fill('Renamed Spec');
    await page.getByTestId('spec-editor-location').fill('Stage 4');

    // Let every save settle, then ask the server what it actually holds.
    await headerSaved(page);
    await page.reload();
    await expect(page.getByTestId('spec-editor-name')).toBeVisible();

    const name = await page.getByTestId('spec-editor-name').inputValue();
    const location = await page.getByTestId('spec-editor-location').inputValue();

    expect(
      location,
      'the second field was lost, which is not the defect this test is about',
    ).toBe('Stage 4');
    expect(
      name,
      `the name edit never reached the server: it was typed, then a second header `
      + `field was typed inside the 700ms debounce and REPLACED the pending save. `
      + `The server holds "${name}" and the designer typed "Renamed Spec".`,
    ).toBe('Renamed Spec');
  });

  test('a discrete control survives a text edit typed straight after it', async ({
    page, context,
  }) => {
    /*
     * THE CONSEQUENCE OF THE FIX, ASSERTED WITHOUT ANY TIMING.
     *
     * ── THREE EARLIER ATTEMPTS WERE ALL MACHINE-SENSITIVE ──
     *
     *   1. click, open the printable, assert the value is on the sheet.
     *      `triggerNow` only promises the PATCH is ISSUED at once, never that
     *      it has COMPLETED before an unrelated navigation. Green alone, red
     *      in a loaded shard.
     *   2. assert click-to-request under 500ms. Debounced measured 796ms so
     *      the margin looked ample — but a loaded main thread can eat half a
     *      second before a fetch, and it failed in the full file.
     *   3. freeze `page.clock` so a debounce timer can never fire. The request
     *      went out anyway, so the clock was not gating the app's timer and
     *      the test only discriminated via a reload race — timing again,
     *      wearing a disguise.
     *
     * Every one measured SPEED. This measures STRUCTURE instead.
     *
     * ── WHY THIS CANNOT BE RACED ──
     *
     * Before the fix, one `useAutosave` instance served every header field and
     * `trigger` REPLACES the pending task when it reschedules. So a discrete
     * control followed by typing did not merely delay the first save — the
     * second cancelled it outright, and the section was never sent at all. No
     * amount of waiting recovers it.
     *
     * After the fix the discrete control has its own instance and does not
     * queue, so both survive. The test waits for every header save to finish
     * and then asks the SERVER — see `headerSaved` for why that wait is a
     * state and not a sleep.
     */
    const org = await seedOrg('discrete-survives-typing');
    await useSession(context, org);
    await createSpecification(page, 'Starting Name');

    // Discrete, then free text immediately after — inside one debounce window,
    // with no await between them. That ordering is the whole test.
    await page.getByTestId('section-bottom').click();
    await page.getByTestId('spec-editor-name').fill('Renamed Spec');

    // Let every save finish, then read back what was actually stored.
    await headerSaved(page);
    await page.reload();
    await expect(page.getByTestId('spec-editor-name')).toBeVisible();

    const name = await page.getByTestId('spec-editor-name').inputValue();
    const pressed = await page.getByTestId('section-bottom').getAttribute('aria-pressed');

    expect(name, 'the text edit was lost, which is a different defect').toBe('Renamed Spec');
    expect(
      pressed,
      'the section never reached the server: it was clicked, then a text field was '
      + 'typed inside the 700ms debounce and REPLACED its pending save. A discrete '
      + 'control must not sit in a queue a later keystroke can empty.',
    ).toBe('true');
  });

  test('Character: no size columns, the character\'s own value, points, tolerance and Bottom all appear — and an edited value reaches a fresh preview', async ({
    page, context,
  }) => {
    const org = await seedOrg('print-character-full');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    await createSpecification(page, 'Hero Costume');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await measureOnCanvas(page); // A-B, 100cm
    await nameMeasurement(page, 'AB', 'Chest');
    await page.getByTestId('tolerance-AB').fill('0.5');
    await page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH'),
      page.getByTestId('section-bottom').click(),
    ]);

    const [printPage] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await printPage.waitForLoadState();
    await expect(printPage).toHaveTitle('CostumeAI_Hero-Costume_Hero');
    await expect(printPage.getByTestId('print-character')).toHaveText('Hero');
    const table = printPage.getByTestId('print-table');
    // Exactly these seven columns — no size grid, no grade, proven precisely
    // rather than by a fragile substring check against the header text.
    // No costume has been chosen on this specification, so there is no
    // allowance to state — with the value column named for what it is: the
    // actor's body, and Type saying what kind of quantity each value is.
    await expect(table.locator('thead th')).toHaveText(['Point of Measure', 'Points', 'Type', 'Body (cm)', 'Value source', 'Tolerance (±, as set)', 'Notes']);
    await expect(printPage.getByTestId('print-sheet-kind')).toHaveAttribute('data-kind', 'character');
    await expect(table).toContainText('A–B');
    await expect(table).toContainText('Chest');
    await expect(table).toContainText('100');
    await expect(table).toContainText('±0.5cm');
    await expect(printPage.getByTestId('print-section')).toHaveText('Bottom');
    await printPage.close();

    // Editing the character's actual value must reach a fresh preview.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH'),
      page.getByTestId('value-AB').fill('112'),
    ]);
    await page.getByTestId('value-AB').blur();

    const [printPage2] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await printPage2.waitForLoadState();
    await expect(printPage2.getByTestId('print-table')).toContainText('112');
    await expect(printPage2.getByTestId('print-table')).not.toContainText('100');
  });

  test('missing optional metadata (no scene, no character, no location) does not break the preview — it just omits those rows', async ({
    page, context,
  }) => {
    const org = await seedOrg('print-no-metadata');
    await useSession(context, org);
    await createSpecification(page, 'Standalone Spec');
    await measureOnCanvas(page);

    const [printPage] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await printPage.waitForLoadState();
    await expect(printPage.getByTestId('print-scene')).toHaveCount(0);
    await expect(printPage.getByTestId('print-character')).toHaveCount(0);
    await expect(printPage.getByTestId('print-location')).toHaveCount(0);
    await expect(printPage.getByTestId('print-section')).toHaveCount(0);
    // The document is still complete and readable without them.
    await expect(printPage.locator('.print-sheet__title')).toHaveText('Standalone Spec');
    await expect(printPage.getByTestId('print-status')).toHaveText('Draft');
    await expect(printPage.getByTestId('print-table')).toContainText('100');
    await expect(printPage.getByTestId('print-now')).toBeVisible();
  });
});

test.describe('export', () => {
  test('Export JSON downloads the actual specification data', async ({ page, context }) => {
    const org = await seedOrg('export-json');
    await useSession(context, org);
    await createSpecification(page, 'Exportable Jacket');
    await measureOnCanvas(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-json').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const path = await download.path();
    expect(path).not.toBeNull();
    const { readFile } = await import('node:fs/promises');
    const content = JSON.parse(await readFile(path as string, 'utf8')) as { name: string; poms: unknown[] };
    expect(content.name).toBe('Exportable Jacket');
    expect(content.poms).toHaveLength(1);
  });

  test('Export CSV downloads a CSV with the table header and the row', async ({ page, context }) => {
    const org = await seedOrg('export-csv');
    await useSession(context, org);
    await createSpecification(page, 'Exportable Jacket');
    await measureOnCanvas(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-csv').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    const path = await download.path();
    const { readFile } = await import('node:fs/promises');
    const content = await readFile(path as string, 'utf8');
    expect(content.split('\n')[0]).toBe('Points,POM,Base,Rules,Tolerance,XS,S,M,L,XL,Notes');
    expect(content).toContain('A-B');
  });
});
