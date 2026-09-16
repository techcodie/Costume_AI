/**
 * §5 CAN NOW BE ANSWERED, NOT ONLY READ.
 *
 * ── WHAT THIS COVERS THAT `continuity-asks-only.spec.ts` DOES NOT ──
 *
 * That spec holds the panel to asking rather than asserting — it is about the
 * WORDS. This one is about whether the words correspond to anything: the panel
 * named three actions ("Confirm it, split the costume, or record whether a
 * night passed") and contained zero `onClick`. A costume director read an
 * instruction, found nothing to click, and had no way to tell an unfinished
 * tool from a broken one.
 *
 * So this asserts the whole path, not the button: a question exists, the
 * control splits, the correction reaches the LOG (not just the screen), the
 * log names who did it, and the question stops being asked.
 *
 * ── WHY THE QUESTION DISAPPEARS, WHICH IS THE PART WORTH KNOWING ──
 *
 * Nothing deletes it. `costume_split` is appended to the operation log and
 * `deriveCostumes` replays it, cutting the span at that scene. Both halves then
 * sit inside one story day, so `continuityQuestions` reaches
 * `if (first.index === last.index) continue` and never emits the question at
 * all. The panel re-reads and it is gone — because the condition that raised it
 * is false now, not because anything was dismissed.
 *
 * That distinction is why the assertion below is on the COSTUME KEY rather than
 * on the count: a count going down is also what dismissing would look like.
 */
import { expect, test, type Page } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, setRates, useSession } from './fixtures';

async function workspace(page: Page, org: {
  orgId: string; projectId: string; userId: string;
}): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await setRates(org.orgId, org.projectId, org.userId);
  await page.goto(at('/costume'));
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('answering a continuity question', () => {
  test('the split reaches the log, names its author, and the question stops being asked', async ({
    page, context,
  }) => {
    const org = await seedOrg('continuity-split');
    await useSession(context, org);
    await workspace(page, org);

    const panel = page.getByTestId('continuity');
    await expect(panel).toHaveAttribute('data-state', 'loaded');

    /*
     * NON-VACUITY FIRST. Every assertion below is about one question; with zero
     * questions they would all hold trivially and the test would pass having
     * exercised nothing. `toHaveCount` retries, so this is also the wait.
     */
    const questions = page.getByTestId('continuity-question');
    await expect(questions.first(), 'no continuity question on this fixture — nothing below is a test')
      .toBeVisible({ timeout: 15_000 });
    const before = await questions.count();
    expect(before, 'the fixture must raise at least one question').toBeGreaterThan(0);

    /*
     * IDENTITY, NOT POSITION. The row is found again after the write by its
     * costume key, never by index — a list that reorders would otherwise make
     * this assert about a different costume than the one clicked, and it would
     * still pass.
     */
    const split = page.getByTestId('continuity-split').first();
    await expect(split, 'the panel names a split; it must offer one').toBeVisible();
    const key = await split.getAttribute('data-costume');
    expect(key, 'the control must carry the costume it would split').toBeTruthy();

    await split.click();

    // THE QUESTION IS GONE — matched on the key that was clicked.
    await expect(
      page.locator(`[data-testid="continuity-question"]:has([data-costume="${key}"])`),
      'the split was recorded, so this span no longer crosses a day and the question must not be asked',
    ).toHaveCount(0, { timeout: 15_000 });

    /*
     * AND THE PANEL IS STILL THERE, still counting. A question vanishing
     * because the panel failed to load would satisfy the assertion above.
     */
    await expect(panel).toHaveAttribute('data-state', 'loaded');
    await expect(page.getByTestId('continuity-count'))
      .toHaveText(/(\d+ of \d+ costumes|n\/a \(0 costumes\))/);

    /*
     * THE CORRECTION IS IN THE LOG, NOT ONLY ON THE SCREEN. This is the half
     * that makes it a correction rather than a UI state: it replays onto the
     * next draft, it can be reverted, and it is attributed.
     */
    await page.goto(at('/history'));
    const entry = page.locator('[data-testid="history-entry"][data-kind="costume_split"]');
    await expect(entry.first(), 'the split must appear in the edit log')
      .toBeVisible({ timeout: 15_000 });
    await expect(entry.first()).toContainText('Costume split');
    // WHO. An unattributed correction is not one a second person can trust.
    await expect(
      entry.first().locator('.history__who'),
      'the log entry must name who made the correction',
    ).not.toBeEmpty();
  });
});
