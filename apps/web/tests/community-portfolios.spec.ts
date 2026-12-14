/**
 * THE COMMUNITY AS THE TEACHER DREW IT (27 November 2026, 0143), walked by two studios.
 *
 * A freelancer's own account writes its portfolio, adds a work and publishes
 * it; another studio finds it among the cards, opens it in the sheet (desktop,
 * phone, both), opens a picture large, and sends a hire request; the
 * freelancer accepts it; the studio reviews, and the card then carries that
 * rating and its count. Nothing else's portfolio is touched: published
 * portfolios are seen by every studio in this suite's database, so ours is
 * found by its identity (`data-portfolio`), never by position or by name.
 */
import { randomInt } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { png } from './moodboard-helpers';

// A PNG of this run's own, generated here rather than committed. Its own because the portal refuses a picture that has
// been on any mood board (0227), and other specs put their fixed pictures on mood boards in the same database.
const PNG = png(3, 2, [randomInt(256), randomInt(256), randomInt(256)]);

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function person(browser: Browser, label: string, persona: 'freelancer' | 'designer'): Promise<{ org: Seeded; context: BrowserContext; page: Page }> {
  const org = await seedOrg(label);
  await withSql((sql) => sql`update users set persona = ${persona} where id = ${org.userId}::uuid`);
  const context = await browser.newContext();
  await useSession(context, org);
  return { org, context, page: await context.newPage() };
}

async function openCommunity(page: Page): Promise<void> {
  await page.goto('/graphic-designers');
  await pageReady(page);
  await expect(page.getByTestId('cm-studio')).toHaveAttribute('data-hydrated', 'true');
}

test('a freelancer publishes; a studio finds, opens, hires; the freelancer accepts; the studio reviews', async ({ browser }) => {
  test.setTimeout(180_000);
  const free = await person(browser, 'cm-free', 'freelancer');
  const studio = await person(browser, 'cm-studio', 'designer');
  try {
    const f = free.page;
    await openCommunity(f);
    // Its own page (the top menu's Community), not one tab of his four-page file.
    await expect(f.getByTestId('mtm-mods')).toHaveCount(0);
    await expect(f.getByTestId('cm-own')).toHaveAttribute('data-state', 'none');
    await f.getByTestId('cm-own-edit').click();
    const editor = f.getByTestId('cm-editor');
    // One key at a time: a field that lost focus after the first key would hold "V".
    await editor.getByTestId('cm-ed-name').pressSequentially('Vesna Petrovic');
    await expect(editor.getByTestId('cm-ed-name')).toHaveValue('Vesna Petrovic');
    await editor.getByTestId('cm-ed-role').fill('Master Tailor');
    await editor.getByTestId('cm-ed-category').selectOption('tailoring');
    await editor.getByTestId('cm-ed-city').fill('Mumbai, IN');
    await editor.getByTestId('cm-ed-caption').fill('Hand-padded jackets, cut to the actor.');
    await editor.getByTestId('cm-ed-rateText').fill('₹6,500');
    await editor.getByTestId('cm-ed-ratePer').fill('/ garment');
    await editor.getByTestId('cm-ed-skills-add').click();
    // A row keyed by its own words would remount on every key; this one keeps its identity.
    await editor.getByTestId('cm-ed-skills').getByLabel('Skill', { exact: true }).pressSequentially('Drafting');
    await expect(editor.getByTestId('cm-ed-skills').getByLabel('Skill', { exact: true })).toHaveValue('Drafting');
    await editor.getByTestId('cm-ed-save').click();
    await expect(f.getByTestId('cm-own')).toHaveAttribute('data-state', 'draft');
    await editor.getByTestId('cm-ed-work-title').fill('Single breasted, hand padded');
    await editor.getByTestId('cm-ed-work-file').setInputFiles({ name: 'jacket.png', mimeType: 'image/png', buffer: PNG });
    await expect(editor.getByTestId('cm-ed-works').locator('li')).toHaveCount(1);
    await f.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await f.getByTestId('cm-own-publish').click();
    await expect(f.getByTestId('cm-own')).toHaveAttribute('data-state', 'published');

    const [pub] = await withSql((sql) => sql<{ id: string }[]>`select id from public_portfolios where user_id = ${free.org.userId}::uuid`);
    const publicId = pub?.id ?? '';
    expect(publicId).not.toBe('');

    const s = studio.page;
    await openCommunity(s);
    await expect(s.getByTestId('cm-own')).toHaveCount(0);
    const card = s.locator(`[data-testid="cm-card"][data-portfolio="${publicId}"]`);
    await expect(card).toContainText('Vesna Petrovic');
    await expect(card.getByTestId('cm-reviews')).toHaveText('No reviews yet');
    await expect(card.getByTestId('cm-sample')).toHaveCount(0);
    // No phone shown: WhatsApp and a call are offered only for a number the freelancer chose to show.
    await expect(card.getByTestId('cm-wa')).toHaveCount(0);
    await s.locator('[data-testid="cm-pill"][data-cat="illustration"]').click();
    await expect(card).toHaveCount(0);
    await s.locator('[data-testid="cm-pill"][data-cat="tailoring"]').click();
    await expect(card).toHaveCount(1);

    await card.getByTestId('cm-save').click();
    await expect(card.getByTestId('cm-save')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => withSql((sql) => sql<{ n: number }[]>`select count(*)::int as n from portfolio_saves where user_id = ${studio.org.userId}::uuid`).then((r) => r[0]?.n)).toBe(1);

    await card.getByTestId('cm-view').click();
    const sheet = s.getByTestId('cm-sheet');
    await expect(sheet).toHaveAttribute('data-portfolio', publicId);
    await expect(sheet.getByTestId('cm-resume')).toHaveCount(2);
    await sheet.locator('[data-testid="cm-view-mode"][data-v="mobile"]').click();
    await expect(sheet.getByTestId('cm-resume')).toHaveCount(1);
    // One resume (the phone) and one work: the picture is the only one there.
    await sheet.getByTestId('cm-work').click();
    await expect(s.getByTestId('cm-zoom')).toContainText('Single breasted, hand padded');
    await s.keyboard.press('Escape');
    await expect(s.getByTestId('cm-zoom')).toHaveCount(0);
    await expect(sheet).toHaveCount(1);

    await sheet.getByTestId('cm-hire').click();
    const modal = s.getByTestId('cm-hire-modal');
    await modal.getByTestId('cm-hire-send').click();
    await expect(modal).toContainText('Please add the production name.');
    await modal.getByTestId('cm-hire-production').fill('A period feature');
    await modal.getByTestId('cm-hire-message').fill('Twelve uniforms, aged.');
    await modal.getByTestId('cm-hire-send').click();
    await expect(modal).toHaveCount(0);
    const [req] = await withSql((sql) => sql<{ id: string; production: string; message: string }[]>`
      select id, production, message from portfolio_requests where requester_org_id = ${studio.org.orgId}::uuid`);
    expect([req?.production, req?.message]).toEqual(['A period feature', 'Twelve uniforms, aged.']);

    await f.reload();
    await expect(f.getByTestId('cm-studio')).toHaveAttribute('data-hydrated', 'true');
    const row = f.locator(`[data-testid="cm-request"][data-request="${req?.id ?? ''}"]`);
    await expect(row).toHaveAttribute('data-status', 'new');
    await row.getByTestId('cm-request-accept').click();
    await expect(row).toHaveAttribute('data-status', 'accepted');

    await s.reload();
    await expect(s.getByTestId('cm-studio')).toHaveAttribute('data-hydrated', 'true');
    await s.locator(`[data-testid="cm-card"][data-portfolio="${publicId}"]`).getByTestId('cm-view').click();
    await s.getByTestId('cm-sheet').locator('[data-testid="cm-view-mode"][data-v="desktop"]').click();
    await s.getByTestId('cm-sheet').getByTestId('cm-review-open').click();
    await s.getByTestId('cm-review-modal').locator('[data-testid="cm-review-star"][data-n="4"]').click();
    await s.getByTestId('cm-review-send').click();
    await expect(s.getByTestId('cm-review-modal')).toHaveCount(0);
    await s.keyboard.press('Escape');
    const reviewed = s.locator(`[data-testid="cm-card"][data-portfolio="${publicId}"]`);
    await expect(reviewed.getByTestId('cm-reviews')).toHaveText('1 review');
    await expect(reviewed.getByTestId('cm-rating')).toHaveText('4.0');
  } finally {
    await free.context.close();
    await studio.context.close();
  }
});

test('at 320px the Community and an open portfolio scroll nothing sideways', async ({ page, context }) => {
  const org = await seedOrg('cm-320');
  await withSql((sql) => sql`update users set persona = 'freelancer' where id = ${org.userId}::uuid`);
  await useSession(context, org);
  await page.setViewportSize({ width: 320, height: 800 });
  await openCommunity(page);
  await expect(page.getByTestId('cm-own')).toBeVisible();
  const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow(), 'the Community').toBeLessThanOrEqual(0);
  await page.getByTestId('cm-own-edit').click();
  await expect(page.getByTestId('cm-editor')).toBeVisible();
  expect(await overflow(), 'the portfolio editor').toBeLessThanOrEqual(0);
});
