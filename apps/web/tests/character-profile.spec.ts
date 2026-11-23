/**
 * CHARACTERS (prototype parity, Prompt 8): the library cards, toolbar and
 * gender counts, and the six-tab profile — identity, measurements, moodboard,
 * hair & makeup, palettes, co-stars — around today's page.
 *
 * Each test seeds its own org; rows are addressed by id; text fields are typed
 * with more than one character.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

async function cast(org: Seeded): Promise<{ vesna: string; dragutin: string }> {
  return withSql(async (sql) => {
    const [v] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'VESNA') returning id`;
    const [d] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'DRAGUTIN', 'DRAGUTIN') returning id`;
    await sql`insert into character_profiles (character_id, org_id, gender, role_note, tags, updated_by)
      values (${v?.id ?? ''}, ${org.orgId}, 'female', 'Lead — the widow', ${sql.array(['lead', 'period'])}, ${org.userId}::uuid)`;
    return { vesna: v?.id ?? '', dragutin: d?.id ?? '' };
  });
}

test.describe('the library', () => {
  test('cards carry the recorded gender and tags; chips count Not recorded; search reads tags; the roster view is remembered', async ({ page, context }) => {
    const org = await signedIn(page, context, 'cp-lib');
    const { vesna, dragutin } = await cast(org);
    await page.goto('/characters');
    await expect(page.getByTestId('character-count')).toContainText('2 characters');
    await expect(page.getByTestId('character-card')).toHaveCount(2);
    const v = page.locator(`[data-testid="character-card"][data-character="${vesna}"]`);
    await expect(v).toContainText('Female');
    await expect(v).toContainText('Lead — the widow');
    await expect(v).toContainText('period');
    await expect(page.locator(`[data-testid="character-card"][data-character="${dragutin}"]`)).not.toContainText('Female');
    // preview36's tile: the gender mark on the picture, only where a gender is recorded.
    await expect(v.locator('.cprof__card-gender.is-female')).toHaveCount(1);
    await expect(page.locator(`[data-testid="character-card"][data-character="${dragutin}"] .cprof__card-gender`)).toHaveCount(0);
    // preview36's dashed "Add New Character" tile closes the grid, and says where characters come from.
    await page.getByTestId('characters-add-tile').click();
    await expect(page.getByTestId('characters-new-dialog')).toContainText('Revise the script in Scene Studio');
    await page.getByTestId('characters-new-dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('characters-new-dialog')).toHaveCount(0);
    await expect(page.getByTestId('characters-gender-female')).toContainText('1');
    await expect(page.getByTestId('characters-gender-none')).toContainText('1');
    await page.getByTestId('characters-gender-none').click();
    await expect(page.getByTestId('character-card')).toHaveCount(1);
    await page.getByTestId('characters-gender-all').click();
    await page.getByTestId('characters-search').fill('period');
    await expect(page.getByTestId('character-card')).toHaveCount(1);
    await page.getByTestId('characters-search').fill('');

    await page.getByTestId('characters-view-roster').click();
    await expect(page.locator('.roster-card')).toHaveCount(2);
    await page.reload();
    await expect(page.getByTestId('characters-view-roster')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.roster-card')).toHaveCount(2);

    await page.getByTestId('characters-new').click();
    await expect(page.getByTestId('characters-new-dialog')).toContainText('Revise the script in Scene Studio');
  });
});

test.describe('the profile', () => {
  test('every tab is a URL under one hero; Overview keeps today’s page', async ({ page, context }) => {
    const org = await signedIn(page, context, 'cp-tabs');
    const { vesna } = await cast(org);
    await page.goto(`/characters/${vesna}`);
    await expect(page.getByTestId('character-name')).toHaveText('VESNA');
    await expect(page.getByTestId('profile-gender')).toHaveText('Female');
    await expect(page.getByTestId('profile-measured')).toHaveText('—');
    for (const [tab, ready] of [['identity', 'profile-form'], ['measurements', 'profile-hero'], ['moodboard', 'character-moodboard'],
      ['hair-makeup', 'hair-makeup'], ['palettes', 'palettes'], ['co-stars', 'co-stars']] as const) {
      await page.getByTestId(`profile-tab-${tab}`).click();
      await expect(page).toHaveURL(new RegExp(`/characters/${vesna}/${tab}$`));
      await expect(page.getByTestId(`profile-tab-${tab}`)).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId(ready)).toBeVisible();
    }
  });

  test('identity: Save profile appears only when something changed, and saves', async ({ page, context }) => {
    const org = await signedIn(page, context, 'cp-identity');
    const { dragutin } = await cast(org);
    await page.goto(`/characters/${dragutin}/identity`);
    await expect(page.getByTestId('profile-form')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('profile-save')).toHaveCount(0);
    await page.getByTestId('profile-field-age').fill('50s');
    await page.getByTestId('profile-field-gender').selectOption('male');
    await page.getByTestId('profile-field-role').fill('The magistrate');
    await page.getByTestId('profile-save').click();
    await expect(page.getByTestId('profile-save')).toHaveCount(0);
    await expect(page.getByTestId('profile-gender')).toHaveText('Male');
    await expect(page.getByTestId('profile-age')).toHaveText('50s');
    const [row] = await withSql((sql) => sql<{ gender: string; age_text: string; role_note: string }[]>`
      select gender, age_text, role_note from character_profiles where character_id = ${dragutin}`);
    expect(row).toEqual({ gender: 'male', age_text: '50s', role_note: 'The magistrate' });
  });

  test('palettes: a palette of two colours from the hex field, then edited', async ({ page, context }) => {
    const org = await signedIn(page, context, 'cp-palettes');
    const { vesna } = await cast(org);
    await page.goto(`/characters/${vesna}/palettes`);
    await expect(page.getByTestId('palettes-empty')).toBeVisible();
    await page.getByTestId('palette-new').click();
    await page.getByTestId('palette-name').fill('Widow’s blacks');
    await page.getByTestId('palette-kind').selectOption('film');
    await page.getByTestId('palette-hex').fill('#1a1a1a');
    await page.getByTestId('palette-add-swatch').click();
    await page.getByTestId('palette-hex').fill('#6B2D2A');
    await page.getByTestId('palette-add-swatch').click();
    await page.getByTestId('palette-save').click();
    const card = page.getByTestId('palette');
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('palette-swatch')).toHaveCount(2);
    const id = await card.getAttribute('data-palette');
    await page.getByTestId(`palette-edit-${id}`).click();
    await page.getByTestId('palette-name').fill('Mourning');
    await page.getByTestId('palette-save').click();
    await expect(card).toContainText('Mourning');
    const swatches = await withSql((sql) => sql<{ hex: string }[]>`select hex from palette_swatches where palette_id = ${id ?? ''} order by sort`);
    expect(swatches.map((s) => s.hex)).toEqual(['#1a1a1a', '#6b2d2a']);
  });

  /* The AI control was "Generate with AI — not connected yet"; it is the working generator now
     (character-looks-hair-pairing.spec.ts drives it end to end). */
  test('hair & makeup: one chosen hairstyle; the AI hairstyle generator is there to use', async ({ page, context }) => {
    const org = await signedIn(page, context, 'cp-hair');
    const { vesna } = await cast(org);
    await page.goto(`/characters/${vesna}/hair-makeup`);
    await expect(page.getByTestId('hm-generator')).toHaveAccessibleName('AI hairstyle generator');
    await expect(page.getByTestId('hm-generate')).toBeEnabled();
    for (const title of ['Low chignon', 'Finger waves']) {
      await page.getByTestId('hm-title-hair').fill(title);
      await page.getByTestId('hm-file-hair').setInputFiles({ name: 'h.png', mimeType: 'image/png', buffer: PNG });
      await expect(page.locator('[data-testid="hm-hair"] [data-testid="hm-item"]').filter({ hasText: title })).toHaveCount(1);
    }
    const items = page.locator('[data-testid="hm-hair"] [data-testid="hm-item"]');
    const first = await items.filter({ hasText: 'Low chignon' }).getAttribute('data-item');
    const second = await items.filter({ hasText: 'Finger waves' }).getAttribute('data-item');
    await page.getByTestId(`hm-choose-${first}`).click();
    await expect(page.locator(`[data-item="${first}"]`)).toHaveAttribute('data-chosen', 'true');
    await page.getByTestId(`hm-choose-${second}`).click();
    await expect(page.locator(`[data-item="${second}"]`)).toHaveAttribute('data-chosen', 'true');
    await expect(page.locator(`[data-item="${first}"]`)).toHaveAttribute('data-chosen', 'false');
    const [n] = await withSql((sql) => sql<{ n: string }[]>`select count(*)::text as n from library_items where character_id = ${vesna} and chosen`);
    expect(n?.n).toBe('1');
  });
});

test('at 390px nothing scrolls sideways on the library and a profile tab', async ({ page, context }) => {
  const org = await signedIn(page, context, 'cp-390');
  const { vesna } = await cast(org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, ready] of [['/characters', 'character-library'], [`/characters/${vesna}/identity`, 'profile-form'], [`/characters/${vesna}/palettes`, 'palettes']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
