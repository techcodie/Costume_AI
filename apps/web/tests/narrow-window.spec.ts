/**
 * ══ A NARROW WINDOW DEGRADES, IT DOES NOT BREAK ══
 *
 * This is not a claim that the product is a mobile one. It is not: the
 * measurement canvases are a 272px rail beside a 40×56 grid, and a phone is
 * not where a costume department works. The claim is narrower and worth
 * holding anyway — a laptop at half-screen, a projector at an odd aspect, a
 * teacher's browser zoomed to 150% all land in the same place, and what used
 * to happen there was that the navigation rail took 272px of a 390px window
 * and left the application 118px wide with the document scrolled sideways.
 *
 * ── WHY THIS FILE EXISTS AT ALL ──
 *
 * The stacked layout shipped with no test of its own. What that cost was
 * found by screenshot rather than by assertion: `.nav` was un-stuck with
 * `position: static`, which also stopped it being a containing block, and
 * `.nav::after` — the 3px accent seam, absolutely positioned against it —
 * escaped to the initial containing block and drew a red-to-black bar lying
 * across the measurements form most of a page further down.
 *
 * Nothing about that is visible to a test that only measures widths, so the
 * containing-block relationship is asserted here directly. It is the thing
 * that became impossible, rather than the thing that became narrow.
 */
import { test, expect } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/** Where the stacked layout takes over. Chosen from the product — it is where
 *  the rail costs more than a third of the window — not from any device. */
const BREAKPOINT = 900;

test.describe('a narrow window', () => {
  test('stacks the navigation, keeps the accent seam attached, and never scrolls sideways', async ({ page, context }) => {
    const org = await seedOrg('narrow-window');
    await useSession(context, org);

    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/characters');
    const nav = page.locator('.nav');
    await expect(nav).toBeVisible();

    /*
     * THE SEAM'S CONTAINING BLOCK IS STILL THE NAV.
     *
     * `.nav::after` cannot be selected or measured, so the assertion is on the
     * relationship that decides where it lands: an absolutely positioned child
     * resolves against the nearest positioned ancestor, and `static` is the one
     * value that removes the nav from that role. Anything else keeps the seam
     * on the nav's own edge.
     */
    const position = await nav.evaluate((el) => getComputedStyle(el).position);
    expect(position, 'the nav stopped being a containing block, so .nav::after escapes it')
      .not.toBe('static');

    /* The rail became a strip: it spans the window rather than eating a third
       of it, and the application gets the width back. */
    const box = await nav.boundingBox();
    expect(box, 'the nav has no box').not.toBeNull();
    expect(box?.width ?? 0).toBeGreaterThan(300);
    const main = await page.locator('.main').boundingBox();
    expect(main, 'the main column has no box').not.toBeNull();
    expect(main?.width ?? 0, 'the application was squeezed by the rail').toBeGreaterThan(340);

    /* And the document itself does not move sideways. */
    const sideways = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0);
  });

  test('leaves the desktop rail exactly as it was', async ({ page, context }) => {
    const org = await seedOrg('wide-window');
    await useSession(context, org);

    await page.setViewportSize({ width: BREAKPOINT + 1, height: 900 });
    await page.goto('/characters');
    const nav = page.locator('.nav');
    await expect(nav).toBeVisible();

    /* Still the rail: the full-height sticky column, at its own width. A
       stacked strip at this size would be the regression in the other
       direction, and it would look like a redesign nobody asked for. */
    const box = await nav.boundingBox();
    expect(box?.width ?? 0, 'the rail lost its width above the breakpoint')
      .toBeGreaterThan(200);
    expect(box?.height ?? 0, 'the rail stopped being full height').toBeGreaterThan(600);
  });
});
