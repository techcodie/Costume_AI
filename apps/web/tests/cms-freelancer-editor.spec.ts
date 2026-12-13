/**
 * A FREELANCER'S PROFILE, CORRECTED BY THE ADMIN IN ONE DRAWER (sir, 13 December 2026: "while we edit any product we
 * click on edit, if we have side bar open as profile card, as when we do changes, it should be seen on live preview").
 *
 * A freelancer writes a portfolio and publishes it. The admin opens it from the Profiles table by clicking its row;
 * the drawer's top is the Community's own card, and it follows what is typed, key by key, while the field keeps its
 * focus. Verifying the profile acts at once and leaves the typing in place. One Save changes the freelancer's profile
 * and its published copy together (0203), and the Community shows it.
 *
 * Text is typed one key at a time and more than one key: a field that lost focus after the first key would hold one
 * letter. The profile is found by its ids, never by where it is drawn; the search box only brings it onto the page.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'People Admin' where id = ${org.userId}::uuid`);
}

test('the admin edits a freelancer’s profile with the Community card as its live preview, and the Community shows it', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const admin = await seedOrg('fl-editor-admin');
  const free = await seedOrg('fl-editor-free');
  await makeAdmin(admin);
  await withOwner((sql) => sql`update users set persona = 'freelancer', email_verified_at = now() where id = ${free.userId}::uuid`);

  // The freelancer's own portfolio, published by the freelancer.
  const freeContext = await browser.newContext();
  let portfolioId = '';
  let publicId = '';
  try {
    await useSession(freeContext, free);
    const put = await freeContext.request.put('/api/community/mine', { data: {
      name: 'Vesna Petrovic', role: 'Master Tailor', category: 'tailoring', city: 'Mumbai, IN',
      caption: 'Hand-padded jackets, cut to the actor.', years: 9, rateText: '₹6,500', ratePer: '/ garment', available: true,
    } });
    expect(put.ok(), await put.text()).toBe(true);
    portfolioId = ((await put.json()) as { id: string }).id;
    const published = await freeContext.request.post('/api/community/mine/publish');
    expect(published.ok(), await published.text()).toBe(true);
    publicId = ((await published.json()) as { id: string }).id;
  } finally {
    await freeContext.close();
  }
  expect(portfolioId).not.toBe('');
  expect(publicId).not.toBe('');

  await useSession(context, admin);
  await page.goto('/admin/freelancers');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-fl').pressSequentially(portfolioId);
  const row = page.locator(`[data-testid="cms-table-fl"] tr[data-row="${portfolioId}"]`);
  await expect(row).toContainText('Vesna Petrovic');
  // His "Edit card" is gone: the row opens the profile itself.
  await expect(row.locator('[data-action="Edit card"]')).toHaveCount(0);
  await row.click();

  const drawer = page.getByTestId('profile-editor');
  const preview = drawer.getByTestId('profile-editor-preview');
  const card = preview.locator(`[data-testid="cm-card"][data-portfolio="${publicId}"]`);
  await expect(drawer.locator('#pe-name')).toHaveValue('Vesna Petrovic');
  await expect(card.locator('.cm-nm2')).toHaveText('Vesna Petrovic');
  await expect(drawer.getByTestId('profile-editor-whose')).toContainText('own profile');

  // The name, one key at a time: the field keeps its focus and the card follows.
  const name = drawer.locator('#pe-name');
  await name.fill('');
  await name.pressSequentially('Vesna Milosavljevic');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Vesna Milosavljevic');
  await expect(card.locator('.cm-nm2')).toHaveText('Vesna Milosavljevic');

  const caption = drawer.locator('#pe-caption');
  await caption.fill('');
  await caption.pressSequentially('Sketches for period pieces.');
  await expect(caption).toBeFocused();
  await expect(card.locator('.cm-cp2')).toHaveText('Sketches for period pieces.');

  await drawer.locator('#pe-rate').fill('₹8,000');
  await drawer.locator('#pe-per').fill('/ sketch');
  await expect(card.locator('.cm-pz')).toHaveText('₹8,000 / sketch');

  // Verify acts at once and leaves what was typed in place.
  await drawer.getByTestId('profile-editor-verify').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Verified' })).toHaveCount(1);
  await expect(drawer.getByTestId('profile-editor-verify')).toHaveText('Remove verification');
  await expect(name).toHaveValue('Vesna Milosavljevic');

  await page.getByTestId('profile-editor-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved.' })).toHaveCount(1);
  await expect(drawer).toHaveCount(0);
  await expect(row).toContainText('Vesna Milosavljevic');
  await expect(row).toContainText('Verified');

  // Both copies: the freelancer's own profile and what studios read.
  const [own] = await withOwner((sql) => sql<{ name: string; caption: string; rate_text: string; rate_per: string; verified: boolean }[]>`
    select name, caption, rate_text, rate_per, admin_verified_at is not null as verified from freelancer_portfolios where id = ${portfolioId}::uuid`);
  expect(own).toEqual({ name: 'Vesna Milosavljevic', caption: 'Sketches for period pieces.', rate_text: '₹8,000', rate_per: '/ sketch', verified: true });
  const [shared] = await withOwner((sql) => sql<{ name: string; caption: string; rate_text: string; rate_per: string }[]>`
    select name, caption, rate_text, rate_per from public_portfolios where id = ${publicId}::uuid`);
  expect(shared).toEqual({ name: 'Vesna Milosavljevic', caption: 'Sketches for period pieces.', rate_text: '₹8,000', rate_per: '/ sketch' });

  // The admin's own studio reads the Community: the card shows the change.
  await page.goto('/graphic-designers');
  await pageReady(page);
  await expect(page.getByTestId('cm-studio')).toHaveAttribute('data-hydrated', 'true');
  const onSite = page.locator(`[data-testid="cm-card"][data-portfolio="${publicId}"]`);
  await expect(onSite.locator('.cm-nm2')).toHaveText('Vesna Milosavljevic');
  await expect(onSite.locator('.cm-cp2')).toHaveText('Sketches for period pieces.');
  await expect(onSite.locator('.cm-pz')).toHaveText('₹8,000 / sketch');
});
