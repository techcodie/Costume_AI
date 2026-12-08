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
import { THEME_STORAGE_KEY } from '../lib/themes';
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
  /* The one theme left (the default, under the teacher's frame): its text meets AA on every ground it is painted on. */
  test('the default theme\'s text meets AA on every ground it is painted on', async ({ page, context }) => {
    const org = await seedOrg('themes-contrast');
    await useSession(context, org);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'the default is applied').toBeNull();
    const t = await tokens(page, NAMES);
    for (const name of NAMES) expect(t[name], `${name} is a six-digit colour`).toMatch(/^#[0-9a-f]{6}$/i);
    const failures: string[] = [];
    for (const [fg, bg] of [...PAIRS, ...GRADIENT_PAIRS]) {
      const ratio = contrast(valueOf(t, fg), valueOf(t, bg));
      if (ratio < 4.5) failures.push(`${fg} ${valueOf(t, fg)} on ${bg} ${valueOf(t, bg)} = ${ratio.toFixed(2)}`);
    }
    for (const [fg, bg] of LARGE_PAIRS) {
      const ratio = contrast(t[fg] ?? '', t[bg] ?? '');
      if (ratio < 3) failures.push(`(large text) ${fg} ${t[fg]} on ${bg} ${t[bg]} = ${ratio.toFixed(2)}`);
    }
    expect(failures).toEqual([]);
  });

  /*
   * The teacher's frame (30 November 2026) has no theme picker: his three colour dots set the frame
   * (tests/studio-frame.spec.ts). A theme chosen in the old sidebar would put its light text or its own
   * faces inside his white frame, so it gives way to the default the moment the frame mounts, and the
   * stored choice goes with it.
   */
  test('a theme stored before gives way to the default in his frame', async ({ page, context }) => {
    const org = await seedOrg('themes-retired');
    await useSession(context, org);
    await page.goto('/settings');
    await page.evaluate(([key]) => { window.localStorage.setItem(key, 'noir'); }, [THEME_STORAGE_KEY] as const);
    await page.goto('/designer');
    await pageReady(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY)).toBeNull();
  });

});

/*
 * The swatches and the sidebar's folds were the old frame's. The teacher's frame (30 November 2026) has his
 * three colour dots instead (tests/studio-frame.spec.ts) and folds each side-menu card behind "+N more"
 * (tests/fixtures.ts clickSideItem). A theme stored before keeps working, as the test above holds.
 */

test.describe("a page's guide", () => {
  test('is closed until the head line\'s Guide opens it; shows the page\'s one line, hides, stays as left, and comes back from Help, under Support', async ({ page, context }) => {
    const org = await seedOrg('guide-hide');
    await useSession(context, org);
    await page.goto('/designer/billing/sales');
    const guide = page.getByTestId('section-guide');
    const toggle = page.getByTestId('page-guide-toggle');
    // Closed by default (sir's 7 December pages carry only his head line): the band is there, and not shown.
    await expect(guide).toHaveCount(1);
    await expect(toggle).toBeEnabled();
    await expect(toggle).toHaveAttribute('data-open', 'false');
    await expect(guide).toBeHidden();
    await toggle.click();
    await expect(guide).toBeVisible();
    await expect(toggle).toHaveAttribute('data-open', 'true');
    // One line (preview36's compact banner): the first step here, all three in the Help panel. The band's only
    // list is preview36's three fallback tiles (the look as preview36 draws it) — no numbered step is in it.
    await expect(guide.getByTestId('section-guide-line')).toHaveText(HELP['billing']?.steps[0] ?? '(no first step)');
    await expect(guide.locator('li')).toHaveCount(3);
    await expect(guide.locator('li')).toHaveText([/Learn/, /Explore/, /Get going/]);
    await expect(guide.locator('ol')).toHaveCount(0);
    // Opened, it stays open across a reload.
    await page.reload();
    await expect(page.getByTestId('section-guide')).toBeVisible();
    // Its Hide closes it, and the head line's button follows.
    await page.getByTestId('section-guide-hide').click();
    await expect(guide).toBeHidden();
    await expect(toggle).toHaveAttribute('data-open', 'false');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-guide-toggle')).toBeEnabled();
    await expect(page.getByTestId('section-guide')).toBeHidden();
    // Another page's guide is its own: opening one opens only that one.
    await toggle.click();
    await expect(guide).toBeVisible();
    await page.goto('/designer/inventory/master');
    await expect(page.getByTestId('page-guide-toggle')).toBeEnabled();
    await expect(page.getByTestId('section-guide')).toHaveCount(1);
    await expect(page.getByTestId('section-guide')).toBeHidden();
    await page.goto('/designer/billing/sales');
    await expect(page.getByTestId('page-guide-toggle')).toBeEnabled();
    await page.getByTestId('section-guide-hide').click();
    await expect(page.getByTestId('section-guide')).toBeHidden();
    // It comes back from the page's Help, which the teacher's Support panel opens ("Help centre").
    await page.goto('/designer/billing/sales');
    await pageReady(page);
    await page.getByTestId('care-strip-care').click();
    await page.getByTestId('support-help-centre').click();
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
