/**
 * A REFERENCE-ONLY PICTURE IS NEVER SERVED AT ITS PERMANENT ADDRESS, AND A PAGE THAT HELD IT IS NOT DRAWN BROKEN
 * (0237; components/site/SitePicture.tsx).
 *
 * The order 0227's trigger cannot refuse: a picture uploaded to the CMS and put on a published page first, and only
 * afterwards put on a mood board (registered here the way a mood board registers what is saved to it). Asserted
 * where a visitor and the admin see it:
 *   - before, the page's hero and its card draw the picture, loaded, and the hero has a picture column;
 *   - after, the picture's address answers 404; a visitor's page draws no picture in either place, so nothing is
 *     drawn broken, the card is still there, and the hero is one column;
 *   - in the CMS's page editor the same two places say the site leaves the picture out.
 *
 * Places are found by their section (data-block), the page by its slug, the picture by its sha256.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { expect, test, type Locator } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

/** The sentence the CMS's editors put where a picture's address does not open (lib/site-picture.ts GONE_LINE). */
const GONE = "Not shown on the site: this picture's address does not open.";

/** How many columns a section is drawn in, as the browser laid it out. */
const columns = (l: Locator): Promise<number> => l.evaluate((e) => getComputedStyle(e).gridTemplateColumns.trim().split(/\s+/).length);
/** Whether the one picture in `l` finished loading with pixels. */
const loaded = (l: Locator): Promise<boolean> => l.locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);

test('a picture put on a mood board after it was on a page stops being served, and the page drops it', async ({ page, context, browser }) => {
  const a = await seedOrg('site-picture-ref');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  await useSession(context, a);

  // Uploaded as the page editor uploads it; the address is the sha256 of exactly these bytes.
  const c = randomBytes(3);
  const bytes = png(24, 32, [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]);
  const up = await context.request.post('/api/admin/cms/images', { data: { dataUrl: `data:image/png;base64,${bytes.toString('base64')}`, purpose: 'page' } });
  expect(up.ok(), `uploading a picture: ${await up.text()}`).toBe(true);
  const { sha } = await up.json() as { sha: string };
  expect(sha).toBe(createHash('sha256').update(bytes).digest('hex'));
  const src = `/api/cms-image/${sha}`;

  const tag = randomUUID().slice(0, 8);
  const slug = `picture-notes-${tag}`;
  const title = `Picture notes ${tag}`;
  const blocks = [
    { t: 'hero', title, sub: 'What to bring.', img: src, btn: '', link: '' },
    { t: 'cards', h: 'Looks', items: [{ img: src, tag: 'Day', title: 'Look one', text: 'Linen.' }] },
  ];
  const [made] = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_pages (title, slug, status, published_at, blocks) values (${title}, ${slug}, 'published', now(), ${JSON.stringify(blocks)}::text::jsonb) returning id`);
  const id = made?.id ?? '';
  expect(id, 'the page was not made').not.toBe('');
  const anon = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    const address = async (): Promise<number> => (await anon.request.get(src, { maxRedirects: 0 })).status();
    expect(await address(), 'the address sends the browser on to the picture').toBe(302);

    const visitor = await anon.newPage();
    await visitor.goto(`/p/${slug}`);
    const shown = visitor.locator(`[data-testid="cms-page"][data-page="${slug}"]`);
    const hero = shown.locator('[data-block="hero"]');
    const card = shown.locator('[data-block="cards"]');
    await expect(hero.locator(`img[src="${src}"]`)).toHaveCount(1);
    await expect(card.locator(`img[src="${src}"]`)).toHaveCount(1);
    await expect.poll(() => loaded(hero)).toBe(true);
    await expect.poll(() => loaded(card)).toBe(true);
    await expect.poll(() => columns(hero), 'with its picture the hero has a picture column').toBe(2);

    // Put on a mood board afterwards: the register learns it after the CMS did.
    await withOwner(async (sql) => { await sql`insert into reference_only_pictures (sha256, origin) values (${sha}, 'moodboard')`; });
    expect(await address(), 'a reference-only picture is not served at its address').toBe(404);

    await visitor.reload();
    await expect(hero.locator('h1')).toHaveText(title);
    await expect(card.locator('b')).toHaveText('Look one');
    await expect(shown.locator('img'), 'the page draws no picture, so none is drawn broken').toHaveCount(0);
    await expect.poll(() => columns(hero), 'without it the hero is one column, not an empty picture column').toBe(1);

    // The admin's page editor says, in the same two places, that the site leaves it out.
    await page.goto(`/admin/pages/${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const preview = page.getByTestId('pe-preview');
    await expect(preview.locator('[data-block="hero"] [data-testid="cms-picture-gone"]')).toHaveText(GONE);
    await expect(preview.locator('[data-block="cards"] [data-testid="cms-picture-gone"]')).toHaveText(GONE);
    await expect(preview.locator('img')).toHaveCount(0);
  } finally {
    await anon.close();
    // The register row stays, as every register row does; the picture's bytes are this test's own.
    await withOwner(async (sql) => { await sql`delete from cms_pages where id = ${id}::uuid`; });
  }
});
