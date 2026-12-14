/**
 * SIR'S PAGE DESIGNER (14 December, 0217) — a page built from blocks in the
 * CMS is what the site draws at its address, to nobody signed in.
 *
 * Asserted where a user reads it:
 *   - blocks added from his palette land after the selected one, and Undo and
 *     Redo take a move back and forth;
 *   - typed words (more than one character, the repo rule for text fields) are on the canvas as
 *     they are typed;
 *   - Tablet and Mobile draw the page at 768 and 375 px, and the page lays
 *     itself out by that width (three features across become two, then one);
 *   - the blocks that need a service the site does not have are shown and
 *     cannot be added;
 *   - Publish puts the page, its look and its search description on the site,
 *     signed out; a quote nobody gave is not drawn; a grid of real designs asks
 *     a visitor to sign in, and shows a signed-in member the design chosen;
 *   - Save draft takes it off the site again.
 *
 * Blocks are found by their kind (each kind is on the page once here) and the
 * design by its id, never by place.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const RED = 'rgb(170, 0, 0)';

const kinds = (page: Page): Promise<string[]> =>
  page.getByTestId('pd-canvas').locator('[data-testid="pd-block"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind') ?? ''));
const tracks = (grid: Locator): Promise<number> => grid.evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').filter(Boolean).length);

test('a page designed from blocks is on the site as designed, at every screen size, and leaves it as a draft', async ({ page, context, browser }) => {
  const a = await seedOrg('cms-pdesign');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${a.userId}::uuid`; });
  const tag = randomUUID().slice(0, 8);
  const slug = `designed-${tag}`;
  const heading = `Costume notes for VESNA ${tag}`;
  const sentence = 'Every fitting starts with the shoes worn on set.';
  const design = `Pleat study ${tag}`;
  const [made] = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_pages (title, slug, status, blocks, author_id, updated_by)
    values (${`Fitting notes ${tag}`}, ${slug}, 'draft', '[]'::jsonb, ${a.userId}::uuid, ${a.userId}::uuid) returning id`);
  const [ds] = await withOwner(async (sql) => sql<{ id: string }[]>`
    insert into cms_designs (title, category, price_rupees, status, created_by) values (${design}, 'Style board', 0, 'Published', ${a.userId}::uuid) returning id`);
  const id = made?.id ?? '';
  const dsId = ds?.id ?? '';
  await useSession(context, a);
  const anon = await browser.newContext();
  const member = await browser.newContext();
  try {
    await page.goto(`/admin/pdesign?page=${id}`);
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(page.getByTestId('pd-canvas')).toContainText('This page is empty.');
    await expect(page.getByTestId('pd-soon-globe')).toBeDisabled();
    await expect(page.getByTestId('pd-soon-pricing')).toBeDisabled();

    // Each block lands after the one selected, and is selected.
    for (const k of ['hero', 'text', 'button', 'features', 'quotes', 'records']) await page.getByTestId(`pd-add-${k}`).click();
    await expect(page.getByTestId('pd-canvas').locator('[data-testid="pd-block"]')).toHaveCount(6);
    expect(await kinds(page)).toEqual(['hero', 'text', 'button', 'features', 'quotes', 'records']);
    await expect(page.getByTestId('pd-unsaved')).toBeVisible();

    const block = (k: string): Locator => page.getByTestId('pd-canvas').locator(`[data-testid="pd-block"][data-kind="${k}"]`);
    const props = page.getByTestId('pd-props');

    await block('hero').click();
    await expect(block('hero')).toHaveAttribute('data-sel', 'true');
    await props.getByTestId('pdf-title').fill('');
    await props.getByTestId('pdf-title').pressSequentially(heading);
    await expect(block('hero')).toContainText(heading);

    await block('text').click();
    const body = props.getByTestId('pdf-body');
    await body.fill('');
    await body.pressSequentially(sentence);
    await expect(block('text')).toContainText(sentence);

    await block('button').click();
    await props.getByTestId('pdf-label').fill('');
    await props.getByTestId('pdf-label').pressSequentially('Read the fitting notes');
    await expect(block('button')).toContainText('Read the fitting notes');

    await block('records').click();
    await props.getByTestId('pdf-h').pressSequentially('From the library');
    await props.getByTestId(`pd-rec-${dsId}`).check();
    await expect(block('records').locator(`[data-testid="design-card"][data-design="${dsId}"]`)).toHaveCount(1);

    // A move, undone and redone.
    await block('text').click();
    await props.getByTestId('pd-up').click();
    expect(await kinds(page)).toEqual(['text', 'hero', 'button', 'features', 'quotes', 'records']);
    await page.getByTestId('pd-undo').click();
    await expect.poll(() => kinds(page)).toEqual(['hero', 'text', 'button', 'features', 'quotes', 'records']);
    await page.getByTestId('pd-redo').click();
    await expect.poll(() => kinds(page)).toEqual(['text', 'hero', 'button', 'features', 'quotes', 'records']);
    await page.getByTestId('pd-undo').click();
    await expect.poll(() => kinds(page)).toEqual(['hero', 'text', 'button', 'features', 'quotes', 'records']);
    await expect(block('hero')).toContainText(heading);

    // His three screens, at their real widths; the page lays itself out by its own width.
    const canvas = page.getByTestId('pd-canvas');
    const grid = block('features').locator('.cms-pg-grid');
    await page.getByTestId('pd-dev-t').click();
    await expect(page.getByTestId('pd-frame')).toHaveAttribute('data-dev', 't');
    await expect(page.getByTestId('pd-size')).toHaveText('Tablet · 768 px');
    await expect.poll(() => canvas.evaluate((e) => e.clientWidth)).toBe(768);
    await expect.poll(() => tracks(grid)).toBe(2);
    await page.getByTestId('pd-dev-m').click();
    await expect(page.getByTestId('pd-size')).toHaveText('Mobile · 375 px');
    await expect.poll(() => canvas.evaluate((e) => e.clientWidth)).toBe(375);
    await expect.poll(() => tracks(grid)).toBe(1);
    await page.getByTestId('pd-dev-d').click();
    await expect(page.getByTestId('pd-size')).toHaveText('Desktop · full width');

    // His Page tab: the search description and the look.
    await page.getByTestId('pd-tab-page').click();
    await page.getByTestId('pd-page-desc').pressSequentially('What to bring to a fitting.');
    await page.getByTestId('pd-accent').fill('#aa0000');
    // On the canvas a button is drawn, not followed: it is the site's button without its link.
    await expect(block('button').locator('.cms-pv-btn')).toHaveCSS('background-color', RED);

    await page.getByTestId('pd-publish').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Published. Live on the site' })).toHaveCount(1);
    await expect(page.getByTestId('pd-status')).toHaveText('Published');
    await expect(page.getByTestId('pd-unsaved')).toHaveCount(0);
    const saved = await withOwner(async (sql) => sql<{ status: string; theme: unknown; description: string | null; n: number }[]>`
      select status, theme, description, jsonb_array_length(blocks) as n from cms_pages where id = ${id}::uuid`);
    expect(saved).toEqual([{ status: 'published', theme: { accent: '#aa0000' }, description: 'What to bring to a fitting.', n: 6 }]);

    const visitor = await anon.newPage();
    expect((await visitor.goto(`/p/${slug}`))?.status()).toBe(200);
    const site = visitor.locator(`[data-testid="cms-page"][data-page="${slug}"]`);
    await expect(site.locator('[data-block="hero"]')).toContainText(heading);
    await expect(site.locator('[data-block="text"]')).toContainText(sentence);
    await expect(site.locator('[data-block="button"]').getByTestId('cms-page-button')).toHaveCSS('background-color', RED);
    await expect(site.locator('[data-block="features"] .cms-pg-ft')).toHaveCount(3);
    await expect(site.locator('[data-block="quotes"]'), 'a quote nobody gave is not drawn').toHaveCount(0);
    await expect(site.locator('[data-block="records"]').getByTestId('cms-records-sign-in')).toHaveCount(1);
    await expect(visitor.locator('meta[name="description"]')).toHaveAttribute('content', 'What to bring to a fitting.');

    await useSession(member, await seedOrg('cms-pdesign-member'));
    const mp = await member.newPage();
    await mp.goto(`/p/${slug}`);
    await expect(mp.locator('[data-block="records"]').locator(`[data-testid="design-card"][data-design="${dsId}"]`)).toHaveCount(1);
    await expect(mp.locator('[data-block="records"]').locator('[data-testid="design-card"]')).toHaveCount(1);

    await page.getByTestId('pd-draft').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved as draft' })).toHaveCount(1);
    await expect(page.getByTestId('pd-status')).toHaveText('Draft');
    expect((await visitor.goto(`/p/${slug}`))?.status(), 'a draft is not public').toBe(404);
  } finally {
    await anon.close();
    await member.close();
    await withOwner(async (sql) => {
      await sql`delete from cms_pages where id = ${id}::uuid`;
      await sql`delete from cms_designs where id = ${dsId}::uuid`;
    });
  }
});
