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

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/**
 * 2 of 2 headings timed, one candidate day, ONE open `NIGHT -> NIGHT`.
 * Regime 3 in `docs/story-day.md` §8 — the case the correction flow is for.
 */
const FIXTURE = 'text-short-excerpt.txt';
/** Its scene count, as the parser's corpus expectation records it. */
const SCENES = 2;

async function loadFixture(page: Page): Promise<void> {
  // The scene's reading view, "Full script & breakdown" (sir's ss-14), is what this spec reads.
  await page.goto('/scene?view=script');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
  await expectBreakdown(page);
}

/**
 * Select the scene that carries an open transition, and return its SCENE ID.
 *
 * The id is the handle, never the card's position: recording a correction
 * reloads the breakdown, and the caller checks the panel stayed on THIS scene.
 */
async function selectTheOpenScene(page: Page): Promise<string> {
  const cards = page.getByTestId('scene-card');
  await expect(cards.first(), 'no scene cards rendered').toBeVisible({ timeout: 15_000 });
  // The count is awaited (it retries) before the collection is read: the
  // fixture parses to SCENES scenes, and the strip draws up to eight before it
  // measures. Each card names its scene, and the walk goes by those names.
  await expect(cards, `${FIXTURE} parses to ${SCENES} scenes`).toHaveCount(SCENES);
  const ids = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-scene-id') ?? ''));
  expect(ids, 'the cards read are the cards counted').toHaveLength(SCENES);
  expect(ids.every((id) => id !== ''), 'every card must expose the scene it shows').toBe(true);

  const panel = page.getByTestId('scene-panel');
  for (const id of ids) {
    await page.locator(`[data-testid="scene-card"][data-scene-id="${id}"]`).click();
    /*
     * WAIT FOR THE PANEL TO BE ON *THIS* SCENE BEFORE READING IT. The reads
     * below do not retry. Waiting for `panel-slug` to be visible proved nothing
     * after the first card — the previous scene's panel was still visible — so
     * they could describe the scene just left: skip the one being looked for
     * and fail with "no open transition", a true sentence about the wrong
     * thing. The panel's scene id is the identity, and this expect retries.
     */
    await expect(panel, 'the panel must move to the scene that was clicked')
      .toHaveAttribute('data-scene-id', id, { timeout: 15_000 });
    // The bar is drawn inside the panel in the same render, so it is settled now.
    const bar = panel.getByTestId('story-day-bar');
    if (await bar.count() === 0) continue;
    if (await bar.getAttribute('data-state') !== 'open') continue;
    return id;
  }
  throw new Error(
    `no scene in ${FIXTURE} offers an open transition — nothing below is a test`,
  );
}

/**
 * The panel is still on the corrected scene after the breakdown reloaded.
 *
 * Recording an operation re-reads the breakdown. The studio used to select the
 * first scene again at that point, so the answer a designer had just given was
 * written and never shown; this file used to click back to the scene to see it.
 * Now the staying is asserted, because it is the behaviour a person relies on.
 */
async function expectStillOn(page: Page, sceneId: string): Promise<void> {
  await expect(page.getByTestId('scene-panel'), 'an edit must not move the panel to another scene')
    .toHaveAttribute('data-scene-id', sceneId);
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

    // And the scene itself shows the answer back, without anybody going to find it.
    await expectStillOn(page, sceneId);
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
    await expectStillOn(page, sceneId);
    await expect(page.getByTestId('story-day-chosen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('story-day-summary')).toHaveText('2 days');
    await expect(
      page.getByTestId('story-day-detail'),
      'a corrected boundary must be counted apart from an observed one',
    ).toHaveText(/0 from observed boundaries, 1 you recorded, 1 assumed/);

    // Retrying reads, the positive one first: the negative is only checked on a
    // bar that already says `You said`, never on one that has not re-rendered.
    const bar = page.getByTestId('story-day-bar');
    await expect(bar, 'the panel must attribute the boundary to the person, not the page')
      .toContainText('You said');
    await expect(bar, 'and must never present it as something the script specified')
      .not.toContainText(/the script (says|specifies|states)/i);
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

    // The open question and both answers are drawn before the styles are read.
    const bar = page.getByTestId('story-day-bar');
    await expect(bar).toHaveAttribute('data-state', 'open');
    await expect(bar.getByTestId('story-day-question')).toBeVisible();
    await expect(bar.getByTestId('story-day-same-night')).toBeVisible();
    await expect(bar.getByTestId('story-day-new-day')).toBeVisible();
    const { nodes, classes } = await bar.evaluate((el) => {
      const seen: string[] = [];
      for (const node of [el, ...el.querySelectorAll('*')]) {
        seen.push((node as HTMLElement).className || '');
      }
      return { nodes: seen.length, classes: seen.join(' ') };
    });
    // Non-vacuity: the bar, its question and its two buttons were all read.
    expect(nodes, 'the bar was read before it drew its question').toBeGreaterThanOrEqual(4);
    expect(classes, 'the question must not be styled as a failure')
      .not.toMatch(/warn|error|danger/i);
  });
});
