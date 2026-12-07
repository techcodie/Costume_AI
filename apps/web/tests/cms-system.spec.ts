/**
 * SIR'S CMS, THE SYSTEM PAGES (0172, 0173): what a person does reaches his
 * logs, and what an admin sets there reaches the person.
 *
 *   - a page a person opens is in his Activity log, under their name;
 *   - a notes limit set on his Notepad usage stops the person's next note,
 *     with the reason;
 *   - Raise quota on his Storage page is kept against the studio.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'System Admin' where id = ${org.userId}::uuid`);
}

test('a page a person opens is in the activity log, under their name', async ({ page, context, browser }) => {
  test.setTimeout(90_000);
  const admin = await seedOrg('system-log-admin');
  await makeAdmin(admin);
  const person = await seedOrg('system-log-person');
  await withOwner((sql) => sql`update users set display_name = 'Rohan Iyer' where id = ${person.userId}::uuid`);

  const own = await browser.newContext();
  try {
    await useSession(own, person);
    const p = await own.newPage();
    await p.goto('/notes');
    // The beacon sends after the page is up; the row is the thing to wait for, not a timer.
    await expect.poll(async () => withOwner(async (sql) => (await sql<{ n: string }[]>`
      select count(*)::text as n from user_events where user_id = ${person.userId}::uuid and action = 'Opened Notepad'`)[0]?.n), { timeout: 20_000 }).toBe('1');
  } finally {
    await own.close();
  }

  await useSession(context, admin);
  await page.goto('/admin/logs');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-lg').pressSequentially(person.userId);
  const rows = page.getByTestId('cms-table-lg').locator('tbody tr').filter({ hasText: 'Opened Notepad' });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Rohan Iyer');
  await expect(rows).toContainText('Notepad');
});

test('a notes limit set on Notepad usage stops the person’s next note, with the reason', async ({ page, context, browser }) => {
  test.setTimeout(90_000);
  const admin = await seedOrg('system-notes-admin');
  await makeAdmin(admin);
  const person = await seedOrg('system-notes-person');

  const own = await browser.newContext();
  try {
    await useSession(own, person);
    const p = await own.newPage();
    await p.goto('/notes');
    const made = await p.request.post('/api/notes', { data: { body: 'Call the dyer about the indigo batch.' } });
    expect(made.status(), await made.text()).toBe(201);

    await useSession(context, admin);
    await page.goto('/admin/notepad');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('cms-search-np').pressSequentially(person.userId);
    const row = page.locator(`[data-testid="cms-table-np"] tr[data-row="${person.userId}"]`);
    await expect(row).toHaveCount(1);
    await row.locator('[data-action="Set limit"]').click();
    await page.locator('[data-fk="n"]').fill('1');
    await page.getByTestId('cms-form-save').click();
    await expect(row).toContainText('1 of 1');
    expect(await withOwner(async (sql) => (await sql<{ l: number | null }[]>`select notes_limit as l from users where id = ${person.userId}::uuid`)[0]?.l ?? -1)).toBe(1);

    const refused = await p.request.post('/api/notes', { data: { body: 'A second note.' } });
    expect(refused.status()).toBe(403);
    expect((await refused.json() as { error?: string }).error).toBe('You have reached your limit of 1 notes. Delete a note to write a new one, or ask the CostumeAI team to raise it.');
    expect(await withOwner(async (sql) => (await sql<{ n: string }[]>`select count(*)::text as n from notepad_notes where user_id = ${person.userId}::uuid`)[0]?.n)).toBe('1');
  } finally {
    await own.close();
  }
});

test('Raise quota on Storage is kept against the studio', async ({ page, context }) => {
  test.setTimeout(90_000);
  const admin = await seedOrg('system-storage-admin');
  await makeAdmin(admin);
  const studio = await seedOrg('system-storage-studio');
  await useSession(context, admin);
  await page.goto('/admin/storage');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-st').pressSequentially(studio.orgId);
  const row = page.locator(`[data-testid="cms-table-st"] tr[data-row="${studio.orgId}"]`);
  await expect(row).toHaveCount(1);
  await row.locator('[data-action="Raise quota"]').click();
  await page.locator('[data-fk="g"]').fill('7');
  await page.getByTestId('cms-form-save').click();
  await expect.poll(async () => withOwner(async (sql) => (await sql<{ g: number | null }[]>`
    select extra_storage_gb as g from subscriptions where org_id = ${studio.orgId}::uuid`)[0]?.g ?? -1)).toBe(7);
});
