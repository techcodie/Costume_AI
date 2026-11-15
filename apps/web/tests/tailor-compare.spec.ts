/**
 * COMPARING WORKSHOPS SIDE BY SIDE, from the Tailor Network library.
 *
 * Up to three are picked by their tiles' toggles — a fourth cannot be — and
 * one is let go of from the bar. Side by side, each column is a workshop found
 * by `data-vendor`, and each figure is checked against what the test wrote: the
 * team's reviews, the catalogue's size and what its pieces were charged. The
 * "Highest" mark goes to the better rating only because two workshops have one
 * and they differ; a workshop with no reviews says "No reviews yet", and a
 * catalogue with no prices says so.
 */
import { expect, test, type Page } from '@playwright/test';

import { withSql, workshopIn } from './desk-session';

async function cell(page: Page, row: string, vendorId: string): Promise<ReturnType<Page['locator']>> {
  return page.locator(`[data-testid="compare-dialog"] tr[data-row="${row}"] td[data-vendor="${vendorId}"]`);
}

test('three workshops at most, compared on what your team recorded — the better rating marked', async ({ context, page }) => {
  const w = await workshopIn(context, 'compare');
  const [b, c, d] = await withSql(async (sql) => {
    const ids: string[] = [];
    for (const name of ['Second Needle Row', 'Third Needle Row', 'Fourth Needle Row']) {
      const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, city, created_by)
        values (${w.org.orgId}, ${name}, 'Pune', ${w.org.userId}::uuid) returning id`;
      ids.push(v?.id ?? '');
    }
    await sql`insert into reviews (org_id, vendor_id, rating, comment, created_by) values
      (${w.org.orgId}, ${w.vendorId}, 5, 'On time, every time.', ${w.org.userId}::uuid),
      (${w.org.orgId}, ${ids[0] ?? ''}, 3, null, ${w.org.userId}::uuid)`;
    await sql`insert into library_items (org_id, library, vendor_id, title, price_minor, currency, created_by) values
      (${w.org.orgId}, 'vendor_work', ${w.vendorId}, 'Frock coat', 1400000, 'INR', ${w.org.userId}::uuid),
      (${w.org.orgId}, 'vendor_work', ${w.vendorId}, 'Waistcoat', 600000, 'INR', ${w.org.userId}::uuid)`;
    return ids;
  });
  if (b === undefined || c === undefined || d === undefined) throw new Error('impossible: three vendors inserted');

  await page.goto('/vendors');
  await expect(page.getByTestId('tlib-tile')).toHaveCount(4);
  const toggle = (id: string) => page.locator(`[data-testid="compare-toggle"][data-vendor="${id}"]`);

  await toggle(w.vendorId).click();
  await expect(page.getByTestId('compare-open')).toBeDisabled();
  await expect(page.getByTestId('compare-open')).toHaveText('Pick one more to compare');
  await toggle(b).click();
  await toggle(c).click();
  for (const id of [w.vendorId, b, c]) await expect(toggle(id)).toHaveAttribute('aria-pressed', 'true');
  // Three is the most: the fourth cannot be picked until one is let go of.
  await expect(toggle(d)).toBeDisabled();
  await expect(page.getByTestId('compare-bar')).toContainText('Compare 3 of 3');
  await page.locator(`[data-testid="compare-bar"] li[data-vendor="${c}"] button`).click();
  await expect(toggle(c)).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle(d)).toBeEnabled();

  await page.getByTestId('compare-open').click();
  const dialog = page.getByTestId('compare-dialog');
  await expect(dialog.locator('thead th[data-vendor]')).toHaveCount(2);
  await expect(await cell(page, 'rating', w.vendorId)).toContainText('5.0 of 5 · 1 review');
  await expect(await cell(page, 'rating', b)).toContainText('3.0 of 5 · 1 review');
  await expect((await cell(page, 'rating', w.vendorId)).getByTestId('compare-best')).toHaveText('Highest');
  await expect((await cell(page, 'rating', b)).getByTestId('compare-best')).toHaveCount(0);
  // Neither has delivered anything: equal figures earn no mark.
  await expect(dialog.locator('tr[data-row="delivered"] [data-testid="compare-best"]')).toHaveCount(0);
  await expect(await cell(page, 'pieces', w.vendorId)).toHaveText('2 pieces');
  await expect(await cell(page, 'charged', w.vendorId)).toHaveText('₹6,000 – ₹14,000 · 2 priced');
  await expect(await cell(page, 'pieces', b)).toHaveText('0 pieces');
  await expect(await cell(page, 'charged', b)).toHaveText('No prices recorded');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('compare-open')).toBeFocused();
  await page.getByTestId('compare-clear').click();
  await expect(page.getByTestId('compare-bar')).toHaveCount(0);
});

test('a workshop with no reviews says so, and a lone figure is not called the best', async ({ context, page }) => {
  const w = await workshopIn(context, 'compare-none');
  const other = await withSql(async (sql) => {
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${w.org.orgId}, 'Quiet Needle Row', ${w.org.userId}::uuid) returning id`;
    await sql`insert into reviews (org_id, vendor_id, rating, created_by) values (${w.org.orgId}, ${w.vendorId}, 4, ${w.org.userId}::uuid)`;
    return v?.id ?? '';
  });
  await page.goto('/vendors');
  await expect(page.getByTestId('tlib-tile')).toHaveCount(2);
  await page.locator(`[data-testid="compare-toggle"][data-vendor="${w.vendorId}"]`).click();
  await page.locator(`[data-testid="compare-toggle"][data-vendor="${other}"]`).click();
  await page.getByTestId('compare-open').click();
  await expect(await cell(page, 'rating', other)).toHaveText('No reviews yet');
  await expect(await cell(page, 'rating', w.vendorId)).toContainText('4.0 of 5 · 1 review');
  await expect(page.locator('[data-testid="compare-dialog"] [data-testid="compare-best"]')).toHaveCount(0);
});
