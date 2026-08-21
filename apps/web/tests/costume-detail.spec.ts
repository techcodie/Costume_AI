/**
 * ONE COSTUME AT A TIME, REACHED FROM ITS OWN ROW.
 *
 * The page had a global picker at the bottom, disconnected from the table
 * above it. It is gone rather than kept alongside — two controls choosing the
 * same thing is how somebody ends up reading about one costume and looking at
 * images for another — and the assertions below hold both halves: the detail
 * opens from a row, and the picker is not still there.
 *
 * ── AND THE ORDER IS ASSERTED, BECAUSE THE ORDER IS THE JUDGEMENT ──
 *
 * There is deliberately no "needs review" badge: a cutoff would be a number
 * somebody picked, and §9 says thresholds are derived, never chosen. What
 * replaces it is the ORDER — weakest evidence first, most places within that —
 * so a span nothing asserted, covering eleven places, is where the eye lands.
 *
 * That makes the order load-bearing rather than cosmetic, which is why it is
 * tested rather than left to look right.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

/**
 * A RATE CARD, because the costume TABLE only exists in the priced branch.
 *
 * With no rates the panel correctly renders CANNOT ESTIMATE and no rows — a
 * deliberate refusal to show a wardrobe with invented numbers beside it, and
 * not something this change introduced. It does mean the per-costume workspace
 * is unreachable until a production enters rates, which is worth knowing and
 * is a separate decision from this one.
 */
async function setRates(orgId: string, projectId: string, userId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function workspace(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.goto('/costume');
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('the per-costume workspace', () => {
  test('opens from its own row, and the global picker is gone', async ({ page, context }) => {
    const org = await seedOrg('costume-detail');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    // The picker that used to sit at the bottom of this page. REMOVED, not
    // hidden — leaving both would be worse than either.
    await expect(
      page.getByTestId('garment-costume-picker'),
      'the global costume picker must be gone, not merely scrolled past',
    ).toHaveCount(0);

    const rows = page.getByTestId('budget-row');
    expect(await rows.count(), 'no costumes derived — nothing below is a test')
      .toBeGreaterThan(0);

    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    // The table is replaced, not stacked underneath.
    await expect(page.getByTestId('budget-table')).toHaveCount(0);

    await page.getByTestId('costume-back').click();
    await expect(page.getByTestId('budget-table')).toBeVisible();
  });

  test('says WHY the span starts where it does', async ({ page, context }) => {
    /*
     * The fact a costume director actually needs. Only four costumes in
     * fifty-six on the real script start because the script SAYS the costume
     * changes; for the rest the first scene establishes nothing about
     * wardrobe, and a screen that implied otherwise would be inventing
     * evidence.
     */
    const org = await seedOrg('costume-why');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);
    await page.getByTestId('budget-open').first().click();

    const why = page.getByTestId('costume-started-by');
    await expect(why).toBeVisible();
    const evidence = await why.getAttribute('data-evidence');
    expect(
      ['strong', 'inferred', 'none', 'yours'],
      `unrecognised evidence class ${evidence} — a new rule needs a sentence, not a fallback`,
    ).toContain(evidence);

    // A span nothing asserted must SAY nothing asserted it.
    if (evidence === 'none') {
      await expect(why).toContainText(/Nothing in the script says the costume changes here/);
    }
  });

  test('shows the first scene in full and the rest as a list with lengths', async ({
    page, context,
  }) => {
    const org = await seedOrg('costume-scenes');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    /*
     * Open a MULTI-SCENE costume, or the list half of this is vacuous. The
     * table is ordered weakest-evidence-first and most-places within, so the
     * first row is the best candidate — but it is asserted rather than
     * assumed.
     */
    const rows = page.getByTestId('budget-row');
    const total = await rows.count();
    let opened = false;
    for (let i = 0; i < total; i += 1) {
      const scenes = Number((await rows.nth(i).locator('td').nth(1).innerText()).trim());
      if (scenes > 1) {
        await page.getByTestId('budget-open').nth(i).click();
        opened = true;
        break;
      }
    }
    expect(opened, 'no multi-scene costume in this fixture — the list cannot be tested').toBe(true);

    await expect(page.getByTestId('detail-first-scene')).toBeVisible({ timeout: 15_000 });
    // The quick-look renderer, reused rather than reimplemented.
    await expect(page.getByTestId('detail-first-scene').getByTestId('quick-look')).toBeVisible();

    const list = page.getByTestId('detail-scene-row');
    expect(await list.count(), 'the remaining scenes must be listed').toBeGreaterThan(0);
    await expect(
      page.getByTestId('detail-scene-eighths').first(),
      'length per scene, so the long one stands out without being flagged',
    ).not.toBeEmpty();
  });

  test('orders the table by evidence, weakest first', async ({ page, context }) => {
    const org = await seedOrg('costume-order');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    /*
     * Read the evidence class of each row by opening it. Cheaper and more
     * honest than asserting a fixed order: the assertion is the INVARIANT —
     * evidence never gets stronger as you go down — not a snapshot of one
     * fixture's arrangement, which would break on any corpus change and teach
     * nobody anything when it did.
     */
    const RANK: Record<string, number> = { none: 0, inferred: 1, strong: 2, yours: 3 };
    const rows = await page.getByTestId('budget-row').count();
    const sample = Math.min(rows, 4);
    expect(sample, 'need at least two rows to have an order at all').toBeGreaterThan(1);

    const seen: number[] = [];
    for (let i = 0; i < sample; i += 1) {
      await page.getByTestId('budget-open').nth(i).click();
      const evidence = await page.getByTestId('costume-started-by').getAttribute('data-evidence');
      seen.push(RANK[evidence ?? ''] ?? 9);
      await page.getByTestId('costume-back').click();
      await expect(page.getByTestId('budget-table')).toBeVisible();
    }

    for (let i = 1; i < seen.length; i += 1) {
      expect(
        seen[i] ?? 0,
        `row ${i} has stronger evidence than row ${i - 1} — the order is backwards: `
        + `${seen.join(' ')}`,
      ).toBeGreaterThanOrEqual(seen[i - 1] ?? 0);
    }
  });
});
