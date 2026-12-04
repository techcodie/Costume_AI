/**
 * CONTENT STUDIO, A CARD IN THE TEACHER'S SIDE MENU (30 November 2026).
 *
 * On 25 November it was a tab of the Menu bar holding Scene Generation and
 * Existing Scripts. His 30 November design moves it into the side menu as its
 * own card — Content types, Scene Analysis, Scene Research, Write Your Own
 * Scenes, Audio transcriptions — with its own group page. Scene Analysis opens
 * Scene Studio, where an uploaded script is split into its scenes; the two his
 * file names that are not built yet say Coming soon. A guest, who cannot use
 * these pages, is not offered the card.
 */
import { expect, test } from '@playwright/test';

import { guestOf } from './journeys/people';
import { clickSideItem, pageReady, seedOrg, useSession } from './fixtures';

test('Content Studio is a side-menu card: Scene Analysis opens Scene Studio, and its two unbuilt pages say Coming soon', async ({ page, context }) => {
  const org = await seedOrg('content-studio-menu');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);

  await expect(page.getByTestId('menubar').getByText('Content Studio')).toHaveCount(0);
  const card = page.getByTestId('sidebar-group-content-studio');
  await expect(card.locator('.sv-bn b')).toHaveText('Content Studio');
  // His 4 December order: Scene Research before his new Video Analysis, then Scene Analysis.
  await expect(card.locator('a.sv-it')).toHaveText(['Content types', 'Scene Research', 'Video Analysis', 'Scene Analysis', 'Write Your Own Scenes', 'Audio transcriptions']);

  await clickSideItem(page, 'scene-analysis');
  await expect(page).toHaveURL(/\/scene$/);
  await pageReady(page);

  await page.goto('/studio/content-studio');
  await pageReady(page);
  await expect(page.getByTestId('studio-hub-content-studio')).toBeVisible();
  // Built since 3 December 2026: neither card says Coming soon, and each opens its page.
  for (const key of ['write-scenes', 'audio-transcriptions']) {
    await expect(page.getByTestId(`studio-card-${key}`)).toBeVisible();
    await expect(page.getByTestId(`studio-card-${key}`).getByTestId('studio-card-soon')).toHaveCount(0);
  }
  await expect(page.getByTestId('studio-card-audio-transcriptions')).toHaveAttribute('href', '/transcription/audio');
  // His 4 December Video Analysis is not built yet: its card says Coming soon, and opens the page that says so.
  await expect(page.getByTestId('studio-card-video-analysis').getByTestId('studio-card-soon')).toHaveCount(1);
  await expect(page.getByTestId('studio-card-video-analysis')).toHaveAttribute('href', '/soon/video-analysis');
  await page.getByTestId('studio-card-write-scenes').click();
  await expect(page).toHaveURL(/\/write-scenes$/);
});

test('a guest on a production is not offered Content Studio', async ({ page, context }) => {
  const org = await seedOrg('content-studio-guest');
  const guest = await guestOf(org, { name: 'Guest Director', persona: 'director', role: 'director' });
  await useSession(context, guest);
  await page.goto('/portal/reviews');
  await pageReady(page);
  // The frame is drawn for the guest (its side menu is), and Content Studio is not in it.
  await expect(page.getByTestId('sidebar')).toBeVisible();
  await expect(page.getByTestId('sidebar-group-content-studio')).toHaveCount(0);
});
