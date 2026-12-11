/**
 * preview36 PHASE 8: PLANS & PRICING, AND CUSTOMER CARE.
 *
 * What is asserted: the plans carry preview36's prices (Update 5, Prompt 11
 * priced them; tests/plans-billing.spec.ts pins the rest); your use is real —
 * the productions and scripts seeded here, counted by the database in this
 * test, against the plan's limits; "Talk to us" reaches Customer care, whose
 * addresses and hours are the platform's settings (Update 5, Prompt 12) and
 * which prints no phone until one is set — never the design's placeholder
 * number; writing to the team gives the whole draft and says where it went;
 * and Help and Settings reach both pages.
 */
import { expect, test } from '@playwright/test';

import { openHelp, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('plans are priced beside your real use; care shows the platform’s details and drafts to the team', async ({ page, context }) => {
  const org = await seedOrg('plans');
  await useSession(context, org);
  const counted = await withOwner(async (sql) => {
    const [second] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Second feature') returning id`;
    const base = org.orgId.replace(/-/g, '');
    await sql`insert into scripts (org_id, project_id, sha256, source_format, parser_version) values
      (${org.orgId}::uuid, ${org.projectId}::uuid, ${base.padEnd(64, '0')}, 'fountain', 'e2e'),
      (${org.orgId}::uuid, ${org.projectId}::uuid, ${base.padEnd(64, '1')}, 'fountain', 'e2e'),
      (${org.orgId}::uuid, ${second?.id ?? ''}::uuid, ${base.padEnd(64, '2')}, 'fountain', 'e2e')`;
    const [p] = await sql<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${org.orgId}::uuid`;
    const [s] = await sql<{ n: number }[]>`select count(*)::int as n from scripts where org_id = ${org.orgId}::uuid`;
    return { productions: p?.n ?? -1, scripts: s?.n ?? -1 };
  });
  expect(counted).toEqual({ productions: 2, scripts: 3 });

  await page.goto('/plans');
  // The meters are the database's counts, against the Studio trial's limits (sir's 10 December file, 0192):
  // unlimited projects, five team seats, and no scripts meter, since no plan but Gold limits scripts.
  await expect(page.getByTestId('plans-meter-productions')).toHaveAttribute('data-used', String(counted.productions));
  await expect(page.getByTestId('plans-meter-productions')).toHaveAttribute('data-limit', 'none');
  await expect(page.getByTestId('plans-meter-seats')).toHaveAttribute('data-limit', '5');
  await expect(page.getByTestId('plans-meter-scripts')).toHaveCount(0);

  // Priced as sir's 10 December file prices them (0192's catalogue): Starter free, then Studio and Production
  // House; Gold is kept but not offered, so a studio not on it does not see it; Enterprise is "Customisable".
  await expect(page.getByTestId('plan')).toHaveCount(4);
  await expect(page.locator('[data-testid="plan"][data-plan="starter"] [data-testid="plan-price"]')).toHaveText('Free');
  await expect(page.locator('[data-testid="plan"][data-plan="gold"]')).toHaveCount(0);
  for (const [key, price] of [['plus', '₹1,499'], ['platinum', '₹7,999']] as const) {
    await expect(page.locator(`[data-testid="plan"][data-plan="${key}"] [data-testid="plan-price"]`)).toContainText(price);
  }
  await expect(page.getByTestId('plans')).not.toContainText('Price not decided');

  // Talk to us: Customer care, with the team's addresses and hours as the platform sets them (Update 5, Prompt 12).
  await page.getByTestId('plans-talk').click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByTestId('care-contact')).toHaveCount(3);
  for (const key of ['software', 'designer']) await expect(page.locator(`[data-testid="care-contact"][data-contact="${key}"] a`)).toHaveAttribute('href', /^mailto:[^@\s]+@[^@\s]+$/);
  // The design's phone was a placeholder (D19): no phone row until one is set, and never its zeros.
  await expect(page.locator('[data-testid="care-contact"][data-contact="phone"]')).toHaveCount(0);
  await expect(page.getByTestId('care')).not.toContainText('98200');

  // Writing to the team: the whole message, sent, with where its mail is (Update 5, Prompt 7).
  await page.getByTestId('ask-email-subject').pressSequentially('Invoices in two currencies');
  await page.getByTestId('ask-email-message').pressSequentially('Can one bill carry both?');
  await page.getByTestId('ask-email-write').click();
  await expect(page.getByTestId('ask-email-draft')).toContainText('Subject: Invoices in two currencies');
  await expect(page.getByTestId('ask-email-draft')).toContainText('Can one bill carry both?');
  await expect(page.getByTestId('ask-email-sent')).toContainText('To the care team');
  await expect(page.getByTestId('ask-call-form')).toBeVisible();
  await expect(page.getByTestId('care-training')).toContainText('None yet');

  // Help reaches Customer care from any page; Settings reaches Plans.
  await page.goto('/gigs');
  await openHelp(page);
  await expect(page.getByTestId('help-care')).toHaveAttribute('href', '/care');
  // Sir's 7 December Settings: the plan is his Plan & billing section's current-plan card.
  await page.goto('/settings?tab=billing');
  await expect(page.getByTestId('s7set-plan-name')).toHaveText('Studio');
  await expect(page.getByTestId('settings-plan-now')).toHaveText('Trial · 14 days left');
  await page.getByTestId('settings-plans-link').click();
  await expect(page).toHaveURL(/\/plans$/);
});
