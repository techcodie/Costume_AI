/**
 * §5 ASKS. IT NEVER ASSERTS.
 *
 * ── WHY THIS IS A TEST AND NOT A REVIEW NOTE ──
 *
 * The whole section was redesigned because the original version would have
 * asserted a defect on a population that was 74% circular. Getting the
 * direction right and then writing "contradiction" into the copy would put the
 * failure straight back, one layer out — and copy is exactly the layer that
 * drifts, because a sentence can be sharpened by somebody who never read the
 * measurement behind it.
 *
 * So the prohibition is enforced against the RENDERED TEXT, the same way
 * `story-day-correction.spec.ts` holds the panel to never saying "the script
 * says" about a boundary a person chose.
 *
 * The measurement it protects, from `docs/story-day.md` §5: the one shape that
 * could earn an assertion occurs **0 of 22 times across the corpus and 0 of 10
 * on the real scripts**, with the look-note channel at 0 of the 7 spanning
 * costumes that carry a note. There is nothing to assert.
 */
import { expect, test, type Page } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, setRates, useSession } from './fixtures';

/**
 * Words that ASSERT a defect. Every one of these tells a costume director they
 * have a problem, and spanning a story day is routinely a decision.
 */
const ASSERTIVE = [
  /contradict/i, /\berror\b/i, /\bdefect\b/i, /\bwrong\b/i, /\bmissed\b/i,
  /\bmissing\b/i, /\bshould have\b/i, /\bfailed?\b/i, /\binvalid\b/i,
  /\binconsistent\b/i, /\bviolat/i, /\bmust\b/i, /\bfix\b/i, /\bproblem\b/i,
];

async function workspace(page: Page, fixture: string, org: {
  orgId: string; projectId: string; userId: string;
}): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
  await expectBreakdown(page);
  await setRates(org.orgId, org.projectId, org.userId);
  await page.goto(at('/costume'));
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('§5 continuity questions', () => {
  /*
   * TWO FIXTURES, ONE PER BOUNDARY STATE. They are chosen from the measured
   * table in `docs/story-day.md` §8 rather than guessed, and the test asserts
   * which state it got rather than assuming the fixture still produces it.
   *
   *   pdf-standard.pdf   5 days, one open transition -> reaches `exposed`
   *   text-standard.txt  5 days, one open transition -> same rule, text path
   */
  for (const fixture of ['pdf-standard.pdf', 'text-standard.txt']) {
    test(`renders, and asserts nothing, on ${fixture}`, async ({ page, context }) => {
      const org = await seedOrg(`continuity-${fixture.replace(/\W/g, '-')}`);
      await useSession(context, org);
      await workspace(page, fixture, org);

      const panel = page.getByTestId('continuity');
      await expect(panel, 'the §5 panel must render even with nothing to ask')
        .toBeVisible({ timeout: 15_000 });
      await expect(panel).toHaveAttribute('data-state', 'loaded');

      /*
       * THE DENOMINATOR IS PRESENT WHATEVER THE COUNT. It is what makes the
       * number readable, and a zero denominator can never become a percentage
       * because it goes through the shared formatter.
       */
      await expect(page.getByTestId('continuity-count'))
        .toHaveText(/(\d+ of \d+ costumes|n\/a \(0 costumes\))/);

      // NOTHING ON THIS SURFACE ASSERTS. The whole panel, not just the questions.
      const text = await panel.innerText();
      for (const forbidden of ASSERTIVE) {
        expect(
          text,
          `§5 must ask, never assert — matched ${forbidden} in the rendered panel`,
        ).not.toMatch(forbidden);
      }

      await panel.screenshot({ path: `test-results/continuity-${fixture}.png` });
    });
  }

  test('a question names the span, the boundary and what the breakdown saw', async ({
    page, context,
  }) => {
    const org = await seedOrg('continuity-shape');
    await useSession(context, org);
    await workspace(page, 'pdf-standard.pdf', org);

    const questions = page.getByTestId('continuity-question');
    await expect(questions.first(), 'no question rendered — nothing below is a test')
      .toBeVisible({ timeout: 15_000 });
    const n = await questions.count();

    /*
     * BOTH BOUNDARY STATES, MEASURED RATHER THAN ASSUMED. `pdf-standard.pdf`
     * yields exposed + settled + settled (docs/story-day.md §5). Asserting both
     * are present means a fixture that stops covering one FAILS here, instead of
     * silently reducing this to a single-state test that still passes.
     */
    const seen = new Set<string>();
    for (let i = 0; i < n; i += 1) {
      const q = questions.nth(i);
      await expect(q).toBeVisible();
      const state = await q.getAttribute('data-boundary');
      expect(state, 'a question must declare which boundary state it is in')
        .toMatch(/^(settled|exposed)$/);

      await expect(q.getByTestId('continuity-who')).not.toBeEmpty();
      await expect(q.getByTestId('continuity-span'))
        .toContainText(/from day \d+ to day \d+/);
      // EVIDENCE, NOT A VERDICT.
      await expect(q.getByTestId('continuity-saw'))
        .toContainText(/What the breakdown saw/);
      // A QUESTION, in both states.
      await expect(q.getByTestId('continuity-ask')).toContainText(/\?/);

      /*
       * THE TWO STATES READ DIFFERENTLY, and the difference is what ELSE is
       * open — not how confident the tool is. On an exposed boundary the DAY is
       * unresolved too, and not saying so would assert the boundary in order to
       * ask about the costume.
       */
      if (state === 'exposed') {
        await expect(q.getByTestId('continuity-ask'))
          .toContainText(/day boundary is open too/);
        /*
         * UPDATED WITH THE COPY, AND DELIBERATELY NOT LOOSENED.
         *
         * This read `/whether a night passed/`, pinning a sentence that offered
         * three actions the panel had no control for. The line now names the
         * one action that exists and says where the story-day answer lives, so
         * the assertion follows it — same intent, which is that an exposed
         * boundary must not be presented as though only the costume were open.
         */
        await expect(q.getByTestId('continuity-answers'))
          .toContainText(/story-day question/);
      } else {
        await expect(q.getByTestId('continuity-ask'))
          .toContainText(/puts a night between these scenes/);
      }

      /*
       * AND NEITHER STATE MAY OFFER AN ACTION IT HAS NO CONTROL FOR. The panel
       * used to say "Confirm it" in both states, with nothing to click — the
       * defect this whole change exists to remove. Pinned here so the sentence
       * cannot come back while the control is still missing.
       */
      await expect(
        q.getByTestId('continuity-answers'),
        'the panel must not offer a confirm it cannot record',
      ).not.toContainText(/\bConfirm it\b/);

      if (state !== null && !seen.has(state)) {
        seen.add(state);
        await q.screenshot({ path: `test-results/continuity-question-${state}.png` });
      }
    }

    expect(
      [...seen].sort(),
      'pdf-standard.pdf is the fixture that covers BOTH boundary states; if it '
      + 'no longer does, this test has quietly become a single-state test',
    ).toEqual(['exposed', 'settled']);
  });

  test('an unread list is not an empty one', async ({ page, context }) => {
    /*
     * Rendered as empty, a failed fetch would tell a designer this draft has no
     * costume crossing a night — a claim about the SCRIPT produced by a broken
     * request. Same shape as the tag list, which caused a duplicate write.
     */
    const org = await seedOrg('continuity-unread');
    await useSession(context, org);
    await workspace(page, 'pdf-standard.pdf', org);

    await page.route('**/api/scripts/*/continuity', (route) => route.abort());
    await page.reload();
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });

    await expect(page.getByTestId('continuity-unavailable'))
      .toContainText(/UNKNOWN — not none/, { timeout: 15_000 });
  });
});
