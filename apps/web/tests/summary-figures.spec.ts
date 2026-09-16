/**
 * TWO FIGURES ON THE SUMMARY THAT WERE TRUE AND TRAVELLED BADLY.
 *
 * Neither of these was a wrong number. Premises really was 40 and Length really
 * was 89 5/8. Both are the kind of correct that gets copied into a schedule
 * without the sentence underneath, which is the failure being tested — so the
 * assertions are about what the FIGURE ITSELF carries, not about whether an
 * explanation exists somewhere on the page.
 *
 * Both branches use real corpus fixtures chosen because they genuinely produce
 * the two cases. `pdf-left-margin-numbered` has one suspected alias pair;
 * `pdf-standard` has none. A test that could only reach one branch would pass
 * while leaving the other unwritten.
 */
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

async function summaryFor(page: import('@playwright/test').Page, fixture: string): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
  await page.goto(at('/summary'));
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
}

/** The `<dd>` holding a figure, found through the `<dt>` that labels it. */
function figure(page: import('@playwright/test').Page, label: string) {
  return page.locator('.summary__figure', { has: page.locator(`dt:text-is("${label}")`) });
}

test.describe('the premises figure carries its own doubt', () => {
  test('renders a RANGE when premises may be aliases, not a flat number', async ({
    page, context,
  }) => {
    const org = await seedOrg('premises-range');
    await useSession(context, org);
    await summaryFor(page, 'pdf-left-margin-numbered.pdf');

    // The fixture must actually be in dispute, or the range assertion below is
    // vacuous — a flat number would satisfy "does not claim certainty" too.
    await expect(
      page.getByTestId('summary-aliases'),
      'this fixture was chosen because it HAS a suspected alias; if it no longer '
      + 'does, the range branch is untested and this test is measuring nothing',
    ).toBeVisible();

    const premises = figure(page, 'Premises');
    const headline = premises.locator('dd').first();

    // A range, both ends present, and NOT a bare integer.
    const text = ((await headline.textContent()) ?? '').trim();
    expect(text, 'the headline must be a range, not a flat count').toMatch(/^\d+–\d+$/);

    const [low, high] = text.split('–').map(Number);
    expect(low, 'the low end is the count with every suspicion true').toBeLessThan(high ?? 0);
    expect(low ?? 0).toBeGreaterThan(0);

    // The note quantifies the doubt rather than merely mentioning it.
    const note = premises.locator('.summary__review');
    await expect(note).toContainText(/% of the count is in dispute/);
    await expect(note, 'and says nothing was merged').toContainText(/Nothing is merged/);

    // The high end is the undisputed count — the same number the setups figure
    // and the alias list are computed from. If they disagreed, one of them is
    // inventing, and that is the whole class of bug this page exists to avoid.
    const listed = await page.getByTestId('summary-aliases').locator('li').count();
    expect(listed, 'at least one pair is listed for review').toBeGreaterThan(0);
    expect(
      (high ?? 0) - (low ?? 0),
      'the collapse cannot exceed one merge per listed group',
    ).toBeLessThanOrEqual(listed);
  });

  test('renders a flat number when nothing is in dispute', async ({ page, context }) => {
    const org = await seedOrg('premises-flat');
    await useSession(context, org);
    await summaryFor(page, 'pdf-standard.pdf');

    await expect(
      page.getByTestId('summary-aliases'),
      'this fixture was chosen because it has NO suspected aliases',
    ).toHaveCount(0);

    const headline = figure(page, 'Premises').locator('dd').first();
    const text = ((await headline.textContent()) ?? '').trim();
    expect(text, 'no aliases means no doubt to show, so no range').toMatch(/^\d+$/);

    // And no dispute copy anywhere on that figure. A permanently-present
    // caveat teaches a reader to skip it, which is how the flat number
    // travelled alone in the first place.
    await expect(figure(page, 'Premises').locator('.summary__review')).toHaveCount(0);
  });
});

test.describe('length and pages are related on the page', () => {
  test('says the two measure different things, with the ratio', async ({ page, context }) => {
    const org = await seedOrg('length-pages');
    await useSession(context, org);
    await summaryFor(page, 'pdf-standard.pdf');

    const length = figure(page, 'Length');
    const pages = figure(page, 'Pages');

    // Both figures are present and both claim a length in pages — which is
    // exactly why they need relating. If either disappears, this test should
    // fail rather than quietly stop checking the relation.
    await expect(length).toBeVisible();
    await expect(pages).toBeVisible();
    await expect(length.locator('dd').first()).toContainText(/pages/);

    const reconcile = length.locator('.summary__reconcile');
    await expect(reconcile, 'the relation must sit with the figure').toBeVisible();
    await expect(reconcile).toContainText(/% of the \d+ physical pages/);
    await expect(
      reconcile,
      'and must say they are different quantities — a bare ratio invites a reader '
      + 'to treat the gap as an error to be reconciled',
    ).toContainText(/measure different things/);

    // The percentage is a real ratio of the two figures on the page, not a
    // constant. Read the physical page count out of the sentence itself and
    // check the arithmetic closes.
    const said = (await reconcile.textContent()) ?? '';
    const match = /(\d+)% of the (\d+) physical pages/.exec(said);
    expect(match, `could not read the ratio out of: ${said}`).not.toBeNull();
    const percent = Number(match?.[1]);
    const physical = Number(match?.[2]);
    expect(percent).toBeGreaterThan(0);
    expect(percent, 'written content cannot exceed the paper it is printed on')
      .toBeLessThanOrEqual(100);

    const shown = (await pages.locator('dd').first().textContent()) ?? '';
    expect(
      Number(shown.replace(/[^\d]/g, '')),
      'the physical page count in the sentence must be the one in the grid',
    ).toBe(physical);
  });
});

test('spend is on the summary, inside the model fence', async ({ page, context }) => {
  const org = await seedOrg('summary-spend');
  await useSession(context, org);
  await summaryFor(page, 'pdf-standard.pdf');

  const meter = page.getByTestId('spend-meter');
  await expect(meter, 'the producer reads this page; the figure belongs on it')
    .toBeVisible({ timeout: 15_000 });

  /*
   * INSIDE the model block, not in the counting grid. Money is spent on model
   * calls, and a figure sitting among the parser's counts reads as something
   * the parser measured.
   */
  await expect(
    page.getByTestId('summary-model').getByTestId('spend-meter'),
  ).toHaveCount(1);
});
