/**
 * A GARMENT THE COSTUME'S LOOK RECOMMENDS BECOMES A GARMENT PICTURE, from the Look studio's step 2, on a fresh org.
 *
 * The garments come from the costume's current looks row and are drawn through the costume page's own route, so the
 * picture made here is the costume page's picture of that garment. The image service is the FAKE provider
 * (playwright.config): the picture says "Sample picture", never "AI-generated", and nothing is spent.
 *
 * Found by identity throughout: the character by its id, the costume by its derived key, the garment by the thing
 * drawn, the picture by its id. The switch that hides the button (AI pictures) is global, so it is not flipped here
 * while other files run; the route's 503 is covered by apps/api/test/feature-switches.test.ts.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { FP, seedHubs } from './hub-seed';
import { withOwner } from './moodboard-helpers';

const KEY0 = `p:${FP(0)}`;

test('a garment in the costume’s look is drawn from the scene, and the costume page holds the same picture', async ({ page }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('look-garment');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(page.context(), org);

  // VESNA's costume key in the first scene: the span's id, which the looks run stores a look under.
  const read = await page.request.get(`/api/look-studio?script=${s.script}`);
  expect(read.ok(), await read.text()).toBe(true);
  const studio = await read.json() as { scenes: { key: string; cast: { characterId: string; costumeKey: string | null }[] }[] };
  const costumeKey = studio.scenes.find((sc) => sc.key === KEY0)?.cast.find((c) => c.characterId === s.vesna)?.costumeKey ?? null;
  expect(costumeKey, 'VESNA has no costume in the first scene, so there is no look to list').not.toBeNull();
  const key = costumeKey ?? '';

  // The costume's look, as the looks extraction would leave it.
  await withOwner((sql) => sql`
    insert into costume_looks (org_id, script_id, costume_key, "character", scene_keys, items, provider, model, prompt_version, status, is_current)
    values (${org.orgId}, ${s.script}::uuid, ${key}, 'VESNA', array[${KEY0}::text],
            ${sql.json([{ item: 'oilskin coat', layer: 'outer' }, { item: 'purse or clutch' }, { item: 'rubber boots' }])},
            'seeded', 'seeded-1', 'look-v5', 'ok', true)`);

  await page.goto(`/scene/looks?script=${s.script}&step=costumes&scene=${encodeURIComponent(KEY0)}`);
  await pageReady(page);
  await expect(page.locator('[data-testid="look-studio"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });

  const card = page.locator(`[data-testid="ls-profile"][data-character="${s.vesna}"]`);
  const wardrobe = card.locator(`[data-testid="ls-wardrobe"][data-costume="${key}"]`);
  await expect(wardrobe).toBeVisible();
  // Three entries, one each; the purse is drawn as the purse, and read as the extraction wrote it.
  await expect(wardrobe.getByTestId('ls-garment')).toHaveCount(3);
  await expect(wardrobe.locator('[data-testid="ls-garment"][data-item="purse"]')).toContainText('purse or clutch');

  const coat = wardrobe.locator('[data-testid="ls-garment"][data-item="oilskin coat"]');
  await expect(coat).toBeVisible();
  await expect(coat.getByTestId('ls-garment-picture')).toHaveCount(0);
  const draw = coat.getByTestId('ls-garment-draw');
  await expect(draw).toHaveText('Draw this garment');
  await draw.click();

  const picture = coat.getByTestId('ls-garment-picture');
  await expect(picture).toBeVisible({ timeout: 30_000 });
  await expect(picture).toHaveAttribute('data-model', 'fake-image');
  const caption = picture.getByTestId('ls-garment-caption');
  await expect(caption).toHaveText(/^Sample picture · oilskin coat · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  // The alt text is the caption: the same words for a screen reader.
  await expect(picture.locator('img')).toHaveAttribute('alt', await caption.innerText());
  await expect(draw).toHaveText('Draw it again');
  await expect(wardrobe.getByTestId('ls-garment-error')).toHaveCount(0);

  // The server holds it as the costume page's picture of that garment, under the costume key.
  const imageId = await picture.getAttribute('data-image');
  expect(imageId, 'the picture carries no id').not.toBeNull();
  const listed = await page.request.get(`/api/scripts/${s.script}/images`);
  expect(listed.ok(), await listed.text()).toBe(true);
  const images = (await listed.json() as { images: { id: string; costumeKey: string; item: string | null; stateName: string | null }[] }).images;
  expect(images.find((i) => i.id === imageId)).toMatchObject({ costumeKey: key, item: 'oilskin coat', stateName: null });

  // Nothing else was drawn.
  await expect(wardrobe.getByTestId('ls-garment-picture')).toHaveCount(1);
});

test('a garment the look does not list is refused in plain words, and nothing is drawn', async ({ page }) => {
  test.setTimeout(60_000);
  const org = await seedOrg('look-garment-refused');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(page.context(), org);
  const read = await page.request.get(`/api/look-studio?script=${s.script}`);
  expect(read.ok(), await read.text()).toBe(true);
  const studio = await read.json() as { scenes: { key: string; cast: { characterId: string; costumeKey: string | null }[] }[] };
  const key = studio.scenes.find((sc) => sc.key === KEY0)?.cast.find((c) => c.characterId === s.vesna)?.costumeKey ?? '';
  expect(key, 'VESNA has no costume in the first scene').not.toBe('');
  await withOwner((sql) => sql`
    insert into costume_looks (org_id, script_id, costume_key, "character", scene_keys, items, provider, model, prompt_version, status, is_current)
    values (${org.orgId}, ${s.script}::uuid, ${key}, 'VESNA', array[${KEY0}::text], ${sql.json([{ item: 'oilskin coat' }])},
            'seeded', 'seeded-1', 'look-v5', 'ok', true)`);

  // Free words are never drawn: the route answers with a sentence, and the list of pictures is unchanged.
  const refused = await page.request.post(`/api/scripts/${s.script}/images`, { data: { costumeKey: key, item: 'velvet cape' } });
  expect(refused.status()).toBe(400);
  expect(await refused.json()).toMatchObject({ error: 'no such garment in this costume' });
  const listed = await page.request.get(`/api/scripts/${s.script}/images`);
  expect((await listed.json() as { images: unknown[] }).images).toHaveLength(0);
});

test('a person opens a garment’s points, changes one by typing, and the picture is drawn from it — its record says which point', async ({ page }) => {
  /*
   * Sir, 20 December: the suggestion has points, the person changes one, then the picture is drawn. The points are
   * built from the costume record by the API (never by a model); the changed one is found by its KEY, typed a
   * character at a time, and the picture's record names it.
   */
  test.setTimeout(120_000);
  const org = await seedOrg('look-garment-points');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(page.context(), org);
  const read = await page.request.get(`/api/look-studio?script=${s.script}`);
  expect(read.ok(), await read.text()).toBe(true);
  const studio = await read.json() as { scenes: { key: string; cast: { characterId: string; costumeKey: string | null }[] }[] };
  const key = studio.scenes.find((sc) => sc.key === KEY0)?.cast.find((c) => c.characterId === s.vesna)?.costumeKey ?? '';
  expect(key, 'VESNA has no costume in the first scene').not.toBe('');
  await withOwner((sql) => sql`
    insert into costume_looks (org_id, script_id, costume_key, "character", scene_keys, items, provider, model, prompt_version, status, is_current)
    values (${org.orgId}, ${s.script}::uuid, ${key}, 'VESNA', array[${KEY0}::text],
            ${sql.json([{ item: 'oilskin coat', layer: 'outer' }, { item: 'rubber boots' }])},
            'seeded', 'seeded-1', 'look-v5', 'ok', true)`);

  await page.goto(`/scene/looks?script=${s.script}&step=costumes&scene=${encodeURIComponent(KEY0)}`);
  await pageReady(page);
  await expect(page.locator('[data-testid="look-studio"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  const card = page.locator(`[data-testid="ls-profile"][data-character="${s.vesna}"]`);
  const wardrobe = card.locator(`[data-testid="ls-wardrobe"][data-costume="${key}"]`);
  const boots = wardrobe.locator('[data-testid="ls-garment"][data-item="rubber boots"]');
  await expect(boots).toBeVisible();

  const open = boots.getByTestId('ls-garment-points-open');
  await expect(open).toHaveText('See and change the points');
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(open).toHaveText('Hide the points');
  const panel = wardrobe.locator('[data-testid="ls-garment-points"][data-item="rubber boots"]');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Built from the costume record — no model wrote these points.');
  const point = panel.locator('[data-testid="prompt-point"][data-key="garment"]');
  await expect(point).toHaveCount(1);
  const field = point.getByTestId('prompt-point-text');
  await expect(field).toHaveValue('rubber boots');
  // Only one panel at a time, and it is this garment's.
  await expect(wardrobe.getByTestId('ls-garment-points')).toHaveCount(1);

  // TYPED, a character at a time: a row keyed by its own words would lose the field after the first one.
  const mine = 'knee-high black rubber boots with a ridged sole';
  await field.fill('');
  await expect(point.getByTestId('prompt-point-problem')).toBeVisible();
  await expect(panel.getByTestId('ls-garment-points-draw'), 'an emptied point is refused, not sent as the suggestion').toBeDisabled();
  await expect(boots.getByTestId('ls-garment-draw'), 'and so is the garment’s own button').toBeDisabled();
  await field.pressSequentially(mine);
  await expect(field).toHaveValue(mine);
  await expect(point).toHaveAttribute('data-changed', 'true');
  await expect(panel.getByTestId('ls-garment-points-uses')).toHaveText('Uses the 1 point you changed.');
  await expect(boots.getByTestId('ls-garment-changed')).toHaveText('Uses the 1 point you changed.');

  await panel.getByTestId('ls-garment-points-draw').click();
  const picture = boots.getByTestId('ls-garment-picture');
  await expect(picture).toBeVisible({ timeout: 30_000 });
  await expect(picture).toHaveAttribute('data-model', 'fake-image');
  const caption = picture.getByTestId('ls-garment-caption');
  await expect(caption).toHaveText(/^Sample picture · rubber boots · \d{1,2} [A-Z][a-z]{2} \d{4} · 1 point changed by hand$/);
  await expect(picture.locator('img')).toHaveAttribute('alt', await caption.innerText());
  await expect(wardrobe.getByTestId('ls-garment-error')).toHaveCount(0);

  // THE RECORD: by the picture's id, the prompt holds the person's words and names the point they changed.
  const imageId = await picture.getAttribute('data-image');
  expect(imageId, 'the picture carries no id').not.toBeNull();
  const listed = await page.request.get(`/api/scripts/${s.script}/images`);
  expect(listed.ok(), await listed.text()).toBe(true);
  const images = (await listed.json() as { images: { id: string; prompt: string; promptSource: string; pointsChanged: string[] }[] }).images;
  const made = images.find((i) => i.id === imageId);
  expect(made).toMatchObject({ promptSource: 'user_edited', pointsChanged: ['garment'] });
  expect(made?.prompt).toContain(`A single ${mine}`);
  // The fixed words are still there around the person's point.
  expect(made?.prompt).toMatch(/no person/i);
  const rows = await withOwner((sql) => sql<{ points_changed: string[] }[]>`select points_changed from costume_images where id = ${imageId ?? ''}::uuid`);
  expect(rows).toEqual([{ points_changed: ['garment'] }]);
  // The coat, untouched, has no picture.
  await expect(wardrobe.locator('[data-testid="ls-garment"][data-item="oilskin coat"]').getByTestId('ls-garment-picture')).toHaveCount(0);
});
