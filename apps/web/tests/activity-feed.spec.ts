/**
 * ══ A PRODUCTION'S ACTIVITY TAB (Update 5, Prompt 15e; D55) ══
 *
 *   - a change made through the app is on the tab, with who made it, and its
 *     chip opens the record;
 *   - the kind filter lives in the URL;
 *   - a change made while the tab is open arrives without a reload (live);
 *   - a deleted record keeps its row and its summary, and shows
 *     "Costume removed" in place of the link.
 *
 * Rows are addressed by `data-kind` and `data-identity`, never by position.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { cutOffAtRight } from './cut-off';
import { OWNER_URL, pageReady, seedOrg, useSession } from './fixtures';

test('the Activity tab: who changed what, filtered in the URL, live, and a removed record says so', async ({ page, context }) => {
  const org = await seedOrg('activity-tab');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let character = '';
  try {
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  const measured = await page.request.put(`/api/characters/${character}/measurements`, { data: { chestCm: 102 } });
  expect(measured.status(), await measured.text()).toBe(200);

  await page.getByTestId('project-tab-activity').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/activity$`));
  const measuredRow = page.locator(`[data-testid="activity-row"][data-kind="character"][data-identity="${character}"]`);
  await expect(measuredRow.locator('.actv__summary')).toHaveText('Measured Vesna: chest 102 cm');

  // Live: a costume added now arrives without a reload.
  const made = await page.request.post(`/api/characters/${character}/costumes`, { data: { name: 'Wedding' } });
  expect(made.status(), await made.text()).toBe(201);
  const costume = (await made.json() as { id: string }).id;
  const costumeRow = page.locator(`[data-testid="activity-row"][data-kind="costume"][data-identity="${costume}"]`);
  await expect(costumeRow.locator('.actv__summary')).toHaveText('Added the costume Wedding for Vesna');
  await expect(costumeRow.getByTestId('activity-chip')).toHaveAttribute('href', `/characters/${character}/costumes/${costume}/sheet`);

  // The filter is in the URL, and the select keeps what was chosen (it used to snap back while the URL waited).
  await page.getByTestId('activity-kind').selectOption('costume');
  await expect(page).toHaveURL(/\?kind=costume$/);
  await expect(page.getByTestId('activity-kind')).toHaveValue('costume');
  await expect(page.getByTestId('activity-row')).toHaveCount(1);

  // Removed: the row stays, the summary stays, the link becomes "Costume removed".
  const db = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await db`delete from costumes where id = ${costume}`;
  } finally {
    await db.end({ timeout: 5 });
  }
  await page.reload();
  await expect(costumeRow.locator('.actv__summary')).toHaveText('Added the costume Wedding for Vesna');
  await expect(costumeRow.getByTestId('activity-chip')).toHaveAttribute('data-state', 'removed');
  await expect(costumeRow.getByTestId('activity-chip')).toHaveText('Costume removed');
});

test('at a phone’s width the filters fit: none runs off the edge', async ({ page, context }) => {
  const org = await seedOrg('activity-phone');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let character = '';
  try {
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  // One change, so Person lists this studio's member, whose name here is a long test address: the widest option.
  const measured = await page.request.put(`/api/characters/${character}/measurements`, { data: { chestCm: 102 } });
  expect(measured.status(), await measured.text()).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/projects/${org.projectId}/activity`);
  await pageReady(page);
  await expect(page.getByTestId('activity-row')).toHaveCount(1);
  await expect(page.getByTestId('activity-person').locator('option')).toHaveCount(2);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
});
