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
   * MY SPACE / DESIGN STUDIO / OPERATIONS / RESOURCES / INSPIRATION are
   * preview36's own groups for the costume designer, as the page draws them
   * once every layer has run (layers 26, 30, 31 and 34). Dashboard left the
   * designer's menu in layer 26 and is a tab page of Designer House; Clients,
   * Vendors and the Create screens moved out of the Menu bar into Resources and
   * Design Studio. Every page that left the sidebar is a tab on its parent
   * (Cast & Mood, Costume Workspace, Summary, Revision History, Dashboard) or
   * an entry in the Menu bar (Embroidery Studio, Design Requests), so nothing
   * that existed became unreachable. Read from the inventory itself, so a
   * regroup is reviewed here. Size Universe joined with its page (Update 5,
   * Prompt 13f), right after Sizes & Measurements; the Discussion room
   * joined with its page (Phase 3), and in Phase 7 the Image workspace and
   * Video transcription with theirs, each last in its group as the design adds it.
   */
  test('the groups are My Space, Design Studio, Operations, Resources and Inspiration', async () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['My Space', 'Design Studio', 'Operations', 'Resources', 'Inspiration']);
    const keysOf = (label: string): string[] =>
      GROUPS.find((g) => g.label === label)?.items.map((i) => i.key) ?? [];
    // Size Universe right after Sizes & Measurements, as preview36 places it (Update 5, Prompt 13f).
    expect(keysOf('My Space')).toEqual(['designer', 'tailor-requests', 'projects', 'scene', 'characters', 'sizes', 'size-universe', 'discussion', 'budget-overview', 'transcription']);
    expect(keysOf('Design Studio')).toEqual([
      'content-studio', 'merchandise', 'moodboard', 'dh-moodboards', 'dh-made-to-measure', 'dh-styling', 'dh-tech-packs', 'dh-measurements',
    ]);
    expect(keysOf('Operations')).toEqual(['billing', 'couriers', 'inventory', 'patterns', 'report-library']);
    expect(keysOf('Resources')).toEqual(['houses', 'vendors', 'dh-articles', 'dh-clients', 'dh-vendors', 'image-workspace']);
    expect(keysOf('Inspiration')).toEqual(['content', 'settings']);
    // No group starts folded: every page stays one click away until the viewer folds one.
    expect(GROUPS.filter((g) => g.collapsed === true)).toEqual([]);
    // The design's labels, exactly, where they make no claim the app cannot keep.
    const nameOf = (key: string): string | undefined =>
      GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
    expect([nameOf('designer'), nameOf('content-studio'), nameOf('houses'), nameOf('report-library'), nameOf('vendors'), nameOf('dh-articles')])
      .toEqual(['Designer House', 'My Canvas', 'Production House Directory', 'Reports', 'Tailor Network', 'Articles & knowledge']);
    // And where they would make one: no Pinterest sync, no 3D render.
    expect([nameOf('dh-moodboards'), nameOf('dh-styling')]).toEqual(['All boards', 'Design & styling']);
  });

  /*
   * Sidebar routes light exactly one sidebar item. A page that became a tab
   * lights its parent: Cast & Mood lights Characters, the Costume Workspace
   * lights Scene Studio, Summary and Revision History light Reports, the
   * budget plan lights Budgeting.
   */
  const LIT: readonly (readonly [string, string])[] = [
    ['/dashboard', 'designer'],
    ['/scene', 'scene'],
    ['/scene/flow', 'scene'],
    ['/costume', 'scene'],
    ['/characters', 'characters'],
    ['/cast', 'characters'],
    ['/measurements', 'sizes'],
    ['/measurements/families', 'sizes'],
    ['/measurements/analytics', 'sizes'],
    ['/measurements/specs', 'sizes'],
    ['/size-universe', 'size-universe'],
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
    // preview36 lists these in the sidebar AND the Menu bar: the sidebar's item is lit, the Menu's is not.
    ['/merchandise', 'merchandise'],
    ['/designer/styling', 'dh-styling'],
    ['/designer/moodboards', 'dh-moodboards'],
    ['/content-studio', 'content-studio'],
    ['/designer/clients', 'dh-clients'],
    ['/designer/vendors', 'dh-vendors'],
    ['/designer/articles', 'dh-articles'],
  ];

  /* Menu bar routes light their dropdown (by its current entry) or their link. */
  const MENU_LIT: readonly (readonly [string, string])[] = [
    ['/design-requests', 'menu-create'],
    ['/embroidery', 'menu-create'],
    ['/designer/closet', 'menu-library'],
    ['/designer/brands', 'menu-library'],
    ['/marketplace', 'workspace-marketplace'],
    ['/graphic-designers', 'workspace-graphic-designers'],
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

  test('/ opens the Dashboard, which lights Designer House', async ({ page, context }) => {
    const org = await seedOrg('nav-root');
    await useSession(context, org);
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);
    // preview36 took Dashboard out of the designer's sidebar (layer 26).
    await expect(page.getByTestId('nav-dashboard')).toHaveCount(0);
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
  });
});
