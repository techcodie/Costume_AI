/**
 * STOCK PICTURES IN THE IMAGE WORKSPACE (Update 5, Prompt 10e, D16), in a
 * fresh org, against the suite's fake Pexels and Freepik (tests/fake-sources.mts).
 *
 * What is asserted: the library offers Your pictures, Pexels and Freepik, and
 * nothing that can never be connected (no Envato); a Pexels search lists its pictures
 * and picking one makes it the reference, kept for the team, with the
 * photographer, the licence and its page credited under it; a saved brief
 * keeps that credit after a reload, read from the kept copy's licence; and a
 * Freepik picture is picked the same way, with Freepik's licence.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test('stock pictures from Pexels and Freepik become a brief’s reference, credited with their licence', async ({ page, context }) => {
  const org = await seedOrg('iws-stock');
  await useSession(context, org);
  await page.goto('/image-workspace');

  const source = (key: string) => page.locator(`[data-testid="iws-source"][data-source="${key}"]`);
  // The list has rendered (three sources, Pexels among them) before its
  // absence of Envato is read, so that count of nought cannot pass on a page
  // that has not loaded yet.
  await expect(page.getByTestId('iws-source')).toHaveCount(3);
  await expect(source('mine')).toHaveAttribute('aria-pressed', 'true');
  await expect(source('pexels')).toBeEnabled();
  await expect(source('freepik')).toBeEnabled();
  await expect(source('envato')).toHaveCount(0);

  // Pexels: search, pick, credited.
  await source('pexels').click();
  await page.getByTestId('iws-stock-q').pressSequentially('velvet cape');
  await page.getByTestId('iws-stock-search').click();
  await expect(page.getByTestId('iws-stock-result')).toHaveCount(2);
  await page.locator('[data-testid="iws-stock-result"][data-stock="pexels:9001"]').click();
  await expect(page.getByTestId('iws-image')).toBeVisible();
  const credit = page.getByTestId('iws-ref-licence');
  await expect(credit).toHaveText('Photo by Fake Photographer on Pexels · Pexels licence · Its page ↗');
  await expect(credit.getByRole('link', { name: 'Pexels licence' })).toHaveAttribute('href', 'https://www.pexels.com/license/');
  await expect(credit.getByRole('link', { name: 'Its page ↗' })).toHaveAttribute('href', 'https://www.pexels.com/photo/velvet-cape-9001/');

  // Saved, the brief keeps its reference, and its credit comes back from the kept copy's licence.
  await page.getByTestId('iws-prompt').pressSequentially('A velvet cape, shorter');
  await page.getByTestId('iws-save').click();
  await expect(page.getByTestId('iws-brief')).toHaveCount(1);
  await page.reload();
  await page.getByTestId('iws-brief-open').click();
  await expect(page.getByTestId('iws-image')).toBeVisible();
  await expect(page.getByTestId('iws-ref-licence')).toHaveText('Photo by Fake Photographer on Pexels · Pexels licence · Its page ↗');

  // Freepik, the same way, with its own licence.
  await page.getByTestId('iws-new').click();
  await source('freepik').click();
  await page.getByTestId('iws-stock-q').pressSequentially('silk saree');
  await page.getByTestId('iws-stock-search').click();
  await expect(page.getByTestId('iws-stock-result')).toHaveCount(2);
  await page.locator('[data-testid="iws-stock-result"][data-stock="freepik:7001"]').click();
  await expect(page.getByTestId('iws-image')).toBeVisible();
  await expect(page.getByTestId('iws-ref-licence')).toHaveText('Photo by Fake Frames on Freepik · Freepik freemium licence · Its page ↗');
  await expect(page.getByTestId('iws-ref-licence').getByRole('link', { name: 'Freepik freemium licence' }))
    .toHaveAttribute('href', 'https://www.freepik.com/profile/license/pdf/7001?lang=en');
});
