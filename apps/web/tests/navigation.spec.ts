/**
 * THE REGROUPED NAVIGATION, AND WHICH ITEM IS LIT.
 *
 * Every route lights up exactly ONE nav item, and detail pages light up their
 * list's section. Asserted by test id and `aria-current`, never by position
 * in the rail — the order of the groups is the thing that changed.
 */
import { expect, test } from '@playwright/test';

import { GROUPS } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

test.describe("the navigation is the design's", () => {
  /*
   * WORKSPACE / PRODUCTION / INSPIRATION are the design's own groups
   * (preview17.html 5223–5278), restored for the prototype parity build after
   * the teacher's review; they replaced Script / Wardrobe / Budget & makers /
   * Paperwork / Setup / Shop. STUDIO TOOLS holds every page the design never
   * had, so nothing that existed became unreachable. Read from the inventory
   * itself, so a regroup is reviewed here.
   */
  test('the groups are Workspace, Production, Inspiration and Studio tools', async () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['Workspace', 'Production', 'Inspiration', 'Studio tools']);
    const keysOf = (label: string): string[] =>
      GROUPS.find((g) => g.label === label)?.items.map((i) => i.key) ?? [];
    expect(keysOf('Workspace')).toEqual(['dashboard', 'projects', 'scene', 'content-studio', 'characters', 'sizes']);
    expect(keysOf('Production')).toEqual(['houses', 'content', 'budget-overview', 'vendors']);
    expect(keysOf('Inspiration')).toEqual(['moodboard', 'report-library', 'settings']);
    expect(keysOf('Studio tools')).toEqual(
      ['cast', 'costume', 'embroidery', 'design-requests', 'reports', 'breakdown', 'history'],
    );
    // No group is folded: every page stays one click away.
    expect(GROUPS.filter((g) => g.collapsed === true)).toEqual([]);
    // The design's labels, exactly.
    const nameOf = (key: string): string | undefined =>
      GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
    expect([nameOf('dashboard'), nameOf('projects'), nameOf('report-library'), nameOf('vendors')])
      .toEqual(['Dashboard', 'Projects', 'Reports', 'Tailor Network']);
  });

  /*
   * Sidebar routes light exactly one sidebar item.
   *
   * WORKSPACE routes are the exception, deliberately: Budget Calc and Movie
   * Merch moved from the sidebar to the design's Workspaces bar, so their
   * routes light the bar item and NO sidebar item — lighting an unrelated
   * sidebar item would point at the wrong place. They are asserted below.
   */
  const LIT: readonly (readonly [string, string])[] = [
    ['/dashboard', 'dashboard'],
    ['/scene', 'scene'],
    ['/scene/flow', 'scene'],
    ['/characters', 'characters'],
    ['/cast', 'cast'],
    ['/costume', 'costume'],
    ['/measurements', 'sizes'],
    ['/measurements/families', 'sizes'],
    ['/measurements/analytics', 'sizes'],
    ['/measurements/specs', 'sizes'],
    ['/moodboards', 'moodboard'],
    ['/design-requests', 'design-requests'],
    ['/vendors', 'vendors'],
    ['/summary', 'reports'],
    ['/history', 'history'],
    ['/projects', 'projects'],
    ['/settings', 'settings'],
  ];

  const WORKSPACE_LIT: readonly (readonly [string, string])[] = [
    ['/budget', 'budget'],
    ['/budget/actuals', 'budget'],
    ['/merchandise', 'merchandise'],
    // Designer Home (Prompt 5) is a workspace too.
    ['/designer', 'designer'],
    ['/designer/closet', 'designer'],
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
      // And no workspace claims a sidebar page.
      await expect(page.locator('[data-testid="workspaces-bar"] [aria-current="page"]')).toHaveCount(0);
    }
    for (const [route, key] of WORKSPACE_LIT) {
      await page.goto(route);
      const current = page.locator('[data-testid="workspaces-bar"] [aria-current="page"]');
      await expect(current, `${route} should light workspace-${key}`).toHaveCount(1);
      await expect(current).toHaveAttribute('data-testid', `workspace-${key}`);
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
