/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November 2026):
 * his ten subjects, each at its own address; categories, tabs and types chosen
 * by name; search; a picture added for a type and shown as his card with its
 * caption; "Save to board" with a real scene, character, board and member,
 * read back from the rows; the Saved filter; and unsave.
 *
 * His file fills the grid with made-up sample tiles. None is drawn here: a type
 * nobody has a picture of shows its own name and "No picture yet", and every
 * count counts real rows. Text fields are typed key by key.
 */
import { createHash } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { expectNotFound, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { addMember, png, withOwner } from './moodboard-helpers';

const SUBJECTS = ['garments', 'embroideries', 'prints', 'accessories', 'fabrics', 'footwear', 'jewellery', 'colours', 'trims', 'period'];

/** A production with a parsed script (two scenes, keyed by real 32-hex fingerprints), VESNA, and her board. */
async function seedProduction(org: Seeded): Promise<{ character: string; board: string; sceneKeys: string[] }> {
  return withOwner(async (sql) => {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'winter-letters.pdf', ${createHash('sha256').update(`cm-${org.projectId}`).digest('hex')},
              'pdf', '0.1.0', 2, 2, ${sql.json({ style: 'intext' } as never)}, ${sql.json([] as never)}, 'ready') returning id`;
    const sceneKeys: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const fp = createHash('md5').update(`cm-scene-${i}-${org.projectId}`).digest('hex');
      sceneKeys.push(`p:${fp}`);
      await sql`
        insert into scenes (org_id, project_id, script_id, scene_index, order_key, display_number, fingerprint, slug_fingerprint, slug_occurrence, slug,
          int_ext, location_parts, time_of_day, body, boundary_rule_id, eighths, eighths_source, page_start, page_end)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${(i + 1) * 1000}, ${`${12 + i}`}, ${fp}, 'cmsfp', ${i},
          ${i === 0 ? 'INT. WAR ROOM - NIGHT' : 'EXT. STATION PLATFORM - DAY'}, ${i === 0 ? 'INT' : 'EXT'}, ${sql.array([i === 0 ? 'WAR ROOM' : 'STATION PLATFORM'])},
          ${i === 0 ? 'NIGHT' : 'DAY'}, ${`body ${i}`}, 'slug.intext.v1', 8, 'measured', ${i + 1}, ${i + 1})`;
    }
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized, scene_count) values (${org.orgId}, ${org.projectId}::uuid, 'VESNA', 'VESNA', 2) returning id`;
    const [b] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, 'character', ${c?.id ?? ''}::uuid, 'Night looks', ${org.userId}::uuid) returning id`;
    return { character: c?.id ?? '', board: b?.id ?? '', sceneKeys };
  });
}

test('his ten subjects at their own addresses; categories, tabs and types chosen by name; search narrows; nothing made up', async ({ page, context }) => {
  const org = await seedOrg('cm-browse');
  await useSession(context, org);
  await page.goto('/components');
  await pageReady(page);
  await expect(page.getByTestId('cm-page')).toHaveAttribute('data-subject', 'garments');
  await expect(page.getByTestId('cm-title')).toHaveText('Types of garments');
  await expect(page.getByTestId('cm-subject')).toHaveCount(10);
  for (const slug of SUBJECTS) {
    await expect(page.locator(`[data-testid="cm-subject"][data-subject="${slug}"]`)).toHaveAttribute('href', `/components/${slug}`);
  }
  // A type nobody has a picture of shows its own name — never one of his sample tiles.
  await expect(page.getByTestId('cm-card')).toHaveCount(0);
  await expect(page.getByText('Sample image')).toHaveCount(0);
  await expect(page.getByTestId('cm-count')).toHaveText('No pictures yet · Types of garments › Fashion Casuals');

  await page.locator('[data-testid="cm-category"][data-category="Fashion Ethnic"]').click();
  await page.locator('[data-testid="cm-tab"][data-tab="Women ethnic"]').click();
  const body = page.getByTestId('cm-body');
  await expect(body).toHaveAttribute('data-category', 'Fashion Ethnic');
  await expect(body).toHaveAttribute('data-tab', 'Women ethnic');
  await expect(page.getByTestId('cm-type-card')).toHaveCount(10);
  await page.getByTestId('cm-search').pressSequentially('kurt');
  await expect(page.getByTestId('cm-type-card')).toHaveCount(3);
  for (const t of ['Straight kurta', 'A-line kurta', 'Kurti']) {
    await expect(page.locator(`[data-testid="cm-type-card"][data-type="${t}"]`)).toHaveCount(1);
  }
  await page.getByTestId('cm-search').fill('');
  await page.locator('[data-testid="cm-type"][data-type="Anarkali"]').click();
  await expect(body).toHaveAttribute('data-type', 'Anarkali');
  await expect(page.getByTestId('cm-type-card')).toHaveCount(1);
  await expect(page.locator('[data-testid="cm-type-card"][data-type="Anarkali"]')).toContainText('No picture yet');

  // The address carries the names: a reload opens the same type.
  await expect(page).toHaveURL(/[?&]type=Anarkali/);
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('cm-body')).toHaveAttribute('data-type', 'Anarkali');

  // Another subject, by its pill.
  await page.locator('[data-testid="cm-subject"][data-subject="embroideries"]').click();
  await expect(page).toHaveURL(/\/components\/embroideries$/);
  await expect(page.getByTestId('cm-title')).toHaveText('Types of embroideries');
  await expect(page.getByTestId('cm-body')).toHaveAttribute('data-category', 'Hand embroidery');

  const missing = await page.goto('/components/hats');
  await expectNotFound(page, missing, 'a subject he does not have');
});

test('a picture added for a type is his card with its caption, and saves to a real board for a scene and a character, read back from the rows', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('cm-save');
  await useSession(context, org);
  const seeded = await seedProduction(org);
  const rhea = await addMember(org, 'designer', 'Rhea Das');

  await page.goto('/components/garments?cat=Fashion%20Ethnic&tab=Women%20ethnic&type=Anarkali');
  await pageReady(page);
  await expect(page.getByTestId('cm-body')).toHaveAttribute('data-type', 'Anarkali');

  // Add a picture of Anarkali.
  await page.getByTestId('cm-add').click();
  const up = page.getByTestId('cm-upload-modal');
  await expect(up).toBeVisible();
  await up.getByTestId('cm-upload-file').setInputFiles({ name: 'anarkali.png', mimeType: 'image/png', buffer: png(30, 40, [160, 60, 90]) });
  await up.getByTestId('cm-upload-caption').pressSequentially('Mirror-work yoke');
  await up.getByTestId('cm-upload-tags').pressSequentially('festive, cotton');
  await up.getByTestId('cm-upload-submit').click();
  await expect(up).toHaveCount(0);
  const card = page.getByTestId('cm-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('cm-caption')).toHaveText('Mirror-work yoke');
  await expect(page.getByTestId('cm-type-card')).toHaveCount(0);
  await expect(page.getByTestId('cm-count')).toHaveText('1 reference · Types of garments › Fashion Ethnic');
  await expect.poll(async () => withOwner((sql) => sql<{ type: string; caption: string; tags: string[] }[]>`
    select type, caption, tags from component_pictures where org_id = ${org.orgId}::uuid`))
    .toEqual([{ type: 'Anarkali', caption: 'Mirror-work yoke', tags: ['festive', 'cotton'] }]);
  const pictureId = await card.getAttribute('data-picture') ?? '';
  expect(pictureId).not.toBe('');

  // Save it: a scene and a character of the production, VESNA's board, a note, shared with Rhea.
  await card.getByTestId('cm-save').click();
  const modal = page.getByTestId('cm-save-modal');
  await expect(modal.getByTestId('cm-save-submit')).toBeEnabled();
  await modal.locator('[data-testid="cm-dest"][data-dest="personal"]').click();
  await modal.locator('[data-testid="cm-dest"][data-dest="scene"]').click();
  await modal.locator('[data-testid="cm-dest"][data-dest="character"]').click();
  const sceneSelect = modal.locator('[data-testid="cm-dest-select"][data-dest="scene"]');
  await expect(sceneSelect.locator('option')).toHaveCount(2);
  await sceneSelect.selectOption(seeded.sceneKeys[1] ?? '');
  await modal.locator('[data-testid="cm-dest-select"][data-dest="character"]').selectOption(seeded.character);
  await modal.getByTestId('cm-board').selectOption(seeded.board);
  await modal.getByTestId('cm-note').pressSequentially('For the platform scene');
  await modal.locator('[data-testid="cm-share"][data-share="selected"]').click();
  await modal.locator(`[data-testid="cm-member"][data-member="${rhea.userId}"]`).check();
  await modal.getByTestId('cm-save-submit').click();
  await expect(modal).toHaveCount(0);
  await expect(card).toHaveAttribute('data-saved', 'true');
  await expect(page.getByTestId('cm-saved-only')).toHaveText('Saved (1)');
  await expect.poll(async () => withOwner((sql) => sql<Record<string, unknown>[]>`
    select destinations, scene_key, scene_label, character_id, moodboard_id, note, visibility, members
    from component_saves where picture_id = ${pictureId}::uuid`)).toEqual([{
    destinations: ['scene', 'character'], scene_key: seeded.sceneKeys[1], scene_label: 'Sc 13 · EXT. STATION PLATFORM - DAY',
    character_id: seeded.character, moodboard_id: seeded.board, note: 'For the platform scene', visibility: 'selected', members: [rhea.userId],
  }]);
  const pins = await withOwner((sql) => sql<{ note: string }[]>`select note from moodboard_images where moodboard_id = ${seeded.board}::uuid`);
  expect(pins).toEqual([{ note: 'For the platform scene' }]);

  // The Saved filter shows only what is saved here; the type cards beside it go.
  await page.locator('[data-testid="cm-type"][data-type=""]').click();
  await expect(page.getByTestId('cm-type-card')).toHaveCount(9);
  await page.getByTestId('cm-saved-only').click();
  await expect(page.getByTestId('cm-type-card')).toHaveCount(0);
  await expect(page.getByTestId('cm-card')).toHaveCount(1);
  await page.getByTestId('cm-saved-only').click();

  // Unsave: the save goes; the picture stays on VESNA's board, which is the board's now.
  await card.getByTestId('cm-save').click();
  await expect(modal.getByTestId('cm-unsave')).toBeVisible();
  await modal.getByTestId('cm-unsave').click();
  await expect(modal).toHaveCount(0);
  await expect(card).toHaveAttribute('data-saved', 'false');
  await expect(page.getByTestId('cm-saved-only')).toHaveText('Saved (0)');
  await expect.poll(async () => withOwner(async (sql) => (await sql`select id from component_saves where picture_id = ${pictureId}::uuid`).length)).toBe(0);
  await expect.poll(async () => withOwner(async (sql) => (await sql`select id from moodboard_images where moodboard_id = ${seeded.board}::uuid`).length)).toBe(1);
});
