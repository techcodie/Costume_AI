/**
 * SIR'S CMS, THE SITE (0169) — what an admin sets in Menus and pages shows
 * where users look. In fresh orgs, the admin made one by SQL as
 * admin-console.spec.ts does.
 *
 * Asserted, each where a user reads it:
 *   - renaming a top menu item and switching another off changes the Studio's
 *     menu bar for another studio's member;
 *   - a page made with New page is not public while a draft; edited in his
 *     page editor and published, it shows at /p/<address> to somebody signed
 *     out, and that showing is counted as a view;
 *   - a Consult us banner an admin adds shows on the Consult us page, signed
 *     out;
 *   - an announcement shows at the top of the Studio and that member can
 *     dismiss it, and it stays dismissed.
 *
 * Menus, pages, banners and announcements are the platform's, shared by every
 * test: each is put back, whatever happens.
 */
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  return org;
}

async function signedIn(browser: Browser, s: Seeded): Promise<BrowserContext> {
  const ctx = await browser.newContext();
  await useSession(ctx, s);
  return ctx;
}

test('hiding and renaming a top menu item changes the Studio’s menu bar', async ({ page, context, browser }) => {
  const a = await admin('cms-site-menus');
  await useSession(context, a);
  const member = await signedIn(browser, await seedOrg('cms-site-menus-member'));
  try {
    await page.goto('/admin/menus?tab=top');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const top = page.getByTestId('cms-menus-top');
    const com = top.locator('[data-testid="cms-menu-row"][data-key="com"]');
    const mkt = top.locator('[data-testid="cms-menu-row"][data-key="mkt"]');
    await expect(com).toHaveCount(1);
    await expect(mkt).toHaveCount(1);

    await com.getByTestId('cms-menu-rename').click();
    const field = page.getByTestId('cms-form').locator('[data-fk="v"]');
    await field.fill('');
    await field.pressSequentially('Our community');
    await page.getByTestId('cms-form-save').click();
    await expect(com).toContainText('Our community');

    await mkt.locator('label').click();
    await expect(mkt.getByRole('checkbox')).not.toBeChecked();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Hidden from users' })).toHaveCount(1);

    const rows = await withOwner(async (sql) => sql<{ code_key: string; label: string | null; shown: boolean }[]>`
      select code_key, label, shown from cms_menu_items where menu = 'top' and code_key in ('com', 'mkt') order by code_key`);
    expect(rows).toEqual([{ code_key: 'com', label: 'Our community', shown: true }, { code_key: 'mkt', label: null, shown: false }]);

    const op = await member.newPage();
    await op.goto('/settings');
    await expect(op.getByTestId('menu-com')).toContainText('Our community');
    await expect(op.getByTestId('menu-con')).toBeVisible();
    await expect(op.getByTestId('menu-mkt')).toHaveCount(0);
  } finally {
    await member.close();
    await withOwner(async (sql) => { await sql`update cms_menu_items set label = null, shown = true where menu = 'top' and code_key in ('com', 'mkt')`; });
  }
});

test('a page published from his editor shows at its address, signed out, and the showing is counted', async ({ page, context, browser }) => {
  const a = await admin('cms-site-page');
  await useSession(context, a);
  const tag = a.orgId.slice(0, 8);
  const title = `Fitting guide ${tag}`;
  const slug = `fitting-guide-${tag}`;
  const sentence = 'Bring the shoes you will wear on set to every fitting.';
  const anon = await browser.newContext();
  try {
    await page.goto('/admin/menus?tab=pages');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('cms-add-pg').click();
    const form = page.getByTestId('cms-page-form');
    await form.locator('[data-fk="title"]').pressSequentially(title);
    await form.locator('[data-fk="slug"]').fill('');
    await form.locator('[data-fk="slug"]').pressSequentially(`/${slug}`);
    await page.getByTestId('cms-form-save').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved' })).toHaveCount(1);

    const made = await withOwner(async (sql) => sql<{ id: string; status: string }[]>`select id, status from cms_pages where slug = ${slug}`);
    expect(made).toEqual([{ id: expect.any(String), status: 'draft' }]);
    const id = made[0]?.id ?? '';
    const visitor = await anon.newPage();
    expect((await visitor.goto(`/p/${slug}`))?.status(), 'a draft is not public').toBe(404);

    await page.goto(`/admin/pages/${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const text = page.locator('[data-testid="pe-block"][data-kind="text"]');
    await expect(text).toHaveCount(1);
    const body = text.getByTestId('pe-text-body');
    await body.fill('');
    await body.pressSequentially(sentence);
    await expect(page.getByTestId('pe-preview')).toContainText(sentence);
    // On the site the hero's title is the page's h1; in the preview the editor's title is, so the hero is an h2 there.
    await expect(page.getByTestId('pe-preview').locator('[data-block="hero"]')).toHaveCount(1);
    await expect(page.getByTestId('pe-preview').locator('h1')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.getByTestId('pe-publish').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: `${title} published` })).toHaveCount(1);
    await expect(page.getByTestId('pe-status')).toHaveText('Published');

    const views = async (): Promise<number> => withOwner(async (sql) => Number((await sql<{ n: string }[]>`select views::text as n from cms_pages where id = ${id}`)[0]?.n ?? '-1'));
    const before = await views();
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(200);
    await expect(visitor.locator(`[data-testid="cms-page"][data-page="${slug}"]`)).toContainText(sentence);
    expect(await views()).toBeGreaterThan(before);
  } finally {
    await anon.close();
    await withOwner(async (sql) => { await sql`delete from cms_pages where slug = ${slug}`; });
  }
});

test('a Consult us banner an admin adds shows on the Consult us page, signed out', async ({ page, context, browser }) => {
  const a = await admin('cms-site-banner');
  await useSession(context, a);
  const headline = `Fittings where you shoot ${a.orgId.slice(0, 8)}`;
  /* His carousel shows one banner at a time: the others are switched off for this test and put back after. */
  const before = await withOwner(async (sql) => sql<{ id: string; shown: boolean }[]>`select id, shown from cms_banners`);
  await withOwner(async (sql) => { await sql`update cms_banners set shown = false`; });
  const anon = await browser.newContext();
  try {
    await page.goto('/admin/menus?tab=ban');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('cms-banner-add').click();
    await page.getByTestId('cms-form').locator('[data-fk="title"]').pressSequentially(headline);
    await page.getByTestId('cms-form').locator('[data-fk="text"]').pressSequentially('Our tailors come to your set.');
    await page.getByTestId('cms-form-save').click();
    const row = page.getByTestId('cms-banner').filter({ hasText: headline });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole('checkbox')).toBeChecked();
    const id = await row.getAttribute('data-row') ?? '';

    const visitor = await anon.newPage();
    await visitor.goto('/consult');
    const card = visitor.locator(`[data-testid="consult-banner"][data-banner="${id}"]`);
    await expect(card).toContainText(headline);
    await expect(card).toContainText('Our tailors come to your set.');
  } finally {
    await anon.close();
    await withOwner(async (sql) => {
      await sql`delete from cms_banners where title = ${headline}`;
      for (const b of before) await sql`update cms_banners set shown = ${b.shown} where id = ${b.id}`;
    });
  }
});

test('an announcement shows at the top of the Studio, and a member’s dismissal stays', async ({ page, context, browser }) => {
  const a = await admin('cms-site-notice');
  await useSession(context, a);
  const title = `Size Universe is in beta ${a.orgId.slice(0, 8)}`;
  const member = await signedIn(browser, await seedOrg('cms-site-notice-member'));
  try {
    await page.goto('/admin/menus?tab=not');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('cms-notice-add').click();
    const form = page.getByTestId('cms-form');
    await form.locator('[data-fk="title"]').pressSequentially(title);
    await form.locator('[data-fk="text"]').pressSequentially('Help us test the measurement charts.');
    await form.locator('[data-fk="kind"]').selectOption('Beta');
    await page.getByTestId('cms-form-save').click();
    const row = page.getByTestId('cms-notice').filter({ hasText: title });
    await expect(row).toHaveCount(1);
    const id = await row.getAttribute('data-row') ?? '';

    const op = await member.newPage();
    await op.goto('/settings');
    const shown = op.locator(`[data-testid="announcement"][data-announcement="${id}"]`);
    await expect(shown).toContainText(title);
    await expect(shown).toHaveAttribute('data-kind', 'Beta');
    await shown.getByTestId('announcement-dismiss').click();
    await expect(shown).toHaveCount(0);
    /* After a reload, a second announcement this member has not dismissed is waited for first: the list is read in
       the browser, so "the dismissed one is absent" means nothing until the list is known to have arrived. */
    const other = await withOwner(async (sql) => (await sql<{ id: string }[]>`
      insert into cms_notices (title, text, kind, position) values (${`${title} (second)`}, '', 'Info', -1000) returning id`)[0]?.id ?? '');
    await op.reload();
    await expect(op.locator(`[data-testid="announcement"][data-announcement="${other}"]`)).toBeVisible();
    await expect(op.locator(`[data-testid="announcement"][data-announcement="${id}"]`)).toHaveCount(0);
  } finally {
    await member.close();
    await withOwner(async (sql) => { await sql`delete from cms_notices where title like ${`${title}%`}`; });
  }
});

/*
 * ONE ADMIN'S TAB IS NOT THE NEXT ADMIN'S PAGE. The Menus page kept the last tab in a module variable and read it
 * while rendering; on the server that is one process shared by every visitor, so after anybody opened
 * ?tab=pages the next plain /admin/menus was drawn on Pages by the server and on Top by the browser, and failed
 * hydration (React #418, found by the 12 December crawl).
 */
test('a plain /admin/menus opens on its first tab, whatever another admin opened before', async ({ page, context, browser }) => {
  const first = await admin('cms-menus-tab-a');
  await useSession(context, first);
  await page.goto('/admin/menus?tab=pages');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();

  const second = await signedIn(browser, await admin('cms-menus-tab-b'));
  try {
    const fresh = await second.newPage();
    const errors: string[] = [];
    fresh.on('pageerror', (e) => errors.push(e.message));
    await fresh.goto('/admin/menus');
    await expect(fresh.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(fresh.getByTestId('cms-menus-top')).toBeVisible();
    expect(errors, 'the page failed to hydrate').toEqual([]);
  } finally {
    await second.close();
  }
});
