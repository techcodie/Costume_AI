/**
 * preview36 PHASE 5: BILLING'S BANK STATEMENTS AND BILLS FROM PAPER, AND A
 * PRINTED BILL'S LOOK.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - a bank statement keeps only the account's last four digits, refuses a
 *     period that ends before it starts, and keeps its file;
 *   - a paper bill is tagged by identity (a production by id, a scene by its
 *     breakdown key, a character by id), names them back, survives a reload,
 *     and does NOT count toward the billing totals — those stay the recorded
 *     bills', which here are none;
 *   - a sales bill prints in the look chosen, and the choice is remembered.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, seedWarnedScript, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

test('a bank statement: last four digits only, a period that makes sense, the file kept', async ({ page, context }) => {
  const org = await seedOrg('bill-statements');
  await useSession(context, org);
  await page.goto('/designer/billing/purchase');
  await page.getByTestId('billing-tab-statements').click();
  await expect(page).toHaveURL(/\/designer\/billing\/statements$/);
  await expect(page.getByTestId('statements-empty')).toBeVisible();

  await page.getByTestId('statement-bank').pressSequentially('Harbour Co-operative Bank');
  // Only digits, only four: the full account number is never taken.
  await page.getByTestId('statement-last4').pressSequentially('12ab3456');
  await expect(page.getByTestId('statement-last4')).toHaveValue('1234');
  await page.getByTestId('statement-from').fill('2026-10-31');
  await page.getByTestId('statement-to').fill('2026-10-01');
  await page.getByTestId('statement-file').setInputFiles({ name: 'october.png', mimeType: 'image/png', buffer: png(8, 8, [220, 220, 220]) });
  await expect(page.getByTestId('bank-statements')).toContainText('Statement: october.png');
  await page.getByTestId('statement-save').click();
  await expect(page.getByTestId('statement-problem')).toHaveText('The period ends before it starts.');
  await expect(page.getByTestId('statement')).toHaveCount(0);

  await page.getByTestId('statement-to').fill('2026-11-30');
  await page.getByTestId('statement-save').click();
  const card = page.getByTestId('statement');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Harbour Co-operative Bank · ••••1234');
  await page.reload();
  await expect(page.getByTestId('statement')).toHaveCount(1);
  await page.getByTestId('statement-view').click();
  await expect(page.getByTestId('kept-file-image')).toBeVisible();
});

test('a paper bill: tagged by identity, named back, kept, and not counted in the totals', async ({ page, context, browser }) => {
  const org = await seedOrg('bill-paper');
  await useSession(context, org);
  await seedWarnedScript(org);
  /* The shared fixture's fingerprints (`wfp-0`) are not the shape a parse produces, and a stored scene key
     is refused unless it is (Update 5). This spec gives its scene a real-shaped one; the fixture is left alone. */
  const fp = 'cccccccccccccccc';
  await withOwner((sql) => sql`update scenes set fingerprint = ${fp} where project_id = ${org.projectId}::uuid and fingerprint = 'wfp-0'`);
  const vesna = await withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 1, 1) returning id`;
    return c?.id ?? '';
  });

  await page.goto('/designer/billing/purchase');
  // The totals are the recorded bills', and there are none.
  await expect(page.getByTestId('billing-tile-money-out')).toContainText('None yet');
  // preview36's "＋ New purchase bill": upload a bill you received, or create one.
  await page.getByTestId('billing-new-purchase').getByText('＋ New purchase bill').click();
  await page.getByTestId('billing-paper').click();
  await expect(page).toHaveURL(/\/designer\/billing\/upload$/);
  await expect(page.getByTestId('paper-empty')).toBeVisible();

  await page.getByTestId('paper-file').setInputFiles({ name: 'trims-bill.png', mimeType: 'image/png', buffer: png(10, 14, [240, 236, 228]) });
  // Uploaded to the studio's files first, then shown from there.
  await expect(page.getByTestId('kept-file-image')).toBeVisible();
  await page.getByTestId('paper-party').pressSequentially('Crawford trims stall');
  await page.getByTestId('paper-reference').pressSequentially('T-1142');
  await page.getByTestId('paper-amount').pressSequentially('3400');
  await page.getByTestId('paper-category').selectOption('Trims');
  await page.getByTestId('paper-project').selectOption(org.projectId);
  // The scene is chosen by its breakdown key, the character by id.
  await expect(page.getByTestId('paper-scene').locator(`option[value="p:${fp}"]`)).toHaveCount(1);
  await page.getByTestId('paper-scene').selectOption(`p:${fp}`);
  await page.getByTestId('paper-character').selectOption(vesna);
  await page.getByTestId('paper-save').click();

  const bill = page.getByTestId('paper-bill');
  await expect(bill).toHaveCount(1);
  await expect(bill).toContainText('Crawford trims stall');
  await expect(bill).toContainText('No. T-1142');
  await expect(bill).toContainText('₹3,400');
  await expect(bill.getByTestId('paper-tags')).toHaveText('bill-paper Feature · 22 · INT. REVISED ROOM 0 - NIGHT · Vesna');
  // It points to the budget plan, where it would count; the session is in this production.
  await expect(bill.getByTestId('paper-record')).toHaveAttribute('href', '/budget/plan');

  await page.reload();
  await expect(page.getByTestId('paper-bill')).toHaveCount(1);
  await expect(page.getByTestId('paper-bill').getByTestId('paper-tags')).toContainText('Vesna');
  // Saved for the team (Update 5, Prompt 5): a second browser context, with nothing in its own storage, reads it.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const second = await other.newPage();
    await second.goto('/designer/billing/upload');
    await expect(second.getByTestId('paper-bill')).toContainText('Crawford trims stall');
  } finally {
    await other.close();
  }
  await page.goto('/designer/billing/purchase');
  // A bill kept from paper is not a recorded bill: Money out still has nothing in it.
  await expect(page.getByTestId('billing-tile-money-out')).toContainText('None yet');
});

test('a sales bill prints in the look chosen, and the choice is remembered', async ({ page, context }) => {
  const org = await seedOrg('bill-look');
  await useSession(context, org);
  await withOwner((sql) => sql`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid)`);
  await page.goto('/designer/billing/sales');
  await page.getByTestId('sales-bills-new').click();
  await page.getByTestId('sales-bills-client').selectOption({ label: 'Lantern Pictures' });
  await page.getByTestId('sales-bills-line').fill('Costume design, ten days');
  await page.getByTestId('sales-bills-qty').fill('10');
  await page.getByTestId('sales-bills-rate').fill('1500');
  await page.getByTestId('sales-bills-save').click();
  await expect(page.getByTestId('sales-bill')).toHaveCount(1);
  const id = await page.getByTestId('sales-bill').getAttribute('data-bill') ?? '';
  expect(id).toMatch(/.+/);

  await page.goto(`/designer/billing/sales/${id}/print`);
  const sheet = page.getByTestId('sales-bill-print');
  await expect(sheet).toHaveAttribute('data-template', 'classic');
  await page.getByTestId('print-template-studio').click();
  await expect(sheet).toHaveAttribute('data-template', 'studio');
  await expect(page.getByTestId('print-template-studio')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByTestId('sales-bill-print')).toHaveAttribute('data-template', 'studio');
});
