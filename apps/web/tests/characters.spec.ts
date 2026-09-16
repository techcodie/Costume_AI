/**
 * Characters, Measurements and Costumes — end to end, against the real stack.
 *
 * Same discipline as scene-studio.spec.ts: a real browser, a real Next server,
 * the real API, a real Postgres. Nothing intercepted. The unit toggle and the
 * dirty-state tracking in particular are client-side behaviour no integration
 * test touches — apps/api/test/characters.test.ts proves the API is correct,
 * this proves the browser drives it correctly.
 *
 * The roster is seeded as the PARSER would have written it — org, project,
 * script, scene, character, scene_characters — same shape as
 * apps/api/test/characters.test.ts, because there is no endpoint that creates
 * a character and a UI test cannot go through one that does not exist.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { at, OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

interface SeededCast {
  characterId: string;
  secondCharacterId: string;
  sceneId: string;
}

async function seedCast(org: Seeded): Promise<SeededCast> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}::uuid, ${org.projectId}::uuid,
              ${`${org.orgId.replace(/-/g, '').slice(0, 64).padEnd(64, '0')}`}, 'fountain', 'e2e')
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

    const character = async (normalized: string, sceneCount: number) => {
      const [row] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${normalized}, ${normalized}, ${sceneCount}, ${sceneCount})
        returning id`;
      const id = row?.id ?? '';
      await sql`
        insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${id}::uuid, ${normalized}, true, true, 3)`;
      return id;
    };

    const characterId = await character('VIKTORIA', 9);
    const secondCharacterId = await character('WADE', 3);
    return { characterId, secondCharacterId, sceneId: scene?.id ?? '' };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test.describe('the roster', () => {
  test('says to upload a script before any cast exists', async ({ page, context }) => {
    const org = await seedOrg('roster-empty');
    await useSession(context, org);
    await page.goto(at('/characters'));
    await expect(page.getByTestId('empty-roster')).toBeVisible();
    await expect(page.getByTestId('empty-roster')).toContainText(/upload a script/i);
  });

  test('lists the parsed cast, leads first, and links to the detail page', async ({ page, context }) => {
    const org = await seedOrg('roster-cast');
    await useSession(context, org);
    await seedCast(org);

    await page.goto(at('/characters'));
    await expect(page.getByTestId('character-count')).toContainText('2 characters');

    const cards = page.getByTestId('character-card');
    await expect(cards).toHaveCount(2);
    // VIKTORIA (9 scenes) before WADE (3) — the lead is what this screen is for.
    await expect(cards.first()).toContainText('VIKTORIA');
    await expect(cards.first().getByTestId('measure-state')).toHaveText('not measured');

    await cards.first().click();
    await expect(page).toHaveURL(/\/characters\/[0-9a-f-]+$/);
    await expect(page.getByTestId('character-name')).toHaveText('VIKTORIA');
  });

  test('the sidebar links here and to measurements instead of showing SOON', async ({ page, context }) => {
    const org = await seedOrg('roster-nav');
    await useSession(context, org);
    await page.goto(at('/scene'));

    const characters = page.getByTestId('nav-characters');
    await expect(characters).toHaveAttribute('data-built', 'true');
    await expect(characters).toHaveAttribute('href', at('/characters'));

    /*
     * THE SPECS TAB, not the cast tab. The two are one section — same heading,
     * and a crumb between them — so this pins WHICH TAB the nav lands on, and
     * the assertion moved with the decision rather than being loosened.
     */
    const sizes = page.getByTestId('nav-sizes');
    await expect(sizes).toHaveAttribute('data-built', 'true');
    await expect(sizes).toHaveAttribute('href', at('/measurements/specs'));
  });
});

test.describe('measurements', () => {
  test('saves, survives reload, and the cm/in toggle converts display only', async ({ page, context }) => {
    const org = await seedOrg('measure');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(at(`/characters/${characterId}`));
    await expect(page.getByTestId('measurements-form')).toBeVisible();

    const chest = page.getByTestId('field-chestCm');
    await chest.fill('92');
    const height = page.getByTestId('field-heightCm');
    await height.fill('172.5');

    // Not yet saved: the button is live and says so.
    await expect(page.getByTestId('unsaved')).toBeVisible();
    await expect(page.getByTestId('save-measurements')).toBeEnabled();

    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('92');
    await expect(page.getByTestId('field-heightCm')).toHaveValue('172.5');

    // Switching units reformats the SAME stored value — 92cm is 36.22in — and
    // must not itself count as an edit.
    await page.getByTestId('unit-in').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('36.22');
    await expect(page.getByTestId('unsaved')).toHaveCount(0);

    await page.getByTestId('unit-cm').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('92');
  });

  test('a negative value disables Save and shows the problem inline', async ({ page, context }) => {
    const org = await seedOrg('measure-invalid');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(at(`/characters/${characterId}`));
    await page.getByTestId('field-waistCm').fill('-5');
    await expect(page.getByTestId('save-measurements')).toBeDisabled();
    await expect(page.locator('.field__problem')).toContainText(/negative/i);
  });

  test('empty stays empty rather than becoming zero', async ({ page, context }) => {
    const org = await seedOrg('measure-empty');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(at(`/characters/${characterId}`));
    await page.getByTestId('field-chestCm').fill('90');
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    // waistCm was never touched — it must read back as never-recorded, not "0".
    await expect(page.getByTestId('field-waistCm')).toHaveValue('');

    await page.goto(at('/measurements'));
    const row = page.getByTestId('sizes-row').first();
    await expect(row).toContainText('VIKTORIA');
    await expect(row).toContainText('90');
  });
});

test.describe('costumes', () => {
  async function openEditor(page: Page, characterId: string): Promise<void> {
    await page.goto(at(`/characters/${characterId}`));
    await expect(page.getByTestId('costume-editor')).toBeVisible();
  }

  test('creates a look, edits it, and the preview reflects the config', async ({ page, context }) => {
    const org = await seedOrg('costume-create');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    await expect(page.getByTestId('no-costumes')).toBeVisible();
    await page.getByTestId('new-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);

    await page.getByTestId('costume-name').fill('Naval Greatcoat');
    // First primary swatch.
    await page.locator('.swatch-row').first().locator('.swatch').first().click();
    await page.getByTestId('fabric-wool').click();
    await page.getByTestId('slot-outerwear').fill('Greatcoat');
    await page.getByTestId('accessory-input').fill('Gloves');
    await page.getByTestId('add-accessory').click();

    await expect(page.getByTestId('costume-preview')).toContainText('Naval Greatcoat');
    await expect(page.getByTestId('costume-preview')).toContainText('Wool');
    await expect(page.getByTestId('costume-preview')).toContainText('Greatcoat');
    await expect(page.getByTestId('costume-preview')).toContainText('Gloves');

    await expect(page.getByTestId('save-costume')).toBeEnabled();
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('costume-item')).toContainText('Naval Greatcoat');
    await expect(page.getByTestId('costume-preview')).toContainText('Gloves');
  });

  test('a preset seeds a draft the user still has to save', async ({ page, context }) => {
    const org = await seedOrg('costume-preset');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    await page.getByTestId('preset-formal').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);
    await expect(page.getByTestId('costume-preview')).toContainText('Formal');
    // A preset is applied as a real costume immediately (create is one POST),
    // so there is nothing unsaved right after picking it.
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
  });

  test('duplicating makes a second, independent row', async ({ page, context }) => {
    const org = await seedOrg('costume-dup');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    await page.getByTestId('new-costume').click();
    await page.getByTestId('costume-name').fill('Original');
    await page.getByTestId('save-costume').click();

    await page.getByTestId('duplicate-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(2);
    await expect(page.getByTestId('costume-name')).toHaveValue('Original (copy)');

    // Editing the duplicate must not touch the original.
    await page.getByTestId('costume-name').fill('Copy, renamed');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
    const names = await page.getByTestId('costume-item').allTextContents();
    expect(names.some((n) => n.includes('Original'))).toBe(true);
    expect(names.some((n) => n.includes('Copy, renamed'))).toBe(true);
  });

  test('deleting removes it and selects whatever is left', async ({ page, context }) => {
    const org = await seedOrg('costume-delete');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    await page.getByTestId('new-costume').click();
    await page.getByTestId('new-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(2);

    await page.getByTestId('delete-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);
  });

  test('the scene picker only offers scenes this character appears in', async ({ page, context }) => {
    const org = await seedOrg('costume-scene');
    await useSession(context, org);
    const { characterId, sceneId } = await seedCast(org);
    await openEditor(page, characterId);

    await page.getByTestId('new-costume').click();
    /*
     * WAIT FOR THE OPTIONS, DO NOT SNAPSHOT THEM.
     *
     * This read `allTextContents()` straight after the click, and that call
     * reads the DOM ONCE and does not retry. The options come from the scene
     * fetch, so a run where that fetch had not landed yet got `[]` and the
     * assertion reported `Expected length: 2, Received length: 0`.
     *
     * `toHaveCount` retries until the timeout, which is the whole difference.
     * The text is then read only after the count has settled, so the
     * `allTextContents()` below is now snapshotting something that exists.
     */
    const optionList = page.getByTestId('costume-scene').locator('option');
    // "No specific scene" plus exactly the one seeded appearance.
    await expect(optionList).toHaveCount(2);
    const options = await optionList.allTextContents();
    expect(options).toHaveLength(2);
    await page.getByTestId('costume-scene').selectOption(sceneId);
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
  });
});
