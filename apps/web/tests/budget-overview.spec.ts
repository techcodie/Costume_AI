/**
 * THE BUDGETING OVERVIEW (preview36 completion, `renderBA` 15868–15880):
 * headline totals, spend against allocation, paid so far by production, and a
 * card per production with an over-budget badge.
 *
 * Every figure here was written by this file, and is asserted against the
 * arithmetic beside it. A production is counted once however many drafts it
 * holds, so cards, columns and rows are found by their production's id, and
 * the plan a card opens by its draft's id — never by position. The first touch
 * of the page is an auto-retrying expect.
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
  // preview36's first tile label, and its section title for the cards.
  await expect(page.getByTestId('budget-tiles').locator('dt').first()).toHaveText('Projects');
  await expect(page.getByTestId('budget-against-empty')).toBeVisible();
  await expect(page.getByTestId('budget-columns-empty')).toBeVisible();
  const card = page.locator(`[data-testid="budget-card"][data-project="${org.projectId}"]`);
  await expect(card).toHaveAttribute('data-state', 'no-script');
  await expect(card.getByTestId('budget-card-state')).toHaveText('No script yet');
  await expect(card.getByTestId(`budget-card-production-${org.projectId}`)).toHaveAttribute('href', `/projects/${org.projectId}`);
});

test('each production counted once: two drafts add one allocation and both drafts’ payments, totals say how many productions they are from, and the card opens the newest draft’s plan', async ({ page, context }) => {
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
    /*
     * Harbour Lights: TWO DRAFTS of its script, and ₹1,000 allocated — the
     * production's, once. ₹1,000 paid on the old draft and ₹500 on the new
     * one: neither alone is over the allocation, together they are, by ₹500.
     * The old draft is moved a day back, so which is newest is a fact of the
     * fixture rather than of two inserts' timing.
     */
    const harbour = await production('Harbour Lights');
    const hOld = await script(harbour, 60);
    await sql`update scripts set created_at = created_at - interval '1 day' where id = ${hOld}`;
    const hNew = await script(harbour, 61);
    await card(harbour, 100_000); await paid(hOld, 100_000); await paid(hNew, 50_000);
    // Second Feature: one draft, ₹5,000 allocated, ₹200 paid — on track.
    const second = await production('Second Feature'); const ss = await script(second, 62); await card(second, 500_000); await paid(ss, 20_000);
    // Open Tab: a rupee plan with ₹50 paid and no allocation.
    const open = await production('Open Tab'); const os = await script(open, 63); await paid(os, 5_000);
    await sql`insert into budget_plans (script_id, org_id, currency, updated_by) values (${os}, ${org.orgId}, 'INR', ${org.userId}::uuid)`;
    return { harbour, hOld, hNew, second, ss, open, os };
  });

  await page.goto('/budget/overview');
  await pageReady(page);
  // Four productions, three of them with a plan.
  await expect(page.getByTestId('budget-tile-productions')).toHaveText('4');
  await expect(page.getByTestId('budget-tiles')).toContainText('3 with a budget plan');
  // Allocated: ₹1,000 + ₹5,000, Harbour's once for its two drafts, from the two productions that have one.
  const tileOf = (testid: string) => page.locator('.dhome__tile', { has: page.getByTestId(testid) });
  await expect(page.getByTestId('budget-tile-allocated-INR')).toHaveText('₹6,000');
  await expect(tileOf('budget-tile-allocated-INR')).toContainText('from 2 of 3 productions');
  // Paid: ₹1,000 + ₹500 on Harbour's two drafts, ₹200 and ₹50.
  await expect(page.getByTestId('budget-tile-paid-INR')).toHaveText('₹1,750');
  await expect(tileOf('budget-tile-paid-INR')).toContainText('invoices recorded on every draft');
  await expect(page.getByTestId('budget-tile-projected-INR')).toHaveText('₹0');
  await expect(tileOf('budget-tile-projected-INR')).toContainText('from 3 productions');
  await expect(page.getByTestId('budget-tile-remaining-INR')).toHaveText('₹6,000');
  await expect(tileOf('budget-tile-remaining-INR')).toContainText('from 2 of 3 productions');

  // Against the allocation: only what was paid on the two productions with a budget — ₹1,700 of ₹6,000, 28%.
  const against = page.getByTestId('budget-against-INR');
  await expect(against).toContainText('Paid so far, on the 2 productions with a budget');
  await expect(against).toContainText('₹1,700 of ₹6,000 allocated');
  await expect(against).toContainText('28% of the allocation');
  await expect(page.getByTestId('budget-categories-INR-empty')).toBeVisible();

  // One column per production, found by production; Harbour's is drawn as over and says it is two drafts' money.
  const columns = page.getByTestId('budget-columns-INR').locator('[data-project]');
  await expect(columns).toHaveCount(3);
  await expect(page.locator(`.ledger-cols__col[data-project="${ids.harbour}"] .ledger-cols__bar`)).toHaveClass(/is-over/);
  await expect(page.locator(`.ledger-cols__col[data-project="${ids.harbour}"] > title`)).toHaveText('Harbour Lights: ₹1,500 paid across 2 drafts, of ₹1,000 allocated');
  await expect(page.locator(`.ledger-cols__col[data-project="${ids.second}"] .ledger-cols__bar`)).not.toHaveClass(/is-over/);
  await expect(page.locator(`.ledger-cols__col[data-project="${ids.second}"] > title`)).toHaveText('Second Feature: ₹200 paid, of ₹5,000 allocated');

  // One card per production, found by production. Harbour's is its newest draft's plan, with both drafts' payments.
  const cardOf = (projectId: string) => page.locator(`[data-testid="budget-card"][data-project="${projectId}"]`);
  await expect(page.getByTestId('budget-card')).toHaveCount(4);
  const harbour = cardOf(ids.harbour);
  await expect(harbour).toHaveAttribute('data-plan', ids.hNew);
  await expect(harbour).toHaveAttribute('data-drafts', '2');
  await expect(harbour).toHaveAttribute('data-state', 'over');
  await expect(harbour.getByTestId('budget-card-state')).toHaveText('⚠ Over budget');
  await expect(harbour.locator('.ledger-card__sub')).toHaveText('SCRIPT-61.fountain');
  const bullet = harbour.getByTestId(`budget-card-bullet-${ids.harbour}`);
  await expect(bullet).toContainText('Paid so far, across 2 drafts');
  await expect(bullet).toContainText('₹1,500 of ₹1,000 allocated');
  await expect(bullet).toContainText('⚠ Over by ₹500');
  await expect(harbour.locator('.ledger-card__figures')).toContainText('Paid so far, across 2 drafts');
  // The old draft is no card's plan and no row's.
  await expect(page.locator(`[data-plan="${ids.hOld}"]`)).toHaveCount(0);
  await expect(cardOf(ids.second)).toHaveAttribute('data-state', 'on-track');
  await expect(cardOf(ids.second).getByTestId('budget-card-state')).toHaveText('On track');
  await expect(cardOf(ids.second)).not.toContainText('across');
  await expect(cardOf(ids.open)).toHaveAttribute('data-state', 'no-allocation');
  await expect(cardOf(org.projectId)).toHaveAttribute('data-state', 'no-script');

  // The table twin: one row per production, Harbour's paid marked the same way.
  await page.getByTestId('budget-table').locator('summary').click();
  await expect(page.getByTestId('budget-row')).toHaveCount(4);
  await expect(page.locator(`[data-testid="budget-row"][data-project="${ids.harbour}"]`)).toContainText('₹1,500 across 2 drafts');
  await expect(page.locator(`[data-testid="budget-row"][data-project="${ids.second}"]`)).toContainText('₹5,000');

  // Open budget on Harbour's card switches to it and opens its newest draft's plan.
  await harbour.getByTestId(`budget-card-open-${ids.harbour}`).click();
  await expect(page).toHaveURL(new RegExp(`/budget/plan\\?script=${ids.hNew}$`));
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
  await expect(page.getByTestId('budget-columns-INR').locator('[data-project]')).toHaveCount(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow on /budget/overview at 320px').toBeLessThanOrEqual(0);
});
