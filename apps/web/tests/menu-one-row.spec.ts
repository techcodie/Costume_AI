/**
 * THE MENU BAR IS ONE ROW FROM 1024px UP, IN EVERY THEME (Update 5, Prompt
 * 17.5; decision D41).
 *
 * Measured beside the 260px sidebar, the bar's whole set needs 1,257px, so it
 * folds by width: everything from 1600px; the right four links into "More"
 * from 1440px; the left group's icons go from 1280px; Merchandise into More,
 * "✦ Research ▾", "Proposal" and an icon-only Search from 1024px. Below 1024px
 * it scrolls sideways inside itself.
 *
 * ── WHAT IS MEASURED, AND WHY THIS WAY ──
 *
 *   ONE ROW: every visible item's top within 8px of the first's (pills and
 *   links differ in height, so exact tops differ by a pixel).
 *
 *   NOTHING HIDDEN OFF THE END: the bar never wraps (`nowrap` makes "one row"
 *   true by construction), so a set that did not fit would overflow instead —
 *   one row, with the gold pill under the tools. So the item row's content
 *   width is held to its box. Without this half, the first half could not
 *   fail.
 *
 *   THE FOLDS THEMSELVES, by identity: which test ids show at which width.
 *
 * Fonts: the bar draws its labels in Inter in every theme (17.5's spec), the
 * root layout loads Inter for every theme, and each measurement waits for
 * `document.fonts.ready` and then CHECKS that Inter is loaded — a fallback
 * face has other widths, and a run on one would measure the wrong thing while
 * passing.
 */
import { expect, test, type Page } from '@playwright/test';

import { THEMES, THEME_STORAGE_KEY } from '../lib/themes';
import { seedOrg, useSession } from './fixtures';

const WIDTHS = [1024, 1280, 1440, 1600, 1700] as const;

interface Row { tops: number[]; labels: string[]; overflow: number; interLoaded: boolean }

async function measure(page: Page): Promise<Row> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="menubar"]');
    const items = bar?.querySelector('.menubar__items');
    const tools = bar?.querySelector('.menubar__tools');
    if (!bar || !items || !tools) return { tops: [], labels: [], overflow: -1, interLoaded: false };
    const shown = [...items.children, ...tools.children].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    return {
      tops: shown.map((e) => e.getBoundingClientRect().top),
      labels: shown.map((e) => e.getAttribute('data-testid') ?? e.className),
      overflow: items.scrollWidth - items.clientWidth,
      interLoaded: document.fonts.check('600 12.5px Inter'),
    };
  });
}

test.describe('the Menu bar', () => {
  test('is one row at 1024, 1280, 1440, 1600 and 1700px in every theme, with nothing pushed off its end', async ({ page, context }) => {
    test.setTimeout(240_000);
    const org = await seedOrg('menu-one-row');
    await useSession(context, org);
    await page.goto('/designer');
    const failures: string[] = [];
    let measured = 0;
    for (const theme of THEMES) {
      await page.evaluate(([key, value]) => {
        if (value === 'prussian') window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      }, [THEME_STORAGE_KEY, theme.key] as const);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/designer');
        await expect(page.getByTestId('menubar')).toBeVisible();
        await expect(page.getByTestId('workspace-proposal')).toBeVisible();
        const attr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
        expect(attr, `${theme.key} is applied`).toBe(theme.key === 'prussian' ? null : theme.key);
        const row = await measure(page);
        expect(row.interLoaded, `${theme.key} @${width}: Inter is not loaded, so the widths are a fallback's`).toBe(true);
        // Non-vacuity: the two dropdowns, the two pills and the three tools at least.
        expect(row.tops.length, `${theme.key} @${width}: ${row.labels.join(', ')}`).toBeGreaterThanOrEqual(7);
        const first = row.tops[0] ?? 0;
        const off = row.tops.map((t, i) => [row.labels[i], Math.round(t - first)] as const).filter(([, d]) => Math.abs(d) > 8);
        if (off.length > 0) failures.push(`${theme.key} @${width}: off the row ${JSON.stringify(off)}`);
        if (row.overflow > 1) failures.push(`${theme.key} @${width}: ${row.overflow}px of the bar pushed off its end`);
        measured += 1;
      }
    }
    expect(measured).toBe(THEMES.length * WIDTHS.length);
    expect(failures).toEqual([]);
  });

  test('folds by width, as measured: More, the left icons, the short labels', async ({ page, context }) => {
    const org = await seedOrg('menu-folds');
    await useSession(context, org);
    const shop = page.getByTestId('workspace-shop');
    const more = page.getByTestId('menu-more');
    const merch = page.getByTestId('workspace-merchandise');
    const icon = page.locator('[data-testid="menubar"] .menubar__fluent').first();

    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto('/designer');
    await expect(shop).toBeVisible();
    await expect(more).toBeHidden();
    await expect(icon).toBeVisible();
    await expect(page.getByTestId('workspace-ai-research')).toHaveText(/Costume AI Research/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(shop).toBeHidden();
    await expect(more).toBeVisible();
    await expect(icon).toBeVisible();
    await more.click();
    // The folded links are in More, by identity, and lead where the bar's would.
    await expect(page.getByTestId('menu-more-shop')).toBeVisible();
    await expect(page.getByTestId('menu-more-shop')).toHaveAttribute('href', '/shop');
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    // Merchandise is still in the bar at 1440, so not offered twice.
    await expect(page.getByTestId('menu-more-merchandise')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(icon).toBeHidden();
    await expect(merch).toBeVisible();

    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(merch).toBeHidden();
    // The short labels: what you see is the button's name.
    await expect(page.getByRole('button', { name: 'Research', exact: true })).toBeVisible();
    await expect(page.getByTestId('workspace-proposal')).toHaveAccessibleName('Proposal');
    await more.click();
    await expect(page.getByTestId('menu-more-merchandise')).toBeVisible();
    await page.getByTestId('menu-more-merchandise').click();
    await expect(page).toHaveURL(/\/merchandise$/);
  });
});
