/**
 * SIR'S FASHION LAW LIBRARY, THE REVIEWER'S SIDE: Consult us ▸ Design reviews in his CMS (0229).
 *
 * Seeded through the real API, as a designer does it: a picture uploaded, a dossier saved with a matter and that
 * picture, then sent once to the Styleit team and once to a lawyer. Asserted:
 *   - the Design reviews tab lists the Styleit request and never the lawyer's copy, and counts what is not yet reviewed;
 *   - the drawer reads the matter, the note and the dossier as sent, and its picture loads through the reviewer's proxy;
 *   - Download packet gives a PDF, Word a Word file;
 *   - Start review moves it to In review; Send reply with a blank box is refused in words, and a written reply moves it
 *     to Reviewed, shown with when, and no buttons;
 *   - the designer reads that reply. Through GET /api/fashion-law/state: the Saved tab is not built on this branch;
 *   - a team member without the Consult us section is refused by the API, and one with it is not;
 *   - neither read blanks the other: with one refused, the other is still drawn.
 *
 * Rows are found by their ids, never by where they are drawn.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { blankDossier, type AdminReview, type AdminReviewRead, type LawStateRead } from '../lib/fashion-law/contract';
import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const LIST = '/api/admin/cms/consult/law-reviews';

/* Starts with a letter no uuid has, so a search for it matches these rows and nobody's id. */
const tag = (): string => `q${Math.random().toString(36).slice(2, 7)}`;

async function platformAdmin(label: string): Promise<Seeded> {
  const admin = await seedOrg(label);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Review Admin' where id = ${admin.userId}::uuid`);
  return admin;
}

/** A team member with these sections of the CMS and no others (0209), added by `boss`. */
async function teamMember(label: string, sections: string[], boss: Seeded): Promise<Seeded> {
  const m = await seedOrg(label);
  await withOwner(async (sql) => {
    const [u] = await sql<{ email: string }[]>`
      update users set is_platform_admin = true, admin_role = 'team', email_verified_at = now()
      where id = ${m.userId}::uuid returning lower(email) as email`;
    await sql`insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
      values (${u?.email ?? ''}, 'Reviews', ${sections}, 'pending', ${['Mon', 'Tue']}, '10:00', '18:00', 'Office', 0, '1st',
        ${boss.userId}::uuid, ${boss.userId}::uuid)`;
  });
  return m;
}

/** A small JPEG drawn in the page: two bands of colour, 64 by 48. */
async function smallJpeg(page: Page): Promise<{ dataUrl: string; width: number; height: number }> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.fillStyle = '#7a1f3d';
    g.fillRect(0, 0, 64, 24);
    g.fillStyle = '#e8c872';
    g.fillRect(0, 24, 64, 24);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), width: 64, height: 48 };
  });
}

interface Sent {
  context: BrowserContext; styleit: string; lawyer: string; sha: string;
  name: string; studio: string; matter: string; title: string; note: string;
}

/** A designer in their own studio files a dossier with one picture and sends it to the Styleit team and to a lawyer. */
async function designerSends(browser: Browser, t: string): Promise<Sent> {
  const studio = `fl-review-studio-${t}`;
  const designer = await seedOrg(studio);
  const name = `Vesna ${t}`;
  await withOwner((sql) => sql`update users set display_name = ${name} where id = ${designer.userId}::uuid`);
  const context = await browser.newContext();
  await useSession(context, designer);
  const page = await context.newPage();
  const request = context.request;

  const up = await request.post('/api/fashion-law/images', { data: await smallJpeg(page) });
  expect(up.status(), await up.text()).toBe(201);
  const { sha } = (await up.json()) as { sha: string };
  const st = await request.get('/api/fashion-law/state');
  expect(st.status(), await st.text()).toBe(200);
  const read = (await st.json()) as LawStateRead;
  const matterId = read.dossier.matter.id;

  const matter = `Marigold kurta ${t}`;
  const title = `Block-print yoke ${t}`;
  const blank = blankDossier(matterId);
  const body = {
    ...blank, matter: { ...blank.matter, name: matter, notes: 'Hand-carved blocks, two colours.' }, title, applicant: name,
    views: [{ sha, w: 64, h: 48, label: 'Front', cap: 'Yoke detail' }],
  };
  const put = await request.put('/api/fashion-law/drafts/dossier', { data: { body, basedOn: read.versions.dossier } });
  expect(put.status(), await put.text()).toBe(200);

  const note = `Please confirm the class and check novelty before the show ${t}.`;
  const a = await request.post('/api/fashion-law/reviews', { data: { recipient: 'styleit', note } });
  expect(a.status(), await a.text()).toBe(201);
  const b = await request.post('/api/fashion-law/reviews', { data: { recipient: 'lawyer', note: 'For my attorney.' } });
  expect(b.status(), await b.text()).toBe(201);
  const id = async (r: typeof a): Promise<string> => ((await r.json()) as { review: { id: string } }).review.id;
  await page.close();
  return { context, styleit: await id(a), lawyer: await id(b), sha, name, studio, matter, title, note };
}

async function cmsReady(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
}

test('a dossier sent to the Styleit team is read, packed, started and answered; a lawyer’s copy never lands here', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const t = tag();
  const sent = await designerSends(browser, t);
  try {
    await useSession(context, await platformAdmin(`fl-review-admin-${t}`));
    const list = async (): Promise<AdminReview[]> => {
      const r = await page.request.get(LIST);
      expect(r.status(), await r.text()).toBe(200);
      return ((await r.json()) as { reviews: AdminReview[] }).reviews;
    };
    const before = await list();
    expect(before.map((r) => r.id)).toContain(sent.styleit);
    expect(before.map((r) => r.id)).not.toContain(sent.lawyer);

    await page.goto('/admin/consult');
    await cmsReady(page);
    const tab = page.locator('[data-tab="reviews"]');
    // Its count is the requests not yet reviewed.
    await expect(tab.locator('em')).toHaveText(String(before.filter((r) => r.status !== 'reviewed').length));
    await expect(tab).toContainText('Design reviews');
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('cms-search-lr').pressSequentially(t);
    const row = page.locator(`[data-testid="cms-table-lr"] tr[data-row="${sent.styleit}"]`);
    await expect(row).toBeVisible();
    // The lawyer's copy carries the same matter and tag, so the search would find it if it were listed.
    await expect(page.locator(`[data-testid="cms-table-lr"] tr[data-row="${sent.lawyer}"]`)).toHaveCount(0);
    await expect(page.getByTestId('cms-count-lr')).toHaveText(/^1 of /);
    for (const text of ['LAW-', 'Styleit team', sent.name, sent.studio, sent.matter, sent.title, 'Sent']) await expect(row).toContainText(text);
    await expect(row.getByTestId('law-review-pictures')).toHaveText('1');
    // His filters, by the words shown.
    await page.getByTestId('cms-filter-lr-to').selectOption('Styleit team');
    await page.getByTestId('cms-filter-lr-status').selectOption('Sent');
    await expect(row).toBeVisible();
    await page.getByTestId('cms-filter-lr-status').selectOption('');

    await row.click();
    const drawer = page.getByTestId('law-review-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId('law-review-note')).toHaveText(sent.note);
    await expect(drawer).toContainText(sent.matter);
    await expect(drawer).toContainText(sent.studio);
    // The dossier as sent, in the library's own document.
    const dossier = drawer.getByTestId('law-review-dossier');
    await expect(dossier).toContainText('Design filing dossier');
    await expect(dossier.locator('[data-kv="Subject"]')).toContainText(sent.matter);
    await expect(dossier.locator('[data-kv="Design title"]')).toContainText(sent.title);
    const pic = dossier.locator(`[data-testid="law-review-picture"][data-sha="${sent.sha}"]`);
    await expect(pic).toHaveAttribute('alt', 'Front: Yoke detail');
    await pic.scrollIntoViewIfNeeded();
    // The picture loads through the reviewer's proxy: 64 pixels wide is the JPEG the designer sent.
    await expect.poll(() => pic.evaluate((e: HTMLImageElement) => (e.complete ? e.naturalWidth : 0))).toBe(64);

    const [pdf] = await Promise.all([page.waitForEvent('download'), drawer.getByTestId('law-review-pdf').click()]);
    expect(pdf.suggestedFilename()).toMatch(/^review-request-.*\.pdf$/);
    expect((await readFile(await pdf.path())).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(page.getByTestId('cms-toast').filter({ hasText: `Saved ${pdf.suggestedFilename()}` })).toBeVisible();
    const [word] = await Promise.all([page.waitForEvent('download'), drawer.getByTestId('law-review-docx').click()]);
    expect(word.suggestedFilename()).toMatch(/\.docx$/);
    expect((await readFile(await word.path())).subarray(0, 2).toString('latin1')).toBe('PK');

    // Start review: Sent → In review, and the drawer reopens as it now stands.
    await drawer.getByTestId('law-review-start').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Moved to In review.' })).toBeVisible();
    await expect(drawer.getByTestId('law-review-start')).toHaveCount(0);
    await expect(drawer.getByTestId('law-review-send')).toBeVisible();
    await expect(row).toContainText('In review');
    expect((await list()).find((r) => r.id === sent.styleit)?.status).toBe('in_review');

    // A blank reply is refused in words, and nothing moves.
    await drawer.getByTestId('law-review-send').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Write the reply the designer will read.' })).toBeVisible();
    expect((await list()).find((r) => r.id === sent.styleit)?.status).toBe('in_review');

    const reply = `Class 02 is right. File before the show, and keep the dated sketches ${t}.`;
    const box = drawer.getByTestId('law-review-reply');
    await box.pressSequentially(reply);
    await expect(box).toHaveValue(reply);
    await drawer.getByTestId('law-review-send').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Reviewed. The designer reads your reply under Saved.' })).toBeVisible();
    await expect(drawer.getByTestId('law-review-replied')).toHaveText(reply);
    await expect(drawer.getByTestId('law-review-replied-at')).toHaveText(/^Replied \d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/);
    await expect(drawer.getByTestId('law-review-send')).toHaveCount(0);
    await expect(drawer.getByTestId('law-review-start')).toHaveCount(0);
    await expect(drawer.getByTestId('law-review-reply')).toHaveCount(0);
    await expect(row).toContainText('Reviewed');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    // Now Reviewed, it is under that filter. (His filters offer only the words some row has, so "Sent" may be gone.)
    await page.getByTestId('cms-filter-lr-status').selectOption('Reviewed');
    await expect(row).toBeVisible();
    await page.getByTestId('cms-filter-lr-status').selectOption('');

    // The tab counts what is still to answer, which is now fewer than every request.
    const after = await list();
    const open = after.filter((r) => r.status !== 'reviewed').length;
    expect(open).toBeLessThan(after.length);
    await expect(tab.locator('em')).toHaveText(String(open));

    // The designer reads the reply (the Saved tab reads this state; it is not built on this branch).
    const st = await sent.context.request.get('/api/fashion-law/state');
    expect(st.status(), await st.text()).toBe(200);
    const reviews = ((await st.json()) as LawStateRead).reviews;
    const mine = reviews.find((r) => r.id === sent.styleit);
    expect(mine).toMatchObject({ status: 'reviewed', reply });
    expect(mine?.repliedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(reviews.find((r) => r.id === sent.lawyer)).toMatchObject({ status: 'downloaded', reply: null });
  } finally {
    await sent.context.close();
  }
});

test('a team member without the Consult us section cannot read Design reviews; one with it can', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const t = tag();
  const sent = await designerSends(browser, t);
  try {
    const boss = await platformAdmin(`fl-review-boss-${t}`);
    const without = await teamMember(`fl-review-orders-${t}`, ['orders'], boss);
    const withConsult = await teamMember(`fl-review-consult-${t}`, ['consult'], boss);

    await useSession(context, without);
    for (const path of [LIST, `${LIST}/${sent.styleit}`]) {
      const r = await page.request.get(path);
      expect(r.status(), path).toBe(403);
      expect(((await r.json()) as { error?: string }).error, path).toBe('This section is not part of your access.');
    }
    const moved = await page.request.post(`${LIST}/${sent.styleit}/move`, { data: { status: 'in_review' } });
    expect(moved.status()).toBe(403);
    expect((await page.request.get(`/api/law-review-image/${sent.styleit}/${sent.sha}`)).status()).toBe(403);
    const [still] = await withOwner((sql) => sql<{ status: string }[]>`select status from law_reviews where id = ${sent.styleit}::uuid`);
    expect(still?.status).toBe('sent');

    // The refusal is about the section: a member who has Consult us reads the list, the request and its picture.
    await context.clearCookies();
    await useSession(context, withConsult);
    const r = await page.request.get(LIST);
    expect(r.status(), await r.text()).toBe(200);
    expect(((await r.json()) as { reviews: AdminReview[] }).reviews.map((x) => x.id)).toContain(sent.styleit);
    const one = await page.request.get(`${LIST}/${sent.styleit}`);
    expect(one.status(), await one.text()).toBe(200);
    expect(((await one.json()) as { review: AdminReviewRead }).review.dossier.matter.name).toBe(sent.matter);
    const img = await page.request.get(`/api/law-review-image/${sent.styleit}/${sent.sha}`);
    expect(img.status()).toBe(200);
    expect(img.headers()['content-type']).toBe('image/jpeg');
  } finally {
    await sent.context.close();
  }
});

test('neither read blanks the other: with one refused, the other is still drawn', async ({ page, context }) => {
  test.setTimeout(90_000);
  await useSession(context, await platformAdmin(`fl-review-split-${tag()}`));

  // The reviews refused: his requests are drawn, and the tab says the refusal with no count.
  await page.route('**/api/admin/cms/consult/law-reviews', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Design reviews could not be read (test).' }) }));
  await page.goto('/admin/consult');
  await cmsReady(page);
  await expect(page.getByTestId('cms-table-cs')).toBeVisible();
  const tab = page.locator('[data-tab="reviews"]');
  await tab.click();
  await expect(page.getByTestId('law-reviews-refused')).toHaveText('Design reviews could not be read (test).');
  await expect(tab.locator('em')).toHaveCount(0);
  await expect(tab).toHaveText('Design reviews');
  await page.locator('[data-tab="all"]').click();
  await expect(page.getByTestId('cms-table-cs')).toBeVisible();
  await page.unrouteAll();

  // His requests refused: his refusal is said, and the reviews are drawn alone under it.
  await page.route('**/api/admin/cms/consult', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Consult us could not be read (test).' }) }));
  await page.goto('/admin/consult');
  await cmsReady(page);
  await expect(page.getByTestId('cms-refused')).toHaveText('Consult us could not be read (test).');
  const alone = page.getByTestId('law-reviews-alone');
  await expect(alone.getByTestId('cms-table-lr')).toBeVisible();
  await expect(alone.locator('[data-tab="reviews"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('cms-table-cs')).toHaveCount(0);
});
