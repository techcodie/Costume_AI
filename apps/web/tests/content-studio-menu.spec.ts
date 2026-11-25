/**
 * CONTENT STUDIO, THE TEACHER'S MAIN-MENU TAB (25 November 2026).
 *
 * The designer's Menu bar carries "Content Studio ▾" after Design Studio. It
 * holds Scene Generation (Scene Studio, where an uploaded script is split into
 * its scenes) and Existing Scripts (every saved script). Each entry opens its
 * page, and that page stays lit in the sidebar alone: the tab never claims a
 * page the sidebar holds. A guest, who cannot use either page, is not offered it.
 */
import { expect, test } from '@playwright/test';

import { guestOf } from './journeys/people';
import { pageReady, seedOrg, useSession } from './fixtures';

test('Content Studio opens Scene Generation and Existing Scripts, and lights neither in the Menu bar', async ({ page, context }) => {
  const org = await seedOrg('content-studio-menu');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);

  const tab = page.getByTestId('menu-content');
  await expect(tab).toHaveText(/Content Studio/);
  await tab.click();
  await expect(page.getByTestId('menu-entry-scene-generation')).toHaveText(/Scene Generation/);
  await expect(page.getByTestId('menu-entry-existing-scripts')).toHaveText(/Existing Scripts/);

  await page.getByTestId('menu-entry-scene-generation').click();
  await expect(page).toHaveURL(/\/scene$/);
  await pageReady(page);
  // Scene Studio is the sidebar's: it alone is lit, and nothing in the Menu bar is.
  await expect(page.getByTestId('nav-scene')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-testid="menubar"] [aria-current="page"]')).toHaveCount(0);

  await page.getByTestId('menu-content').click();
  await page.getByTestId('menu-entry-existing-scripts').click();
  await expect(page).toHaveURL(/\/content-studio$/);
  await pageReady(page);
  await expect(page.getByTestId('content-studio')).toBeVisible();
  await expect(page.getByTestId('nav-content-studio')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-testid="menubar"] [aria-current="page"]')).toHaveCount(0);
});

test('a guest on a production is not offered Content Studio', async ({ page, context }) => {
  const org = await seedOrg('content-studio-guest');
  const guest = await guestOf(org, { name: 'Guest Director', persona: 'director', role: 'director' });
  await useSession(context, guest);
  await page.goto('/portal/reviews');
  await pageReady(page);
  // The bar is drawn for the guest (its research pill is), and Content Studio is not in it.
  await expect(page.getByTestId('menubar')).toBeVisible();
  await expect(page.getByTestId('menu-content')).toHaveCount(0);
});
