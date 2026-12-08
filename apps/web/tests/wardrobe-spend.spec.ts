/**
 * WARDROBE SPEND, END TO END — entering an invoice and reading it back as
 * variance.
 *
 * PROPOSAL, specified in `docs/wardrobe-spend.md`. The API and migration halves
 * touch `apps/api/**` and `packages/**`, which are Ritik's.
 *
 * ── WHAT THIS PROVES THAT THE API TESTS DO NOT ──
 *
 * `apps/api/test/wardrobe-spend.test.ts` proves the routes. This proves there
 * is A WAY IN. `docs/condition-state.md` §10 is the worked example of the gap:
 * the table, the CHECKs, the price model and the API routes all shipped and
 * NOTHING ON ANY SCREEN COULD CREATE A ROW — every piece correct, the gap
 * between them, and from the only position a user occupies that is
 * indistinguishable from broken.
 *
 * So the spine of this file is one journey: open a costume, type an invoice,
 * see it on the costume, then see it on `/budget` as variance.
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
 *     design — a cue recurring on two pages is what a cue IS — so every
 *     locator is a `data-testid` and every quantity claim is a count.
 *  6. Every text field receives MORE THAN ONE character. A one-character test
 *     passes against the mutable-React-key bug this repo has already had, where
 *     the second keystroke went nowhere.
 *
 * The fixture is `pdf-standard.pdf`, which is what every other spec in this
 * suite uploads. A `.txt` fixture would drag an unvalidated upload path into a
 * test about money.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  clickSideItem, expectBreakdown, fixturePath, openACostume, RECORD_ITEMS, seedLooks, seedOrg,
  setRates, useSession,
} from './fixtures';

/** Paise. Multi-digit on purpose — see rule 6 in the header. */
const AMOUNT = '750000';
const PAYEE = 'Atelier Ltd';
const REFERENCE = 'INV-20260930-A';
const INVOICE_DATE = '2026-09-30';

/**
 * Upload the fixture and wait for the breakdown. Nothing more.
 *
 * `data-hydrated` is waited for because a server-rendered file input that
 * receives a `change` event before React attaches loses it — the event is not
 * queued, it is gone (`apps/web/README.md` rule 7).
 *
 * SEPARATE FROM OPENING A COSTUME, because three of the tests below only need
 * a parsed script to look at `/budget/actuals` and were paying for a costume walk they
 * never used — and one of them, the EXAMPLE RATES test, must NOT have a rate
 * card set, which opening a costume requires.
 */
async function uploadScript(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
}

/**
 * Upload, then stand on a costume that has a record.
 *
 * TWO PRECONDITIONS, NEITHER OF THEM UNDER TEST, and this spec had neither —
 * which is why every test using it timed out rather than failing on an
 * assertion. Both are what the other specs using `openACostume` already do:
 *
 *   RATES, because `openACostume` waits for `budget-table` and `BudgetPanel`
 *   renders that table ONLY when the budget resolves `ok`. With no rate card
 *   it renders CANNOT ESTIMATE instead — correctly — and the helper waits
 *   fifteen seconds for an element that is never coming. The caller sets them,
 *   because what the rates ARE matters to some of these tests.
 *
 *   GARMENTS, because `openACostume` walks every costume looking for one that
 *   renders a record and throws when none does. A look comes from the model
 *   and these suites run against the fake provider, which is refused for look
 *   extraction on purpose, so the rows are seeded.
 */
async function uploadAndOpenCostume(page: Page, orgId: string): Promise<void> {
  await uploadScript(page);

  const seeded = await seedLooks(page, orgId, RECORD_ITEMS);
  expect(seeded.count, 'no looks were seeded — nothing after this is a test')
    .toBeGreaterThan(0);

  await openACostume(page);
}

/**
 * Fill the entry form and submit.
 *
 * Every field gets more than one character, and `fill` is used rather than
 * `type` for the date input because a `type="date"` control takes a formatted
 * value rather than keystrokes.
 */
async function recordInvoice(page: Page, amount = AMOUNT): Promise<void> {
  await expect(page.getByTestId('wardrobe-amount')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('wardrobe-amount').fill(amount);
  await page.getByTestId('wardrobe-date').fill(INVOICE_DATE);
  await page.getByTestId('wardrobe-payee').fill(PAYEE);
  await page.getByTestId('wardrobe-reference').fill(REFERENCE);
  await page.getByTestId('wardrobe-save').click();
}

test.describe('recording what a costume cost', () => {
  /**
   * THE EMPTY STATE IS A REAL STATE, AND IT CARRIES ITS DENOMINATOR.
   *
   * "nothing invoiced yet" is a true sentence about a job not yet done. A bare
   * ₹0 would assert that a supplier billed nothing for this costume, which is a
   * claim about the production the ledger is not entitled to make.
   */
  test('a costume with no invoices says so, and does not render a zero', async ({ page, context }) => {
    const org = await seedOrg('spend-empty');
    await useSession(context, org);
    /* Rates first: `openACostume` waits for `budget-table`, which only
       renders once the budget resolves `ok`. */
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);

    const ledger = page.getByTestId('wardrobe-ledger');
    await expect(ledger).toBeVisible({ timeout: 15_000 });
    await expect(ledger).toHaveAttribute('data-state', 'ready');

    await expect(page.getByTestId('wardrobe-empty')).toContainText(/nothing invoiced yet/i);
    /* The total element must not exist at all — not merely read zero. Safe as a
       zero-count assertion because the panel above is already visible. */
    await expect(page.getByTestId('wardrobe-total')).toHaveCount(0);
  });

  /**
   * THE JOURNEY. A designer types an invoice where they stand, and it is there
   * afterwards.
   */
  test('an invoice typed on the costume detail is recorded and read back', async ({ page, context }) => {
    const org = await seedOrg('spend-write');
    await useSession(context, org);
    /* Rates first: `openACostume` waits for `budget-table`, which only
       renders once the budget resolves `ok`. */
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);

    await expect(page.getByTestId('wardrobe-ledger')).toHaveAttribute('data-state', 'ready', {
      timeout: 15_000,
    });
    await recordInvoice(page);

    /* AUTO-RETRYING FIRST. The row arrives when the reload resolves, so a
       count() here would ask before the answer exists. */
    const rows = page.getByTestId('wardrobe-row');
    await expect(rows).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId('wardrobe-total')).toBeVisible();
    /* The reference is a value the user typed, more than one character of it,
       and it must have survived the round trip intact. */
    await expect(rows.first()).toContainText(REFERENCE);
    await expect(rows.first()).toContainText(PAYEE);
    await expect(rows.first()).toHaveAttribute('data-current', 'true');
  });

  /**
   * A TEXT FIELD MUST HOLD MORE THAN ITS FIRST CHARACTER.
   *
   * The palette editor keyed its rows on the word being typed, so one keystroke
   * changed the React key, the row unmounted and the input lost focus — and a
   * test typing ONE character passed against it. This types the whole
   * reference and reads the field back.
   */
  test('a typed reference keeps every character, not just the first', async ({ page, context }) => {
    const org = await seedOrg('spend-keystrokes');
    await useSession(context, org);
    /* Rates first: `openACostume` waits for `budget-table`, which only
       renders once the budget resolves `ok`. */
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);

    const field = page.getByTestId('wardrobe-reference');
    await expect(field).toBeVisible({ timeout: 15_000 });
    await field.click();
    // Keystroke by keystroke, which is what a remount would interrupt.
    await field.pressSequentially(REFERENCE, { delay: 10 });

    /* Auto-retrying assertion BEFORE the one-shot inputValue read below. */
    await expect(field).toHaveValue(REFERENCE);
    const held = await field.inputValue();
    expect(held.length, 'the field dropped characters as they were typed')
      .toBe(REFERENCE.length);
  });

  /**
   * A REFUSAL RENDERS ONE REMEDY, the ParseErrorPanel shape. A generic failure
   * tells a designer nothing they can act on.
   */
  test('a refused entry names one remedy and records nothing', async ({ page, context }) => {
    const org = await seedOrg('spend-refusal');
    await useSession(context, org);
    /* Rates first: `openACostume` waits for `budget-table`, which only
       renders once the budget resolves `ok`. */
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);

    await expect(page.getByTestId('wardrobe-amount')).toBeVisible({ timeout: 15_000 });
    // A fractional paise is not a thing. More than one character, deliberately.
    await page.getByTestId('wardrobe-amount').fill('1234.56');
    await page.getByTestId('wardrobe-date').fill(INVOICE_DATE);
    await page.getByTestId('wardrobe-save').click();

    const error = page.getByTestId('wardrobe-save-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('wardrobe-save-remedy')).not.toBeEmpty();
    /* NOTHING WAS RECORDED. Safe as a zero-count assertion because the error
       panel above is already visible, so the page has certainly rendered. */
    await expect(page.getByTestId('wardrobe-row')).toHaveCount(0);
  });
});

test.describe('the Budgeting page', () => {
  /**
   * IT IS REACHABLE BY CLICKING, not only by knowing the URL. This item was
   * disabled since 2026-09-06 and a visible dead link costs the trust of the
   * working part.
   */
  // The plan (the design's Budget Calc) is at /budget/plan since the teacher's Budgeting page took /budget
  // (2 December 2026). His 7 December menu opens that page from the sidebar's Budgeting; it links to the overview,
  // whose first tabs are the overview itself and this production's Plan.
  test('the sidebar\'s Budgeting reaches the plan, and it is not disabled', async ({ page, context }) => {
    const org = await seedOrg('spend-nav');
    await useSession(context, org);
    await page.goto('/scene');

    const item = page.getByTestId('nav-budget');
    await expect(item).toHaveAttribute('data-built', 'true');
    await clickSideItem(page, 'budget');
    await expect(page).toHaveURL(/\/budget$/);
    await page.getByTestId('hb-budget-overview').click();
    await expect(page).toHaveURL(/\/budget\/overview/);
    await page.locator('[data-testid="budget-tab"][data-tab="plan"]').click();
    await expect(page).toHaveURL(/\/budget\/plan$/);
  });

  /**
   * THE DENOMINATOR IS ALWAYS THERE, and the count never exceeds it.
   *
   * `deriveCostumes`, never a count of stored rows — a stored look is a
   * DESCRIPTION and can outlive its subject.
   */
  test('coverage carries its denominator and the rate card it is priced against', async ({ page, context }) => {
    const org = await seedOrg('spend-coverage');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadAndOpenCostume(page, org.orgId);
    await recordInvoice(page);
    await expect(page.getByTestId('wardrobe-row')).toHaveCount(1, { timeout: 15_000 });

    await page.goto('/budget/actuals');
    const view = page.getByTestId('budgeting');
    await expect(view).toBeVisible({ timeout: 15_000 });

    const coverage = page.getByTestId('budgeting-coverage');
    await expect(coverage).toBeVisible();
    /* "N of M" — the denominator is what keeps the count honest. */
    await expect(coverage).toContainText(/of\s+\d+/);

    /* The basis of every difference on the page is stated on the page. */
    await expect(page.getByTestId('budgeting-basis')).toContainText(/rate card version/i);
  });

  /**
   * AN UNINVOICED COSTUME READS "not invoiced", NEVER A ZERO. A bare 0 would
   * say a supplier billed nothing for it.
   */
  test('a costume nobody has invoiced is an absence, not a zero', async ({ page, context }) => {
    const org = await seedOrg('spend-uninvoiced');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);

    await page.goto('/budget/actuals');
    await expect(page.getByTestId('budgeting')).toBeVisible({ timeout: 15_000 });

    const table = page.getByTestId('budgeting-table');
    await expect(table).toBeVisible({ timeout: 15_000 });

    /* NON-VACUITY FIRST. Asserting over an empty table passes having looked at
       nothing, so the floor is asserted before anything is read from it. */
    const rows = page.getByTestId('budgeting-row');
    await expect(rows.first()).toBeVisible();
    const seen = await rows.count();
    expect(seen, 'the variance table rendered no rows').toBeGreaterThan(0);

    /* Every row with no invoice says so in words. Counted, then compared —
       and the fallback is -1, OUTSIDE the permitted range, so a failed read
       cannot satisfy the comparison. */
    const uninvoiced = page.getByTestId('budgeting-uninvoiced');
    await expect(uninvoiced.first()).toBeVisible();
    const marked = await uninvoiced.count();
    expect(marked, 'no costume was marked as not invoiced').toBeGreaterThan(0);
    expect(marked, 'more rows are marked uninvoiced than exist').toBeLessThanOrEqual(seen);
  });

  /**
   * SEEDED RATES CARRY THEIR LABEL. A variance against example rates is
   * arithmetic, not a finding about this production — and `/costume` already
   * says so about the same card.
   */
  test('an example rate card is labelled as one', async ({ page, context }) => {
    const org = await seedOrg('spend-example-rates');
    await useSession(context, org);
    await uploadScript(page);

    await page.goto('/budget/actuals');
    const view = page.getByTestId('budgeting');
    await expect(view).toBeVisible({ timeout: 15_000 });

    /*
     * ONE OF TWO LEGITIMATE STATES, AND NEVER A THIRD. With the seeded card the
     * page compares and must carry the EXAMPLE RATES label; with no card at all
     * it must refuse with CANNOT COMPARE. Both are correct; a page showing a
     * difference with neither is not, and this fails loudly on that rather than
     * standing down.
     */
    await expect(view).toHaveAttribute('data-state', /^(ok|cannot_compare)$/, {
      timeout: 15_000,
    });
    const state = await view.getAttribute('data-state');
    if (state === 'ok') {
      await expect(page.getByTestId('budgeting-example-rates'))
        .toContainText(/EXAMPLE RATES/i);
    } else {
      await expect(page.getByTestId('budgeting-cannot-compare'))
        .toContainText(/CANNOT COMPARE/i);
      /* A refusal shows no difference figure at all. */
      await expect(page.getByTestId('budgeting-difference')).toHaveCount(0);
    }
  });

  /**
   * THE TWO KINDS OF MONEY DO NOT MEET ON THIS PAGE.
   *
   * `SpendMeter` is USD and org-wide, out of a table with no `script_id`. This
   * is the page where a reader is most primed to add two numbers together, so
   * the second number is not rendered here at all.
   */
  test('API spend does not appear on the money page', async ({ page, context }) => {
    const org = await seedOrg('spend-two-monies');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await uploadScript(page);

    await page.goto('/budget/actuals');
    await expect(page.getByTestId('budgeting')).toBeVisible({ timeout: 15_000 });
    /* The org-wide meter renders on /scene, /costume and /summary. Not here. */
    await expect(page.getByTestId('spend-meter')).toHaveCount(0);
  });
});
