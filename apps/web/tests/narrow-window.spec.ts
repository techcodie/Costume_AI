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
 *
 * ── THE LAYOUT IT HOLDS CHANGED (web/easy-to-use) ──
 *
 * The stacked strip below 900px is gone. Below 1024px the rail is an icon
 * rail with the names as tooltips; below 768px it leaves the page and is a
 * drawer behind a Menu button. The claims this file exists for are unchanged
 * and still asserted — the application keeps the width, the document never
 * scrolls sideways, and the accent seam stays attached to the nav — plus the
 * drawer's own: it is out of the way until asked for, and reachable when it is.
 * BREAKPOINT followed in one edit, as it was written to.
 */

import { test, expect } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/** Below BREAKPOINT the nav is a drawer, below RAIL an icon rail; each width
 *  itself keeps the wider layout. app/ux.css holds the same two (as 767/1023). */
const BREAKPOINT = 768;
const RAIL = 1024;

test.describe('a narrow window', () => {
  test('puts the navigation in a drawer, keeps the accent seam attached, and never scrolls sideways', async ({ page, context }) => {
    const org = await seedOrg('narrow-window');
    await useSession(context, org);

    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/characters');
    const nav = page.locator('.nav');
    const menu = page.getByTestId('sidebar-menu');

    /* Out of the way until asked for: the application gets the whole width. */
    await expect(menu).toBeVisible();
    await expect(nav).toBeHidden();
    const main = await page.locator('.main').boundingBox();
    expect(main, 'the main column has no box').not.toBeNull();
    expect(main?.width ?? 0, 'the application was squeezed by the nav').toBeGreaterThan(340);

    /* And the document itself does not move sideways, closed or open. */
    const sideways = (): Promise<number> => page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await sideways(), 'the page scrolls sideways').toBeLessThanOrEqual(0);

    /* Asked for: the drawer opens with every item named, and is usable. */
    await menu.click();
    await expect(nav).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    const box = await nav.boundingBox();
    expect(box?.width ?? 0, 'the drawer is too narrow to read').toBeGreaterThan(250);
    await expect(page.getByTestId('nav-sizes')).toBeVisible();
    await expect(page.getByTestId('nav-sizes')).toContainText('Sizes & Measurements');
    expect(await sideways(), 'opening the drawer scrolled the page sideways').toBeLessThanOrEqual(0);

    /*
     * RELATIVE OR FIXED, NEVER STATIC — the original reason for this file.
     * A static nav stops being a containing block and `.nav::after` escapes.
     */
    const position = await nav.evaluate((el) => getComputedStyle(el).position);
    expect(position, 'the nav stopped being a containing block, so .nav::after escapes it')
      .not.toBe('static');

    /* Escape closes it and hands focus back to the button that opened it. */
    await page.keyboard.press('Escape');
    await expect(nav).toBeHidden();
    await expect(menu).toBeFocused();

    /* A link inside it navigates, and the drawer closes behind it. */
    await menu.click();
    await page.getByTestId('nav-sizes').click();
    await expect(page).toHaveURL(/\/measurements$/);
    await expect(nav).toBeHidden();
  });

  test('is an icon rail between the drawer and the full rail, with names as tooltips', async ({ page, context }) => {
    const org = await seedOrg('rail-window');
    await useSession(context, org);

    await page.setViewportSize({ width: BREAKPOINT, height: 900 });
    await page.goto('/characters');
    const nav = page.locator('.nav');
    await expect(nav).toBeVisible();
    await expect(page.getByTestId('sidebar-menu')).toBeHidden();
    const box = await nav.boundingBox();
    expect(box?.width ?? 0, 'the icon rail should be narrow').toBeLessThan(100);
    expect(box?.height ?? 0, 'the rail stopped being full height').toBeGreaterThan(600);

    /* The name is still the item's accessible name, and a tooltip on focus. */
    const item = page.getByTestId('nav-sizes');
    await expect(item).toHaveAccessibleName(/Sizes & Measurements/);
    await item.focus();
    const tip = await item.evaluate((el) => {
      const after = getComputedStyle(el, '::after');
      return { content: after.content, visibility: after.visibility };
    });
    expect(tip.content).toContain('Sizes & Measurements');
    expect(tip.visibility).toBe('visible');
  });

  test('leaves the desktop rail exactly as it was', async ({ page, context }) => {
    const org = await seedOrg('wide-window');
    await useSession(context, org);

    await page.setViewportSize({ width: RAIL, height: 900 });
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
