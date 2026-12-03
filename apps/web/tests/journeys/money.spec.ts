/**
 * ══ J.7 MONEY IN AND OUT — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation and one designer. After the first page the walk moves
 * only by clicking — the ⌘K palette, tabs, rail chips, row links — so a missing
 * link fails at the step that needed it.
 *
 *   1  a budget plan for a costume: a line on that costume's change
 *   2  a workshop's quote, then a purchase order, on the workshop's profile
 *   3  a paper bill recorded on the costume's ledger, from the Actuals tab,
 *      naming the workshop; the actual appears on the production, the costume,
 *      the character and the workshop ("What was paid to it"), in one currency
 *   4  its payment voucher prints
 *
 * The production's script is seeded (three scenes, VESNA in each) with one
 * costume on her first change, as portals.spec.ts seeds a world: this journey
 * is about money, not parsing. Records are addressed by identity — the change
 * key, the workshop's id, the costume's id — never by a position.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { withSql } from '../desk-session';
import { clickSideItem, seedOrg, setRates, useSession } from '../fixtures';

/** ⌘K, type, and open the result with this identity. */
async function palette(page: Page, query: string, result: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('cmdk-input')).toBeFocused();
  await page.getByTestId('cmdk-input').pressSequentially(query);
  await page.locator(`[data-result="${result}"]`).click();
}

/** One currency on a rail section's money: exactly one total, in INR, carrying this amount. */
async function paidInRupees(page: Page, section: string, amount: string): Promise<void> {
  const totals = page.getByTestId('connected').locator(`[data-section="${section}"]`).getByTestId(`conn-${section}-totals`);
  await expect(totals.locator('[data-currency]')).toHaveCount(1);
  await expect(totals.locator('[data-currency="INR"]')).toHaveCount(1);
  await expect(totals.getByTestId(`conn-${section}-actual-INR`)).toContainText(amount);
}

test('J.7 money in and out: plan, quote, order, a paper bill, the actual everywhere, the voucher — by clicking', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('j7-money');
  await useSession(context, org);
  await setRates(org.orgId, org.projectId, org.userId);
  const vendorId = randomUUID();
  const vendorName = 'Kala Stitch House';
  const fingerprints = [0, 1, 2].map(() => randomBytes(16).toString('hex'));
  const { vesna, costume } = await withSql(async (sql) => {
    await sql`insert into vendors (id, org_id, name, city, phone, created_by)
      values (${vendorId}, ${org.orgId}, ${vendorName}, 'Pune', '+91 98220 22222', ${org.userId}::uuid)`;
    const [script] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`;
    const characterId = c?.id ?? '';
    for (const [i, fp] of fingerprints.entries()) {
      const [scene] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${1000 * (i + 1)}, ${fp},
          ${`sfp-${fp}`}, 0, ${`INT. WAR ROOM ${i + 1} - NIGHT`}, ${sql.array(['WAR ROOM'])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`;
      await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${characterId}::uuid, 'VESNA', true, true, 2)`;
    }
    const [look] = await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${characterId}::uuid, 'War room tunic', ${`p:${fingerprints[0] ?? ''}`}) returning id`;
    return { vesna: characterId, costume: look?.id ?? '' };
  });
  const changeKey = `c:VESNA:p:${fingerprints[0] ?? ''}`;

  await page.goto('/projects');
  // ⌘K is answered once React has hydrated; the sidebar's menu button is enabled at that moment.
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();

  // 1 · A budget plan, with a line on this costume's change.
  // The plan, line by line, is at /budget/plan since the teacher's Budgeting page took /budget.
  await palette(page, 'Budget plan', 'page:budget');
  await expect(page).toHaveURL(/\/budget\/plan$/);
  await expect(page.getByTestId('budget-setup')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('budget-currency').selectOption('INR');
  for (const [name, value] of [['wastage', '10'], ['contingency', '10'], ['tax', '18']] as const) {
    const input = page.locator(`[data-testid="budget-buffer-input"][data-buffer="${name}"]`);
    await input.fill('');
    await input.pressSequentially(value);
  }
  await page.getByTestId('budget-start').click();
  await expect(page.getByTestId('budget-plan')).toBeVisible();
  const planned = page.locator(`[data-testid="budget-costume"][data-change-key="${changeKey}"]`);
  await expect(planned).toHaveCount(1);
  await planned.getByTestId('budget-costume-toggle').click();
  await planned.locator('[data-testid="budget-quick-add"][data-category="tailoring"]').click();
  const line = planned.getByTestId('budget-add-line');
  await line.getByTestId('budget-add-description').pressSequentially('Tunic, lined');
  await line.getByTestId('budget-add-quantity').fill('');
  await line.getByTestId('budget-add-quantity').pressSequentially('2');
  await line.getByTestId('budget-add-unit').selectOption('pc');
  await line.getByTestId('budget-add-rate').pressSequentially('9500');
  await line.getByTestId('budget-add-submit').click();
  await expect(planned.getByTestId('budget-line')).toHaveCount(1);

  // 2 · The workshop's quote, then a purchase order — on its profile, opened from the palette.
  await palette(page, 'Kala Stitch', `vendor:${vendorId}`);
  await expect(page).toHaveURL(new RegExp(`/vendors/${vendorId}$`));
  await page.getByTestId('tprof-tab-budgeting').click();
  await expect(page).toHaveURL(new RegExp(`/vendors/${vendorId}/budgeting$`));
  // The quotes sit in a fold under the budget lines; it is opened by its summary.
  await page.getByTestId('quotes-fold').locator('summary').click();
  await expect(page.getByTestId('quotes-fold')).toHaveAttribute('open', '');
  await page.getByTestId('quote-new-title').pressSequentially('War room tunic, two pieces');
  await page.getByTestId('quote-new').click();
  await expect(page.getByTestId('quote-total')).toBeVisible();
  await page.getByTestId('quote-add-label-labor').pressSequentially('Cutting and stitching');
  await page.getByTestId('quote-add-amount-labor').pressSequentially('18500');
  await page.getByTestId('quote-add-labor').click();
  await expect(page.getByTestId('quote-line')).toHaveCount(1);
  await expect(page.getByTestId('quote-total')).toContainText('18,500');

  // The hero's New Order opens the profile's orders with the form out.
  await page.getByTestId('tprof-new-order').click();
  await expect(page).toHaveURL(new RegExp(`/vendors/${vendorId}\\?order=new`));
  const orders = page.getByTestId('vendor-orders');
  await expect(orders.getByTestId('order-form')).toBeVisible();
  await orders.getByTestId('order-title').pressSequentially('War room tunic, make');
  await orders.getByTestId('order-line-description').pressSequentially('Tunic, lined');
  await orders.getByTestId('order-line-quantity').fill('');
  await orders.getByTestId('order-line-quantity').pressSequentially('2');
  await orders.getByTestId('order-line-rate').pressSequentially('9250');
  await orders.getByTestId('order-save').click();
  await expect(orders.getByTestId('order')).toHaveCount(1);

  // 3 · A paper bill, on the costume's ledger: Budget's Actuals tab, the costume's row, Record an invoice.
  await palette(page, 'Budget plan', 'page:budget');
  await expect(page).toHaveURL(/\/budget\/plan$/);
  await page.locator('[data-testid="budget-tab"][data-tab="actuals"]').click();
  await expect(page).toHaveURL(/\/budget\/actuals/);
  const actual = page.locator(`[data-testid="budgeting-row"][data-change-key="${changeKey}"]`);
  await expect(actual).toHaveAttribute('data-invoiced', 'false');
  await actual.getByTestId('budgeting-record').click();
  await expect(page).toHaveURL(/\/costume\?change=/);
  await expect(page.getByTestId('costume-detail')).toBeVisible();
  const ledger = page.getByTestId('wardrobe-ledger');
  await expect(ledger.getByTestId('wardrobe-empty')).toBeVisible();
  await ledger.getByTestId('wardrobe-amount').pressSequentially('1850000');
  await ledger.getByTestId('wardrobe-date').fill('2026-11-21');
  await ledger.getByTestId('wardrobe-payee').pressSequentially(vendorName);
  await ledger.getByTestId('wardrobe-reference').pressSequentially('KSH-0042');
  await expect(ledger.locator(`[data-testid="wardrobe-vendor"] option[value="${vendorId}"]`)).toBeAttached();
  await ledger.getByTestId('wardrobe-vendor').selectOption(vendorId);
  await ledger.getByTestId('wardrobe-save').click();
  await expect(ledger.getByTestId('wardrobe-row')).toHaveCount(1);
  const [bill] = await withSql((sql) => sql<{ id: string; vendor_id: string | null; currency: string }[]>`
    select id::text, vendor_id::text, currency from wardrobe_spend where change_key = ${changeKey} and amount_minor = 1850000`);
  expect([bill?.vendor_id, bill?.currency], 'the bill was not recorded against this change, from this workshop').toEqual([vendorId, 'INR']);

  // The actual, on the production, the costume, the character and the workshop — each in one currency.
  await clickSideItem(page, 'projects');
  await page.locator(`a[href="/projects/${org.projectId}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}$`));
  await paidInRupees(page, 'budget', '18,500');
  await page.getByTestId('connected').locator(`[data-section="costumes"] [data-identity="${costume}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${vesna}/costumes/${costume}/sheet$`));
  await paidInRupees(page, 'ledger', '18,500');
  await page.getByTestId('connected').locator(`[data-section="character"] [data-identity="${vesna}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${vesna}$`));
  await paidInRupees(page, 'ledger', '18,500');
  await palette(page, 'Kala Stitch', `vendor:${vendorId}`);
  await expect(page).toHaveURL(new RegExp(`/vendors/${vendorId}$`));
  await paidInRupees(page, 'paid', '18,500');

  // 4 · Its payment voucher prints — opened from what was paid to the workshop.
  await page.getByTestId('connected').locator(`[data-section="paid"] [data-identity="${bill?.id ?? ''}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/budget/voucher/${bill?.id ?? ''}`));
  await expect(page.getByTestId('voucher')).toBeVisible();
  await expect(page.getByTestId('voucher-amount')).toContainText('18,500');
  // The voucher's own number is the entry's identity; the bill's number prints as the supplier's reference.
  await expect(page.getByTestId('voucher-ref')).toHaveText(`VCH-${(bill?.id ?? '').slice(0, 8).toUpperCase()}`);
  await expect(page.getByTestId('voucher')).toContainText('KSH-0042');
  await expect(page.getByTestId('voucher-payee')).toHaveText(vendorName);
  await expect(page.getByTestId('voucher-date')).toHaveText('21 Nov 2026');
});
