/**
 * SIR'S 7 DECEMBER WEBSITE FONTS: a replacement picked on the page changes the
 * whole site for that browser — on another page, after a reload — and Reset
 * all puts the house face back.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/** The face the studio frame's root is set in, as the browser computed it. */
async function rootFace(page: Page): Promise<string> {
  await expect(page.locator('.sv-root')).toHaveCount(1);
  return page.evaluate(() => getComputedStyle(document.querySelector('.sv-root') as Element).fontFamily);
}

test('replacing Inter with Manrope changes every page in this browser, until Reset all', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('s7-fonts');
  await useSession(context, org);
  await page.goto('/website-fonts');
  await expect(page.locator('[data-testid="fonts"][data-hydrated="true"]')).toBeVisible();
  // One h1 a page: the head's "Website fonts"; the hero's line under it is not a second one.
  await expect(page.getByRole('heading', { level: 2, name: 'Every font on the site, category by category' })).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);

  // Used fonts: the four house faces, none replaced yet.
  await expect(page.getByTestId('fonts-face')).toHaveCount(4);
  await expect(page.getByTestId('fonts-active')).toHaveCount(0);
  await expect.poll(() => rootFace(page)).toMatch(/^"?Inter/);

  // Available fonts: Manrope's card, Replace → Inter.
  await page.getByTestId('fonts-tab-avail').click();
  const manrope = page.locator('[data-testid="fonts-card"][data-font="Manrope"]');
  await manrope.locator('[data-testid="fonts-replace"][data-face="Inter"]').click();
  await expect(page.locator('[data-testid="fonts-active"] [data-face="Inter"]')).toContainText('Manrope');
  await expect.poll(() => rootFace(page)).toMatch(/^'?"?Manrope/);

  // Another page, then a reload: still Manrope.
  await page.goto('/projects');
  await expect.poll(() => rootFace(page)).toMatch(/^'?"?Manrope/);
  await page.reload();
  await expect.poll(() => rootFace(page)).toMatch(/^'?"?Manrope/);

  // Reset all: Inter again, here and after a reload.
  await page.goto('/website-fonts');
  await expect(page.locator('[data-testid="fonts"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('fonts-reset').click();
  await expect(page.getByTestId('fonts-active')).toHaveCount(0);
  await expect.poll(() => rootFace(page)).toMatch(/^"?Inter/);
  await page.reload();
  await expect.poll(() => rootFace(page)).toMatch(/^"?Inter/);
});
