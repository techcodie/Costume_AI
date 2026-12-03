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

test('leaving with an unsent edit asks first', async ({ page, context }) => {
  const org = await seedOrg('keep-place-unsent');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let vendor = '';
  try {
    vendor = (await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Unsent Stitch', ${org.userId}) returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/vendors/${vendor}?details=open`);
  await expect(page.getByTestId('workshop-details')).toBeVisible();
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.type()); void d.dismiss(); });
  // Typed key by key, and the reload is asked for at once — before the save's debounce has sent it.
  await page.getByTestId('workshop-tagline').pressSequentially('Hand-finished', { delay: 10 });
  await page.reload({ timeout: 3_000 }).catch(() => null);
  await expect.poll(() => asked).toContain('beforeunload');
});

test('a sign-in opens on the production last switched to, on any device', async ({ page }) => {
  // The bootstrap account (playwright.config.ts AUTH_*), signed in through the real form.
  const ORG = 'a11ce000-0000-4000-8000-000000000002';
  const USER = 'a11ce000-0000-4000-8000-000000000001';
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let second = '';
  try {
    second = (await sql<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Remembered Feature') returning id`)[0]?.id ?? '';
    await sql`insert into user_preferences (org_id, user_id, key, value, created_by)
      values (${ORG}, ${USER}, 'context.project', ${sql.json({ projectId: second })}, ${USER})
      on conflict (org_id, user_id, key) do update set value = excluded.value`;
    await page.goto('/sign-in?next=%2Fprojects');
    // Prompt 18: the sign-in asks who you are first, and the form follows the choice.
    await expect(page.locator('[data-testid="account-form"][data-state="roles"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-testid="account-role"][data-role="designer"]').click();
    await expect(page.locator('[data-testid="account-form"][data-state="form"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('sign-in-email').fill('e2e@costume.test');
    await page.getByTestId('sign-in-password').fill('e2e-sign-in-password');
    await page.getByTestId('sign-in-submit').click();
    await expect(page).toHaveURL(/\/projects$/, { timeout: 20_000 });
    const cookie = (await page.context().cookies()).find((c) => c.name === 'costume_project');
    expect(cookie?.value).toBe(second);
  } finally {
    // The bootstrap account is shared by other specs: leave it as it was found.
    await sql`delete from user_preferences where org_id = ${ORG} and user_id = ${USER} and key = 'context.project'`;
    if (second !== '') await sql`delete from projects where id = ${second}`;
    await sql.end({ timeout: 5 });
  }
});

test('the roster keeps its search in the URL, through opening a character and Back', async ({ page, context }) => {
  const org = await seedOrg('keep-place-roster');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let vesna = '';
  try {
    vesna = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'ALEXEI', 'Alexei')`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto('/characters');
  // Typed once React has hydrated (the sidebar's menu button is enabled at that moment).
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
  // More than one key: a field that lost focus per keystroke would keep only the first.
  await page.getByTestId('pc-characters-search').pressSequentially('Ves', { delay: 20 });
  await expect(page).toHaveURL(/\?q=Ves$/);
  // The teacher's Characters list (2 December 2026): his cards, his search box.
  const card = page.locator(`[data-testid="pc-character"][data-character="${vesna}"]`);
  await expect(card).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/characters/${vesna}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/characters\?q=Ves$/);
  await expect(page.getByTestId('pc-characters-search')).toHaveValue('Ves');
  await expect(card).toBeVisible();
});
