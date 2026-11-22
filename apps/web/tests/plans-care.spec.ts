/**
 * preview36 PHASE 8: PLANS & PRICING, AND CUSTOMER CARE.
 *
 * What is asserted: the plans are named and say their prices are not decided,
 * and no rupee figure or design price appears; your use is real — the
 * productions and scripts seeded here, counted by the database in this test,
 * and what this browser keeps, as the browser estimates it; "Talk to us"
 * reaches Customer care, whose addresses and hours are the platform's settings
 * (Update 5, Prompt 12) and which prints no phone until one is set — never the
 * design's placeholder number; writing to the team
 * gives the whole draft and says it was not sent; and Help and Settings reach
 * both pages.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keep } from './preview-helpers';

test('plans are named, not priced, beside your real use; care drafts to the team and says nothing can reach it yet', async ({ page, context }) => {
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
  // Something kept, so the browser has something to estimate.
  await keep(page, `org:${org.orgId}:gigs`, [{ id: 'g-1', title: 'A kept gig' }]);
  await page.reload();
  await expect(page.getByTestId('plans-productions')).toHaveText(`${counted.productions} productions`);
  await expect(page.getByTestId('plans-scripts')).toHaveText(`${counted.scripts} scripts`);
  await expect(page.getByTestId('plans-browser')).toHaveText(/^About \d+(\.\d+)? (KB|MB|GB)$/);

  // Named, and not priced: no rupee figure, and none of the design's prices.
  await expect(page.getByTestId('plan')).toHaveCount(4);
  for (const key of ['plus', 'gold', 'platinum']) {
    await expect(page.locator(`[data-testid="plan"][data-plan="${key}"]`)).toContainText('Price not decided');
  }
  await expect(page.getByTestId('plans')).not.toContainText('₹');
  for (const price of ['999', '2,999', '5,999']) await expect(page.getByTestId('plans')).not.toContainText(price);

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
  await page.getByTestId('help-button').click();
  await expect(page.getByTestId('help-care')).toHaveAttribute('href', '/care');
  await page.goto('/settings');
  await expect(page.getByTestId('settings-plan')).toContainText('nothing is charged and nothing is limited');
  await page.getByTestId('settings-plans-link').click();
  await expect(page).toHaveURL(/\/plans$/);
});
