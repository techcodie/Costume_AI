/**
 * THE DASHBOARD REFUSES THE FIGURES THAT WOULD LIE.
 *
 * `docs/what-is-built.md` §3: story days, characters across more than one story
 * day, and open continuity questions are all correctly computed and all mean
 * the OPPOSITE of what they look like on a script the derivation cannot cut.
 *
 *   Story days                SCRIPT-A 7   SCRIPT-B 1   <- 1 = cannot determine
 *   Open continuity questions SCRIPT-A 11  SCRIPT-B 0   <- 0 = not assessed
 *
 * ── THREE FIXTURES, AND WHY THE THIRD IS THE ONE THAT MATTERS ──
 *
 * SCRIPT-A hides all three: on a well-timed script the figures come out right,
 * so a dashboard developed against one looks finished and is wrong on the
 * other. `CLAUDE.md`'s second-context rule says a guard whose correctness
 * depends on its environment must be run in another one, so this file runs the
 * same invariant against three, MEASURED from the corpus before they were
 * chosen (`storyDayCandidates` over every fixture):
 *
 *   pdf-standard.pdf                 15/15 resolved  dayCount 5   4 observed + 1 assumed
 *   pdf-custom-irregular-leading.pdf  0/5  resolved  dayCount null
 *   pdf-numbered.pdf                  6/6  resolved  dayCount 1   0 observed + 1 assumed
 *
 * The third is the point. EVERY heading resolves a time and the derivation
 * still proposes exactly one day that nothing observed — six scenes reading
 * DAY, DAY, DAY, DAY, DAY, NIGHT, which no rule can cut into days. That is
 * SCRIPT-B's shape with perfect time coverage, and it is why the refusal keys
 * on PROVENANCE rather than on how much of the field is filled: §4's rule that
 * a fill rate does not establish that a figure carries information.
 *
 * A test using only the first two would pass against a page that refused
 * whenever `scenesWithTime` was 0 — a proxy for the premise, which is the
 * mistake `CLAUDE.md` names and which this fixture exists to catch.
 *
 * ── THE INVARIANT ──
 *
 * Wherever the bare story-day number is rendered, its provenance is rendered
 * too. Asserted as a property of the PAGE rather than of one fixture, so a tile
 * added later that prints `dayCount` on its own fails here.
 *
 * ── HOW THESE ASSERTIONS ARE WRITTEN ──
 *
 * Four rules, each of which has cost this repo something:
 *
 *  1. No `skip`, `skipIf` or `runIf`. A test that stands down on a missing
 *     service reports success while verifying nothing.
 *  2. No one-shot read as the FIRST touch of async content. `getAttribute`,
 *     `count` and `innerText` snapshot once and never retry, so each is
 *     preceded by an auto-retrying `expect()`. This matters most in a branch
 *     that decides what to check: a read landing early returns nothing and the
 *     test passes having looked at an empty page.
 *  3. Assert the COUNT before asserting over a collection — `[].every(...)` is
 *     `true`. Every `toHaveCount(0)` here follows an assertion that the page
 *     has actually rendered, or it would pass against a blank document.
 *  4. Never identify anything by script text. Sluglines and character cues
 *     repeat by design, so every locator is a `data-testid` and every claim
 *     about quantity is a count.
 */
import { expect, test, type Page } from '@playwright/test';

import { clickSideItem, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** Measured from the corpus, not assumed. See the header. */
const TIMED = 'pdf-standard.pdf';
const UNTIMED = 'pdf-custom-irregular-leading.pdf';
const FULLY_TIMED_ONE_DAY = 'pdf-numbered.pdf';

/**
 * Upload a corpus fixture through the real Scene Studio flow, then open the
 * dashboard for it.
 *
 * `data-hydrated` is waited for because a server-rendered file input that
 * receives a `change` event before React attaches loses it — the event is not
 * queued, it is gone (`apps/web/README.md` rule 7).
 */
async function uploadAndOpenDashboard(page: Page, fixture: string): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);

  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard')).toBeVisible({ timeout: 15_000 });
}

/**
 * THE TILE IS IN ONE OF TWO LEGITIMATE STATES, NEVER A THIRD.
 *
 * `plain` means the story-day read itself failed. That is deliberately NOT
 * tolerated: allowing it would let a page that could not reach the API pass
 * this file. The regex fails loudly on it instead of standing down.
 *
 * The one-shot `getAttribute` is safe only because the auto-retrying
 * assertion above it has already pinned the value.
 */
async function storyDayState(page: Page): Promise<string | null> {
  const tile = page.getByTestId('tile-story-days');
  await expect(tile).toBeVisible({ timeout: 15_000 });
  await expect(
    tile,
    'the story-day tile is neither a figure nor a refusal — the read failed',
  ).toHaveAttribute('data-state', /^(figure|refused)$/);
  return tile.getAttribute('data-state');
}

test.describe('the dashboard', () => {
  /**
   * THE CENTRAL INVARIANT, run against all three environments.
   *
   * The two testids are distinct on purpose: the refusal path renders its own
   * figure as `story-days-assumed-count`, inside a sentence saying it is
   * assumed, so a number explained as an assumption can never be mistaken here
   * for a published one.
   */
  for (const fixture of [TIMED, UNTIMED, FULLY_TIMED_ONE_DAY]) {
    test(`no story-day figure renders without its provenance — ${fixture}`, async ({ page, context }) => {
      const org = await seedOrg(`dash-prov-${fixture.replace(/\W/g, '')}`);
      await useSession(context, org);
      await uploadAndOpenDashboard(page, fixture);

      const state = await storyDayState(page);
      const bare = page.getByTestId('story-days-count');
      const provenance = page.getByTestId('story-days-provenance');

      if (state === 'figure') {
        /* COUNT FIRST, BOTH SIDES. Asserting only that the provenance is
           visible would pass on a page rendering neither. */
        await expect(bare, 'a figure tile must render the count').toHaveCount(1);
        await expect(
          provenance,
          'the story-day count rendered with no provenance beside it — what-is-built §3',
        ).toHaveCount(1);
        /* An empty element satisfies toHaveCount and asserts nothing. */
        await expect(provenance).not.toBeEmpty();
      } else {
        await expect(
          bare,
          'a refusing tile still rendered the bare story-day count',
        ).toHaveCount(0);
        const refusal = page.getByTestId('story-days-refusal');
        await expect(refusal).toBeVisible();
        await expect(refusal).toContainText(/CANNOT DETERMINE/);
      }
    });
  }

  /**
   * NO TIME AT ALL. `dayCount` is null, so there is nothing to publish and the
   * page says which fact that is.
   */
  test('a script with no time of day refuses the story-day figure', async ({ page, context }) => {
    const org = await seedOrg('dash-untimed');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, UNTIMED);

    const tile = page.getByTestId('tile-story-days');
    await expect(tile).toBeVisible({ timeout: 15_000 });
    await expect(tile).toHaveAttribute('data-state', 'refused');
    await expect(page.getByTestId('story-days-count')).toHaveCount(0);

    const refusal = page.getByTestId('story-days-refusal');
    await expect(refusal).toBeVisible();
    await expect(refusal).toContainText(/CANNOT DETERMINE/);
    /* The evidence ships with the refusal. A refusal with no reason is a
       shrug, which is what "1" already looked like. */
    await expect(refusal).toContainText(/resolved to a time of day/i);
  });

  /**
   * THE FIXTURE THAT SEPARATES PROVENANCE FROM FILL, and the reason this file
   * has three fixtures rather than two.
   *
   * `pdf-numbered.pdf` resolves a time on EVERY heading — 6 of 6 — and the
   * derivation still proposes exactly one day, assumed, because DAY DAY DAY
   * DAY DAY NIGHT carries no boundary to cut on. A page that refused on "no
   * times resolved" would publish "Story days 1" here, which is the §3
   * falsehood with a full fill rate behind it.
   */
  test('a fully timed script with no observed boundary still refuses', async ({ page, context }) => {
    const org = await seedOrg('dash-assumed');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, FULLY_TIMED_ONE_DAY);

    const tile = page.getByTestId('tile-story-days');
    await expect(tile).toBeVisible({ timeout: 15_000 });
    await expect(
      tile,
      'every heading resolved a time, but no boundary was observed — this must still refuse',
    ).toHaveAttribute('data-state', 'refused');

    /* The bare published figure must not appear... */
    await expect(page.getByTestId('story-days-count')).toHaveCount(0);
    /* ...while the number IS shown, inside the sentence that explains it is an
       assumption. Withholding it entirely would hide what was assumed. */
    const assumed = page.getByTestId('story-days-assumed-count');
    await expect(assumed).toBeVisible();
    await expect(page.getByTestId('story-days-refusal')).toContainText(/every one of them is assumed/i);
  });

  /**
   * §3's OTHER TRAP. A continuity question is a costume spanning a story-day
   * boundary. With no determinable days none can be looked for, so the count
   * is 0 — and 0 here means NOT ASSESSED. Rendering it beside a tick is the
   * `background_count` shape exactly.
   */
  test('continuity says NOT ASSESSED rather than zero when days are undeterminable', async ({ page, context }) => {
    const org = await seedOrg('dash-continuity');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, UNTIMED);

    const tile = page.getByTestId('tile-continuity');
    await expect(tile).toBeVisible({ timeout: 15_000 });
    await expect(tile).toHaveAttribute('data-state', 'refused');

    const refused = page.getByTestId('continuity-not-assessed');
    await expect(refused).toBeVisible();
    await expect(refused).toContainText(/NOT ASSESSED/);
    /* And no bare "0" anywhere on that tile. */
    await expect(page.getByTestId('continuity-count')).toHaveCount(0);
  });

  /**
   * A TIMED SCRIPT PUBLISHES, and still says what the number rests on and that
   * the check asserts nothing. `/continuity` carries `asserts: "nothing"` in
   * its own payload; this holds the page to rendering that rather than
   * presenting a defect list.
   */
  test('a timed script publishes the figure with its provenance, and still only asks', async ({ page, context }) => {
    const org = await seedOrg('dash-timed');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, TIMED);

    const state = await storyDayState(page);
    expect(
      state,
      `${TIMED} resolves a time on every heading and has observed boundaries`,
    ).toBe('figure');

    await expect(page.getByTestId('story-days-count')).toHaveCount(1);
    const provenance = page.getByTestId('story-days-provenance');
    await expect(provenance).toBeVisible();
    /* Provenance names who said so, in the derivation's own vocabulary. */
    await expect(provenance).toContainText(/observed/);
    await expect(provenance).toContainText(/assumed/);

    const continuity = page.getByTestId('tile-continuity');
    await expect(continuity).toBeVisible();
    await expect(continuity).toHaveAttribute('data-state', 'figure');
    await expect(page.getByTestId('continuity-asserts')).toContainText(/asserts nothing/i);
    /* The denominator is what keeps a count honest. §4. */
    await expect(page.getByTestId('continuity-denominator')).toContainText(/costume/i);
  });

  /**
   * SPEND IS ORG-WIDE AND MUST KEEP SAYING SO. `usage_events` has no
   * `script_id`, so this figure cannot be filtered to one production (§6). A
   * label that dropped the scope would be wrong by however many other drafts
   * share the organisation.
   */
  test('spend states its scope', async ({ page, context }) => {
    const org = await seedOrg('dash-spend');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, TIMED);

    const scope = page.getByTestId('spend-scope');
    await expect(scope).toBeVisible({ timeout: 15_000 });
    await expect(scope).toContainText(/ALL SCRIPTS IN THIS ORGANISATION/i);
  });

  /**
   * THE STAGE DETAILS COME FROM THE API, DENOMINATORS INCLUDED.
   *
   * Asserted as a COUNT rather than by reading the strings: the wording belongs
   * to the endpoint, and a test pinning it would fail on a copy change that
   * broke nothing.
   */
  test('every stage renders the detail the API gave it', async ({ page, context }) => {
    const org = await seedOrg('dash-stages');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, TIMED);

    const panel = page.getByTestId('tile-stages');
    await expect(panel).toBeVisible({ timeout: 15_000 });

    /* NON-VACUITY FIRST. Asserting over an empty set passes having checked
       nothing, so the floor is asserted before anything is read from it. Six
       stages ship today; more is fine, none is not. */
    const items = panel.locator('[data-testid^="stage-"]');
    await expect(items.first()).toBeVisible();
    const seen = await items.count();
    expect(seen, 'the stage list rendered nothing').toBeGreaterThanOrEqual(6);

    const details = panel.locator('.dash-stages__detail');
    await expect(details).toHaveCount(seen);

    await expect(page.getByTestId('stages-note')).toContainText(/nothing here locks/i);
  });

  /**
   * THE EMPTY STATE IS A REAL STATE. A project with no script must say what to
   * do rather than render an empty grid, which reads as "your work is gone".
   */
  test('with no script uploaded the page says what to do', async ({ page, context }) => {
    const org = await seedOrg('dash-empty');
    await useSession(context, org);

    await page.goto('/dashboard');
    const empty = page.getByTestId('breakdown-no-scripts');
    await expect(empty).toBeVisible({ timeout: 15_000 });
    await expect(empty).toContainText(/Upload a script/i);
    /* No tile may render while there is nothing to render it from. Safe as a
       zero-count assertion because the empty panel above is already visible. */
    await expect(page.getByTestId('dashboard')).toHaveCount(0);
  });

  /**
   * REACHABLE BY CLICKING. It was the first item in the sidebar and disabled
   * since the repo began; a visible item that is a dead link costs the trust of
   * the working part. preview36 took it out of the designer's sidebar (layer
   * 26). It was Designer House's fifth tab; preview36's tab row has four, so
   * it opens from Designer House's projects strip — and a page nothing links
   * to is the same failure as a dead link.
   */
  test('the dashboard is reachable by clicking, not only by knowing the URL', async ({ page, context }) => {
    const org = await seedOrg('dash-nav');
    await useSession(context, org);
    await page.goto('/scene');

    await clickSideItem(page, 'designer');
    await expect(page).toHaveURL(/\/designer$/);
    const link = page.getByTestId('designer-production-home');
    await expect(link).toHaveAttribute('href', '/dashboard');
    await link.click();

    await expect(page).toHaveURL(/\/dashboard/);
    // Designer House's strip and tabs are on Production Home too, none of the four current, and the sidebar lights Designer House.
    await expect(page.getByTestId('designer-entry-overview')).toBeVisible();
    await expect(page.locator('[data-testid^="designer-entry-"][aria-current="page"]')).toHaveCount(0);
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
    /* A signed-in user with no script lands on the empty state, which is the
       page rendering correctly rather than a failure. */
    await expect(page.getByTestId('breakdown-no-scripts')).toBeVisible({ timeout: 15_000 });
  });

  /**
   * THE PAGE SAYS WHAT COUNTED IT. `/summary` fences its one model-derived
   * block; this page has none and says so once at the top, rather than leaving
   * a reader to assume either way.
   */
  test('the page states what produced its figures', async ({ page, context }) => {
    const org = await seedOrg('dash-provenance-line');
    await useSession(context, org);
    await uploadAndOpenDashboard(page, TIMED);

    await expect(page.getByTestId('dashboard-provenance'))
      .toContainText(/counted by the parser/i);
  });
});
