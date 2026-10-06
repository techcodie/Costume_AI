/**
 * ══ THE PRODUCER SIGN-OFF SHEET ══
 *
 * docs/costume-money-2026-10-07.md §4. `/budget/sign-off` prints the estimate
 * by tier and by character with the rate card's version and source at the top,
 * what was invoiced, and every exclusion counted with its denominator. These
 * tests hold the arithmetic the sheet claims — the tier rows sum to the total,
 * the character rows sum to the same total, the coverage's denominator is the
 * costume count — and the refusals: signed out, no rate card, example rates.
 */
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import {
  expectBreakdown, fixturePath, OWNER_URL, seedOrg, setRates, useSession, type Seeded,
} from './fixtures';

async function uploadScript(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

/** The uploaded draft, BY FILENAME — the org has one, and a position is not an identity. */
async function draftId(page: Page): Promise<string> {
  const listed = await page.request.get('/api/drafts');
  expect(listed.ok()).toBe(true);
  const body = await listed.json() as { scripts: { id: string; filename: string | null }[] };
  const draft = body.scripts.find((s) => s.filename === 'pdf-standard.pdf');
  if (draft === undefined) throw new Error('the uploaded draft is not listed');
  return draft.id;
}

/** One invoice on a live costume, written as the ledger would store it. */
async function invoice(page: Page, s: Seeded, scriptId: string, amountMinor: number): Promise<string> {
  const budget = await page.request.get(`/api/scripts/${scriptId}/budget`);
  expect(budget.ok()).toBe(true);
  const body = await budget.json() as { costumes: { id: string; character: string; changeKey?: string }[] };
  expect(body.costumes.length, 'no costumes derived').toBeGreaterThan(0);
  const target = body.costumes.find((c) => typeof c.changeKey === 'string');
  if (target?.changeKey === undefined) throw new Error('no costume carries a change key');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into wardrobe_spend (org_id, script_id, kind, change_key, amount_minor, currency,
                                  payee, reference, incurred_on, note, created_by)
      values (${s.orgId}::uuid, ${scriptId}::uuid, 'invoice', ${target.changeKey}, ${amountMinor}, 'INR',
              'Atelier Ltd', 'INV-SIGNOFF-1', '2026-09-30', 'e2e', ${s.userId}::uuid)`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  return target.character;
}

async function seedRates(s: Seeded): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (org_id, project_id, version, currency, costume_principal,
                              costume_supporting, costume_incidental, principal_count,
                              buffer_bps, total_budget, source, created_by)
      select ${s.orgId}::uuid, ${s.projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             6000000, 2500000, 800000, 3, 1500, 400000000, 'seed', ${s.userId}::uuid
      from rate_cards where project_id = ${s.projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const sumAttr = async (rows: ReturnType<Page['getByTestId']>, attr: string): Promise<number> => {
  const values = await rows.evaluateAll(
    (els, a) => els.map((e) => Number(e.getAttribute(a) ?? '-1')), attr,
  );
  expect(values.every((v) => v >= 0), `a row carried no ${attr}: ${values.join(',')}`).toBe(true);
  return values.reduce((n, v) => n + v, 0);
};

test.describe('the wardrobe sign-off sheet', () => {
  test('by tier and by character both sum to the total; coverage carries the derivation’s denominator; the kind line says not a quotation', async ({ page, context }) => {
    const org = await seedOrg('signoff-sums');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);
    const id = await draftId(page);
    const invoicedFor = await invoice(page, org, id, 750000);

    await page.goto(`/budget/sign-off?script=${id}`);
    const sheet = page.getByTestId('signoff-sheet');
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await expect(sheet).toHaveAttribute('data-state', 'ok');
    await expect(sheet).toHaveAttribute('data-currency', 'INR');
    await expect(page.getByTestId('signoff-kind')).toContainText(/not a quotation/i);
    await expect(page.getByTestId('signoff-kind')).toHaveAttribute('data-rate-source', 'user');
    await expect(page.getByTestId('signoff-rate-card')).toContainText(/version 1 · entered by this production · INR/);

    /* THE TOTAL, and the tier rows that make it. */
    const total = Number(await page.getByTestId('signoff-total').getAttribute('data-exact') ?? '-1');
    expect(total).toBeGreaterThan(0);
    const tierRows = page.getByTestId('signoff-tier-row');
    await expect(tierRows.first()).toBeVisible();
    const tiers = await tierRows.count();
    expect(tiers, 'no tier rows').toBeGreaterThan(0);
    expect(await sumAttr(tierRows, 'data-total'), 'tier rows do not sum to the total').toBe(total);
    const tierSum = page.getByTestId('signoff-tier-sum');
    await expect(tierSum).toHaveAttribute('data-total', String(total));
    const costumes = Number(await tierSum.getAttribute('data-costumes') ?? '-1');
    expect(costumes).toBeGreaterThan(0);
    expect(await sumAttr(tierRows, 'data-costumes')).toBe(costumes);
    /* No tier is worth more than the whole. */
    const perTier = await tierRows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-total') ?? '-1')));
    expect(perTier.every((t) => t <= total)).toBe(true);

    /* THE CHARACTER ROWS SUM TO THE SAME TOTAL. */
    const charRows = page.getByTestId('signoff-character-row');
    await expect(charRows.first()).toBeVisible();
    const chars = await charRows.count();
    expect(chars, 'no character rows').toBeGreaterThan(0);
    expect(chars, 'more characters than costumes').toBeLessThanOrEqual(costumes);
    expect(await sumAttr(charRows, 'data-estimate'), 'character rows do not sum to the total').toBe(total);
    await expect(page.getByTestId('signoff-character-sum')).toHaveAttribute('data-estimate', String(total));

    /* COVERAGE: 1 of N, and N is the costume count from the derivation. */
    await expect(page.getByTestId('signoff-coverage')).toContainText(`1 of ${costumes} costumes`);
    await expect(page.getByTestId('signoff-invoiced').locator('..')).toContainText('₹7,500.00');
    /* The invoiced character's row says so, and the sign is in words. */
    const invoicedRow = page.locator(`[data-testid="signoff-character-row"][data-character="${invoicedFor}"]`);
    await expect(invoicedRow).toHaveCount(1);
    await expect(invoicedRow).toContainText(/under estimate|over estimate|on estimate/);
    await expect(page.getByTestId('signoff-difference-sign')).toHaveAttribute('data-sign', 'under');
    await expect(page.getByTestId('signoff-difference-sign')).toContainText(/not a variance/);

    /* EXCLUSIONS, counted with their denominators even at zero. */
    await expect(page.getByTestId('signoff-invoice-counts')).toContainText(/Invoices recorded on this draft: 1 · attached to a current costume: 1 · naming a costume that no longer exists: 0/);
    await expect(page.getByTestId('signoff-not-costed')).toContainText(new RegExp(`Costumes not costed: 0 of ${costumes}`));

    /* Signatures are pencil lines; no name is printed. */
    await expect(page.getByTestId('signoff-signatures')).toContainText(/Producer/);
    await expect(page.getByTestId('signoff-signatures')).toContainText(/Costume supervisor/);

    /* NO DOLLARS, and every figure provenanced. */
    const text = await sheet.innerText();
    expect(text.includes('$')).toBe(false);
    const bare = await page.evaluate(String.raw`(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = [];
      while (w.nextNode()) { const t = w.currentNode.textContent || ''; if (!t.includes('₹')) continue;
        const el = w.currentNode.parentElement; if (!el || el.closest('script, style, noscript, template')) continue;
        if (!el.closest('[data-money]')) out.push(t.trim().slice(0, 60)); }
      return out; })()`) as string[];
    expect(bare).toEqual([]);

    /* ON PAPER: no sidebar (the route mounts no PageShell) and the toolbar is hidden. */
    await expect(page.locator('nav')).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('print-now')).toBeHidden();
    await expect(page.getByTestId('signoff-by-tier')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    await expect(page.getByTestId('print-now')).toBeVisible();
  });

  test('example rates are named on the title line and in the rate card row', async ({ page, context }) => {
    const org = await seedOrg('signoff-seeded');
    await useSession(context, org);
    await seedRates(org);
    await uploadScript(page);
    const id = await draftId(page);

    await page.goto(`/budget/sign-off?script=${id}`);
    await expect(page.getByTestId('signoff-sheet')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('signoff-kind')).toHaveAttribute('data-rate-source', 'seed');
    await expect(page.getByTestId('signoff-kind')).toContainText(/EXAMPLE RATES/);
    await expect(page.getByTestId('signoff-kind')).toContainText(/not a quotation/i);
    await expect(page.getByTestId('signoff-rate-card')).toContainText(/EXAMPLE RATES \(seeded\)/);
    await expect(page.getByTestId('signoff-rates')).toContainText(/principal ₹60,000 · supporting ₹25,000 · incidental ₹8,000/);
    await expect(page.getByTestId('signoff-principals')).toContainText(/^3 — entered on the rate card/);
    await expect(page.getByTestId('signoff-buffer-rate')).toContainText(/15% of each costume/);
  });

  test('with no rate card the sheet refuses, prints no amount, and still counts the invoices', async ({ page, context }) => {
    const org = await seedOrg('signoff-no-rates');
    await useSession(context, org);
    await uploadScript(page);
    const id = await draftId(page);

    await page.goto(`/budget/sign-off?script=${id}`);
    const sheet = page.getByTestId('signoff-sheet');
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await expect(sheet).toHaveAttribute('data-state', 'cannot-estimate');
    await expect(page.getByTestId('signoff-cannot-estimate')).toContainText(/CANNOT ESTIMATE/);
    await expect(page.getByTestId('signoff-kind')).toContainText(/NO RATE CARD/);
    await expect(sheet.locator('[data-money]')).toHaveCount(0);
    await expect(page.getByTestId('signoff-invoice-counts')).toContainText(/Invoices recorded on this draft: 0/);
    await expect(page.getByTestId('signoff-by-tier')).toHaveCount(0);
  });

  test('the sheet is reachable from /budget, and the back link returns there', async ({ page, context }) => {
    const org = await seedOrg('signoff-reach');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);

    await page.goto('/budget');
    await expect(page.getByTestId('budgeting')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budgeting-sign-off').click();
    await expect(page).toHaveURL(/\/budget\/sign-off\?script=/);
    await expect(page.getByTestId('signoff-sheet')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('print-back').click();
    await expect(page).toHaveURL(/\/budget\?script=/);
  });
});
