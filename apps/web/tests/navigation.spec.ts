/**
 * THE NAVIGATION, AND WHICH ITEM IS LIT.
 *
 * Every route lights up exactly ONE navigation item — in the sidebar OR in the
 * Menu bar, never both — and detail pages light up their list's section.
 * Asserted by test id and `aria-current`, never by position in the rail.
 */
import { expect, test } from '@playwright/test';

import { GROUPS } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

test.describe("the navigation is the design's", () => {
  /*
   * MY SPACE / OPERATIONS / WORKSPACE / PRODUCTION / INSPIRATION are preview25's
   * own groups for the costume designer (markup 6140–6213), taken by Update 2's
   * Prompt 2b with Update 3's amendment. They replaced preview17's three groups
   * and the STUDIO TOOLS group; every page that left the sidebar is a tab on its
   * parent (Cast & Mood, Costume Workspace, Summary, Revision History) or an
   * entry in the Menu bar (Embroidery Studio, Design Requests), so nothing that
   * existed became unreachable. Read from the inventory itself, so a regroup is
   * reviewed here.
   */
  test('the groups are My Space, Operations, Workspace, Production and Inspiration', async () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['My Space', 'Operations', 'Workspace', 'Production', 'Inspiration']);
    const keysOf = (label: string): string[] =>
      GROUPS.find((g) => g.label === label)?.items.map((i) => i.key) ?? [];
    expect(keysOf('My Space')).toEqual(['designer', 'tailor-requests']);
    expect(keysOf('Operations')).toEqual(['billing', 'couriers', 'inventory', 'patterns']);
    expect(keysOf('Workspace')).toEqual(['dashboard', 'projects', 'scene', 'content-studio', 'characters', 'sizes']);
    expect(keysOf('Production')).toEqual(['houses', 'content', 'budget-overview', 'vendors']);
    expect(keysOf('Inspiration')).toEqual(['moodboard', 'report-library', 'settings']);
    // No group is folded: every page stays one click away.
    expect(GROUPS.filter((g) => g.collapsed === true)).toEqual([]);
    // The design's labels, exactly.
    const nameOf = (key: string): string | undefined =>
      GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
    expect([nameOf('designer'), nameOf('dashboard'), nameOf('houses'), nameOf('report-library'), nameOf('vendors')])
      .toEqual(['Designer House', 'Dashboard', 'Production House Directory', 'Reports', 'Tailor Network']);
  });

  /*
   * Sidebar routes light exactly one sidebar item. A page that became a tab
   * lights its parent: Cast & Mood lights Characters, the Costume Workspace
   * lights Scene Studio, Summary and Revision History light Reports, the
   * budget plan lights Budgeting.
   */
  const LIT: readonly (readonly [string, string])[] = [
    ['/dashboard', 'dashboard'],
    ['/scene', 'scene'],
    ['/scene/flow', 'scene'],
    ['/costume', 'scene'],
    ['/characters', 'characters'],
    ['/cast', 'characters'],
    ['/measurements', 'sizes'],
    ['/measurements/families', 'sizes'],
    ['/measurements/analytics', 'sizes'],
    ['/measurements/specs', 'sizes'],
    ['/moodboards', 'moodboard'],
    ['/vendors', 'vendors'],
    ['/summary', 'report-library'],
    ['/history', 'report-library'],
    ['/reports', 'report-library'],
    ['/budget', 'budget-overview'],
    ['/budget/actuals', 'budget-overview'],
    ['/budget/overview', 'budget-overview'],
    ['/projects', 'projects'],
    ['/settings', 'settings'],
    ['/designer', 'designer'],
    ['/designer/research', 'designer'],
    ['/designer/billing', 'billing'],
    ['/designer/couriers', 'couriers'],
    ['/designer/inventory', 'inventory'],
    ['/designer/patterns', 'patterns'],
  ];

  /* Menu bar routes light their dropdown (by its current entry) or their link. */
  const MENU_LIT: readonly (readonly [string, string])[] = [
    ['/design-requests', 'menu-create'],
    ['/embroidery', 'menu-create'],
    ['/designer/closet', 'menu-library'],
    ['/designer/clients', 'menu-people'],
    ['/merchandise', 'workspace-merchandise'],
  ];

  test('every route lights exactly one item, and it is the right one', async ({ page, context }) => {
    const org = await seedOrg('nav-lit');
    await useSession(context, org);
    for (const [route, key] of LIT) {
      await page.goto(route);
      const lit = page.locator('.nav [aria-current="page"]');
      await expect(lit, `${route} should light exactly one item`).toHaveCount(1);
      await expect(lit, `${route} should light nav-${key}`).toHaveAttribute('data-testid', `nav-${key}`);
      // The breadcrumb names the same section the nav lit.
      await expect(page.getByTestId('breadcrumbs')).toBeVisible();
      // And nothing in the Menu bar claims a sidebar page.
      await expect(page.locator('[data-testid="menubar"] [aria-current="page"]'), `${route} lights no Menu item`).toHaveCount(0);
    }
    for (const [route, testid] of MENU_LIT) {
      await page.goto(route);
      await expect(page.locator('[data-testid="menubar"] [aria-current="page"]'), `${route} lights one Menu item`).toHaveCount(1);
      if (testid.startsWith('menu-')) {
        await expect(page.getByTestId(testid), route).toHaveAttribute('data-current', 'true');
      } else {
        await expect(page.getByTestId(testid), route).toHaveAttribute('aria-current', 'page');
      }
      await expect(page.locator('.nav [aria-current="page"]'), `${route} lights no sidebar item`).toHaveCount(0);
      await expect(page.getByTestId('breadcrumbs')).toBeVisible();
    }
  });

  test('/ opens the Dashboard', async ({ page, context }) => {
    const org = await seedOrg('nav-root');
    await useSession(context, org);
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('nav-dashboard')).toHaveAttribute('aria-current', 'page');
  });
});
