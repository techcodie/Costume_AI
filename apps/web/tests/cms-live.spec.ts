/**
 * SIR'S LIVE EDITING (14 December; routes/cms-live.ts) — words typed into a
 * CMS page in place are what visitors read once saved, and nothing about the
 * page changes for a visitor before that.
 *
 * Asserted where a user reads it:
 *   - /admin/live opens the page from his sitemap, under the menu that opens
 *     it; words typed in place (more than one character, the repo rule for text fields) show as
 *     unsaved changes, Discard puts the saved words back, Undo takes back the
 *     last field typed in, Publish puts the rest on the site; Mobile draws the
 *     page at 390 px;
 *   - on the page itself, the admin's "Edit this page" turns its words into
 *     places to type, with a bar saying what is unsaved; Save is what a
 *     visitor then reads;
 *   - a visitor, signed out or a member of another studio, gets no "Edit this
 *     page" and the page as saved.
 *
 * Fields are found by their section and their field name, the page by its id;
 * each section kind is on the page once.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('words typed in place in the CMS, and on the page itself, are what visitors read once saved', async ({ page, context, browser }) => {
  const a = await seedOrg('cms-live');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const tag = randomUUID().slice(0, 8);
  const slug = `live-notes-${tag}`;
  const title = `Live notes ${tag}`;
  const blocks = [
    { t: 'hero', title: 'Fitting notes', sub: 'What to bring.', img: '', btn: '', link: '' },
    { t: 'text', h: 'Shoes', body: 'Bring the shoes.' },
    { t: 'cards', h: 'Looks', items: [{ img: '', tag: 'Day', title: 'Look one', text: 'Linen.' }] },
  ];
  const [made] = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_pages (title, slug, status, published_at, blocks) values (${title}, ${slug}, 'published', now(), ${JSON.stringify(blocks)}::text::jsonb) returning id`);
  const id = made?.id ?? '';
  await withOwner(async (sql) => { await sql`insert into cms_menu_items (menu, label, position, page_id) values ('top', ${`Fittings ${tag}`}, 999, ${id}::uuid)`; });
  const stored = async (): Promise<{ t: string; title?: string; body?: string; items?: { title: string }[] }[]> =>
    (await withOwner(async (sql) => sql<{ blocks: { t: string }[] }[]>`select blocks from cms_pages where id = ${id}::uuid`))[0]?.blocks ?? [];
  await useSession(context, a);
  const anon = await browser.newContext();
  const member = await browser.newContext();
  try {
    // His Live editing, in the CMS.
    await page.goto(`/admin/live?page=${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const node = page.locator(`[data-testid="lv-page"][data-page="${id}"]`);
    await expect(node).toHaveAttribute('aria-current', 'page');
    await expect(node).toHaveText(`Fittings ${tag}`);
    await expect(page.getByTestId('lv-title')).toHaveText(title);
    const site = page.getByTestId('lv-site');
    const field = (block: string, f: string) => site.locator(`[data-block="${block}"] [data-live][data-field="${f}"]`);
    await expect(field('hero', 'title')).toHaveText('Fitting notes');

    await field('hero', 'title').fill('');
    await field('hero', 'title').pressSequentially('Fittings for DRAGUTIN MILOSAVLJEVIC');
    await expect(site.locator('[data-block="hero"] h1')).toHaveText('Fittings for DRAGUTIN MILOSAVLJEVIC');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');
    await page.getByTestId('lv-discard').click();
    await expect(field('hero', 'title')).toHaveText('Fitting notes');
    await expect(page.getByTestId('lv-state')).toHaveText('Published');

    await field('text', 'body').fill('');
    await field('text', 'body').pressSequentially('Bring the shoes worn on set.');
    await field('cards', 'title').fill('');
    await field('cards', 'title').pressSequentially('Look two');
    await expect(page.getByTestId('lv-state')).toHaveText('2 unsaved changes');
    await page.getByTestId('lv-undo').click();
    await expect(field('cards', 'title')).toHaveText('Look one');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');

    await page.getByTestId('lv-dev-m').click();
    await expect(site).toHaveAttribute('data-dev', 'm');
    await expect.poll(() => site.evaluate((e) => e.clientWidth)).toBe(390);

    await page.getByTestId('lv-publish').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Published. Live on the site' })).toHaveCount(1);
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    const after = await stored();
    expect(after.map((b) => b.t)).toEqual(['hero', 'text', 'cards']);
    expect(after[0]?.title).toBe('Fitting notes');
    expect(after[1]?.body).toBe('Bring the shoes worn on set.');
    expect(after[2]?.items?.map((c) => c.title)).toEqual(['Look one']);

    const visitor = await anon.newPage();
    await visitor.goto(`/p/${slug}`);
    const shown = visitor.locator(`[data-testid="cms-page"][data-page="${slug}"]`);
    await expect(shown.locator('[data-block="text"]')).toContainText('Bring the shoes worn on set.');
    await expect(visitor.getByTestId('live-edit')).toHaveCount(0);
    await expect(shown.locator('[data-live]')).toHaveCount(0);

    // On the page itself.
    await page.goto(`/p/${slug}`);
    await page.getByTestId('live-edit').click();
    await expect(page.getByTestId('live-bar')).toBeVisible();
    await expect(page.getByTestId('live-state')).toHaveText('No unsaved changes');
    const own = page.getByTestId('live-page').locator('[data-block="hero"] [data-live][data-field="title"]');
    await own.fill('');
    await own.pressSequentially(`Fittings for VESNA ${tag}`);
    await expect(page.getByTestId('live-state')).toHaveText('1 unsaved change');
    await expect(page.getByTestId('live-done')).toBeDisabled();
    await page.getByTestId('live-save').click();
    await expect(page.getByTestId('live-note')).toHaveText('Saved. Visitors see it now.');
    await expect(page.getByTestId('live-state')).toHaveText('No unsaved changes');
    expect((await stored())[0]?.title).toBe(`Fittings for VESNA ${tag}`);

    await visitor.reload();
    await expect(shown.locator('[data-block="hero"] h1')).toHaveText(`Fittings for VESNA ${tag}`);
    await expect(visitor.getByTestId('live-edit')).toHaveCount(0);

    await useSession(member, await seedOrg('cms-live-member'));
    const mp = await member.newPage();
    await mp.goto(`/p/${slug}`);
    await expect(mp.locator(`[data-testid="cms-page"][data-page="${slug}"] [data-block="hero"] h1`)).toHaveText(`Fittings for VESNA ${tag}`);
    await expect(mp.getByTestId('live-edit')).toHaveCount(0);
  } finally {
    await anon.close();
    await member.close();
    await withOwner(async (sql) => {
      await sql`delete from cms_menu_items where page_id = ${id}::uuid`;
      await sql`delete from cms_pages where id = ${id}::uuid`;
    });
  }
});
