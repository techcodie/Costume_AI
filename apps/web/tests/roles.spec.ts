/**
 * preview36 PHASE 8: WHO USES COSTUME AI — the eight roles and their homes.
 *
 * What is asserted: the page says first that accounts per role are not built;
 * eight roles, the designer's by default; a role's tiles point at real pages,
 * the look reviews tile at this production's tab; choosing your role and
 * answering its questions — text typed key by key, a choice from a list, and
 * several options — survives a reload; another role's page says which role is
 * yours; and Settings reaches the page.
 */
import { expect, test } from '@playwright/test';

import { ROLES } from '../lib/roles';
import { seedOrg, useSession } from './fixtures';

test('eight roles, each with its home; your role and answers are kept, and nothing changes what you see', async ({ page, context }) => {
  expect(ROLES.map((r) => r.key)).toEqual(['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student']);
  const org = await seedOrg('roles');
  await useSession(context, org);

  await page.goto('/roles');
  await expect(page.getByTestId('roles-not-built')).toContainText('Accounts for each role are not built yet (D17)');
  for (const r of ROLES) await expect(page.getByTestId(`role-tab-${r.key}`)).toHaveCount(1);
  await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'designer');

  // The cast's home: Look reviews is this production's tab.
  await page.getByTestId('role-tab-cast').click();
  await expect(page).toHaveURL(/\/roles\?role=cast$/);
  await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'cast');
  await expect(page.getByTestId('role-tile').filter({ hasText: 'Look reviews' })).toHaveAttribute('href', `/projects/${org.projectId}/looks`);
  await expect(page.getByTestId('role-tile').filter({ hasText: 'Sizes & Measurements' })).toHaveAttribute('href', '/measurements');

  // The director's: choose it as yours and answer, key by key.
  await page.getByTestId('role-tab-director').click();
  await expect(page.getByTestId('role-home')).toHaveAttribute('data-role', 'director');
  await page.getByTestId('role-choose').click();
  await expect(page.getByTestId('role-mine')).toHaveText('This is your role.');
  const question = (key: string) => page.locator(`[data-testid="role-question"][data-question="${key}"]`);
  await question('credit').getByTestId('role-answer').pressSequentially('M. Basu');
  await question('approves').getByTestId('role-answer').selectOption('Character by character');
  await question('formats').locator('[data-testid="role-option"][data-option="Feature Film"]').click();
  await question('formats').locator('[data-testid="role-option"][data-option="OTT Series"]').click();
  await expect(question('formats').locator('[aria-pressed="true"]')).toHaveCount(2);

  await page.reload();
  await expect(page.getByTestId('role-mine')).toHaveText('This is your role.');
  await expect(question('credit').getByTestId('role-answer')).toHaveValue('M. Basu');
  await expect(question('approves').getByTestId('role-answer')).toHaveValue('Character by character');
  await expect(question('formats').locator('[aria-pressed="true"]')).toHaveCount(2);
  await expect(question('formats').locator('[data-testid="role-option"][data-option="Feature Film"]')).toHaveAttribute('aria-pressed', 'true');

  // Another role's page says which is yours.
  await page.getByTestId('role-tab-crew').click();
  await expect(page.getByTestId('role-yours')).toHaveText('Your role is Director.');
  await expect(page.getByTestId('role-choose')).toBeVisible();

  // Settings reaches it.
  await page.goto('/settings');
  await expect(page.getByTestId('settings-role')).toContainText('accounts for each role are not built (D17)');
  await page.getByTestId('settings-roles-link').click();
  await expect(page).toHaveURL(/\/roles$/);
});
