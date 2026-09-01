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
 * ── WHY THE DATABASE IS ACTUALLY MADE UNREACHABLE ──
 *
 * Mocking a rejected fetch would test the assumption that failure arrives as a
 * rejection, which is precisely the assumption that was wrong. So the database
 * really does stop accepting connections and the API really does fail.
 *
 * ── AND WHY NOT `docker stop` ──
 *
 * The first version ran `docker stop costume-postgres`. That passed locally and
 * failed in CI with
 *
 *     Error response from daemon: No such container: costume-postgres
 *
 * because CI runs Postgres as a service container with its own name. The test
 * was selecting on a PROXY — "is a container with this name stopped" — for the
 * premise "is the database unreachable". Locally the two coincide; in CI they
 * come apart, and the test then fails for a reason that has nothing to do with
 * what it asserts. Same defect as `paginationKnown` and the old `bodyColumn`,
 * and the first of the three to reach CI.
 *
 * `ALLOW_CONNECTIONS false` plus terminating the open backends tests the
 * premise directly: the API's pooled connections die and new ones are refused
 * with a real error from the server. It needs no container, no image and no
 * knowledge of how Postgres is being run — only the connection this suite
 * already has.
 *
 * ── AND WHY THE FIVE ARE ENUMERATED ──
 *
 * A sixth page with this shape must fail here until somebody decides what it
 * renders. A test that walked the routes it found would pass by never looking.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { SERVER_URL, WEB_TEST_DB, seedOrg, useSession } from './fixtures';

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

/**
 * Refuse or restore connections to this suite's database.
 *
 * Connects to the ADMIN database rather than the target one — you cannot set
 * `ALLOW_CONNECTIONS false` on a database you are connected to and then get
 * back in.
 *
 * `WEB_TEST_DB` is interpolated with `unsafe` because a database name cannot be
 * a bind parameter in DDL. It is a module constant in `fixtures.ts`, not
 * anything a test supplies, and it is asserted below to be exactly the name
 * this suite owns before any of this runs.
 */
async function setConnections(allowed: boolean): Promise<void> {
  const admin = postgres(SERVER_URL, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(
      `alter database ${WEB_TEST_DB} with allow_connections ${allowed ? 'true' : 'false'}`,
    );
    if (!allowed) {
      // Existing pooled connections survive the ALTER, so the API would keep
      // answering from them. Terminated explicitly, which is what makes this a
      // real outage rather than a flag nobody notices.
      await admin`
        select pg_terminate_backend(pid) from pg_stat_activity
        where datname = ${WEB_TEST_DB} and pid <> pg_backend_pid()`;
    }
  } finally {
    await admin.end({ timeout: 5 });
  }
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

    /*
     * A GUARD ON THE NAME, because everything below is DDL against whatever
     * `WEB_TEST_DB` says. If a refactor ever pointed it at the shared
     * development database, this test would take that offline instead — and it
     * would do so quietly, since the assertions would still pass.
     */
    expect(WEB_TEST_DB, 'this suite must only ever take its OWN database offline')
      .toBe('costume_web_e2e');

    await setConnections(false);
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
      // ALWAYS restored, including on a failed assertion. Leaving connections
      // refused would fail every suite after this one, in a way that reads as
      // unrelated to this file.
      await setConnections(true);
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
