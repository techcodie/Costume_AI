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

  test('the places grid opens on hover and by keyboard, without a native title', async ({
    page, context,
  }) => {
    const org = await seedOrg('places-grid');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const trigger = page.getByTestId('places-trigger').first();
    const grid = page.getByTestId('places-grid').first();

    // The native tooltip is GONE — its delay is the browser's and is what made
    // this unusable. A leftover `title` would also double the panel.
    await expect(
      page.getByTestId('costume-places').first(),
      'a native title attribute would still fire, slowly, alongside this',
    ).not.toHaveAttribute('title', /./);

    await expect(grid).toBeHidden();
    await trigger.hover();
    await expect(grid, 'the grid must open on hover').toBeVisible({ timeout: 2_000 });

    // KEYBOARD, because a hover-only affordance is one a keyboard user cannot
    // reach at all.
    await page.mouse.move(0, 0);
    await expect(grid).toBeHidden();
    await trigger.focus();
    await expect(grid, 'focus must open it too').toBeVisible({ timeout: 2_000 });
  });

  test('Generate opens the workspace and does NOT spend', async ({ page, context }) => {
    const org = await seedOrg('generate-no-spend');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const generate = page.getByTestId('budget-open').first();
    await expect(generate, 'the primary action is labelled Generate').toHaveText(/Generate/);

    /*
     * THE CONSTRAINT, ASSERTED RATHER THAN TRUSTED.
     *
     * A primary-coloured button labelled Generate that silently billed would
     * be the exact failure this codebase spends its time removing. So the
     * network is watched across the click: nothing that costs money may be
     * requested by opening a workspace.
     */
    const spending: string[] = [];
    page.on('request', (r) => {
      const url = r.url();
      if (r.method() === 'POST' && (/\/looks/.test(url) || /\/images/.test(url))) {
        spending.push(`${r.method()} ${url}`);
      }
    });

    await generate.click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    await page.waitForTimeout(500);

    expect(spending, 'opening a costume must not request a paid generation').toEqual([]);
  });

  test('the script is ABOVE the generation, and a scene opens in place', async ({
    page, context,
  }) => {
    const org = await seedOrg('script-above');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const rows = page.getByTestId('budget-row');
    let opened = false;
    for (let i = 0; i < await rows.count(); i += 1) {
      const scenes = Number((await rows.nth(i).locator('td').nth(1).innerText()).trim());
      if (scenes > 1) { await page.getByTestId('budget-open').nth(i).click(); opened = true; break; }
    }
    expect(opened, 'need a multi-scene costume to have a scene list at all').toBe(true);
    await expect(page.getByTestId('detail-first-scene')).toBeVisible({ timeout: 15_000 });

    /*
     * ORDER ON THE PAGE, not merely presence. The scene is the evidence and
     * the generation is what you do about it, so the evidence comes first.
     * Compared by document position, which is what a reader actually
     * experiences — a DOM order assertion would pass on a page CSS had
     * reordered.
     */
    const order = await page.evaluate(() => {
      const script = document.querySelector('[data-testid="detail-first-scene"]');
      const gen = document.querySelector('[data-testid="detail-garment-list"]')
        ?? document.querySelector('.costume-detail__controls');
      if (script === null || gen === null) return null;
      return {
        script: script.getBoundingClientRect().top,
        generation: gen.getBoundingClientRect().top,
      };
    });
    expect(order, 'both halves must be on the page to have an order').not.toBeNull();
    expect(
      order?.script ?? 0,
      'the script must sit above the generation — the evidence before the act',
    ).toBeLessThan(order?.generation ?? 0);

    /*
     * ── A SCENE OPENS WITHOUT LEAVING THE COSTUME ──
     *
     * Compared on the rendered SLUG rather than the panel's whole text: the
     * heading legitimately changes too ("Where the span starts" becomes
     * "Reading"), so whole-text equality would fail for a reason that is not
     * the thing under test. The slug is the scene's identity, which is exactly
     * what must change and change back.
     */
    const slug = page.getByTestId('detail-first-scene').locator('.ql__slug');
    const startSlug = (await slug.innerText()).trim();
    const character = await page.getByTestId('costume-detail').locator('h2').innerText();

    await page.getByTestId('detail-scene-open').first().click();

    await expect(
      page.getByTestId('costume-detail').locator('h2'),
      'reading another scene must not change which costume you are on',
    ).toHaveText(character);
    await expect(slug, 'a different scene must actually be rendered').not.toHaveText(startSlug);
    await expect(page.getByTestId('detail-scene-reset')).toBeVisible();

    await page.getByTestId('detail-scene-reset').click();
    await expect(slug, 'and it returns to where the span starts').toHaveText(startSlug);
  });

  test('Back returns to the costume page whatever route got you here', async ({
    page, context,
  }) => {
    const org = await seedOrg('costume-back-nav');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);

    /*
     * ARRIVED WITHOUT HISTORY. `history.back()` from a fresh tab either leaves
     * the app or does nothing, which is why Back names its destination.
     */
    await workspace(page);
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    await page.getByTestId('costume-back').click();
    await expect(page.getByTestId('budget-table')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/costume');
  });

  test('the row and the detail agree about garments', async ({ page, context }) => {
    /*
     * TWO NUMBERS FOR ONE THING, ON TWO SCREENS — the failure this project
     * keeps finding, and one this page introduced by surfacing a second true
     * number under a label the table already used.
     *
     * The row's `Items` counts what the SCRIPT SPECIFIED; the panel lists
     * everything EXTRACTED. On the current script that is 267 against 644.
     * Neither is wrong, and a reader seeing 2 in one place and 16 in the other
     * has no way to know that. So the panel states both and names which is
     * which, and this holds it to that.
     */
    const org = await seedOrg('garment-counts');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const row = page.getByTestId('budget-row').first();
    const items = Number((await row.locator('td').nth(3).innerText()).trim());
    await page.getByTestId('budget-open').first().click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();

    const listed = Number((await page.getByTestId('detail-garments').innerText()).trim());
    expect(
      listed,
      'the panel lists everything extracted, so it can never be SMALLER than '
      + 'the specified subset the row counts',
    ).toBeGreaterThanOrEqual(items);

    if (listed !== items) {
      // Where they differ, the page must say why rather than leave a reader to
      // notice two numbers and pick one.
      await expect(
        page.getByTestId('detail-garments').locator('xpath=following-sibling::dd[1]'),
      ).toContainText(/the script specified/);
    }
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
