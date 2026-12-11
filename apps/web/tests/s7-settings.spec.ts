/**
 * SIR'S 7 DECEMBER SETTINGS (/settings), in a fresh org — every section, each control's effect read back
 * from the database or the API, rows matched by their identity (data-*), never by position or text.
 *
 *   - his eight sections, in his order; the chosen one is in the address and survives a reload;
 *   - General saves the name, the short name (0181), the phone and a city that is not on his list, and the
 *     side menu greets by the short name; his colour tone and Reduce motion reach the frame;
 *   - Account says when the password was set, from the credential row (here: none);
 *   - Plan & billing draws the studio's plan and the API's plans, and saves the billing profile;
 *   - Usage's meters carry the API's own figures;
 *   - Team lists the studio's members by identity and sends an invitation to this production;
 *   - Notifications' switch writes the e-mail choice;
 *   - Integrations draws no button for what is not connected; Privacy carries the KYC state.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { guestOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

const SECTIONS = ['general', 'account', 'billing', 'usage', 'team', 'privacy', 'notify', 'integ'] as const;
const TITLES = ['General', 'Account', 'Plan & billing', 'Usage', 'Team', 'Privacy', 'Notifications', 'Integrations'];

/** An owner with a confirmed e-mail (inviting waits for one), so every section draws its owner's half. */
async function ownerOrg(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => {
    await sql`update memberships set role = 'owner' where user_id = ${org.userId}::uuid and org_id = ${org.orgId}::uuid`;
    await sql`update users set display_name = 'Ananya Iyer', email_verified_at = now() where id = ${org.userId}::uuid`;
  });
  return org;
}

test.describe('sir’s Settings', () => {
  test('his eight sections, in his order; the chosen one is in the address', async ({ page, context }) => {
    const org = await ownerOrg('s7set-nav');
    await useSession(context, org);
    await page.goto('/settings');
    await pageReady(page);
    const nav = page.locator('[data-testid^="s7set-nav-"]');
    await expect(nav).toHaveCount(SECTIONS.length);
    for (const [i, key] of SECTIONS.entries()) {
      await page.getByTestId(`s7set-nav-${key}`).click();
      await expect(page.getByTestId('s7set-page')).toHaveAttribute('data-section', key);
      await expect(page.getByTestId(`s7set-section-${key}`).locator('h2')).toHaveText(TITLES[i] ?? '');
      await expect(page).toHaveURL(new RegExp(`[?&]tab=${key}(&|$)`));
    }
    await page.reload();
    await expect(page.getByTestId('s7set-page')).toHaveAttribute('data-section', 'integ');
    // The control room's old tab names open the section that holds that work now.
    await page.goto('/settings?tab=close');
    await expect(page.getByTestId('s7set-page')).toHaveAttribute('data-section', 'account');
    await expect(page.getByTestId('ops-close')).toBeVisible();
  });

  test('General saves the profile, and the side menu greets by the short name', async ({ page, context }) => {
    const org = await ownerOrg('s7set-general');
    await useSession(context, org);
    await page.goto('/settings');
    await expect(page.getByTestId('s7set-save')).toBeEnabled();
    await page.getByTestId('s7set-name').fill('');
    await page.getByTestId('s7set-name').pressSequentially('Ananya Raghavan');
    await page.getByTestId('s7set-call-name').fill('');
    await page.getByTestId('s7set-call-name').pressSequentially('Anu');
    await page.getByTestId('s7set-phone').fill('');
    await page.getByTestId('s7set-phone').pressSequentially('+91 98200 11223');
    await page.getByTestId('s7set-city').selectOption('Other');
    await page.getByTestId('s7set-city-other').pressSequentially('Jaipur');
    await expect(page.getByTestId('s7set-call-name')).toHaveValue('Anu');
    await page.getByTestId('s7set-save').click();
    await expect(page.getByTestId('s7set-saved')).toHaveAttribute('role', 'status');

    const row = await withOwner(async (sql) => (await sql<{ display_name: string | null; call_name: string | null; phone: string | null; city: string | null }[]>`
      select display_name, call_name, phone, city from users where id = ${org.userId}::uuid`)[0]);
    expect(row).toEqual({ display_name: 'Ananya Raghavan', call_name: 'Anu', phone: '+91 98200 11223', city: 'Jaipur' });

    await page.reload();
    await expect(page.getByTestId('sidebar-profile-name')).toHaveText("Anu's workspace");
    // A city off his list comes back as Other, with the city beside it — never his first city.
    await expect(page.getByTestId('s7set-city')).toHaveValue('Other');
    await expect(page.getByTestId('s7set-city-other')).toHaveValue('Jaipur');
  });

  test('his colour tone and Reduce motion reach the frame, and stay', async ({ page, context }) => {
    const org = await ownerOrg('s7set-look');
    await useSession(context, org);
    await page.goto('/settings');
    await pageReady(page);
    await page.getByTestId('s7set-tone-A').click();
    await expect(page.getByTestId('studio-frame')).toHaveAttribute('data-tone', 'A');
    await expect(page.getByTestId('s7set-tone-A')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('s7set-motion').click();
    await expect(page.getByTestId('s7set-motion')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('studio-frame')).toHaveClass(/\bsv-reduce-motion\b/);
    await page.reload();
    await pageReady(page);
    await expect(page.getByTestId('studio-frame')).toHaveAttribute('data-tone', 'A');
    await expect(page.getByTestId('studio-frame')).toHaveClass(/\bsv-reduce-motion\b/);
    // The top bar's dot is the same choice.
    await page.getByTestId('studio-tone-C').click();
    await expect(page.getByTestId('s7set-tone-C')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Account says when the password was set, from the credential row', async ({ page, context }) => {
    const org = await ownerOrg('s7set-account');
    const credentials = await withOwner(async (sql) => Number((await sql<{ n: string }[]>`
      select count(*)::text as n from user_credentials where user_id = ${org.userId}::uuid`)[0]?.n ?? '-1'));
    expect(credentials, 'a seeded account has no password').toBe(0);
    await useSession(context, org);
    await page.goto('/settings?tab=account');
    await expect(page.getByTestId('s7set-password')).toContainText('No password is set for this account.');
    await expect(page.getByTestId('s7set-email-state')).toHaveText('Confirmed');
  });

  test('Plan & billing draws the studio’s plan and the API’s plans, and saves the billing profile', async ({ page, context }) => {
    const org = await ownerOrg('s7set-billing');
    await useSession(context, org);
    const plan = await withOwner(async (sql) => (await sql<{ plan: string }[]>`select plan from subscriptions where org_id = ${org.orgId}::uuid`)[0]?.plan ?? '');
    await page.goto('/settings?tab=billing');
    await expect(page.getByTestId('settings-plan')).toHaveAttribute('data-plan', plan);
    const plans = (await (await page.request.get('/api/billing/plans')).json()) as { plans: { key: string; offered: boolean }[] };
    // Starter, free, first as sir draws it; then the plans on offer, and the studio's own even when it is not (0192).
    const shown = plans.plans.filter((p) => p.offered || p.key === plan);
    expect(shown.length).toBeGreaterThan(0);
    await expect(page.getByTestId('s7set-plan')).toHaveCount(shown.length + 1);
    await expect(page.locator('[data-testid="s7set-plan"][data-plan="starter"] [data-testid="s7set-plan-price"]')).toHaveText('Free');
    for (const p of shown) await expect(page.locator(`[data-testid="s7set-plan"][data-plan="${p.key}"]`)).toHaveCount(1);
    await expect(page.getByTestId('billing-no-invoices')).toBeVisible();

    await page.getByTestId('billing-legal-name').pressSequentially('Sunflower Atelier LLP');
    await page.getByTestId('billing-address1').pressSequentially('12 Linking Road');
    await page.getByTestId('billing-city').pressSequentially('Mumbai');
    await page.getByTestId('billing-state').selectOption({ label: 'Maharashtra' });
    await page.getByTestId('billing-pin').pressSequentially('400050');
    await page.getByTestId('billing-save').click();
    await expect(page.getByTestId('billing-saved')).toBeVisible();
    const saved = await withOwner(async (sql) => (await sql<{ legal_name: string; pin: string }[]>`
      select legal_name, pin from billing_profiles where org_id = ${org.orgId}::uuid`)[0]);
    expect(saved).toEqual({ legal_name: 'Sunflower Atelier LLP', pin: '400050' });
  });

  test('Usage’s meters carry the API’s own figures', async ({ page, context }) => {
    const org = await ownerOrg('s7set-usage');
    await useSession(context, org);
    await page.goto('/settings?tab=usage');
    const usage = (await (await page.request.get('/api/usage')).json()) as {
      limits: { credits: number; productions: number | null }; seats: { allowed: number | null; used: number }; usage: { credits: number; productions: number };
    };
    // Sir's 10 December allowance, in credits (0192); the Studio trial limits no productions and five seats.
    expect(usage.limits.credits).toBe(150);
    await expect(page.getByTestId('s7set-meter-generations')).toHaveAttribute('data-used', String(usage.usage.credits));
    await expect(page.getByTestId('s7set-meter-generations')).toHaveAttribute('data-limit', String(usage.limits.credits));
    await expect(page.getByTestId('s7set-meter-seats')).toHaveAttribute('data-used', String(usage.seats.used));
    await expect(page.getByTestId('s7set-meter-seats')).toHaveAttribute('data-limit', String(usage.seats.allowed ?? 'none'));
    await expect(page.getByTestId('s7set-meter-productions')).toHaveAttribute('data-used', String(usage.usage.productions));
    await expect(page.getByTestId('s7set-meter-productions')).toHaveAttribute('data-limit', usage.limits.productions === null ? 'none' : String(usage.limits.productions));
    // The owner's half: the productions, by identity.
    await expect(page.locator(`[data-testid="ops-production"][data-project="${org.projectId}"]`)).toHaveCount(1);
  });

  test('Team lists the members by identity and invites to this production', async ({ page, context }) => {
    const org = await ownerOrg('s7set-team');
    const kavya = await withOwner(async (sql) => {
      const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`kavya-${org.orgId}@e2e.test`}, 'Kavya Rao') returning id`;
      await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${u?.id ?? ''}::uuid, 'designer')`;
      return u?.id ?? '';
    });
    await useSession(context, org);
    await page.goto('/settings?tab=team');
    await expect(page.locator(`[data-testid="ops-person"][data-person="${kavya}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-testid="ops-person"][data-person="${org.userId}"]`).getByTestId('ops-person-role')).toHaveText('Owner');
    await expect(page.locator(`[data-testid="ops-person"][data-person="${kavya}"]`).getByTestId('ops-person-role-select')).toHaveValue('designer');

    const email = `priya-${org.orgId}@e2e.test`;
    await page.getByTestId('s7set-invite-email').pressSequentially(email);
    await page.getByTestId('s7set-invite-role').selectOption('director');
    await page.getByTestId('s7set-invite-send').click();
    await expect(page.getByTestId('s7set-invite-said')).toHaveAttribute('role', 'status');
    const inv = await withOwner(async (sql) => (await sql<{ project_id: string; project_role: string; persona: string }[]>`
      select project_id, project_role, persona from invitations where email = ${email}`)[0]);
    expect(inv).toEqual({ project_id: org.projectId, project_role: 'director', persona: 'director' });
  });

  test('a guest invited to one production is made a team member from Team, and then takes a team seat', async ({ page, context }) => {
    const org = await ownerOrg('s7set-promote');
    const guest = await guestOf(org, { name: 'Meera Pillai', persona: 'designer', role: 'designer' });
    await useSession(context, org);
    const seats = async (): Promise<number> => ((await (await page.request.get('/api/usage')).json()) as { seats: { used: number } }).seats.used;
    await page.goto('/settings?tab=team');
    const row = page.locator(`[data-testid="ops-person"][data-person="${guest.userId}"]`);
    await expect(row.getByTestId('ops-person-make-member')).toHaveValue('guest');
    const before = await seats();
    await row.getByTestId('ops-person-make-member').selectOption('designer');
    await expect(page.getByTestId('ops-people-done')).toHaveText('Made a team member. They now take a team seat.');
    await expect(row.getByTestId('ops-person-role-select')).toHaveValue('designer');
    await expect.poll(() => withOwner(async (sql) => (await sql<{ role: string }[]>`
      select role from memberships where user_id = ${guest.userId}::uuid`)[0]?.role ?? null)).toBe('designer');
    expect(await seats()).toBe(before + 1);
  });

  test('Notifications’ switch writes the e-mail choice, kind by kind', async ({ page, context }) => {
    const org = await ownerOrg('s7set-notify');
    await useSession(context, org);
    await page.goto('/settings?tab=notify');
    const row = page.locator('[data-testid="s7set-notify-kind"][data-kind="discussion"]');
    await expect(row.getByTestId('s7set-notify-email')).toHaveAttribute('aria-checked', 'true');
    await row.getByTestId('s7set-notify-email').click();
    await expect(row.getByTestId('s7set-notify-email')).toHaveAttribute('aria-checked', 'false');
    await expect.poll(() => withOwner(async (sql) => (await sql<{ email: boolean }[]>`
      select email from notification_prefs where user_id = ${org.userId}::uuid and kind = 'discussion'`)[0]?.email ?? null)).toBe(false);
    await page.reload();
    await expect(page.locator('[data-testid="s7set-notify-kind"][data-kind="discussion"]').getByTestId('s7set-notify-email')).toHaveAttribute('aria-checked', 'false');
  });

  test('Integrations draws no button for what is not connected; Privacy carries the KYC state', async ({ page, context }) => {
    const org = await ownerOrg('s7set-integ');
    await useSession(context, org);
    await page.goto('/settings?tab=integ');
    for (const app of ['youtube', 'whatsapp', 'drive', 'calendar']) {
      const row = page.locator(`[data-testid="s7set-app"][data-app="${app}"]`);
      await expect(row).toHaveCount(1);
      await expect(row.getByRole('button')).toHaveCount(0);
    }
    await expect(page.locator('[data-testid="s7set-app"][data-app="pinterest"]').getByTestId('s7set-pinterest-state')).toBeVisible();
    await expect(page.getByTestId('ops-service')).not.toHaveCount(0);

    await page.getByTestId('s7set-nav-privacy').click();
    await expect(page.getByTestId('settings-kyc-status')).toHaveText('Not submitted. Upload your Aadhaar and PAN card to be verified.');
    await expect(page.getByTestId('s7set-legal').getByRole('link', { name: 'Read' })).toHaveCount(4);
  });
});
