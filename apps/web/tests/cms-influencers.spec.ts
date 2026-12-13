/**
 * SIR'S 14 DECEMBER INFLUENCERS GROUP: his file marks its four pages "Coming soon", and so do these. Each is in the
 * sidebar under Influencers and says, in his words, what it will hold; none of them shows a figure.
 */
import { expect, test } from '@playwright/test';

import { SOON, type SoonKey } from '../components/cms/soon';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('the Influencers pages are in the sidebar, each with his Coming soon card', async ({ page, context }) => {
  const admin = await seedOrg(`infl-admin-${Math.random().toString(36).slice(2, 7)}`);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  await useSession(context, admin);
  const keys: SoonKey[] = ['infl', 'inscr', 'incp', 'incv'];
  await page.goto('/admin/infl');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.locator('[data-grp="Influencers"]')).toHaveAttribute('aria-expanded', 'true');
  for (const k of keys) {
    await page.locator(`[data-nav="${k}"]`).click();
    await expect(page.locator(`[data-nav="${k}"]`)).toHaveClass(/cms-on/);
    const card = page.getByTestId(`soon-${k}`);
    await expect(card).toContainText('Coming soon');
    await expect(card).toContainText(SOON[k].title);
    await expect(card).toContainText(SOON[k].line);
    await expect(card.locator('[class~="cms-cm-l"] > div')).toHaveCount(SOON[k].items.length);
    for (const i of SOON[k].items) await expect(card).toContainText(i);
    await expect(page.getByTestId('cms-title')).toHaveText(SOON[k].title);
    // A planned page shows no figure beside its sidebar item.
    await expect(page.locator(`[data-nav="${k}"] em`)).toHaveCount(0);
  }
});
