/**
 * SIR'S 14 DECEMBER REGISTRATIONS (0206): who registered whom reaches his
 * pages from what the database recorded, and his Instagram brands move
 * through their stages into the Shop's brands.
 *
 *   - a person invited by a costume designer is under that designer on
 *     Costume designers, in the drop-down's role, and on the role's own page
 *     with the designer named; one invited from a production house is under
 *     the house; an account made before it was recorded says Not recorded;
 *   - an Instagram brand is added, invited and onboarded, and the Shop has
 *     its brand afterwards.
 *
 * Recording at sign-up is the API's (apps/api/test/cms-registrations.test.ts);
 * the rows here are written as a sign-up would leave them.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

/* Starts with a letter no uuid has, so a search for it matches these rows and nobody's id. */
const tag = (): string => `q${Math.random().toString(36).slice(2, 7)}`;

async function person(name: string, persona: string, via: string | null, by: string | null, byOrg: string | null): Promise<string> {
  return withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into users (email, display_name, persona, registered_via, registered_by, registered_by_org)
    values (${`${name.toLowerCase().replace(/\s+/g, '.')}@regs.e2e.test`}, ${name}, ${persona}, ${via}, ${by}, ${byOrg}) returning id`)[0]?.id ?? '');
}
async function becomes(s: Seeded, persona: string, name: string, owner: boolean): Promise<void> {
  await withOwner(async (sql) => {
    await sql`update users set persona = ${persona}, display_name = ${name} where id = ${s.userId}::uuid`;
    if (owner) await sql`update memberships set role = 'owner' where user_id = ${s.userId}::uuid and org_id = ${s.orgId}::uuid`;
    if (owner) await sql`update orgs set name = ${name} where id = ${s.orgId}::uuid`;
  });
}

test('each authority lists who it registered, by role, and a role page names the authority', async ({ page, context }) => {
  test.setTimeout(120_000);
  const t = tag();
  const admin = await seedOrg(`regs-admin-${t}`);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  const designer = await seedOrg(`regs-designer-${t}`);
  await becomes(designer, 'designer', `Ritu Designer ${t}`, false);
  const house = await seedOrg(`regs-house-${t}`);
  await becomes(house, 'production', `Lantern Pictures ${t}`, true);
  const cast = await person(`Vesna Cast ${t}`, 'cast', 'invitation', designer.userId, designer.orgId);
  const crew = await person(`Grip Crew ${t}`, 'crew', 'invitation', house.userId, house.orgId);
  const old = await person(`Old Cast ${t}`, 'cast', null, null, null);

  await useSession(context, admin);
  await page.goto('/admin/rcd');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Costume designers');
  // His sidebar: Registrations is open on its own page, and Costume designers' drop-down with it.
  await expect(page.locator('[data-grp="Registrations"]')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('[data-nav-drop="rcd|Cast"]').click();
  await expect(page).toHaveURL(/\/admin\/rcd\?cat=Cast$/);
  await expect(page.locator('[data-nav-drop="rcd|Cast"]')).toHaveClass(/cms-on/);
  await page.getByTestId('acc-search-rcd').pressSequentially(`Ritu Designer ${t}`);
  const row = page.locator(`[data-acc="${designer.userId}"]`);
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('acc-n')).toHaveText('1 registered');
  await row.getByTestId('acc-head').press('Enter');
  await expect(row.locator(`[data-kid="${cast}"]`)).toContainText(`Vesna Cast ${t}`);
  await expect(row.locator('[data-kid]')).toHaveCount(1);

  await page.goto('/admin/rph?cat=Crew');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('acc-search-rph').pressSequentially(`Lantern Pictures ${t}`);
  const houseRow = page.locator(`[data-acc="${house.orgId}"]`);
  await expect(houseRow.getByTestId('acc-n')).toHaveText('1 registered');
  await houseRow.getByTestId('acc-head').press('Enter');
  await expect(houseRow.locator(`[data-kid="${crew}"]`)).toContainText(`Grip Crew ${t}`);

  await page.goto('/admin/rcast');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-rr_rcast').pressSequentially(t);
  const castRow = page.locator(`[data-testid="cms-table-rr_rcast"] tr[data-row="${cast}"]`);
  await expect(castRow).toContainText(`Ritu Designer ${t}`);
  await expect(castRow).toContainText('Costume designer');
  await expect(page.locator(`[data-testid="cms-table-rr_rcast"] tr[data-row="${old}"]`)).toContainText('Not recorded');
  await expect(page.locator('[data-testid="cms-table-rr_rcast"] tbody tr[data-row]')).toHaveCount(2);
});

test('an Instagram brand is added, invited and onboarded into the Shop’s brands', async ({ page, context }) => {
  test.setTimeout(90_000);
  const t = tag();
  const admin = await seedOrg(`insta-admin-${t}`);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  const handle = `loom_${t}`;

  await useSession(context, admin);
  await page.goto('/admin/reginsta');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-add-ri').click();
  await page.locator('#cms-f-handle').pressSequentially(`@${handle}`);
  await page.locator('#cms-f-followers').fill('2400');
  await page.locator('#cms-f-city').pressSequentially('Jaipur');
  await page.getByTestId('cms-form-save').click();
  const idOf = async (): Promise<string> => withOwner(async (sql) => (await sql<{ id: string }[]>`select id from cms_instagram_brands where handle = ${handle}`)[0]?.id ?? '');
  await expect.poll(idOf).not.toBe('');
  const id = await idOf();
  const row = page.locator(`[data-testid="cms-table-ri"] tr[data-row="${id}"]`);
  await expect(row).toContainText('Not contacted');
  await expect(row).toContainText('2,400');
  await row.locator('[data-action="Send invite"]').click();
  await expect(row).toContainText('Invited');
  await row.locator('[data-action="Onboard as brand"]').click();
  await expect(row).toContainText('Onboarded');
  await expect.poll(async () => withOwner(async (sql) => (await sql<{ channel: string; status: string }[]>`
    select b.channel, b.status from cms_instagram_brands i join cms_brands b on b.id = i.brand_id where i.id = ${id}::uuid`)[0] ?? null))
    .toEqual({ channel: 'instagram', status: 'pending' });
});
