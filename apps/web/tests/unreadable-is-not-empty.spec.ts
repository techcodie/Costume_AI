/**
 * A LIST THAT COULD NOT BE READ IS NOT AN EMPTY LIST.
 *
 * ── THE DEFECT THIS PINS ──
 *
 * With Postgres stopped, `/scene` returned HTTP 200 and rendered
 * **"NO SCRIPT YET · Upload a script to build the breakdown"** while three
 * drafts existed. A page stating, as fact, that the user has no work.
 *
 * The cause was not the `catch` — that was correct all along. `apiFetch`
 * returns `ok: false` on a 500 WITHOUT throwing, and every read path treated
 * a non-ok response as "no rows". A refused connection throws; a database that
 * is down answers 500.
 *
 * ── WHY THE DATABASE IS ACTUALLY STOPPED ──
 *
 * Mocking a rejected fetch would test the assumption that failure arrives as a
 * rejection, which is precisely the assumption that was wrong. So this stops
 * the real container. The test is skipped by nothing and fails loudly if Docker
 * is unavailable — a test that stands down when its dependency is missing
 * reports success while verifying nothing.
 *
 * ── AND WHY THE FIVE ARE ENUMERATED ──
 *
 * A sixth page with this shape must fail here until somebody decides what it
 * renders. A test that walked the routes it found would pass by never looking.
 */
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/**
 * Every page that reads a list from the API, and the marker it renders when
 * that read FAILS as opposed to returning nothing.
 *
 * The markers differ and that is not an oversight: `/summary` renders the
 * shared `NoBreakdown` component, whose failure state is `breakdown-failed`
 * and whose copy says "This is a failed request, not a statement about your
 * scripts". The other four have their own panel.
 */
const PAGES = [
  { route: '/scene', marker: 'api-unreachable' },
  { route: '/characters', marker: 'api-unreachable' },
  { route: '/costume', marker: 'api-unreachable' },
  { route: '/cast', marker: 'api-unreachable' },
  { route: '/projects', marker: 'api-unreachable' },
  { route: '/measurements', marker: 'api-unreachable' },
  { route: '/summary', marker: 'breakdown-failed' },
  { route: '/history', marker: 'breakdown-failed' },
] as const;

/**
 * Words that would state, as fact, that the user has no work.
 *
 * These are DERIVED VALUES, and they are the second half of the defect: the
 * `/summary` crumb read `drafts.length === 0` and survived the fix to the panel
 * directly below it, rendering "NO SCRIPT YET" above "This is a failed request,
 * not a statement about your scripts". A count, a crumb, a badge or an
 * "N of M" inherits the conflation unless it was changed too.
 */
const CLAIMS_EMPTY = [
  /no script yet/i,
  /upload a script to build/i,
  /no scripts/i,
  /\b0 in this organisation\b/i,
  /\b0 of 0 measured\b/i,
  /no cast yet/i,
];

function docker(...args: string[]): void {
  execFileSync('docker', args, { timeout: 30_000, stdio: 'pipe' });
}

test.describe('an unreadable list is not an empty one', () => {
  test.describe.configure({ mode: 'serial' });

  test('every page says the read FAILED, and none claims the user has nothing', async ({
    page, context,
  }) => {
    const org = await seedOrg('unreadable');
    await useSession(context, org);

    /*
     * ── THE PRECONDITION, AND IT IS ALSO THE NON-VACUITY GUARD ──
     *
     * A session first, and it matters: an unauthenticated request renders the
     * no-session panel on every page, which contains none of these markers, so
     * the whole test would pass having proved nothing about the database. That
     * false negative happened during the investigation.
     *
     * Asserting the marker is ABSENT while the database is up does both jobs at
     * once — it proves the session took, and it proves the assertion below can
     * distinguish the two states rather than passing on a page that always says
     * "unreachable".
     *
     * NOT the dev banner, which was the first attempt: this suite runs against
     * a PRODUCTION build, where the dev shim is correctly disabled and that
     * banner never renders. The probe failed for a reason that had nothing to
     * do with the subject.
     */
    for (const { route, marker } of PAGES) {
      await page.goto(route);
      await expect(
        page.getByTestId(marker),
        `${route} reports a failed read while the database is UP — the assertion `
        + 'below could not tell the two states apart',
      ).toHaveCount(0);
    }

    docker('stop', 'costume-postgres');
    try {
      for (const { route, marker } of PAGES) {
        await page.goto(route);
        await expect(
          page.getByTestId(marker),
          `${route} must say the read failed, not that there is nothing to show`,
        ).toBeVisible({ timeout: 30_000 });

        const body = await page.locator('main').innerText();
        for (const claim of CLAIMS_EMPTY) {
          expect(
            body,
            `${route} claims the user has no work while the database is down`,
          ).not.toMatch(claim);
        }
      }
    } finally {
      // ALWAYS restarted, including on a failed assertion. Leaving the database
      // stopped would fail every suite after this one, in a way that reads as
      // unrelated.
      docker('start', 'costume-postgres');
      await waitForDatabase(page);
    }
  });

  test('and the same pages render normally once it is back', async ({ page, context }) => {
    /*
     * RECOVERY. The database is restarted in the `finally` above, so this
     * asserts the pages return to normal rather than latching on the failure —
     * a state that would otherwise persist until somebody reloaded the server.
     */
    const org = await seedOrg('unreadable-recovered');
    await useSession(context, org);
    for (const { route, marker } of PAGES) {
      await page.goto(route);
      await expect(
        page.getByTestId(marker),
        `${route} still reports a failed read after the database came back`,
      ).toHaveCount(0);
    }
  });
});

/** Poll until the API answers again, so the next test is not racing the restart. */
async function waitForDatabase(page: Page): Promise<void> {
  await expect(async () => {
    const response = await page.request.get('/api/drafts');
    expect(response.status()).toBe(200);
  }).toPass({ timeout: 60_000 });
}
