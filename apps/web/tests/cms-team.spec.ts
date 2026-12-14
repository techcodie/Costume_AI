/**
 * SIR'S 14 DECEMBER TEAM MANAGEMENT (0209): the super admin gives a person
 * their own login and picks the sections they can open; the API holds them to
 * those sections, and the sidebar lists nothing else.
 *
 *   - the super admin adds a member on his page, and what is stored is what was
 *     picked, with only the last four digits of the Aadhaar number;
 *   - "Preview as" draws the panel as theirs, refuses a page outside it with
 *     his sentence, and Exit preview gives the whole panel back;
 *   - a team member signed in sees their sections only, and the API refuses
 *     the rest (the refusal is the point; the sidebar is a courtesy);
 *   - every page of the sidebar is a section the super admin can pick.
 */
import { expect, test } from '@playwright/test';

import { NAV, SUPER_ADMIN_ONLY } from '../components/cms/nav';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/* Starts with a letter no uuid has, so a search for it matches these rows and nobody's id. */
const tag = (): string => `q${Math.random().toString(36).slice(2, 7)}`;

async function superAdmin(label: string): Promise<Awaited<ReturnType<typeof seedOrg>>> {
  const admin = await seedOrg(label);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  return admin;
}

test('every sidebar page is a section the super admin can pick', async () => {
  const keys = await withOwner(async (sql) => (await sql<{ key: string }[]>`select key from cms_sections`).map((r) => r.key));
  const pages = NAV.flatMap(([, items]) => items.map((i) => i.k)).filter((k) => !SUPER_ADMIN_ONLY.includes(k));
  expect(pages.length).toBeGreaterThan(30);
  expect(pages.filter((k) => !keys.includes(k))).toEqual([]);
});

test('the super admin adds a team member, and previews the panel as them', async ({ page, context }) => {
  test.setTimeout(120_000);
  const t = tag();
  const admin = await superAdmin(`team-admin-${t}`);
  const email = `vesna.${t}@team.e2e.test`;
  const name = `Vesna ${t}`;
  const total = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from cms_sections`)[0]?.n ?? -1);
  expect(total).toBeGreaterThan(30);

  await useSession(context, admin);
  await page.goto('/admin/team');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Team management');
  await expect(page.locator('[data-nav="team"]')).toHaveClass(/cms-on/);
  await expect(page.getByTestId('team-members')).toBeVisible();

  await page.getByTestId('cms-add-tm').click();
  await expect(page.getByTestId('team-edit')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Team member');
  await expect(page.locator('[data-nav="team"]')).toHaveClass(/cms-on/);
  await page.locator('#tm-name').pressSequentially(name);
  await page.locator('#tm-roleTitle').pressSequentially('Customer support lead');
  await page.locator('#tm-email').pressSequentially(email);
  await page.locator('#tm-mobile').pressSequentially('98765 43210');
  await page.locator('#tm-aadhaar').pressSequentially('234567890123');
  await expect(page.locator('#tm-aadhaar')).toHaveValue('2345 6789 0123');
  await page.locator('#tm-pan').pressSequentially('abcde1234f');
  await expect(page.locator('#tm-pan')).toHaveValue('ABCDE1234F');
  await page.locator('#tm-kyc').selectOption('verified');

  // His Accounts preset, less the Shop, plus Subscriptions.
  await page.locator('[data-tmpre="Accounts"]').click();
  await expect(page.getByTestId('team-access-count')).toHaveText(`4 of ${total} sections`);
  await page.locator('[data-tacc="shop"]').uncheck();
  await page.locator('[data-tacc="subs"]').check();
  await expect(page.getByTestId('team-access-count')).toHaveText(`4 of ${total} sections`);
  await expect(page.locator('[data-tacc="shop"]')).not.toBeChecked();

  await page.locator('[data-tday="Sat"]').click();
  await expect(page.locator('[data-tday="Sat"]')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#tm-salary').pressSequentially('42000');
  await page.getByTestId('team-save').click();
  await expect(page.getByTestId('team-invited')).toBeVisible();
  await expect(page.getByTestId('team-invited')).toContainText(email);
  await expect(page).toHaveURL(/\/admin\/team$/);
  await page.keyboard.press('Escape');

  const stored = await withOwner(async (sql) => {
    const [p] = await sql<{ sections: string[]; days: string[]; pan: string; last4: string; kyc: string; salary: string; mobile: string }[]>`
      select sections, work_days as days, pan, aadhaar_last4 as last4, kyc_status as kyc, salary_minor::text as salary, mobile
      from cms_team_profiles where email = ${email}`;
    const [i] = await sql<{ role: string }[]>`select role from cms_admin_invites where email = ${email}`;
    return { p, role: i?.role ?? null };
  });
  expect(stored.p === undefined ? null : [...stored.p.sections].sort()).toEqual(['analytics', 'market', 'orders', 'subs']);
  expect(stored.p?.days).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  expect(stored.p?.pan).toBe('ABCDE1234F');
  expect(stored.p?.last4).toBe('0123');
  expect(stored.p?.kyc).toBe('verified');
  expect(stored.p?.salary).toBe('4200000');
  expect(stored.p?.mobile).toBe('9876543210');
  expect(stored.role).toBe('team');

  await page.getByTestId('cms-search-tm').pressSequentially(name);
  const row = page.locator(`[data-row="invite:${email}"]`);
  await expect(row).toContainText('Invite sent');
  await expect(row).toContainText(`4 of ${total} sections`);
  await expect(row).toContainText('Mon to Fri · 10:00 to 19:00');
  await expect(row).toContainText('₹42,000 / month');
  await expect(row).toContainText('Verified');
  await expect(row).toContainText('Invited');

  // His "Preview as": their sidebar, his bar, and the first page they have.
  await row.locator('[data-action="Preview as"]').click();
  await expect(page.getByTestId('cms-preview-bar')).toContainText(`Viewing as ${name}, 4 sections`);
  // His preview opens the first item of the first group left (NAV[0][1][0][0]): Orders and payments, which his 14 December
  // Overview lists before Usage analytics.
  await expect(page).toHaveURL(/\/admin\/orders$/);
  // His groups fold: only the two holding their sections are listed.
  await expect(page.locator('[data-grp]')).toHaveCount(2);
  // Orders and payments is in Overview and in Commerce, as in his file, and his inGrp opens every group holding the page.
  await expect(page.locator('[data-grp="Overview"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-grp="Commerce"]')).toHaveAttribute('aria-expanded', 'true');
  // A group folds by hand and opens again.
  await page.locator('[data-grp="Commerce"]').click();
  await expect(page.locator('[data-grp="Commerce"]')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('[data-grp="Commerce"]').click();
  await expect(page.locator('[data-grp="Commerce"]')).toHaveAttribute('aria-expanded', 'true');
  // Their four sections, Orders and payments listed in both groups.
  await expect(page.locator('[data-nav]')).toHaveCount(5);
  await expect(page.locator('[data-nav="orders"]')).toHaveCount(2);
  for (const k of ['analytics', 'subs', 'market']) await expect(page.locator(`[data-nav="${k}"]`)).toBeVisible();
  await expect(page.getByTestId('cms-global-search')).toHaveCount(0);

  // A page outside them is refused with his sentence, and the panel goes back to the first page they have.
  await page.locator('[data-nav="subs"]').click();
  await expect(page.getByTestId('cms-title')).toHaveText('Subscriptions');
  await page.locator('[data-sptab="plan"]').click();
  await page.locator('[data-plan="plus"]').getByRole('link', { name: 'Edit plan' }).click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: `This section is not part of ${name.split(' ')[0] ?? ''}’s access` })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/orders$/);

  await page.getByTestId('cms-preview-bar').getByRole('button', { name: 'Exit preview' }).click();
  await expect(page).toHaveURL(/\/admin\/team$/);
  await expect(page.getByTestId('cms-preview-bar')).toHaveCount(0);
  // Every group is listed again, and Team management with it.
  await expect(page.locator('[data-grp="People"]')).toBeVisible();
  await expect(page.locator('[data-grp]')).toHaveCount(NAV.length);
  await expect(page.locator('[data-nav="team"]')).toBeVisible();
});

test('a team member sees their sections only, and the API refuses the rest', async ({ page, context }) => {
  test.setTimeout(120_000);
  const t = tag();
  const admin = await superAdmin(`team-boss-${t}`);
  const member = await seedOrg(`team-member-${t}`);
  await withOwner(async (sql) => {
    const [u] = await sql<{ email: string }[]>`
      update users set is_platform_admin = true, admin_role = 'team', email_verified_at = now(), display_name = ${`Dragutin ${t}`}
      where id = ${member.userId}::uuid returning lower(email) as email`;
    await sql`insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
      values (${u?.email ?? ''}, 'Accounts', ${['orders', 'subs']}, 'pending', ${['Mon', 'Tue']}, '10:00', '18:00', 'Office', 0, '1st',
        ${admin.userId}::uuid, ${admin.userId}::uuid)`;
  });

  await useSession(context, member);
  // The first page of a visit moves without a word: the Dashboard is not theirs; Orders and payments, first in his
  // Overview, is.
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Orders and payments');
  // Overview and Commerce both hold the page they are on, so both are listed and open.
  await expect(page.locator('[data-grp]')).toHaveCount(2);
  await expect(page.locator('[data-grp="Overview"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-grp="Commerce"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-nav]')).toHaveCount(3);
  await expect(page.locator('[data-nav="orders"]')).toHaveCount(2);
  await expect(page.locator('[data-nav="subs"]')).toBeVisible();
  await expect(page.getByTestId('cms-global-search')).toHaveCount(0);
  await page.locator('[data-nav="subs"]').click();
  await expect(page).toHaveURL(/\/admin\/subs$/);
  await expect(page.getByTestId('subs-paying')).toBeVisible();

  // The refusal is the API's.
  for (const path of ['/api/admin/cms/users', '/api/admin/cms/team', '/api/admin/cms/settings', '/api/admin/cms/dashboard']) {
    const r = await page.request.get(path);
    expect(r.status(), path).toBe(403);
    expect(((await r.json()) as { error?: string }).error, path).toBe('This section is not part of your access.');
  }
  expect((await page.request.get('/api/admin/cms/subscriptions')).status()).toBe(200);
  expect((await page.request.get('/api/admin/cms/orders')).status()).toBe(200);

  // A page outside their sections, reached from inside the panel, says so and goes back to the first one they have.
  await page.locator('[data-sptab="plan"]').click();
  await page.locator('[data-plan="plus"]').getByRole('link', { name: 'Edit plan' }).click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'This section is not part of your access' })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/orders$/);
});
