/**
 * ON A PHONE: THE CHAT CORNER NEVER KEEPS A CONTROL UNDER IT, AND THE MENU ROW SAYS IT SCROLLS.
 *
 * Two things a person found at 390px:
 *
 *   - the round "Ask Costume AI" button stood over the page's own controls ("Check continuity" in Scene Studio, the
 *     Families link on Sizes & Measurements). It now steps aside while the page is read downwards and is back on the
 *     first upward scroll, at the top and at the foot — where the page keeps room under its last row.
 *   - the menu row (About us · Design studio · …) stopped at the glass mid-word with no sign it scrolls. It now has a
 *     round arrow at each edge that has more, and none where it has not.
 *
 * Asserted as what became IMPOSSIBLE, not as timing: while aside, the point the button rested on belongs to the page;
 * at the foot, no control is under the button at all.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';

const PHONE = { width: 390, height: 844 };

/** Every point of the launcher's box, and whether the page has a control there once the launcher is out of the way. */
async function controlsUnder(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<string[]> {
  return page.evaluate((b) => {
    const launcher = document.querySelector<HTMLElement>('[data-testid="ai-helper-root"]');
    if (launcher === null) throw new Error('no chat corner on the page');
    const was = launcher.style.visibility;
    launcher.style.visibility = 'hidden';
    try {
      const hits: string[] = [];
      for (const fx of [0.1, 0.5, 0.9]) {
        for (const fy of [0.1, 0.5, 0.9]) {
          const at = document.elementFromPoint(b.x + b.width * fx, b.y + b.height * fy);
          const control = at?.closest('a, button, input, select, textarea, summary, [role="button"], [role="tab"]');
          if (control instanceof HTMLElement) hits.push(control.dataset['testid'] ?? control.tagName);
        }
      }
      return hits;
    } finally {
      launcher.style.visibility = was;
    }
  }, box);
}

test.describe('on a phone', () => {
  test('the chat corner steps aside while the page is read downwards, comes back, and covers no control at the foot', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('phone-corner');
    await useSession(context, org);
    await page.setViewportSize(PHONE);
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('text-vo-os.txt'));
    await expectBreakdown(page);
    await page.goto('/scene');
    await pageReady(page);
    await expectBreakdown(page);

    const toggle = page.getByTestId('ai-helper-toggle');
    await expect(toggle).toBeInViewport({ timeout: 30_000 });
    const resting = await toggle.boundingBox();
    if (resting === null) throw new Error('the launcher has no box');

    // Read downwards: the launcher leaves, and the point it rested on is the page's.
    await page.mouse.move(195, 420);
    for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 160);
    await expect(page.locator('html')).toHaveAttribute('data-chat-aside', 'true');
    await expect(toggle).not.toBeInViewport();
    await expect.poll(() => page.evaluate(({ x, y }) => {
      const at = document.elementFromPoint(x, y);
      return at === null ? 'nothing' : at.closest('[data-testid="ai-helper-root"]') === null ? 'page' : 'launcher';
    }, { x: resting.x + resting.width / 2, y: resting.y + resting.height / 2 })).toBe('page');

    // One small upward scroll brings it back, where it can be reached.
    await page.mouse.wheel(0, -120);
    await expect(page.locator('html')).not.toHaveAttribute('data-chat-aside', /.*/);
    await expect(toggle).toBeInViewport();

    // At the foot it is shown, over the room the page keeps under its last row: no control is under it.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(toggle).toBeInViewport();
    await expect(page.locator('html')).not.toHaveAttribute('data-chat-aside', /.*/);
    const atFoot = await toggle.boundingBox();
    if (atFoot === null) throw new Error('the launcher has no box at the foot');
    expect(await controlsUnder(page, atFoot)).toEqual([]);
  });

  test('the menu row has an arrow at each edge with more, and none where it fits', async ({ page, context }) => {
    const org = await seedOrg('phone-menu-row');
    await useSession(context, org);
    await page.setViewportSize(PHONE);
    await page.goto('/dashboard');
    await pageReady(page);

    const row = page.getByTestId('menubar');
    const start = page.getByTestId('menubar-more-start');
    const end = page.getByTestId('menubar-more-end');
    // At the start: more to the right only.
    await expect(row).toHaveAttribute('data-more', 'end');
    await expect(end).toBeVisible();
    await expect(start).toBeHidden();

    // The arrow scrolls the row along; then both ways have more, or the end is reached.
    await end.click();
    await expect(row).toHaveAttribute('data-more', /^(both|start)$/);
    await expect(start).toBeVisible();
    await start.click();
    await expect(row).toHaveAttribute('data-more', 'end');

    // At the very end: more to the left only, and the last entry is not under an arrow.
    await row.locator('.sv-cl').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(row).toHaveAttribute('data-more', 'start');
    await expect(end).toBeHidden();
    await expect(start).toBeVisible();

    // No page here is wider than the phone.
    for (const path of ['/dashboard', '/measurements', '/scene']) {
      await page.goto(path);
      await pageReady(page);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: `${path} scrolls sideways` }).toBeLessThanOrEqual(0);
    }

    // On a wide screen the row fits and neither arrow is drawn.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');
    await pageReady(page);
    await expect(row).toBeVisible();
    await expect(start).toBeHidden();
    await expect(end).toBeHidden();
  });
});
