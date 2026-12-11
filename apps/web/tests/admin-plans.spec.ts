/**
 * UPDATE 5 · PROMPT 11e — organisations and platform settings, for the
 * platform's administrators (D39); the policies, for anyone.
 *
 * Pinned:
 *   - an administrator sees an organisation with its plan and status, and
 *     extends its trial from the screen;
 *   - an administrator sets the refund policy, and /legal/refunds shows it
 *     to a visitor with no session — before that it says "being prepared";
 *   - a studio member reads the refusal, in the server's words.
 *
 * Settings are shared by every organisation in this database, so the policy
 * set here is cleared again at the end; the suite runs on one worker.
 */
import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

async function withOwner<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

test.describe('platform administration', () => {
  test.afterAll(async () => {
    await withOwner((sql) => sql`update platform_settings set value = null where key = 'legal.refunds'`);
  });

  test('an administrator extends a trial and publishes a policy; a visitor reads it; a member is refused', async ({ page, context, browser }) => {
    const admin = await seedOrg('platform-admin');
    const customer = await seedOrg('trial-customer');
    await withOwner(async (sql) => {
      await sql`update users set is_platform_admin = true where id = ${admin.userId}`;
      await sql`update subscriptions set trial_ends_at = now() + interval '2 days' where org_id = ${customer.orgId}`;
    });

    // Before anything is set, the policy page says it is being prepared — with no session at all.
    const visitor = await browser.newContext();
    const anon = await visitor.newPage();
    await anon.goto('/legal/refunds');
    await expect(anon.getByTestId('legal-preparing')).toHaveText('This page is being prepared.');

    await useSession(context, admin);
    // The console's organisations live in sir's Settings, Plans and quotas (docs/cms.md).
    await page.goto('/admin/settings');
    await page.getByRole('tab', { name: /Plans and quotas/ }).click();
    const row = page.locator(`[data-testid="admin-org"][data-org="${customer.orgId}"]`);
    // The plan's name is the catalogue's (0192): sir's 10 December "Studio" for the plan keyed plus.
    await expect(row.getByTestId('admin-org-plan')).toHaveText('Studio');
    await expect(row.getByTestId('admin-org-status')).toContainText('Trial · ends');
    await row.getByTestId('admin-org-change').click();
    // Prompt 16: every platform action carries a reason, kept in the audit log.
    await page.getByTestId('admin-orgs-reason').pressSequentially('Agreed on the phone');
    await row.getByTestId('admin-org-days').fill('30');
    await row.getByTestId('admin-org-extend').click();
    // Two days left plus thirty, counted from the trial's own end.
    await expect.poll(async () => withOwner(async (sql) => (await sql<{ days: number }[]>`
      select round(extract(epoch from trial_ends_at - now()) / 86400)::int as days from subscriptions where org_id = ${customer.orgId}`)[0]?.days)).toBe(32);

    await page.goto('/admin/settings');
    await page.getByRole('tab', { name: /Company and policies/ }).click();
    const refunds = page.locator('[data-testid="admin-setting"][data-key="legal.refunds"]');
    await page.getByTestId('admin-settings-reason').pressSequentially('The lawyer approved it');
    await refunds.getByTestId('admin-setting-input').fill('Refunds within seven days of a payment.\n\nWrite to us to ask for one.');
    await refunds.getByTestId('admin-setting-save').click();
    await expect(page.getByTestId('admin-settings-saved')).toHaveText('Refund policy saved.');

    await anon.reload();
    await expect(anon.getByTestId('legal')).toContainText('Refunds within seven days of a payment.');
    await expect(anon.locator('.legal__para')).toHaveCount(2);
    await visitor.close();

    // A studio member reads the refusal, not the table.
    const member = await browser.newContext();
    await useSession(member, customer);
    const memberPage = await member.newPage();
    await memberPage.goto('/admin/orgs');
    // Prompt 16: the console refuses anyone else before a route is reached, in one sentence.
    await expect(memberPage.getByTestId('admin-refused')).toHaveText('The platform console is for the platform’s administrators.');
    await member.close();
  });
});
