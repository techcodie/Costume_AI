/**
 * THE TEACHER'S SCENE STUDIO HEAD ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): his title above the studio and his figures under
 * its tabs (his 10 December order), every
 * figure counted from the script's own breakdown ("—" where there is nothing
 * to count, never 0), and his "Ask about this script" box routing to the
 * views that answer it — no model reads the script.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, pageReady, seedOrg, seedWarnedScript, useSession } from './fixtures';

test('no script yet: his head, and nothing counted', async ({ page, context }) => {
  const org = await seedOrg('ss-empty');
  await useSession(context, org);
  await page.goto('/scene');
  await pageReady(page);
  const hero = page.getByTestId('ss-hero');
  await expect(hero.locator('h1')).toContainText('Scene Studio');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-scenes')).toContainText('—');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-budget')).toContainText('—');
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
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-scenes')).toContainText('2');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-scenes')).toHaveAttribute('href', '/scene');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-changes')).toHaveAttribute('href', '/scene/flow');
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

/*
 * THE FIGURES FOLLOW AN UPLOAD (sir, 14 Dec: "when a script is uploaded the UI breaks"). The head is drawn on the
 * server, and an upload happens in the browser after it: the bar went on saying "—" under a sheet of scenes. It now
 * reads its figures again for the script the studio announces. Compared with the studio's own count, not a constant.
 */
test('an upload: the figures and the composer follow the new script without a reload', async ({ page, context }) => {
  const org = await seedOrg('ss-follows-upload');
  await useSession(context, org);
  await page.goto('/scene');
  await pageReady(page);
  const stats = page.getByTestId('ss-stats');
  await expect(stats).toHaveAttribute('data-script', '');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-scenes').locator('b')).toHaveText('—');

  // A mark on this document: a reload would replace the document and lose it.
  await page.evaluate(() => { Object.assign(window, { costumeNoReload: true }); });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  const count = page.getByTestId('scene-count');
  await expect(count).toHaveText(/^\d+ scenes$/);
  const scenes = (await count.textContent())?.replace(/ scenes$/, '') ?? '';
  expect(Number(scenes)).toBeGreaterThan(0);

  // Read again for the uploaded script: named by identity, settled, and the same count the studio shows.
  await expect(stats).not.toHaveAttribute('data-script', '');
  await expect(stats).toHaveAttribute('data-state', 'read');
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-scenes').locator('b')).toHaveText(scenes);
  await expect(page.getByTestId('ss-stats').getByTestId('ss-stat-characters').locator('b')).toHaveText(/^\d+$/);
  // Without a reload: the document that was marked before the upload is the one showing the new figures.
  expect(await page.evaluate(() => 'costumeNoReload' in window)).toBe(true);
});
