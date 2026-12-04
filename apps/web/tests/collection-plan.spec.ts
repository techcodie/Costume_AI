/**
 * PLAN A COLLECTION FOR A MOVIE (the teacher's 4 December My Space page,
 * 0160): the main journey, every write read back from the database, every
 * figure the API's. Text is typed key by key (more than one character), so a
 * field that lost focus on its first keystroke would fail here.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { cutOffAtRight } from './cut-off';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Press "Add a look" and take the new look's id from the server's answer: a row by identity, never by position. */
async function addLook(page: Page): Promise<string> {
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/collection-plan/') && r.url().endsWith('/looks')),
    page.getByTestId('pcol-add').click(),
  ]);
  expect(answer.status()).toBe(201);
  return ((await answer.json()) as { look: { id: string } }).look.id;
}

test('plan a collection: budget, looks, totals from the rows, the download, and it all stays', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('collection-plan');
  await useSession(context, org);
  const ids = await withOwner(async (sql) => {
    const ch = async (name: string, scenes: number) => (await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}::uuid, ${name}, ${name}, ${scenes}, ${scenes}) returning id`)[0]?.id ?? '';
    return { vesna: await ch('VESNA', 12), drag: await ch('DRAGUTIN MILOSAVLJEVIC', 4) };
  });
  const row = async () => withOwner(async (sql) => sql<{ budget_minor: string | null; notes: string | null }[]>`
    select budget_minor, notes from collection_plans where project_id = ${org.projectId}::uuid`);
  const looks = async () => withOwner(async (sql) => sql<{ id: string; character_id: string | null; description: string | null; garments: number; cost_minor: string; status: string }[]>`
    select id, character_id, description, garments, cost_minor, status from collection_looks where project_id = ${org.projectId}::uuid order by position`);

  await page.goto('/collection-plan');
  await pageReady(page);
  // Nothing typed yet: his empty state, and no budget means "—", never his "₹0 budget left".
  await expect(page.getByTestId('pcol-empty')).toBeVisible();
  await expect(page.getByTestId('pcol-looks')).toHaveText('0');
  await expect(page.getByTestId('pcol-left')).toHaveText('—');
  await expect(page.getByTestId('pcol-totals')).toContainText('no budget set');

  // The budget, typed in rupees, kept in paise.
  await page.getByTestId('pcol-budget').pressSequentially('1800000', { delay: 15 });
  await page.getByTestId('pcol-budget').blur();
  await expect(page.getByTestId('pcol-status')).toHaveText('The budget saved.');
  await expect(page.getByTestId('pcol-left')).toHaveText('₹18,00,000');
  expect((await row())[0]?.budget_minor).toBe('180000000');

  // A look: his new row starts with the production's lead; every field typed, then left.
  const firstId = await addLook(page);
  const first = page.locator(`[data-look="${firstId}"]`);
  await expect(page.getByTestId('pcol-look')).toHaveCount(1);
  await expect(first.locator('[data-k="character"]')).toHaveValue(ids.vesna);
  await first.locator('[data-k="scene"]').pressSequentially('Sc 12', { delay: 15 });
  await first.locator('[data-k="description"]').click();
  await expect(page.getByTestId('pcol-status')).toHaveText('The scene saved.');
  await first.locator('[data-k="description"]').pressSequentially('Officer greatcoat', { delay: 15 });
  await first.locator('[data-k="garments"]').click();
  await expect(page.getByTestId('pcol-status')).toHaveText('The look saved.');
  await first.locator('[data-k="garments"]').fill('3');
  await first.locator('[data-k="cost"]').click();
  await expect(page.getByTestId('pcol-garments')).toHaveText('3');
  await first.locator('[data-k="cost"]').fill('86000');
  await first.locator('[data-k="cost"]').blur();
  await expect(page.getByTestId('pcol-planned')).toHaveText('₹86,000');
  await first.locator('[data-k="status"]').selectOption('sourcing');
  await expect(page.getByTestId('pcol-status')).toHaveText('The status saved.');
  // Every figure is the API's, from the rows.
  await expect(page.getByTestId('pcol-looks')).toHaveText('1');
  await expect(page.getByTestId('pcol-characters')).toHaveText('1');
  await expect(page.getByTestId('pcol-left')).toHaveText('₹17,14,000');
  await expect(page.getByTestId('pcol-ready')).toHaveText('0/1');
  const kept = await looks();
  expect(kept).toEqual([{ id: firstId, character_id: ids.vesna, description: 'Officer greatcoat', garments: 3, cost_minor: '8600000', status: 'sourcing' }]);

  // A second look for the ensemble, then removed: the totals go back.
  const secondId = await addLook(page);
  await expect(page.getByTestId('pcol-look')).toHaveCount(2);
  await page.locator(`[data-look="${secondId}"] [data-k="character"]`).selectOption('');
  await expect(page.getByTestId('pcol-status')).toHaveText('The character saved.');
  expect((await looks()).find((l) => l.id === secondId)?.character_id).toBeNull();
  await expect(page.getByTestId('pcol-looks')).toHaveText('2');
  await page.locator(`[data-look="${secondId}"]`).getByTestId('pcol-delete').click();
  await expect(page.getByTestId('pcol-look')).toHaveCount(1);
  await expect(page.getByTestId('pcol-looks')).toHaveText('1');
  expect(await looks()).toHaveLength(1);

  // The notes.
  await page.getByTestId('pcol-notes').pressSequentially('Wool, fur and one ember accent.', { delay: 10 });
  await page.getByTestId('pcol-notes').blur();
  await expect(page.getByTestId('pcol-status')).toHaveText('The notes saved.');
  expect((await row())[0]?.notes).toBe('Wool, fur and one ember accent.');

  // The download: the production, the budget, then the look.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pcol-download').click()]);
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv.split('\n')).toContain('"VESNA","Sc 12","Officer greatcoat","3","86000","Sourcing"');
  expect(csv).toContain('"Budget (₹)","1800000"');

  // It all stays: read again from the server.
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('pcol-budget')).toHaveValue('1800000');
  await expect(page.getByTestId('pcol-look').locator('[data-k="description"]')).toHaveValue('Officer greatcoat');
  await expect(page.getByTestId('pcol-notes')).toHaveValue('Wool, fur and one ember accent.');

  // At a phone's width: his two-column rows, nothing scrolls sideways, and nothing is cut off at the right edge
  // (his third column of figures was, by ₹17,14,000 being wider than its share of a phone).
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('pcol-look')).toBeVisible();
  await expect(page.getByTestId('pcol-left')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
});

test('plan a collection: a cost that is not rupees is refused with a sentence, and nothing is saved', async ({ page, context }) => {
  const org = await seedOrg('collection-plan-refuse');
  await useSession(context, org);
  await page.goto('/collection-plan');
  await pageReady(page);
  const id = await addLook(page);
  await expect(page.locator(`[data-look="${id}"]`)).toBeVisible();
  // The browser's number field takes only numbers; the API is the one that refuses the rest.
  const r = await page.request.patch(`/api/collection-looks/${id}`, { data: { costMinor: -5 } });
  expect(r.status()).toBe(400);
  expect(((await r.json()) as { error: string }).error).toContain('costMinor must be between');
  const kept = await withOwner(async (sql) => sql<{ cost_minor: string }[]>`select cost_minor from collection_looks where id = ${id}::uuid`);
  expect(kept[0]?.cost_minor).toBe('0');
});
