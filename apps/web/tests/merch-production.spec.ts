/**
 * preview36 PHASE 5: A SAVED MERCHANDISE DESIGN, MADE READY FOR PRODUCTION
 * (layer 32's editor column): print type, pieces per size, cost per piece and
 * what that comes to, the lead time the printer gave, a character to tag (by
 * id), the mockup sheet, and "Add to planner" onto the production's
 * merchandise plan (Phase 2).
 *
 * What is asserted: the panel waits for a saved design; the total is the
 * pieces typed times the cost typed; the sheet states what was entered; the
 * plan item lands on the collection's production with the same pieces and
 * budget; and the details come back with the design after a reload.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('a saved design gets its production details, a mockup sheet, and a place on the production’s plan', async ({ page, context }) => {
  const org = await seedOrg('merch-prod');
  await useSession(context, org);
  const vesna = await withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 1, 1) returning id`;
    return c?.id ?? '';
  });

  await page.goto('/merchandise');
  await page.getByTestId('merchandise-new-name').fill('Launch Collection');
  await page.getByTestId('merchandise-create-submit').click();
  await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Launch Collection' }).click();
  await page.getByTestId('merchandise-new-product-type').selectOption({ value: 'tshirt' });
  await page.getByTestId('merchandise-new-product-name').fill('Classic Tee');
  await page.getByTestId('merchandise-product-create-submit').click();
  await expect(page.getByTestId('merchandise-product-card').filter({ hasText: 'Classic Tee' })).toHaveCount(1);
  await page.getByTestId('merchandise-product-customize-link').click();
  await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

  // Nothing to make ready until the design is saved.
  await expect(page.getByTestId('merch-production-locked')).toBeVisible();
  await page.getByTestId('merchandise-design-name').fill('Launch tee');
  await page.getByTestId('merchandise-design-save').click();
  await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

  const panel = page.getByTestId('merch-production');
  await expect(panel.getByTestId('merch-production-unit')).toBeVisible();
  await panel.getByTestId('merch-print-type-dtg').click();
  await expect(panel.getByTestId('merch-print-type-dtg')).toHaveAttribute('aria-pressed', 'true');
  await panel.getByTestId('merch-production-size-M').pressSequentially('12');
  await panel.getByTestId('merch-production-size-L').pressSequentially('8');
  await panel.getByTestId('merch-production-unit').pressSequentially('450');
  // 12 + 8 pieces at ₹450.
  await expect(panel.getByTestId('merch-production-total')).toHaveText('20 pieces · ₹9,000');
  await expect(panel.getByTestId('merch-production-character').locator(`option[value="${vesna}"]`)).toHaveCount(1);
  await panel.getByTestId('merch-production-character').selectOption(vesna);
  await panel.getByTestId('merch-production-lead').pressSequentially('10 days');

  await panel.getByTestId('merch-production-preview').click();
  const sheet = panel.getByTestId('merch-production-sheet');
  await expect(sheet).toContainText('DTG');
  await expect(sheet).toContainText('20 (M 12, L 8)');
  await expect(sheet).toContainText('₹9,000');
  await expect(sheet).toContainText('10 days');
  await expect(sheet).toContainText('Vesna');

  await panel.getByTestId('merch-production-plan').click();
  await expect(panel.getByTestId('merch-production-added')).toBeVisible();

  // The details come back with the design.
  await page.reload();
  await expect(page.getByTestId('merch-production').getByTestId('merch-production-unit')).toHaveValue('450');
  await expect(page.getByTestId('merch-production').getByTestId('merch-production-total')).toHaveText('20 pieces · ₹9,000');

  // On the production's plan: the same pieces and budget.
  await page.goto(`/projects/${org.projectId}/merch`);
  await expect(page.getByTestId('merch-summary')).toContainText('20 pieces');
  await expect(page.getByTestId('merch-summary')).toContainText('₹9,000');
});
