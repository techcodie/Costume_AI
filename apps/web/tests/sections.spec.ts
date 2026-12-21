/**
 * THE REMAINING SECTIONS (prototype parity, Prompt 11): every new route loads
 * on a fresh org; Reports counts equal the stored rows; the Content Studio
 * reader shows the parser's page count; project and house cards; dashboard
 * tiles; nothing in the navigation is disabled.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { openProjectsManage } from './projects-helpers';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

test('every new route loads on a fresh org, and the navigation has nothing disabled', async ({ page, context }) => {
  await signedIn(page, context, 'sec-fresh');
  for (const [route, ready] of [['/content-studio', 'content-studio-empty'], ['/reports', 'reports'], ['/budget/overview', 'budget-overview']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
  }
  await expect(page.locator('[data-testid^="nav-"][aria-disabled="true"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="workspace-"][aria-disabled="true"]')).toHaveCount(0);
});

test('reports: each count equals the stored rows', async ({ page, context }) => {
  const org = await signedIn(page, context, 'sec-reports');
  await withSql(async (sql) => {
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values
      (${org.orgId}, ${org.projectId}, 'VESNA', 'VESNA'), (${org.orgId}, ${org.projectId}, 'DRAGUTIN', 'DRAGUTIN')`;
    await sql`insert into community_groups (org_id, name, created_by) values (${org.orgId}, 'Noise', ${org.userId}::uuid)`;
  });
  await page.goto('/reports');
  const [db] = await withSql((sql) => sql<{ characters: number; productions: number }[]>`
    select (select count(*)::int from characters where org_id = ${org.orgId}) as characters,
           (select count(*)::int from projects where org_id = ${org.orgId}) as productions`);
  await expect(page.getByTestId('report-count-character')).toHaveText(`${db?.characters ?? -1} exist`);
  await expect(page.getByTestId('report-count-summary')).toHaveText(`${db?.productions ?? -1} ${db?.productions === 1 ? 'exists' : 'exist'}`);
  await expect(page.getByTestId('report-count-sales')).toHaveText('0 exist');
});

test('content studio: the card shows the parser’s pages; a logline is written; the reader shows the page count', async ({ page, context }) => {
  const org = await signedIn(page, context, 'sec-studio');
  const scriptId = await withSql(async (sql) => {
    const [s] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count, scene_count, filename)
      values (${org.orgId}, ${org.projectId}, ${org.orgId.replace(/-/g, '').padEnd(64, 'a')}, 'fountain', 'test', 3, 2, 'draft.fountain') returning id`;
    return s?.id ?? '';
  });
  await page.goto('/content-studio');
  await expect(page.getByTestId('content-studio-count')).toHaveText('1');
  // preview36's saved-script card: its facts row, each figure on its own.
  // The head keeps its line; its title repeated the page's head line, so it is left out (named once).
  await expect(page.getByTestId('content-studio-head')).toContainText('read as an e-book');
  await expect(page.getByTestId('content-studio-head').getByRole('heading')).toHaveCount(0);
  await expect(page.getByTestId(`studio-figures-${scriptId}`).locator('span')).toHaveText(['2 scenes', '3 pages']);
  await page.getByTestId(`logline-edit-${scriptId}`).click();
  await page.getByTestId(`logline-input-${scriptId}`).fill('A widow returns to the harbour town.');
  await page.getByTestId(`logline-save-${scriptId}`).click();
  await expect(page.getByTestId(`logline-${scriptId}`)).toHaveText('A widow returns to the harbour town.');
  await page.getByTestId(`studio-read-${scriptId}`).click();
  await expect(page.getByTestId('script-reader-pages')).toHaveText('3 pages, as the parser read them');
});

test('projects and houses: a status set from the list, a house given a city; the dashboard tiles count rows', async ({ page, context }) => {
  const org = await signedIn(page, context, 'sec-cards');
  const houseId = await withSql(async (sql) => {
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
    await sql`update projects set production_house_id = ${h?.id ?? ''} where id = ${org.projectId}`;
    await sql`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Needle Row', ${org.userId}::uuid)`;
    return h?.id ?? '';
  });
  await page.goto('/projects');
  await pageReady(page);
  // The status moved from the old cards into "Manage productions"; the card shows it as preview36 does, in its meta line.
  await openProjectsManage(page);
  await page.getByTestId(`project-status-${org.projectId}`).selectOption('shooting');
  await expect(page.locator(`[data-testid="project-card"][data-project="${org.projectId}"]`)).toContainText('Shooting');
  await page.reload();
  await openProjectsManage(page);
  await expect(page.getByTestId(`project-status-${org.projectId}`)).toHaveValue('shooting');
  await page.goto('/houses');
  // The teacher's directory card (2 December 2026): the production counted, and the house active by having it.
  const card = page.locator(`[data-testid="hb-house-card"][data-house="${houseId}"]`);
  await expect(card.getByTestId('hb-house-projects')).toHaveText('1');
  await expect(card.getByTestId('hb-house-status')).toHaveText('Active');
  await page.goto('/dashboard');
  await expect(page.getByTestId('tile-active')).toHaveText('1');
  await expect(page.getByTestId('tile-vendors')).toHaveText('1');
  await expect(page.getByTestId('tile-spend')).toHaveText('None recorded');
});

test('at 390px nothing scrolls sideways on the new sections', async ({ page, context }) => {
  await signedIn(page, context, 'sec-390');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, ready] of [['/content-studio', 'content-studio'], ['/reports', 'reports'], ['/budget/overview', 'budget-overview'], ['/projects', 'project-cards']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
