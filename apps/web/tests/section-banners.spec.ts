/**
 * THE HTML'S SECTION BANNERS IN THE GUIDE BAND (preview36 `SB`; D42) —
 * Update 5, Prompt 13g.
 *
 * What is asserted, in a fresh organisation: every page whose HTML banner is
 * kept (lib/section-banners.ts) shows it as the HTML draws it — the title,
 * the sentence and its three tiles, counted before they are read — and a page
 * whose banner would claim something the app does not do keeps the Help
 * panel's three steps instead.
 */
import { expect, test } from '@playwright/test';

import { SECTION_BANNERS } from '../lib/section-banners';
import { seedOrg, useSession } from './fixtures';

/** Where each kept banner's page is, by its page key. */
const ROUTE: Record<string, string> = {
  designer: '/designer',
  projects: '/projects',
  characters: '/characters',
  houses: '/houses',
  vendors: '/vendors',
  patterns: '/designer/patterns',
  'dh-articles': '/designer/articles',
  shop: '/shop',
  discussion: '/discussion',
  'graphic-designers': '/graphic-designers',
  marketplace: '/marketplace',
};

test('each kept banner shows the HTML’s title, sentence and three tiles; the rest keep their steps', async ({ page, context }) => {
  // Every kept banner has a page to be checked on: none is listed and never looked at.
  expect(Object.keys(SECTION_BANNERS).sort()).toEqual(Object.keys(ROUTE).sort());
  const org = await seedOrg('section-banners');
  await useSession(context, org);
  for (const [key, banner] of Object.entries(SECTION_BANNERS)) {
    await page.goto(ROUTE[key] ?? '/');
    const band = page.locator(`[data-testid="section-guide"][data-sguide="${key}"]`);
    await expect(band, `${key}: the guide band`).toHaveAttribute('data-words', 'banner');
    await expect(band.locator('.sguide__title')).toHaveText(banner.title);
    await expect(band.getByTestId('section-guide-line')).toHaveText(banner.line);
    const tiles = band.getByTestId('section-guide-tile');
    await expect(tiles).toHaveCount(banner.tiles.length);
    await expect(tiles).toHaveText(banner.tiles.map(([, caption]) => new RegExp(caption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
    await expect(band.getByTestId('section-guide-ask')).toHaveText('✦ Ask Costume AI');
  }
  // A page whose HTML banner is not true of it keeps the Help panel's three steps.
  await page.goto('/designer/billing');
  const billing = page.locator('[data-testid="section-guide"][data-sguide="billing"]');
  await expect(billing).toHaveAttribute('data-words', 'help');
  await expect(billing.locator('.sguide__step')).toHaveCount(3);
  await expect(billing.getByTestId('section-guide-tile')).toHaveCount(0);
});
