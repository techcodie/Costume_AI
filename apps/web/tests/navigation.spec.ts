/**
 * THE NAVIGATION, AND WHICH ITEM IS LIT.
 *
 * Every route lights up exactly ONE navigation item — in the sidebar OR in the
 * Menu bar, never both — and detail pages light up their list's section.
 * Asserted by test id and `aria-current`, never by position in the rail.
 */
import { expect, test, type Page } from '@playwright/test';

import { GROUPS } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

test.describe("the navigation is the design's", () => {
  /*
   * MY SPACE / DESIGN STUDIO / CREATE / OPERATIONS / RESOURCES / INSPIRATION
   * are preview36's own groups for the costume designer, as the page draws
   * them once every layer has run (layers 26, 30, 31 and 34) — labels
   * included. Dashboard left the designer's menu in layer 26 and is a tab page
   * of Designer House; Clients, Vendors and the Create screens moved out of the
   * Menu bar into Resources and Design Studio. Every page that left the sidebar
   * or the Menu bar is a tab on its parent (Cast & Mood, Costume Workspace,
   * Summary, Revision History, Dashboard, Embroidery Studio under Design &
   * styling, Design Requests under Mood board), so nothing that existed became
   * unreachable. Read from the inventory itself, so a regroup is reviewed here;
   * `studio-roles.spec.ts` holds every role's rendered side menu to its list,
   * role by role (a designer's is the teacher's, lib/studio.ts, since 30
   * November 2026; these GROUPS still feed the command palette and the other
   * roles' lists). Video transcription is third in My Space, after
   * Tailor Requests, where preview36's last layer puts it (18219–18221).
   */
  test('the groups are My Space, Design Studio / Create, Operations, Resources and Inspiration', async () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['My Space', 'Design Studio / Create', 'Operations', 'Resources', 'Inspiration']);
    // The label changed; the group's identity (its fold and its test ids) did not.
    expect(GROUPS.map((g) => g.slug ?? null)).toEqual([null, 'design-studio', null, null, null]);
    const keysOf = (label: string): string[] =>
      GROUPS.find((g) => g.label === label)?.items.map((i) => i.key) ?? [];
    expect(keysOf('My Space')).toEqual(['designer', 'tailor-requests', 'transcription', 'projects', 'scene', 'characters', 'sizes', 'size-universe', 'discussion', 'budget-overview']);
    expect(keysOf('Design Studio / Create')).toEqual([
      'content-studio', 'merchandise', 'moodboard', 'dh-moodboards', 'dh-made-to-measure', 'dh-styling', 'dh-tech-packs', 'dh-measurements',
    ]);
    expect(keysOf('Operations')).toEqual(['billing', 'couriers', 'inventory', 'patterns', 'report-library']);
    expect(keysOf('Resources')).toEqual(['houses', 'vendors', 'dh-articles', 'dh-clients', 'dh-vendors', 'image-workspace']);
    expect(keysOf('Inspiration')).toEqual(['content', 'settings']);
    // No group starts folded: every page stays one click away until the viewer folds one.
    expect(GROUPS.filter((g) => g.collapsed === true)).toEqual([]);
    // The design's labels, exactly, where they make no claim the app cannot keep — "Pinterest mood board" is the teacher's 4 December name for the board page.
    const nameOf = (key: string): string | undefined =>
      GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
    expect([nameOf('designer'), nameOf('content-studio'), nameOf('houses'), nameOf('report-library'), nameOf('vendors'), nameOf('dh-articles'), nameOf('dh-moodboards')])
      .toEqual(['Designer House', 'My Canvas', 'Production House Directory', 'Reports', 'Tailor Network', 'Articles & knowledge', 'Pinterest mood board']);
    // His 4 December "Design customizations and styling" opens today's try-on until his new page is built.
    expect(nameOf('dh-styling')).toBe('Design customizations and styling');
  });

  /*
   * Sidebar routes light exactly one sidebar item. A page that became a tab
   * lights its parent: Cast & Mood lights Characters, the Costume Workspace
   * lights Scene Studio, Summary and Revision History light Reports, the
   * budget plan lights Budgeting. His 7 December side menu's Budgeting is the
   * item `budget` (it opens /budget), so every budget page lights that.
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
    ['/budget', 'budget'],
    ['/budget/actuals', 'budget'],
    ['/budget/overview', 'budget'],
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
    // Tabs of the page they belong to since navigation followed preview36: their parent is lit.
    ['/embroidery', 'dh-styling'],
    ['/design-requests', 'moodboard'],
    ['/library', 'dh-articles'],
  ];

  /*
   * The teacher's bar (30 November) has no "you are here" state: a page of
   * his menus lights nothing in it. Community's page is his side menu's
   * Freelancers, so it lights that; the Library's and Marketplace's light
   * nothing at all.
   */
  const MENU_PAGES: readonly (readonly [string, string | null])[] = [
    ['/designer/closet', null],
    ['/designer/brands', null],
    ['/marketplace', null],
    ['/graphic-designers', 'freelancers'],
  ];

  /*
   * Sir's own pages draw his head themselves, with ✕ Close and no breadcrumbs (PageShell `bare`, his 7 December
   * file). On those, a visible h1 is what shows the page rendered. Everywhere else the breadcrumbs name the section.
   */
  const OWN_HEAD: ReadonlySet<string> = new Set(['/designer/styling', '/designer/moodboards', '/library', '/marketplace']);
  const rendered = async (page: Page, route: string): Promise<void> => {
    if (OWN_HEAD.has(route)) {
      await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }), `${route} names itself`).not.toHaveCount(0);
    } else {
      await expect(page.getByTestId('breadcrumbs'), `${route} has its breadcrumbs`).toBeVisible();
    }
  };

  test('every route lights exactly one item, and it is the right one', async ({ page, context }) => {
    const org = await seedOrg('nav-lit');
    await useSession(context, org);
    for (const [route, key] of LIT) {
      await page.goto(route);
      const lit = page.locator('[data-testid="sidebar"] [aria-current="page"]');
      await expect(lit, `${route} should light exactly one item`).toHaveCount(1);
      await expect(lit, `${route} should light nav-${key}`).toHaveAttribute('data-testid', `nav-${key}`);
      // The breadcrumb names the same section the nav lit (sir's own pages name themselves).
      await rendered(page, route);
      // And nothing in the Menu bar claims a sidebar page.
      await expect(page.locator('[data-testid="menubar"] [aria-current="page"]'), `${route} lights no Menu item`).toHaveCount(0);
    }
    for (const [route, key] of MENU_PAGES) {
      await page.goto(route);
      await rendered(page, route);
      await expect(page.locator('[data-testid="menubar"] [aria-current="page"]'), `${route} lights nothing in the bar`).toHaveCount(0);
      const lit = page.locator('[data-testid="sidebar"] [aria-current="page"]');
      if (key === null) await expect(lit, `${route} lights no side item`).toHaveCount(0);
      else await expect(lit, `${route} lights nav-${key}`).toHaveAttribute('data-testid', `nav-${key}`);
    }
  });

  /* preview36 sends a designer to Designer House (ROLE_DEFS.designer.home); Production Home is its tab, nobody's landing. */
  test('/ opens Designer House, never Production Home', async ({ page, context }) => {
    const org = await seedOrg('nav-root');
    await useSession(context, org);
    await page.goto('/');
    await expect(page).toHaveURL(/\/designer$/);
    await expect(page.getByTestId('designer-screen-overview')).toBeVisible();
    // preview36 took Dashboard out of the designer's sidebar (layer 26).
    await expect(page.getByTestId('nav-dashboard')).toHaveCount(0);
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
  });
});
