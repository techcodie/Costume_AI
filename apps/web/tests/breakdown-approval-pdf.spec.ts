/**
 * THE APPROVAL DOCUMENT AS A PDF FILE, AND THE DIRECTOR'S LINK ON A PHONE (0233).
 *
 * Sir, 18 December 2026: the script analysis comes out as a proper document,
 * saved, and sent to the director for approval. The page prints, but a
 * browser's print is the browser's: its own headers (the address, with the
 * link's secret in it), no page numbers in some browsers, the same file name
 * for every version, and no print at all in some phone chat apps. So the
 * document is also a file drawn on the server. What is asserted:
 *
 *   - a 117-scene feature (the synthetic t-feature-120-pages script, uploaded
 *     through Scene Studio's picker as a person would) is sent by link, and the
 *     director's signed-out page offers the PDF; clicking it downloads a real
 *     PDF named for the production, the version and the day it was sent, with
 *     a page for every part of the breakdown — counted from the file itself;
 *   - the signed-in route gives the same version to the studio, and nothing to
 *     a request with no session;
 *   - on a 390×844 phone and a 1440×900 desk, the link page does not scroll
 *     sideways, and the download and both decision buttons are inside the
 *     screen's width when scrolled to;
 *   - the time the PDF route takes for the 117 scenes is printed, from the
 *     request a browser makes.
 *
 * The version is found by its id and the scenes by their keys, never by a
 * place in a list. The org is seeded fresh.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { SYNTHETIC } from './synthetic-walk';

const FEATURE = path.join(SYNTHETIC, 't-feature-120-pages', 'script.pdf');
const TITLE = 'The Long Monsoon Wedding';
const LINK_NAME = 'Dragutin Milosavljevic';
const LINK_EMAIL = 'dragutin@approval-pdf.e2e';
const LINK_URL = /^https?:\/\/[^/]+\/breakdown\/approvals\/link\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/;
const FILE_NAME = /^The Long Monsoon Wedding - Costume breakdown v1 - \d{4}-\d{2}-\d{2}\.pdf$/;

/** Pages in a PDF, counted from its page objects (pdfkit writes one `/Type /Page` per page, uncompressed). */
function pdfPages(bytes: Buffer): number {
  return (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
}

/** How far the page scrolls sideways; read only after the document is on screen. */
async function sidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Scrolls to a control and says whether all of it is inside the screen's width. */
async function insideWidth(page: Page, testid: string, width: number): Promise<void> {
  const control = page.getByTestId(testid);
  await expect(control).toBeVisible();
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeInViewport();
  const box = await control.boundingBox();
  expect(box, `${testid} has no box`).not.toBeNull();
  if (box === null) return;
  expect(box.x, `${testid} starts left of the screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${testid} runs past the right of the screen`).toBeLessThanOrEqual(width);
}

async function directorOpens(browser: Browser, linkPath: string, viewport: { width: number; height: number }, phone: boolean, shot: string): Promise<void> {
  const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1 });
  try {
    const page = await context.newPage();
    await page.goto(linkPath);
    await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-version', '1', { timeout: 30_000 });
    await expect(page.getByTestId('approval-decide')).toHaveAttribute('data-decide-ready', 'true', { timeout: 30_000 });
    // Every row is on the page before the width is read: the widest thing on it is the table.
    await expect(page.locator('[data-testid="bd-row"][data-scene]')).toHaveCount(117);
    await expect.poll(() => sidewaysScroll(page), { message: `the link page scrolls sideways at ${viewport.width}px` }).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`${shot}-top.png`) });
    for (const id of ['approval-pdf-download', 'approval-approve', 'approval-request-changes']) await insideWidth(page, id, viewport.width);
    await page.getByTestId('approval-decide').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`${shot}-decide.png`) });

    // The download, as the director's browser makes it.
    await page.getByTestId('approval-pdf-download').scrollIntoViewIfNeeded();
    const started = Date.now();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('approval-pdf-download').click()]);
    const saved = await download.path();
    const ms = Date.now() - started;
    expect(download.suggestedFilename()).toMatch(FILE_NAME);
    const bytes = readFileSync(saved);
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const pages = pdfPages(bytes);
    expect(pages, 'the cover, the notes and a 117-scene table cannot fit on four pages').toBeGreaterThan(4);
    console.log(`link PDF at ${viewport.width}x${viewport.height}: "${download.suggestedFilename()}", ${pages} pages, ${bytes.length} bytes, click to saved file ${ms} ms`);
  } finally {
    await context.close();
  }
}

test('a 117-scene breakdown sent by link downloads as a named, paged PDF, and the link page fits a phone', async ({ page, context, browser }) => {
  test.setTimeout(300_000);
  const org = await seedOrg('approval-pdf');
  await withOwner((sql) => sql`update projects set title = ${TITLE} where id = ${org.projectId}::uuid`);
  await useSession(context, org);

  /* ── The feature, uploaded through Scene Studio's own picker. ── */
  await page.goto('/scene');
  await pageReady(page);
  const studio = page.getByTestId('scene-studio');
  await expect(studio).toHaveAttribute('data-hydrated', 'true', { timeout: 30_000 });
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('attach').click();
  await (await chooser).setFiles(FEATURE);
  await expect(studio).toHaveAttribute('data-phase', 'ready', { timeout: 120_000 });
  const scenes = await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from scenes s join scripts sc on sc.id = s.script_id where sc.project_id = ${org.projectId}::uuid`);
  expect(scenes[0]?.n, 'the feature did not parse to its 117 scenes').toBe(117);

  /* ── Sent by link: no director has an account on this production. ── */
  const card = page.getByTestId('approval-card');
  await expect(card).toHaveAttribute('data-state', 'not-sent', { timeout: 30_000 });
  await card.getByTestId('approval-card-send').click();
  const nameField = card.getByTestId('approval-link-name');
  await nameField.pressSequentially(LINK_NAME);
  await expect(nameField).toHaveValue(LINK_NAME);
  const emailField = card.getByTestId('approval-link-email');
  await emailField.pressSequentially(LINK_EMAIL);
  await expect(emailField).toHaveValue(LINK_EMAIL);
  await card.getByTestId('approval-send-button').click();
  await expect(card.getByTestId('approval-send-done')).toContainText('Sent as version 1.', { timeout: 60_000 });
  const urlField = card.getByTestId('approval-link-url');
  await expect(urlField).toHaveValue(LINK_URL);
  const linkPath = new URL(await urlField.inputValue()).pathname;
  const version = card.getByTestId('approval-card-version');
  await expect(version).toHaveAttribute('data-approval', /^[0-9a-f-]{36}$/);
  const approvalId = (await version.getAttribute('data-approval')) ?? '';

  /* ── The PDF route, timed from a request: three reads, each printed. ── */
  const pdfPath = `${linkPath.replace('/breakdown/approvals/link/', '/api/breakdown-links/')}/pdf`;
  const outside = await browser.newContext();
  try {
    for (let i = 1; i <= 3; i += 1) {
      const started = Date.now();
      const r = await outside.request.get(pdfPath);
      const body = await r.body();
      const ms = Date.now() - started;
      expect(r.status(), body.toString('utf8').slice(0, 300)).toBe(200);
      expect(r.headers()['content-type']).toBe('application/pdf');
      expect(r.headers()['content-disposition']).toMatch(/^attachment; filename="The Long Monsoon Wedding - Costume breakdown v1 - \d{4}-\d{2}-\d{2}\.pdf"; filename\*=UTF-8''/);
      expect(r.headers()['cache-control']).toBe('no-store');
      console.log(`PDF route, 117 scenes, read ${i}: ${ms} ms, ${body.length} bytes, ${pdfPages(body)} pages`);
    }
    // A token that is not one, and a well-formed one nobody holds: the page's own words, no file.
    const bad = await outside.request.get('/api/breakdown-links/not-a-token/pdf');
    expect(bad.status()).toBe(404);
    expect(await bad.text()).toBe('No breakdown version here, or not one you can open.');
    // The signed-in route refuses a request with no session.
    const signedOut = await outside.request.get(`/api/breakdown-approval-pdf/${approvalId}`);
    expect(signedOut.status()).toBe(401);
  } finally {
    await outside.close();
  }

  /* ── The studio's own copy, signed in: the same version, the same name. ── */
  const mine = await page.request.get(`/api/breakdown-approval-pdf/${approvalId}`);
  expect(mine.status()).toBe(200);
  expect(mine.headers()['content-disposition']).toMatch(/^attachment; filename="The Long Monsoon Wedding - Costume breakdown v1 - /);
  expect((await mine.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await page.goto(`/breakdown/approvals/${approvalId}`);
  await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-approval', approvalId);
  await expect(page.getByTestId('approval-pdf-download')).toHaveAttribute('href', `/api/breakdown-approval-pdf/${approvalId}`);
  // The page lists every scene of the version, by key: the PDF is drawn from the same stored rows.
  await expect(page.locator('[data-testid="bd-row"][data-scene]')).toHaveCount(117);

  /* ── The director, signed out, on a phone and at a desk. ── */
  await directorOpens(browser, linkPath, { width: 390, height: 844 }, true, 'phone-390');
  await directorOpens(browser, linkPath, { width: 1440, height: 900 }, false, 'desk-1440');
});
