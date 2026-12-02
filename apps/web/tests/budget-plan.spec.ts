/**
 * THE BUDGET PLAN — the Budget Calculator, per costume, on a fresh organisation.
 *
 * Every costume is found by its `data-change-key`, read from the page after it
 * renders; a line by its `data-line`. Amounts are asserted against arithmetic
 * written out here by hand, not recomputed by the code under test.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, setRates, useSession } from './fixtures';

async function uploadScript(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

/** Set the plan up through the form; buffers as percentages. */
async function setUp(page: Page, buffers: { wastage: string; contingency: string; tax: string }): Promise<void> {
  await page.goto('/budget/plan');
  await expect(page.getByTestId('budget-setup')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('budget-currency').selectOption('INR');
  for (const [name, value] of Object.entries(buffers)) {
    const input = page.locator(`[data-testid="budget-buffer-input"][data-buffer="${name}"]`);
    await input.fill('');
    await input.pressSequentially(value);
  }
  await page.getByTestId('budget-start').click();
  await expect(page.getByTestId('budget-plan')).toBeVisible();
}

/** Any one costume, then its identity: everything after this uses the key. */
async function aCostume(page: Page, notKey?: string): Promise<{ key: string; costume: Locator }> {
  const candidates = notKey === undefined
    ? page.getByTestId('budget-costume')
    : page.locator(`[data-testid="budget-costume"]:not([data-change-key="${notKey}"])`);
  await expect(candidates.first()).toBeVisible();
  const key = await candidates.first().getAttribute('data-change-key');
  if (key === null) throw new Error('a costume row carried no data-change-key');
  return { key, costume: page.locator(`[data-testid="budget-costume"][data-change-key="${key}"]`) };
}

/** A line starts from its category's quick-add button, as a person would add it. */
async function addLine(page: Page, costume: Locator, line: {
  category: string; description: string; quantity: string; unit: string; rate: string;
}): Promise<void> {
  await costume.locator(`[data-testid="budget-quick-add"][data-category="${line.category}"]`).click();
  const form = costume.getByTestId('budget-add-line');
  await expect(form.getByTestId('budget-add-category')).toHaveValue(line.category);
  await expect(form.getByTestId('budget-add-description')).toBeFocused();
  await form.getByTestId('budget-add-description').pressSequentially(line.description);
  await expect(form.getByTestId('budget-add-description')).toHaveValue(line.description);
  await form.getByTestId('budget-add-quantity').fill(line.quantity);
  await form.getByTestId('budget-add-unit').selectOption(line.unit);
  await form.getByTestId('budget-add-rate').fill(line.rate);
  const before = await costume.getByTestId('budget-line').count();
  await form.getByTestId('budget-add-submit').click();
  await expect(costume.getByTestId('budget-line')).toHaveCount(before + 1);
}

test.describe('the budget plan', () => {
  // The per-draft plan moved to /budget/plan when the teacher's Budgeting (2 December 2026) took /budget.
  test('the plan has the overview and the actuals as its other tabs', async ({ page, context }) => {
    const org = await seedOrg('plan-tabs');
    await useSession(context, org);
    await page.goto('/budget/plan');
    // Three since Prompt 2b (preview25): "Across productions" left the sidebar and became a tab here.
    await expect(page.getByTestId('budget-tab')).toHaveCount(3);
    for (const tab of ['overview', 'plan', 'actuals']) {
      await expect(page.locator(`[data-testid="budget-tab"][data-tab="${tab}"]`)).toHaveCount(1);
    }
    await expect(page.locator('[data-testid="budget-tab"][data-tab="plan"]')).toHaveAttribute('aria-current', 'page');
    // A brand-new production: told what to do, not shown an empty calculator.
    await expect(page.getByTestId('breakdown-no-scripts')).toBeVisible();
    await expect(page.getByTestId('budget-plan')).toHaveCount(0);

    await page.locator('[data-testid="budget-tab"][data-tab="actuals"]').click();
    await expect(page).toHaveURL(/\/budget\/actuals$/);
    await expect(page.locator('[data-testid="budget-tab"][data-tab="actuals"]')).toHaveAttribute('aria-current', 'page');
  });

  test('a costume planned line by line, and the buffers built on top add up', async ({ page, context }) => {
    const org = await seedOrg('plan-lines');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);
    await setUp(page, { wastage: '5', contingency: '10', tax: '5' });

    const { costume } = await aCostume(page);
    await costume.getByTestId('budget-costume-toggle').click();
    await addLine(page, costume, { category: 'material', description: 'Handloom cotton', quantity: '4.5', unit: 'm', rate: '1200' });
    await addLine(page, costume, { category: 'tailoring', description: 'Blouse, hand-stitched', quantity: '1', unit: 'pc', rate: '2200' });

    // 4.5 m × ₹1,200 = ₹5,400; plus ₹2,200 of tailoring = ₹7,600 of lines.
    // Wastage 5% of materials only = ₹270. Contingency 10% of ₹7,870 = ₹787.
    // Tax 5% of ₹8,657 = ₹432.85. Total ₹7,600 + 270 + 787 + 432.85 = ₹9,089.85.
    await expect(page.getByTestId('budget-subtotal')).toHaveText('₹7,600');
    await expect(page.getByTestId('budget-wastage')).toHaveText('₹270');
    await expect(page.getByTestId('budget-contingency')).toHaveText('₹787');
    await expect(page.getByTestId('budget-tax')).toHaveText('₹432.85');
    await expect(page.getByTestId('budget-total')).toHaveText('₹9,089.85');
    await expect(page.locator('[data-testid="budget-category"][data-category="material"] [data-testid="budget-category-amount"]'))
      .toHaveText('₹5,400');
    await expect(page.getByTestId('budget-coverage')).toContainText(/^1 of \d+ planned line by line/);
    // With rates, every other costume keeps the rate card's figure, so it projects.
    await expect(page.getByTestId('budget-projected')).toContainText('₹');
    await expect(page.getByTestId('budget-projected')).not.toContainText('Cannot project');
  });

  test('a line is edited; a locked plan cannot change; without rates it will not project', async ({ page, context }) => {
    const org = await seedOrg('plan-lock');
    await useSession(context, org);
    await uploadScript(page);
    await setUp(page, { wastage: '0', contingency: '0', tax: '0' });

    // No rate card: unplanned costumes have no figure, and the page says so
    // rather than projecting a smaller, complete-looking total.
    await expect(page.getByTestId('budget-projected')).toContainText('Cannot project yet');

    const { costume } = await aCostume(page);
    await costume.getByTestId('budget-costume-toggle').click();
    await addLine(page, costume, { category: 'sourcing', description: 'Rented boots', quantity: '1', unit: 'pair', rate: '1500' });
    const line = costume.getByTestId('budget-line');
    const lineId = await line.getAttribute('data-line');
    if (lineId === null) throw new Error('the line carried no data-line');
    const row = costume.locator(`[data-testid="budget-line"][data-line="${lineId}"]`);

    await row.getByTestId('budget-line-edit').click();
    await row.getByTestId('budget-edit-quantity').fill('2');
    await row.getByTestId('budget-line-save').click();
    await expect(row.getByTestId('budget-line-total')).toHaveText('₹3,000');

    await page.getByTestId('budget-lock').click();
    await expect(page.getByTestId('budget-locked-banner')).toBeVisible();
    await expect(costume.getByTestId('budget-add-line')).toHaveCount(0);
    await expect(costume.getByTestId('budget-quick-add')).toHaveCount(0);
    await expect(row.getByTestId('budget-line-edit')).toHaveCount(0);

    // Unlocked, every category can be added to again. The lock closed the open
    // form, so unlocking does not reopen it and pull the cursor down the page.
    await page.getByTestId('budget-lock').click();
    await expect(page.getByTestId('budget-locked-banner')).toHaveCount(0);
    await expect(costume.getByTestId('budget-quick-add')).toHaveCount(4);
    await expect(costume.getByTestId('budget-add-line')).toHaveCount(0);
  });

  test('the allocated budget is set on the page, and lines copy between costumes', async ({ page, context }) => {
    const org = await seedOrg('plan-allocated');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);
    await setUp(page, { wastage: '0', contingency: '0', tax: '0' });

    await page.getByTestId('budget-allocated-edit').click();
    await page.getByTestId('budget-allocated-input').pressSequentially('1000000');
    await page.getByTestId('budget-allocated-save').click();
    await expect(page.getByTestId('budget-allocated')).toContainText('₹10,00,000');
    await expect(page.getByTestId('budget-remaining')).toHaveAttribute('data-state', 'under');

    const a = await aCostume(page);
    await a.costume.getByTestId('budget-costume-toggle').click();
    await addLine(page, a.costume, { category: 'overhead', description: 'Courier to set', quantity: '1', unit: 'lot', rate: '350' });

    const b = await aCostume(page, a.key);
    await b.costume.getByTestId('budget-costume-toggle').click();
    await b.costume.getByTestId('budget-copy-select').selectOption(a.key);
    await b.costume.getByTestId('budget-copy-submit').click();
    await expect(b.costume.getByTestId('budget-line')).toHaveCount(1);
    await expect(page.getByTestId('budget-subtotal')).toHaveText('₹700');
  });

  test('a recorded invoice prints as a voucher, amount in figures and in words', async ({ page, context }) => {
    const org = await seedOrg('plan-voucher');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);
    await setUp(page, { wastage: '0', contingency: '0', tax: '0' });

    // The script and a costume, both read from the page as identities.
    const href = await page.locator('[data-testid="budget-tab"][data-tab="plan"]').getAttribute('href');
    const scriptId = new URL(href ?? '', 'http://x').searchParams.get('script');
    if (scriptId === null) throw new Error('the plan tab carried no script');
    const { key } = await aCostume(page);

    const recorded = await page.evaluate(async ({ scriptId, key }) => {
      const r = await fetch(`/api/scripts/${scriptId}/spend`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          changeKey: key, amountMinor: 220000, currency: 'INR', incurredOn: '2026-11-06',
          payee: 'Kalyani Works', reference: 'INV-2210',
        }),
      });
      const listed = await (await fetch(`/api/scripts/${scriptId}/spend`)).json() as { entries: { id: string; changeKey: string }[] };
      return { status: r.status, ids: listed.entries.filter((e) => e.changeKey === key).map((e) => e.id) };
    }, { scriptId, key });
    expect([200, 201]).toContain(recorded.status);
    expect(recorded.ids.length, 'the invoice was not in the ledger').toBe(1);
    const invoiceId = recorded.ids[0] ?? '';

    await page.goto(`/budget/voucher/${invoiceId}?script=${scriptId}`);
    const voucher = page.getByTestId('voucher');
    await expect(voucher).toHaveAttribute('data-status', 'current');
    await expect(page.getByTestId('voucher-amount')).toHaveText('₹2,200');
    await expect(page.getByTestId('voucher-words')).toHaveText('Rupees Two Thousand Two Hundred only');
    await expect(page.getByTestId('voucher-payee')).toHaveText('Kalyani Works');
    await expect(page.getByTestId('voucher-ref')).toHaveText(`VCH-${invoiceId.slice(0, 8).toUpperCase()}`);
    await expect(page.getByTestId('voucher-stamp')).toHaveCount(0);

    // An id that is not in this script's ledger says so, and prints nothing official.
    await page.goto(`/budget/voucher/00000000-0000-4000-8000-000000000000?script=${scriptId}`);
    await expect(page.getByTestId('voucher-unavailable')).toBeVisible();
    await expect(page.getByTestId('voucher')).toHaveCount(0);
  });
});
