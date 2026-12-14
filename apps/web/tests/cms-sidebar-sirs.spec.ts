/**
 * SIR'S SIDEBAR, AS HIS 14 DECEMBER FILE BEHAVES (components/cms/CmsShell.tsx, nav.ts).
 *
 *   - Overview lists Orders and payments, as his does.
 *   - Email marketing opens into Newsletters, Promotional offers and Welcome emails; Welcome emails folds its own
 *     three. A line opens that kind on the page, and the page's tab lights the same line back.
 *   - Every figure shows, 0 included.
 * Fresh org; the admin is made by SQL as cms-marketing.spec.ts does.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  return org;
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
}

test('Overview lists Orders and payments, and Email marketing opens into his kinds of campaign', async ({ page, context }) => {
  const a = await admin('cms-side-sirs');
  await useSession(context, a);
  await open(page, '/admin');
  const side = page.locator('#sb');
  const overview = side.locator('[data-grp="Overview"]');
  await expect(overview).toHaveAttribute('aria-expanded', 'true');
  await expect(side.locator('[data-nav="orders"]')).toHaveCount(1);
  await expect(side.locator('[data-nav="orders"] em')).toHaveText(/^\d[\d,]*$/);

  await side.locator('[data-grp="Marketing"]').click();
  const mk = side.locator('[data-nav="mkemail"]');
  await expect(mk).toBeVisible();
  // Not visited yet: folded, as his MKXO.mkemail starts.
  await expect(side.locator('[data-nav-drop^="mkemail|"]')).toHaveCount(0);
  await mk.click();
  await expect(page).toHaveURL(/\/admin\/mkemail$/);
  await expect(side.locator('[data-nav-drop^="mkemail|"]')).toHaveCount(3);
  await expect(side.locator('[data-nav-drop="mkemail|newsletter"]')).toContainText('Newsletters');
  await expect(side.locator('[data-nav-drop="mkemail|promo"]')).toContainText('Promotional offers');
  await expect(side.locator('[data-nav-drop="mkemail|welcome"]')).toContainText('Welcome emails');
  // Figures show at 0 too.
  await expect(side.locator('[data-nav-drop="mkemail|newsletter"] em')).toHaveText('0');

  await side.locator('[data-nav-drop="mkemail|newsletter"]').click();
  await expect(page).toHaveURL(/\/admin\/mkemail\?type=newsletter$/);
  await expect(page.locator('[role="tab"][data-tab="newsletter"]')).toHaveAttribute('aria-selected', 'true');
  await expect(side.locator('[data-nav-drop="mkemail|newsletter"]')).toHaveClass(/cms-on/);

  // Welcome emails folds its own three; picking one opens that welcome email's kind.
  await side.locator('[data-rgx="mkemail|welcome"]').click();
  await expect(side.locator('[data-nav-drop^="mkemail|welcome:"]')).toHaveCount(3);
  await expect(side.locator('[data-nav-drop^="mkemail|welcome:"]')).toHaveText([/People joining/, /People subscribing/, /Not subscribing/]);
  await side.locator('[data-nav-drop="mkemail|welcome:joining"]').click();
  await expect(page).toHaveURL(/\?type=welcome(%3A|:)joining$/);
  await expect(page.locator('[role="tab"][data-tab="welcome"]')).toHaveAttribute('aria-selected', 'true');

  // A tab on the page lights the same line in the sidebar.
  await page.locator('[role="tab"][data-tab="promo"]').click();
  await expect(page).toHaveURL(/\?type=promo$/);
  await expect(side.locator('[data-nav-drop="mkemail|promo"]')).toHaveClass(/cms-on/);
  await expect(side.locator('[data-nav-drop="mkemail|newsletter"]')).not.toHaveClass(/cms-on/);

  // Leaving for another Marketing page keeps it open, as his does once visited.
  await side.locator('[data-nav="mkwa"]').click();
  await expect(page).toHaveURL(/\/admin\/mkwa$/);
  await expect(side.locator('[data-nav-drop^="mkemail|"]').first()).toBeVisible();
});
