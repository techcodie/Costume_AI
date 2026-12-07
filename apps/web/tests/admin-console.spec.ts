/**
 * UPDATE 5 · PROMPT 16b and 16e — the platform console (D58), in fresh orgs.
 *
 * Asserted:
 *   - an ordinary studio owner opening /admin reads the server's refusal;
 *   - a platform admin has one menu for the console, and the overview's
 *     count of people equals the rows, read first;
 *   - disabling a person without a reason is refused with the sentence; with
 *     one, the person is disabled and the audit log shows the reason;
 *   - a feature switched off shows its sentence where the feature lives, in
 *     place of the screen's button (the leads board);
 *   - an announcement made in sir's CMS (Menus and pages → Announcements,
 *     0169) shows under the Menu bar to another studio's member, who can
 *     dismiss it.
 *
 * The switch and the announcement are the platform's: both are put back,
 * whatever happens.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const CONSOLE_REFUSED = 'The platform console is for the platform’s administrators.';
const FEATURE_OFF = 'This is turned off for now by the CostumeAI team — your work is safe.';

async function putBack(): Promise<void> {
  await withOwner(async (sql) => {
    await sql`update platform_settings set value = 'true'::jsonb where key like 'feature.%'`;
    await sql`update platform_settings set value = null where key = 'announcement.banner'`;
    // 0169: the announcements are sir's list now.
    await sql`delete from cms_notices`;
  });
}

test.afterEach(async () => { await putBack(); });

test('an ordinary owner is refused the console', async ({ page, context }) => {
  const org = await seedOrg('console-refused');
  await withOwner(async (sql) => { await sql`update memberships set role = 'owner' where user_id = ${org.userId}::uuid`; });
  await useSession(context, org);
  await page.goto('/admin');
  await expect(page.getByTestId('admin-refused')).toHaveText(CONSOLE_REFUSED);
  await page.goto('/admin/audit');
  await expect(page.getByTestId('admin-refused')).toHaveText(CONSOLE_REFUSED);
});

test('a platform admin runs the service from one menu: counts, a reason for every action, switches and the announcement', async ({ page, context, browser }) => {
  const admin = await seedOrg('console-admin');
  const target = await seedOrg('console-target');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${admin.userId}::uuid`; });
  await useSession(context, admin);

  // One menu.
  const people = await withOwner(async (sql) => Number((await sql<{ n: string }[]>`select count(*)::text as n from users`)[0]?.n ?? '-1'));
  await page.goto('/admin');
  await expect(page.getByTestId('admin-menu').locator('a')).toHaveCount(13);
  await expect(page.getByTestId('admin-overview-people')).toHaveText(String(people));

  // A person: disabled only with a reason, and the log keeps it.
  await page.goto('/admin/people');
  await page.getByTestId('admin-people-q').pressSequentially('console-target');
  await page.getByTestId('admin-people-search').click();
  const row = page.locator(`[data-testid="admin-person"][data-person="${target.userId}"]`);
  await expect(row).toHaveCount(1);
  await row.getByTestId('admin-person-open').click();
  await page.getByTestId('admin-person-disable').click();
  await expect(page.getByTestId('admin-people-problem')).toHaveText('Give a reason — it is kept in the audit log.');
  await page.getByTestId('admin-reason').pressSequentially('Chargeback fraud report');
  await page.getByTestId('admin-person-disable').click();
  await expect(page.getByTestId('admin-person-enable')).toBeVisible();
  expect(await withOwner(async (sql) => (await sql<{ disabled: boolean }[]>`select disabled_at is not null as disabled from users where id = ${target.userId}::uuid`)[0]?.disabled)).toBe(true);
  await page.goto('/admin/audit');
  await page.getByTestId('admin-audit-action').pressSequentially('user.disable');
  await page.getByTestId('admin-audit-filter').click();
  await expect(page.getByTestId('admin-audit-entry').filter({ hasText: target.userId })).toHaveCount(1);
  await expect(page.getByTestId('admin-audit-entry').filter({ hasText: target.userId }).getByTestId('admin-audit-reason')).toHaveText('“Chargeback fraud report”');

  // A switch, off: the leads board says so in place of the board.
  await page.goto('/admin/features');
  await page.getByTestId('admin-reason').pressSequentially('Moderation backlog');
  const boards = page.locator('[data-testid="admin-feature"][data-feature="publicBoards"]');
  await boards.getByTestId('admin-feature-flip').click();
  await expect(boards).toHaveAttribute('data-on', 'false');
  const studio = await seedOrg('console-studio');
  const other = await browser.newContext();
  try {
    await useSession(other, studio);
    const op = await other.newPage();
    await op.goto('/gigs');
    await expect(op.getByTestId('feature-off')).toHaveText(FEATURE_OFF);
    await expect(op.getByTestId('gigs-post')).toHaveCount(0);

    // An announcement, made in sir's CMS (0169): under the Menu bar for another studio's member, until they dismiss it.
    // The old address opens his Menus and pages.
    await page.goto('/admin/announcements');
    await expect(page).toHaveURL(/\/admin\/menus/);
    await page.getByTestId('cms-menus').getByRole('tab', { name: /Announcements/ }).click();
    await page.getByTestId('cms-notice-add').click();
    await page.locator('[data-fk="title"]').pressSequentially('Maintenance on Sunday night');
    await page.locator('[data-fk="kind"]').selectOption('Info');
    await page.getByTestId('cms-form-save').click();
    const made = page.getByTestId('cms-notice').filter({ hasText: 'Maintenance on Sunday night' });
    await expect(made).toHaveCount(1);
    const id = await made.getAttribute('data-row') ?? '';
    await op.goto('/settings');
    const mine = op.locator(`[data-testid="announcement"][data-announcement="${id}"]`);
    await expect(mine).toContainText('Maintenance on Sunday night');
    await mine.getByTestId('announcement-dismiss').click();
    await expect(mine).toHaveCount(0);
    // A second one, not dismissed, is waited for first: the list is read in the browser, so an absence means
    // nothing until the list has arrived.
    const second = await withOwner(async (sql) => (await sql<{ id: string }[]>`
      insert into cms_notices (title, text, kind, position) values ('Second note', '', 'Info', -1000) returning id`)[0]?.id ?? '');
    await op.reload();
    await expect(op.locator(`[data-testid="announcement"][data-announcement="${second}"]`)).toBeVisible();
    await expect(op.locator(`[data-testid="announcement"][data-announcement="${id}"]`)).toHaveCount(0);
  } finally {
    await other.close();
  }
});
