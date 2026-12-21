/**
 * TWO WORKSPACES, AND THE SEAM BETWEEN THEM.
 *
 * The valuable assertions are not "the page loads". They are the properties the
 * split exists to buy:
 *
 *   - the wardrobe is on ONE page. A second rendering of one budget would
 *     eventually disagree with the first, and nothing on screen would say which
 *     was right.
 *   - each page states its own provenance ONCE. That is only possible because
 *     they are separate: one page mixing parser output and model output has to
 *     re-make the labelling per panel.
 *   - the costume page resolves its own draft. It shares no client state with
 *     Scene Studio, deliberately — a breakdown is computed on read, so a cache
 *     would be a second source of truth for a thing designed to have one.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('scene studio and the costume workspace are separate', () => {
  test('the wardrobe renders on /costume and NOT on /scene', async ({ page, context }) => {
    const org = await seedOrg('split-one-home');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // ONE HOME. Not hidden on /scene — absent from it.
    await expect(page.getByTestId('budget-panel')).toHaveCount(0);
    await expect(page.getByTestId('budget-cannot-estimate')).toHaveCount(0);
    // And a way to reach it, rather than a duplicate of it.
    await expect(page.getByTestId('to-costume')).toBeVisible();

    await page.goto('/costume');
    await expect(page.getByTestId('costume-workspace')).toBeVisible();
    // CANNOT ESTIMATE, because this project has entered no rates — the real
    // state, reached on the real page.
    await expect(page.getByTestId('budget-cannot-estimate')).toBeVisible({ timeout: 15_000 });
  });

  /**
   * THE ARGUMENT FOR THE SPLIT THAT IS NOT ABOUT FILE SIZE.
   *
   * design/README.md claims the parser finds the scenes and the AI does not
   * cost the wardrobe. One page rendering both meant that claim had to be
   * re-made per panel. Two pages state it once each.
   */
  test('each page states its own provenance', async ({ page, context }) => {
    const org = await seedOrg('split-provenance');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    // Scene Studio is parser output, and carries no model output at all.
    await expect(page.getByTestId('scene-mood')).toHaveCount(0);

    await page.goto('/costume');
    const provenance = page.getByTestId('costume-provenance');
    await expect(provenance).toBeVisible();
    // It names what is structural and what a model did, in that order.
    await expect(provenance).toContainText(/structural/i);
    await expect(provenance).toContainText(/this production's rates/i);
    await expect(provenance).toContainText(/A model is involved in one thing only/i);
  });

  test('the costume page resolves its own draft, with no help from /scene', async ({ page, context }) => {
    const org = await seedOrg('split-own-draft');
    await useSession(context, org);

    // NEVER VISIT /scene. If the costume page depended on state left behind by
    // it, this is where that would show.
    await page.goto('/costume');
    await expect(page.getByTestId('costume-no-script')).toBeVisible();
    await expect(page.getByTestId('costume-no-script')).toContainText(/Upload a script/i);
  });

  /**
   * THE MODEL STEP, IN SIR'S SLOT. His file (10 December) puts "✦ Run AI
   * analysis" in the head, between Upload and Share. What a model writes here
   * is the scenes' moods and costume briefs — not the breakdown, which is the
   * parser's — so the button in his slot says that, and says it is a model's.
   *
   * What it will cover and what it will cost are still beside the button
   * before it can be pressed: the reason the gate exists at all.
   */
  test('the model step sits in the head, named for what a model writes, with its cost beside it', async ({ page, context }) => {
    const org = await seedOrg('split-seam');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // In the head's slot, and only there: one model step on the page.
    const slot = page.getByTestId('ss-model-slot');
    await expect(slot.getByTestId('analyze-bar')).toBeVisible();
    await expect(page.getByTestId('analyze-bar')).toHaveCount(1);
    await expect(page.getByTestId('ss-hero').getByTestId('analyze-bar')).toHaveCount(1);

    // Named for what it writes, and marked as a model's — never "analysis" of the script.
    const run = page.getByTestId('analyze-run');
    await expect(run).toHaveText('✦ Write moods and costume briefs (model)');
    await expect(run).not.toContainText(/\bAI\b/);

    // THE COST IS ON SCREEN BEFORE THE BUTTON CAN BE PRESSED.
    await expect(page.getByTestId('analyze-cost')).toBeVisible();
    await expect(page.getByTestId('analyze-cost')).toContainText(/\d+ scenes? · /);
  });

  // The Costume Workspace left the sidebar for Scene Studio's fourth tab
  // (Update 2, Prompt 2b); the sidebar's Scene Studio stays lit on it.
  test('the nav reaches both, and both are built', async ({ page, context }) => {
    const org = await seedOrg('split-nav');
    await useSession(context, org);
    await page.goto('/costume');

    const costume = page.locator('[data-testid="scene-tab"][data-tab="costume"]');
    await expect(costume).toHaveAttribute('href', /^\/costume/);
    await expect(costume).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('nav-scene')).toHaveAttribute('href', '/scene');
    await expect(page.getByTestId('nav-scene')).toHaveAttribute('aria-current', 'page');
  });
});
