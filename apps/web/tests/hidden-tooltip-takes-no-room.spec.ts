/**
 * ══ A GLOSSARY TOOLTIP TAKES NO ROOM HIDDEN, AND STAYS IN THE WINDOW SHOWN ══
 * (before the deploy, 23 November 2026)
 *
 * A word of jargon (components/Term.tsx) carries its definition as a tooltip,
 * shown on hover or focus. Hidden, the tooltip was still laid out at its full
 * width — up to 280px from the word's left edge — so a word near a phone's
 * right edge widened the page with nothing visible out there: Scene Studio's
 * story-day line made `/scene` 367px wide on a 320px window. Found while
 * measuring the stale-parse banner, whose own overflow was the shared button's.
 *
 * Shown, it then still ran past the window (the leftover clutter, the same
 * day): to 367px on that 320px window. It is now moved left, as it is about
 * to show, just enough to end inside the window.
 *
 *   - on a wide window the shown tooltip hangs from its word, as before;
 *   - at 320px, `/scene` with a breakdown that has an open transition (the
 *     word whose tooltip did it) does not scroll sideways;
 *   - that tooltip still shows when its word has focus, inside the window,
 *     and the page still does not scroll sideways.
 *
 * The word is found by its glossary key (`data-term`), never by its text.
 */
import { expect, test, type Locator } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

/** The shown tooltip's box, its word's first line box, and the window; a missing tooltip reads as outside every bound. */
function measure(word: Locator): Promise<{ tipLeft: number; tipRight: number; wordLeft: number; window: number; page: number }> {
  return word.evaluate((w) => {
    const tip = w.querySelector('[role="tooltip"]');
    const box = tip === null ? null : tip.getBoundingClientRect();
    const first = w.getClientRects()[0] ?? w.getBoundingClientRect();
    return {
      tipLeft: box === null ? -1 : box.left,
      tipRight: box === null ? Number.POSITIVE_INFINITY : box.right,
      wordLeft: first.left,
      window: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
    };
  });
}

test('a glossary tooltip takes no room hidden, and at 320px shows inside the window without widening /scene', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('tooltip-room');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  const word = page.locator('[data-term="open-transition"]');
  // Not vacuous: this breakdown has an open transition, so the word and its hidden tooltip are on the page.
  await expect(word).toHaveCount(1);

  // On a wide window it fits, so it is where it always was: hanging from its word's left edge.
  await expect(word).toBeVisible({ timeout: 30_000 });
  await word.focus();
  await expect(word.getByRole('tooltip')).toBeVisible();
  const wide = await measure(word);
  expect(Math.abs(wide.tipLeft - wide.wordLeft), `the tooltip moved on a ${wide.window}px window`).toBeLessThanOrEqual(1);
  await word.blur();

  await page.setViewportSize({ width: 320, height: 900 });
  await page.reload();
  await expect(word).toHaveCount(1);
  await expect(word).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  const s = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(s.scrollWidth, `/scene scrolls sideways at 320px (${s.scrollWidth} > ${s.clientWidth})`).toBeLessThanOrEqual(s.clientWidth);

  await word.focus();
  await expect(word.getByRole('tooltip')).toBeVisible();
  const shown = await measure(word);
  expect(shown.tipRight, `the shown tooltip ends at ${shown.tipRight}px on a ${shown.window}px window`).toBeLessThanOrEqual(shown.window);
  expect(shown.tipLeft, 'the shown tooltip starts left of the window').toBeGreaterThanOrEqual(0);
  expect(shown.page, `/scene scrolls sideways while the tooltip shows (${shown.page} > ${shown.window})`).toBeLessThanOrEqual(shown.window);
});
