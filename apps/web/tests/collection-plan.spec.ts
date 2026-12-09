/**
 * PLAN A COLLECTION FOR A MOVIE (the teacher's 7 December My Space page,
 * 0160 and 0178): the main journey, every write read back from the database, every
 * figure the API's. Text is typed key by key (more than one character), so a
 * field that lost focus on its first keystroke would fail here.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { cutOffAtRight } from './cut-off';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/**
 * His 7 December "Plan a look": a dialog, its fields typed key by key, then "Add the look"; the new look's id is
 * taken from the server's answer, so the card is found by identity, never by position.
 */
async function planLook(page: Page, fill: { character?: string; description: string; scene?: string; garments?: string; cost?: string; status?: string }): Promise<string> {
  await page.getByTestId('pcol-add').click();
  const dialog = page.getByTestId('pcol-look-dialog');
  await expect(dialog).toBeVisible();
  if (fill.character !== undefined) await dialog.getByTestId('pcol-look-character').selectOption(fill.character);
  await dialog.getByTestId('pcol-look-description').pressSequentially(fill.description, { delay: 10 });
  if (fill.scene !== undefined) await dialog.getByTestId('pcol-look-scene').pressSequentially(fill.scene, { delay: 10 });
  if (fill.garments !== undefined) await dialog.getByTestId('pcol-look-garments').fill(fill.garments);
  if (fill.cost !== undefined) await dialog.getByTestId('pcol-look-cost').pressSequentially(fill.cost, { delay: 10 });
  if (fill.status !== undefined) await dialog.getByTestId('pcol-look-status').selectOption(fill.status);
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/api/collection-plan/') && r.url().endsWith('/looks')),
    dialog.getByTestId('pcol-look-save').click(),
  ]);
  expect(answer.status()).toBe(201);
  await expect(dialog).toHaveCount(0);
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
  // No script yet: Scene Studio passed nothing over, and the page says so rather than show a zero.
  await expect(page.getByTestId('pcol-scenes')).toHaveText('—');
  await expect(page.getByTestId('pcol-imported')).toContainText('Nothing passed over from Scene Studio yet');
  // The production's characters, counted from its rows.
  await expect(page.getByTestId('pcol-characters')).toHaveText('2');

  // The budget, typed in rupees, kept in paise.
  await page.getByTestId('pcol-budget').pressSequentially('1800000', { delay: 15 });
  await page.getByTestId('pcol-budget').blur();
  await expect(page.getByTestId('pcol-status')).toHaveText('The budget saved.');
  await expect(page.getByTestId('pcol-left')).toHaveText('₹18,00,000');
  expect((await row())[0]?.budget_minor).toBe('180000000');

  // A look, planned in his dialog: every field typed.
  const firstId = await planLook(page, { character: ids.vesna, description: 'Officer greatcoat', scene: 'Sc 12', garments: '3', cost: '86000', status: 'sourcing' });
  const first = page.locator(`[data-testid="pcol-look"][data-look="${firstId}"]`);
  await expect(page.getByTestId('pcol-look')).toHaveCount(1);
  await expect(first).toContainText('VESNA');
  await expect(first).toContainText('Officer greatcoat');
  await expect(first).toContainText('Sc 12 · 3 garments · ₹86,000');
  await expect(first).toContainText('Sourcing');
  // Every figure is the API's, from the rows.
  await expect(page.getByTestId('pcol-looks')).toHaveText('1');
  await expect(page.getByTestId('pcol-garments')).toHaveText('3');
  await expect(page.getByTestId('pcol-planned')).toHaveText('₹86,000');
  await expect(page.getByTestId('pcol-left')).toHaveText('₹17,14,000');
  await expect(page.getByTestId('pcol-ready')).toHaveText('0/1');
  expect(await looks()).toEqual([{ id: firstId, character_id: ids.vesna, description: 'Officer greatcoat', garments: 3, cost_minor: '8600000', status: 'sourcing' }]);

  // A second look for the ensemble, then removed from its own dialog: the totals go back.
  const secondId = await planLook(page, { character: '', description: 'Crowd at the station' });
  await expect(page.getByTestId('pcol-look')).toHaveCount(2);
  expect((await looks()).find((l) => l.id === secondId)?.character_id).toBeNull();
  await expect(page.getByTestId('pcol-looks')).toHaveText('2');
  await page.locator(`[data-testid="pcol-look"][data-look="${secondId}"]`).click();
  await page.getByTestId('pcol-look-dialog').getByTestId('pcol-delete').click();
  await expect(page.getByTestId('pcol-look')).toHaveCount(1);
  await expect(page.getByTestId('pcol-looks')).toHaveText('1');
  expect(await looks()).toHaveLength(1);

  // A look changed in its dialog: the description typed on, the status moved.
  await first.click();
  const dialog = page.getByTestId('pcol-look-dialog');
  // The field holds what is stored; it is cleared and the whole name typed again, key by key (typing into a filled
  // field lands wherever the caret is, which is not a statement about the page).
  await expect(dialog.getByTestId('pcol-look-description')).toHaveValue('Officer greatcoat');
  await dialog.getByTestId('pcol-look-description').fill('');
  await dialog.getByTestId('pcol-look-description').pressSequentially('Officer greatcoat, frozen lake', { delay: 10 });
  await dialog.getByTestId('pcol-look-status').selectOption('ready');
  await dialog.getByTestId('pcol-look-save').click();
  await expect(dialog).toHaveCount(0);
  await expect(first).toContainText('Officer greatcoat, frozen lake');
  await expect(page.getByTestId('pcol-ready')).toHaveText('1/1');
  expect((await looks())[0]).toMatchObject({ description: 'Officer greatcoat, frozen lake', status: 'ready' });

  // The notes.
  await page.getByTestId('pcol-notes').pressSequentially('Wool, fur and one ember accent.', { delay: 10 });
  await page.getByTestId('pcol-notes').blur();
  await expect(page.getByTestId('pcol-status')).toHaveText('The notes saved.');
  expect((await row())[0]?.notes).toBe('Wool, fur and one ember accent.');

  // The download: the production, the budget, then the look.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pcol-download').click()]);
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv.split('\n')).toContain('"VESNA","Sc 12","Officer greatcoat, frozen lake","3","86000","Ready"');
  expect(csv).toContain('"Budget (₹)","1800000"');

  // It all stays: read again from the server.
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('pcol-budget')).toHaveValue('1800000');
  await expect(page.locator(`[data-testid="pcol-look"][data-look="${firstId}"]`)).toContainText('Officer greatcoat, frozen lake');
  await expect(page.getByTestId('pcol-notes')).toHaveValue('Wool, fur and one ember accent.');

  // At a 1366px laptop's width (1349 less Windows' scrollbar): every one of the seven figures stays on one line. They
  // broke mid-number there ("₹17,14,00" over "0") while the row tried to hold all seven.
  await page.setViewportSize({ width: 1349, height: 768 });
  const figures = page.locator('.sv-pc-st b');
  await expect(figures).toHaveCount(7);
  await expect(page.getByTestId('pcol-left')).toContainText('₹');
  await expect.poll(() => figures.evaluateAll((bs) => bs.filter((b) => {
    const s = getComputedStyle(b);
    const line = Number.isNaN(parseFloat(s.lineHeight)) ? parseFloat(s.fontSize) * 1.3 : parseFloat(s.lineHeight);
    return b.getBoundingClientRect().height > line * 1.5;
  }).map((b) => b.textContent))).toEqual([]);

  // At a phone's width: nothing scrolls sideways, and nothing is cut off at the right edge.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(`[data-testid="pcol-look"][data-look="${firstId}"]`)).toBeVisible();
  await expect(page.getByTestId('pcol-left')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
});

test('plan a collection: a cost that is not rupees is refused with a sentence, and nothing is saved', async ({ page, context }) => {
  const org = await seedOrg('collection-plan-refuse');
  await useSession(context, org);
  await page.goto('/collection-plan');
  await pageReady(page);
  const id = await planLook(page, { description: 'Field coat' });
  await expect(page.locator(`[data-testid="pcol-look"][data-look="${id}"]`)).toBeVisible();
  // The browser's number field takes only numbers; the API is the one that refuses the rest.
  const r = await page.request.patch(`/api/collection-looks/${id}`, { data: { costMinor: -5 } });
  expect(r.status()).toBe(400);
  expect(((await r.json()) as { error: string }).error).toContain('costMinor must be between');
  const kept = await withOwner(async (sql) => sql<{ cost_minor: string }[]>`select cost_minor from collection_looks where id = ${id}::uuid`);
  expect(kept[0]?.cost_minor).toBe('0');
});
