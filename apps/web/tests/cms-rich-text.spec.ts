/**
 * FORMATTED TEXT IN SIR'S PAGE EDITOR (components/cms/RichField.tsx,
 * lib/rich-text.ts, apps/api/src/cms/rich.ts) — formatting he sets in a
 * section's text reaches the live preview, the stored page and the published
 * page, each read where a person reads it.
 *
 * Typed one key at a time, more than one character: a field keyed by its own
 * content loses focus at the first keystroke, and a one-character test passes
 * against that. The page is the platform's, so it is deleted
 * whatever happens; the admin is a fresh org's, made one by SQL as
 * cms-site.spec.ts does.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  return org;
}

test('bold, a font and a link set in a section’s text show in the preview, are stored as formatting, and show on the published page', async ({ page, context, browser }) => {
  const a = await admin('cms-rich-text');
  await useSession(context, a);
  const tag = a.orgId.slice(0, 8);
  const title = `Fitting notes ${tag}`;
  const slug = `fitting-notes-${tag}`;
  const sentence = 'Measure twice, cut once';
  const blocks = [{ t: 'text', h: 'Before the fitting', body: 'Old words.' }];
  const made = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_pages (title, slug, status, blocks) values (${title}, ${slug}, 'draft', ${sql.json(blocks as never)}) returning id`);
  expect(made).toHaveLength(1);
  const id = made[0]?.id ?? '';
  const anon = await browser.newContext();
  try {
    await page.goto(`/admin/pages/${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const section = page.locator('[data-testid="pe-block"][data-kind="text"]');
    await expect(section).toHaveCount(1);
    const body = section.getByTestId('pe-text-body');
    await expect(body).toHaveText('Old words.');

    await body.fill('');
    await body.pressSequentially(sentence);
    const preview = page.getByTestId('pe-preview').locator('[data-block="text"]');
    // Plain words so far: drawn as before, one paragraph, no formatting document.
    await expect(preview.locator('p')).toHaveCount(1);
    await expect(preview.locator('p')).toHaveText(sentence);
    await expect(preview.locator('[data-rich]')).toHaveCount(0);

    // Select the last word, then make it bold and set it in Instrument Serif.
    for (let k = 0; k < 'once'.length; k += 1) await body.press('Shift+ArrowLeft');
    await section.getByTestId('rt-bold').click();
    await section.getByTestId('rt-font').selectOption('serif');
    await expect(preview.locator('[data-rich] p')).toHaveCount(1);
    await expect(preview.locator('[data-rich] p')).toHaveText(sentence);
    await expect(preview.locator('strong')).toHaveText('once');
    await expect(preview.locator('[data-font="serif"]')).toHaveText('once');

    // A link that is not an address is refused with a toast, and the form stays open for another.
    await section.getByTestId('rt-link').click();
    const form = page.getByTestId('cms-rt-link');
    await expect(form).toBeVisible();
    await form.locator('[data-fk="href"]').pressSequentially('javascript:alert(1)');
    await page.getByTestId('cms-form-save').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'A link is an address on this site (starting with /), or an http, mailto or # link.' })).toHaveCount(1);
    await expect(form).toBeVisible();
    await form.locator('[data-fk="href"]').fill('');
    await form.locator('[data-fk="href"]').pressSequentially('/consult');
    await page.getByTestId('cms-form-save').click();
    await expect(form).toHaveCount(0);
    await expect(preview.locator('[data-href="/consult"]')).toHaveText('once');

    await page.getByTestId('pe-publish').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: `${title} published` })).toHaveCount(1);
    await expect(page.getByTestId('pe-status')).toHaveText('Published');

    // Stored as words and formatting: the words derived by the API, the formatting as a document, no HTML.
    const stored = await withOwner(async (sql) => sql<{ body: string; rich: unknown }[]>`
      select b ->> 'body' as body, b -> 'bodyRich' as rich from cms_pages, jsonb_array_elements(blocks) b where id = ${id} and b ->> 't' = 'text'`);
    expect(stored).toEqual([{
      body: sentence,
      rich: [{ t: 'p', runs: [{ text: 'Measure twice, cut ' }, { text: 'once', b: true, font: 'serif', href: '/consult' }] }],
    }]);

    const visitor = await anon.newPage();
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(200);
    const shown = visitor.locator(`[data-testid="cms-page"][data-page="${slug}"] [data-block="text"]`);
    await expect(shown.locator('[data-rich] p')).toHaveCount(1);
    await expect(shown.locator('[data-rich] p')).toHaveText(sentence);
    await expect(shown.locator('strong')).toHaveText('once');
    await expect(shown.locator('[data-font="serif"]')).toHaveCSS('font-family', /Instrument Serif/);
    await expect(shown.locator('a[href="/consult"]')).toHaveText('once');
  } finally {
    await anon.close();
    await withOwner(async (sql) => { await sql`delete from cms_pages where id = ${id}::uuid`; });
  }
});

/*
 * A FONT PICKED STRAIGHT AFTER BOLD acts on the same words, however late the browser reports the selection.
 *
 * Bold rewrites the words it acts on, so the selection kept from before it points at words that have moved. The
 * field used to learn the new place only from the browser's `selectionchange` event, which arrives later; a font
 * picked before it arrived found "no words" and was refused. That is how the test above once failed, with the
 * toast "Select the words first, then pick a font." in its trace.
 *
 * Timing cannot prove a race gone, so this removes the timing: once the word is selected, `selectionchange` is never
 * delivered to the page again, so Bold's moved words are reported to nobody. Before the fix the font is refused
 * every time; after it, never.
 */
test('a font picked straight after bold goes on the same words, even if the browser never reports the selection again', async ({ page, context }) => {
  const a = await admin('cms-rich-text-race');
  await useSession(context, a);
  const tag = a.orgId.slice(0, 8);
  const blocks = [{ t: 'text', h: 'Before the fitting', body: 'Old words.' }];
  const made = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_pages (title, slug, status, blocks) values (${`Race notes ${tag}`}, ${`race-notes-${tag}`}, 'draft', ${sql.json(blocks as never)}) returning id`);
  expect(made).toHaveLength(1);
  const id = made[0]?.id ?? '';
  try {
    await page.goto(`/admin/pages/${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const section = page.locator('[data-testid="pe-block"][data-kind="text"]');
    await expect(section).toHaveCount(1);
    const body = section.getByTestId('pe-text-body');
    await expect(body).toHaveText('Old words.');
    await body.fill('');
    await body.pressSequentially('Measure twice, cut once');
    const preview = page.getByTestId('pe-preview').locator('[data-block="text"]');
    await expect(preview.locator('p')).toHaveText('Measure twice, cut once');

    for (let k = 0; k < 'once'.length; k += 1) await body.press('Shift+ArrowLeft');
    // Let the reports of that selection arrive (a frame, then a task), so the field holds the word; then stop every
    // later report. Nothing below waits between Bold and the font, as the failing run did not: 1 ms apart.
    await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { setTimeout(done, 0); }); }));
    await page.evaluate(() => { window.addEventListener('selectionchange', (e) => { e.stopImmediatePropagation(); }, true); });
    await section.getByTestId('rt-bold').click();
    await section.getByTestId('rt-font').selectOption('serif');
    // Bold acted on the selected word, and so did the font.
    await expect(preview.locator('strong')).toHaveText('once');
    await expect(preview.locator('[data-font="serif"]')).toHaveText('once');
    // A refusal is raised on the pick itself, so by now it would be on screen.
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Select the words first' })).toHaveCount(0);
  } finally {
    await withOwner(async (sql) => { await sql`delete from cms_pages where id = ${id}::uuid`; });
  }
});
