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
  // The teacher's directory (2 December 2026) replaced preview36's cards; the claims are the same ones.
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
    return { lantern: h?.id ?? '', quiet: q?.id ?? '' };
  });
  await page.goto('/houses');
  await pageReady(page);

  const root = page.getByTestId('hb-houses');
  await expect(root.getByRole('heading', { level: 1 })).toHaveText('Production House Directory');
  await expect(root).toContainText('Studios and producers you work with — add once, link to any project.');

  const lantern = page.locator(`[data-testid="hb-house-card"][data-house="${ids.lantern}"]`);
  await expect(lantern).toContainText('Mumbai · est. 2008');
  await expect(lantern.getByTestId('hb-house-status')).toHaveText('Active');
  await expect(lantern.getByTestId('hb-house-projects')).toHaveText('1');
  // The production's two characters and its script's twelve scenes — the counts the Projects page reads, by production id.
  await expect(lantern.locator('.hb-st').nth(1).locator('b')).toHaveText('2');
  await expect(lantern.locator('.hb-st').nth(2).locator('b')).toHaveText('12');
  // No target set: his own "—", not a zero.
  await expect(lantern.getByTestId('hb-house-target')).toHaveText('—');
  await expect(lantern.getByTestId('hb-house-budget')).toHaveAttribute('href', `/budget?project=${org.projectId}`);
  // A house with no productions: a prospect, with nothing to plan, and no figure invented for it.
  const quiet = page.locator(`[data-testid="hb-house-card"][data-house="${ids.quiet}"]`);
  await expect(quiet.getByTestId('hb-house-status')).toHaveText('Prospect');
  await expect(quiet.getByTestId('hb-house-projects')).toHaveText('0');
  await expect(quiet).toContainText('No projects with you yet');
  await expect(quiet.getByTestId('hb-house-add-project')).toHaveAttribute('href', `/projects/new?house=${ids.quiet}`);

  // The search narrows the cards, on name and city.
  await page.getByTestId('hb-house-search').pressSequentially('pune');
  await expect(page.getByTestId('hb-house-card')).toHaveCount(1);
  await expect(quiet).toBeVisible();
  await page.getByTestId('hb-house-search').fill('');
  await expect(page.getByTestId('hb-house-card')).toHaveCount(2);

  // "+ Add production house" opens his form; the old directory's housekeeping stays folded under the cards.
  await page.getByTestId('hb-house-add').click();
  await expect(page.getByTestId('hb-house-form')).toBeVisible();
  await page.getByTestId('hb-f-cancel').click();
  await expect(page.getByTestId('phx-manage')).not.toHaveAttribute('open', '');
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

test('Articles & knowledge: the open book, and the seven tabs with what each holds', async ({ page, context }) => {
  await signedIn(page, context, 'p36-know');
  await page.goto('/designer/articles');
  await pageReady(page);
  // On its own page the head line says Articles & knowledge, so the head keeps only its line (named once).
  await expect(page.getByTestId('articles-head')).toContainText('Write down how things are done');
  await expect(page.getByTestId('articles-head').getByRole('heading')).toHaveCount(0);
  await expect(page.getByTestId('articles-tab-kb')).toHaveAttribute('aria-current', 'page');
  // A fresh org: nothing kept yet, each read as 0. The glossary counts the product's own terms.
  for (const k of ['kb', 'links', 'ecom', 'brands', 'videos', 'refs']) {
    await expect(page.getByTestId(`articles-tab-${k}-count`), k).toHaveText('0');
  }
  const starter = ((await (await page.request.get('/api/knowledge/starter-terms')).json()) as { terms: unknown[] }).terms.length;
  expect(starter, 'the product ships its own glossary terms').toBeGreaterThan(0);
  await expect(page.getByTestId('articles-tab-glossary-count')).toHaveText(String(starter));

  // A folder written here is counted in its tab, from what was saved.
  await page.getByTestId('kb-new-folder').click();
  await page.getByTestId('kb-folder-name').pressSequentially('Fitting days');
  await page.getByTestId('kb-folder-category').pressSequentially('Process');
  // The tab's count is read on the server: reload only once the save has landed.
  const saved = page.waitForResponse((r) => r.url().includes('/api/knowledge/knowledge-base') && r.request().method() === 'PUT');
  await page.getByTestId('kb-folder-create').click();
  expect((await saved).ok(), 'the folder was saved').toBe(true);
  await expect(page.getByTestId('kb-folder')).toHaveCount(1);
  await expect(page.getByTestId('kb-counts')).toHaveText('1 folder · 0 articles');
  await page.reload();
  await expect(page.getByTestId('articles-tab-kb-count')).toHaveText('1');
  // The same head and tabs on the tabs that are their own pages.
  await page.getByTestId('articles-tab-brands').click();
  await expect(page.getByTestId('articles-tab-brands')).toHaveAttribute('aria-current', 'page');
  // There the page is Favourite Brands, and the head's title names the group it is a tab of.
  await expect(page.getByTestId('articles-head').getByRole('heading', { level: 2 })).toHaveText('Articles & knowledge');
});

test('Clients: the head, the two sub-tabs counted, a house as preview36\'s card, and "+ Add Client" opening the form', async ({ page, context }) => {
  const org = await signedIn(page, context, 'p36-clients');
  const houseId = await withSql(async (sql) => {
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
    await sql`update projects set production_house_id = ${h?.id ?? ''}::uuid where id = ${org.projectId}::uuid`;
    return h?.id ?? '';
  });
  await page.goto('/designer/clients');
  await pageReady(page);
  // The head keeps its line and "+ Add Client"; its title repeated the page's head line, so it is left out (named once).
  await expect(page.getByTestId('clients-head')).toContainText('Production house relationships');
  await expect(page.getByTestId('clients-head').getByRole('heading')).toHaveCount(0);
  await expect(page.getByTestId('clients-sub-houses')).toHaveText('🎬 Production Houses 1');
  await expect(page.getByTestId('clients-sub-personal')).toHaveText('🔒 Personal Clients 0');
  const card = page.locator(`[data-testid="clients-house"][data-house="${houseId}"]`);
  await expect(card.locator('.pvr-client__pill')).toHaveText('Production House');
  await expect(card.locator('.pvr-client__av')).toHaveText('LP');

  await page.getByTestId('clients-add').click();
  await expect(page.getByTestId('clients-sub-personal')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('personal-clients-add')).toHaveText('Close');
});

test('Vendors: the Vendor Network head with its count, the categories counted, and a card\'s three figures', async ({ page, context }) => {
  const org = await signedIn(page, context, 'p36-vendors');
  const vendorId = await withSql(async (sql) => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, city, founded_year, phone, created_by)
      values (${org.orgId}, 'Gold Thread Co', 'embroidery', 'Lucknow', 1965, '+91 00000 00000', ${org.userId}::uuid) returning id`;
    return v?.id ?? '';
  });
  await page.goto('/designer/vendors');
  await pageReady(page);
  await expect(page.getByTestId('designer-vendors-head-count')).toHaveText('1 contact');
  await expect(page.getByTestId('designer-vendors-cat-embroidery')).toHaveText('✨ Embroidery 1');
  await expect(page.getByTestId('designer-vendors-cat-fabric')).toHaveText('🧵 Fabric 0');
  const card = page.locator(`[data-testid="designer-vendor"][data-vendor="${vendorId}"]`);
  await expect(card).toContainText('Lucknow · since 1965');
  await expect(card.locator('.pvr-vend__pill')).toHaveText('✨ Embroidery');
  await expect(card.locator('.pvr-vend__h').first()).toHaveText('POs 0');
  await expect(page.getByTestId(`designer-vendor-spend-${vendorId}`)).toHaveText('Spent No invoices linked');
  await expect(page.getByTestId(`designer-vendor-turnaround-${vendorId}`)).toHaveText('Avg Delivery No delivered orders yet');
  await expect(page.getByTestId(`designer-vendor-view-${vendorId}`)).toHaveText('View History');
});

test('Image workspace: preview36\'s head, with the plan\'s generations left in it, over the two columns', async ({ page, context }) => {
  await signedIn(page, context, 'p36-imgws');
  await page.goto('/image-workspace');
  await pageReady(page);
  const head = page.getByTestId('iws-head');
  // The head keeps its line and the credits; its title repeated the page's head line, so it is left out (named once).
  await expect(head).toContainText('drop markers, describe what you want');
  await expect(head.getByRole('heading')).toHaveCount(0);
  await expect(head.getByTestId('iws-credits')).toBeVisible();
  // "Your briefs" follows "Generated", under the library and the work, as preview36 has only the two columns.
  await expect(page.getByTestId('iws-generated')).toBeVisible();
  const order = await page.evaluate(() => {
    const out = document.querySelector('[data-testid="iws-generated"]');
    const briefs = document.querySelector('.iws__briefs');
    return out !== null && briefs !== null && (out.compareDocumentPosition(briefs) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  expect(order, 'the briefs come after what was generated').toBe(true);
});

test('Content Types: the board opens first, as preview36 draws it, with its head and its cards', async ({ page, context }) => {
  await signedIn(page, context, 'p36-content');
  await page.goto('/content');
  await pageReady(page);
  // The head keeps its line; its title repeated the head line and the lit tab, so it is left out (named once).
  await expect(page.getByTestId('content-head')).toContainText('Bookmark videos and links');
  await expect(page.getByTestId('content-head').getByRole('heading')).toHaveCount(0);
  await expect(page.locator('main#main h1')).toHaveText('Content types');
  await expect(page.getByTestId('content-tab-inspiration')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('inspiration-empty')).toBeVisible();
  await page.getByTestId('inspiration-link').pressSequentially('https://instagram.com/p/angarkha-cut');
  await page.getByTestId('inspiration-caption').pressSequentially('Angarkha cut');
  await page.getByTestId('inspiration-add').click();
  const card = page.locator('[data-testid="inspiration-item"][data-platform="Instagram"]');
  await expect(card.locator('.pvi-pill')).toHaveText('◎ Instagram');
  await expect(card.getByRole('link', { name: 'Open link ↗' })).toHaveAttribute('href', 'https://instagram.com/p/angarkha-cut');
});
