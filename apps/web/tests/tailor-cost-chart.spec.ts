/**
 * WHERE THE MONEY GOES — the cost sheet drawn, on the workshop's desk.
 *
 * Nothing is drawn before anything is costed. Once figures are saved, the
 * legend lists exactly the heads that have one, largest first, with the exact
 * amounts and whole-number shares that add up to 100; the meter says how much
 * of the designer's budget the cost uses and what is left — and, past the
 * budget, by how much it is over. Every expected figure below is worked out
 * from what the test types, not read back from the page.
 */
import { expect, test } from '@playwright/test';

import { insertRequest, setupDesk } from './desk-session';

test('the cost sheet is drawn as saved: heads largest first, shares that add to 100, and the budget used', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'cost-chart');
  try {
    const id = await insertRequest(desk, { subject: 'Lead greatcoat', status: 'new', dueOn: null, budgetMinor: 2_400_000 });
    const shop = desk.shop;
    await shop.goto('/tailor/costing');
    await shop.getByTestId('desk-costing-job').selectOption(id);
    const sheet = shop.locator(`[data-testid="desk-costing-sheet"][data-request="${id}"]`);
    await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹0');
    // Nothing costed, nothing drawn.
    await expect(sheet.getByTestId('cost-chart')).toHaveCount(0);

    const line = sheet.getByTestId('desk-cost-line');
    await expect(line).toHaveCount(1);
    await line.getByTestId('desk-cost-master').fill('3000');
    await line.getByTestId('desk-cost-stitching').fill('4500');
    await line.getByTestId('desk-cost-raw_material').fill('9000');
    await line.getByTestId('desk-cost-raw_material').blur();
    await expect(sheet.getByTestId('desk-costing-save-state')).toHaveText('Saved');
    await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹16,500');

    const chart = sheet.getByTestId('cost-chart');
    const rows = chart.getByTestId('cost-legend-row');
    await expect(rows).toHaveCount(3);
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-head')))).toEqual(['raw_material', 'stitching', 'master']);
    await expect(chart.getByTestId('cost-legend-amount')).toHaveText(['₹9,000', '₹4,500', '₹3,000']);
    // 54.5 / 27.3 / 18.2 → 55 / 27 / 18: the spare point goes to the largest remainder, and the shares add to 100.
    await expect(chart.getByTestId('cost-legend-share')).toHaveText(['55%', '27%', '18%']);
    // 16,500 of 24,000 is 68.75%.
    await expect(chart.getByTestId('cost-meter')).toHaveAttribute('data-over', 'false');
    await expect(chart.getByTestId('cost-meter-text')).toHaveText('69% of the designer’s budget · ₹7,500 left as margin');

    // Past the budget, the meter says by how much.
    await line.getByTestId('desk-cost-raw_material').fill('20000');
    await line.getByTestId('desk-cost-raw_material').blur();
    await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹27,500');
    await expect(chart.getByTestId('cost-meter')).toHaveAttribute('data-over', 'true');
    await expect(chart.getByTestId('cost-meter-text')).toHaveText('Over the designer’s budget by ₹3,500');
    await expect(chart.getByTestId('cost-legend-amount')).toHaveText(['₹20,000', '₹4,500', '₹3,000']);
  } finally {
    await desk.shopContext.close();
  }
});
