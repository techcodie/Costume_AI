/**
 * THE DESIGN'S CHROME — sidebar groups and counts, the profile, + New Project,
 * the Menu bar, the corner button, the breadcrumb and the context bar
 * (preview25.html 6129–6262; Update 2's Prompt 2b with Update 3's amendment).
 *
 * Rewritten for Prompt 2b: the Workspaces bar, and Search and Share in every
 * header, were taken out by design (Update 2, B) — their links live in the
 * sidebar, the Menu bar and the corner button now, and those are what is
 * asserted. The context bar is Scene Studio's alone, as in the design.
 *
 * Every count is asserted against rows this file inserted. Rows are addressed
 * by test id, never by position, except where ORDER is the claim — and there
 * the count is asserted first, so the order check cannot pass on an empty list.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { SOON, STUDIO_ORDER, STUDIO_SIDE, STUDIO_TOP } from '../lib/studio';
import { clickSideItem, OWNER_URL, pageReady, type Seeded, seedOrg, useSession } from './fixtures';
import { pageOnDisk } from './route-on-disk';
import { openProjectsManage } from './projects-helpers';


async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Rows the counts are asserted against: written out here, not read back. */
async function seedCounted(org: Seeded): Promise<void> {
  await withSql(async (sql) => {
    await sql`insert into projects (org_id, title) values (${org.orgId}, 'Second Feature')`;
    await sql`insert into production_houses (org_id, name, created_by) values
      (${org.orgId}, 'Lantern House', ${org.userId}::uuid)`;
    await sql`insert into production_houses (org_id, name, created_by, retired_at) values
      (${org.orgId}, 'Closed House', ${org.userId}::uuid, now())`;
    await sql`insert into vendors (org_id, name, kind, created_by) values
      (${org.orgId}, 'Needle Row', 'tailor', ${org.userId}::uuid),
      (${org.orgId}, 'Bolt and Bale', 'fabric', ${org.userId}::uuid)`;
    await sql`insert into vendors (org_id, name, kind, created_by, retired_at, retired_reason) values
      (${org.orgId}, 'Shut Shop', 'tailor', ${org.userId}::uuid, now(), 'closed')`;
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values
      (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna'),
      (${org.orgId}, ${org.projectId}, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic')`;
  });
}

test.describe('the sidebar', () => {
  /* The teacher's side menu, 30 November 2026: his six cards in his order, then Settings at its foot. */
  test('renders every group and item in the design order', async ({ page, context }) => {
    const org = await seedOrg('chrome-order');
    await useSession(context, org);
    await page.goto('/scene');

    const items = page.locator('[data-testid="sidebar"] [data-testid^="nav-"]');
    const keys = [...STUDIO_SIDE.flatMap((g) => g.items.map((i) => `nav-${i.key}`)), 'nav-settings'];
    await expect(items).toHaveCount(keys.length);
    expect(await items.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')))).toEqual(keys);

    await expect(page.locator('[data-testid="sidebar"] .sv-bg .sv-bn b'))
      .toHaveText(['My Space', 'Design Studio', 'Content Studio', 'Operations', 'Components', 'Resources']);
    await expect(page.getByTestId('theme-picker')).toBeVisible();
  });

  test('nothing is disabled: an item goes to its route, or to a Coming soon page that says so', async ({ page, context }) => {
    const org = await seedOrg('chrome-disabled');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.getByTestId('nav-designer')).toContainText('Designer House');
    await expect(page.locator('[data-testid="sidebar"] [aria-disabled="true"]')).toHaveCount(0);
    for (const [key, href] of [
      ['designer', '/designer'], ['billing', '/designer/billing'], ['couriers', '/designer/couriers'],
      ['inventory', '/designer/inventory'], ['patterns', '/designer/patterns'],
      ['content-studio', '/content-studio'], ['budget-overview', '/budget/overview'], ['report-library', '/reports'],
      // Components is built since 2 December 2026 (the teacher's encyclopedia), Schedules since 3 December.
      ['schedules', '/schedules'], ['components', '/components'],
    ] as const) {
      await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('href', href);
      if (href.startsWith('/soon/')) expect(SOON[href.slice('/soon/'.length)], `${href} is not in SOON`).toBeDefined();
      else expect(pageOnDisk(href), `${href} has no page.tsx`).toBe(true);
    }
  });

  /* His side cards carry no figures; a subject's one real figure is on its card in his group page. */
  test('the counts equal the stored rows', async ({ page, context }) => {
    const org = await seedOrg('chrome-counts');
    await useSession(context, org);
    await seedCounted(org);
    await page.goto('/studio/my-space');
    await expect(page.getByTestId('studio-count-projects')).toHaveText(/^2\s*projects$/);
    await expect(page.getByTestId('studio-count-characters')).toHaveText(/^2\s*characters$/);
    await page.goto('/studio/resources');
    await expect(page.getByTestId('studio-count-houses')).toHaveText(/^1\s*houses$/); // one retired
    await expect(page.getByTestId('studio-count-vendors')).toHaveText(/^2\s*tailors$/); // one retired
    await page.goto('/studio/design-studio');
    await expect(page.getByTestId('studio-count-moodboard')).toHaveText(/^0\s*boards$/);
  });

  test('a failed counts read shows no figures at all, never a 0', async ({ page, context }) => {
    const org = await seedOrg('chrome-counts-fail');
    await useSession(context, { ...org, projectId: randomUUID() });
    await page.goto('/studio/my-space');
    await expect(page.getByTestId('studio-card-projects')).toBeVisible();
    await expect(page.locator('[data-testid^="studio-count-"]')).toHaveCount(0);
  });

  test('the head names the signed-in user, and Settings is at the foot', async ({ page, context }) => {
    const org = await seedOrg('chrome-profile');
    await withSql((sql) => sql`update users set display_name = 'Ines Calloway' where id = ${org.userId}::uuid`);
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar-profile-name')).toHaveText("Ines Calloway's workspace");
    await expect(page.locator('[data-testid="sidebar"] .sv-bw-r')).toHaveText('Costume designer');
    await clickSideItem(page, 'settings');
    await expect(page).toHaveURL(/\/settings$/);
  });

  /* preview36 layer 27 made + New Project a page rather than a dialog; the
     teacher's design (2 December 2026) makes that page his step-by-step
     wizard. What it must still do is the same: create the production, and
     make it the one you are in. */
  test('+ New Project creates a production and switches to it', async ({ page, context }) => {
    const org = await seedOrg('chrome-new-project');
    await useSession(context, org);
    await page.goto('/scene');
    await page.getByTestId('sidebar-new-project').click();
    await expect(page).toHaveURL(/\/projects\/new$/);
    const wiz = page.getByTestId('pc-wizard');
    await wiz.locator('[data-testid="pcw-type"][data-type="feature"]').click();
    await wiz.getByTestId('pcw-title').pressSequentially('Harbour Lights');
    // Every step after the first is optional: Continue through to the review, then create.
    for (let step = 1; step <= 6; step += 1) {
      await wiz.getByTestId('pcw-next').click();
      await expect(wiz).toHaveAttribute('data-step', String(step));
    }
    await wiz.getByTestId('pcw-create').click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId('sidebar-production')).toContainText('Harbour Lights');
    const created = await withSql((sql) => sql<{ n: string }[]>`
      select count(*)::text as n from projects where org_id = ${org.orgId}::uuid and title = 'Harbour Lights'`);
    expect(created[0]?.n).toBe('1');
  });
});


test.describe('the Menu bar and the corner button', () => {
  /* His ten menus — the bar's eight, then My Library and Send proposal in the top bar. Every entry is a real route or Coming soon. */
  test("lists the design's dropdowns, every destination a real route or Coming soon", async ({ page, context }) => {
    const org = await seedOrg('chrome-menu-list');
    await useSession(context, org);
    await page.goto('/scene');
    await pageReady(page);
    await expect(page.getByTestId('menubar')).toBeVisible();
    for (const k of STUDIO_ORDER) {
      const m = STUDIO_TOP[k];
      expect(m, `no menu ${k}`).toBeDefined();
      if (m === undefined) continue;
      const button = page.getByTestId(k === 'lib' ? 'menu-library' : `menu-${k}`);
      await expect(button).toContainText(m.n);
      await button.click();
      const panel = page.getByTestId('studio-panel');
      await expect(panel.locator('.sv-mxi')).toHaveCount(m.items.length);
      const hrefs = await panel.locator('.sv-mxi').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
      expect(hrefs).toEqual(m.items.map((i) => i.href));
      for (const href of [...hrefs, m.home]) {
        // The page, without its query or its section (#who on About us is a place on /about/us).
        const route = href.split(/[?#]/)[0] ?? href;
        if (route.startsWith('/soon/')) expect(SOON[route.slice('/soon/'.length)], `${route} is not in SOON`).toBeDefined();
        else if (route.startsWith('/studio/')) expect(STUDIO_SIDE.some((g) => `/studio/${g.slug}` === route), `${route} is no group page`).toBe(true);
        else expect(pageOnDisk(route), `${route} has no page.tsx`).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(panel).not.toHaveClass(/sv-show/);
    }
  });

  /*
   * preview36 removed the floating Students button (design 16765) and the
   * Students item from the designer's list ("Students Workspace only for
   * student login", 16774–16777). Designer pages draw no corner button; the
   * Students workspace keeps its way back, to Designer House — never to
   * Production Home, which is nobody's landing.
   */
  test('Designer pages have no Students corner button; the workspace keeps its way back', async ({ page, context }) => {
    const org = await seedOrg('chrome-corner');
    await useSession(context, org);
    for (const route of ['/scene', '/designer', '/characters']) {
      await page.goto(route);
      await expect(page.getByTestId('breadcrumbs'), route).toBeVisible();
      await expect(page.getByTestId('workspace-switch-students'), `${route} draws the Students corner button`).toHaveCount(0);
    }
    await page.goto('/students');
    await expect(page.getByTestId('workspace-switch-designer')).toHaveText('Designer Workspace');
    await page.getByTestId('workspace-switch-designer').click();
    await expect(page).toHaveURL(/\/designer$/);
  });
});

test.describe("the Menu bar's search, the breadcrumb and the context bar", () => {
  /* His search finds his menus' subjects; the app's command palette is still on ⌘K. */
  test('his Search finds a subject and opens it; ⌘K opens the command palette', async ({ page, context }) => {
    const org = await seedOrg('chrome-search');
    await useSession(context, org);
    await page.goto('/characters');
    await pageReady(page);
    await page.getByTestId('studio-search').click();
    await page.getByTestId('studio-search-input').pressSequentially('Tailor Req');
    const hits = page.getByTestId('studio-search-hit');
    await expect(hits).toHaveCount(1);
    await hits.click();
    await expect(page).toHaveURL(/\/tailor-requests$/);
    await pageReady(page);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test("the context bar is Scene Studio's alone, shows only the fields that are set, and the director saves from /projects", async ({
    page, context,
  }) => {
    const org = await seedOrg('chrome-ctx');
    await useSession(context, org);
    await page.goto('/projects');
    // The director is set under "Manage productions", which folds under preview36's project cards.
    await openProjectsManage(page);
    await expect(page.getByTestId('pid-director')).toBeVisible();
    await expect(page.getByTestId('ctxbar')).toHaveCount(0);

    await page.getByTestId('pid-director').fill('M. Ferrante-Lowe');
    /* The save's own answer, not a word on the page: "Saved" matched other text on /projects, so this went on to
       /scene before the save had landed and the director was never there. */
    const saved = page.waitForResponse((r) => r.request().method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/'));
    await page.getByTestId('pid-director-save').click();
    expect((await saved).ok(), 'the director save was refused').toBe(true);
    await expect(page.getByTestId('pid-director-save')).toBeDisabled();

    await page.goto('/scene');
    await expect(page.getByTestId('ctxbar-members')).toHaveText(/Members\s*1/);
    await expect(page.getByTestId('ctxbar-director')).toContainText('M. Ferrante-Lowe');
    await expect(page.getByTestId('ctxbar-house')).toHaveCount(0);
    await expect(page.getByTestId('ctxbar-genre')).toHaveCount(0);

    await withSql((sql) => sql`
      update projects set genre = ${'{Period,Drama}'}::text[] where id = ${org.projectId}::uuid`);
    await page.reload();
    await expect(page.getByTestId('ctxbar-genre')).toContainText('Period, Drama');
  });

  test('at 390px nothing scrolls sideways', async ({ page, context }) => {
    const org = await seedOrg('chrome-390');
    await useSession(context, org);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/scene', '/projects', '/students', '/budget', '/designer']) {
      await page.goto(route);
      await expect(page.getByTestId('breadcrumbs')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow on ${route} at 390px`).toBeLessThanOrEqual(0);
    }
  });
});
