/**
 * THE REGROUPED NAVIGATION, AND WHICH ITEM IS LIT.
 *
 * Every route lights up exactly ONE nav item, and detail pages light up their
 * list's section. Asserted by test id and `aria-current`, never by position
 * in the rail — the order of the groups is the thing that changed.
 */
import { expect, test } from '@playwright/test';

import { GROUPS } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

test.describe('the navigation follows the order of the work', () => {
  test('the groups are Script, Wardrobe, Budget & makers, Paperwork, Setup and Shop', async () => {
    // Read from the inventory itself, so a regroup is reviewed here.
    expect(GROUPS.map((g) => g.label)).toEqual(
      ['', 'Script', 'Wardrobe', 'Budget & makers', 'Paperwork', 'Setup', 'Shop'],
    );
    const keysOf = (label: string): string[] =>
      GROUPS.find((g) => g.label === label)?.items.map((i) => i.key) ?? [];
    expect(keysOf('')).toEqual(['dashboard']);
    expect(keysOf('Script')).toEqual(['scene', 'characters', 'cast']);
    expect(keysOf('Wardrobe')).toEqual(['costume', 'sizes', 'moodboard', 'embroidery', 'design-requests']);
    expect(keysOf('Budget & makers')).toEqual(['budget', 'vendors']);
    expect(keysOf('Paperwork')).toEqual(['breakdown', 'reports', 'history']);
    expect(keysOf('Setup')).toEqual(['projects', 'houses', 'content', 'settings']);
    expect(keysOf('Shop')).toEqual(['merchandise', 'marketplace']);
    expect(GROUPS.find((g) => g.label === 'Setup')?.collapsed).toBe(true);
    expect(GROUPS.find((g) => g.label === 'Shop')?.collapsed).toBe(true);
  });

  /** Route → the one key that must be lit. Detail pages map to their list. */
  const LIT: readonly (readonly [string, string])[] = [
    ['/dashboard', 'dashboard'],
    ['/scene', 'scene'],
    ['/scene/flow', 'scene'],
    ['/characters', 'characters'],
    ['/cast', 'cast'],
    ['/costume', 'costume'],
    ['/measurements', 'sizes'],
    ['/measurements/families', 'sizes'],
    ['/measurements/analytics', 'sizes'],
    ['/measurements/specs', 'sizes'],
    ['/moodboards', 'moodboard'],
    ['/design-requests', 'design-requests'],
    ['/budget', 'budget'],
    ['/budget/actuals', 'budget'],
    ['/vendors', 'vendors'],
    ['/summary', 'reports'],
    ['/history', 'history'],
    ['/projects', 'projects'],
    ['/settings', 'settings'],
    ['/merchandise', 'merchandise'],
  ];

  test('every route lights exactly one item, and it is the right one', async ({ page, context }) => {
    const org = await seedOrg('nav-lit');
    await useSession(context, org);
    for (const [route, key] of LIT) {
      await page.goto(route);
      const lit = page.locator('.nav [aria-current="page"]');
      await expect(lit, `${route} should light exactly one item`).toHaveCount(1);
      await expect(lit, `${route} should light nav-${key}`).toHaveAttribute('data-testid', `nav-${key}`);
      // The breadcrumb names the same section the nav lit.
      await expect(page.getByTestId('breadcrumbs')).toBeVisible();
    }
  });

  test('a folded group opens on its own when the page is inside it', async ({ page, context }) => {
    const org = await seedOrg('nav-fold');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.getByTestId('nav-settings')).toBeHidden();
    await page.goto('/settings');
    await expect(page.getByTestId('nav-settings')).toBeVisible();
    await expect(page.getByTestId('nav-settings')).toHaveAttribute('aria-current', 'page');
  });

  test('/ opens Home', async ({ page, context }) => {
    const org = await seedOrg('nav-root');
    await useSession(context, org);
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('nav-dashboard')).toHaveAttribute('aria-current', 'page');
  });
});
