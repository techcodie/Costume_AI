/**
 * AI edits in the Customize studio, with the FAKE provider (the Playwright
 * API runs IMAGE_PROVIDER=fake) — versions, compare in three modes, the
 * spending limit, and URLs that expire.
 *
 * The suite's API hands out AI-version URLs that live 2 seconds
 * (MOODBOARD_TEST_DOWNLOAD_TTL_SECONDS in playwright.config.ts), so every
 * picture of a version shown later than that has to refresh its URL to load.
 */
import { createHash } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import {
  boardsNow, openMoodboards, openStudio, placePin, png, seedBoard, uploadTo, withOwner,
} from './moodboard-helpers';
import type { MoodboardEdit } from '../lib/api';

async function setupPair(page: Page, context: BrowserContext, label: string): Promise<{ org: Seeded; boardId: string; front: string; back: string }> {
  const org = await seedOrg(label);
  const boardName = `Edits ${label}`;
  const boardId = await seedBoard(org, boardName);
  await useSession(context, org);
  await openMoodboards(page);
  const front = await uploadTo(page, boardName, png(64, 96, [180, 40, 40]));
  const back = await uploadTo(page, boardName, png(64, 96, [40, 40, 180]));
  const linked = await page.request.put(`/api/moodboards/${boardId}/images/${front}/back-view`, { data: { backImageId: back } });
  expect(linked.status()).toBe(200);
  return { org, boardId, front, back };
}

async function editsNow(page: Page, boardId: string, imageId: string): Promise<MoodboardEdit[]> {
  const response = await page.request.get(`/api/moodboards/${boardId}/images/${imageId}/edits`);
  expect(response.ok()).toBe(true);
  return (await response.json() as { edits: MoodboardEdit[] }).edits;
}

async function digestOf(page: Page, url: string | null): Promise<string> {
  if (url === null) return 'no-url';
  const response = await page.request.get(url);
  expect(response.ok(), `GET ${new URL(url).host} ${response.status()}`).toBe(true);
  return createHash('sha256').update(await response.body()).digest('hex');
}

async function apply(page: Page): Promise<void> {
  const studio = page.getByTestId('studio');
  await studio.getByTestId('studio-tab-ai').click();
  const button = studio.getByTestId('studio-apply-button');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(studio.getByTestId('studio-apply-status')).toHaveText('Done. The new version is in the strip under the picture.', { timeout: 30_000 });
}

test.describe('AI edits in the studio', () => {
  test('estimate, apply, two FAKE PROVIDER versions, compare in three modes, reload, and v3 leaves v2 byte-identical', async ({ page, context }) => {
    const { boardId, front, back } = await setupPair(page, context, 'apply');
    await openStudio(page, front);
    await placePin(page, front, 'color', 0.5, 0.15, 'Collar', 'Change to black and white stripes');
    await placePin(page, back, 'embroidery', 0.5, 0.3, 'Yoke', 'Add a band of chain stitch');

    const studio = page.getByTestId('studio');
    await studio.getByTestId('studio-tab-ai').click();
    await expect(studio.getByTestId('studio-provider-state')).toHaveAttribute('data-state', 'fake');
    await expect(studio.getByTestId('studio-provider-state')).toContainText('FAKE PROVIDER');
    await expect(studio.getByTestId('studio-cost-front')).toContainText('1 call · $');
    await expect(studio.getByTestId('studio-cost-back')).toContainText('1 call · $');
    await expect(studio.getByTestId('studio-cost-total')).toContainText('2 calls');
    await expect(studio.getByTestId('studio-spend')).toContainText('Spent this month: $0.0000 of $10.00');

    await apply(page);
    const versions = studio.getByTestId('studio-version');
    await expect(versions).toHaveCount(2);
    for (const label of await versions.locator('.studio__strip-label').allTextContents()) {
      expect(label).toBe('FAKE PROVIDER - not made by a model');
    }
    await expect(versions.first()).toHaveAccessibleName(/FAKE PROVIDER - not made by a model/);
    await expect(studio.getByTestId('studio-spend')).toContainText('FAKE PROVIDER spend - no real money');

    // Compare v2 of the front with the original.
    // The list holds the front's AND the back's versions; pick by image.
    const frontV2 = (await editsNow(page, boardId, front)).find((e) => e.imageId === front);
    if (frontV2 === undefined) throw new Error('no front version');
    await studio.locator(`[data-testid="studio-version"][data-edit-id="${frontV2.id}"]`).click();
    const compare = studio.getByTestId('studio-compare');
    await expect(compare).toBeVisible();
    await expect(compare.getByTestId('studio-compare-before')).toContainText('v1 · Original');
    await expect(compare.getByTestId('studio-compare-after')).toContainText('v2 · FAKE PROVIDER');

    // Side by side: zoom is locked across both panes by default.
    await expect(compare.getByTestId('studio-compare-lock')).toHaveAttribute('aria-pressed', 'true');
    await compare.getByTestId('studio-compare-zoom-in-0').click();
    await expect(compare.getByTestId('studio-compare-zoom-0')).toHaveText('125%');
    await expect(compare.getByTestId('studio-compare-zoom-1')).toHaveText('125%');
    await compare.getByTestId('studio-compare-lock').click();
    await expect(compare.getByTestId('studio-compare-lock')).toHaveAttribute('aria-pressed', 'false');
    await compare.getByTestId('studio-compare-zoom-in-0').click();
    await expect(compare.getByTestId('studio-compare-zoom-0')).toHaveText('156%');
    await expect(compare.getByTestId('studio-compare-zoom-1')).toHaveText('125%');

    // Slider: a role=slider moved with the keyboard.
    await compare.getByTestId('studio-compare-mode-slider').click();
    const split = compare.getByTestId('studio-compare-split');
    await expect(split).toHaveAttribute('role', 'slider');
    await split.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(split).toHaveAttribute('aria-valuenow', '39');
    await expect(compare.getByTestId('studio-compare-split-top')).toHaveAttribute('style', /inset\(0px 61% 0px 0px\)|inset\(0 61% 0 0\)/);

    // Overlay: an opacity slider, 0–100.
    await compare.getByTestId('studio-compare-mode-overlay').click();
    const opacity = compare.getByTestId('studio-compare-opacity');
    await opacity.focus();
    await page.keyboard.press('End');
    await expect(opacity).toHaveAttribute('aria-valuenow', '100');
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(opacity).toHaveAttribute('aria-valuenow', '90');
    await expect(compare.getByTestId('studio-compare-overlay-top')).toHaveAttribute('style', /opacity: 0\.9/);

    // Show instructions: the stored prompt and pins.
    await compare.getByTestId('studio-instructions').locator('summary').click();
    await expect(compare.getByTestId('studio-instructions-prompt')).toHaveText(frontV2.prompt);

    // A reload keeps everything.
    await page.reload();
    await expect(page.getByTestId('studio')).toBeVisible();
    await expect(page.getByTestId('studio-version')).toHaveCount(2);

    // Edit again from v2: a new pin, then v3, while v2's bytes stay the same.
    const v2Before = await digestOf(page, (await editsNow(page, boardId, front)).find((e) => e.id === frontV2.id)?.url ?? null);
    await placePin(page, front, 'note', 0.5, 0.9, 'Hem', 'Shorten by a hand');
    await page.getByTestId('studio').locator(`[data-testid="studio-version"][data-edit-id="${frontV2.id}"]`).click();
    await page.getByTestId('studio-edit-again').click();
    await expect(page.getByTestId('studio-start-from-front')).toHaveValue(frontV2.id);
    await page.getByTestId('studio-apply-back').uncheck();
    await apply(page);
    const after = (await editsNow(page, boardId, front)).filter((e) => e.imageId === front);
    expect(after.map((e) => e.seq).sort()).toEqual([1, 2]);
    const v3 = after.find((e) => e.seq === 2);
    expect(v3?.baseEditId).toBe(frontV2.id);
    const v2After = await digestOf(page, after.find((e) => e.id === frontV2.id)?.url ?? null);
    expect(v2After).toBe(v2Before);
    expect(await digestOf(page, v3?.url ?? null)).not.toBe(v2Before);
    await expect(page.getByTestId('studio').locator(`[data-testid="studio-versions"][data-image-id="${front}"]`).getByTestId('studio-version')).toHaveCount(2);
  });

  test('spend seeded over the monthly limit disables Apply with the limit message', async ({ page, context }) => {
    const { org, front } = await setupPair(page, context, 'limit');
    await withOwner(async (sql) => {
      await sql`select set_config('app.current_org', ${org.orgId}, false)`;
      const hash = 'b'.repeat(64);
      await sql`
        insert into moodboard_image_edits (org_id, project_id, moodboard_image_id, run_id, seq, request_key, prompt, pins_snapshot,
          storage_key, content_hash, byte_size, media_type, width, height, provider, model, input_tokens, output_tokens, cost_usd, created_by)
        values (${org.orgId}, ${org.projectId}::uuid, ${front}::uuid, gen_random_uuid(), 1, 'seeded', 'seeded spend', ${sql.json([{ id: 'x' }])},
          ${`orgs/${org.orgId}/projects/${org.projectId}/${hash}`}, ${hash}, 10, 'image/png', 1, 1, 'fake', 'gpt-image-2', 1, 1, 10, ${org.userId}::uuid)`;
    });
    await openStudio(page, front);
    await placePin(page, front, 'color', 0.5, 0.5, 'Bodice', 'Change to emerald');
    await page.getByTestId('studio-tab-ai').click();
    await expect(page.getByTestId('studio-apply-button')).toBeDisabled();
    await expect(page.getByTestId('studio-apply-reason')).toContainText("This month's AI edit limit is reached: $10.00 of $10.00 spent.");
  });

  test('versions first shown after their URLs expired still load: the studio fetches fresh URLs', async ({ page, context }) => {
    // A picture already on screen is reused by the browser whatever its URL
    // says; the risk is a picture FIRST shown late. On a narrow screen only
    // one side is rendered, so the back's versions are first shown when the
    // designer switches sides — here, after their 2-second URLs have expired.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.setViewportSize({ width: 700, height: 1000 });
    const { boardId, front, back } = await setupPair(page, context, 'ttl');
    await openStudio(page, front);
    await placePin(page, front, 'color', 0.5, 0.2, 'Collar', 'Change to navy');
    await page.getByTestId('studio-side-back').click();
    await placePin(page, back, 'note', 0.5, 0.5, 'Back seam', 'Add a centre pleat');
    await page.getByTestId('studio-side-front').click();
    await apply(page);

    const backVersion = (await editsNow(page, boardId, front)).find((e) => e.imageId === back);
    if (backVersion === undefined || backVersion.url === null) throw new Error('no back version');
    const listedUrl = new URL(backVersion.url);
    await expect(page.locator(`[data-testid="studio-versions"][data-image-id="${back}"]`)).toHaveCount(0);

    // Deliberately longer than the URLs live: this test is about expiry.
    await page.waitForTimeout(3_000);
    const stale = await page.request.get(listedUrl.toString());
    expect(stale.status(), 'the URL listed three seconds ago should have expired').toBe(403);

    await page.getByTestId('studio-side-back').click();
    const thumb = page.locator(`[data-testid="studio-version"][data-edit-id="${backVersion.id}"] img`);
    await expect.poll(() => thumb.evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const shown = new URL(await thumb.getAttribute('src') ?? 'http://none/');
    expect(shown.pathname).toBe(listedUrl.pathname);
    expect(shown.search, 'the thumbnail should be showing a freshly signed URL').not.toBe(listedUrl.search);

    // Compare it, wait past the TTL again, switch back to the original pane's
    // mode: still no broken picture.
    await page.locator(`[data-testid="studio-version"][data-edit-id="${backVersion.id}"]`).click();
    const compare = page.getByTestId('studio-compare');
    await expect(compare).toBeVisible();
    await page.waitForTimeout(3_000);
    await compare.getByTestId('studio-compare-mode-overlay').click();
    const layers = compare.getByTestId('studio-compare-image');
    await expect(layers).toHaveCount(2);
    for (const img of await layers.all()) {
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await expect(compare.getByTestId('studio-compare-image-error')).toHaveCount(0);
  });
});
