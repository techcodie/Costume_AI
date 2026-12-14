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
import { textKey } from '../lib/site-words';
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
