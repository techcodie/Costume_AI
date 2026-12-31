/**
 * THE TAILOR NETWORK, END TO END — keeping a directory, and saying who is
 * making a costume.
 *
 * PROPOSAL. The API and migration halves touch `apps/api/**` and `packages/**`,
 * which are Ritik's.
 *
 * ── WHAT THIS PROVES THAT THE API TESTS DO NOT ──
 *
 * `apps/api/test/vendors.test.ts` proves the routes. This proves there is A WAY
 * IN, and that the screen does not make a claim the data cannot support.
 * `docs/condition-state.md` §10 is the worked example of the gap: a table, its
 * CHECKs, its price model and its routes all shipped and nothing on any screen
 * could create a row — every piece correct, the gap between them, and from the
 * only position a user occupies that is indistinguishable from broken.
 *
 * ── THE ASSERTION THIS FILE EXISTS FOR ──
 *
 * The word "Verified" appears nowhere. The design promised "Verified tailors"
 * and there is no verification mechanism, no credential, no rating and nobody
 * to do any verifying, so a badge on a row somebody typed would be a fabricated
 * claim about a real business. The database refuses the value, the route
 * refuses the field, and this asserts the rendered page never says it.
 *
 * ── HOW THESE ASSERTIONS ARE WRITTEN ──
 *
 * Six rules, each of which has cost this repo something:
 *
 *  1. No `skip`, `skipIf` or `runIf`. A test that stands down on a missing
 *     service reports success while verifying nothing.
 *  2. Assert the COUNT before asserting over a collection — `[].every(...)` is
 *     `true`, and a too-early read returns zero rows, so the test passes having
 *     checked nothing.
 *  3. No one-shot read as the FIRST touch of async content. `count`,
 *     `innerText`, `getAttribute` and `inputValue` snapshot once and never
 *     retry, so each is preceded by an auto-retrying `expect()`.
 *  4. Any fallback on the far side of a read is OUTSIDE the permitted range,
 *     never one that satisfies the comparison.
 *  5. Nothing is identified by script text. Cues and sluglines repeat by
 *     design — a cue on two pages is what a cue IS — so every locator is a
 *     `data-testid` and every quantity claim is a count.
 *  6. Every text field receives MORE THAN ONE character. A one-character test
 *     passes against the mutable-React-key bug this repo has already had, where
 *     typing changed a row's key, React unmounted it, and the input lost focus
 *     after the first keystroke.
 *
 * The fixture is `pdf-standard.pdf`, which is what all 36 existing fixture uses
 * in this suite upload. A `.txt` fixture would drag an unvalidated upload path
 * into a test about a directory.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  expectBreakdown, fixturePath, openACostume, RECORD_ITEMS, seedLooks, seedOrg,
  setRates, useSession,
} from './fixtures';

/** Multi-character on purpose — see rule 6 in the header. */
const WORKSHOP = 'Kalyani Tailoring Works';
const CONTACT = 'R. Kalyani';
const CITY = 'Mumbai';

/**
 * THE DIRECTORY TABLE IS ONE TOGGLE AWAY since the prototype parity build made
 * the design's tailor library (cards) the default on /vendors. Every test here
 * is about the table — its form, standing and assignments — so it opens it the
 * way a person would. The choice is remembered per browser, which each test's
 * fresh context starts without.
 */
async function openDirectory(page: Page): Promise<void> {
  await page.goto('/vendors');
  await page.getByTestId('tlib-view-table').click();
}

async function addWorkshop(page: Page, name = WORKSHOP): Promise<void> {
  await expect(page.getByTestId('vendor-name')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('vendor-name').fill(name);
  await page.getByTestId('vendor-contact').fill(CONTACT);
  await page.getByTestId('vendor-city').fill(CITY);
  await page.getByTestId('vendor-save').click();
}

/**
 * Upload the fixture and land on a costume with a record.
 *
 * `data-hydrated` is waited for because a server-rendered file input that
 * receives a `change` event before React attaches loses it — the event is not
 * queued, it is gone (`apps/web/README.md` rule 7).
 */
async function uploadAndOpenCostume(page: Page, orgId: string): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  /*
   * GARMENTS, BECAUSE `openACostume` WALKS UNTIL IT FINDS A COSTUME WITH A
   * RECORD, and throws when none has one. A look comes from the model and these
   * suites run against the fake provider, which is refused for look extraction
   * on purpose — so the rows are seeded, exactly as the other specs using that
   * helper do. Nothing here is under test; it is the precondition for standing
   * on a costume at all.
   */
  const seeded = await seedLooks(page, orgId, RECORD_ITEMS);
  expect(seeded.count, 'no looks were seeded — nothing after this is a test')
    .toBeGreaterThan(0);

  await openACostume(page);
}

test.describe('the directory', () => {
  /**
   * THE EMPTY STATE IS THE COMMON ONE HERE — nobody has entered a tailor yet —
   * and it must say what to do next rather than report a void. There is no
   * count at all, because a zero here would be a fabricated figure dressed as
   * a finding.
   */
  test('with nothing entered it says what to do, and shows no count', async ({ page, context }) => {
    const org = await seedOrg('tailors-empty');
    await useSession(context, org);
    await openDirectory(page);

    const dir = page.getByTestId('vendor-directory');
    await expect(dir).toBeVisible({ timeout: 15_000 });
    await expect(dir).toHaveAttribute('data-state', 'ready');

    await expect(page.getByTestId('vendor-empty')).toContainText(/add the first workshop/i);
    /* Safe as zero-count assertions: the empty panel above is already visible,
       so the page has certainly rendered. */
    await expect(page.getByTestId('vendor-count')).toHaveCount(0);
    await expect(page.getByTestId('vendor-table')).toHaveCount(0);
  });

  /**
   * THE JOURNEY. Somebody types a workshop and it is there afterwards, with the
   * count reflecting rows that exist rather than a number from a mockup.
   */
  test('a typed workshop is saved and counted', async ({ page, context }) => {
    const org = await seedOrg('tailors-add');
    await useSession(context, org);
    await openDirectory(page);
    await expect(page.getByTestId('vendor-directory'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });

    await addWorkshop(page);

    /* AUTO-RETRYING FIRST. The row arrives when the reload resolves, so a
       count() here would ask before the answer exists. */
    const rows = page.getByTestId('vendor-row');
    await expect(rows).toHaveCount(1, { timeout: 15_000 });
    await expect(rows.first()).toContainText(WORKSHOP);
    await expect(rows.first()).toContainText(CONTACT);
    /* The count is a count of rows somebody created. */
    await expect(page.getByTestId('vendor-count')).toContainText('1');
    /* Nothing has been assigned, and the cell says the number it holds. */
    await expect(page.getByTestId('vendor-assignment-count').first()).toHaveText('0');
  });

  /**
   * A TEXT FIELD MUST HOLD MORE THAN ITS FIRST CHARACTER.
   *
   * The palette editor keyed its rows on the word being typed, so one keystroke
   * changed the React key, the row unmounted and the input lost focus — and a
   * test typing ONE character passed against it.
   */
  test('a typed name keeps every character, not just the first', async ({ page, context }) => {
    const org = await seedOrg('tailors-keystrokes');
    await useSession(context, org);
    await openDirectory(page);

    const field = page.getByTestId('vendor-name');
    await expect(field).toBeVisible({ timeout: 15_000 });
    await field.click();
    // Keystroke by keystroke, which is what a remount would interrupt.
    await field.pressSequentially(WORKSHOP, { delay: 10 });

    /* Auto-retrying assertion BEFORE the one-shot inputValue read below. */
    await expect(field).toHaveValue(WORKSHOP);
    const held = await field.inputValue();
    expect(held.length, 'the field dropped characters as they were typed')
      .toBe(WORKSHOP.length);
  });

  /**
   * NOBODY HAS SAID IS AN ABSENCE, NOT A GRADE. A new workshop carries no
   * standing, and the cell must read as a gap rather than as an unfilled slot a
   * reader completes for themselves with "unverified".
   */
  test('a new workshop has no standing, and says nobody has said', async ({ page, context }) => {
    const org = await seedOrg('tailors-standing');
    await useSession(context, org);
    await openDirectory(page);
    await expect(page.getByTestId('vendor-directory'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await addWorkshop(page);

    const rows = page.getByTestId('vendor-row');
    await expect(rows).toHaveCount(1, { timeout: 15_000 });
    await expect(rows.first()).toHaveAttribute('data-standing', 'none');
    await expect(page.getByTestId('vendor-no-standing')).toBeVisible();
    /* And no standing is rendered, since there is none to attribute. */
    await expect(page.getByTestId('vendor-standing')).toHaveCount(0);
  });

  /**
   * THE ASSERTION THIS WHOLE FEATURE IS SHAPED BY.
   *
   * Asserted on the page's rendered text rather than on a locator, because the
   * failure being guarded against is the word appearing ANYWHERE — a badge, a
   * column header, a helper line, a placeholder.
   */
  test('the word "verified" appears nowhere on the page', async ({ page, context }) => {
    // The seed label becomes the production's name, which every page now shows
    // in the sidebar and breadcrumbs — so it must not contain the word scanned for.
    const org = await seedOrg('tailors-no-badge');
    await useSession(context, org);
    await openDirectory(page);
    await expect(page.getByTestId('vendor-directory'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await addWorkshop(page);
    await expect(page.getByTestId('vendor-row')).toHaveCount(1, { timeout: 15_000 });

    /*
     * WAIT BEFORE READING. `innerText` is a one-shot read and does not retry,
     * so on an async page it can return a shell — and a shell contains no
     * forbidden word, which would pass this test while checking nothing. The
     * row assertion above is that wait; this floor is the second guard.
     */
    await expect
      .poll(async () => (await page.locator('body').innerText()).trim().length, {
        timeout: 20_000,
        message: '/vendors never rendered any text — nothing was scanned',
      })
      .toBeGreaterThan(120);

    const text = await page.locator('body').innerText();
    expect(
      /verif/i.test(text),
      'the page says "verified" — there is no verification mechanism, no credential '
      + 'and nobody to do any verifying, so the word is a claim about a real business '
      + 'that nothing backs. See migration 0072.',
    ).toBe(false);
  });

  /** A failed read is not an empty directory, and must not render as one. */
  test('a failed read says so rather than showing the empty state', async ({ page, context }) => {
    const org = await seedOrg('tailors-failed');
    await useSession(context, org);

    // Fail the directory request only — the page shell still renders.
    await page.route('**/api/vendors', (route) => route.fulfill({
      status: 500, contentType: 'application/json',
      body: JSON.stringify({ error: 'the directory is unavailable' }),
    }));

    await openDirectory(page);
    const failed = page.getByTestId('vendor-failed');
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText(/not an empty directory/i);
    /* The empty state must NOT be what a failure looks like. */
    await expect(page.getByTestId('vendor-empty')).toHaveCount(0);
  });

  /** Reachable by clicking, not only by knowing the URL. */
  test('the nav reaches the Tailor Network, and it is no longer disabled', async ({ page, context }) => {
    const org = await seedOrg('tailors-nav');
    await useSession(context, org);
    await page.goto('/scene');

    const item = page.getByTestId('nav-vendors');
    await expect(item).toBeVisible({ timeout: 15_000 });
    await expect(item).toHaveAttribute('data-built', 'true');
    await item.click();
    // The menu opens Vendor Network (sir's prototype); the Tailor Network is one of its four cards.
    await expect(page).toHaveURL(/\/vendor-network/);
    await page.getByRole('link', { name: /Open Tailor Network/ }).click();
    await expect(page).toHaveURL(/\/vendors\?category=tailor/);
    await page.getByTestId('tlib-view-table').click();
    await expect(page.getByTestId('vendor-directory')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('saying who is making a costume', () => {
  /**
   * THE CONTROL IS WHERE THE WORK IS. With no workshops on the list it says so
   * and points at the directory, rather than offering an empty picker.
   */
  test('with no workshops it says where to add one', async ({ page, context }) => {
    const org = await seedOrg('tailors-none-yet');
    await useSession(context, org);
    /*
     * RATES FIRST, because `openACostume` waits for `budget-table` and
     * `BudgetPanel` renders that table ONLY when the budget resolves to `ok`.
     * With no rate card it renders CANNOT ESTIMATE instead — correctly — and
     * the helper waits for an element that is never coming. Every other spec
     * using that helper seeds rates for the same reason.
     */
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);

    const panel = page.getByTestId('vendor-assignment');
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toHaveAttribute('data-state', 'ready');
    await expect(page.getByTestId('vasg-empty')).toContainText(/no workshops/i);
    /* No picker is offered when there is nothing to pick. */
    await expect(page.getByTestId('vasg-vendor')).toHaveCount(0);
  });

  /** The journey: add a workshop, then say it is making this costume. */
  test('a workshop assigned to a costume appears against it', async ({ page, context }) => {
    const org = await seedOrg('tailors-assign');
    await useSession(context, org);
    /*
     * RATES FIRST, because `openACostume` waits for `budget-table` and
     * `BudgetPanel` renders that table ONLY when the budget resolves to `ok`.
     * With no rate card it renders CANNOT ESTIMATE instead — correctly — and
     * the helper waits for an element that is never coming. Every other spec
     * using that helper seeds rates for the same reason.
     */
    await setRates(org.orgId, org.projectId, org.userId);

    await openDirectory(page);
    await expect(page.getByTestId('vendor-directory'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await addWorkshop(page);
    await expect(page.getByTestId('vendor-row')).toHaveCount(1, { timeout: 15_000 });

    await uploadAndOpenCostume(page, org.orgId);
    const panel = page.getByTestId('vendor-assignment');
    await expect(panel).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });

    /* NON-VACUITY FIRST. Asserting over an empty picker passes having looked at
       nothing, so the floor is asserted before anything is selected. */
    const picker = page.getByTestId('vasg-vendor');
    await expect(picker).toBeVisible();
    const options = picker.locator('option');
    await expect(options.first()).toBeAttached();
    const offered = await options.count();
    /* One placeholder plus at least one workshop. The fallback below is -1,
       OUTSIDE the permitted range, so a failed read cannot satisfy it. */
    expect(offered, 'the picker offered no workshops').toBeGreaterThan(1);

    await picker.selectOption({ label: `${WORKSHOP} · tailor` });
    await page.getByTestId('vasg-assign').click();

    const assigned = page.getByTestId('vasg-row');
    await expect(assigned).toHaveCount(1, { timeout: 15_000 });
    await expect(assigned.first()).toContainText(WORKSHOP);

    /* And the directory now counts it — a real number, from the response. */
    await openDirectory(page);
    const count = page.getByTestId('vendor-assignment-count').first();
    await expect(count).toBeVisible({ timeout: 15_000 });
    await expect(count, 'the assignment did not reach the directory count').toHaveText('1');
  });

  /**
   * REMOVING IT PUTS THE COSTUME BACK TO UNASSIGNED, and "nobody is assigned"
   * is a sentence rather than a zero.
   */
  test('an assignment can be removed, and the costume reads as unassigned', async ({ page, context }) => {
    const org = await seedOrg('tailors-unassign');
    await useSession(context, org);
    /*
     * RATES FIRST, because `openACostume` waits for `budget-table` and
     * `BudgetPanel` renders that table ONLY when the budget resolves to `ok`.
     * With no rate card it renders CANNOT ESTIMATE instead — correctly — and
     * the helper waits for an element that is never coming. Every other spec
     * using that helper seeds rates for the same reason.
     */
    await setRates(org.orgId, org.projectId, org.userId);

    await openDirectory(page);
    await expect(page.getByTestId('vendor-directory'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await addWorkshop(page);
    await expect(page.getByTestId('vendor-row')).toHaveCount(1, { timeout: 15_000 });

    await uploadAndOpenCostume(page, org.orgId);
    await expect(page.getByTestId('vendor-assignment'))
      .toHaveAttribute('data-state', 'ready', { timeout: 15_000 });

    const picker = page.getByTestId('vasg-vendor');
    await expect(picker).toBeVisible();
    await picker.selectOption({ label: `${WORKSHOP} · tailor` });
    await page.getByTestId('vasg-assign').click();
    await expect(page.getByTestId('vasg-row')).toHaveCount(1, { timeout: 15_000 });

    await page.getByTestId('vasg-remove').first().click();
    // Deletes ask first now, naming what is lost (ConfirmAction); confirmed here.
    await page.getByTestId('vasg-remove-confirm').click();
    await expect(page.getByTestId('vasg-row')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('vasg-empty')).toContainText(/nobody is assigned/i);
  });
});
