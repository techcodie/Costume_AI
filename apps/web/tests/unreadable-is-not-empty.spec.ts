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
 * ── AND WHY THE ROUTES ARE ENUMERATED ──
 *
 * The next page with this shape must fail here until somebody decides what it
 * renders. A test that walked the routes it found would pass by never looking.
 *
 * (This header said "the five" while the list held eight, and now holds
 * sixteen. A count in prose beside the list it counts is a second spelling of
 * one fact and goes stale on the first edit — so the number is gone rather than
 * corrected.)
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import {
  OWNER_URL, WEB_TEST_DB, assertOwnDatabase, seedOrg, setConnections, useSession, type Seeded,
} from './fixtures';

/**
 * Every page that reads a list from the API, and the marker it renders when
 * that read FAILS as opposed to returning nothing.
 *
 * The markers differ and that is not an oversight: `/summary` renders the
 * shared `NoBreakdown` component, whose failure state is `breakdown-failed`
 * and whose copy says "This is a failed request, not a statement about your
 * scripts". The other four have their own panel.
 */
interface Unreadable {
  route: string;
  /** What the page renders when the read FAILED. */
  marker: string;
  /**
   * The page's own EMPTY marker, where it has one.
   *
   * Asserted ABSENT during the outage, which is a stronger claim than the text
   * scan below and a better-behaved one: it matches on identity rather than on
   * a sentence, so it cannot be defeated by a rewording and cannot fire on a
   * careful denial. `/houses` already had exactly this test in
   * production-houses.spec.ts; this generalises it.
   */
  empty?: string;
  /**
   * The path of the page's own list read, where it makes that read in the
   * BROWSER after the page has loaded its script.
   *
   * The 30 s below then starts only once that read has been ANSWERED, and the
   * answer is asserted to be a failure. Before this, the clock started at the
   * navigation: with every page of this walk opening at once on a loaded
   * machine, /tailor-requests asked for its list 71 s after the outage began
   * (21 Dec), got its 500, and the test had already given up. The page was not
   * wrong; the clock measured the machine. What remains possible is only the
   * defect itself: a failed answer the page does not report.
   */
  read?: string;
}

const PAGES: readonly Unreadable[] = [
  { route: '/scene', marker: 'api-unreachable' },
  { route: '/characters', marker: 'api-unreachable' },
  { route: '/costume', marker: 'api-unreachable' },
  { route: '/cast', marker: 'api-unreachable' },
  { route: '/projects', marker: 'api-unreachable' },
  { route: '/measurements', marker: 'api-unreachable' },
  { route: '/summary', marker: 'breakdown-failed' },
  { route: '/history', marker: 'breakdown-failed' },
  /*
   * ── THE EIGHT ADDED WHEN THE UI WAS CONSOLIDATED ──
   *
   * Every one of these already rendered the right thing. That is the reason to
   * add them, not a reason not to: the behaviour was correct and NOTHING
   * ASSERTED IT, which is the state `/summary` was in immediately before it
   * broke. The crumb there survived the fix to the panel directly below it.
   *
   * The markers differ because the pages fail in different places, and each was
   * read out of the component rather than guessed:
   *
   *   breakdown-failed   /dashboard and /budget set gap: 'failed' and hand it
   *                      to the shared NoBreakdown.
   *   api-unreachable    /moodboards, /measurements/specs and /embroidery read
   *                      on the SERVER and swap the panel for ApiUnreachable.
   *                      Two of the three test `!result.ok` directly rather
   *                      than through lib/proxy's `unreadable()` helper, which
   *                      is why a search for that helper does not find them.
   *   tlib-failed        /vendors fetches on the CLIENT: setPhase('failed').
   *   hb-houses-failed   /houses, likewise (the teacher's directory).
   *   cfg-failed         /settings, likewise.
   */
  { route: '/dashboard', marker: 'breakdown-failed' },
  /* The teacher's Budgeting (2 December 2026) reads its productions on the SERVER: ApiUnreachable.
     The per-draft plan it replaced moved to /budget/plan with its own marker. */
  { route: '/budget', marker: 'api-unreachable' },
  { route: '/budget/plan', marker: 'breakdown-failed' },
  /* The estimate-vs-invoiced view, moved here when the plan took /budget. */
  { route: '/budget/actuals', marker: 'breakdown-failed' },
  { route: '/moodboards', marker: 'api-unreachable', empty: 'moodboards-empty' },
  { route: '/measurements/specs', marker: 'api-unreachable', empty: 'empty-specs' },
  /* The studio stays mounted with an empty cast on purpose — you can draw and
     cannot save — so the refusal sits ABOVE it rather than replacing it. */
  { route: '/embroidery', marker: 'api-unreachable' },
  /* /vendors is the Tailor Network library since the prototype parity build (Prompt 3); its own
     failed and empty states. The directory table is one toggle away and keeps vendor-failed. */
  { route: '/vendors', marker: 'tlib-failed', empty: 'tlib-empty' },
  /* The teacher's directory (2 December 2026) is the page's list; the old one folds under it. */
  { route: '/houses', marker: 'hb-houses-failed', empty: 'hb-houses-none' },
  { route: '/settings', marker: 'cfg-failed' },
  /* The Sizes & Measurements tabs that read on the CLIENT: setPhase('failed'). */
  { route: '/measurements/families', marker: 'families-failed', empty: 'families-empty' },
  { route: '/measurements/analytics', marker: 'analytics-failed', empty: 'analytics-empty' },
  /* Reads the vocabulary AND the productions using it; a 500 on either is a
     failed read rather than an empty vocabulary. */
  { route: '/content?tab=types', marker: 'api-unreachable' },
  /* A printed sheet, and the one failure it must never print as: a scene
     with no costumes. It reads the script list first, so it fails here with
     no script seeded. */
  { route: '/breakdown/print/scene', marker: 'api-unreachable' },
  /* A failed read must not become "no script yet" — that would tell a
     designer their uploaded scripts are gone. */
  { route: '/scene/character', marker: 'api-unreachable', empty: 'sides-no-script' },
  { route: '/scene/flow', marker: 'api-unreachable', empty: 'flow-no-script' },
  /* Every send to a workshop, read on the CLIENT (Update 3, Prompt 3b): a failed
     read must not become "no requests yet". */
  { route: '/tailor-requests?tab=requests', marker: 'trq-failed', empty: 'trq-empty', read: '/api/tailor-requests' },
] as const;

/**
 * THE DETAIL PAGES, which need a row that EXISTS.
 *
 * Their failure has a second false reading the lists do not: not "you have
 * nothing" but "this does not exist". The specification page rendered a 404
 * here — a 5xx fell through to `notFound()` — so the row is seeded before the
 * outage, and a page that calls it missing fails on the marker it never shows.
 */
async function detailPages(org: Seeded): Promise<Unreadable[]> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [spec] = await sql<{ id: string }[]>`
      insert into measurement_specifications (org_id, project_id, name, size_labels, base_size_label)
      values (${org.orgId}, ${org.projectId}, 'Outage check', array['S', 'M', 'L'], 'M')
      returning id`;
    if (spec === undefined) throw new Error('the detail pages need a specification, and none was seeded');
    const [vendor] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Outage workshop', ${org.userId}::uuid)
      returning id`;
    if (vendor === undefined) throw new Error('the workshop page needs a workshop, and none was seeded');
    const [request] = await sql<{ id: string }[]>`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${org.orgId}, ${org.projectId}, ${vendor.id}, 'manual', 'Outage check', 'new', ${org.userId}::uuid)
      returning id`;
    if (request === undefined) throw new Error('the request page needs a request, and none was seeded');
    return [
      { route: `/measurements/specs/${spec.id}`, marker: 'api-unreachable' },
      { route: `/measurements/specs/${spec.id}/print`, marker: 'api-unreachable' },
      /* A workshop's profile frame reads on the SERVER; every tab shares it. */
      { route: `/vendors/${vendor.id}`, marker: 'api-unreachable' },
      /* One request: a failed read must not say the request does not exist. */
      { route: `/tailor-requests/${request.id}`, marker: 'trq-failed', empty: 'trq-missing' },
    ];
  } finally {
    await sql.end({ timeout: 5 });
  }
}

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

test.describe('an unreadable list is not an empty one', () => {
  test.describe.configure({ mode: 'serial' });

  test('every page says the read FAILED, and none claims the user has nothing', async ({
    page, context,
  }) => {
    /* Every route, each in its own page, all while the database is refusing
       connections. The time is a budget, not an assertion: on 23 Nov 2026 the
       walk took 316 s with Prompts 11–14's pages and chrome reads, past the old
       300 s, while every page passed its checks. */
    test.setTimeout(600_000);

    const org = await seedOrg('unreadable');
    await useSession(context, org);
    const pages = [...PAGES, ...await detailPages(org)];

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
    for (const { route, marker } of pages) {
      await page.goto(route);
      await expect(
        page.getByTestId(marker),
        `${route} reports a failed read while the database is UP — the assertion `
        + 'below could not tell the two states apart',
      ).toHaveCount(0);
    }

    // The name guard lives with the helper it protects; called here too so the
    // refusal is visible in THIS test's failure rather than inside a fixture.
    assertOwnDatabase();
    expect(WEB_TEST_DB, 'this suite must only ever take its OWN database offline')
      .toBe('costume_web_e2e');

    await setConnections(false);
    try {
      await Promise.all(pages.map(async ({ route, marker, empty, read }) => {
        const routePage = await context.newPage();
        try {
          await expectUnreadablePage(routePage, route, marker, empty, read);
        } finally {
          await routePage.close();
        }
      }));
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
    for (const { route, marker } of [...PAGES, ...await detailPages(org)]) {
      await page.goto(route);
      await expect(
        page.getByTestId(marker),
        `${route} still reports a failed read after the database came back`,
      ).toHaveCount(0);
    }
  });
});

async function expectUnreadablePage(
  page: Page,
  route: string,
  marker: string,
  empty: string | undefined,
  read?: string,
): Promise<void> {
  /* Listened for BEFORE the navigation, so an answer that comes quickly is not
     missed. The page's own budget (600 s) bounds the wait. */
  const answered = read === undefined ? null
    : page.waitForResponse((r) => new URL(r.url()).pathname === read, { timeout: 0 });
  // Marked handled: if the navigation throws, the page closes and this rejects unawaited.
  void answered?.catch(() => undefined);
  await page.goto(route);
  if (answered !== null) {
    const r = await answered;
    expect(r.ok(), `${route}: its own read ${read} must FAIL while the database is down (it answered ${r.status()})`)
      .toBe(false);
  }
  await expect(
    page.getByTestId(marker),
    `${route} must say the read failed, not that there is nothing to show`,
  ).toBeVisible({ timeout: 30_000 });

  /* AND THE EMPTY STATE MUST NOT ALSO BE ON SCREEN. Visible-failure alone
     would pass on a page rendering BOTH, which reads as "nothing here, and
     also something went wrong" — two claims, one of them false. */
  if (empty !== undefined) {
    await expect(
      page.getByTestId(empty),
      `${route} renders its EMPTY state as well as its failure`,
    ).toHaveCount(0);
  }

  /*
   * ── THE SCAN SKIPS THE REFUSAL'S OWN TEXT, AND THAT IS NOT A LOOPHOLE ──
   *
   * This read used to be `page.locator('main').innerText()`, the whole column.
   * Adding /embroidery turned it red on `ApiUnreachable`'s own sentence:
   *
   *   "Nothing is shown rather than an empty list, because a production with
   *    no cast yet looks the same as one that failed to load."
   *
   * `/no cast yet/i` matched straight through it. That sentence is the CAREFUL
   * DENIAL — it exists to say an empty cast and a failed load are different —
   * and it is the kind of sentence every rule in this repo produces.
   *
   * The cheap fix is to reword the panel until the scan goes quiet, which
   * deletes a disclaimer to satisfy a test that exists to protect disclaimers.
   * `no-model-claims.spec.ts` has the same scar written on it.
   *
   * So the guard was selecting on a PROXY: "does the page contain an
   * empty-claim" for the premise "does the page assert, ANYWHERE OTHER THAN IN
   * ITS REFUSAL, that the user has nothing". Those coincided for the first
   * eight routes by luck of wording and came apart on the ninth.
   *
   * Subtracting the marker element keeps every bit of the guard's teeth. The
   * recorded defect was the /summary CRUMB reading NO SCRIPT YET directly
   * above a panel saying the read failed — and the crumb is in `page-head`,
   * inside `main` and OUTSIDE the panel, so it is still scanned. So is every
   * count, badge and other panel on the page.
   */
  const body = await page.evaluate((id) => {
    const main = document.querySelector('main');
    if (main === null) return '';
    const clone = main.cloneNode(true) as HTMLElement;
    for (const node of clone.querySelectorAll(`[data-testid="${id}"]`)) node.remove();
    /* textContent, not innerText: a detached clone has no layout. */
    return clone.textContent ?? '';
  }, marker);

  for (const claim of CLAIMS_EMPTY) {
    expect(
      body,
      `${route} claims the user has no work, outside its own refusal, while the `
      + 'database is down',
    ).not.toMatch(claim);
  }
}

/** Poll until the API answers again, so the next test is not racing the restart. */
async function waitForDatabase(page: Page): Promise<void> {
  await expect(async () => {
    const response = await page.request.get('/api/drafts');
    expect(response.status()).toBe(200);
  }).toPass({ timeout: 60_000 });
}
