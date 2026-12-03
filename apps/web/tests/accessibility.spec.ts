/**
 * EVERYONE CAN USE IT, CHECKED BY TESTS (Update 5, Prompt 17.8).
 *
 * axe-core (`@axe-core/playwright`, a dev dependency added for exactly this)
 * runs on the sign-in and on ten representative pages — one per area of the
 * product — in the default theme (Noir went with the old frame's picker), and fails on any violation
 * axe rates `serious` or `critical`. Two more claims axe does not make:
 *
 *   - every icon-only button that shows a tooltip has an accessible name equal
 *     to it, word for word (a mismatch is invisible to anyone sighted, and
 *     the repository's rules call an accessible name a second rendering of the same fact);
 *   - with reduced motion asked for, nothing on the page is animating once it
 *     has loaded (`document.getAnimations()` is empty), the user-started
 *     sign-in video apart.
 *
 * Each page waits on its own h1 before it is measured, so no check runs on a
 * page that has not rendered; and each list is counted before it is judged.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { THEME_STORAGE_KEY } from '../lib/themes';
import { seedOrg, useSession } from './fixtures';

/** Ten pages, one per area: home, productions, people, sizes, design, merchandise, network, community, plans, care. */
const PAGES = [
  '/designer', '/projects', '/characters', '/measurements', '/moodboards',
  '/merchandise', '/vendors', '/marketplace', '/plans', '/care',
] as const;

/* One theme since the teacher's frame (30 November 2026): a stored Noir gives way to the default (themes.spec.ts). */
const THEMES = ['prussian'] as const;

interface Finding { id: string; impact: string; help: string; nodes: string[] }

async function seriousViolations(page: Page): Promise<Finding[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, impact: v.impact ?? '', help: v.help, nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) }));
}

/** Icon-only buttons (no letter or digit in what they show) whose tooltip differs from their name. */
async function tooltipMismatches(page: Page): Promise<{ checked: number; bad: string[] }> {
  return page.evaluate(() => {
    const bad: string[] = [];
    let checked = 0;
    for (const el of document.querySelectorAll<HTMLElement>('button[title], a[title][role="button"]')) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (/[\p{L}\p{N}]/u.test(el.innerText)) continue;
      checked += 1;
      const title = el.getAttribute('title') ?? '';
      const labelledBy = el.getAttribute('aria-labelledby');
      const name = el.getAttribute('aria-label')
        ?? (labelledBy === null ? null : labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
        ?? (el.textContent ?? '');
      if (name.trim() !== title.trim()) bad.push(`"${name.trim()}" ≠ tooltip "${title.trim()}" (${el.getAttribute('data-testid') ?? el.className})`);
    }
    return { checked, bad };
  });
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate(([key, value]) => {
    if (value === 'prussian') window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  }, [THEME_STORAGE_KEY, theme] as const);
}

test.describe('accessibility', () => {
  test('the sign-in has no serious or critical axe violation, in the default theme', async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    try {
      await page.goto('/sign-in');
      for (const theme of THEMES) {
        await setTheme(page, theme);
        await page.goto('/sign-in');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(theme === 'prussian' ? null : theme);
        expect(await seriousViolations(page), `/sign-in in ${theme}`).toEqual([]);
      }
    } finally {
      await context.close();
    }
  });

  test('ten representative pages have no serious or critical axe violation, in the default theme', async ({ page, context }) => {
    test.setTimeout(300_000);
    const org = await seedOrg('a11y-axe');
    await useSession(context, org);
    await page.goto('/designer');
    const failures: string[] = [];
    let scanned = 0;
    for (const theme of THEMES) {
      await setTheme(page, theme);
      for (const route of PAGES) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 }), route).toBeVisible();
        const found = await seriousViolations(page);
        for (const f of found) failures.push(`${theme} ${route}: ${f.impact} ${f.id} — ${f.help} — ${f.nodes.join(' | ')}`);
        scanned += 1;
      }
    }
    expect(scanned).toBe(THEMES.length * PAGES.length);
    expect(failures).toEqual([]);
  });

  test('every icon-only button says what its tooltip says', async ({ page, context }) => {
    const org = await seedOrg('a11y-tooltips');
    await useSession(context, org);
    const bad: string[] = [];
    let checked = 0;
    for (const [width, route] of [[1600, '/designer'], [1024, '/designer'], [390, '/designer'], [1440, '/characters'], [1440, '/plans']] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const r = await tooltipMismatches(page);
      checked += r.checked;
      bad.push(...r.bad.map((b) => `${route} @${width}: ${b}`));
    }
    // Non-vacuity: the Menu bar's Search and the Scripts tab are icon-only with tooltips on every Designer page.
    expect(checked).toBeGreaterThanOrEqual(5);
    expect(bad).toEqual([]);
  });

  test('with reduced motion asked for, nothing is animating once a page has loaded', async ({ browser }) => {
    const org = await seedOrg('a11y-motion');
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await useSession(context, org);
    const page = await context.newPage();
    try {
      for (const route of ['/designer', '/characters', '/plans', '/vendors']) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        // Polled: a finite animation that started on load has to have ended, not merely be short.
        await expect.poll(() => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? a.id ?? 'animation')), { message: route })
          .toEqual([]);
      }
    } finally {
      await context.close();
    }
  });
});
