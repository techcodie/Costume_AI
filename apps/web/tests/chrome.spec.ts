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
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { BUILT_ITEM_KEYS, GROUPS, MENU_DROPDOWNS, MENU_LINKS, NAV_ITEM_COUNT } from '../lib/nav';
import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { openProjectsManage } from './projects-helpers';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');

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
  test('renders every group and item in the design order', async ({ page, context }) => {
    const org = await seedOrg('chrome-order');
    await useSession(context, org);
    await page.goto('/scene');

    const items = page.locator('[data-testid^="nav-"]');
    await expect(items).toHaveCount(NAV_ITEM_COUNT);
    const rendered = await items.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')));
    expect(rendered).toEqual(GROUPS.flatMap((g) => g.items.map((i) => `nav-${i.key}`)));

    // preview36's designer groups (layers 26, 30, 31 and 34), with its labels. They are
    // written in sentence case and drawn as uppercase kickers by CSS.
    const labels = page.locator('.nav__groups .nav__group-label > span:first-child');
    await expect(labels).toHaveCount(GROUPS.length);
    await expect(labels).toHaveText(['My Space', 'Design Studio / Create', 'Operations', 'Resources', 'Inspiration']);
    // preview36's rendered sidebar keeps its theme swatches above + New Project, and so does this one.
    await expect(page.getByTestId('sidebar').getByTestId('theme-picker')).toBeVisible();
  });

  test('only an unbuilt item is disabled; Operations and the rest link to their routes', async ({ page, context }) => {
    // Prompt 11 built Content Studio, the Budgeting overview and Reports. Prompt
    // 2b (Update 3, amendment d) moved Operations into the sidebar; disabled is
    // exactly the items lib/nav.ts gives no href.
    const org = await seedOrg('chrome-disabled');
    await useSession(context, org);
    await seedCounted(org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.locator('[data-testid^="nav-"][aria-disabled="true"]'))
      .toHaveCount(NAV_ITEM_COUNT - BUILT_ITEM_KEYS.length);
    for (const [key, href] of [
      ['designer', '/designer'], ['billing', '/designer/billing'], ['couriers', '/designer/couriers'],
      ['inventory', '/designer/inventory'], ['patterns', '/designer/patterns'],
      ['content-studio', '/content-studio'], ['budget-overview', '/budget/overview'], ['report-library', '/reports'],
    ] as const) {
      await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('href', href);
      expect(existsSync(path.join(APP_DIR, href, 'page.tsx')), `${href} has no page.tsx`).toBe(true);
    }
    await expect(page.getByTestId('nav-designer')).toContainText('Designer House');
  });

  test('the counts equal the stored rows', async ({ page, context }) => {
    const org = await seedOrg('chrome-counts');
    await useSession(context, org);
    await seedCounted(org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar-count-projects')).toHaveText('2');
    await expect(page.getByTestId('sidebar-count-houses')).toHaveText('1'); // one retired
    await expect(page.getByTestId('sidebar-count-vendors')).toHaveText('2'); // one retired
    await expect(page.getByTestId('sidebar-count-sizes')).toHaveText('2'); // characters here
    await expect(page.getByTestId('sidebar-count-moodboard')).toHaveText('0');
  });

  test('a failed counts read shows no badges at all, never a 0', async ({ page, context }) => {
    const org = await seedOrg('chrome-counts-fail');
    // A production id the API cannot see: /v1/nav-counts answers 404.
    await useSession(context, { ...org, projectId: randomUUID() });
    await page.goto('/scene');
    await expect(page.getByTestId('nav-scene')).toBeVisible();
    await expect(page.locator('.sidebar__count')).toHaveCount(0);
  });

  test("the profile names the signed-in user and opens Settings", async ({ page, context }) => {
    const org = await seedOrg('chrome-profile');
    await withSql((sql) => sql`update users set display_name = 'Ines Calloway' where id = ${org.userId}::uuid`);
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar-profile-name')).toHaveText('Ines Calloway');
    await expect(page.getByTestId('sidebar-profile-meta')).toHaveText('designer · chrome-profile');
    await page.getByTestId('sidebar-profile').click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  /* preview36 layer 27: + New Project opens the full-page setup rather than a
     dialog. What it must still do is the same: create the production, and make
     it the one you are in. */
  test('+ New Project creates a production and switches to it', async ({ page, context }) => {
    const org = await seedOrg('chrome-new-project');
    await useSession(context, org);
    await page.goto('/scene');
    await page.getByTestId('sidebar-new-project').click();
    await expect(page).toHaveURL(/\/projects\/new$/);
    await expect(page.getByTestId('setup-save')).toBeEnabled();
    await page.getByTestId('setup-title').fill('Harbour Lights');
    await page.getByTestId('setup-save').click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId('sidebar-production')).toContainText('Harbour Lights');
    const created = await withSql((sql) => sql<{ n: string }[]>`
      select count(*)::text as n from projects where org_id = ${org.orgId}::uuid and title = 'Harbour Lights'`);
    expect(created[0]?.n).toBe('1');
  });
});


test.describe('the Menu bar and the corner button', () => {
  test("lists the design's dropdowns and links, every destination a real route", async ({ page, context }) => {
    const org = await seedOrg('chrome-menu-list');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.getByTestId('menubar')).toBeVisible();
    expect(MENU_DROPDOWNS.length, 'the dropdown inventory was not imported').toBeGreaterThan(0);
    for (const d of MENU_DROPDOWNS) {
      const button = page.getByTestId(`menu-${d.key}`);
      await expect(button).toContainText(d.name);
      await button.click();
      for (const e of d.entries) {
        const entry = page.getByTestId(e.testid);
        await expect(entry).toBeVisible();
        await expect(entry).toHaveAttribute('href', e.href);
        const route = e.href.split('?')[0] ?? e.href;
        expect(existsSync(path.join(APP_DIR, route, 'page.tsx')), `${route} has no page.tsx`).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(d.entries[0]?.testid ?? 'missing-entry')).toBeHidden();
    }
    for (const l of MENU_LINKS) {
      await expect(page.getByTestId(l.testid)).toHaveAttribute('href', l.href);
      expect(existsSync(path.join(APP_DIR, l.href, 'page.tsx')), `${l.href} has no page.tsx`).toBe(true);
    }
  });

  test('a Menu page lights its dropdown or link, and no sidebar item', async ({ page, context }) => {
    const org = await seedOrg('chrome-menu-lit');
    await useSession(context, org);
    /* Menu-only pages. Clients, Design & styling and Merchandise are in the
       sidebar too since preview36, so the sidebar lights them
       (navigation.spec's LIT list), not this bar; so do Embroidery Studio and
       Design Requests, tabs of Design & styling and Mood board since
       navigation followed preview36. */
    for (const [route, testid] of [
      ['/designer/closet', 'menu-library'], ['/designer/shops', 'menu-library'],
      ['/marketplace', 'workspace-marketplace'],
      ['/graphic-designers', 'workspace-graphic-designers'],
    ] as const) {
      await page.goto(route);
      await expect(page.getByTestId('menubar'), route).toBeVisible();
      await expect(page.locator('[data-testid="menubar"] [aria-current="page"]'), route).toHaveCount(1);
      if (testid.startsWith('menu-')) {
        await expect(page.getByTestId(testid), route).toHaveAttribute('data-current', 'true');
      } else {
        await expect(page.getByTestId(testid), route).toHaveAttribute('aria-current', 'page');
      }
      await expect(page.locator('.nav [aria-current="page"]'), `${route} lights no sidebar item`).toHaveCount(0);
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
  test('Search in the Menu bar opens the command palette', async ({ page, context }) => {
    const org = await seedOrg('chrome-search');
    await useSession(context, org);
    await page.goto('/characters');
    await page.getByTestId('sidebar-search').click();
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
    await page.getByTestId('pid-director-save').click();
    await expect(page.getByText('Saved')).toBeVisible();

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
