/**
 * THE MENU BAR IS ONE ROW FROM 1024px UP, IN EVERY THEME (Update 5, Prompt
 * 17.5; decision D41) — AS PREVIEW36 DRAWS IT (23–24 November 2026).
 *
 * The bar holds preview36's nine pills; Search, the bell and Help live in the
 * row under it (MenuBar.tsx's MenuTools). Measured beside the 260px sidebar,
 * the nine share one row from a 1440px window, as preview36's do at 1440;
 * narrower windows fold: the right four links into "More" from 1280px;
 * Merchandise into More, the icons gone and "Research ▾" from 1024px. Below
 * 1024px it scrolls sideways inside itself.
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
 * Fonts: the bar draws its words in preview36's faces — the theme's serif for
 * the links and pills (Fraunces in the default theme, Manrope in Studio, as
 * preview36's themes swap it) and Manrope for the two dropdowns. Each
 * measurement waits for `document.fonts.ready` and then CHECKS that every face
 * the bar's pills compute to is loaded — a fallback face has other widths, and
 * a run on one would measure the wrong thing while passing.
 */
import { expect, test, type Page } from '@playwright/test';

import { THEMES, THEME_STORAGE_KEY } from '../lib/themes';
import { seedOrg, useSession } from './fixtures';

const WIDTHS = [1024, 1280, 1440, 1600, 1700] as const;

interface Row { tops: number[]; labels: string[]; overflow: number; facesLoaded: boolean; toolsBelow: boolean }

async function measure(page: Page): Promise<Row> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="menubar"]');
    const items = bar?.querySelector('.menubar__items');
    const tools = document.querySelector('[data-testid="menu-tools"]');
    if (!bar || !items || !tools) return { tops: [], labels: [], overflow: -1, facesLoaded: false, toolsBelow: false };
    const shown = [...items.children].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    return {
      tops: shown.map((e) => e.getBoundingClientRect().top),
      labels: shown.map((e) => e.getAttribute('data-testid') ?? e.className),
      overflow: items.scrollWidth - items.clientWidth,
      /* Every face the pills actually compute to, as the page has it: loaded, or the widths are a fallback's. */
      facesLoaded: ((faces) => faces.length > 0 && faces.every((f) => document.fonts.check(`700 11px "${f}"`)))(
        [...new Set([...items.querySelectorAll('.menubar__link, .menubar__button')]
          .map((e) => (getComputedStyle(e).fontFamily.split(',')[0] ?? '').trim().replace(/["']/g, ''))
          .filter((f) => f !== ''))],
      ),
      /* Search, the bell and Help: in the row under the bar, not in it. */
      toolsBelow: !bar.contains(tools) && tools.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom,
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
        expect(row.facesLoaded, `${theme.key} @${width}: a face the bar's pills use is not loaded, so the widths are a fallback's`).toBe(true);
        expect(row.toolsBelow, `${theme.key} @${width}: Search, the bell and Help are not in the row under the bar`).toBe(true);
        // Non-vacuity: the two dropdowns, the research pill, More and the Proposal pill at least; preview36's nine from 1440px.
        expect(row.tops.length, `${theme.key} @${width}: ${row.labels.join(', ')}`).toBeGreaterThanOrEqual(width >= 1440 ? 9 : 5);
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

  test('folds by width, as measured: More, the icons, the short labels', async ({ page, context }) => {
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

    // preview36's nine, every one in the bar at 1440px, as preview36 draws them there.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(shop).toBeVisible();
    await expect(more).toBeHidden();
    await expect(icon).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(shop).toBeHidden();
    await expect(more).toBeVisible();
    await expect(icon).toBeVisible();
    await expect(merch).toBeVisible();
    await more.click();
    // The folded links are in More, by identity, and lead where the bar's would.
    await expect(page.getByTestId('menu-more-shop')).toBeVisible();
    await expect(page.getByTestId('menu-more-shop')).toHaveAttribute('href', '/shop');
    await expect(page.getByTestId('menu-more-gigs')).toBeVisible();
    // Merchandise is still in the bar at 1280, so not offered twice.
    await expect(page.getByTestId('menu-more-merchandise')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();

    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(icon).toBeHidden();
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
