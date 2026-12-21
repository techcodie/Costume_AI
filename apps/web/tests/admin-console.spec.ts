/**
 * UPDATE 5 · PROMPT 16b and 16e — the platform console (D58), in fresh orgs.
 *
 * Asserted:
 *   - an ordinary studio owner opening /admin reads the server's refusal;
 *   - a platform admin has sir's one sidebar, and his Dashboard's count of
 *     registered users equals the rows, read first;
 *   - suspending a person waits for a reason; with one, the person is
 *     suspended and his audit log shows the reason;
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

import { NAV } from '../components/cms/nav';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const CONSOLE_REFUSED = 'The platform console is for the platform’s administrators.';
const FEATURE_OFF = 'This is turned off for now by the CostumeAI team — your work is safe.';

async function putBack(): Promise<void> {
  await withOwner(async (sql) => {
    // Every switch as migrations leave it: on, but pictures from mood-board notes (0234) and the natural voice (0240),
    // which start off.
    await sql`update platform_settings set value = to_jsonb(key not in ('feature.aiBoardImages', 'feature.aiVoice')) where key like 'feature.%'`;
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
  await expect(page.getByTestId('cms-root')).toHaveCount(0);
});

test('a platform admin runs the service from one menu: counts, a reason for every action, switches and the announcement', async ({ page, context, browser }) => {
  const admin = await seedOrg('console-admin');
  const target = await seedOrg('console-target');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${admin.userId}::uuid`; });
  await useSession(context, admin);

  // One menu: sir's sidebar, every group and page that nav.ts gives it (docs/cms.md), Payouts and prices among them,
  // which the payments work added beside Orders and payments. His 14 December groups fold, so each one is opened
  // first; the figures come from nav.ts rather than being written here, so adding a page does not edit this test.
  const people = await withOwner(async (sql) => Number((await sql<{ n: string }[]>`select count(*)::text as n from users`)[0]?.n ?? '-1'));
  await page.goto('/admin');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const menu = page.getByTestId('cms-root');
  await expect(menu.locator('[data-grp]')).toHaveCount(NAV.length);
  for (const [group] of NAV) {
    const closed = menu.locator(`[data-grp="${group}"][aria-expanded="false"]`);
    if (await closed.count() === 1) await closed.click();
    await expect(menu.locator(`[data-grp="${group}"]`)).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(menu.locator('[data-nav]')).toHaveCount(NAV.reduce((n, [, items]) => n + items.length, 0));
  await expect(menu.locator('[data-nav="payments"]')).toHaveCount(1);
  await expect(page.getByTestId('kpi-users-value')).toHaveText(people.toLocaleString('en-IN'));

  // A person: suspended only with a reason, and the log keeps it.
  await page.goto('/admin/users');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-users').pressSequentially('console-target');
  const row = page.locator(`[data-testid="cms-table-users"] tr[data-row="${target.userId}"]`);
  await expect(row).toHaveCount(1);
  await row.click();
  await page.getByTestId('cms-user-suspend').click();
  // His "Are you sure?" waits for the reason: three characters at least.
  await expect(page.getByTestId('cms-confirm-yes')).toBeDisabled();
  await page.locator('#cms-confirm-why').pressSequentially('Chargeback fraud report');
  await page.getByTestId('cms-confirm-yes').click();
  await expect(page.getByTestId('cms-user-reactivate')).toBeVisible();
  expect(await withOwner(async (sql) => (await sql<{ disabled: boolean }[]>`select disabled_at is not null as disabled from users where id = ${target.userId}::uuid`)[0]?.disabled)).toBe(true);
  await page.goto('/admin/audit');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-au').pressSequentially(target.userId);
  const entry = page.getByTestId('cms-table-au').locator('tbody tr').filter({ hasText: 'Suspended user' });
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Chargeback fraud report');

  // A switch, off: the leads board says so in place of the board.
  await page.goto('/admin/settings');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByRole('tab', { name: /Feature flags/ }).click();
  const boards = page.locator('[data-switch="publicBoards"]');
  // His switch draws a track over a hidden checkbox: a person clicks the track, so the test clicks its label.
  await boards.locator('label:has(input[type=checkbox])').click();
  await expect(boards.locator('input[type=checkbox]')).not.toBeChecked();
  await expect.poll(async () => withOwner(async (sql) => (await sql<{ v: string }[]>`select value::text as v from platform_settings where key = 'feature.publicBoards'`)[0]?.v)).toBe('false');
  const studio = await seedOrg('console-studio');
  const other = await browser.newContext();
  try {
    await useSession(other, studio);
    const op = await other.newPage();
    await op.goto('/gigs?tab=leads');
    await expect(op.getByTestId('feature-off')).toHaveText(FEATURE_OFF);
    await expect(op.getByTestId('gigs-post')).toHaveCount(0);

    // An announcement, made in sir's CMS (0169): under the Menu bar for another studio's member, until they dismiss it.
    // The old address opens his Menus and pages.
    await page.goto('/admin/announcements');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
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
    // Its own timeout: a click that cannot land reports why, rather than running the test out of time.
    await mine.getByTestId('announcement-dismiss').click({ timeout: 15_000 });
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
