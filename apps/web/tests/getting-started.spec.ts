/**
 * A BRAND-NEW ORGANISATION LANDS ON HOME, STARTS THE SAMPLE IN ONE CLICK, AND
 * SEES THE CHECKLIST UPDATE.
 *
 * Fresh org per test — `CLAUDE.md`: a fresh org is its own test surface, and
 * this is exactly the page a fresh org sees first. Rows are found by their
 * `data-item` identity, never by position.
 *
 * Also the sample script's own claim: the parser's scene and speaking-character
 * counts are the ones written into it (`lib/sample.ts`). Counts, never script
 * text — a screenplay repeats itself, so text proves nothing about identity.
 */
import { expect, test } from '@playwright/test';

import { SAMPLE_SCRIPT } from '../lib/sample';
import { expectBreakdown, seedOrg, useSession } from './fixtures';

test.describe('first run', () => {
  test('a brand-new org sees what the app does, the three steps and the checklist', async ({ page, context }) => {
    const org = await seedOrg('first-run');
    await useSession(context, org);

    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('home-lede')).toBeVisible();
    await expect(page.getByTestId('home-steps').locator('li')).toHaveCount(3);
    await expect(page.getByTestId('home-upload')).toHaveAttribute('href', '/scene');
    await expect(page.getByTestId('home-sample')).toBeVisible();

    const checklist = page.getByTestId('checklist');
    await expect(checklist).toBeVisible();
    const item = (key: string) => checklist.locator(`[data-item="${key}"]`);
    await expect(item('script')).toHaveAttribute('data-state', 'todo');
    await expect(item('measured')).toHaveAttribute('data-state', 'todo');
    await expect(item('rates')).toHaveAttribute('data-state', 'todo');
    // No stage rows before a script: there is no draft to have stages.
    await expect(checklist.locator('[data-item^="stage-"]')).toHaveCount(0);
  });

  test('one click starts the sample, and the checklist updates', async ({ page, context }) => {
    const org = await seedOrg('first-run-sample');
    await useSession(context, org);

    await page.goto('/dashboard');
    await page.getByTestId('home-sample').click();
    await expect(page).toHaveURL(/\/scene\?sample=1/);
    await expectBreakdown(page);
    await expect(page.getByTestId('scene-count')).toHaveText(`${SAMPLE_SCRIPT.scenes} scenes`);
    // A confident parse with no warning folds its format bar to one line.
    await expect(page.getByTestId('profile-strip')).toHaveAttribute('data-folded', 'true');

    await page.goto('/characters');
    await expect(page.getByTestId('character-card')).toHaveCount(SAMPLE_SCRIPT.speakingCharacters);

    await page.goto('/dashboard');
    // The sample button is gone once the production has a script.
    await expect(page.getByTestId('home-sample')).toHaveCount(0);
    const checklist = page.getByTestId('checklist');
    await expect(checklist.locator('[data-item="script"]')).toHaveAttribute('data-state', 'done');
    await expect(checklist.locator('[data-item="stage-parsed"]')).toHaveAttribute('data-state', 'done');
    await expect(checklist.locator('[data-item="measured"]'))
      .toContainText(`0 of ${SAMPLE_SCRIPT.speakingCharacters}`);
  });

  test('a stale sample link does not add a sample to a production that has a script', async ({ page, context }) => {
    const org = await seedOrg('first-run-stale');
    await useSession(context, org);
    await page.goto('/scene?sample=1');
    await expectBreakdown(page);
    await page.goto('/scene?sample=1');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    const drafts = await (await page.request.get('/api/drafts')).json() as { scripts: unknown[] };
    expect(drafts.scripts).toHaveLength(1);
  });

  test('the checklist can be hidden and brought back from Help', async ({ page, context }) => {
    const org = await seedOrg('first-run-hide');
    await useSession(context, org);
    await page.goto('/dashboard');
    await page.getByTestId('checklist-hide').click();
    await expect(page.getByTestId('checklist')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('checklist-hidden')).toBeVisible();

    await page.getByTestId('help-button').click();
    await expect(page.getByTestId('help-panel')).toBeVisible();
    await page.getByTestId('help-show-checklist').click();
    await expect(page.getByTestId('checklist')).toBeVisible();
  });

  test('the tour is offered once, can be skipped, and never covers the page', async ({ page, context }) => {
    const org = await seedOrg('first-run-tour');
    await useSession(context, org);
    await page.goto('/dashboard');
    await expect(page.getByTestId('tour-offer')).toBeVisible();
    await page.getByTestId('tour-start').click();
    await expect(page.getByTestId('tour-step')).toBeVisible();
    // Not modal: the page under it still takes clicks.
    await expect(page.getByTestId('home-upload')).toBeEnabled();
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour-step')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('tour-offer')).toHaveCount(0);
  });

  test('Home offers to continue on the last page visited', async ({ page, context }) => {
    const org = await seedOrg('first-run-continue');
    await useSession(context, org);
    await page.goto('/vendors');
    await expect(page.getByTestId('nav-vendors')).toHaveAttribute('aria-current', 'page');
    // aria-current is server-rendered; the visit is recorded after hydration.
    await expect.poll(() => page.evaluate(() => window.localStorage.getItem('costumeai.lastVisit')))
      .toContain('"path":"/vendors"');
    await page.goto('/dashboard');
    await expect(page.getByTestId('home-continue')).toHaveAttribute('href', '/vendors');
  });
});
