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
    // The scene's reading view, "Full script & breakdown" (sir's ss-14), is what this spec reads.
    await page.goto('/scene?view=script');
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

  test('an edit leaves the panel on the scene being worked on; a merge follows it', async ({ page }) => {
    await upload(page);
    // Two neighbouring scenes, by the order the strip draws them and then by id.
    const cards = page.getByTestId('scene-card');
    await expect(cards.nth(3)).toBeVisible();
    const openId = await cards.nth(2).getAttribute('data-scene-id') ?? '';
    const nextId = await cards.nth(3).getAttribute('data-scene-id') ?? '';
    const otherId = await cards.nth(0).getAttribute('data-scene-id') ?? '';
    const open = page.locator(`[data-testid="scene-card"][data-scene-id="${openId}"]`);
    await open.click();
    const panel = page.getByTestId('scene-panel');
    await expect(panel).toHaveAttribute('data-scene-id', openId);

    // Approving a DIFFERENT scene reloads the breakdown. The panel stays.
    await page.locator(`[data-testid="scene-card"][data-scene-id="${otherId}"]`)
      .getByTestId('approve').click();
    await expect(page.locator(`[data-testid="scene-card"][data-scene-id="${otherId}"]`))
      .toHaveAttribute('data-approved', 'true');
    await expect(panel).toHaveAttribute('data-scene-id', openId);

    // The open scene merged away has no id of its own any more: the panel goes
    // to the scene it became, not back to the top of the script.
    await page.getByTestId('merge-start').click();
    await open.click();
    await page.locator(`[data-testid="scene-card"][data-scene-id="${nextId}"]`).click();
    await page.getByTestId('merge-confirm').click();
    await expect(page.getByTestId('merge-start')).toBeVisible();
    const merged = page.locator('[data-testid="scene-card"][data-merged="true"]');
    await expect(merged).toHaveCount(1);
    const mergedId = await merged.getAttribute('data-scene-id') ?? '';
    await expect(panel).toHaveAttribute('data-scene-id', mergedId);
  });

  test('approving a card far along the strip leaves the strip where it is', async ({ page }) => {
    await upload(page);
    const strip = page.getByTestId('scene-strip');
    await expect(page.getByTestId('scene-card').first()).toBeVisible();
    // The first scene is selected; scroll well away from it, as a person does.
    await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    const last = page.getByTestId('scene-card').last();
    await expect(last).toBeVisible();
    const sceneId = await last.getAttribute('data-scene-id') ?? '';
    const before = await strip.evaluate((el) => el.scrollLeft);
    expect(before, 'this fixture must be wide enough to scroll').toBeGreaterThan(0);

    const card = page.locator(`[data-testid="scene-card"][data-scene-id="${sceneId}"]`);
    await card.getByTestId('approve').click();
    await expect(card).toHaveAttribute('data-approved', 'true');
    // The slide this guards against is smooth and takes a moment to get going, so
    // the strip is read after it would have finished, then read again as it stands.
    await page.waitForTimeout(900);
    expect(await strip.evaluate((el) => el.scrollLeft)).toBe(before);
    await expect(card).toBeVisible();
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
