/**
 * ══ KEEP MY PLACE (Update 5, Prompt 15g) ══
 *
 *   - a list keeps its filter in the URL: filter it, open a row, press Back,
 *     and the filter is still applied with the row still in view;
 *   - switching production is remembered for the PERSON (user_preferences,
 *     `context.project`), not only in this browser's cookie.
 *
 * Rows are addressed by identity (`data-kind`, `data-identity`).
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

test('a filtered list survives opening a row and pressing Back', async ({ page, context }) => {
  const org = await seedOrg('keep-place-list');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let character = '';
  try {
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/activity`);
  expect((await page.request.put(`/api/characters/${character}/measurements`, { data: { chestCm: 96 } })).status()).toBe(200);
  const made = await page.request.post(`/api/characters/${character}/costumes`, { data: { name: 'Wedding' } });
  expect(made.status()).toBe(201);
  const costume = (await made.json() as { id: string }).id;
  await page.reload();
  await expect(page.getByTestId('activity-row')).toHaveCount(2);

  await page.getByTestId('activity-kind').selectOption('costume');
  await expect(page).toHaveURL(/\?kind=costume$/);
  const row = page.locator(`[data-testid="activity-row"][data-kind="costume"][data-identity="${costume}"]`);
  await expect(page.getByTestId('activity-row')).toHaveCount(1);
  await row.getByTestId('activity-chip').click();
  await expect(page).toHaveURL(new RegExp(`/costumes/${costume}/sheet$`));

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/activity\\?kind=costume$`));
  await expect(page.getByTestId('activity-kind')).toHaveValue('costume');
  await expect(page.getByTestId('activity-row')).toHaveCount(1);
  await expect(row).toBeInViewport();
});

test('switching production is remembered for the person, not only the browser', async ({ page, context }) => {
  const org = await seedOrg('keep-place-switch');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const second = (await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Second Feature') returning id`)[0]?.id ?? '';
    await useSession(context, org);
    await page.goto('/projects');
    const switched = await page.request.post('/api/projects/switch', { data: { projectId: second } });
    expect(switched.status()).toBe(200);
    const [pref] = await sql<{ value: { projectId?: string } }[]>`
      select value from user_preferences where user_id = ${org.userId} and key = 'context.project'`;
    expect(pref?.value.projectId).toBe(second);
  } finally {
    await sql.end({ timeout: 5 });
  }
});
