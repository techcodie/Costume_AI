/**
 * preview36's SHELL: six themes and Marigold, Update 4's new look (each
 * measured below like the rest), a sidebar that folds to a rail, groups that
 * fold, and a guide on each page that can be hidden and brought back.
 *
 * ── CONTRAST IS MEASURED, NOT TRUSTED ──
 *
 * Each theme's colours are read from the page as it renders with that theme
 * on, and every text/ground pair the app paints is held to WCAG AA (4.5:1).
 * The test first proves the theme took: a pair measured against the default
 * colours would pass for every theme and check none of them.
 */
import { expect, test, type Page } from '@playwright/test';

import { HELP } from '../lib/help';
import { THEMES, THEME_STORAGE_KEY } from '../lib/themes';
import { pageReady, seedOrg, useSession } from './fixtures';

/** Text token on ground token: every pair a screen paints body-size text with (4.5:1). */
const PAIRS: readonly (readonly [string, string])[] = [
  ['--ink', '--ground'], ['--ink', '--surface'],
  ['--ink-body', '--surface'], ['--ink-body', '--ground'],
  ['--ink-muted', '--surface'], ['--ink-muted', '--ground'],
  ['--ink-tertiary', '--surface'], ['--ink-tertiary', '--ground'], ['--ink-tertiary', '--panel'], ['--ink-tertiary', '--inset'],
  ['--ink-label', '--surface'], ['--ink-label', '--ground'],
  ['--ink-secondary', '--surface'],
  ['--accent', '--surface'], ['--accent', '--ground'],
  ['--on-accent', '--accent'], ['--on-accent', '--accent-hover'],
  ['--nav-text', '--nav-ground'], ['--nav-item', '--nav-ground'],
  ['--nav-meta', '--nav-ground'], ['--nav-meta-dim', '--nav-ground'],
  ['--highlight-ink', '--surface'],
  // The corner button: its label on its ground, and on its hover ground.
  ['--on-accent', '--highlight-title'], ['--on-accent', '--highlight-ink'],
  ['--warn-ink', '--warn-bg'], ['--warn-ink', '--surface'],
  ['--good-ink', '--good-bg'], ['--good-ink', '--surface'],
  /*
   * THE NEW LOOK (Update 5, Prompt 17.3). Each role's ink on its own tile and
   * on the surface, and body text on each tile (a role card's description);
   * text on the glass panel's effective colour; navy on the gold pill.
   */
  ...['house', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'].flatMap((r) => [
    [`--role-${r}-ink`, `--role-${r}-tile`], [`--role-${r}-ink`, '--surface'], ['--ink-body', `--role-${r}-tile`],
  ] as const),
  ['--ink', '--glass-solid'], ['--ink-body', '--glass-solid'],
  ['--pill-gold-ink', '--pill-gold-bg'],
  /*
   * THE CHROME AS PREVIEW36 DRAWS IT (23–24 November 2026), every pair it
   * paints words with: the steel pill's and the honey pill's words at both
   * ends of their gradients; the rail's group labels and count pills; the
   * soft button's words; the utility row's words on both its pills; a tab
   * bar's words; a guide tile's words on each of the six tints; and, on the
   * white card, the muted line, the helper tip's Ask, the KPI deltas and the
   * tip's own words; the crumbs on the page ground; the profile's name.
   */
  ['--chrome-ink', '--chrome-from'], ['--chrome-ink', '--chrome-to'],
  ['--chrome-ink', '--chrome-hover-from'], ['--chrome-ink', '--chrome-hover-to'],
  ['--honey-ink', '--honey-from'], ['--honey-ink', '--honey-to'],
  ['--nav-label', '--nav-ground'], ['--count-ink', '--count-bg'],
  ['--accent', '--soft'],
  ['--util-ink', '--post'], ['--util-ink', '--lib'],
  ['--ink-body', '--tabs'],
  ...['--tile-1', '--tile-2', '--tile-3', '--tile-4', '--tile-5', '--tile-6'].map((t) => ['--tile-ink', t] as const),
  ['--muted', '--card'], ['--ask-ink', '--card'], ['--delta-up', '--card'], ['--delta-down', '--card'], ['--ink', '--card'],
  ['--crumb-ink', '--ground'],
  ['--nav-text', '--profile'], ['--nav-text', '--role-chip'],
  /* A dropdown's sub-bar: its kicker on its cream, an entry's words on its white pill, a count's white on its ochre, the close button. */
  ['--count-ink', '--sub'], ['--ink', '--card'], ['--close-ink', '--close-bg'],
];

/**
 * THE BRAND PANEL AND THE AI PILL: text over a gradient, so each pair is
 * measured at the gradient's two ends. The scrim's darkest end is the deep
 * navy itself; its lightest is `#1e3350`, the scrim at 70% over the brightest
 * frame of the reel (the pack's Appendix C) — a measured point of a gradient,
 * not a token, so it is written here as a colour. White text is a literal for
 * the same reason: nothing paints these in a theme's ink.
 */
const SCRIM_LIGHTEST = '#1e3350';
const GRADIENT_PAIRS: readonly (readonly [string, string])[] = [
  ...['#ffffff', '--brand-gold', '--brand-ivory', '--brand-chip-ink'].flatMap((fg) => [
    [fg, '--brand-navy-deep'], [fg, SCRIM_LIGHTEST],
  ] as const),
  /* preview36's AI pill: violet (the research pill starts deeper), magenta, and the amber darkened for white words. */
  ['#ffffff', '--pill-ai-deep'], ['#ffffff', '--pill-ai-from'], ['#ffffff', '--pill-ai-mid'], ['#ffffff', '--pill-ai-to'],
  /* A sub-bar count: white on preview36's ochre, darkened (the same in every theme). */
  ['#ffffff', '--count-strong'],
];

/** Large text only (WCAG AA large: 3:1). `--highlight-title` is the italic
 *  half of a 30px page title and nothing smaller — see lib/tokens.ts. */
const LARGE_PAIRS: readonly (readonly [string, string])[] = [
  ['--highlight-title', '--ground'], ['--highlight-title', '--surface'],
];

function luminance(hex: string): number {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const channel = (i: number): number => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

async function tokens(page: Page, names: readonly string[]): Promise<Record<string, string>> {
  return page.evaluate((list) => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(list.map((n) => [n, style.getPropertyValue(n).trim()]));
  }, [...names]);
}

const NAMES = [...new Set([...PAIRS.flat(), ...GRADIENT_PAIRS.flat(), ...LARGE_PAIRS.flat()])]
  .filter((n) => n.startsWith('--'));

/** A token's value as the page computed it, or a literal colour as written. */
const valueOf = (t: Record<string, string>, n: string): string => (n.startsWith('#') ? n : t[n] ?? '');

test.describe('the themes', () => {
  test('every theme takes, and its text meets AA on every ground it is painted on', async ({ page, context }) => {
    const org = await seedOrg('themes-contrast');
    await useSession(context, org);
    // Storage belongs to the app's origin, so a page of it is loaded before the first write.
    await page.goto('/settings');
    const grounds = new Set<string>();
    const failures: string[] = [];
    for (const theme of THEMES) {
      await page.evaluate(([key, value]) => {
        if (value === 'prussian') window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      }, [THEME_STORAGE_KEY, theme.key] as const);
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const attr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      expect(attr, `${theme.key} is applied before the page is read`).toBe(theme.key === 'prussian' ? null : theme.key);
      const t = await tokens(page, NAMES);
      for (const name of NAMES) {
        expect(t[name], `${theme.key} ${name} is a six-digit colour`).toMatch(/^#[0-9a-f]{6}$/i);
      }
      grounds.add(t['--ground'] ?? '');
      for (const [fg, bg] of [...PAIRS, ...GRADIENT_PAIRS]) {
        const ratio = contrast(valueOf(t, fg), valueOf(t, bg));
        if (ratio < 4.5) failures.push(`${theme.key}: ${fg} ${valueOf(t, fg)} on ${bg} ${valueOf(t, bg)} = ${ratio.toFixed(2)}`);
      }
      for (const [fg, bg] of LARGE_PAIRS) {
        const ratio = contrast(t[fg] ?? '', t[bg] ?? '');
        if (ratio < 3) failures.push(`${theme.key} (large text): ${fg} ${t[fg]} on ${bg} ${t[bg]} = ${ratio.toFixed(2)}`);
      }
    }
    // Every theme its own ground: had a theme not taken, two would match.
    expect(grounds.size).toBe(THEMES.length);
    expect(failures).toEqual([]);
  });

  /*
   * A hydration failure makes React rebuild the document, and the rebuilt <html> has none of the attributes the
   * boot script set before the first paint (menu-one-row's traces caught it: React #418, the theme gone). The
   * sidebar's frame puts them back from storage when it mounts (lib/themes.ts `restoreBootAttributes`), so the
   * stored theme is lost for one page view at most. Here the rebuild's loss is made by hand, and the next page
   * React draws must bring the theme and its faces back.
   */
  test('a stored theme comes back when the page is drawn again without it', async ({ page, context }) => {
    const org = await seedOrg('themes-restore');
    await useSession(context, org);
    await page.goto('/settings');
    await page.evaluate(([key]) => { window.localStorage.setItem(key, 'noir'); }, [THEME_STORAGE_KEY] as const);
    await page.goto('/designer');
    await pageReady(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    await page.evaluate(() => { document.documentElement.removeAttribute('data-theme'); document.getElementById('theme-fonts')?.remove(); });
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    await page.getByTestId('nav-projects').click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    await expect(page.locator('#theme-fonts')).toHaveCount(1);
  });

  test('a swatch applies its theme at once, and the choice survives a reload', async ({ page, context }) => {
    const org = await seedOrg('themes-pick');
    await useSession(context, org);
    await page.goto('/designer');
    const noir = page.getByTestId('theme-noir');
    await expect(noir).toBeEnabled();
    await expect(page.getByTestId('theme-prussian')).toHaveAttribute('aria-pressed', 'true');
    await noir.click();
    await expect(noir).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    await expect(page.getByTestId('theme-noir')).toHaveAttribute('aria-pressed', 'true');
    // The swatch says what it is, in the same words as its tooltip.
    await expect(noir).toHaveAttribute('aria-label', 'Noir: Dark');
    await expect(noir).toHaveAttribute('title', 'Noir: Dark');
    // Back to the default: the attribute goes, and so does the stored choice.
    await page.getByTestId('theme-prussian').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY);
    expect(stored).toBeNull();
  });

  test('a page holding a print sheet keeps the default colours whatever the theme', async ({ page, context }) => {
    const org = await seedOrg('themes-print');
    await useSession(context, org);
    await page.goto('/settings');
    await page.evaluate((key) => window.localStorage.setItem(key, 'noir'), THEME_STORAGE_KEY);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    const before = (await tokens(page, ['--ground']))['--ground'];
    expect(before).toBe('#0e141d');
    await page.evaluate(() => {
      const sheet = document.createElement('div');
      sheet.className = 'print-sheet';
      document.body.appendChild(sheet);
    });
    await expect.poll(async () => (await tokens(page, ['--ground']))['--ground']).toBe('#efe8d8');
  });
});

test.describe('the sidebar folds', () => {
  test('to a rail of icons on a wide screen, and stays folded after a reload', async ({ page, context }) => {
    const org = await seedOrg('nav-rail');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/designer');
    const rail = page.getByTestId('sidebar-rail');
    await expect(rail).toBeEnabled();
    await expect(rail).toHaveAttribute('aria-label', 'Collapse the sidebar');
    await rail.click();
    await expect(page.locator('html')).toHaveAttribute('data-nav', 'rail');
    await expect(rail).toHaveAttribute('aria-label', 'Expand the sidebar');
    await expect.poll(async () => (await page.getByTestId('sidebar').boundingBox())?.width ?? 0).toBeLessThan(80);
    // Names are gone from sight, not from the page: each item keeps its name.
    await expect(page.getByTestId('nav-billing')).toHaveAttribute('data-tip', 'Billing');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-nav', 'rail');
    await page.getByTestId('sidebar-rail').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-nav', /.+/);
    await expect.poll(async () => (await page.getByTestId('sidebar').boundingBox())?.width ?? 0).toBeGreaterThan(200);
  });

  test('a folded group hides its items, except the page you are on', async ({ page, context }) => {
    const org = await seedOrg('nav-folds');
    await useSession(context, org);
    await page.goto('/designer');
    const fold = page.getByTestId('sidebar-fold-operations');
    await expect(fold).toBeEnabled();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('nav-billing')).toBeVisible();
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('nav-billing')).toBeHidden();
    await expect(page.getByTestId('nav-couriers')).toBeHidden();
    // Folded before the first paint on the next page, not after hydration.
    await page.reload();
    await expect(page.getByTestId('nav-couriers')).toBeHidden();
    // On one of its pages the group shows itself: a fold never hides where you are.
    await page.goto('/designer/billing');
    await expect(page.getByTestId('nav-billing')).toBeVisible();
    await expect(page.getByTestId('nav-billing')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('sidebar-fold-operations')).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe("a page's guide", () => {
  test('shows the page\'s one line, hides, stays hidden, and comes back from Help', async ({ page, context }) => {
    const org = await seedOrg('guide-hide');
    await useSession(context, org);
    await page.goto('/designer/billing');
    const guide = page.getByTestId('section-guide');
    await expect(guide).toBeVisible();
    // One line (preview36's compact banner): the first step here, all three in the Help panel. The band's only
    // list is preview36's three fallback tiles (the look as preview36 draws it) — no numbered step is in it.
    await expect(guide.getByTestId('section-guide-line')).toHaveText(HELP['billing']?.steps[0] ?? '(no first step)');
    await expect(guide.locator('li')).toHaveCount(3);
    await expect(guide.locator('li')).toHaveText([/Learn/, /Explore/, /Get going/]);
    await expect(guide.locator('ol')).toHaveCount(0);
    await page.getByTestId('section-guide-hide').click();
    await expect(guide).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('section-guide')).toBeHidden();
    // Another page's guide is its own: hiding one hides only that one.
    await page.goto('/designer/inventory');
    await expect(page.getByTestId('section-guide')).toBeVisible();
    await page.goto('/designer/billing');
    await page.getByTestId('help-button').click();
    await page.getByTestId('help-show-guide').click();
    await expect(page.getByTestId('section-guide')).toBeVisible();
  });

  test('Scene Studio carries no guide', async ({ page, context }) => {
    const org = await seedOrg('guide-scene');
    await useSession(context, org);
    await page.goto('/scene');
    // The heading proves the page rendered; then the absence is a fact, not a race.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('section-guide')).toHaveCount(0);
  });
});
