/**
 * LIVE EDITING ON SIR'S DESIGNED PAGES (0228; routes/cms-live.ts words,
 * components/site/Words.tsx) — the Home page, About us and Innovations open in
 * Live editing as themselves, in their design, and the words typed over them
 * are what visitors read once published. The design never changes.
 *
 * Asserted where a user reads it:
 *   - /admin/live opens Innovations as the page itself in a frame: its sixteen
 *     ideas, its closing band, and its texts places to type;
 *   - words typed (more than one character, the repo rule for text fields)
 *     show as unsaved changes; Undo takes back the last text typed in; Discard
 *     puts the published words back;
 *   - Save draft keeps the words from visitors; Publish shows them, on the
 *     same design;
 *   - a visitor, and a member of another studio, asking for `?words=edit` get
 *     the page as published and nothing to type in;
 *   - About us opens the same way, and its old block address goes to it;
 *   - the Page designer, opened on one, points to Live editing instead.
 *
 * Texts are found by their key (lib/site-words.ts textKey), never by their
 * words or their position; sections by their test ids.
 *
 * site_words is the platform's, not a studio's: the rows for Innovations are
 * cleared before and after. No other spec reads the closing band's words.
 */
import { expect, test } from '@playwright/test';

import { INNOVATIONS } from '../lib/about';
import { DESIGNED_PAGES, designedHref, textKey } from '../lib/site-words';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('words typed over a designed page in Live editing are what visitors read once published, on the same design', async ({ page, context, browser }) => {
  const a = await seedOrg('cms-words');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const ids = await withOwner(async (sql) => sql<{ slug: string; id: string }[]>`
    select slug, id::text as id from cms_pages where slug in ('innovations', 'about-us')`);
  const idOf = (slug: string): string => ids.find((r) => r.slug === slug)?.id ?? '';
  expect(idOf('innovations')).not.toBe('');
  expect(idOf('about-us')).not.toBe('');
  const clear = async (): Promise<void> => { await withOwner(async (sql) => { await sql`delete from site_words where page = 'innovations'`; }); };
  const stored = async (): Promise<{ words: Record<string, string>; draft: Record<string, string> | null } | undefined> =>
    (await withOwner(async (sql) => sql<{ words: Record<string, string>; draft: Record<string, string> | null }[]>`
      select words, draft from site_words where page = 'innovations'`))[0];
  await clear();

  const together = textKey('inn.close', 'Put together');
  const workspace = textKey('inn.close', 'One workspace.');
  await useSession(context, a);
  const anon = await browser.newContext();
  const member = await browser.newContext();
  try {
    await page.goto(`/admin/live?page=${idOf('innovations')}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(page.getByTestId('lv-title')).toHaveText('Innovations');
    await expect(page.getByTestId('lv-path')).toHaveText('/about/innovations');
    const site = page.getByTestId('lv-site');
    await expect(site).toHaveAttribute('data-designed', 'innovations');

    // The page itself, in its design: not a block page standing in for it.
    const frame = page.frameLocator('[data-testid="lv-frame"]');
    await expect(frame.locator('[data-testid="words-editing"][data-page="innovations"]')).toBeVisible();
    await expect(frame.getByTestId('about-innovation')).toHaveCount(INNOVATIONS.length);
    await expect(frame.locator('[data-testid="cms-page"]')).toHaveCount(0);
    await expect(page.getByTestId('lv-state')).toHaveText('Published');

    const text = (k: string) => frame.locator(`[data-testid="about-put-together"] [data-w="${k}"]`);
    await expect(text(together)).toHaveText('Put together');
    await text(together).fill('');
    await text(together).pressSequentially('Brought together');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');
    await text(workspace).fill('');
    await text(workspace).pressSequentially('One studio.');
    await expect(page.getByTestId('lv-state')).toHaveText('2 unsaved changes');

    await page.getByTestId('lv-undo').click();
    await expect(text(workspace)).toHaveText('One workspace.');
    await expect(text(together)).toHaveText('Brought together');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');

    await page.getByTestId('lv-discard').click();
    await expect(text(together)).toHaveText('Put together');
    await expect(page.getByTestId('lv-state')).toHaveText('Published');

    await text(together).fill('');
    await text(together).pressSequentially('Brought together');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');

    // Save draft: kept, and not yet the site's.
    await page.getByTestId('lv-draft').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved as draft' })).toHaveCount(1);
    await expect(page.getByTestId('lv-state')).toHaveText('Draft');
    expect(await stored()).toEqual({ words: {}, draft: { [together]: 'Brought together' } });

    const visitor = await anon.newPage();
    await visitor.goto('/about/innovations');
    const band = visitor.getByTestId('about-put-together');
    await expect(band.locator('.sv-ab-ey')).toHaveText('Put together');

    // Publish: the words are the site's, on the same design.
    await page.getByTestId('lv-publish').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Published. Live on the site' })).toHaveCount(1);
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    expect(await stored()).toEqual({ words: { [together]: 'Brought together' }, draft: null });

    await visitor.reload();
    await expect(band.locator('.sv-ab-ey')).toHaveText('Brought together');
    await expect(band.locator('h2')).toHaveText('One workspace. Every step connected.');
    await expect(visitor.getByTestId('about-innovation')).toHaveCount(INNOVATIONS.length);
    await expect(visitor.locator('[data-w]')).toHaveCount(0);

    // Asking for the editor is not having it.
    await visitor.goto('/about/innovations?words=edit');
    await expect(band.locator('.sv-ab-ey')).toHaveText('Brought together');
    await expect(visitor.getByTestId('about-innovation')).toHaveCount(INNOVATIONS.length);
    await expect(visitor.getByTestId('words-editing')).toHaveCount(0);
    await expect(visitor.locator('[data-w]')).toHaveCount(0);
    await useSession(member, await seedOrg('cms-words-member'));
    const mp = await member.newPage();
    await mp.goto('/about/innovations?words=edit');
    await expect(mp.getByTestId('about-put-together').locator('.sv-ab-ey')).toHaveText('Brought together');
    await expect(mp.getByTestId('words-editing')).toHaveCount(0);
    await expect(mp.locator('[data-w]')).toHaveCount(0);

    // Mobile draws the page at 390 px, typing kept.
    await page.getByTestId('lv-dev-m').click();
    await expect(site).toHaveAttribute('data-dev', 'm');
    await expect.poll(() => site.evaluate((e) => e.clientWidth)).toBe(390);
    await expect(text(together)).toHaveText('Brought together');

    // About us opens as itself too, and its old block address goes to it.
    await page.getByTestId('lv-page').and(page.locator(`[data-page="${idOf('about-us')}"]`)).click();
    await expect(page.getByTestId('lv-path')).toHaveText('/about/us');
    await expect(page.frameLocator('[data-testid="lv-frame"]').locator('[data-testid="words-editing"][data-page="about-us"]')).toBeVisible();
    await expect(page.frameLocator('[data-testid="lv-frame"]').getByTestId('about-who')).toBeVisible();
    await visitor.goto('/p/about-us');
    await expect(visitor).toHaveURL(/\/about\/us$/);
    await expect(visitor.getByTestId('about-who')).toBeVisible();

    // The Page designer has no sections to offer for it, and says where its words are changed.
    await page.goto(`/admin/pdesign?page=${idOf('innovations')}`);
    await expect(page.getByTestId('designed-page-note')).toContainText('Innovations is drawn in its own design at /about/innovations');
    await expect(page.getByTestId('designed-page-live')).toHaveAttribute('href', `/admin/live?page=${idOf('innovations')}`);
  } finally {
    await anon.close();
    await member.close();
    await clear();
  }
});

/*
 * Every other page of the CMS's list that the app draws (lib/site-words.ts DESIGNED_PAGES) opens the same way: the
 * Shop, the Marketplace, Plans and pricing… each as itself, its own texts ready to type, never a block page with
 * starter words standing in for it (sir: "live editing is working in 2 pages only"). FAQ and Contact us open About us
 * at their section. The pages the app does not draw stay block pages and say where they show. Pages are found by
 * their address, never their place in the list.
 */
test('every page the app draws opens in Live editing as itself, ready to type; the others say where they show', async ({ page, context, browser }) => {
  test.setTimeout(300_000);
  const a = await seedOrg('cms-words-all');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const rows = await withOwner(async (sql) => sql<{ slug: string; id: string }[]>`select slug, id::text as id from cms_pages`);
  const idOf = (slug: string): string => rows.find((r) => r.slug === slug)?.id ?? '';
  const clear = async (): Promise<void> => { await withOwner(async (sql) => { await sql`delete from site_words where page = 'pricing'`; }); };
  await clear();
  await useSession(context, a);
  const member = await browser.newContext();
  const frame = page.frameLocator('[data-testid="lv-frame"]');
  try {
    for (const [slug, d] of Object.entries(DESIGNED_PAGES)) {
      expect(idOf(slug), `the CMS page "${slug}" exists`).not.toBe('');
      await page.goto(`/admin/live?page=${idOf(slug)}`);
      await expect(page.getByTestId('lv-path')).toHaveText(designedHref(d));
      await expect(page.getByTestId('lv-site')).toHaveAttribute('data-designed', d.key);
      await expect(page.getByTestId('lv-where')).toHaveCount(0);
      // The wrapper takes no box on a page shell (display: contents), so it is attached rather than visible.
      await expect(frame.locator(`[data-testid="words-editing"][data-page="${d.key}"]`)).toBeAttached();
      await expect.poll(() => frame.locator('[data-w]').count(), { message: `${slug}: texts to type in`, timeout: 30_000 }).toBeGreaterThan(0);
      await expect(page.getByTestId('lv-state')).toHaveText(/^(Published|Draft)$/);
      if (d.note !== undefined) await expect(page.getByTestId('lv-designed-hint')).toContainText(d.note);
      await expect(frame.locator('[data-testid="cms-page"]')).toHaveCount(0);
    }

    // Plans and pricing: a text typed over (more than one character) and published is what a signed-in visitor reads.
    const lede = textKey('pricing.lede', 'All plans include every feature — pick the space and limits that fit your work.');
    await page.goto(`/admin/live?page=${idOf('pricing')}`);
    const t = frame.locator(`[data-w="${lede}"]`);
    await expect(t).toHaveText('All plans include every feature — pick the space and limits that fit your work.');
    await t.fill('');
    await t.pressSequentially('Every plan has every feature.');
    await expect(page.getByTestId('lv-state')).toHaveText('1 unsaved change');
    // The header's title is a text of the page too (components/PageTitles.tsx, section head.title), drawn as it was.
    const head = textKey('head.title', 'Plans & pricing');
    const h = frame.locator(`h1.page-head__title [data-w="${head}"]`);
    await expect(h).toHaveText('Plans & pricing');
    await h.fill('');
    await h.pressSequentially('Plans and prices');
    await expect(page.getByTestId('lv-state')).toHaveText('2 unsaved changes');
    await page.getByTestId('lv-publish').click();
    await expect(page.getByTestId('lv-state')).toHaveText('Published');
    await useSession(member, await seedOrg('cms-words-all-member'));
    const mp = await member.newPage();
    await mp.goto('/plans');
    await expect(mp.locator('.plan__lede')).toHaveText('Every plan has every feature.');
    await expect(mp.locator('h1.page-head__title')).toHaveText('Plans and prices');
    await expect(mp.locator('[data-w]')).toHaveCount(0);

    // An old block address goes to the page the app draws, at its section where it names one.
    await mp.goto('/p/shop');
    await expect(mp).toHaveURL(/\/shop$/);
    await mp.goto('/p/faq');
    await expect(mp).toHaveURL(/\/about\/us#faq$/);


    // The pages the app does not draw stay block pages, and say where they show.
    await page.goto(`/admin/live?page=${idOf('help')}`);
    await expect(page.getByTestId('lv-where')).toHaveAttribute('data-where', 'own');
    await expect(page.getByTestId('lv-where')).toContainText('/p/help');
    await page.goto(`/admin/live?page=${idOf('terms')}`);
    await expect(page.getByTestId('lv-where')).toHaveAttribute('data-where', 'coded');
    await expect(page.getByTestId('lv-where')).toContainText('/legal/terms');
  } finally {
    await member.close();
    await clear();
  }
});

/*
 * About us, Innovations and Home open in Live editing fixed over the frame (app/about/about.css). Sir's screenshot of
 * 16 December: the nav sat over the page, measured under bars the page covers, and the page lost 30 px each side to
 * its bleed margins. A fixed box also never scrolls the document, so only its first screen could be reached.
 */
test('About us in Live editing scrolls in its frame, whole, under a nav at the top; FAQ opens at its section', async ({ page, context }) => {
  const a = await seedOrg('cms-words-about');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const rows = await withOwner(async (sql) => sql<{ slug: string; id: string }[]>`select slug, id::text as id from cms_pages where slug in ('about-us', 'faq')`);
  const idOf = (slug: string): string => rows.find((r) => r.slug === slug)?.id ?? '';
  expect(idOf('about-us')).not.toBe('');
  expect(idOf('faq')).not.toBe('');
  await useSession(context, a);
  const frame = page.frameLocator('[data-testid="lv-frame"]');
  const top = (sel: string): Promise<number> => frame.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().top));

  await page.goto(`/admin/live?page=${idOf('about-us')}`);
  await expect(frame.locator('[data-testid="words-editing"][data-page="about-us"]')).toBeVisible();
  // Nothing cut off at the sides: the page is exactly the frame's width.
  await expect.poll(() => frame.getByTestId('about-page').evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.right - window.innerWidth)];
  })).toEqual([0, 0]);
  // The wheel over the frame scrolls the page: its hero goes up and away, the nav stays at the top.
  const box = await page.getByTestId('lv-frame').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => frame.locator('#top').evaluate((h) => Math.round(h.getBoundingClientRect().bottom))).toBeLessThan(0);
  await expect.poll(() => top('[data-testid="about-nav"]')).toBeLessThan(10);
  // …down to its last line, inside the frame.
  await page.mouse.wheel(0, 100_000);
  await expect.poll(() => frame.locator('.sv-ab-foot').evaluate((f) => Math.round(f.getBoundingClientRect().bottom - window.innerHeight))).toBeLessThanOrEqual(0);

  // FAQ opens About us at its section, just under the nav, and the nav lights it.
  await page.goto(`/admin/live?page=${idOf('faq')}`);
  await expect(frame.locator('[data-testid="words-editing"][data-page="about-us"]')).toBeVisible();
  await expect.poll(() => top('#faq')).toBeGreaterThanOrEqual(0);
  await expect.poll(() => top('#faq')).toBeLessThan(120);
  await expect(frame.locator('[data-testid="about-nav-link"][data-section="faq"]')).toHaveAttribute('aria-current', 'location');
});
