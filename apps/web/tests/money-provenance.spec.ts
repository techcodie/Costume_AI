/**
 * ══ EVERY MONEY FIGURE SAYS WHAT IT IS, AND THE TWO KINDS NEVER MEET ══
 *
 * docs/costume-money-2026-10-07.md §2 and §3. Two pages render money —
 * `/costume` (the estimate, in the rate card's currency, beside an org-wide
 * USD meter) and `/budget` (estimate against invoices). These tests audit the
 * DOM rather than the components: every text node carrying a currency symbol
 * must sit inside an element that carries `data-money` and `data-currency`,
 * and no element may carry both symbols in its own text. A figure rendered
 * around `MoneyFigure` is a figure this audit catches.
 *
 * Disciplines, because each has bitten here:
 *   - a count is asserted before anything is asserted over a collection;
 *   - every first touch of async content is an auto-retrying `expect`;
 *   - fallbacks on the far side of a read sit OUTSIDE the permitted range;
 *   - rows are matched by `data-exact` / `data-testid`, never by position.
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import {
  expectBreakdown, fixturePath, OWNER_URL, seedOrg, setRates, useSession, type Seeded,
} from './fixtures';

async function uploadScript(page: Page, name = 'pdf-standard.pdf'): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(name));
  await expectBreakdown(page);
}

/**
 * A SEEDED rate card — `source = 'seed'` — the state the demo ships in and the
 * one every EXAMPLE RATES label exists for. `setRates` writes `source = 'user'`
 * (the column default), which is the other legitimate state.
 */
async function setSeedRates(s: Seeded): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, total_budget, source, created_by
      )
      select ${s.orgId}::uuid, ${s.projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             6000000, 2500000, 800000, 3, 1500, 400000000, 'seed', ${s.userId}::uuid
      from rate_cards where project_id = ${s.projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The audit: symbols → provenance. Runs in the page over the rendered DOM. */
const AUDIT = String.raw`(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const bare = []; const mixed = new Set(); let figures = 0;
  const SYM = /[₹$]/;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.textContent || '';
    if (!SYM.test(text)) continue;
    const el = node.parentElement;
    if (!el) continue;
    // Not rendered text: Next's inline RSC payload is full of "$".
    if (el.closest('script, style, noscript, template')) continue;
    // The sidebar's ₹ is the Budgeting nav icon — a glyph, not a figure.
    if (el.closest('nav, [data-testid="sidebar"], .sidebar')) continue;
    const owner = el.closest('[data-money]');
    if (owner === null) bare.push(text.trim().slice(0, 60));
    else {
      figures += 1;
      if (!owner.getAttribute('data-currency')) bare.push('NO CURRENCY: ' + text.trim().slice(0, 60));
    }
  }
  for (const el of document.querySelectorAll('[data-money]')) {
    const t = el.textContent || '';
    if (t.includes('₹') && t.includes('$')) mixed.add(t.trim().slice(0, 80));
  }
  return { bare, mixed: [...mixed], figures };
})()`;

test.describe('money figures carry their provenance', () => {
  test('/costume: every figure is marked, rounded headline prints its exact, rows sum to the total', async ({ page, context }) => {
    const org = await seedOrg('money-costume');
    await useSession(context, org);
    await setSeedRates(org);
    await uploadScript(page);

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    const rows = page.getByTestId('budget-row-estimate');
    await expect(rows.first()).toBeVisible();
    const n = await rows.count();
    expect(n, 'no costume rows rendered — nothing below is a test').toBeGreaterThan(0);

    /* THE HEADLINE: approx, and the exact beside it. */
    const headline = page.getByTestId('budget-total-figure');
    await expect(headline).toHaveAttribute('data-money', 'estimate');
    await expect(headline).toHaveAttribute('data-currency', 'INR');
    const basis = await headline.getAttribute('data-basis');
    const exactAttr = Number(await headline.getAttribute('data-exact') ?? '-1');
    expect(exactAttr, 'the headline carries no exact figure').toBeGreaterThan(0);
    if (basis === 'approx') {
      await expect(headline).toContainText('≈');
      await expect(page.getByTestId('budget-total-figure-exact')).toContainText(/exactly/);
    } else {
      expect(basis).toBe('exact');
    }

    /* THE ROWS ARE EXACT AND ADD UP TO THE HEADLINE'S EXACT. */
    const exacts = await rows.locator('[data-money]').evaluateAll(
      (els) => els.map((e) => Number(e.getAttribute('data-exact') ?? '-1')),
    );
    expect(exacts.length).toBe(n);
    expect(exacts.every((x) => x > 0), `a row carried no exact figure: ${exacts.join(',')}`).toBe(true);
    const sum = exacts.reduce((a, b) => a + b, 0);
    expect(sum, 'the rows do not sum to the headline').toBe(exactAttr);
    for (const row of await rows.all()) {
      await expect(row.locator('[data-money]')).toHaveAttribute('data-basis', 'exact');
      await expect(row).toHaveAttribute('data-tier', /^(principal|supporting|incidental)$/);
    }

    /* THE BASIS LINE SAYS WHOSE RATES. */
    const basisLine = page.getByTestId('budget-basis');
    await expect(basisLine).toHaveAttribute('data-rate-source', 'seed');
    await expect(basisLine).toContainText(/EXAMPLE RATES/);
    await expect(basisLine).toContainText(/ESTIMATE/);
    await expect(page.getByTestId('budget-seeded-rates')).toBeVisible();

    /* "ENTER YOUR OWN" NAMES A CONTROL THAT EXISTS, in the ok state. */
    const rates = page.getByTestId('budget-rates');
    await expect(rates).toBeVisible();
    await expect(rates).toContainText(/example rates/i);
    await rates.click();
    await expect(page.getByTestId('rate-card-form')).toBeVisible();

    /* And the panel no longer claims it cannot be corrected. */
    await expect(page.getByTestId('budget-readonly')).not.toContainText(/not built/);

    /* THE AUDIT. */
    const audit = await page.evaluate(AUDIT) as { bare: string[]; mixed: string[]; figures: number };
    expect(audit.figures, 'the audit saw no figures — it is not auditing').toBeGreaterThan(n);
    expect(audit.bare, 'currency text with no provenance').toEqual([]);
    expect(audit.mixed, 'an element mixes rupees and dollars').toEqual([]);

    /* THE USD METER IS FENCED, and nothing in the wardrobe panel is in dollars. */
    const region = page.getByTestId('api-spend-region');
    await expect(region).toHaveAttribute('data-currency', 'USD');
    await expect(region.getByTestId('spend-meter')).toHaveAttribute('data-currency', 'USD');
    await expect(region).toContainText(/not wardrobe money/i);
    const panelText = await page.getByTestId('budget-panel').innerText();
    expect(panelText.includes('$'), 'a dollar sign inside the wardrobe panel').toBe(false);
  });

  test('/costume with no rate card: CANNOT ESTIMATE renders no amount and the rates control', async ({ page, context }) => {
    const org = await seedOrg('money-no-rates');
    await useSession(context, org);
    await uploadScript(page);

    await page.goto('/costume');
    await expect(page.getByTestId('budget-cannot-estimate')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('budget-cannot-estimate')).not.toContainText(/garments/);
    await expect(page.getByTestId('budget-cannot-estimate')).toContainText(/costumes? from the parse/);
    const panel = page.getByTestId('budget-panel');
    await expect(panel.locator('[data-money]')).toHaveCount(0);
    await expect(page.getByTestId('budget-enter-rates')).toBeVisible();
    await expect(page.getByTestId('budget-rates')).toContainText(/enter this production/i);
  });

  test('/budget: the difference carries its sign in words, the provenance names the rates, nothing is in dollars', async ({ page, context }) => {
    const org = await seedOrg('money-budget');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);

    await page.goto('/budget');
    const view = page.getByTestId('budgeting');
    await expect(view).toBeVisible({ timeout: 15_000 });
    await expect(view).toHaveAttribute('data-state', 'ok');
    await expect(view).toHaveAttribute('data-currency', 'INR');
    await expect(page.getByTestId('budgeting-provenance')).toHaveAttribute('data-rate-source', 'user');
    await expect(page.getByTestId('budgeting-provenance')).toContainText(/own rate card/);
    await expect(page.getByTestId('budgeting-example-rates')).toHaveCount(0);

    /* Nothing invoiced: the difference is invoiced − estimate, UNDER, and says why. */
    const sign = page.getByTestId('budgeting-difference-sign');
    await expect(sign).toHaveAttribute('data-sign', 'under');
    await expect(sign).toContainText(/no invoice yet/);

    const rows = page.getByTestId('budgeting-row');
    await expect(rows.first()).toBeVisible();
    const n = await rows.count();
    expect(n, 'no rows').toBeGreaterThan(0);
    const estimates = await rows.locator('[data-money="estimate"]').evaluateAll(
      (els) => els.map((e) => Number(e.getAttribute('data-exact') ?? '-1')),
    );
    expect(estimates.length).toBe(n);
    const headline = Number(await page.getByTestId('budgeting-estimate').locator('[data-money]').getAttribute('data-exact') ?? '-1');
    expect(headline).toBeGreaterThan(0);
    expect(estimates.reduce((a, b) => a + b, 0), 'rows do not sum to the estimate').toBe(headline);

    const audit = await page.evaluate(AUDIT) as { bare: string[]; mixed: string[]; figures: number };
    expect(audit.figures).toBeGreaterThan(n);
    expect(audit.bare).toEqual([]);
    expect(audit.mixed).toEqual([]);
    const text = await view.innerText();
    expect(text.includes('$'), 'a dollar sign on the money page').toBe(false);
    await expect(page.getByTestId('budgeting-sign-off')).toHaveAttribute('href', /\/budget\/sign-off\?script=/);
  });

  test('/budget: a draft with no speaking cast is NOTHING TO COST, never ₹0.00', async ({ page, context }) => {
    const org = await seedOrg('money-no-cast');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page, 'text-single-scene.txt');

    await page.goto('/budget');
    const view = page.getByTestId('budgeting');
    await expect(view).toBeVisible({ timeout: 15_000 });
    await expect(view).toHaveAttribute('data-state', 'no-costumes');
    await expect(page.getByTestId('budgeting-no-costumes')).toContainText(/NOTHING TO COST/);
    await expect(view.locator('[data-money]')).toHaveCount(0);
    await expect(page.getByTestId('budgeting-estimate')).toHaveCount(0);
    await expect(page.getByTestId('budgeting-coverage')).toHaveCount(0);
    await expect(page.getByTestId('budgeting-sign-off')).toHaveCount(0);
  });
});
