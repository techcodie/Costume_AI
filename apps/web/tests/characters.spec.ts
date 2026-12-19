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
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

interface SeededCast {
  characterId: string;
  secondCharacterId: string;
  sceneId: string;
  /** The scene as a costume stores it: `p:<fingerprint>` (0075). */
  sceneKey: string;
}

/**
 * A FINGERPRINT A PARSER COULD ACTUALLY EMIT — the fifth sighting of this
 * fixture shape.
 *
 * This seeded `fp-<orgId>`, which no parse produces: a fingerprint is
 * `sha256(...).slice(0, 32)`. It was harmless while nothing constrained the
 * value, and migration 0075 made it fatal — `costumes.scene_key` is
 * `p:<fingerprint>` with a CHECK pinning 32 hex, so saving a costume against
 * this scene was refused with 23514 and the editor kept `costume-unsaved`.
 *
 * THE CHECK IS RIGHT AND THE FIXTURE WAS WRONG, which is the same conclusion
 * `dc40db3` reached for the measurement-specification fixture, `59e765e` for
 * two web ones, and `8689b19` for `apps/api/test/characters.test.ts`. Fixed by
 * making the fixture realistic, never by loosening the constraint.
 *
 * `slug_fingerprint` beside it is equally synthetic and deliberately left: no
 * derived key is built from it, so it constrains nothing and changing it would
 * be churn. Recorded rather than silently tidied.
 */
function sceneFingerprint(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 32);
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
        ${sceneFingerprint(org.orgId)}, ${`sfp-${org.orgId}`}, 0, 'INT. WAR ROOM - NIGHT',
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
    return {
      characterId, secondCharacterId, sceneId: scene?.id ?? '',
      sceneKey: `p:${sceneFingerprint(org.orgId)}`,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test.describe('the roster', () => {
  test('says to upload a script before any cast exists', async ({ page, context }) => {
    const org = await seedOrg('roster-empty');
    await useSession(context, org);
    await page.goto('/characters');
    await expect(page.getByTestId('empty-roster')).toBeVisible();
    await expect(page.getByTestId('empty-roster')).toContainText(/upload a script/i);
  });

  test('lists the parsed cast, leads first, and links to the detail page', async ({ page, context }) => {
    const org = await seedOrg('roster-cast');
    await useSession(context, org);
    const { characterId, secondCharacterId } = await seedCast(org);

    // The teacher's Characters list: his cards, most scenes first, matched by id.
    await page.goto('/characters');
    await expect(page.getByTestId('pc-characters-count')).toHaveText('2 characters · 1 production');
    const cards = page.getByTestId('pc-character');
    await expect(cards).toHaveCount(2);
    // VIKTORIA (9 scenes) before WADE (3) — the lead is what this screen is for.
    expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-character')))).toEqual([characterId, secondCharacterId]);
    const viktoria = page.locator(`[data-testid="pc-character"][data-character="${characterId}"]`);
    await expect(viktoria.getByTestId('pc-character-figures')).toHaveText('9 scenes · 0 costumes · 0/21 measured');

    await viktoria.click();
    await expect(page).toHaveURL(new RegExp(`/characters/${characterId}$`));
    await expect(page.getByTestId('pc-character-profile').locator('h1')).toHaveText('VIKTORIA');
  });

  test('the sidebar links here and to measurements instead of showing SOON', async ({ page, context }) => {
    const org = await seedOrg('roster-nav');
    await useSession(context, org);
    await page.goto('/scene');

    const characters = page.getByTestId('nav-characters');
    await expect(characters).toHaveAttribute('data-built', 'true');
    await expect(characters).toHaveAttribute('href', '/characters');

    /*
     * THE CHARACTERS TAB, as the approved design opens it. Every Sizes &
     * Measurements page now carries one tab bar, so the specs are a visible
     * click away. This pins WHICH TAB the nav lands on, and the assertion moved
     * with the decision rather than being loosened.
     */
    const sizes = page.getByTestId('nav-sizes');
    await expect(sizes).toHaveAttribute('data-built', 'true');
    await expect(sizes).toHaveAttribute('href', '/measurements');
  });
});

test.describe('measurements', () => {
  /* The measurement sheet lives on the profile's Measurements tab, under the teacher's table (2 December 2026). */
  test('saves, survives reload, and the unit standard converts display only', async ({ page, context }) => {
    const org = await seedOrg('measure');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(`/characters/${characterId}/measurements`);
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
    await page.getByTestId('unit-us').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('36.22');
    await expect(page.getByTestId('unsaved')).toHaveCount(0);

    await page.getByTestId('unit-current').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('92');
  });

  test('a negative value disables Save and shows the problem inline', async ({ page, context }) => {
    const org = await seedOrg('measure-invalid');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(`/characters/${characterId}/measurements`);
    await page.getByTestId('field-waistCm').fill('-5');
    await expect(page.getByTestId('save-measurements')).toBeDisabled();
    await expect(page.locator('.field__problem')).toContainText(/negative/i);
  });

  test('empty stays empty rather than becoming zero', async ({ page, context }) => {
    const org = await seedOrg('measure-empty');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(`/characters/${characterId}/measurements`);
    await page.getByTestId('field-chestCm').fill('90');
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    // waistCm was never touched — it must read back as never-recorded, not "0".
    await expect(page.getByTestId('field-waistCm')).toHaveValue('');

    // The character's own card, by identity; the cards are the tab's default view.
    await page.goto('/measurements');
    const card = page.locator(`[data-testid="sizes-card"][data-character="${characterId}"]`);
    await expect(card).toContainText('VIKTORIA');
    await expect(card).toContainText('90');
  });
  /* The field ids a section renders, read in DOM order once the count is in —
     so an empty section cannot pass by having nothing to compare. */
  async function fieldsIn(page: Page, section: string, count: number): Promise<(string | null)[]> {
    const fields = page.getByTestId(`measure-section-${section}`).locator('[data-testid^="field-"]');
    await expect(fields).toHaveCount(count);
    return fields.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
  }

  async function storedRow(characterId: string): Promise<{ chest: number | null; weight: number | null; unit: string }> {
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await sql<{ chest_cm: string | null; weight_kg: string | null; preferred_unit: string }[]>`
        select chest_cm, weight_kg, preferred_unit
          from character_measurements where character_id = ${characterId}::uuid`;
      if (row === undefined) throw new Error('no measurement row was saved');
      return {
        chest: row.chest_cm === null ? null : Number(row.chest_cm),
        weight: row.weight_kg === null ? null : Number(row.weight_kg),
        unit: row.preferred_unit,
      };
    } finally {
      await sql.end({ timeout: 5 });
    }
  }

  test('the standard selector names its unit, and US / UK / Current change the display only', async ({ page, context }) => {
    const org = await seedOrg('measure-standard');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(`/characters/${characterId}/measurements`);
    const selector = page.getByTestId('unit-standard');
    await expect(selector).toHaveAttribute('data-standard', 'current');
    await expect(selector).toHaveAttribute('data-unit', 'cm');
    await expect(page.getByTestId('unit-current')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('unit-current')).toHaveText('Currentcm');
    await expect(page.getByTestId('unit-us')).toHaveText('USin');
    await expect(page.getByTestId('unit-uk')).toHaveText('UKcm');
    await expect(page.getByTestId('unit-note')).toHaveText('Lengths in centimetres · weight in kg');

    await page.getByTestId('field-chestCm').fill('92');
    await page.getByTestId('field-weightKg').fill('70');
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    expect(await storedRow(characterId)).toEqual({ chest: 92, weight: 70, unit: 'cm' });

    await page.getByTestId('unit-us').click();
    await expect(selector).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('unit-us')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('unit-current')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('unit-note')).toHaveText('Lengths in inches · weight in kg');
    await expect(page.getByTestId('field-chestCm')).toHaveValue('36.22');
    await expect(page.getByTestId('field-weightKg')).toHaveValue('70');
    await expect(page.locator('label[for="chestCm"] .field__suffix')).toHaveText('in');
    await expect(page.locator('label[for="weightKg"] .field__suffix')).toHaveText('kg');
    // Not an edit: nothing to save, and nothing was written.
    await expect(page.getByTestId('unsaved')).toHaveCount(0);
    await expect(page.getByTestId('save-measurements')).toBeDisabled();

    await page.getByTestId('unit-uk').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('92');
    await page.getByTestId('unit-us').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('36.22');
    await page.getByTestId('unit-current').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('92');
    await expect(page.getByTestId('unsaved')).toHaveCount(0);
    expect(await storedRow(characterId)).toEqual({ chest: 92, weight: 70, unit: 'cm' });
  });

  test('a value typed under US is stored in centimetres, and Current then reads in inches', async ({ page, context }) => {
    const org = await seedOrg('measure-standard-us');
    await useSession(context, org);
    const { characterId } = await seedCast(org);

    await page.goto(`/characters/${characterId}/measurements`);
    await page.getByTestId('unit-us').click();
    await page.getByTestId('field-chestCm').fill('40');
    await page.getByTestId('field-weightKg').fill('70');
    await expect(page.getByTestId('unsaved')).toBeVisible();
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    // 40in is 101.6cm, stored as centimetres; the unit is a preference beside it.
    expect(await storedRow(characterId)).toEqual({ chest: 101.6, weight: 70, unit: 'in' });

    await page.reload();
    await expect(page.getByTestId('unit-current')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('unit-current')).toHaveText('Currentin');
    await expect(page.getByTestId('unit-standard')).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('field-chestCm')).toHaveValue('40');
    await page.getByTestId('unit-uk').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('101.6');
    await page.getByTestId('unit-current').click();
    await expect(page.getByTestId('field-chestCm')).toHaveValue('40');

    // Editing still works after switching, and still writes centimetres.
    await page.getByTestId('unit-uk').click();
    await page.getByTestId('field-chestCm').fill('95.5');
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    expect(await storedRow(characterId)).toEqual({ chest: 95.5, weight: 70, unit: 'cm' });
  });

  test('the form reads Basic, Upper body, Lower body, Other — halves side by side on a wide screen', async ({ page, context }) => {
    const org = await seedOrg('measure-sections');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    /* 1920, not 1440: since Prompt 15 the character's hub has its Connected rail
       beside the form, and at 1440 the form is narrower than the 820px the
       halves need — globals.css measures against the form, not the window. */
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto(`/characters/${characterId}/measurements`);

    const titles = page.locator('[data-testid^="measure-section-"] > h3');
    await expect(titles).toHaveText(['Basic', 'Upper body', 'Lower body', 'Other']);

    expect(await fieldsIn(page, 'basic', 3)).toEqual(['field-heightCm', 'field-weightKg', 'field-bodyType']);
    /* 0131 (Update 5, Prompt 14b) added ten numbers, head to toe in the order
       the pack's Appendix I lists them, and the shirt and trouser sizes and
       when and by whom the numbers were taken. */
    expect(await fieldsIn(page, 'upper', 12)).toEqual([
      'field-headCm', 'field-neckCm', 'field-shoulderWidthCm', 'field-chestCm',
      'field-upperBustCm', 'field-underBustCm', 'field-waistCm', 'field-sleeveLengthCm',
      'field-armLengthCm', 'field-bicepCm', 'field-wristCm', 'field-backLengthCm',
    ]);
    expect(await fieldsIn(page, 'lower', 7)).toEqual([
      'field-hipsCm', 'field-thighCm', 'field-kneeCm', 'field-calfCm', 'field-ankleCm',
      'field-inseamCm', 'field-outseamCm',
    ]);
    expect(await fieldsIn(page, 'other', 6)).toEqual([
      'field-shoeSize', 'field-shirtSize', 'field-trouserSize', 'field-measuredOn', 'field-measuredBy', 'field-notes',
    ]);

    // Each section is a named group for a screen reader too.
    await expect(page.getByRole('region', { name: 'Upper body' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Lower body' })).toBeVisible();

    /* All three boxes in ONE read, in one frame: the panels above the form fill
       in from their own reads, and two separate reads either side of one of
       them disagree by however far it pushed the form down. */
    const boxes = await page.evaluate(() => ['.measure__body', '[data-testid="measure-section-upper"]', '[data-testid="measure-section-lower"]']
      .map((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r === undefined ? null : { x: r.x, y: r.y, width: r.width }; }));
    const [form, upper, lower] = boxes;
    if (form == null || upper == null || lower == null) throw new Error('the form is not laid out');
    // The premise first: the form is wide enough for the halves to sit side by side.
    expect(form.width, 'the form is wider than the 820px the halves need').toBeGreaterThan(820);
    expect(lower.x).toBeGreaterThan(upper.x + upper.width - 1);
    expect(Math.abs(lower.y - upper.y)).toBeLessThan(2);
  });

  test('at a phone-sized content width the sections stack, and nothing leaves the form', async ({ page, context }) => {
    const org = await seedOrg('measure-narrow');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    /* 640 leaves the page about 360px beside the sidebar — a phone's width
       of FORM. The sidebar itself does not collapse at any width yet, so a
       390px window leaves the page ~120px and the whole app scrolls sideways
       there; that is the app shell, not this form, and this test does not
       claim otherwise. What it claims is that the form fits what it is given. */
    await page.setViewportSize({ width: 640, height: 1000 });
    await page.goto(`/characters/${characterId}/measurements`);
    await expect(page.getByTestId('measurements-form')).toBeVisible();
    await expect(page.getByTestId('field-inseamCm')).toBeVisible();

    const upper = await page.getByTestId('measure-section-upper').boundingBox();
    const lower = await page.getByTestId('measure-section-lower').boundingBox();
    if (upper === null || lower === null) throw new Error('sections not laid out');
    expect(lower.y).toBeGreaterThanOrEqual(upper.y + upper.height - 1);

    const escaped = await page.getByTestId('measurements-form').evaluate((form) => {
      const f = form.getBoundingClientRect();
      const all = [...form.querySelectorAll('*')];
      return {
        checked: all.length,
        outside: all.filter((el) => {
          const b = el.getBoundingClientRect();
          return b.right > f.right + 1 || b.left < f.left - 1;
        }).map((el) => el.getAttribute('data-testid') ?? el.className),
      };
    });
    expect(escaped.checked).toBeGreaterThan(50);
    expect(escaped.outside).toEqual([]);

    // Still usable at this width: a switch and an edit.
    await page.getByTestId('unit-us').click();
    await page.getByTestId('field-inseamCm').fill('32');
    await expect(page.getByTestId('save-measurements')).toBeEnabled();
  });
});

test.describe('costumes', () => {
  async function openEditor(page: Page, characterId: string): Promise<void> {
    await page.goto(`/characters/${characterId}`);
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
    // Deletes ask first now, naming what is lost (ConfirmAction); confirmed here.
    await page.getByTestId('delete-costume-confirm').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);
  });

  test('the scene picker only offers scenes this character appears in', async ({ page, context }) => {
    const org = await seedOrg('costume-scene');
    await useSession(context, org);
    const { characterId, sceneKey } = await seedCast(org);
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
    await page.getByTestId('costume-scene').selectOption(sceneKey);
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);

    /*
     * ── THE SECOND SAVE IS THE ONE THAT FAILED ──
     *
     * A costume reads back with its scene as the stored KEY, and the field
     * used to be valued on the row uuid. So after the first save the field
     * showed "No specific scene", and every later save sent the key back to a
     * route that took only a uuid: rename a linked costume, get a 400, every
     * time. Saving once — all this test used to do — could never see it.
     *
     * The rename types more than one character (CLAUDE.md, the third shape),
     * and `costume-unsaved` reaching 0 is what proves the save landed: a
     * refused save leaves the draft dirty and the marker on screen.
     */
    await expect(page.getByTestId('costume-scene')).toHaveValue(sceneKey);
    await page.getByTestId('costume-name').fill('');
    await page.getByTestId('costume-name').pressSequentially('Court coat');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
    await expect(page.getByTestId('editor-error')).toHaveCount(0);

    /* Duplicating is the other write path that carried the stored key. */
    await page.getByTestId('duplicate-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(2);
    await expect(page.getByTestId('editor-error')).toHaveCount(0);

    /* Read back from the server: both looks, each still on the scene. */
    const stored = await page.evaluate(async (id) => {
      const r = await fetch(`/api/characters/${id}/costumes`);
      const body = await r.json() as { costumes?: { name: string; sceneId: string | null }[] };
      return (body.costumes ?? []).map((c) => `${c.name} -> ${c.sceneId ?? 'none'}`).sort();
    }, characterId);
    expect(stored).toEqual([`Court coat (copy) -> ${sceneKey}`, `Court coat -> ${sceneKey}`]);
  });

  /**
   * ── A COSTUME THAT CARRIES A DESIGN IS STILL A COSTUME ──
   *
   * `sourceKey` is DERIVED server-side and RETURNED on every read, and the
   * costume route refuses any request that carries one — correctly, because
   * the key is built from the caller's organisation and is not a client's to
   * name. The editor, meanwhile, loads a costume and PATCHes the config it
   * read straight back.
   *
   * For a costume that has been through the Embroidery Studio those two facts
   * collide, and there is no request the editor can make that works:
   *
   *   send the config as read  ->  400, "sourceKey no longer accepted"
   *   omit the embroidery      ->  config is replaced wholesale, design gone
   *
   * So renaming a costume, recolouring it, or duplicating it fails from the
   * moment a design is saved onto it — the one costume in the demo that has
   * been all the way through the workflow is the one that can no longer be
   * edited. This asserts the whole round trip: the edit lands, AND the design
   * is still on it afterwards.
   */
  test('a costume carrying an embroidery design can still be renamed, and keeps the design', async ({ page, context }) => {
    const org = await seedOrg('costume-embroidery-edit');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    /* Seeded through the real API, by the same shape the studio writes: the
       client sends a digest, the server derives the key from it. */
    const digest = 'a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f801';
    const costumeId = await page.evaluate(async ({ id, sha }) => {
      const made = await fetch(`/api/characters/${id}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Field jacket',
          config: {
            embroidery: { sourceSha256: sha, sourceName: 'crest.png', style: 'puff' },
          },
        }),
      });
      const body = await made.json() as { id?: string };
      return body.id ?? null;
    }, { id: characterId, sha: digest });
    expect(costumeId, 'could not seed a costume carrying a design').toBeTruthy();

    async function designOn(id: string): Promise<Record<string, unknown> | null> {
      return page.evaluate(async (costume) => {
        const r = await fetch(`/api/costumes/${costume}`);
        const body = await r.json() as {
          config?: { embroidery?: Record<string, unknown> | null };
        };
        return body.config?.embroidery ?? null;
      }, id);
    }

    /* The design really is on it before the edit — otherwise the assertion
       after the edit would be satisfied by a costume that never had one. */
    const before = await designOn(costumeId ?? '');
    expect(before, 'the seed did not attach a design').not.toBeNull();
    expect(before?.['sourceKey'], 'the server did not derive an artwork key').toBeTruthy();

    await page.reload();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);

    /* The specification says the design is on it, in the studio's own words —
       a costume that has been through the workflow used to look identical to
       one that never had. */
    const summary = page.getByTestId('preview-embroidery');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('crest.png');
    await expect(summary).toContainText('3D Puff');
    await expect(summary).toContainText('Left chest');

    await page.getByTestId('costume-name').fill('Field jacket, weathered');
    await page.getByTestId('save-costume').click();

    /* The save lands: nothing refused, nothing left pending. */
    await expect(page.getByTestId('editor-error')).toHaveCount(0);
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('costume-item')).toContainText('Field jacket, weathered');

    /* And the design survived the edit, key and settings both. */
    const after = await designOn(costumeId ?? '');
    expect(after, 'editing the costume destroyed its embroidery').not.toBeNull();
    expect(after?.['style']).toBe('puff');
    expect(after?.['sourceName']).toBe('crest.png');
    expect(after?.['sourceKey'], 'the artwork key did not survive the edit')
      .toBe(before?.['sourceKey']);

    /*
     * DUPLICATING IS THE OTHER WRITE PATH, and it carries the config too —
     * "duplicate as variation" is a POST with the source costume's config in
     * the body, so it was refused for exactly the same reason. A variation of
     * a look keeps the look's design, and the artwork is content-addressed, so
     * both rows name one stored file rather than a copy of it.
     */
    await page.getByTestId('duplicate-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(2);
    await expect(page.getByTestId('editor-error')).toHaveCount(0);
    await expect(page.getByTestId('preview-embroidery')).toContainText('crest.png');

    const both = await page.evaluate(async (id) => {
      const r = await fetch(`/api/characters/${id}/costumes`);
      const body = await r.json() as {
        costumes: { name: string; config?: { embroidery?: { sourceKey?: string } | null } }[];
      };
      return body.costumes.map((c) => ({
        name: c.name, key: c.config?.embroidery?.sourceKey ?? null,
      }));
    }, characterId);
    expect(both, 'the duplicate did not reach the server').toHaveLength(2);
    /* Matched by identity, not by row order: the copy is the one the editor
       named, and the list's order is not this test's to assume. */
    const copy = both.find((c) => c.name.includes('(copy)'));
    expect(copy, 'no duplicated row came back').toBeDefined();
    expect(copy?.key, 'the duplicate lost the design').toBe(before?.['sourceKey']);
  });

  /**
   * ══ A REFUSAL IS EXPLAINED, NOT QUOTED ══
   *
   * The editor put the API's own `error` string on the panel. That string is
   * written for whoever holds the request and it names request shapes —
   * `config.embroidery.sourceKey no longer accepted` is the one that actually
   * reached a screen during this work. A costume supervisor reading it learns
   * nothing they can act on and learns the name of a field they should never
   * have to know exists.
   *
   * The 400 here is forced by intercepting the route rather than by
   * constructing a costume the server hates, so the test says what it means:
   * given a refusal, what does the person see?
   */
  test('a refused save explains itself without quoting the server', async ({ page, context }) => {
    const org = await seedOrg('costume-error-copy');
    await useSession(context, org);
    const { characterId } = await seedCast(org);
    await openEditor(page, characterId);

    await page.getByTestId('new-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);
    await page.getByTestId('costume-name').fill('Field jacket');

    await page.route('**/api/costumes/*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'config.embroidery.sourceKey no longer accepted',
          detail: 'Send config.embroidery.sourceSha256 instead. The storage key is derived '
            + 'from your organisation and this costume\'s project; it is not yours to name.',
        }),
      });
    });

    await page.getByTestId('save-costume').click();
    const panel = page.getByTestId('editor-error');
    await expect(panel).toBeVisible();

    /* It says something a person can act on. */
    await expect(panel).toContainText('out of date');
    await expect(panel).toContainText('Reload');

    /* And none of the server's own vocabulary reaches the screen — not from
       this panel and not from anywhere else on the page. */
    const visible = await page.locator('body').innerText();
    for (const leak of [
      'sourceKey', 'sourceSha256', 'config.embroidery', 'storage key',
      'organisation and this costume', '{', '}',
    ]) {
      expect(visible, `the page is showing "${leak}"`).not.toContain(leak);
    }

    /* The application is still usable and the work is still there: the name
       the user typed survived the refusal. */
    await expect(page.getByTestId('costume-name')).toHaveValue('Field jacket');
    await expect(page.getByTestId('save-costume')).toBeEnabled();

    /* AND A SUCCESS STILL SUCCEEDS. An error path that swallowed the good
       one would pass every assertion above. */
    await page.unroute('**/api/costumes/*');
    await page.getByTestId('costume-name').fill('Field jacket, weathered');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('editor-error')).toHaveCount(0);
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('costume-item')).toContainText('Field jacket, weathered');
  });
});

/**
 * THE CHARACTER'S REFERENCES, ON THE LOOK BEING BUILT.
 *
 * A designer fills in a look from a picture, and the picture was two routes
 * away on /moodboards. The panel reads the character's boards; it holds no
 * images of its own, which is the distinction this product keeps between a
 * human upload and a generated render.
 */
test.describe('reference images beside the costume editor', () => {
  test('with no boards it says so, and does not imply the read failed',
    async ({ page, context }) => {
      const org = await seedOrg('refs-empty');
      await useSession(context, org);
      const { characterId } = await seedCast(org);

      await page.goto(`/characters/${characterId}`);
      await expect(page.getByTestId('costume-references')).toBeVisible();
      await expect(page.getByTestId('refs-empty')).toBeVisible();
      /* THE TWO MUST NOT LOOK ALIKE. An empty board list and a board list that
         could not be read send a designer to different places, and only one of
         them is their problem to fix. */
      await expect(page.getByTestId('refs-failed')).toHaveCount(0);
      await expect(page.getByTestId('refs-grid')).toHaveCount(0);
    });

  test('a failed read says the read failed, and never that there are no references',
    async ({ page, context }) => {
      const org = await seedOrg('refs-failed');
      await useSession(context, org);
      const { characterId } = await seedCast(org);

      await page.route('**/api/moodboards', (route) => route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'the boards could not be read' }),
      }));

      await page.goto(`/characters/${characterId}`);
      const failed = page.getByTestId('refs-failed');
      await expect(failed).toBeVisible();
      await expect(failed).toContainText('not a statement about');
      /* The empty state is the thing that must NOT appear: "no references yet"
         while the request is failing is the page stating, as fact, that the
         designer has gathered nothing. */
      await expect(page.getByTestId('refs-empty')).toHaveCount(0);
    });

  test('it does not claim the references belong to the look on screen',
    async ({ page, context }) => {
      const org = await seedOrg('refs-claim');
      await useSession(context, org);
      const { characterId } = await seedCast(org);

      await page.goto(`/characters/${characterId}`);
      /* Nothing here is attached to a costume, and the panel has to say so
         rather than letting its position next to the editor imply it. */
      await expect(page.getByTestId('costume-references')).toContainText('REFERENCE');
      await expect(page.getByTestId('costume-references'))
        .not.toContainText('attached to this look');
    });
});
