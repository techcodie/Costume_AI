/**
 * CONTENT TYPES, AS PREVIEW36 DRAWS THEM (design 10530–10586) — the formats
 * as tiles, each with a count read from the productions, and the one pressed
 * shown under "Currently selected" with the productions using it.
 *
 * ON A FRESH ORGANISATION, every test: the four formats 0136 adds reach an
 * organisation created a moment ago through the same shared vocabulary as the
 * five 0074 seeded (CLAUDE.md, "A FRESH ORG IS A DISTINCT TEST SURFACE").
 *
 * Tiles are matched by their content type, never by position; the ORDER test
 * reads the identities in DOM order, because order is what it claims.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { openProjectsManage } from './projects-helpers';

/** preview36's eight, in its order (Web Series and TV Commercial are this product's series and ad_film). */
const DESIGN_ORDER = ['feature', 'series', 'ad_film', 'ott', 'music_video', 'reality_show', 'theatre', 'documentary'];
const tile = (key: string): string => `[data-testid="content-type-tile"][data-content-type="${key}"]`;

test.describe('Content Types as preview36 draws them', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('ctype-tiles');
    await useSession(context, org);
  });

  test('a fresh organisation reads every format as a tile, the design’s eight in its order', async ({ page }) => {
    const r = await page.request.get('/api/content-types');
    expect(r.status(), await r.text()).toBe(200);
    const vocabulary = ((await r.json()) as { contentTypes: { key: string }[] }).contentTypes.map((c) => c.key);
    expect(vocabulary.length, 'the vocabulary read back empty').toBeGreaterThan(0);

    await page.goto('/content?tab=types');
    await pageReady(page);
    const tiles = page.getByTestId('content-type-tile');
    await expect(tiles).toHaveCount(vocabulary.length);
    for (const key of ['ott', 'music_video', 'reality_show', 'theatre']) {
      await expect(page.locator(tile(key)), `${key} did not reach a fresh organisation`).toHaveCount(1);
    }
    const drawn = await tiles.evaluateAll((els) => els.map((e) => e.getAttribute('data-content-type') ?? ''));
    expect(drawn, 'the tiles are not in the vocabulary’s order').toEqual(vocabulary);
    expect(drawn.filter((k) => DESIGN_ORDER.includes(k))).toEqual(DESIGN_ORDER);
  });

  test('a tile counts the productions set to it, and pressing it lists them', async ({ page }) => {
    await page.goto('/projects');
    // A production's format is set under "Manage productions", which folds under preview36's project cards.
    await openProjectsManage(page);
    await page.getByTestId('pid-content-type').selectOption('music_video');
    await expect(page.getByTestId('project-content-type')).toContainText('music_video');

    await page.goto('/content?tab=types');
    await pageReady(page);
    const music = page.locator(tile('music_video'));
    await expect(music.getByTestId('content-type-count')).toHaveText('1 production');
    /* A format nothing uses says so in words: a zero would read as a measurement. */
    const theatre = page.locator(tile('theatre'));
    await expect(theatre.getByTestId('content-type-count')).toHaveText('none yet');

    await music.click();
    await expect(music).toHaveAttribute('aria-pressed', 'true');
    const panel = page.locator('[data-testid="content-type-selected"][data-content-type="music_video"]');
    await expect(panel).toContainText('Currently selected: Music Video');
    await expect(panel.getByTestId('content-type-production')).toHaveCount(1);
    await expect(panel.locator(`[data-testid="content-type-production"][data-project="${org.projectId}"]`)).toHaveCount(1);

    await theatre.click();
    await expect(theatre).toHaveAttribute('aria-pressed', 'true');
    await expect(music).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-testid="content-type-selected"][data-content-type="theatre"]'))
      .toContainText('No production is set to Theatre / Stage yet.');
  });

  test('at 320px wide the tiles do not push the page sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/content?tab=types');
    await pageReady(page);
    await expect(page.locator(tile('theatre'))).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `/content scrolls sideways by ${overflow}px at 320px`).toBeLessThanOrEqual(1);
  });

  test('the design’s claim that the analysis is tuned to the format is not made', async ({ page }) => {
    await page.goto('/content?tab=types');
    await pageReady(page);
    const section = page.getByTestId('content-types');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('content-type-tile').first()).toBeVisible();
    await expect(section).not.toContainText(/tunes its analysis|optimi[sz]e|adjust automatically/i);
  });
});
