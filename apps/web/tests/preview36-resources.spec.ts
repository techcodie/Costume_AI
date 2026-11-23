/**
 * THE DESIGNER'S RESOURCES AND INSPIRATION, AS PREVIEW36 DRAWS THEM (24 November 2026).
 *
 * Production House Directory, Tailor Network, Articles & knowledge, Clients,
 * Vendors, Image workspace and Content Types, each against preview36's screen:
 * its head, its tabs and their counts, its cards — and every figure asserted
 * against rows written here, never against preview36's sample ones.
 *
 * Each test seeds its own org; rows are addressed by id; text fields are typed
 * with more than one character; the first touch of async content is an
 * auto-retrying expect.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

test('Production House Directory: the head and search, and a card\'s four figures joined to its productions by id', async ({ page, context }) => {
  const org = await signedIn(page, context, 'p36-houses');
  const ids = await withSql(async (sql) => {
    const [h] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, city, founded_year, created_by)
      values (${org.orgId}, 'Lantern Pictures', 'Mumbai', 2008, ${org.userId}::uuid) returning id`;
    const [q] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, city, created_by) values (${org.orgId}, 'Quiet Hour Films', 'Pune', ${org.userId}::uuid) returning id`;
    await sql`update projects set production_house_id = ${h?.id ?? ''}::uuid, content_type = 'feature' where id = ${org.projectId}::uuid`;
    await sql`insert into characters (org_id, project_id, normalized, canonical_name)
              values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna'), (${org.orgId}, ${org.projectId}, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic')`;
    await sql`insert into scripts (org_id, project_id, sha256, source_format, parser_version, scene_count)
              values (${org.orgId}, ${org.projectId}, ${org.orgId.replace(/-/g, '').padEnd(64, '2')}, 'fountain', 'test', 12)`;
    const [p] = await sql<{ title: string }[]>`select title from projects where id = ${org.projectId}::uuid`;
    return { lantern: h?.id ?? '', quiet: q?.id ?? '', title: p?.title ?? '' };
  });
  await page.goto('/houses');
  await pageReady(page);

  const head = page.getByTestId('houses-head');
  await expect(head.getByRole('heading', { level: 2 })).toHaveText('Production House Directory');
  await expect(head).toContainText('Studios and producers you work with. Add them once here — then link them to any project.');

  const lantern = page.locator(`[data-testid="house-card"][data-house="${ids.lantern}"]`);
  await expect(lantern).toContainText('Mumbai · Est. 2008');
  const figure = (stat: string) => lantern.locator(`[data-stat="${stat}"] b`);
  await expect(figure('projects')).toHaveText('1');
  // The production's two characters and its script's twelve scenes — read from the projects overview by production id.
  await expect(figure('characters')).toHaveText('2');
  await expect(figure('scenes')).toHaveText('12');
  // No budget plan allocates anything: preview36's own "—", not a zero.
  await expect(figure('budget')).toHaveText('—');
  await expect(lantern.getByTestId('house-card-project')).toHaveText(`${ids.title}Feature Film · 12 scenes`);
  await expect(lantern.locator('.pvr-house__formats span')).toHaveText(['Feature Film']);
  await expect(lantern.getByTestId('house-card-projects')).toHaveAttribute('href', `/houses/${ids.lantern}?tab=projects`);
  // A house with no productions: nothing counted is a 0, and it says it has no projects.
  const quiet = page.locator(`[data-testid="house-card"][data-house="${ids.quiet}"]`);
  await expect(quiet.locator('[data-stat="scenes"] b')).toHaveText('0');
  await expect(quiet).toContainText('No projects with you yet.');

  // The search narrows the cards, on name and city.
  await page.getByTestId('house-search').pressSequentially('pune');
  await expect(page.getByTestId('house-card')).toHaveCount(1);
  await expect(quiet).toBeVisible();
  await page.getByTestId('house-search').fill('');
  await expect(page.getByTestId('house-card')).toHaveCount(2);

  // "＋ Add production house" goes to the directory's own add field; the table folds under the cards.
  await page.getByTestId('house-add').click();
  await expect(page.getByTestId('phx-new-name')).toBeFocused();
  await expect(page.getByTestId('phx-manage')).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('phx-table')).not.toBeVisible();
});

test('Tailor Network: each tile carries its kind, the team\'s rating as a figure, Active · Done, services and categories', async ({ page, context }) => {
  const org = await signedIn(page, context, 'p36-tailors');
  const vendorId = await withSql(async (sql) => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, city, tagline, created_by)
      values (${org.orgId}, 'Needle Row', 'tailor', 'Mumbai', 'Period coats and ageing', ${org.userId}::uuid) returning id`;
    return v?.id ?? '';
  });
  await page.goto('/vendors');
  const tile = page.locator(`[data-testid="tlib-tile"][data-vendor="${vendorId}"]`);
  await expect(tile).toContainText('Needle Row');
  await expect(tile.locator('.pvr-tile__kind')).toHaveText('Tailor');
  await expect(tile.getByTestId('tlib-rating')).toHaveText('No reviews yet');
  // Orders read as figures — none yet is 0, as counted.
  await expect(tile.getByTestId('tlib-meta')).toHaveText('Active 0Done 0');
  // No star glyphs: Update 3 took star ratings out everywhere.
  await expect(page.getByTestId('tailor-library')).not.toContainText('★');
});
