/**
 * THE VISUAL TOUR (Update 5, Prompt 17.7): every signed-in route, screenshotted
 * at 1440px and at 390px into `test-results/visual-tour/` — never committed —
 * for a person to look at. It asserts nothing about pixels. It asserts that
 * every route renders (its h1), throws nothing, logs no console error, and
 * does not scroll sideways.
 *
 * THE ROUTES ARE REACHABILITY'S, READ FROM ITS FILE. `reachability.spec.ts`
 * lists every data screen in `SIGNED_OUT_OFFERS_FORM`; this reads that array
 * out of the file's text rather than keeping a second copy that would drift
 * the first time a page is added there and not here. (A spec cannot import
 * another spec without registering its tests twice.)
 *
 * A fresh org: no data, so each page shows its empty states — which are what
 * 17.6 restyled, and what a new studio sees first.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../test-results/visual-tour');

function reachabilityRoutes(): string[] {
  const text = readFileSync(path.join(HERE, 'reachability.spec.ts'), 'utf8');
  const start = text.indexOf('const SIGNED_OUT_OFFERS_FORM = [');
  const end = text.indexOf('];', start);
  expect(start, 'SIGNED_OUT_OFFERS_FORM is not in reachability.spec.ts any more').toBeGreaterThan(-1);
  return [...text.slice(start, end).matchAll(/'(\/[^']*)'/g)].map((m) => m[1] ?? '').filter((r) => r !== '');
}

const ROUTES = reachabilityRoutes();

/**
 * DESIGNED ANSWERS, NOT FAILURES — each named with its reason, so that any
 * other failed load still fails the tour (the first run found exactly these
 * two, beside a missing favicon that is now fixed):
 *
 *   GET /api/dev-login → 404   DevBanner asks on every page whether the
 *                              development sign-in is live; a production build
 *                              answers that it is not (lib/dev-login.ts).
 *   /api/admin/* → 403         the platform console refuses an account that is
 *                              not a platform admin; the tour's fresh org is
 *                              not one, and the page says so.
 *
 * How many were let through is printed, so a run says what it did not count.
 */
const DESIGNED: readonly ((status: number, path: string) => boolean)[] = [
  (status, path) => status === 404 && path === '/api/dev-login',
  (status, path) => status === 403 && path.startsWith('/api/admin/'),
];

async function tour(page: Page, width: number): Promise<string[]> {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
  const problems: string[] = [];
  let current = '';
  page.on('pageerror', (e) => problems.push(`${current} @${width}: threw ${e.message}`));
  /*
   * A failed load is reported by its address, not by the browser's console
   * line, which names no address ("Failed to load resource: … 404") and so
   * says nothing anybody could fix. Every other console error is reported as
   * it was logged.
   */
  let designed = 0;
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const where = new URL(r.url()).pathname;
    if (DESIGNED.some((d) => d(r.status(), where))) { designed += 1; return; }
    problems.push(`${current} @${width}: ${r.status()} ${where}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error' || m.text().startsWith('Failed to load resource')) return;
    problems.push(`${current} @${width}: console error ${m.text().slice(0, 200)}`);
  });
  mkdirSync(path.join(OUT, String(width)), { recursive: true });
  for (const route of ROUTES) {
    current = route;
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 }).first(), route).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => { /* a page that keeps a stream open still gets its picture */ });
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (sideways > 0) problems.push(`${route} @${width}: scrolls sideways by ${sideways}px`);
    await page.screenshot({ path: path.join(OUT, String(width), `${route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '_') || 'root'}.png`), fullPage: true });
  }
  // Said, not hidden: the designed answers this run did not count as failures.
  console.log(`visual tour @${width}: ${ROUTES.length} routes, ${designed} designed 4xx answers let through (dev-login probe, admin refusals)`);
  return problems;
}

test.describe('the visual tour', () => {
  test('lists the routes it walks', () => {
    // Non-vacuity: reachability's list is long; an empty parse would tour nothing and pass.
    expect(ROUTES.length).toBeGreaterThan(60);
    expect(ROUTES).toContain('/designer');
  });

  for (const width of [1440, 390] as const) {
    test(`every signed-in route at ${width}px renders, logs no error and does not scroll sideways`, async ({ page, context }) => {
      test.setTimeout(900_000);
      const org = await seedOrg(`visual-tour-${width}`);
      await useSession(context, org);
      expect(await tour(page, width)).toEqual([]);
    });
  }
});
