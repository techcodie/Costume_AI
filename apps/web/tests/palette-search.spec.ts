/**
 * ══ ⌘K, MADE WHOLE (Update 5, Prompt 15c; D54) ══
 *
 *   - it finds a production, an actor, a moodboard and a lead — four kinds the
 *     old palette could not find at all — from the server, by typing;
 *   - an action is hidden from a role that cannot use it, and shown to one
 *     that can;
 *   - Recent items are ordered by time, newest first.
 *
 * Results are addressed by `data-result` (`<kind>:<identity>`), never by their
 * text or their position.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

async function insert(q: (sql: postgres.Sql) => Promise<{ id: string }[]>): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return (await q(sql))[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openPalette(page: Page): Promise<void> {
  /* ⌘K is answered by a listener React attaches on hydration; the sidebar's
     menu button is disabled until then (README rule 7), so it is the signal. */
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('cmdk-input')).toBeFocused();
  await expect(page.getByTestId('cmdk-status')).toBeEmpty({ timeout: 15_000 });
}

test('⌘K finds a production, an actor, a moodboard and a lead', async ({ page, context }) => {
  const org = await seedOrg('palette-find');
  const actor = await insert((sql) => sql`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Velimir Anchor', ${org.userId}) returning id`);
  const board = await insert((sql) => sql`insert into moodboards (org_id, project_id, subject_kind, name, created_by)
    values (${org.orgId}, ${org.projectId}, 'study', 'Velvet anchors', ${org.userId}) returning id`);
  const lead = await insert((sql) => sql`insert into leads (org_id, title, category, created_by, status)
    values (${org.orgId}, 'Velvet embroiderer', 'Surface designers', ${org.userId}, 'open') returning id`);
  const production = await insert((sql) => sql`insert into projects (org_id, title) values (${org.orgId}, 'Velvet Monsoon') returning id`);
  await useSession(context, org);
  await page.goto('/characters');
  await expect(page.getByTestId('sidebar-search')).toBeVisible();

  await openPalette(page);
  await page.getByTestId('cmdk-input').pressSequentially('Velvet', { delay: 20 });
  await expect(page.locator(`[data-result="production:${production}"]`)).toBeVisible();
  await expect(page.locator(`[data-result="moodboard:${board}"]`)).toBeVisible();
  await expect(page.locator(`[data-result="own-lead:${lead}"]`)).toBeVisible();
  await page.getByTestId('cmdk-input').fill('');
  await page.getByTestId('cmdk-input').pressSequentially('Velimir', { delay: 20 });
  const found = page.locator(`[data-result="performer:${actor}"]`);
  await expect(found).toBeVisible();
  await found.click();
  await expect(page).toHaveURL(new RegExp(`/actors/${actor}$`));
});

test('an action is hidden from a role that cannot use it', async ({ page, context }) => {
  const designer = await seedOrg('palette-actions-designer');
  await useSession(context, designer);
  await page.goto('/characters');
  await openPalette(page);
  await expect(page.locator('[data-result="action:upload-script"]')).toBeVisible();
  await expect(page.locator('[data-result="action:switch-theme"]')).toBeVisible();
  await page.keyboard.press('Escape');

  // A production house's account (Prompt 6's persona) is offered no script upload.
  const house = await seedOrg('palette-actions-house');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`update users set persona = 'production' where id = ${house.userId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await context.clearCookies();
  await useSession(context, house);
  await page.goto('/characters');
  await openPalette(page);
  await expect(page.locator('[data-result="action:switch-theme"]')).toBeVisible();
  await expect(page.locator('[data-result="action:post-lead"]')).toBeVisible();
  await expect(page.locator('[data-result="action:upload-script"]')).toHaveCount(0);
  await expect(page.locator('[data-result="action:new-production"]')).toHaveCount(0);
});

test('Recent items are ordered by time, newest first', async ({ page, context }) => {
  const org = await seedOrg('palette-recent');
  const vendor = await insert((sql) => sql`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Recent Stitch', ${org.userId}) returning id`);
  await useSession(context, org);
  // Opening a hub records it: the production first, then the workshop.
  await page.goto(`/projects/${org.projectId}`);
  await expect(page.getByTestId('connected')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/api/me/recent')).json() as { items: unknown[] }).items.length).toBe(1);
  await page.goto(`/vendors/${vendor}`);
  await expect(page.getByTestId('connected')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/api/me/recent')).json() as { items: unknown[] }).items.length).toBe(2);

  await openPalette(page);
  const recent = page.locator('[data-result^="recent:"]');
  await expect(recent).toHaveCount(2);
  await expect(recent.nth(0)).toHaveAttribute('data-result', `recent:vendor:${vendor}`);
  await expect(recent.nth(1)).toHaveAttribute('data-result', `recent:production:${org.projectId}`);
});

test('⌘K finds what the browser lists used to: a brand and a material request, from the server', async ({ page, context }) => {
  const org = await seedOrg('palette-moved');
  const brand = await insert((sql) => sql`insert into brands (org_id, name, created_by) values (${org.orgId}, 'Quillon Weaves', ${org.userId}) returning id`);
  const vendor = await insert((sql) => sql`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Quillon Stitch', ${org.userId}) returning id`);
  const request = await insert((sql) => sql`insert into material_requests (org_id, project_id, vendor_id, title, quantity, direction, created_by)
    values (${org.orgId}, ${org.projectId}, ${vendor}, 'Quillon thread', 4, 'send', ${org.userId}) returning id`);
  await useSession(context, org);
  await page.goto('/characters');
  await openPalette(page);
  await page.getByTestId('cmdk-input').pressSequentially('Quillon', { delay: 20 });
  await expect(page.locator(`[data-result="brand:${brand}"]`)).toBeVisible();
  await expect(page.locator(`[data-result="material-request:${request}"]`)).toBeVisible();
  await expect(page.locator(`[data-result="vendor:${vendor}"]`)).toBeVisible();
});
