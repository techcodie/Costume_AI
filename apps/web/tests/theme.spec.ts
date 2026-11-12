/**
 * THE PROTOTYPE THEME (prototype parity, Prompt 13 — D3): the default on every
 * screen, today's look one choice away in Settings and remembered, and never on
 * a print route.
 */
import { expect, test } from '@playwright/test';

import { COLOR, PROTOTYPE } from '../lib/tokens';
import { seedOrg, useSession } from './fixtures';

const groundOf = (page: import('@playwright/test').Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ground').trim());

test('the prototype theme is the default; Paper is chosen in Settings and remembered across a reload', async ({ page, context }) => {
  const org = await seedOrg('theme-default');
  await useSession(context, org);
  await page.goto('/settings');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'prototype');
  expect(await groundOf(page)).toBe(PROTOTYPE.ground);
  await expect(page.getByTestId('theme-prototype')).toBeChecked();

  await page.getByTestId('theme-paper').check();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);
  expect(await groundOf(page)).toBe(COLOR.ground);
  await page.goto('/scene');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);

  await page.goto('/settings');
  await page.getByTestId('theme-prototype').check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'prototype');
});

test('a print route never carries the theme', async ({ page, context }) => {
  const org = await seedOrg('theme-print');
  await useSession(context, org);
  await page.goto('/breakdown/print');
  await expect(page.locator('main.print-sheet').first()).toBeVisible();
  expect(await groundOf(page)).toBe(COLOR.ground);
});
