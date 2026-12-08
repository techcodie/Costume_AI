/**
 * THE HTML'S SECTION BANNERS IN THE GUIDE BAND (preview36 `SB`; D42) —
 * Update 5, Prompt 13g.
 *
 * What is asserted, in a fresh organisation: every page whose HTML banner is
 * kept (lib/section-banners.ts) shows it as the HTML draws it — the title,
 * the sentence and its three tiles, counted before they are read, each tile
 * with the look's colour icon its data names — and a page whose banner would
 * claim something the app does not do shows, as its one line, the first of
 * the Help panel's steps, with all three still in the Help panel.
 *
 * ONE LINE (23 November 2026): the band is preview36's compact banner, a
 * single row; the numbered steps it used to carry live in the Help panel.
 */
import { expect, test } from '@playwright/test';

import { HELP } from '../lib/help';
import { SECTION_BANNERS } from '../lib/section-banners';
import { openHelp, seedOrg, useSession } from './fixtures';

/** Where each kept banner's page is, by its page key. */
const ROUTE: Record<string, string> = {
  designer: '/designer',
  vendors: '/vendors',
  patterns: '/designer/patterns',
  'dh-articles': '/designer/articles',
  // 7 December 2026: his Shop and Marketplace draw their own heads; the views these banners describe (the workshop
  // catalogues with their cart and purchase orders, the studio's own listings) are kept, with their bands, here.
  shop: '/shop?tab=workshops',
  marketplace: '/marketplace?tab=studio',
  content: '/content',
};

test('each kept banner shows the HTML’s title, sentence and three tiles; the rest keep their steps', async ({ page, context }) => {
  // Every kept banner has a page to be checked on: none is listed and never looked at — except a page the
  // teacher's design now heads itself (2 December 2026: the Production House Directory, Projects and
  // Characters; 7 December 2026: the Community's Discussion room and Designer directory), whose banner sentence
  // still serves the sign-in (lib/sign-in.ts) and is drawn on no page.
  const HEADED_BY_HIS_DESIGN = new Set(['houses', 'projects', 'characters', 'discussion', 'graphic-designers']);
  expect(Object.keys(SECTION_BANNERS).filter((k) => !HEADED_BY_HIS_DESIGN.has(k)).sort()).toEqual(Object.keys(ROUTE).sort());
  const org = await seedOrg('section-banners');
  await useSession(context, org);
  for (const [key, banner] of Object.entries(SECTION_BANNERS).filter(([k]) => !HEADED_BY_HIS_DESIGN.has(k))) {
    await page.goto(ROUTE[key] ?? '/');
    const band = page.locator(`[data-testid="section-guide"][data-sguide="${key}"]`);
    await expect(band, `${key}: the guide band`).toHaveAttribute('data-words', 'banner');
    await expect(band.locator('.sguide__title')).toHaveText(banner.title);
    await expect(band.getByTestId('section-guide-line')).toHaveText(banner.line);
    const tiles = band.getByTestId('section-guide-tile');
    await expect(tiles).toHaveCount(banner.tiles.length);
    await expect(tiles).toHaveText(banner.tiles.map(([, caption]) => new RegExp(caption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
    // Each tile draws the colour icon its data names, never the computer's emoji.
    await expect(band.locator('.sguide__tile img[data-fluent]')).toHaveCount(banner.tiles.length);
    for (const [icon, caption] of banner.tiles) {
      await expect(tiles.filter({ hasText: caption }).locator('img[data-fluent]')).toHaveAttribute('data-fluent', icon);
    }
    await expect(band.getByTestId('section-guide-ask')).toHaveText('✦ Ask Costume AI');
  }
  // A page whose HTML banner is not true of it says where to start, in one line; the three steps are the Help panel's.
  const steps = HELP['billing']?.steps;
  expect(steps, 'Billing has help').toBeDefined();
  await page.goto('/designer/billing/sales');
  const billing = page.locator('[data-testid="section-guide"][data-sguide="billing"]');
  await expect(billing).toHaveAttribute('data-words', 'help');
  await expect(billing.getByTestId('section-guide-line')).toHaveText(steps?.[0] ?? '(no first step)');
  // Its tiles are preview36's own fallback three (`SB_FALLBACK`), which claim nothing about the page (the look as preview36 draws it).
  const fallback = billing.getByTestId('section-guide-tile');
  await expect(fallback).toHaveCount(3);
  await expect(fallback).toHaveText([/Learn/, /Explore/, /Get going/]);
  await expect(billing.locator('.sguide__tiles')).toHaveAttribute('data-tiles', 'fallback');
  await expect(billing.locator('.sguide__tile img[data-fluent]')).toHaveCount(3);
  await expect(billing.getByTestId('section-guide-ask')).toHaveText('✦ Ask Costume AI');
  await openHelp(page);
  const helpSteps = page.locator('.help__steps li');
  await expect(helpSteps).toHaveCount(3);
  await expect(helpSteps).toHaveText([...(steps ?? [])]);
});
