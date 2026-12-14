/**
 * SETTINGS — what is configured, and what this product refuses to pretend is.
 *
 * Since sir's 7 December Settings (tests/s7-settings.spec.ts walks his whole page), this file keeps the
 * claims that survive from the page before it: the nav reaches it; the model provider is stated and a
 * fake one says so (his Privacy › Your data and AI); the studio's name is the one control with a printed
 * consequence (his General › Studio or house name); an empty one is refused; a failed read says it failed.
 *
 * The old page's read-only statements about a per-character measurement unit, a spend ceiling, the rate
 * card and the dev sign-in banner are not on his page — each pointed at where the thing really lives —
 * so their tests went with them. Their negative half still holds and is kept: his page draws no switch
 * that records nothing (the last test below).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';

test.describe('settings', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('cfg');
    await useSession(context, org);
  });

  test('the nav reaches Settings', async ({ page }) => {
    await page.goto('/scene');
    const item = page.getByTestId('nav-settings');
    await expect(item).toHaveAttribute('data-built', 'true');
    await item.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId('s7set-section-general')).toBeVisible();
  });

  /**
   * THE PROVIDER IS THE MOST CONSEQUENTIAL FACT ABOUT "YOUR DATA AND AI", and the suite runs against the
   * fake one — so the warning must be present and must say what is and is not affected.
   */
  test('the provider in force is stated, and a fake one says so', async ({ page }) => {
    await page.goto('/settings?tab=privacy');
    await expect(page.getByTestId('cfg-llm-provider')).toHaveText('fake');
    await expect(page.getByTestId('cfg-llm-fake')).toBeVisible();
    await expect(page.getByTestId('cfg-llm-fake')).toContainText('FAKE PROVIDER');
    /* The breakdown is NOT a model's work, and the warning must not imply it is. */
    await expect(page.getByTestId('cfg-llm-fake')).toContainText('parsed deterministically');
    /* And it is read-only: set on the server, not here. */
    await expect(page.getByTestId('cfg-llm-readonly')).toContainText('Read-only');
  });

  /** THE CONTROL WITH A PRINTED CONSEQUENCE: the studio's name heads every costume sheet. */
  test('the studio can be renamed, and the name is what the server keeps', async ({ page }) => {
    await page.goto('/settings');
    const house = page.getByTestId('s7set-house');
    await expect(page.getByTestId('s7set-save')).toBeEnabled();
    await house.fill('');
    /* More than one character — a one-character test passes against a field that remounts on every keystroke. */
    await house.pressSequentially('Sunflower Atelier');
    await expect(house).toHaveValue('Sunflower Atelier');
    await page.getByTestId('s7set-save').click();
    await expect(page.getByTestId('s7set-saved')).toHaveAttribute('role', 'status');

    await page.reload();
    await expect(page.getByTestId('s7set-house')).toHaveValue('Sunflower Atelier');
  });

  test('an empty studio name is refused rather than stored', async ({ page }) => {
    await page.goto('/settings');
    const house = page.getByTestId('s7set-house');
    await expect(page.getByTestId('s7set-save')).toBeEnabled();
    await house.fill('   ');
    await page.getByTestId('s7set-save').click();
    await expect(page.getByTestId('s7set-saved')).toHaveAttribute('role', 'alert');
    await expect(page.getByTestId('s7set-saved')).toContainText('broken document');
  });

  test('a failed read says the read failed rather than showing an unconfigured production', async ({ page }) => {
    await page.route('**/api/settings', (route) => route.fulfill({
      status: 500, contentType: 'application/json',
      body: JSON.stringify({ error: 'no' }),
    }));
    await page.goto('/settings?tab=privacy');
    await expect(page.getByTestId('cfg-failed')).toBeVisible();
    await expect(page.getByTestId('cfg-failed')).toContainText('not a production with nothing');
    await expect(page.getByTestId('cfg-llm-provider')).toHaveCount(0);
  });

  /**
   * NO SWITCH THAT RECORDS NOTHING. His Privacy draws switches for training on projects, keeping history,
   * sharing boards and marketing consent, and his Account draws two-step verification and a Google sign-in;
   * nothing stores any of them, so none is drawn. The one switch Privacy has records something: Newsletters
   * and offers (sir's 14 December Marketing, 0215), the same stored state the unsubscribe link changes.
   */
  test('Privacy and Account draw no switch that records nothing', async ({ page }) => {
    await page.goto('/settings?tab=privacy');
    await expect(page.getByTestId('cfg-llm-provider')).toBeVisible();
    // Exactly one switch, and it is the stored one, named for what it records.
    await expect(page.getByTestId('s7set-section-privacy').getByRole('switch', { name: 'Newsletters and offers' })).toHaveCount(1);
    await expect(page.getByTestId('s7set-section-privacy').getByRole('switch')).toHaveCount(1);
    await page.getByTestId('s7set-nav-account').click();
    await expect(page.getByTestId('s7set-email')).toBeVisible();
    await expect(page.getByTestId('s7set-section-account').getByRole('switch')).toHaveCount(0);
    await expect(page.getByTestId('s7set-section-account')).not.toContainText('Two-step');
  });
});
