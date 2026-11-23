/**
 * THE BUDGETING OVERVIEW (preview36 completion, `renderBA` 15868–15880):
 * headline totals, spend against allocation, paid so far by production, and a
 * card per production with an over-budget badge.
 *
 * Every figure here was written by this file, and is asserted against the
 * arithmetic beside it. Cards and columns are found by their production's or
 * plan's id, never by position. The first touch of the page is an
 * auto-retrying expect.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

test('a fresh org: one production, nothing to chart yet, and its card says it has no script', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bov-fresh');
  await page.goto('/budget/overview');
  await pageReady(page);
  await expect(page.getByTestId('budget-tile-productions')).toHaveText('1');
  await expect(page.getByTestId('budget-tiles')).toContainText('0 with a budget plan');
  await expect(page.getByTestId('budget-against-empty')).toBeVisible();
  await expect(page.getByTestId('budget-columns-empty')).toBeVisible();
  const card = page.locator(`[data-testid="budget-card"][data-project="${org.projectId}"]`);
  await expect(card).toHaveAttribute('data-state', 'no-script');
  await expect(card.getByTestId('budget-card-state')).toHaveText('No script yet');
  await expect(card.getByTestId(`budget-card-production-${org.projectId}`)).toHaveAttribute('href', `/projects/${org.projectId}`);
});

test('plans with figures: over by what was paid, on track, no allocation — totals say what they are from, and a card opens its plan', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bov-figures');
  const ids = await withSql(async (sql) => {
    const production = async (title: string): Promise<string> =>
      (await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, ${title}) returning id`)[0]?.id ?? '';
    const script = async (projectId: string, n: number): Promise<string> => (await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version, filename)
      values (${org.orgId}, ${projectId}, ${String(n).padStart(2, '0').repeat(32)}, 'fountain', 'e2e', ${`SCRIPT-${n}.fountain`}) returning id`)[0]?.id ?? '';
    const card = async (projectId: string, totalBudget: number): Promise<void> => {
      await sql`insert into rate_cards (org_id, project_id, version, currency, costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, total_budget, created_by)
        values (${org.orgId}, ${projectId}, 1, 'INR', 600000, 250000, 80000, 1, 1000, ${totalBudget}, ${org.userId}::uuid)`;
    };
    const paid = async (scriptId: string, amount: number): Promise<void> => {
      await sql`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
        values (${org.orgId}, ${scriptId}, 'c:VESNA:p:k1', ${amount}, 'INR', current_date, ${org.userId}::uuid)`;
    };
    // Harbour Lights: ₹1,000 allocated and ₹1,500 already paid — over.
    const harbour = await production('Harbour Lights'); const hs = await script(harbour, 61); await card(harbour, 100_000); await paid(hs, 150_000);
    // Second Feature: ₹5,000 allocated, ₹200 paid — on track.
    const second = await production('Second Feature'); const ss = await script(second, 62); await card(second, 500_000); await paid(ss, 20_000);
    // Open Tab: a rupee plan with ₹50 paid and no allocation.
    const open = await production('Open Tab'); const os = await script(open, 63); await paid(os, 5_000);
    await sql`insert into budget_plans (script_id, org_id, currency, updated_by) values (${os}, ${org.orgId}, 'INR', ${org.userId}::uuid)`;
    return { harbour, hs, second, ss, open, os };
  });

  await page.goto('/budget/overview');
  await pageReady(page);
  // Four productions, three of them with a plan.
  await expect(page.getByTestId('budget-tile-productions')).toHaveText('4');
  await expect(page.getByTestId('budget-tiles')).toContainText('3 with a budget plan');
  // Allocated: ₹1,000 + ₹5,000, from the two plans that have one. Paid: ₹1,500 + ₹200 + ₹50.
  await expect(page.getByTestId('budget-tile-allocated-INR')).toHaveText('₹6,000');
  await expect(page.locator('.dhome__tile', { has: page.getByTestId('budget-tile-allocated-INR') })).toContainText('from 2 of 3 plans');
  await expect(page.getByTestId('budget-tile-paid-INR')).toHaveText('₹1,750');
  await expect(page.getByTestId('budget-tile-remaining-INR')).toHaveText('₹6,000');

  // Against the allocation: only what was paid on the two plans with a budget — ₹1,700 of ₹6,000, 28%.
  const against = page.getByTestId('budget-against-INR');
  await expect(against).toContainText('Paid so far, on the 2 plans with a budget');
  await expect(against).toContainText('₹1,700 of ₹6,000 allocated');
  await expect(against).toContainText('28% of the allocation');
  await expect(page.getByTestId('budget-categories-INR-empty')).toBeVisible();

  // One column per plan, found by plan; Harbour's is drawn as over.
  const columns = page.getByTestId('budget-columns-INR').locator('[data-plan]');
  await expect(columns).toHaveCount(3);
  await expect(page.locator(`[data-plan="${ids.hs}"] .ledger-cols__bar`)).toHaveClass(/is-over/);
  await expect(page.locator(`[data-plan="${ids.ss}"] .ledger-cols__bar`)).not.toHaveClass(/is-over/);

  // The cards, by production.
  const cardOf = (projectId: string) => page.locator(`[data-testid="budget-card"][data-project="${projectId}"]`);
  await expect(page.getByTestId('budget-card')).toHaveCount(4);
  await expect(cardOf(ids.harbour)).toHaveAttribute('data-state', 'over');
  await expect(cardOf(ids.harbour).getByTestId('budget-card-state')).toHaveText('⚠ Over budget');
  await expect(cardOf(ids.harbour).getByTestId(`budget-card-bullet-${ids.hs}`)).toContainText('⚠ Over by ₹500');
  await expect(cardOf(ids.second)).toHaveAttribute('data-state', 'on-track');
  await expect(cardOf(ids.second).getByTestId('budget-card-state')).toHaveText('On track');
  await expect(cardOf(ids.open)).toHaveAttribute('data-state', 'no-allocation');
  await expect(cardOf(org.projectId)).toHaveAttribute('data-state', 'no-script');

  // The table twin carries every plan.
  await page.getByTestId('budget-table').locator('summary').click();
  await expect(page.locator(`[data-testid="budget-row"][data-plan="${ids.ss}"]`)).toContainText('₹5,000');

  // Open budget on another production's card switches to it and opens that plan.
  await cardOf(ids.second).getByTestId(`budget-card-open-${ids.ss}`).click();
  await expect(page).toHaveURL(new RegExp(`/budget\\?script=${ids.ss}$`));
});

test('at 320px nothing on the overview scrolls sideways', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bov-320');
  await withSql(async (sql) => {
    for (const [i, title] of ['A production with a rather long working title', 'Second', 'Third', 'Fourth', 'Fifth'].entries()) {
      const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, ${title}) returning id`;
      const [s] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version)
        values (${org.orgId}, ${p?.id ?? ''}, ${String(70 + i).repeat(32)}, 'fountain', 'e2e') returning id`;
      await sql`insert into rate_cards (org_id, project_id, version, currency, costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, total_budget, created_by)
        values (${org.orgId}, ${p?.id ?? ''}, 1, 'INR', 600000, 250000, 80000, 1, 1000, 123456789, ${org.userId}::uuid)`;
      await sql`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
        values (${org.orgId}, ${s?.id ?? ''}, 'c:VESNA:p:k1', ${(i + 1) * 4_500_000}, 'INR', current_date, ${org.userId}::uuid)`;
    }
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/budget/overview');
  await pageReady(page);
  await expect(page.getByTestId('budget-columns-INR').locator('[data-plan]')).toHaveCount(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow on /budget/overview at 320px').toBeLessThanOrEqual(0);
});
