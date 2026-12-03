/**
 * THE TEACHER'S SCENE STUDIO HEAD ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): his title and figures above the studio, every
 * figure counted from the script's own breakdown ("—" where there is nothing
 * to count, never 0), and his "Ask about this script" box routing to the
 * views that answer it — no model reads the script.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, seedWarnedScript, useSession } from './fixtures';

test('no script yet: his head, and nothing counted', async ({ page, context }) => {
  const org = await seedOrg('ss-empty');
  await useSession(context, org);
  await page.goto('/scene');
  await pageReady(page);
  const hero = page.getByTestId('ss-hero');
  await expect(hero.locator('h1')).toContainText('Scene Studio');
  await expect(hero.getByTestId('ss-stat-scenes')).toContainText('—');
  await expect(hero.getByTestId('ss-stat-budget')).toContainText('—');
  // The studio itself is still there, under his head.
  await expect(page.getByTestId('attach')).toBeVisible();
});

test('a parsed script: his figures are the breakdown’s, and his box routes questions to the views that answer them', async ({ page, context }) => {
  const org = await seedOrg('ss-figures');
  await useSession(context, org);
  await seedWarnedScript(org);
  await page.goto('/scene');
  await pageReady(page);
  const hero = page.getByTestId('ss-hero');
  await expect(hero.getByTestId('ss-stat-scenes')).toContainText('2');
  await expect(hero.getByTestId('ss-stat-scenes')).toHaveAttribute('href', '/scene');
  await expect(hero.getByTestId('ss-stat-changes')).toHaveAttribute('href', '/scene/flow');
  await hero.getByTestId('ss-ask').pressSequentially('flag every costume change');
  await hero.getByTestId('ss-send').click();
  await expect(page).toHaveURL(/\/scene\/flow$/);
  await page.goBack();
  await pageReady(page);
  // Going back can restore the box with the last question in it; a new question starts from an empty box.
  await page.getByTestId('ss-hero').getByTestId('ss-ask').fill('');
  await page.getByTestId('ss-hero').getByTestId('ss-ask').pressSequentially('what did naval officers wear in 1962');
  await page.getByTestId('ss-hero').getByTestId('ss-ask').press('Enter');
  await expect(page).toHaveURL(/\/research\?q=what%20did%20naval%20officers%20wear%20in%201962$/);
});
