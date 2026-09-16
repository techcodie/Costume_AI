/**
 * A DESIGNER ANSWERS THE QUESTION, AND THE ANSWER STICKS.
 *
 * ── WHY THIS IS AN E2E AND NOT A UNIT TEST ──
 *
 * The rule is unit-tested in the parser and the write path is tested against
 * the API. What neither covers is the thing that actually has to work: a person
 * looking at a scene, seeing a question, pressing a button, and the header
 * changing. Migrations 0056 and 0057 shipped a vocabulary; a vocabulary nobody
 * can reach is indistinguishable from one that does not work, and that is the
 * failure mode this file exists for.
 *
 * ── THE SCENE IS FOUND BY WHAT IT OFFERS, NOT BY ITS POSITION ──
 *
 * Not "the second card". A card index is a position in a list this test did not
 * sort, and every positional read in this repo has eventually addressed the
 * wrong row. The scene with an open transition is found by asking each scene
 * whether it HAS one — which is also exactly what a designer does.
 */
import { expect, test, type Page } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/**
 * 2 of 2 headings timed, one candidate day, ONE open `NIGHT -> NIGHT`.
 * Regime 3 in `docs/story-day.md` §8 — the case the correction flow is for.
 */
const FIXTURE = 'text-short-excerpt.txt';

async function loadFixture(page: Page): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
  await expectBreakdown(page);
}

/**
 * Select the scene that carries an open transition, and return its SCENE ID.
 *
 * The id is the handle, never the card's position: recording a correction
 * reloads the breakdown and resets the selection to the first scene, so the
 * caller has to come back to this scene afterwards — and coming back by index
 * is the read this repo bans everywhere.
 */
async function selectTheOpenScene(page: Page): Promise<string> {
  const cards = page.getByTestId('scene-card');
  await expect(cards.first(), 'no scene cards rendered').toBeVisible({ timeout: 15_000 });
  const total = await cards.count();
  expect(total, 'a one-scene fixture has no transition at all').toBeGreaterThan(1);

  for (let i = 0; i < total; i += 1) {
    await cards.nth(i).click();
    /*
     * A ONE-SHOT READ WOULD DECIDE THIS WRONG. `getAttribute` does not retry,
     * so reading before the panel renders returns null and the loop moves on —
     * skipping the very scene it is looking for and then failing with "no open
     * transition", which is a true sentence about the wrong thing.
     */
    await expect(page.getByTestId('panel-slug')).toBeVisible({ timeout: 15_000 });
    const bar = page.getByTestId('story-day-bar');
    if (await bar.count() === 0) continue;
    if (await bar.getAttribute('data-state') !== 'open') continue;
    const id = await page.getByTestId('scene-panel').getAttribute('data-scene-id');
    expect(id, 'the panel must expose the scene it is showing').toBeTruthy();
    return id ?? '';
  }
  throw new Error(
    `no scene in ${FIXTURE} offers an open transition — nothing below is a test`,
  );
}

/**
 * Come back to a scene BY ITS ID after the breakdown reloaded.
 *
 * Recording an operation re-reads the breakdown and the studio selects the
 * first scene again. That is the studio's behaviour, not a bug this test should
 * work around silently — so the return trip is explicit and by identity.
 */
async function reselect(page: Page, sceneId: string): Promise<void> {
  const card = page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`);
  await expect(card, 'the corrected scene must still be in the breakdown')
    .toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', sceneId);
}

test.describe('correcting a story day', () => {
  test('SAME NIGHT settles the transition, and the header stops calling it open', async ({
    page, context,
  }) => {
    const org = await seedOrg('story-day-same-night');
    await useSession(context, org);
    await loadFixture(page);

    // The starting state, asserted rather than assumed — if the fixture ever
    // stops being regime 3 this fails here rather than three steps later.
    await expect(page.getByTestId('story-day-header'))
      .toHaveAttribute('data-regime', 'one-day-exposed');
    await expect(page.getByTestId('story-day-detail'))
      .toHaveText(/the script leaves 1 transition open/);

    const sceneId = await selectTheOpenScene(page);
    await expect(page.getByTestId('story-day-question'))
      .toContainText(/does not say whether a night passed/);

    await page.getByTestId('story-day-same-night').click();

    /*
     * THE HEADER MOVES FIRST, and it is the assertion that matters: a settled
     * day stops counting as exposed, which is what stops §5 asking the same
     * question on every report.
     */
    await expect(page.getByTestId('story-day-header'))
      .toHaveAttribute('data-regime', 'one-day-settled');

    // And the scene itself shows the answer back. Reached by id, because the
    // write reloaded the breakdown and the studio reselected the first scene.
    await reselect(page, sceneId);
    await expect(page.getByTestId('story-day-settled'), 'the answer must be shown back')
      .toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByTestId('story-day-detail'),
      'settled and never-tested both render zero open transitions; they are not the same fact',
    ).toHaveText(/you settled 1 transition/);
    await expect(page.getByTestId('story-day-summary'),
      'settling a night does not change the day count')
      .toHaveText('1 day, assumed');
  });

  test('the answer SURVIVES a reload — it is in the log, not in the page', async ({
    page, context,
  }) => {
    const org = await seedOrg('story-day-persists');
    await useSession(context, org);
    await loadFixture(page);
    await selectTheOpenScene(page);
    await page.getByTestId('story-day-same-night').click();
    await expect(page.getByTestId('story-day-header'))
      .toHaveAttribute('data-regime', 'one-day-settled');

    await page.reload();
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await expectBreakdown(page);

    // Read back from the operation log through the API, resolved by derived
    // key. A row-id reference would have looked identical here and broken on
    // the next re-parse.
    await expect(page.getByTestId('story-day-header'))
      .toHaveAttribute('data-regime', 'one-day-settled');
    await expect(page.getByTestId('story-day-detail')).toHaveText(/you settled 1 transition/);
  });

  test('A NEW DAY is rendered as CHOSEN, and never as something the script said', async ({
    page, context,
  }) => {
    const org = await seedOrg('story-day-new-day');
    await useSession(context, org);
    await loadFixture(page);
    const sceneId = await selectTheOpenScene(page);

    await page.getByTestId('story-day-new-day').click();

    /*
     * THE GUARANTEE. `observed` is a claim about the SCRIPT that a reader can
     * go and check; this is a claim about the STORY. Rendering one as the other
     * would put words in the writer's mouth — the same line `specified` and
     * `chosen` hold everywhere else in this product.
     */
    await expect(page.getByTestId('story-day-header'))
      .toHaveAttribute('data-regime', 'boundaries');
    await reselect(page, sceneId);
    await expect(page.getByTestId('story-day-chosen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('story-day-summary')).toHaveText('2 days');
    await expect(
      page.getByTestId('story-day-detail'),
      'a corrected boundary must be counted apart from an observed one',
    ).toHaveText(/0 from observed boundaries, 1 you recorded, 1 assumed/);

    const bar = await page.getByTestId('story-day-bar').innerText();
    expect(bar, 'the panel must attribute the boundary to the person, not the page')
      .toContain('You said');
    expect(bar, 'and must never present it as something the script specified')
      .not.toMatch(/the script (says|specifies|states)/i);
  });

  test('nothing about story day is styled as a failure', async ({ page, context }) => {
    /*
     * An open NIGHT -> NIGHT is a property of the SCREENPLAY, not a shortfall
     * of the parser. If the question ever acquires warning treatment this
     * fails — the tool would be blaming itself for what the writer did not
     * write.
     */
    const org = await seedOrg('story-day-not-an-error');
    await useSession(context, org);
    await loadFixture(page);
    await selectTheOpenScene(page);

    const classes = await page.getByTestId('story-day-bar').evaluate((el) => {
      const seen: string[] = [];
      for (const node of [el, ...el.querySelectorAll('*')]) {
        seen.push((node as HTMLElement).className || '');
      }
      return seen.join(' ');
    });
    expect(classes, 'the question must not be styled as a failure')
      .not.toMatch(/warn|error|danger/i);
  });
});
