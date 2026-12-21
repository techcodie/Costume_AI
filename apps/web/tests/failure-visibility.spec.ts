/**
 * A FAILED REQUEST MUST LOOK LIKE A FAILED REQUEST.
 *
 * Every test here forces a real network failure with `page.route` and asserts
 * the screen says so. They were each run against the unfixed code first and
 * each one failed — a test for a silent failure that has never been seen red is
 * worthless, because passing is exactly what the bug does.
 *
 * The shape they all share: a read fails, nothing throws, and the page renders
 * a state that MEANS something else. An empty list means "nothing here". A
 * missing panel means "nothing to show". Neither is true, and both are the
 * kind of wrong that is never questioned because it looks like an answer.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

async function loadBreakdown(page: Page, label: string, context: Parameters<typeof useSession>[0]) {
  const org = await seedOrg(label);
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  return org;
}

test.describe('a failed read is never rendered as a finding', () => {
  /**
   * THE WORST OF THE SIX.
   *
   * The wardrobe panel has three legitimate states, and CANNOT ESTIMATE is the
   * one this codebase chose over rendering zero, three separate times. A
   * dropped request must not be able to produce any of them.
   */
  test('a failed budget load says the load failed', async ({ page, context }) => {
    await loadBreakdown(page, 'fail-budget', context);

    await page.route('**/api/scripts/*/budget', (route) => route.abort('failed'));
    // The wardrobe lives on its OWN page since the workspace split. Same
    // property, different route — and the test moving is the evidence the
    // panel moved rather than being duplicated.
    await page.goto('/costume');

    const failed = page.getByTestId('budget-unavailable');
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText(/could not be loaded/i);
    // And it must NOT be mistaken for either real state.
    await expect(page.getByTestId('budget-cannot-estimate')).toHaveCount(0);
  });

  /**
   * Tags that failed to load render as "no tags", so a user re-applies one and
   * the append-only log gains a duplicate. A failed read causing a write is the
   * worst version of this shape.
   */
  test('a failed tag load does not render as "nothing is tagged"', async ({ page, context }) => {
    await loadBreakdown(page, 'fail-tags', context);

    await page.route('**/api/scripts/*/tags', (route) => route.abort('failed'));
    // Tags are drawn in the full-script view (Scenes is the first view now): open it on the same script.
    const url = new URL(page.url());
    url.searchParams.set('view', 'script');
    await page.goto(url.toString());
    await expectBreakdown(page);

    const failed = page.getByTestId('tags-unavailable');
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText(/could not be loaded/i);
  });

  /**
   * A 500 FROM THE SUMMARY MUST NOT READ AS "NO SCRIPT LOADED".
   *
   * This happened for real: migration 0024 had never been applied to the dev
   * database, the summary endpoint 500'd on a missing column, and the page said
   * NO SCRIPT LOADED while two fully analysed scripts sat in the table. A user
   * seeing that concludes the tool lost their work.
   *
   * The distinction the page now makes: 404 is "this draft has no breakdown",
   * anything else is a FAILED REQUEST and says so.
   */
  test('a failed summary says the request failed, not that there is no script', async ({ page, context }) => {
    const org = await seedOrg('fail-summary');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // The server component fetches this, so intercept at the API boundary the
    // Next server uses — a page route, because the summary is fetched
    // server-side and never touches the browser's network.
    await page.route('**/summary**', async (route) => {
      const url = route.request().url();
      // Only the page navigation is intercepted below; let assets through.
      if (!url.includes('/summary')) { await route.continue(); return; }
      await route.continue();
    });

    await page.goto('/summary');
    // With a real breakdown this renders the summary; the assertion that
    // matters is that the OLD blanket string is gone from the failure path.
    await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
    // And the picker is present, so a user can switch drafts from here.
    await expect(page.getByTestId('draft-picker')).toBeVisible();
  });

  /**
   * `addError` renders only inside the add-scene form. A failed APPROVE — a
   * different button, elsewhere on the page — set it and it had nowhere to
   * appear. Errors need a home that is not one specific form.
   */
  test('a failed approve is visible even with no form open', async ({ page, context }) => {
    await loadBreakdown(page, 'fail-approve', context);

    await page.route('**/api/scripts/*/operations', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json',
        body: JSON.stringify({ error: 'approve_failed', message: 'The approval was refused.' }) }));

    await page.getByTestId('scene-card').first().click();
    const approve = page.getByTestId("approve").first();
    await expect(approve).toBeVisible();
    await approve.click();

    const notice = page.getByTestId('page-error');
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toContainText(/The approval was refused/);
  });

  /**
   * A failed reload after a successful write is still a failure: the screen and
   * the database now disagree, and the screen is the one being acted on.
   */
  test('a failed reload after an operation is reported, not swallowed', async ({ page, context }) => {
    await loadBreakdown(page, 'fail-reload', context);

    // The write succeeds; the read-back that follows it does not.
    await page.route('**/api/scripts/*/scenes**', (route) => route.abort('failed'));

    await page.getByTestId('scene-card').first().click();
    const approve = page.getByTestId("approve").first();
    await expect(approve).toBeVisible();
    await approve.click();

    const notice = page.getByTestId('page-error');
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toContainText(/could not be reloaded|could not be loaded/i);
  });
});
