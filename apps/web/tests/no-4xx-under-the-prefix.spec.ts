/**
 * EVERY ROUTE, UNDER THE PREFIX, WITH THE NETWORK LISTENED TO.
 *
 * ── WHY THIS INSTEAD OF A TEST PER LINK ──
 *
 * `basePath` fixes `<Link>`, the router, `redirect()` and `/_next/*`. It does
 * not touch a raw string, so the things that break are a `fetch('/api/…')`, an
 * `<a href="/…">`, an `<img src="/…">` — scattered across seventy call sites in
 * seventeen components. Asserting each one individually is a test per site,
 * written by the same person who just forgot one.
 *
 * So this asserts the CLASS: drive every route, watch every response, and fail
 * on any 4xx or 5xx. A missing prefix cannot produce anything else — it becomes
 * a request to a path that does not exist, and the sweep sees it whatever kind
 * of reference produced it.
 *
 * ── AND IT PROVES IT OBSERVED SOMETHING ──
 *
 * "Zero failures" is trivially true of a sweep that made no requests, and a
 * broken prefix is exactly the condition under which a page loads nothing. So
 * the assertions are two-sided: a floor on successful same-origin responses,
 * and a specific requirement that `/costumeai/_next/*` assets were among them.
 * The test passes loudest when it is broken, unless it is made to say what it
 * saw.
 *
 * ── SCOPE: SAME-ORIGIN ONLY, AND WHY ──
 *
 * Only responses from this suite's own web origin are judged. Two other origins
 * appear in a normal run and neither is this test's business:
 *
 *   fonts.googleapis.com / fonts.gstatic.com   `layout.tsx` preconnects
 *   the MinIO endpoint                         presigned PUTs from the browser
 *
 * A presigned URL is absolute, so `withBasePath` leaves it alone by
 * construction — it cannot be broken by a prefix mistake, and judging it here
 * would mean a flaky storage container turns this into a red that has nothing
 * to do with paths. That is how a guard ends up weakened later with a blanket
 * exclusion, which is worse than scoping it correctly now.
 */
import { expect, test } from '@playwright/test';

import { at, BASE_PATH, seedOrg, useSession, expectBreakdown, fixturePath } from './fixtures';
import { WEB_ORIGIN } from './ports';

/**
 * THE ONE DESIGNED 404, EXEMPTED BY NAME.
 *
 * `GET /api/dev-login` answers 404 — not 403 — when the shim is disabled, on
 * purpose: "an endpoint that says forbidden confirms it exists, and a route
 * that does not exist in production should not be discoverable from
 * production". `DevBanner` probes it on every mount, and this suite's web
 * server runs without `DEV_LOGIN`, so the probe 404s on every page.
 *
 * That is correct behaviour reaching a correctly-prefixed URL, which is the
 * opposite of what this file exists to catch. It is exempted as ONE EXACT
 * PATH rather than as a pattern: `/api/*` or `404s are fine` would swallow the
 * whole class this test is for, and that is precisely how a guard gets
 * weakened by somebody in a hurry.
 */
const DESIGNED_404 = `${BASE_PATH}/api/dev-login`;

interface Seen {
  url: string;
  status: number;
}

/**
 * Every route the app serves, as a signed-in user sees them.
 *
 * Dynamic segments are filled from what the fixture actually created rather
 * than invented, because a fabricated id produces a legitimate 404 and this
 * test cannot tell that apart from a missing prefix.
 */
const STATIC_ROUTES = [
  '/',
  '/scene',
  '/costume',
  '/characters',
  '/cast',
  '/summary',
  '/history',
  '/projects',
  '/embroidery',
  '/measurements',
  '/measurements/specs',
  '/breakdown/print',
  '/breakdown/print/character',
];

test.describe('nothing 404s under the path prefix', () => {
  test('every route, and every request each one makes', async ({ page, context }) => {
    const org = await seedOrg('basepath-sweep');
    await useSession(context, org);

    const seen: Seen[] = [];
    page.on('response', (r) => { seen.push({ url: r.url(), status: r.status() }); });

    /*
     * A SCRIPT FIRST. Most routes render an empty state with no script and
     * would therefore make almost no requests — the sweep would pass having
     * exercised the emptiest version of every page.
     */
    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 20_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    for (const route of STATIC_ROUTES) {
      await page.goto(at(route));
      /*
       * A SETTLING AID, NOT AN ASSERTION — hence the swallowed timeout.
       *
       * Without it the sweep judges a page that has not finished asking for
       * anything. With it un-caught, it becomes the thing that fails: the
       * first deliberate break produced a component retrying a 404, network
       * idle never arrived, and the run went red saying `waitForLoadState:
       * Timeout` — true, useless, and naming no URL. The finding has to come
       * from the response log, so a page that never settles is allowed through
       * to the assertions that can actually describe what went wrong.
       */
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    }

    const ours = seen.filter((r) => r.url.startsWith(WEB_ORIGIN));
    const failures = ours.filter((r) => r.status >= 400)
      .filter((r) => new URL(r.url).pathname !== DESIGNED_404);
    const ok = ours.filter((r) => r.status < 400);

    /*
     * NON-VACUITY, TWO WAYS. A sweep that requested nothing has no failures.
     */
    expect(
      ok.length,
      'the sweep observed almost no successful same-origin responses — it is not '
      + 'measuring the app, whatever the failure count says',
    ).toBeGreaterThan(40);

    expect(
      ok.some((r) => r.url.includes(`${WEB_ORIGIN}/costumeai/_next/`)),
      'no /costumeai/_next/* asset was served — basePath is not in effect, so a '
      + 'clean run here would prove nothing about the prefix',
    ).toBe(true);

    /*
     * AND THE EXEMPTION IS PROVED TO BE DOING SOMETHING. If the dev-login probe
     * ever stops 404ing, this exemption is dead code hiding a future real
     * failure, and that should be noticed here rather than inherited.
     */
    expect(
      ours.some((r) => new URL(r.url).pathname === DESIGNED_404 && r.status === 404),
      'the dev-login probe no longer 404s — the exemption above is now covering '
      + 'nothing, and should be removed rather than left as a blind spot',
    ).toBe(true);

    expect(
      failures.map((r) => `${r.status} ${r.url}`),
      'these same-origin requests failed; a missing basePath prefix on a fetch, '
      + 'an anchor or an asset is the usual cause',
    ).toEqual([]);
  });

  /*
   * ── THE TWO PLACES THE PREFIX IS WRITTEN MUST AGREE ──
   *
   * `next.config.mjs` is loaded by the Next CLI before TypeScript exists, so it
   * cannot import `lib/base-path.ts` and the string is duplicated. Two spellings
   * of one fact is a thing this repo has been bitten by more than once, so the
   * agreement is asserted rather than assumed: if somebody changes one, this
   * fails instead of the app serving assets nobody can reach.
   */
  test('the config and the helper spell the prefix the same way', async () => {
    const { readFile } = await import('node:fs/promises');
    const config = await readFile(new URL('../next.config.mjs', import.meta.url), 'utf8');
    const match = /basePath:\s*'([^']+)'/.exec(config);
    expect(match?.[1], 'next.config.mjs declares no basePath').toBeTruthy();
    expect(match?.[1]).toBe(BASE_PATH);
  });

  /*
   * THE ROOT IS NOT OURS. `styleit.in/` serves a separate placeholder that was
   * deployed on purpose, and `basePath` leaves it alone. Asserted so a later
   * change that starts claiming `/` is visible here rather than in production.
   */
  test('the app claims nothing outside its own prefix', async ({ page }) => {
    const response = await page.goto(`${WEB_ORIGIN}/scene`, { waitUntil: 'domcontentloaded' });
    expect(
      response?.status(),
      'an unprefixed route must NOT be served — the app lives under the prefix, '
      + 'and the root of the domain belongs to the placeholder',
    ).toBe(404);
  });
});
