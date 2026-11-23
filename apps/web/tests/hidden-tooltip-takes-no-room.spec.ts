/**
 * ══ A HIDDEN TOOLTIP TAKES NO ROOM ══
 * (before the deploy, 23 November 2026)
 *
 * A word of jargon (components/Term.tsx) carries its definition as a tooltip,
 * shown on hover or focus. Hidden, the tooltip was still laid out at its full
 * width — up to 280px from the word's left edge — so a word near a phone's
 * right edge widened the page with nothing visible out there: Scene Studio's
 * story-day line made `/scene` 367px wide on a 320px window. Found while
 * measuring the stale-parse banner, whose own overflow was the shared button's.
 *
 *   - at 320px, `/scene` with a breakdown that has an open transition (the
 *     word whose tooltip did it) does not scroll sideways;
 *   - that tooltip still shows when its word has focus.
 *
 * The word is found by its glossary key (`data-term`), never by its text.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test('at 320px a hidden glossary tooltip does not widen /scene, and still shows on focus', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('tooltip-room');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  await page.setViewportSize({ width: 320, height: 900 });
  await page.reload();
  const word = page.locator('[data-term="open-transition"]');
  // Not vacuous: this breakdown has an open transition, so the word and its hidden tooltip are on the page.
  await expect(word).toHaveCount(1);
  await expect(word).toBeVisible({ timeout: 30_000 });
  const s = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(s.scrollWidth, `/scene scrolls sideways at 320px (${s.scrollWidth} > ${s.clientWidth})`).toBeLessThanOrEqual(s.clientWidth);

  await word.focus();
  await expect(word.getByRole('tooltip')).toBeVisible();
});
