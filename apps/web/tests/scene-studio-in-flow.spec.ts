/**
 * SCENE STUDIO STAYS IN THE PAGE: beside the sidebar, scrolling with the
 * document.
 *
 * On 2026-11-05 the deployed site combined main with a branch whose
 * full-screen moodboard editor styles `.studio` as `position: fixed; inset: 0;
 * z-index: 40`. Scene Studio's root carried the class `studio`, so on that
 * build the page covered the sidebar and could not scroll: most of it sat
 * below the window, and the wheel moved nothing.
 *
 * Every test runs twice: as the app ships, and with that rule added to the
 * page, because the failure exists only where the two meet. The first run
 * proves the assertions pass on a page that is fine, so the second cannot be
 * passing for some other reason.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** The moodboard editor's root rule, as it was on the deployed site. */
const FOREIGN_STUDIO_RULE =
  '.studio { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; min-width: 0; }';

async function upload(page: Page, fixture: string): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
}

for (const foreign of [false, true]) {
  const variant = foreign ? 'next to a page that styles .studio as a fixed layer' : 'as shipped';

  test.describe(`Scene Studio stays in the page, ${variant}`, () => {
    test.beforeEach(async ({ page, context }) => {
      const org = await seedOrg(foreign ? 'in-flow-foreign' : 'in-flow');
      await useSession(context, org);
      // The reading view ("Full script & breakdown") is the panel this spec scrolls to.
      await page.goto('/scene?view=script');
      await upload(page, 'pdf-standard.pdf');
      await expectBreakdown(page);
      if (foreign) await page.addStyleTag({ content: FOREIGN_STUDIO_RULE });
    });

    test('its root is in the flow, and the sidebar is not covered', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByTestId('scene-studio')).toHaveCSS('position', 'static');

      const nav = page.getByRole('navigation', { name: 'Designer sections' });
      await expect(nav).toBeVisible();
      const box = await nav.boundingBox();
      expect(box, 'the sidebar has a box').not.toBeNull();
      // What a click inside the sidebar would land on.
      const point = { x: (box?.x ?? 0) + 12, y: (box?.y ?? 0) + 40 };
      await expect.poll(() => page.evaluate(({ x, y }) => {
        const hit = document.elementFromPoint(x, y);
        return hit?.closest('nav[aria-label="Designer sections"]') != null;
      }, point), { message: 'a point inside the sidebar hits the sidebar, not Scene Studio' }).toBe(true);
    });

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      test(`the bottom of the scene panel can be scrolled to, at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const panel = page.getByTestId('scene-panel');
        await expect(panel).toBeVisible();

        const bottom = async (): Promise<number> => {
          const b = await panel.boundingBox();
          return b === null ? Number.NaN : b.y + b.height;
        };
        // NOT VACUOUS: the panel ends below the window, so reaching it takes a scroll.
        await expect.poll(bottom, {
          message: 'the panel ends below the window, so this test needs the page to scroll',
        }).toBeGreaterThan(viewport.height);

        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect.poll(() => page.evaluate(() => window.scrollY), {
          message: 'the window scrolled',
        }).toBeGreaterThan(0);
        await expect.poll(bottom, {
          message: 'the panel’s bottom edge is inside the window',
        }).toBeLessThanOrEqual(viewport.height + 1);
      });
    }
  });
}
