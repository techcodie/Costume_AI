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
    insert into cms_pages (title, slug, status, blocks) values (${title}, ${slug}, 'draft', ${JSON.stringify(blocks)}::jsonb) returning id`);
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
