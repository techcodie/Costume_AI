/**
 * THE TEACHER'S PRODUCTION HOUSES, BUDGETING AND SIZE UNIVERSE (2 December 2026).
 *
 * His three modules, end to end against the real API: the directory and its
 * form, a production's budget from its own script, and a size chart that is
 * empty until a person fills it. Rows and cards are found by their ids
 * (data-house, data-costume, data-garment), never by their place in a list;
 * every text field is typed more than one character.
 */
import { expect, test, type Page } from '@playwright/test';

import { cutOffAtRight, squeezedText } from './cut-off';
import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function uploadScript(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

test.describe('his production house directory', () => {
  test('adds a house through his form, and the card, the table and the profile say what was typed', async ({ page, context }) => {
    const org = await seedOrg('hb-houses');
    await useSession(context, org);
    await page.goto('/houses');
    await pageReady(page);
    await expect(page.getByTestId('hb-houses')).toBeVisible();
    // Its own page under Resources, not one module of his three-page file: no Houses · Budgeting · Size Universe bar.
    await expect(page.getByTestId('hb-mod-houses')).toHaveCount(0);

    await page.getByTestId('hb-house-add').click();
    const form = page.getByTestId('hb-house-form');
    await form.getByTestId('hb-f-name').pressSequentially('Vesna Pictures');
    await form.getByTestId('hb-f-city').pressSequentially('Mumbai');
    await form.getByTestId('hb-f-est').pressSequentially('2009');
    await form.getByTestId('hb-f-tier').selectOption('studio');
    await form.locator('[data-testid="hb-f-category"][data-category="Feature Film"]').click();
    await form.getByTestId('hb-f-tags').pressSequentially('Period drama, Repeat client');
    await form.getByTestId('hb-f-person').pressSequentially('Dragutin Milosavljevic');
    await form.getByTestId('hb-f-pay').pressSequentially('28');
    await form.getByTestId('hb-f-rating').selectOption('4.5');
    await expect(form.getByTestId('hb-f-name')).toHaveValue('Vesna Pictures');
    await form.getByTestId('hb-f-save').click();
    await expect(page.getByTestId('hb-toast')).toHaveText('Added Vesna Pictures');

    const card = page.locator('[data-testid="hb-house-card"]').filter({ hasText: 'Vesna Pictures' });
    await expect(card).toHaveCount(1);
    const id = await card.getAttribute('data-house');
    expect(id, 'the card carries its house id').toMatch(/^[0-9a-f-]{36}$/);
    const byId = page.locator(`[data-testid="hb-house-card"][data-house="${id ?? ''}"]`);
    await expect(byId).toContainText('Mumbai · est. 2009');
    await expect(byId).toContainText('Feature Film');
    await expect(byId).toContainText('Period drama');
    await expect(byId).toContainText('★ 4.5');
    // No production yet: a prospect, with nothing to plan.
    await expect(byId.getByTestId('hb-house-status')).toHaveText('Prospect');
    await expect(byId.getByTestId('hb-house-projects')).toHaveText('0');
    await expect(page.getByTestId('hb-kpi-houses')).toHaveText('1');

    await page.getByTestId('hb-house-view-table').click();
    await expect(page.locator(`[data-testid="hb-houses-table"] tr[data-house="${id ?? ''}"]`)).toContainText('28 d');

    await page.goto(`/houses/${id ?? ''}?tab=about`);
    await expect(page.getByTestId('hb-house-profile')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByTestId('hb-profile-tab-about')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('hb-house-edit').click();
    const edit = page.getByTestId('hb-house-form');
    await edit.getByTestId('hb-f-city').fill('');
    await edit.getByTestId('hb-f-city').pressSequentially('Pune');
    await edit.getByTestId('hb-f-save').click();
    await expect(page.getByTestId('hb-toast')).toHaveText('Profile saved');
    await expect(page.getByTestId('hb-house-profile')).toContainText('Pune · est. 2009');
    await page.getByTestId('hb-profile-tab-payments').click();
    await expect(page).toHaveURL(/\?tab=payments$/);
    await expect(page.getByTestId('hb-house-profile')).toContainText('No invoices recorded.');
  });

  test('search and the category chips narrow the directory; a second house of the same name is refused', async ({ page, context }) => {
    const org = await seedOrg('hb-houses-filter');
    await useSession(context, org);
    for (const name of ['Kolita Films', 'Pravah Ads']) {
      const r = await page.request.post('/api/production-houses/directory', { data: { name, formats: name === 'Pravah Ads' ? ['Ad Film'] : [] } });
      expect(r.status(), name).toBe(201);
    }
    await page.goto('/houses');
    await pageReady(page);
    await expect(page.getByTestId('hb-house-card')).toHaveCount(2);
    await page.getByTestId('hb-house-search').pressSequentially('prav');
    await expect(page.getByTestId('hb-house-card')).toHaveCount(1);
    await expect(page.getByTestId('hb-house-card')).toContainText('Pravah Ads');
    await page.getByTestId('hb-house-search').fill('');
    await page.locator('[data-testid="hb-house-cat"][data-category="Uncategorised"]').click();
    await expect(page.getByTestId('hb-house-card')).toHaveCount(1);
    await expect(page.getByTestId('hb-house-card')).toContainText('Kolita Films');
    const dupe = await page.request.post('/api/production-houses/directory', { data: { name: ' pravah ads ' } });
    expect(dupe.status()).toBe(409);
  });
});

test.describe('his budgeting', () => {
  test.describe.configure({ timeout: 180_000 });

  test('a production budgets from its own script: target, a garment from the rate card, and the projection the server computes', async ({ page, context }) => {
    const org = await seedOrg('hb-budget');
    await useSession(context, org);
    await uploadScript(page);
    await page.goto(`/budget?project=${org.projectId}`);
    await expect(page.getByTestId('hb-budget')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('hb-mod-budget')).toHaveCount(0);

    // No target, no currency: nothing is defaulted. The first target names its currency.
    await page.getByTestId('hb-target-currency').selectOption('INR');
    await page.getByTestId('hb-target').pressSequentially('4000000');
    await page.getByTestId('hb-target').press('Enter');
    await expect(page.getByTestId('hb-budget-kpis')).toContainText('₹40,00,000 · the cap');

    // The rate card starts empty; a garment is added and priced.
    await page.getByTestId('hb-btab-rate').click();
    await page.getByTestId('hb-garment-add').click();
    const garment = page.getByTestId('hb-garment');
    await expect(garment).toHaveCount(1);
    const gid = await garment.getAttribute('data-garment');
    const card = page.locator(`[data-testid="hb-garment"][data-garment="${gid ?? ''}"]`);
    await card.getByTestId('hb-garment-name').fill('');
    await card.getByTestId('hb-garment-name').pressSequentially('Greatcoat');
    await card.getByTestId('hb-garment-name').press('Enter');
    await card.getByRole('textbox', { name: 'Greatcoat: Materials' }).fill('14000');
    await card.getByRole('textbox', { name: 'Greatcoat: Materials' }).press('Enter');
    await expect(card).toContainText('₹14,000');

    // A costume from the script takes the garment: its price is now the rate card's.
    await page.getByTestId('hb-btab-costumes').click();
    const first = page.getByTestId('hb-costume').first();
    await expect(first).toBeVisible();
    const cid = await first.getAttribute('data-costume');
    const costume = page.locator(`[data-testid="hb-costume"][data-costume="${cid ?? ''}"]`);
    await expect(costume).toHaveAttribute('data-source', 'unpriced');
    await costume.locator('[role="button"]').first().click();
    await costume.getByTestId('hb-costume-garment').selectOption({ label: 'Greatcoat' });
    await expect(costume).toHaveAttribute('data-source', 'garment');
    await expect(page.getByTestId('hb-projected')).toHaveText('₹14K');

    // Locked, the plan cannot be edited; unlocked, it can.
    await page.getByTestId('hb-budget-lock').click();
    await expect(page.getByTestId('hb-toast')).toHaveText('Budget locked');
    await expect(page.getByTestId('hb-target')).toBeDisabled();
    await page.getByTestId('hb-budget-lock').click();
    await expect(page.getByTestId('hb-target')).toBeEnabled();

    // His CSV holds the same figures.
    await page.getByTestId('hb-budget-csv').click();
    const csv = page.getByTestId('hb-csv').locator('textarea');
    await expect(csv).toHaveValue(/"Total","Projected total","","","","14000\.00","INR"/);
    await expect(csv).toHaveValue(/"Total","Target","","","","4000000\.00","INR"/);

    // His report prints the same figures.
    await page.goto(`/budget/report?project=${org.projectId}`);
    await expect(page.getByTestId('hb-budget-report')).toContainText('Costume budget');
    await expect(page.getByTestId('hb-budget-report')).toContainText('₹14,000');

    // On a phone its six-column tables scroll inside their own cards; the page never scrolls sideways (it did, by
    // 280px at 390), and nothing is cut off at its right edge.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('hb-budget-report').locator('table')).not.toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect.poll(() => cutOffAtRight(page, '[data-testid="hb-budget-report"]')).toEqual([]);

    // And Budgeting itself: Allocation by head and its neighbours scroll in their boxes, and no column outgrows the
    // phone (his `1fr` grew to the 640px table, and the card was cut off at the edge).
    await page.goto(`/budget?project=${org.projectId}`);
    await expect(page.getByTestId('hb-budget')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('hb-heads')).toBeVisible();
    await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  });

  /* The 18 December large-data crawl: a production titled with one very long word (a pasted link, a typo held down)
     widened the report to 4,104px on a 1,440px screen. Its title and line now wrap. */
  test('his report wraps a production title that is one very long word, and the page never scrolls sideways', async ({ page, context }) => {
    const org = await seedOrg('hb-long-title');
    await useSession(context, org);
    const title = `Production${'Extraordinarilylongunbrokenword'.repeat(12)}`;
    await withOwner((sql) => sql`update projects set title = ${title} where id = ${org.projectId}::uuid`);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/budget/report?project=${org.projectId}`);
      await expect(page.getByTestId('hb-budget-report')).toContainText(title);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways at ${width}`)
        .toBeLessThanOrEqual(0);
    }
  });
});

test.describe('his size universe', () => {
  test('a chart is empty until a person fills it; started cells are marked, and a typed one is the studio\'s', async ({ page, context }) => {
    const org = await seedOrg('hb-size');
    await useSession(context, org);
    await page.goto('/size-universe');
    await pageReady(page);
    await expect(page.getByTestId('hb-size')).toHaveAttribute('data-state', 'ready');
    await page.locator('[data-testid="hb-size-country"][data-country="KR"]').click();
    await expect(page.getByTestId('hb-size-empty')).toBeVisible();
    const cells = page.locator('[data-testid="hb-size-chart"] input');
    await expect(cells).toHaveCount(8 * 5);
    await expect(page.locator('[data-testid="hb-size-chart"] input[data-source="empty"]')).toHaveCount(40);

    await page.getByTestId('hb-size-start').click();
    await expect(page.locator('[data-testid="hb-size-chart"] input[data-source="start"]')).toHaveCount(40);
    await expect(page.getByTestId('hb-size-chart')).toContainText('66');
    const bustM = page.getByRole('textbox', { name: 'Bust round at 66' });
    await expect(bustM).toHaveValue('87.5');
    await bustM.fill('');
    await bustM.pressSequentially('88.5');
    await bustM.press('Enter');
    await expect(bustM).toHaveAttribute('data-source', 'typed');
    await expect(bustM).toHaveValue('88.5');
    await page.reload();
    await pageReady(page);
    await page.locator('[data-testid="hb-size-country"][data-country="KR"]').click();
    await expect(page.getByRole('textbox', { name: 'Bust round at 66' })).toHaveValue('88.5');

    await page.getByTestId('hb-size-tab-kb').click();
    await expect(page.getByTestId('hb-kb-card').first()).toBeVisible();
    await page.getByTestId('hb-kb-search').pressSequentially('bicep');
    await expect(page.getByTestId('hb-kb-card')).toHaveCount(1);

    // At a phone's width the chart stacks above its model preview (it had 22px beside it, a few letters a line), and
    // the size range wraps under the genders rather than running off the edge.
    await page.getByTestId('hb-size-tab-charts').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('hb-size-chart')).toBeVisible();
    await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
    await expect.poll(() => squeezedText(page, 'main#main')).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/size-universe/print?country=KR&gender=women&category=Tops&unit=cm');
    await expect(page.getByTestId('hb-size-print')).toContainText('88.5');
    await expect(page.getByTestId('hb-size-print')).toContainText('Starting values');
    // On a phone the printed chart scrolls inside its box; the page itself does not run sideways (it ran to 652px).
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('hb-size-print').locator('table')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
