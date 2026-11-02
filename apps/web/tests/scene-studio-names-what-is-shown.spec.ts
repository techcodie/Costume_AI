/**
 * SCENE STUDIO NAMES WHAT IS ON SCREEN — the script, the scene, the page space.
 *
 * Four places where the page used to say one thing while showing another, or
 * say the same thing two ways:
 *
 *   - the header read NO SCRIPT LOADED above a freshly uploaded breakdown,
 *     because it was rendered by the server before the upload happened
 *   - a disabled "describe a story" box sat above every breakdown, saying a
 *     feature was not built, as the first thing on the page
 *   - the card named an unnumbered scene `#3` and the panel below it named it
 *     nothing at all
 *   - "Page (physical)" wrapped to two lines on every card of a spec script
 *
 * Each is asserted on identity or on a count, never on script text.
 */
import { expect, test, type Page } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

const FIXTURE = 'text-standard.txt';

async function upload(page: Page): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(FIXTURE));
  await expectBreakdown(page);
}

test.describe('Scene Studio names what is on screen', () => {
  test.beforeEach(async ({ page, context }) => {
    const org = await seedOrg('scene-studio-names');
    await useSession(context, org);
    await page.goto('/scene');
  });

  test('the header names the script as soon as it is uploaded, with no reload', async ({ page }) => {
    const crumb = page.getByTestId('script-crumb');
    await expect(crumb).toHaveText(/no script loaded/i);
    await upload(page);
    await expect(crumb).toHaveText(FIXTURE);
  });

  test('the read-only prompt box goes once a breakdown is on the page; the provenance stays', async ({ page }) => {
    await expect(page.getByTestId('prompt')).toBeVisible();
    await upload(page);
    await expect(page.getByTestId('prompt')).toHaveCount(0);
    // Who counts what is still said, positively, above the breakdown.
    await expect(page.locator('.generator__subtitle')).toContainText(/counted by the parser/i);
    await expect(page.getByTestId('attach')).toBeVisible();
  });

  test('an unnumbered scene is named the same on its card and in the panel', async ({ page }) => {
    await upload(page);
    // A card chosen by its scene id, not by where it sits on the strip.
    const first = page.getByTestId('scene-card').first();
    await expect(first).toBeVisible();
    const sceneId = await first.getAttribute('data-scene-id') ?? '';
    const card = page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`);
    await card.click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', sceneId);

    const onCard = (await card.getByTestId('scene-number').innerText()).trim();
    expect(onCard, 'this fixture prints no scene numbers').toMatch(/^#\d+$/);
    const inPanel = page.getByTestId('panel-number');
    await expect(inPanel).toHaveText(onCard);
    // Marked as ours, in the panel too.
    await expect(inPanel).toHaveAttribute('data-from', 'position');
  });

  test('every physical page on a card says it is physical', async ({ page }) => {
    await upload(page);
    const pages = page.getByTestId('scene-strip').getByTestId('scene-pages');
    await expect(pages.first()).toBeVisible();
    const shown = await pages.count();
    expect(shown, 'no card showed a page').toBeGreaterThan(0);
    // This fixture prints no page numbers, so every rendered page is physical.
    await expect(page.getByTestId('scene-strip').getByTestId('scene-page-space')).toHaveCount(shown);
  });
});
