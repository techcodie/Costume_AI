/**
 * preview36's Fabric Library (0196): a fabric supplier opens on its materials and prices, and "Add to
 * costing" writes a Materials line on the chosen costume of the open production, priced as listed.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';

async function uploadScript(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

interface Line { category: string; description: string; supplier: string | null; quantity: number; unit: string; unitRateMinor: number }
interface Ws { costumes: { id: string; lines: Line[] }[] }

test('a fabric supplier lists its materials, and one is added to a costume’s costing at its price', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('fabric-library');
  await useSession(context, org);
  await uploadScript(page);

  // The budget is written in one currency, named once by its first target.
  await page.goto(`/budget?project=${org.projectId}`);
  await expect(page.getByTestId('hb-budget')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.getByTestId('hb-target-currency').selectOption('INR');
  await page.getByTestId('hb-target').pressSequentially('400000');
  await page.getByTestId('hb-target').press('Enter');
  await expect(page.getByTestId('hb-budget-kpis')).toContainText('₹4,00,000');

  const made = await page.request.post('/api/vendors', { data: { name: 'Loom House', kind: 'fabric' } });
  expect(made.status()).toBe(201);
  const vendor = ((await made.json()) as { vendor: { id: string } }).vendor.id;

  await page.goto(`/vendors/${vendor}`);
  await pageReady(page);
  const lib = page.getByTestId('fabric-library');
  await expect(lib.getByTestId('fabric-empty')).toBeVisible();

  // More than one character typed into each field.
  await lib.getByTestId('fabric-new-name').pressSequentially('Charcoal wool');
  await lib.getByTestId('fabric-new-price').pressSequentially('380');
  await lib.getByTestId('fabric-new-unit').selectOption('m');
  await lib.getByTestId('fabric-new-add').click();
  const row = lib.getByTestId('fabric-material');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('fabric-price')).toHaveText('₹380 per metre');

  // The costume is chosen by its identity, read from the budget itself.
  const ws = (await (await page.request.get(`/api/projects/${org.projectId}/budget/workspace`)).json()) as Ws;
  expect(ws.costumes.length).toBeGreaterThan(0);
  const costume = ws.costumes[0]?.id ?? '';
  const before = ws.costumes[0]?.lines.length ?? -1;

  await row.getByTestId('fabric-cost').click();
  await row.getByTestId('fabric-costume').selectOption(costume);
  await row.getByTestId('fabric-qty').fill('');
  await row.getByTestId('fabric-qty').pressSequentially('2.5');
  await row.getByTestId('fabric-cost-go').click();
  await expect(lib.getByTestId('fabric-done')).toContainText('Fabric added to costing: 2.5 m of Charcoal wool');

  const after = (await (await page.request.get(`/api/projects/${org.projectId}/budget/workspace`)).json()) as Ws;
  const lines = after.costumes.find((c) => c.id === costume)?.lines ?? [];
  expect(lines.length).toBe(before + 1);
  expect(lines.find((l) => l.description === 'Charcoal wool')).toMatchObject({
    category: 'material', supplier: 'Loom House', quantity: 2.5, unit: 'm', unitRateMinor: 38000,
  });
});
