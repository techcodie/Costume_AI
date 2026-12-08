/**
 * ABOUT'S ✕ CLOSE LEAVES ABOUT (sir, 9 December 2026: "whenever we open about us page, it further doesn't get closed").
 *
 * Close used to be a link to `/`. That sent a member to their home, not back to the page they opened About from.
 * A visitor's `/` has been About itself since #66, so for a visitor Close opened the same page again. Close now
 * returns to the last page this tab was on that was not an About page. With no such page, a member goes home and a
 * visitor goes to the sign-in. Never back into About.
 *
 * And on Innovations no link worked at all. Its Books picture re-rendered forever (useTyped restarted on an array
 * built during render), which kept React from ever finishing a page change: Close, the About links and the menu all
 * did nothing, with no error anywhere. The picture never typed either, which is what the first test below asserts.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';

test.describe("About's Close", () => {
  test('a visitor: Close goes to the sign-in, not back to About', async ({ page }) => {
    await page.goto('/about');
    await pageReady(page);
    const close = page.getByTestId('about-close');
    await expect(close).toHaveAttribute('href', '/sign-in');
    await close.click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('Innovations: its Books picture types, and its links and Close still leave the page', async ({ page }) => {
    await page.goto('/about/innovations');
    await pageReady(page);
    // A restart on every render reset the question to nothing each time, so it never showed a letter.
    await expect(page.locator('[data-viz="bk"] .sv-tt')).toHaveText(/\S{4}/);
    await page.getByTestId('about-nav-link').and(page.locator('[data-section="home"]')).click();
    await expect(page).toHaveURL(/\/about$/);
    await page.goto('/about/innovations');
    await pageReady(page);
    await page.getByTestId('about-close').click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('a member: Close returns to the page About was opened from, even after moving between About pages', async ({ page, context }) => {
    const org = await seedOrg('about-close-back');
    await useSession(context, org);
    await page.goto('/characters');
    await pageReady(page);
    await page.goto('/about');
    await pageReady(page);
    // A second About page in between: Close still skips every About page.
    await page.getByTestId('about-nav-link').and(page.locator('[data-section="inn"]')).click();
    await expect(page).toHaveURL(/\/about\/innovations$/);
    await pageReady(page);
    const close = page.getByTestId('about-close');
    await expect(close).toHaveAttribute('href', '/characters');
    await close.click();
    await expect(page).toHaveURL(/\/characters$/);
  });

  test('a member with nothing to return to: Close goes home', async ({ page, context }) => {
    const org = await seedOrg('about-close-home');
    await useSession(context, org);
    await page.goto('/about');
    await pageReady(page);
    const close = page.getByTestId('about-close');
    await expect(close).toHaveAttribute('href', '/');
    await close.click();
    await expect(page).toHaveURL(/\/designer$/);
  });
});
