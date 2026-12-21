/**
 * SIZES & MEASUREMENTS — the tabs, families, the copy, and the analytics.
 *
 * Asserted on a FRESH organisation per test (seedOrg), because empty states and
 * first use are exactly what a warm database hides.
 *
 * Everything is found by identity — `data-character`, `data-family`,
 * `data-performer`, read back from the page after creation — or by a count.
 * Names typed into fields are typed a key at a time, because a field that
 * loses focus on the second keystroke passes any test that types once.
 *
 * The last describe block carries over the claims of the version of this file
 * that `main` gained in ae53d5c (a parsed sample script, measured through the
 * API; the unit switch; denominators on Analytics; the tab bar on Garment
 * specifications), adapted to this branch's tabs. Its Families claim — "not
 * built" — is replaced by the one that is now true: no invented families.
 */
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { SAMPLE_SCRIPT } from '../lib/sample';
import { expectBreakdown, OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/** Characters straight into the roster, as the parser would have left them. */
async function seedCharacters(org: Seeded, cast: readonly [string, number][]): Promise<string[]> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const ids: string[] = [];
    for (const [name, scenes] of cast) {
      const [row] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${name}, ${scenes}, ${scenes})
        returning id`;
      if (row === undefined) throw new Error(`no character row for ${name}`);
      ids.push(row.id);
    }
    return ids;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function measure(org: Seeded, characterId: string, heightCm: number): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${characterId}::uuid, ${heightCm}, 96)`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Create an actor through the Families tab; returns the id the page gives it. */
async function addActor(page: Page, name: string): Promise<string> {
  await page.getByTestId('add-actor').click();
  await page.getByTestId('actor-name-input').pressSequentially(name);
  await expect(page.getByTestId('actor-name-input')).toHaveValue(name);
  await page.getByTestId('create-actor').click();
  const row = page.getByTestId('actor-row').filter({ has: page.getByTestId('actor-name').getByText(name, { exact: true }) });
  await expect(row).toHaveCount(1);
  const id = await row.getAttribute('data-performer');
  if (id === null) throw new Error('the actor row carried no data-performer');
  return id;
}

test.describe('Sizes & Measurements', () => {
  test('opens on Characters, and every tab is its own page', async ({ page, context }) => {
    const org = await seedOrg('sizes-tabs');
    await useSession(context, org);
    await seedCharacters(org, [['VESNA', 9], ['DRAGUTIN MILOSAVLJEVIC', 4]]);

    await page.goto('/scene');
    await expect(page.getByTestId('nav-sizes')).toHaveAttribute('href', '/measurements');

    await page.goto('/measurements');
    // preview36's section head (its pill and its line; the head line names the page, once — the client, 20 December
    // 2026), then its tiles' labels where they say what is counted.
    await expect(page.getByTestId('sizes-head-lead')).toContainText('Production library');
    await expect(page.locator('main#main h1')).toHaveText('Sizes & Measurements');
    await expect(page.getByRole('heading', { name: /^Sizes & Measurements/ })).toHaveCount(1);
    await expect(page.locator('.sizes-tiles dt')).toHaveText(['Total characters', 'Measured', 'Linked actor', 'Saved measurements']);
    const tabs = page.getByTestId('sizes-tab');
    await expect(tabs).toHaveCount(4);
    await expect(page.locator('[data-testid="sizes-tab"][data-tab="characters"]'))
      .toHaveAttribute('aria-current', 'page');

    await page.locator('[data-testid="sizes-tab"][data-tab="families"]').click();
    await expect(page).toHaveURL(/\/measurements\/families$/);
    await expect(page.locator('[data-testid="sizes-tab"][data-tab="families"]'))
      .toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('families-board')).toBeVisible();
  });

  test('a brand-new production house is told what to do, not shown empty charts', async ({ page, context }) => {
    const org = await seedOrg('sizes-fresh');
    await useSession(context, org);

    await page.goto('/measurements/families');
    await expect(page.getByTestId('families-empty')).toBeVisible();
    await expect(page.getByTestId('actors-empty')).toBeVisible();
    await expect(page.getByTestId('families-count')).toHaveText('0');

    await page.goto('/measurements/analytics');
    await expect(page.getByTestId('analytics-empty')).toBeVisible();
    await expect(page.getByTestId('analytics-chart')).toHaveCount(0);
    await page.getByTestId('analytics-scope-saved').click();
    await expect(page.locator('[data-testid="sizes-analytics"][data-phase="ready"]')).toBeVisible();
    await expect(page.getByTestId('analytics-empty')).toBeVisible();
  });

  test('the characters tab counts, filters and exports what it shows', async ({ page, context }) => {
    const org = await seedOrg('sizes-characters');
    await useSession(context, org);
    const [measured, a, b] = await seedCharacters(org, [['VESNA', 9], ['MIRA', 5], ['LUKA', 2]]);
    if (measured === undefined || a === undefined || b === undefined) throw new Error('cast not seeded');
    await measure(org, measured, 172);

    await page.goto('/measurements');
    await expect(page.getByTestId('measured-count')).toHaveText('1 of 3');
    await expect(page.getByTestId('unmeasured-count')).toHaveText('2');

    // Cards are the default view; the filter holds when the table is chosen.
    await page.getByTestId('show-unmeasured').click();
    await expect(page.getByTestId('sizes-card')).toHaveCount(2);
    await expect(page.locator(`[data-testid="sizes-card"][data-character="${measured}"]`)).toHaveCount(0);
    await expect(page.locator(`[data-testid="sizes-card"][data-character="${a}"]`)).toHaveCount(1);

    await page.getByTestId('sizes-view-table').click();
    await expect(page.getByTestId('sizes-row')).toHaveCount(2);
    await expect(page.locator(`[data-testid="sizes-row"][data-character="${b}"]`)).toHaveCount(1);

    // The export is what is on screen: a header and the two unmeasured rows.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('sizes-export').click(),
    ]);
    const file = await download.path();
    const csv = (await readFile(file, 'utf8')).replace(/^﻿/, '');
    const lines = csv.split('\r\n').filter((l) => l !== '');
    expect(lines.length, csv).toBe(3);
    expect(lines[0]).toContain('"Character"');
  });

  test('a family is created, an actor joins it, and the count is the real one', async ({ page, context }) => {
    const org = await seedOrg('sizes-family');
    await useSession(context, org);

    await page.goto('/measurements/families');
    await page.getByTestId('new-family').click();
    await page.getByTestId('family-name-input').pressSequentially('Background pool A');
    await expect(page.getByTestId('family-name-input')).toHaveValue('Background pool A');
    await page.getByTestId('create-family').click();
    const card = page.getByTestId('family-card');
    await expect(card).toHaveCount(1);
    const familyId = await card.getAttribute('data-family');
    if (familyId === null) throw new Error('the family card carried no data-family');
    const family = page.locator(`[data-testid="family-card"][data-family="${familyId}"]`);
    await expect(family.getByTestId('family-count')).toHaveText('0 actors');

    const actorId = await addActor(page, 'Asha Rao');

    await family.getByTestId('family-manage').click();
    await family.getByTestId('family-add-select').selectOption(actorId);
    await family.getByTestId('family-add').click();
    await expect(family.locator(`[data-testid="family-member"][data-performer="${actorId}"]`)).toHaveCount(1);
    await expect(family.getByTestId('family-count')).toHaveText('1 actor');
    await expect(page.getByTestId('families-notice')).toHaveAttribute('data-kind', 'ok');
  });

  test('saved sizes copy onto the character and say where they came from', async ({ page, context }) => {
    const org = await seedOrg('sizes-copy');
    await useSession(context, org);
    const [characterId] = await seedCharacters(org, [['VESNA', 9]]);
    if (characterId === undefined) throw new Error('cast not seeded');

    await page.goto('/measurements/families');
    const actorId = await addActor(page, 'Theo Varga');
    const actor = page.locator(`[data-testid="actor-row"][data-performer="${actorId}"]`);
    await actor.getByTestId('actor-edit-sizes').click();
    await actor.getByTestId('actor-field-heightCm').pressSequentially('181');
    await actor.getByTestId('actor-field-chestCm').pressSequentially('99');
    await actor.getByTestId('actor-sizes-save').click();
    await expect(actor.getByTestId('actor-sizes')).toContainText('181');

    // The actor's saved sizes are on the profile's Measurements tab (the teacher's design, 2 December 2026).
    await page.goto(`/characters/${characterId}/measurements`);
    await expect(page.locator('[data-testid="casting-panel"][data-phase="ready"]')).toBeVisible();
    await expect(page.getByTestId('casting-nobody')).toBeVisible();
    await page.getByTestId('casting-choose').click();
    await page.getByTestId('casting-select').selectOption(actorId);
    await page.getByTestId('casting-link').click();
    await expect(page.getByTestId('casting-actor-name')).toHaveText('Theo Varga');

    // Nothing measured yet, so nothing is replaced and nothing is asked.
    await page.getByTestId('casting-copy').click();
    await expect(page.getByTestId('casting-provenance')).toContainText('Theo Varga');
    await expect(page.getByTestId('field-heightCm')).toHaveValue('181');
    await expect(page.getByTestId('field-chestCm')).toHaveValue('99');

    // A second copy WOULD replace measurements, so it asks first.
    await page.getByTestId('casting-copy').click();
    await expect(page.getByTestId('casting-copy-confirm')).toBeVisible();
    await page.getByTestId('casting-copy-no').click();
    await expect(page.getByTestId('casting-copy-confirm')).toHaveCount(0);
  });

  test('analytics will not chart two values, and charts every one of three', async ({ page, context }) => {
    const org = await seedOrg('sizes-analytics');
    await useSession(context, org);
    const ids = await seedCharacters(org, [['VESNA', 9], ['MIRA', 5], ['LUKA', 3], ['ANKA', 1]]);
    const [first, second, third] = ids;
    if (first === undefined || second === undefined || third === undefined) throw new Error('cast not seeded');
    await measure(org, first, 164);
    await measure(org, second, 178.5);

    await page.goto('/measurements/analytics');
    const height = page.locator('[data-testid="analytics-field"][data-field="heightCm"]');
    await expect(height.getByTestId('analytics-denominator')).toHaveText('2 of 4 characters measured for height');
    await expect(height.getByTestId('analytics-not-enough')).toBeVisible();
    await expect(page.getByTestId('analytics-measured')).toHaveText('2 of 4');

    await measure(org, third, 171);
    await page.reload();
    await expect(height.getByTestId('analytics-chart')).toBeVisible();
    await expect(height.getByTestId('analytics-denominator')).toHaveText('3 of 4 characters measured for height');
    const counts = await height.getByTestId('analytics-band')
      .evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-count') ?? '-1')));
    expect(counts.length, 'no bands were drawn').toBeGreaterThan(0);
    expect(counts.every((c) => c >= 0), `a band had no count: ${counts.join(',')}`).toBe(true);
    expect(counts.reduce((n, c) => n + c, 0)).toBe(3);

    // 171 cm is the only height in 170–175. The bucket opens the Characters tab
    // on exactly the character it counted — by identity, not by name.
    const bucket = height.locator('[data-testid="analytics-band"][data-from="170"]');
    await expect(bucket).toHaveAttribute('data-count', '1');
    await bucket.getByTestId('analytics-bucket-link').click();
    await expect(page).toHaveURL(/\/measurements\?height=170-175&unit=cm$/);
    await expect(page.getByTestId('sizes-height-filter')).toContainText('170–175 cm');
    await expect(page.getByTestId('sizes-card')).toHaveCount(1);
    await expect(page.locator(`[data-testid="sizes-card"][data-character="${third}"]`)).toHaveCount(1);

    // Clearing the band shows the whole cast again.
    await page.getByTestId('sizes-height-filter').click();
    await expect(page.getByTestId('sizes-card')).toHaveCount(4);
  });

  test('removing an actor is confirmed on the page and says what stays', async ({ page, context }) => {
    const org = await seedOrg('sizes-remove');
    await useSession(context, org);
    await page.goto('/measurements/families');
    const actorId = await addActor(page, 'Dev Malhotra');
    const actor = page.locator(`[data-testid="actor-row"][data-performer="${actorId}"]`);

    await actor.getByTestId('actor-delete').click();
    await expect(actor.getByTestId('actor-delete-confirm')).toContainText('Sizes already copied onto characters stay');
    await actor.getByTestId('actor-delete-no').click();
    await expect(actor).toHaveCount(1);

    await actor.getByTestId('actor-delete').click();
    await actor.getByTestId('actor-delete-yes').click();
    await expect(page.locator(`[data-testid="actor-row"][data-performer="${actorId}"]`)).toHaveCount(0);
    await expect(page.getByTestId('actors-count')).toHaveText('0');
  });
});

test.describe('Sizes & Measurements — the claims carried over from main', () => {
  test('a parsed cast: counts carry denominators, and the unit switch converts every length', async ({ page, context }) => {
    const org = await seedOrg('sizes-sample');
    await useSession(context, org);

    await page.goto('/scene?sample=1');
    await expectBreakdown(page);

    const roster = await (await page.request.get('/api/characters')).json() as {
      characters: { id: string }[];
    };
    expect(roster.characters).toHaveLength(SAMPLE_SCRIPT.speakingCharacters);
    // Any two characters do; sorted by id so the choice does not depend on the
    // order the API happened to return them in.
    const [a, b] = roster.characters.map((c) => c.id).sort();
    for (const [id, body] of [
      [a, { heightCm: 172, waistCm: 81, shoeSize: '9' }],
      [b, { heightCm: 165, preferredUnit: 'in' }],
    ] as const) {
      const r = await page.request.put(`/api/characters/${id}/measurements`, { data: body });
      expect(r.ok(), `measuring ${id}`).toBe(true);
    }
    const n = SAMPLE_SCRIPT.speakingCharacters;

    await page.goto('/measurements');
    await expect(page.locator('[data-testid="sizes-tab"][data-tab="characters"]'))
      .toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('cast-count')).toHaveText(String(n));
    await expect(page.getByTestId('measured-count')).toHaveText(`2 of ${n}`);
    await expect(page.getByTestId('sizes-export')).toBeVisible();

    // One unit for the whole table, whatever each character's own unit is.
    await page.getByTestId('sizes-view-table').click();
    await expect(page.getByTestId('sizes-row')).toHaveCount(n);
    await page.getByTestId('sizes-unit-in').click();
    await expect(page.getByTestId('sizes-unit-in')).toHaveAttribute('aria-pressed', 'true');
    const units = page.locator('[data-testid="sizes-table"] .sizes__unit');
    await expect(units.first()).toHaveText('in');
    const shown = await units.allTextContents();
    expect(shown.length, 'no unit cells rendered — the assertion below would be vacuous').toBeGreaterThan(0);
    expect(new Set(shown)).toEqual(new Set(['in']));

    // Families: a new production shows no invented families.
    await page.locator('[data-testid="sizes-tab"][data-tab="families"]').click();
    await expect(page.locator('[data-testid="sizes-tab"][data-tab="families"]'))
      .toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('families-count')).toHaveText('0');
    await expect(page.getByTestId('family-card')).toHaveCount(0);

    // Analytics: the unit chosen on Characters carries over, and every count
    // says of how many — height for both, waist and shoe for one.
    await page.locator('[data-testid="sizes-tab"][data-tab="analytics"]').click();
    await expect(page.locator('[data-testid="sizes-analytics"][data-phase="ready"]')).toBeVisible();
    await expect(page.getByTestId('analytics-unit-in')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('analytics-measured')).toHaveText(`2 of ${n}`);
    await expect(page.locator('[data-testid="analytics-field"][data-field="heightCm"]').getByTestId('analytics-denominator'))
      .toHaveText(`2 of ${n} characters measured for height`);
    await expect(page.locator('[data-testid="analytics-field"][data-field="waistCm"]').getByTestId('analytics-denominator'))
      .toHaveText(`1 of ${n} characters measured for waist`);
    await expect(page.getByTestId('analytics-shoes')).toContainText(`1 of ${n} characters, as written`);
  });

  test('the earlier ?tab= addresses still land on their tabs, and nobody measured is said, not charted', async ({ page, context }) => {
    const org = await seedOrg('sizes-old-links');
    await useSession(context, org);

    await page.goto('/measurements?tab=analytics');
    await expect(page).toHaveURL(/\/measurements\/analytics$/);
    await expect(page.getByTestId('analytics-empty')).toBeVisible();
    await expect(page.getByTestId('analytics-chart')).toHaveCount(0);

    await page.goto('/measurements?tab=families');
    await expect(page).toHaveURL(/\/measurements\/families$/);
    await expect(page.getByTestId('families-board')).toBeVisible();
  });

  test('the Garment specifications page carries the same tab bar', async ({ page, context }) => {
    const org = await seedOrg('sizes-specs-tab');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    await expect(page.locator('[data-testid="sizes-tab"][data-tab="specs"]'))
      .toHaveAttribute('aria-current', 'page');
    await page.locator('[data-testid="sizes-tab"][data-tab="analytics"]').click();
    await expect(page).toHaveURL(/\/measurements\/analytics$/);
  });
});
