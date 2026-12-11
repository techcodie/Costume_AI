/**
 * SIR'S CMS MODERATES THE GLOBAL FORUM (0197). docs/studio-7dec.md asked who
 * moderates the forum; the CMS does. Its Approvals page has a Forum tab with
 * the newest posts and replies: Hide takes one off every studio's forum, with
 * a reason kept in the audit log, and Show again puts it back.
 *
 * Checked in the database, not on screen alone, and the row is found by its
 * id: forum titles repeat, and the list is shared with every other test.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Forum Admin' where id = ${org.userId}::uuid`);
}

test('the CMS hides a forum discussion with a reason, the forum no longer has it, and Show again puts it back', async ({ page, context }) => {
  const admin = await seedOrg('cms-forum-admin');
  await makeAdmin(admin);
  const poster = await seedOrg('cms-forum-poster');
  const [post] = await withOwner((sql) => sql<{ id: string }[]>`
    insert into forum_posts (country, poster_org_id, author_user_id, author_name, title, body)
    values ('IN', ${poster.orgId}::uuid, ${poster.userId}::uuid, 'Kabir Shah', 'Selling cheap followers, message me', 'Not about costume at all.')
    returning id`);
  const postId = post?.id ?? '';
  expect(postId).not.toBe('');

  await useSession(context, admin);
  await page.goto('/admin/approvals');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByRole('tab', { name: 'Forum' }).click();
  const row = page.locator(`[data-forum="${postId}"]`);
  await expect(row).toHaveAttribute('data-hidden', 'no');
  await expect(row).toContainText('Discussion Selling cheap followers, message me');
  await expect(row).toContainText('Kabir Shah');

  await row.getByTestId('cms-forum-hide').click();
  const confirm = page.getByTestId('cms-confirm');
  await expect(confirm).toContainText('Its replies go with it.');
  await expect(page.getByTestId('cms-confirm-yes')).toBeDisabled();
  await confirm.locator('textarea').pressSequentially('Spam, not about costume');
  await page.getByTestId('cms-confirm-yes').click();
  await expect(row).toHaveAttribute('data-hidden', 'yes');
  await expect(row).toContainText('Hidden');
  const hidden = await withOwner(async (sql) => (await sql<{ hidden: boolean; reason: string | null }[]>`
    select p.hidden_at is not null as hidden,
           (select a.reason from admin_audit a where a.target_id = ${postId} and a.action = 'forum_post.hide') as reason
    from forum_posts p where p.id = ${postId}::uuid`)[0]);
  expect(hidden).toEqual({ hidden: true, reason: 'Spam, not about costume' });

  await row.getByTestId('cms-forum-show').click();
  await confirm.locator('textarea').pressSequentially('Hidden in error');
  await page.getByTestId('cms-confirm-yes').click();
  await expect(row).toHaveAttribute('data-hidden', 'no');
  const shown = await withOwner(async (sql) => (await sql<{ hidden: boolean }[]>`select hidden_at is not null as hidden from forum_posts where id = ${postId}::uuid`)[0]);
  expect(shown).toEqual({ hidden: false });
});
