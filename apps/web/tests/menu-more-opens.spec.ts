/**
 * ══ THE MENU BAR'S MORE OPENS, AND STAYS OPEN, AT 1280px ══
 * (before the deploy, 23 November 2026)
 *
 * Journey J.5 saw More fail at 1280px: on its second use in a page — More
 * clicked, then "Freelance gigs" inside it — the entry never became visible;
 * the screenshot showed More highlighted and no panel. Below 1440px Community,
 * Marketplace, Shop and Freelance gigs fold into More (Prompt 17.5; 1440 since
 * the look as preview36 draws it, 24 November 2026). Every
 * entry is found by its own test id (`menu-more-<key>`), never by its place.
 *
 * An open panel is `fixed` at its button's rectangle, so it closes when the
 * page moves the button. Asserted here:
 *
 *   - More opens from the top of a page, and from a page scrolled down (the
 *     bar is not sticky, so the click brings it back into view first);
 *   - J.5's own path at 1280px: More → Community, a person added, then More →
 *     Freelance gigs;
 *   - a scroll that was already on its way when More was pressed — the window
 *     coming back to the bar, a trackpad still gliding — does not close the
 *     panel it opened: made certain by scrolling and pressing in one task, and
 *     reading only after two frames, when that scroll's event has been
 *     delivered (a read straight after the press would see the panel open
 *     either way, and prove nothing);
 *   - a scroll inside the page that leaves the bar where it is does not close
 *     it; a scroll that moves the bar still does, as before.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';

const WINDOW = { width: 1280, height: 640 };

/**
 * Scrolls the page until More is out of view. Its premise, not a number standing in for it: the page must scroll
 * further than the bar's own foot, or no scroll takes the bar out of view. (It read "more than 200px", which the
 * page cleared until the look as preview36 draws it made the page's head shorter, 24 November 2026.)
 */
async function scrolledDown(page: Page): Promise<void> {
  // The page's own content arrives after it loads, so its height is polled, never read once (CLAUDE.md).
  const room = (): Promise<number> => page.evaluate(() => {
    const bar = document.querySelector('[data-testid="menubar"]');
    if (bar === null) return -1;
    const foot = bar.getBoundingClientRect().bottom + window.scrollY;
    return document.documentElement.scrollHeight - window.innerHeight - foot;
  });
  await expect.poll(room, {
    message: 'the page does not scroll far enough to take the bar out of view, so this proves nothing about a scrolled page',
  }).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByTestId('menu-more')).not.toBeInViewport();
}

test.describe('More, at 1280px', () => {
  test.beforeEach(async ({ page, context }) => {
    const org = await seedOrg('menu-more');
    await useSession(context, org);
    await page.setViewportSize(WINDOW);
  });

  test('from the top of a page it opens, and its entry leads there', async ({ page }) => {
    await page.goto('/home');
    await pageReady(page);
    await page.getByTestId('menu-more').click();
    await expect(page.getByTestId('menu-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('menu-more-graphic-designers')).toBeVisible();
    await page.getByTestId('menu-more-graphic-designers').click();
    await expect(page).toHaveURL(/\/graphic-designers$/);
  });

  test('from a page scrolled down it opens and stays open, and its entry leads there', async ({ page }) => {
    await page.goto('/home');
    await pageReady(page);
    await scrolledDown(page);
    await page.getByTestId('menu-more').click();
    await expect(page.getByTestId('menu-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    await page.getByTestId('menu-more-gigs').click();
    await expect(page).toHaveURL(/\/gigs$/);
  });

  test('J.5’s path: More → Community, a person added, then More → Freelance gigs', async ({ page }) => {
    await page.goto('/home');
    await pageReady(page);
    await page.getByTestId('menu-more').click();
    await page.getByTestId('menu-more-graphic-designers').click();
    await expect(page).toHaveURL(/\/graphic-designers$/);
    await pageReady(page);
    await page.getByTestId('talent-add').click();
    await page.getByTestId('talent-name').pressSequentially('Asha Rao');
    await page.getByTestId('talent-skills').pressSequentially('Poster design, Lettering');
    await page.getByTestId('talent-save').click();
    await expect(page.getByTestId('talent-card')).toHaveCount(1);
    await page.getByTestId('menu-more').click();
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    await page.getByTestId('menu-more-gigs').click();
    await expect(page).toHaveURL(/\/gigs$/);
  });

  test('a scroll already on its way when More is pressed does not close the panel it opened', async ({ page }) => {
    await page.goto('/home');
    await pageReady(page);
    await scrolledDown(page);
    // The window comes back to the bar and More is pressed before that scroll's event is delivered.
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>('[data-testid="menu-more"]')?.click();
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))));
    });
    await expect(page.getByTestId('menu-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
  });

  test('a scroll inside the page leaves More open; scrolling the bar away closes it, as before', async ({ page }) => {
    await page.goto('/home');
    await pageReady(page);
    await page.getByTestId('menu-more').click();
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    // A box that scrolls by itself, inside the page: the bar does not move.
    await page.evaluate(async () => {
      const box = document.createElement('div');
      box.setAttribute('data-testid', 'inner-scroller');
      box.style.cssText = 'height:60px;overflow:auto';
      box.innerHTML = '<div style="height:400px"></div>';
      document.querySelector('main#main')?.append(box);
      box.scrollTop = 120;
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))));
    });
    await expect(page.getByTestId('inner-scroller')).toHaveJSProperty('scrollTop', 120);
    await expect(page.getByTestId('menu-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    // The page itself scrolls: the bar moves, and the panel fixed beside it closes.
    await page.evaluate(async () => {
      window.scrollBy(0, 160);
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))));
    });
    await expect(page.getByTestId('menu-more')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('menu-more-gigs')).toBeHidden();
  });
});
