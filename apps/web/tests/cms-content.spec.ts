/**
 * SIR'S CMS, OUR CONTENT — his five pages and his card editor, in fresh orgs,
 * and what a user of another studio then sees (docs/cms.md, "Our content").
 *
 * Asserted:
 *   - each page shows the database's own counts, read first: his tiles, his
 *     table's "N of N", his sidebar's figures, his chart tabs;
 *   - a design uploaded (with its picture) and published from his panel is on
 *     the user's Design Studio library; the user downloads it and the
 *     download is counted in his Downloads column;
 *   - a card edited in his card editor reaches the user's card;
 *   - merchandise under ₹2,000 is refused with his sentence, and nothing is
 *     written;
 *   - a size chart's cell, typed, persists — in the database, after a reload
 *     of his page, and on the user's Size Universe;
 *   - a published component is on the user's Components page and their save
 *     is counted in his Saves column;
 *   - the measuring guide where users record measurements has every
 *     published definition.
 *
 * Every row is found by its id or by a name minted here, never by position.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

test.describe.configure({ mode: 'serial' });

/** A real PNG: its signature and an IHDR chunk (the API reads the first bytes, not the name). */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex')]);
const tag = (): string => Math.random().toString(36).slice(2, 8);
const n = async (q: string): Promise<number> => withOwner(async (sql) => Number((await sql.unsafe<{ n: string }[]>(q))[0]?.n ?? '-1'));
const fmt = (x: number): string => x.toLocaleString('en-IN');

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true, display_name = 'Content Admin' where id = ${org.userId}::uuid`; });
  return org;
}

async function asUser(page: Page, org: Seeded): Promise<void> {
  await page.context().clearCookies();
  await useSession(page.context(), org);
}

test('each of his pages shows the counts the database holds', async ({ page, context }) => {
  const boss = await admin('cms-content-counts');
  await useSession(context, boss);
  const designs = await n('select count(*)::text as n from cms_designs');
  const published = await n(`select count(*)::text as n from cms_designs where status = 'Published'`);
  const merch = await n('select count(*)::text as n from cms_merch_products');
  const comps = await n('select count(*)::text as n from cms_components');
  const measures = await n('select count(*)::text as n from cms_measurements');
  const charts = await n('select count(*)::text as n from cms_size_charts');
  expect(measures).toBeGreaterThanOrEqual(22);

  await page.goto('/admin/designstudio');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('kpi-designs-value')).toHaveText(fmt(designs));
  await expect(page.getByTestId('kpi-designs')).toContainText(`${fmt(published)} published`);
  await expect(page.getByTestId('cms-count-ds')).toHaveText(`${fmt(designs)} of ${fmt(designs)}`);
  await expect(page.getByTestId('cms-page-bar-edit')).toHaveAttribute('href', `/admin/pages/open?title=${encodeURIComponent('Design Studio landing')}`);
  // His sidebar: a figure beside the item when there is one, none when the count is 0.
  await expect(page.locator('[data-nav="measure"] em')).toHaveText(fmt(measures));

  await page.goto('/admin/merch');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('kpi-products-value')).toHaveText(fmt(merch));
  await expect(page.getByTestId('cms-count-mm')).toHaveText(`${fmt(merch)} of ${fmt(merch)}`);

  await page.goto('/admin/components');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-count-cp')).toHaveText(`${fmt(comps)} of ${fmt(comps)}`);

  await page.goto('/admin/measure');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('kpi-measurements-value')).toHaveText(fmt(measures));
  await expect(page.getByTestId('cms-count-me')).toHaveText(`${fmt(measures)} of ${fmt(measures)}`);
  const required = await n('select count(*)::text as n from cms_measurements where required');
  await expect(page.getByTestId('kpi-required-value')).toHaveText(fmt(required));

  await page.goto('/admin/sizes');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-page-sizes')).toBeVisible();
  await expect(page.getByTestId('cms-size-tab')).toHaveCount(charts);
});

test('a design uploaded and published from his panel is in the user’s library; the user’s download is counted', async ({ page, context }) => {
  const boss = await admin('cms-content-design');
  const user = await seedOrg('cms-content-reader');
  const title = `Court lehenga ${tag()}`;
  await useSession(context, boss);

  await page.goto('/admin/designstudio');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-add-ds').click();
  const form = page.getByTestId('cms-design-form');
  await form.locator('#cms-f-title').pressSequentially(title);
  await form.locator('#cms-f-status').selectOption('Published');
  await form.locator('#cms-f-img').setInputFiles({ name: 'lehenga.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved' })).toBeVisible();
  const idOf = async (): Promise<string> => withOwner(async (sql) => (await sql<{ id: string }[]>`select id from cms_designs where title = ${title}`)[0]?.id ?? '');
  await expect.poll(idOf).not.toBe('');
  const id = await idOf();
  await expect(page.locator(`[data-row="${id}"]`)).toContainText(title);
  expect(await withOwner(async (sql) => (await sql<{ a: string }[]>`select action as a from admin_audit where target_id = ${id} order by created_at`).map((r) => r.a)))
    .toEqual(['design.upload']);

  // Another studio's member sees it, with its picture, and downloads it.
  await asUser(page, user);
  await page.goto('/design-library');
  const card = page.locator(`[data-testid="design-card"][data-design="${id}"]`);
  await expect(card).toContainText(title);
  await expect(card.locator('img')).toHaveCount(1);
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByTestId('design-download').click()]);
  expect(download.suggestedFilename()).toMatch(/^court-lehenga-[a-z0-9-]+\.png$/);
  await expect.poll(() => n(`select count(*)::text as n from cms_content_events where kind = 'design_download' and design_id = '${id}'`)).toBe(1);

  // His Downloads tile counts it: every download there is, read here first.
  const all = await n(`select count(*)::text as n from cms_content_events where kind = 'design_download'`);
  await asUser(page, boss);
  await page.goto('/admin/designstudio');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('kpi-downloads-value')).toHaveText(fmt(all));
  // And the user's card says so.
  await asUser(page, user);
  await page.goto('/design-library');
  await expect(card).toContainText('1 downloads');
});

test('a card edited in his card editor is the card the user sees', async ({ page, context }) => {
  const boss = await admin('cms-content-card');
  const user = await seedOrg('cms-content-card-reader');
  const title = `Period gown ${tag()}`;
  const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into cms_designs (title, category, price_rupees, status, created_by) values (${title}, 'Style board', 0, 'Published', ${boss.userId}::uuid) returning id`)[0]?.id ?? '');
  await useSession(context, boss);
  await page.goto('/admin/designstudio');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-view-cards').click();
  // His grid shows 36 cards at most: find this one by its title first.
  await page.getByLabel('Search cards').pressSequentially(title);
  await page.getByTestId(`cms-card-${id}`).click();
  const editor = page.getByTestId('cms-card-editor');
  // More than one character: a field keyed by what is typed in it loses its focus on the second.
  await editor.locator('#ce-tag').pressSequentially('Bestseller');
  await expect(editor.locator('#ce-tag')).toHaveValue('Bestseller');
  await expect(page.getByTestId('cms-card-preview')).toContainText('Bestseller');
  await page.getByTestId('cms-card-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Card saved. It now shows this way in the Studio' })).toBeVisible();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ t: string | null }[]>`select style ->> 'tag' as t from cms_card_styles where kind = 'ds' and item_id = ${id}`)[0]?.t ?? null)).toBe('Bestseller');
  await page.getByTestId('cms-view-table').click();

  await asUser(page, user);
  await page.goto('/design-library');
  await expect(page.locator(`[data-testid="design-card"][data-design="${id}"]`)).toContainText('Bestseller');
});

test('merchandise under ₹2,000 is refused with his sentence, and nothing is written', async ({ page, context }) => {
  const boss = await admin('cms-content-merch');
  const name = `Film poster ${tag()}`;
  await useSession(context, boss);
  await page.goto('/admin/merch');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-add-mm').click();
  const form = page.getByTestId('cms-merch-form');
  await form.locator('#cms-f-name').pressSequentially(name);
  await form.locator('#cms-f-price').fill('1999');
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Merchandise prices start at ₹2,000' })).toBeVisible();
  await expect(form).toBeVisible();
  expect(await n(`select count(*)::text as n from cms_merch_products where name = '${name.replace(/'/g, "''")}'`)).toBe(0);

  // At ₹2,000 it is kept, Live, and is the catalogue another studio sees.
  await form.locator('#cms-f-price').fill('2000');
  await form.locator('#cms-f-status').selectOption('Live');
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved' })).toBeVisible();
  await expect.poll(() => n(`select count(*)::text as n from cms_merch_products where name = '${name.replace(/'/g, "''")}' and price_rupees = 2000`)).toBe(1);
  const product = await withOwner(async (sql) => (await sql<{ id: string }[]>`select id from cms_merch_products where name = ${name}`)[0]?.id ?? '');
  await asUser(page, await seedOrg('cms-content-merch-reader'));
  await page.goto('/merchandise/shop');
  await expect(page.locator(`[data-testid="merch-product"][data-product="${product}"]`)).toContainText(name);
  await expect(page.getByTestId('merch-catalogue-note')).toContainText('Orders are not taken online yet.');
});

test('a size chart’s cell, typed, persists — in the database, after a reload, and for users', async ({ page, context }) => {
  const boss = await admin('cms-content-sizes');
  const name = `Tops ${tag()}`;
  const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into cms_size_charts (name, unit, note, headers, sizes)
    values (${name}, 'cm', '', ${JSON.stringify(['Size', 'Chest', 'Waist'])}::text::jsonb, ${JSON.stringify([['S', null, null], ['M', 96, 82]])}::text::jsonb)
    returning id`)[0]?.id ?? '');
  await useSession(context, boss);
  await page.goto('/admin/sizes');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.locator(`[data-sut="${id}"]`).click();
  await expect(page.getByTestId('cms-page-sizes')).toHaveAttribute('data-chart', id);
  const chest = page.getByLabel('S Chest', { exact: true });
  await chest.click();
  await chest.pressSequentially('86.5');
  await expect(chest).toHaveValue('86.5');
  await page.getByTestId('cms-size-note').click();
  await page.getByTestId('cms-size-note').pressSequentially('Measure over light clothing.');
  await page.getByTestId('cms-size-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: `${name} saved` })).toBeVisible();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ v: string | null }[]>`select (select r ->> (array_position(array(select jsonb_array_elements_text(headers)), 'Chest') - 1)
      from jsonb_array_elements(sizes) r where r ->> 0 = 'S') as v from cms_size_charts where id = ${id}::uuid`)[0]?.v ?? null)).toBe('86.5');
  expect(await withOwner(async (sql) => (await sql<{ v: string }[]>`select note as v from cms_size_charts where id = ${id}::uuid`)[0]?.v)).toBe('Measure over light clothing.');

  await page.reload();
  await page.locator(`[data-sut="${id}"]`).click();
  await expect(page.getByLabel('S Chest', { exact: true })).toHaveValue('86.5');

  await asUser(page, await seedOrg('cms-content-sizes-reader'));
  await page.goto('/size-universe');
  await page.locator(`[data-testid="standard-size-tab"][data-chart="${id}"]`).click();
  const table = page.locator(`[data-testid="standard-size-table"][data-chart="${id}"]`);
  await expect(table.locator('tr[data-size="S"] td[data-col="Chest"]')).toHaveText('86.5');
  // The cell nobody filled is a dash for users, never a number.
  await expect(table.locator('tr[data-size="S"] td[data-col="Waist"]')).toHaveText('—');
  await expect(page.getByTestId('standard-size-note')).toHaveText('Measure over light clothing.');
});

test('a published component is on the user’s Components page, and their save is counted', async ({ page, context }) => {
  const user = await seedOrg('cms-content-components');
  const name = `Angarkha ${tag()}`;
  const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into cms_components (name, group_name, era, region, status) values (${name}, 'Garments', 'Mughal', 'Lucknow', 'Published') returning id`)[0]?.id ?? '');
  await useSession(context, user);
  await page.goto('/components/garments');
  const card = page.locator(`[data-testid="platform-component"][data-component="${id}"]`);
  await expect(card).toContainText(name);
  await card.getByTestId('platform-component-save').click();
  await expect(card).toHaveAttribute('data-saved', 'true');
  await expect.poll(() => n(`select count(*)::text as n from cms_content_events where kind = 'component_save' and component_id = '${id}'`)).toBe(1);
  await expect(card).toContainText('1 saves');
});

test('the measuring guide where users record measurements has every published definition', async ({ page, context }) => {
  const user = await seedOrg('cms-content-guide');
  const published = await n(`select count(*)::text as n from cms_measurements where status = 'Published'`);
  await useSession(context, user);
  await page.goto('/designer/measurements');
  await expect(page.getByTestId('measure-guide-entry')).toHaveCount(published);
  await expect(page.getByTestId('measure-guide')).toContainText('Around the forehead, above the ears (for pagdi and caps).');
});
