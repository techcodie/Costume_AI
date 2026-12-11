/**
 * preview36 PHASE 8: WHO USES COSTUME AI — the eight roles and their homes,
 * the public explanation since Update 5, Prompt 6 (accounts per role exist;
 * your own home and answers are /home and /account, tested in accounts.spec).
 *
 * What is asserted: eight roles, the designer's by default; a role's tiles
 * point at real pages, the look reviews tile at this production's tab; the
 * page is open signed out and offers that role's sign-up; and Settings
 * reaches it.
 */
import { expect, test } from '@playwright/test';

import { ROLES } from '../lib/roles';
import { seedOrg, useSession } from './fixtures';
import { browserFor, guestOf } from './journeys/people';

test('eight roles, each with its home and where it starts; Settings reaches the page', async ({ page, context }) => {
  expect(ROLES.map((r) => r.key)).toEqual(['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student']);
  const org = await seedOrg('roles');
  await useSession(context, org);

  await page.goto('/roles');
  await expect(page.getByTestId('roles-home')).toHaveAttribute('href', '/home');
  for (const r of ROLES) await expect(page.getByTestId(`role-tab-${r.key}`)).toHaveCount(1);
  await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'designer');

  // The cast's home: Look reviews is this production's tab.
  await page.getByTestId('role-tab-cast').click();
  await expect(page).toHaveURL(/\/roles\?role=cast$/);
  await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'cast');
  await expect(page.getByTestId('role-tile').filter({ hasText: 'Look reviews' })).toHaveAttribute('href', `/projects/${org.projectId}/looks`);
  await expect(page.getByTestId('role-tile').filter({ hasText: 'Sizes & Measurements' })).toHaveAttribute('href', '/measurements');

  // Settings reaches it.
  await page.goto('/settings');
  await expect(page.getByTestId('settings-account-link')).toHaveAttribute('href', '/account');
  await page.getByTestId('settings-roles-link').click();
  await expect(page).toHaveURL(/\/roles$/);
});

test('the roles are open signed out, and each offers its own sign-up', async ({ browser }) => {
  const fresh = await browser.newContext();
  try {
    const page = await fresh.newPage();
    await page.goto('/roles?role=tailor');
    await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'tailor');
    await expect(page.getByTestId('roles-sign-up')).toHaveAttribute('href', '/sign-up/tailor');
  } finally {
    await fresh.close();
  }
});

/*
 * A guest is refused the studio's own pages (the API's guest allowlist), so the
 * tiles here must not link a guest into them: found by a crawl signed in as the
 * demo crew, which reached forty refused pages through this page alone.
 */
test('a guest reads where each role starts, and is not linked into the studio’s own pages', async ({ browser }) => {
  const org = await seedOrg('roles-guest');
  const who = await guestOf(org, { name: 'Guest crew', persona: 'crew', role: 'crew' });
  const { page, close } = await browserFor(browser, who);
  try {
    await page.goto('/roles?role=designer');
    await expect(page.getByTestId('roles-guest')).toBeVisible();
    await expect(page.getByTestId('roles-home')).toHaveAttribute('href', '/home');
    // Non-vacuous: the tiles are drawn, as words.
    await expect(page.getByTestId('role-tile').filter({ hasText: 'Scene Studio' })).toBeVisible();
    await expect(page.locator('a[data-testid="role-tile"]')).toHaveCount(0);
    await page.getByTestId('role-tab-tailor').click();
    await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'tailor');
    await expect(page.getByTestId('role-tile').first()).toBeVisible();
    await expect(page.locator('a[data-testid="role-tile"]')).toHaveCount(0);
  } finally {
    await close();
  }
});
