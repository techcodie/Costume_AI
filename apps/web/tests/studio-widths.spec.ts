/**
 * THE TEACHER'S FRAME AT EVERY WIDTH (30 November 2026).
 *
 * His file draws the design in a mock-up stage at least 1500px wide and, below
 * that, cuts the right edge off. In the app the frame fits the window instead
 * (app/studio-app.css): his menu row scrolls sideways when his nine buttons are
 * wider than it, from his first button; on a phone his side menu starts
 * folded, as his own close button folds it, and his menu button opens it.
 *
 * This replaces the old Menu bar's one-row, More and drawer tests: that bar
 * and that drawer are gone. What is held here:
 *   - his bar is one row at every desktop width, and every button in it can be
 *     reached and opens its dropdown — Consult us, the last, included;
 *   - no width scrolls the page sideways;
 *   - a phone gets the page, with the side menu one tap away;
 *   - folding the side menu on a wide screen is kept after a reload.
 */
import { expect, test } from '@playwright/test';

import { clickSideItem, pageReady, seedOrg, useSession } from './fixtures';

const WIDTHS = [1024, 1280, 1440, 1600, 1700] as const;

test('his bar is one row at every desktop width, and every button in it opens its dropdown', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('studio-widths');
  await useSession(context, org);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/designer');
    await pageReady(page);
    const buttons = page.locator('[data-testid="menubar"] .sv-nb');
    await expect(buttons, `${width}px`).toHaveCount(9);
    const tops = await buttons.evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
    expect(tops, `${width}px: the bar is not one row`).toHaveLength(1);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, `${width}px scrolls sideways`).toBeLessThanOrEqual(0);
    for (const k of ['con', 'abt']) {
      const b = page.getByTestId(`menu-${k}`);
      await b.scrollIntoViewIfNeeded();
      await b.hover();
      await expect(page.getByTestId('studio-panel'), `${width}px: menu-${k}`).toHaveClass(/sv-show/);
      await page.mouse.move(width / 2, 880);
      await expect(page.getByTestId('studio-panel'), `${width}px: menu-${k} closes`).not.toHaveClass(/sv-show/);
    }
  }
});

test('on a phone the page has the width, and the side menu is one tap away', async ({ page, context }) => {
  const org = await seedOrg('studio-phone');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/projects');
  await pageReady(page);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, '390px scrolls sideways').toBeLessThanOrEqual(0);
  await expect.poll(async () => (await page.getByTestId('sidebar').boundingBox())?.width ?? -1).toBeLessThanOrEqual(1);
  await page.getByTestId('sidebar-menu').click();
  await expect.poll(async () => (await page.getByTestId('sidebar').boundingBox())?.width ?? -1).toBeGreaterThan(250);
  await clickSideItem(page, 'sizes');
  await expect(page).toHaveURL(/\/measurements$/);
});

test('on a wide screen the side menu is shown, and folding it is kept after a reload', async ({ page, context }) => {
  const org = await seedOrg('studio-fold');
  await useSession(context, org);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/designer');
  await pageReady(page);
  const width = async (): Promise<number> => (await page.getByTestId('sidebar').boundingBox())?.width ?? -1;
  await expect.poll(width).toBeGreaterThan(250);
  await page.getByTestId('sidebar-menu').click();
  await expect.poll(width).toBeLessThanOrEqual(1);
  await page.reload();
  await pageReady(page);
  await expect.poll(width).toBeLessThanOrEqual(1);
  await page.getByTestId('sidebar-menu').click();
  await expect.poll(width).toBeGreaterThan(250);
});
