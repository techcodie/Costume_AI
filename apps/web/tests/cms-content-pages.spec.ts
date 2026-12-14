/**
 * SIR'S CONTENT PAGES (14 December, 0217) — a lookbook made in Our content is
 * designed in the Page designer and is on the site while it is published.
 *
 * Asserted where a user reads it: "Add content page" with his Lookbook layout
 * opens the designer on a draft built from that layout, with the title typed
 * (more than one character, the repo rule for text fields) and an address made from it; the list
 * shows it as a Lookbook draft; Publish puts it at /p/<address> for somebody
 * signed out and Unpublish takes it off; Preview draws it at a phone's width;
 * Duplicate makes a draft copy; Delete asks first and removes only the copy.
 * The figures at the top count the pages the database holds.
 *
 * Rows are found by their page id, never by place; the content pages are the
 * platform's, so the figures are read against the database, not a constant.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const count = async (where: 'all' | 'live'): Promise<string> => withOwner(async (sql) => {
  const [r] = where === 'all'
    ? await sql<{ n: number }[]>`select count(*)::int as n from cms_pages where kind <> 'page'`
    : await sql<{ n: number }[]>`select count(*)::int as n from cms_pages where kind <> 'page' and status = 'published'`;
  return (r?.n ?? -1).toLocaleString('en-IN');
});

test('a lookbook added in Content pages is designed, published, previewed, duplicated, and its copy deleted', async ({ page, context, browser }) => {
  const a = await seedOrg('cms-cpages');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const tag = randomUUID().slice(0, 8);
  const title = `Festive lookbook ${tag}`;
  const slug = `festive-lookbook-${tag}`;
  await useSession(context, a);
  const anon = await browser.newContext();
  try {
    await page.goto('/admin/cpages');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(page.locator('[data-nav="cpages"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('kpi-cpages-value')).toHaveText(await count('all'));

    await page.getByTestId('cms-add-cpg').click();
    const wizard = page.getByTestId('cpg-new');
    await wizard.getByTestId('cpg-title').pressSequentially(title);
    await wizard.getByTestId('cpg-layout-Lookbook').click();
    await expect(wizard.getByTestId('cpg-kind')).toHaveValue('lookbook');
    await wizard.getByTestId('cpg-create').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Page created' })).toHaveCount(1);
    await expect(page).toHaveURL(/\/admin\/pdesign\?page=/);

    const made = await withOwner(async (sql) => sql<{ id: string; kind: string; status: string; title: string }[]>`
      select id, kind, status, title from cms_pages where slug = ${slug}`);
    expect(made).toEqual([{ id: expect.any(String), kind: 'lookbook', status: 'draft', title }]);
    const id = made[0]?.id ?? '';
    await expect(page.getByTestId('pd')).toHaveAttribute('data-page', id);
    const blocks = page.getByTestId('pd-canvas').locator('[data-testid="pd-block"]');
    await expect(blocks).toHaveCount(5);
    expect(await blocks.evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')))).toEqual(['hero', 'gallery', 'text', 'cards', 'cta']);
    await expect(blocks.first()).toContainText(title);

    await page.getByTestId('pd-back').click();
    await expect(page).toHaveURL(/\/admin\/cpages$/);
    const table = page.getByTestId('cms-table-cpg');
    await page.getByTestId('cms-search-cpg').pressSequentially(tag);
    const row = table.locator(`tr[data-row="${id}"]`);
    await expect(row).toContainText('Lookbook');
    await expect(row).toContainText('Draft');
    await expect(page.getByTestId('kpi-cpages-value')).toHaveText(await count('all'));

    const visitor = await anon.newPage();
    expect((await visitor.goto(`/p/${slug}`))?.status(), 'a draft is not public').toBe(404);
    await row.locator('[data-action="Publish"]').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Published' })).toHaveCount(1);
    await expect(row).toContainText('Published');
    await expect(page.getByTestId('kpi-cpages-live-value')).toHaveText(await count('live'));
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(200);
    await expect(visitor.locator(`[data-testid="cms-page"][data-page="${slug}"] [data-block="hero"]`)).toContainText(title);

    // His Preview, at a phone's width.
    await row.locator('[data-action="Preview"]').click();
    const preview = page.getByTestId('pd-preview-modal');
    await expect(preview.locator('[data-block="hero"]')).toContainText(title);
    await preview.getByTestId('pd-pv-m').click();
    await expect(preview.getByTestId('pd-preview-frame')).toHaveAttribute('data-dev', 'm');
    await expect.poll(() => preview.locator('.cms-pepv').evaluate((e) => e.clientWidth)).toBe(375);
    await preview.getByRole('button', { name: 'Close' }).click();
    await expect(preview).toHaveCount(0);

    await row.locator('[data-action="Duplicate"]').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Duplicated' })).toHaveCount(1);
    const copies = await withOwner(async (sql) => sql<{ id: string; title: string; status: string; kind: string }[]>`
      select id, title, status, kind from cms_pages where slug = ${`${slug}-copy`}`);
    expect(copies).toEqual([{ id: expect.any(String), title: `${title} (copy)`, status: 'draft', kind: 'lookbook' }]);
    const copy = table.locator(`tr[data-row="${copies[0]?.id ?? ''}"]`);
    await expect(copy).toContainText('Draft');

    await row.locator('[data-action="Unpublish"]').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Moved to draft' })).toHaveCount(1);
    await expect(row).toContainText('Draft');
    expect((await visitor.goto(`/p/${slug}`))?.status(), 'an unpublished page is not public').toBe(404);

    await copy.locator('[data-action="Delete"]').click();
    await expect(page.getByTestId('cms-confirm')).toContainText(`Delete "${title} (copy)"?`);
    await page.getByTestId('cms-confirm-yes').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Deleted' })).toHaveCount(1);
    await expect(copy).toHaveCount(0);
    await expect(row).toHaveCount(1);
    const left = await withOwner(async (sql) => sql<{ slug: string }[]>`select slug from cms_pages where slug like ${`${slug}%`} order by slug`);
    expect(left).toEqual([{ slug }]);
  } finally {
    await anon.close();
    await withOwner(async (sql) => { await sql`delete from cms_pages where slug like ${`festive-lookbook-${tag}%`}`; });
  }
});
