/**
 * THE DESIGN'S CHROME — sidebar groups and counts, the profile, + New Project,
 * the Workspaces bar, the header's Search and Share, and the context bar
 * (preview17.html 5223–5339).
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

import { BUILT_WORKSPACE_KEYS, GROUPS, NAV_ITEM_COUNT, WORKSPACES } from '../lib/nav';
import { OWNER_URL, WEB_BASE, seedOrg, useSession, type Seeded } from './fixtures';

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

    const labels = page.locator('.nav__groups .nav__group-label > span:first-child');
    await expect(labels).toHaveCount(GROUPS.length);
    await expect(labels).toHaveText(['WORKSPACE', 'PRODUCTION', 'INSPIRATION', 'STUDIO TOOLS']);
  });

  test('nothing in the sidebar is disabled now; the last three items link to their routes', async ({ page, context }) => {
    // Prompt 11 built Content Studio, the Budgeting overview and Reports — the last SOON items.
    const org = await seedOrg('chrome-disabled');
    await useSession(context, org);
    await seedCounted(org);
    await page.goto('/scene');
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.locator('[data-testid^="nav-"][aria-disabled="true"]')).toHaveCount(0);
    for (const [key, href] of [['content-studio', '/content-studio'], ['budget-overview', '/budget/overview'], ['report-library', '/reports']] as const) {
      await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('href', href);
    }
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

  test('+ New Project creates a production and switches to it', async ({ page, context }) => {
    const org = await seedOrg('chrome-new-project');
    await useSession(context, org);
    await page.goto('/scene');
    await page.getByTestId('sidebar-new-project').click();
    await expect(page.getByTestId('new-project-dialog')).toBeVisible();
    await page.getByTestId('new-project-name').fill('Harbour Lights');
    await page.getByTestId('new-project-create').click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('sidebar-production')).toContainText('Harbour Lights');
    const created = await withSql((sql) => sql<{ n: string }[]>`
      select count(*)::text as n from projects where org_id = ${org.orgId}::uuid and title = 'Harbour Lights'`);
    expect(created[0]?.n).toBe('1');
  });
});

test.describe('the Workspaces bar', () => {
  test('lists the six workspaces, built ones linking to real routes', async ({ page, context }) => {
    const org = await seedOrg('chrome-ws-list');
    await useSession(context, org);
    await page.goto('/scene');
    const items = page.locator('[data-testid^="workspace-"][data-built]');
    await expect(items).toHaveCount(WORKSPACES.length);
    for (const w of WORKSPACES) {
      const item = page.getByTestId(`workspace-${w.key}`);
      await expect(item).toContainText(w.name);
      if (BUILT_WORKSPACE_KEYS.includes(w.key)) {
        await expect(item).toHaveAttribute('href', w.href ?? '');
        expect(existsSync(path.join(APP_DIR, w.href ?? '', 'page.tsx')), `${w.href} has no page.tsx`).toBe(true);
      } else {
        await expect(item).toHaveAttribute('aria-disabled', 'true');
        await expect(item).not.toHaveAttribute('href', /./);
        await expect(item).toContainText('SOON');
      }
    }
  });

  test('lights the right workspace on each route, and none on a sidebar page', async ({ page, context }) => {
    const org = await seedOrg('chrome-ws-lit');
    await useSession(context, org);
    const current = page.locator('[data-testid="workspaces-bar"] [aria-current="page"]');
    for (const [route, key] of [
      ['/students', 'students'], ['/students/library', 'students'],
      ['/budget', 'budget'], ['/budget/actuals', 'budget'], ['/merchandise', 'merchandise'],
      ['/designer', 'designer'], ['/designer/research', 'designer'],
    ] as const) {
      await page.goto(route);
      await expect(current, route).toHaveCount(1);
      await expect(current, route).toHaveAttribute('data-testid', `workspace-${key}`);
    }
    for (const route of ['/scene', '/characters', '/vendors']) {
      await page.goto(route);
      await expect(page.getByTestId('workspaces-bar')).toBeVisible();
      await expect(current, route).toHaveCount(0);
    }
  });
});

test.describe('the header and the context bar', () => {
  test('Search opens the command palette', async ({ page, context }) => {
    const org = await seedOrg('chrome-search');
    await useSession(context, org);
    await page.goto('/characters');
    await page.getByTestId('topbar-search').click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('Share copies the page address and says so', async ({ page, context }) => {
    const org = await seedOrg('chrome-share');
    await useSession(context, org);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB_BASE });
    await page.goto('/characters');
    await expect(page.getByTestId('topbar-share')).toBeEnabled();
    await page.getByTestId('topbar-share').click();
    await expect(page.getByText('Link copied')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(copied).pathname).toBe('/characters');
  });

  test('the context bar shows only the fields that are set, and the director saves from /projects', async ({
    page, context,
  }) => {
    const org = await seedOrg('chrome-ctx');
    await useSession(context, org);
    await page.goto('/projects');
    // Nothing set but the member count: no house, type, genre or director chip.
    await expect(page.getByTestId('ctxbar-members')).toHaveText(/Members\s*1/);
    await expect(page.getByTestId('ctxbar-house')).toHaveCount(0);
    await expect(page.getByTestId('ctxbar-director')).toHaveCount(0);
    await expect(page.getByTestId('ctxbar-genre')).toHaveCount(0);

    await page.getByTestId('pid-director').fill('M. Ferrante-Lowe');
    await page.getByTestId('pid-director-save').click();
    await expect(page.getByText('Saved')).toBeVisible();
    await expect(page.getByTestId('ctxbar-director')).toContainText('M. Ferrante-Lowe');

    await withSql((sql) => sql`
      update projects set genre = ${'{Period,Drama}'}::text[] where id = ${org.projectId}::uuid`);
    await page.reload();
    await expect(page.getByTestId('ctxbar-genre')).toContainText('Period, Drama');
  });

  test('at 390px nothing scrolls sideways', async ({ page, context }) => {
    const org = await seedOrg('chrome-390');
    await useSession(context, org);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/scene', '/projects', '/students', '/budget']) {
      await page.goto(route);
      await expect(page.getByTestId('workspaces-bar')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow on ${route} at 390px`).toBeLessThanOrEqual(0);
    }
  });
});
