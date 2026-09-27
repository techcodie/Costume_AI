/**
 * ══ THE STUDIO, OPENED ON A COSTUME — DEEP LINKS ══
 *
 * /embroidery?character=<id>&costume=<id> opens the studio on that costume:
 * the character chosen, the costume chosen, its design restored through the
 * same path choosing it by hand takes. A link is a claim about WHICH costume,
 * and a wrong claim is refused rather than replaced with a nearby one — the
 * first costume in a list is somebody's, and never the one the link named.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

test.use({ viewport: { width: 1400, height: 1200 } });

/** A well-formed id that names nothing. */
const NOWHERE = '00000000-0000-4000-8000-000000000000';
const studio = (characterId: string, costumeId: string): string =>
  `/embroidery?character=${characterId}&costume=${costumeId}`;

async function seedCharacter(org: Seeded, normalized: string, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${normalized}, ${name}, 1, 1)
      returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

async function createCostume(page: Page, characterId: string, name: string): Promise<string> {
  await page.goto(`/characters/${characterId}`);
  const id = await page.evaluate(async (args) => {
    const r = await fetch(`/api/characters/${args.cid}/costumes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: args.name }),
    });
    return ((await r.json()) as { id?: string }).id ?? '';
  }, { cid: characterId, name });
  expect(id, 'the costume was not created').not.toBe('');
  return id;
}

async function crestBytes(page: Page): Promise<Buffer> {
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

/** Every field NON-DEFAULT (the studio starts on satin, left chest, t-shirt),
 * so a design that leaked could never pass as the starting state. */
interface Shape {
  style: 'puff' | 'flat';
  placement: 'sleeve' | 'back';
  garment: 'jacket' | 'dress';
  rotation?: string;
}

/** Save a design onto a costume THE WAY A PERSON DOES — through the selects
 * — so the deep link is compared against the path it must equal. */
async function saveDesign(page: Page, characterId: string, costumeId: string, shape: Shape): Promise<void> {
  await page.goto('/embroidery');
  await expect(page.getByTestId('embroidery-studio')).toBeVisible();
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  await page.getByTestId(`emb-garment-${shape.garment}`).click();
  await page.getByTestId(`emb-style-${shape.style}`).click();
  /* Rotation BEFORE the preset: a rotation typed after it turns the preset
     into "custom", which is a different placement — the same order the
     studio's own restore test uses. */
  if (shape.rotation !== undefined) await page.getByTestId('emb-rotation').fill(shape.rotation);
  await page.getByTestId(`emb-placement-${shape.placement}`).click();
  await page.getByTestId('emb-character').selectOption(characterId);
  await expect(page.getByTestId('emb-costume').locator(`option[value="${costumeId}"]`)).toHaveCount(1);
  await page.getByTestId('emb-costume').selectOption(costumeId);
  await page.getByTestId('emb-save').click();
  await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
}

const pressed = (page: Page, id: string, on: boolean) =>
  expect(page.getByTestId(id)).toHaveAttribute('aria-pressed', on ? 'true' : 'false', { timeout: 15_000 });

test.describe('the studio opened by a link', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('emb-link');
    await useSession(context, org);
  });

  test('opens the character and costume the link names, without a click', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');
    await page.goto(studio(a, a1));
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await expect(page.getByTestId('emb-character')).toHaveValue(a);
    await expect(page.getByTestId('emb-costume')).toHaveValue(a1);
    /* An empty costume, honestly empty: nothing restored, nothing invented. */
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await expect(page.getByTestId('emb-canvas')).toHaveCount(0);
    await expect(page.getByTestId('emb-link-note')).toHaveCount(0);
  });

  test('restores a saved design through the same path choosing it by hand takes', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');
    await saveDesign(page, a, a1, { style: 'puff', placement: 'sleeve', garment: 'jacket', rotation: '24' });

    await page.goto(studio(a, a1));
    await expect(page.getByTestId('emb-character')).toHaveValue(a);
    await expect(page.getByTestId('emb-costume')).toHaveValue(a1);
    await expect(page.getByTestId('emb-saved')).toBeVisible();
    await expect(page.getByTestId('emb-saved')).toContainText('3D Puff');
    /* The artwork itself, the garment it was worked on, its placement and
       settings — the restore path the by-hand route uses, and no other. */
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('emb-restore-error')).toHaveCount(0);
    await pressed(page, 'emb-garment-jacket', true);
    await pressed(page, 'emb-style-puff', true);
    await pressed(page, 'emb-placement-sleeve', true);
    await expect(page.getByTestId('emb-rotation')).toHaveValue('24');
  });

  test('a costume with no design opens as that costume\'s empty state, not the last design', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');
    const a2 = await createCostume(page, a, 'Travelling coat');
    await saveDesign(page, a, a1, { style: 'puff', placement: 'sleeve', garment: 'jacket' });
    /* Warm the studio on the designed costume first, then link to the bare one. */
    await page.goto(studio(a, a1));
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await page.goto(studio(a, a2));
    await expect(page.getByTestId('emb-costume')).toHaveValue(a2);
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await expect(page.getByTestId('emb-canvas')).toHaveCount(0);
    await expect(page.getByTestId('emb-saved')).toHaveCount(0);
    await pressed(page, 'emb-garment-jacket', false);
  });

  /**
   * THE LINK NAMES A COSTUME THAT IS NOT THIS CHARACTER'S. The honest answer
   * is the character, no costume, and a sentence saying so — never the first
   * of the character's own costumes, and never the other character's design
   * under the wrong name.
   */
  test('a costume that belongs to another character is refused, and named as such', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const b = await seedCharacter(org, 'DRAGUTIN', 'Dragutin');
    const a1 = await createCostume(page, a, 'Court dress');
    const b1 = await createCostume(page, b, 'Field uniform');
    await saveDesign(page, b, b1, { style: 'puff', placement: 'back', garment: 'jacket' });

    await page.goto(studio(a, b1));
    await expect(page.getByTestId('emb-character')).toHaveValue(a);
    await expect(page.getByTestId('emb-link-note')).toBeVisible();
    await expect(page.getByTestId('emb-link-note')).toContainText('Vesna');
    /* Not Vesna's first costume either — that would be a guess wearing the link's name. */
    await expect(page.getByTestId('emb-costume')).not.toHaveValue(a1);
    await expect(page.getByTestId('emb-costume')).toHaveValue('');
    await expect(page.getByTestId('emb-saved')).toHaveCount(0);
    await expect(page.getByTestId('emb-canvas')).toHaveCount(0);
    /* None of Dragutin's design — every one of its facts is non-default. */
    await pressed(page, 'emb-style-puff', false);
    await pressed(page, 'emb-placement-back', false);
    await pressed(page, 'emb-garment-jacket', false);
  });

  test('ids that are not ids, or that name nothing, are an honest state', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');

    await page.goto(`/embroidery?character=${a}&costume=not-a-costume`);
    await expect(page.getByTestId('emb-character')).toHaveValue(a);
    await expect(page.getByTestId('emb-costume')).toHaveValue('');
    await expect(page.getByTestId('emb-link-note')).toBeVisible();

    await page.goto(studio(a, NOWHERE));
    await expect(page.getByTestId('emb-costume')).toHaveValue('');
    await expect(page.getByTestId('emb-link-note')).toBeVisible();

    /* A character that is not in this production: nothing chosen, and said. */
    await page.goto(studio(NOWHERE, a1));
    await expect(page.getByTestId('emb-character')).toHaveValue('');
    await expect(page.getByTestId('emb-link-note')).toBeVisible();
    await expect(page.getByTestId('emb-link-note')).toContainText('production');
    await expect(page.getByTestId('emb-canvas')).toHaveCount(0);
  });

  test('without a link the studio opens as it always has — and a choice made by hand reaches the address bar', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');
    await page.goto('/embroidery');
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await expect(page.getByTestId('emb-character')).toHaveValue('');
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await expect(page.getByTestId('emb-link-note')).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('');
    /* By hand, exactly as before: the character's first costume follows. */
    await page.getByTestId('emb-character').selectOption(a);
    await expect(page.getByTestId('emb-costume')).toHaveValue(a1);
    /* And the page now says which costume it is on, so it can be shared. */
    await expect.poll(() => new URL(page.url()).searchParams.get('costume')).toBe(a1);
    expect(new URL(page.url()).searchParams.get('character')).toBe(a);
  });

  test('the costume editor and the costume sheet link to the studio on this costume', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court dress');
    await page.goto(`/characters/${a}`);
    await expect(page.getByTestId('preview-embroidery-link')).toHaveAttribute('href', studio(a, a1));
    await page.goto(`/characters/${a}/costumes/${a1}/sheet`);
    await expect(page.getByTestId('sheet-embroidery-link')).toHaveAttribute('href', studio(a, a1));
    /* The same two links once a design exists. */
    await saveDesign(page, a, a1, { style: 'puff', placement: 'sleeve', garment: 'jacket' });
    await page.goto(`/characters/${a}`);
    await expect(page.getByTestId('preview-embroidery-link')).toHaveAttribute('href', studio(a, a1));
    await page.goto(`/characters/${a}/costumes/${a1}/sheet`);
    await expect(page.getByTestId('sheet-embroidery-link')).toHaveAttribute('href', studio(a, a1));
  });

  test('A → B → A through links never leaks a design between costumes', async ({ page }) => {
    test.setTimeout(180_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const b = await seedCharacter(org, 'DRAGUTIN', 'Dragutin');
    const a1 = await createCostume(page, a, 'Court dress');
    const b1 = await createCostume(page, b, 'Field uniform');
    await saveDesign(page, a, a1, { style: 'puff', placement: 'sleeve', garment: 'jacket' });
    await saveDesign(page, b, b1, { style: 'flat', placement: 'back', garment: 'dress' });

    await page.goto(studio(a, a1));
    await pressed(page, 'emb-style-puff', true);
    await pressed(page, 'emb-placement-sleeve', true);
    await pressed(page, 'emb-garment-jacket', true);

    await page.goto(studio(b, b1));
    await expect(page.getByTestId('emb-character')).toHaveValue(b);
    await expect(page.getByTestId('emb-costume')).toHaveValue(b1);
    await pressed(page, 'emb-style-flat', true);
    await pressed(page, 'emb-placement-back', true);
    await pressed(page, 'emb-garment-dress', true);
    await pressed(page, 'emb-style-puff', false);
    await pressed(page, 'emb-placement-sleeve', false);
    await pressed(page, 'emb-garment-jacket', false);

    await page.goto(studio(a, a1));
    await pressed(page, 'emb-style-puff', true);
    await pressed(page, 'emb-placement-sleeve', true);
    await pressed(page, 'emb-garment-jacket', true);
    await pressed(page, 'emb-style-flat', false);
    await pressed(page, 'emb-placement-back', false);
    await pressed(page, 'emb-garment-dress', false);
  });
});
