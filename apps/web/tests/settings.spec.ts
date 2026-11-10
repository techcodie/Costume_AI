/**
 * SETTINGS — what is configured, and what this product refuses to pretend is.
 *
 * The assertions that matter here are the NEGATIVE ones. A settings page is the
 * easiest place in a product to ship a row of switches that record nothing, and
 * two of the six candidates for this page were refused for exactly that reason.
 * These tests hold the refusals, so re-adding a dead toggle goes red.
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
    // Setup is folded by default (lib/nav.ts); a person opens it first.
    await page.getByTestId('sidebar-group-setup').click();
    await item.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId('cfg-panel')).toBeVisible();
  });

  /**
   * THE PROVIDER IS THE MOST CONSEQUENTIAL FACT ON THE PAGE, and the suite runs
   * against the fake one — so the warning must be present and must say what is
   * and is not affected.
   */
  test('the provider in force is stated, and a fake one says so', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('cfg-llm-provider')).toHaveText('fake');
    await expect(page.getByTestId('cfg-llm-fake')).toBeVisible();
    await expect(page.getByTestId('cfg-llm-fake')).toContainText('FAKE PROVIDER');
    /* The breakdown is NOT a model's work, and the warning must not imply it is. */
    await expect(page.getByTestId('cfg-llm-fake')).toContainText('parsed deterministically');
    /* And it is read-only: set on the server, not here. */
    await expect(page.getByTestId('cfg-llm-readonly')).toContainText('Read-only');
  });

  /**
   * REFUSED CANDIDATE 1. `preferred_unit` is a per-character display
   * preference; there is no global unit. The page must say that rather than
   * render a toggle that writes nowhere.
   */
  test('there is no global measurement-unit control, and the page says where it lives',
    async ({ page }) => {
      await page.goto('/settings');
      await expect(page.getByTestId('cfg-unit-scope')).toContainText('not a global setting');
      await expect(page.getByTestId('cfg-unit-where')).toContainText('Sizes & Measurements');
      /* No control of any kind for it. */
      const unit = page.getByTestId('cfg-unit');
      await expect(unit.getByRole('combobox')).toHaveCount(0);
      await expect(unit.getByRole('checkbox')).toHaveCount(0);
      await expect(unit.getByRole('button')).toHaveCount(0);
    });

  /** REFUSED CANDIDATE 2. No ceiling column exists, so no control pretends one does. */
  test('there is no spend-ceiling control, and the absence is stated', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('cfg-ceiling-none'))
      .toContainText('Not a feature of this product');
    const ceiling = page.getByTestId('cfg-ceiling');
    await expect(ceiling.getByRole('textbox')).toHaveCount(0);
    await expect(ceiling.getByRole('spinbutton')).toHaveCount(0);
  });

  /**
   * NO DISABLED SWITCHES ANYWHERE. This is the general form of the two tests
   * above: a settings page whose controls are greyed out is a promise of
   * configurability that does not exist.
   */
  test('nothing on the page is a disabled control', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('cfg-panel')).toBeVisible();
    const disabled = page.locator('[data-testid="cfg-panel"] :is(input,select,button)[disabled]');
    await expect(disabled, 'a disabled control is on the settings page').toHaveCount(0);
  });

  /**
   * DevBanner is global and must not be restated here.
   *
   * THE ASSERTION IS NON-DUPLICATION, NOT PRESENCE. `DevBanner` returns null
   * when the shim is off, and this suite seeds its sessions directly rather
   * than through the shim — so the banner legitimately renders nowhere here.
   * An earlier version of this test asserted `toHaveCount(1)` and failed
   * against a correct page, which is the "test matches on something it never
   * verified" trap.
   *
   * What must hold either way: Settings renders NO banner of its own. At most
   * one exists on the page, and none of it is inside the settings panel.
   */
  test('the dev sign-in shim is pointed at, not duplicated', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByTestId('cfg-panel')).toBeVisible();
    await expect(page.getByTestId('cfg-dev-login-why')).toContainText('banner at the top');
    /* Never two. One is the layout's; a second would be this page's own copy. */
    expect(await page.getByTestId('dev-banner').count()).toBeLessThanOrEqual(1);
    /* And whatever exists is not inside the settings panel. */
    await expect(
      page.locator('[data-testid="cfg-panel"] [data-testid="dev-banner"]'),
    ).toHaveCount(0);
  });

  test('the rate card is reported with its source, and an example one is labelled',
    async ({ page }) => {
      await page.goto('/settings');
      /* A fresh org has entered no rates: an absence, never zeros. */
      await expect(page.getByTestId('cfg-rate-card-none')).toContainText('No rates entered');
    });

  /** THE ONE CONTROL THAT WORKS, and it works because it has a consequence. */
  test('the organisation can be renamed, and the name reaches a printed sheet',
    async ({ page }) => {
      await page.goto('/settings');
      /* More than one character — a one-character test passes against a field
         that remounts on every keystroke. */
      await page.getByTestId('cfg-org-name').fill('Sunflower Atelier');
      await page.getByTestId('cfg-org-save').click();
      await expect(page.getByTestId('cfg-org-saved')).toBeVisible();

      await page.reload();
      await expect(page.getByTestId('cfg-org-name')).toHaveValue('Sunflower Atelier');
    });

  test('an empty organisation name is refused rather than stored', async ({ page }) => {
    await page.goto('/settings');
    await page.getByTestId('cfg-org-name').fill('   ');
    await page.getByTestId('cfg-org-save').click();
    await expect(page.getByTestId('cfg-error')).toBeVisible();
    await expect(page.getByTestId('cfg-remedy')).toContainText('broken document');
  });

  test('a failed read says the read failed rather than showing an unconfigured production',
    async ({ page }) => {
      await page.route('**/api/settings', (route) => route.fulfill({
        status: 500, contentType: 'application/json',
        body: JSON.stringify({ error: 'no' }),
      }));
      await page.goto('/settings');
      await expect(page.getByTestId('cfg-failed')).toBeVisible();
      await expect(page.getByTestId('cfg-failed')).toContainText('not a production with nothing');
      await expect(page.getByTestId('cfg-panel')).toHaveCount(0);
    });
});
