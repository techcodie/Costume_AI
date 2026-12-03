/**
 * ══ THE COSTUME SHEET — ONE PAGE THAT SAYS "THIS IS THE COSTUME" ══
 *
 * A character's costume, its embroidery, the actor's measurements and the
 * garment specifications linked to them all existed as data and were never
 * shown together. This sheet is the output of the whole chain — the page a
 * supervisor is handed — composed from what the other surfaces stored, and
 * nothing it prints is typed into it.
 *
 * Nothing here is invented on the page: every value is read back from the
 * store through the same reads the editors use, and the absences are said
 * as absences.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { expectNotFound, OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

test.use({ viewport: { width: 1400, height: 1200 } });

async function seedSceneAndCharacter(org: Seeded): Promise<{ sceneId: string; characterId: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}::uuid, ${org.projectId}::uuid,
              ${org.orgId.replace(/-/g, '').slice(0, 64).padEnd(64, '0')}, 'fountain', 'e2e')
      returning id`;
    const [scene] = await sql<{ id: string }[]>`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, fingerprint,
        slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, 0, 1000,
        ${`fp-${org.orgId}`}, ${`sfp-${org.orgId}`}, 0, 'INT. WAR ROOM - NIGHT',
        ${sql.array(['WAR ROOM'])}, 'The room is cold.', 'slug.intext.v1'
      ) returning id`;
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 1, 1)
      returning id`;
    return { sceneId: scene?.id ?? '', characterId: character?.id ?? '' };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A second character in the same production — a costume is one character's. */
async function seedRival(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'RIVAL', 'Rival', 1, 0)
      returning id`;
    return character?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const sheetUrl = (characterId: string, costumeId: string): string =>
  `/characters/${characterId}/costumes/${costumeId}/sheet`;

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

/** Through the studio's own controls: a crest on a jacket, left chest, saved. */
async function embroider(page: Page, characterId: string, costumeId: string): Promise<void> {
  await page.goto('/embroidery');
  await expect(page.getByTestId('embroidery-studio')).toBeVisible();
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  await page.getByTestId('emb-garment-jacket').click();
  await page.getByTestId('emb-placement-left-chest').click();
  await page.getByTestId('emb-character').selectOption(characterId);
  await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
  await page.getByTestId('emb-save').click();
  await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
}

/** Through the character page's own form, on the profile's Measurements tab (the teacher's profile, 2 December 2026). */
async function measure(page: Page, characterId: string): Promise<void> {
  await page.goto(`/characters/${characterId}/measurements`);
  await page.getByTestId('field-heightCm').fill('170');
  await page.getByTestId('field-chestCm').fill('96');
  await page.getByTestId('save-measurements').click();
  await expect(page.getByTestId('saved')).toBeVisible({ timeout: 15_000 });
}

/** A garment specification made for this character, through the editor. */
async function linkSpecification(page: Page, characterId: string, name: string): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  const id = /specs\/([0-9a-f-]+)$/.exec(page.url())?.[1] ?? '';
  expect(id, 'no specification id in the URL').not.toBe('');
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/measurement-specs/') && !r.url().includes('/poms')
      && r.request().method() === 'PATCH'),
    page.getByTestId('spec-editor-character').selectOption(characterId),
  ]);
  return id;
}

test.describe('the costume sheet', () => {
  test('shows the costume, its embroidery, the actor\'s measurements and the linked specification on one page', async ({ page, context }) => {
    test.setTimeout(180_000);
    const org = await seedOrg('costume-sheet');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const costumeId = await createCostume(page, characterId, 'Court jacket');
    await embroider(page, characterId, costumeId);
    await measure(page, characterId);
    const specId = await linkSpecification(page, characterId, 'Court fitting');

    await page.goto(sheetUrl(characterId, costumeId));
    const sheet = page.getByTestId('costume-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('data-status', 'draft');
    await expect(page.getByTestId('sheet-character')).toHaveText('Hero');
    await expect(page.getByTestId('sheet-costume-name')).toHaveText('Court jacket');

    /* The embroidery, in the studio's own words, with the artwork the studio
       stored — a real picture from the store, not a placeholder. */
    await expect(page.getByTestId('sheet-embroidery-summary')).toContainText('Left chest');
    await expect(page.getByTestId('sheet-embroidery-garment')).toContainText('Jacket');
    const artwork = page.getByTestId('sheet-artwork');
    await expect(artwork).toBeVisible();
    await expect(artwork).toHaveAttribute('src', /^https?:/);
    await expect.poll(() => artwork.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    /* Non-vacuity: the thread list is a list of something. */
    await expect(page.locator('[data-testid^="sheet-thread-"]').first()).toBeVisible();

    /* The actor's own numbers, from the character page's form. */
    await expect(page.getByTestId('sheet-measure-heightCm')).toContainText('170');
    await expect(page.getByTestId('sheet-measure-chestCm')).toContainText('96');

    /* The specification made for this character, linking to ITS sheet. */
    const row = page.getByTestId('sheet-spec').first();
    await expect(row).toContainText('Court fitting');
    await expect(row.getByRole('link')).toHaveAttribute('href', `/measurements/specs/${specId}/print`);

    await expect(page.getByTestId('print-now')).toBeVisible();
    await expect(page.getByTestId('print-back')).toHaveAttribute('href', `/characters/${characterId}`);
  });

  /** An absence is said as one — never a dash that could be read as "none
   * needed", never an invented value. */
  test('a costume with nothing on it yet says so, and says where each thing is made', async ({ page, context }) => {
    const org = await seedOrg('costume-sheet-empty');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const costumeId = await createCostume(page, characterId, 'Bare look');

    await page.goto(sheetUrl(characterId, costumeId));
    await expect(page.getByTestId('costume-sheet')).toBeVisible();
    await expect(page.getByTestId('sheet-component-top')).toHaveAttribute('data-set', 'false');
    await expect(page.getByTestId('sheet-artwork')).toHaveCount(0);
    await expect(page.getByTestId('sheet-embroidery-none')).toBeVisible();
    /* The studio, opened on THIS costume — the link says where, and on what. */
    await expect(page.getByTestId('sheet-embroidery-none').getByRole('link'))
      .toHaveAttribute('href', `/embroidery?character=${characterId}&costume=${costumeId}`);
    await expect(page.getByTestId('sheet-measurements-none')).toBeVisible();
    await expect(page.getByTestId('sheet-measurements-none').getByRole('link'))
      .toHaveAttribute('href', `/characters/${characterId}`);
    await expect(page.getByTestId('sheet-specs-none')).toBeVisible();
  });

  test('the sheet is reached from the costume editor and from the studio after a save', async ({ page, context }) => {
    test.setTimeout(120_000);
    const org = await seedOrg('costume-sheet-links');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const costumeId = await createCostume(page, characterId, 'Linked look');

    await page.goto(`/characters/${characterId}`);
    await expect(page.getByTestId('preview-sheet-link')).toHaveAttribute('href', sheetUrl(characterId, costumeId));

    await embroider(page, characterId, costumeId);
    await expect(page.getByTestId('emb-sheet-link')).toHaveAttribute('href', sheetUrl(characterId, costumeId));
  });

  /**
   * A costume is one character's, in one organisation. Both are answered with
   * a 404, because "not yours" and "does not exist" must read the same.
   */
  test('another organisation cannot open the sheet, and a costume cannot be read under another character', async ({ page, browser, context }) => {
    const org = await seedOrg('costume-sheet-mine');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const costumeId = await createCostume(page, characterId, 'Guarded look');
    const rivalId = await seedRival(org);
    await page.goto(sheetUrl(characterId, costumeId));
    await expect(page.getByTestId('costume-sheet')).toBeVisible();

    const mismatched = await page.goto(sheetUrl(rivalId, costumeId));
    await expectNotFound(page, mismatched, 'a costume opened under another character');

    const other = await seedOrg('costume-sheet-other');
    const theirs = await browser.newContext({ viewport: { width: 1400, height: 1200 } });
    try {
      await useSession(theirs, other);
      const theirPage = await theirs.newPage();
      const response = await theirPage.goto(sheetUrl(characterId, costumeId));
      await expectNotFound(theirPage, response, 'another organisation opened the sheet');
    } finally {
      await theirs.close();
    }
  });
});
