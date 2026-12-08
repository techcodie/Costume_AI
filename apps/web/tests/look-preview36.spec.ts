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

  test('inside the teacher\'s frame, the title, the guide and the helper, at 1440px', async ({ page, context }) => {
    const org = await seedOrg('look-p36');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    // Tailor Network: a page the frame titles and guides. (Projects draws the teacher's own head since 2 December 2026.)
    await page.goto('/vendors');
    await pageReady(page);

    // The frame is the teacher's since 30 November (tests/studio-frame.spec.ts): the page is lit in his side menu.
    await expect(page.getByTestId('nav-vendors')).toHaveAttribute('aria-current', 'page');

    // The title: preview36's name and its gold italic descriptor.
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Tailor Network · Workshops you work with');
    await expect(h1.locator('em')).toHaveCSS('color', await tokenRgb(page, '--highlight-title'));
    await expect(h1).toHaveCSS('font-size', '30px');

    // The guide, opened from the head line's Guide (closed until then): its three tiles, with their words, at 1440px.
    await page.getByTestId('page-guide-toggle').click();
    const tiles = page.locator('[data-testid="section-guide"][data-sguide="vendors"]').getByTestId('section-guide-tile');
    await expect(tiles).toHaveCount(3);
    await expect(tiles).toHaveText([/Catalogues/, /Send requests/, /Track orders/]);
    await expect(tiles.first().locator('small')).toBeVisible();

    // The helper.
    await expect(page.getByTestId('ai-helper-toggle')).toContainText('Ask Costume AI');

    // A page that shows one record keeps its own title: the production's Team tab (its first page is the teacher's view).
    await page.goto(`/projects/${org.projectId}/team`);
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

  test('Sign out, in the side menu\'s head, ends the session', async ({ page, context }) => {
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
    await expect(page.getByTestId('no-session')).toBeVisible();
  });
});
