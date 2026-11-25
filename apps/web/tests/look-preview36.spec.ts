/**
 * THE SHARED CHROME AS PREVIEW36 DRAWS IT (the look track, 23–24 November 2026).
 *
 * preview36 is the specification; lib/tokens.ts's CHROME holds its computed
 * values. What is asserted:
 *
 *   - the two tables the chrome reads name real things: every route in
 *     lib/page-titles.ts is a page of the app (a title for a page that does
 *     not exist is a title nobody sees, and a typo there is silent), and every
 *     sidebar item any role draws has its tile in lib/nav-tiles.ts (an item
 *     missing from it would quietly take a tint by position, which is not the
 *     tint preview36 gives it);
 *   - on a fresh organisation at 1440×900, read from computed style, by
 *     identity (test ids), with every first read an auto-retrying wait:
 *       · the current sidebar item is the solid navy pill with ivory words,
 *         its tile white and its edge navy; another item's tile has the tint
 *         preview36 gives that item;
 *       · the Menu bar holds preview36's nine pills in one row, each steel
 *         pill with its icon in a white bubble at its right end;
 *       · the title is preview36's "<name> · <descriptor>", the descriptor in
 *         the gold italic; a page that shows one record keeps its own title;
 *       · the page guide shows its three tiles with their words, and the
 *         Students workspace has the band too, as preview36 draws it there;
 *       · the helper reads "Costume AI help"; Sign out ends the session.
 *
 * The colours asserted are the default theme's, so each is compared with the
 * token it comes from, read from the page — a test that compared literals
 * would pass against a stylesheet that had stopped using the tokens.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { NAV_TILES } from '../lib/nav-tiles';
import { GROUPS } from '../lib/nav';
import { PAGE_TITLES } from '../lib/page-titles';
import { ROLE_SIDEBARS, sidebarFor } from '../lib/role-nav';
import { pageReady, seedOrg, useSession } from './fixtures';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

/** The custom property `name` as the page computed it, as the rgb() a computed colour is compared in. */
async function tokenRgb(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    return rgb;
  }, name);
}

test.describe('the chrome as preview36 draws it', () => {
  test('every titled route is a page, and every sidebar item has its tile', () => {
    const routes = Object.keys(PAGE_TITLES);
    expect(routes.length, 'the title table is empty').toBeGreaterThan(50);
    const missing = routes.filter((r) => !existsSync(path.join(APP, r, 'page.tsx')));
    expect(missing, 'lib/page-titles.ts titles a route the app has no page for').toEqual([]);

    const personas = [undefined, ...Object.keys(ROLE_SIDEBARS)];
    const keys = new Set(personas.flatMap((p) => sidebarFor(p).flatMap((g) => g.items.map((i) => i.key))));
    // Non-vacuity: the designer's own list is in there.
    for (const g of GROUPS) for (const i of g.items) expect(keys.has(i.key), `${i.key} was not collected`).toBe(true);
    const untiled = [...keys].filter((k) => NAV_TILES[k] === undefined);
    expect(untiled, 'a sidebar item has no tile in lib/nav-tiles.ts, so it takes a tint by position').toEqual([]);
  });

  test('the sidebar, the Menu bar, the title, the guide and the helper, at 1440px', async ({ page, context }) => {
    const org = await seedOrg('look-p36');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/projects');
    await pageReady(page);

    // The current item: a solid navy pill, ivory words, a white tile, a navy edge.
    const current = page.getByTestId('nav-projects');
    await expect(current).toHaveAttribute('aria-current', 'page');
    const accent = await tokenRgb(page, '--accent');
    const onAccent = await tokenRgb(page, '--on-accent');
    await expect(current).toHaveCSS('background-color', accent);
    await expect(current).toHaveCSS('color', onAccent);
    await expect(current).toHaveCSS('border-top-color', accent);
    await expect(current.locator('.nav__tile')).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.92)');
    // Another item's tile: the tint preview36 gives it (Characters: the first; Sizes: the second), with its colour icon.
    await expect(page.getByTestId('nav-characters').locator('.nav__tile')).toHaveCSS('background-color', await tokenRgb(page, '--tile-1'));
    await expect(page.getByTestId('nav-sizes').locator('.nav__tile')).toHaveCSS('background-color', await tokenRgb(page, '--tile-2'));
    await expect(page.getByTestId('nav-characters').locator('img[data-fluent]')).toHaveAttribute('data-fluent', 'performing-arts');
    // Not the current item: the rail's own words, no pill.
    await expect(page.getByTestId('nav-characters')).toHaveCSS('color', await tokenRgb(page, '--nav-item'));

    // The Menu bar: preview36's nine pills and the teacher's Content Studio (25 November 2026), ten in one row,
    // steel, each icon in its bubble at the right.
    const bar = page.getByTestId('menubar');
    await expect(page.getByTestId('workspace-shop')).toBeVisible();
    await expect(page.getByTestId('menu-content')).toBeVisible();
    const shown = await bar.locator('.menubar__items > *').evaluateAll((els) => els
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(shown, 'the Menu bar does not hold ten controls at 1440px').toHaveLength(10);
    expect(Math.max(...shown) - Math.min(...shown), 'the ten are not one row').toBeLessThanOrEqual(8);
    const merch = page.getByTestId('workspace-merchandise');
    await expect(merch.locator('.menubar__bubble img[data-fluent]')).toHaveAttribute('data-fluent', 't-shirt');
    expect(await merch.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
    const [pillBox, bubbleBox] = await Promise.all([merch.boundingBox(), merch.locator('.menubar__bubble').boundingBox()]);
    expect((bubbleBox?.x ?? -1) + (bubbleBox?.width ?? 0), 'the icon is not at the pill\'s right end').toBeGreaterThan((pillBox?.x ?? 0) + (pillBox?.width ?? 0) - 12);
    // Search, the bell and Help: in the row under the bar.
    await expect(page.getByTestId('menu-tools')).toBeVisible();
    await expect(bar.getByTestId('sidebar-search')).toHaveCount(0);

    // The title: preview36's name and its gold italic descriptor.
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Projects · All productions');
    await expect(h1.locator('em')).toHaveCSS('color', await tokenRgb(page, '--highlight-title'));
    await expect(h1).toHaveCSS('font-size', '30px');

    // The guide: its three tiles, with their words, at 1440px.
    const tiles = page.locator('[data-testid="section-guide"][data-sguide="projects"]').getByTestId('section-guide-tile');
    await expect(tiles).toHaveCount(3);
    await expect(tiles).toHaveText([/Scenes & looks/, /Approvals/, /Budgets/]);
    await expect(tiles.first().locator('small')).toBeVisible();

    // The helper.
    await expect(page.getByTestId('ai-helper-toggle')).toHaveText(/Costume AI help/);

    // A page that shows one record keeps its own title.
    await page.goto(`/projects/${org.projectId}`);
    await pageReady(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('data-title', 'own');

    // The Students workspace has preview36's band too: a page with no help says its descriptor, with preview36's fallback tiles.
    await page.goto('/students/assignments');
    await pageReady(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assignments · Draft · parse scenes · plan costumes');
    const band = page.locator('[data-testid="section-guide"][data-sguide="student-assignments"]');
    await expect(band).toHaveAttribute('data-words', 'title');
    await expect(band.getByTestId('section-guide-line')).toHaveText('Draft · parse scenes · plan costumes');
    await expect(band.getByTestId('section-guide-tile')).toHaveText([/Learn/, /Explore/, /Get going/]);
  });

  test('Sign out, in the profile block, ends the session', async ({ page, context }) => {
    const org = await seedOrg('look-signout');
    await useSession(context, org);
    await page.goto('/projects');
    await pageReady(page);
    const out = page.getByTestId('sidebar-sign-out');
    await expect(out).toBeEnabled();
    await out.click();
    await expect(page).toHaveURL(/\/sign-in/);
    // The session is gone on the server as well: a signed-in page now says so.
    await page.goto('/projects');
    await expect(page.getByTestId('sidebar-profile')).toHaveCount(0);
  });
});
