/**
 * A BRAND-NEW ORGANISATION FINDS PRODUCTION HOME ONE TAB FROM WHERE IT LANDS,
 * STARTS THE SAMPLE IN ONE CLICK, AND SEES THE CHECKLIST UPDATE.
 *
 * Since navigation followed preview36, a designer lands on Designer House
 * (preview36's `designer-house` home), and Production Home — the page with
 * the three steps and the checklist — is Designer House's tab.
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
import { expectBreakdown, openHelp, seedOrg, useSession } from './fixtures';

test.describe('first run', () => {
  test('a brand-new org sees what the app does, the three steps and the checklist', async ({ page, context }) => {
    const org = await seedOrg('first-run');
    await useSession(context, org);

    await page.goto('/');
    await expect(page).toHaveURL(/\/designer$/);
    await page.getByTestId('designer-production-home').click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('home-lede')).toBeVisible();
    await expect(page.getByTestId('home-steps').locator('li')).toHaveCount(3);
    await expect(page.getByTestId('home-upload')).toHaveAttribute('href', '/scene');
    await expect(page.getByTestId('home-sample')).toBeVisible();

    const checklist = page.getByTestId('checklist');
    await expect(checklist).toBeVisible();
    // FOLDED BY DEFAULT (Update 2, Prompt 2b, C.7): one line, no rows, until
    // Show steps is pressed.
    await expect(checklist).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('checklist-count')).toHaveText(/^\d+ of \d+ done$/);
    await expect(page.getByTestId('checklist-item')).toHaveCount(0);
    await page.getByTestId('checklist-toggle').click();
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
    // The teacher's Characters list (2 December 2026): one card per character; this org has the one production.
    await expect(page.getByTestId('pc-character')).toHaveCount(SAMPLE_SCRIPT.speakingCharacters);

    await page.goto('/dashboard');
    // The sample button is gone once the production has a script.
    await expect(page.getByTestId('home-sample')).toHaveCount(0);
    const checklist = page.getByTestId('checklist');
    await page.getByTestId('checklist-toggle').click();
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
    await page.getByTestId('checklist-toggle').click();
    await page.getByTestId('checklist-hide').click();
    await expect(page.getByTestId('checklist')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('checklist-hidden')).toBeVisible();

    await openHelp(page);
    await expect(page.getByTestId('help-panel')).toBeVisible();
    await page.getByTestId('help-show-checklist').click();
    await expect(page.getByTestId('checklist')).toBeVisible();
  });

  /*
   * NEVER OFFERED ON LOAD (Update 2, Prompt 2b, C.7): the card that asked on a
   * first visit is gone. The tour starts from Help → Show me around.
   */
  test('the tour is never offered on load; it starts from Help, can be skipped, and never covers the page', async ({ page, context }) => {
    const org = await seedOrg('first-run-tour');
    await useSession(context, org);
    await page.goto('/dashboard');
    await expect(page.getByTestId('home-upload')).toBeVisible();
    await expect(page.getByTestId('tour-offer')).toHaveCount(0);
    await expect(page.getByTestId('tour-step')).toHaveCount(0);
    await openHelp(page);
    await page.getByTestId('help-start-tour').click();
    await expect(page.getByTestId('tour-step')).toBeVisible();
    // Not modal: the page under it still takes clicks.
    await expect(page.getByTestId('home-upload')).toBeEnabled();
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour-step')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('home-upload')).toBeVisible();
    await expect(page.getByTestId('tour-step')).toHaveCount(0);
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
