/**
 * Themed Merchandise Bundles (Phase 11) — a named grouping of several
 * DIFFERENT products within one collection. See migration 0084's own
 * header for the data model; see `merchandise.spec.ts`'s own header for
 * why collections/products are driven through the real UI here rather
 * than seeded directly: this suite is testing the BUNDLE workflow, which
 * sits directly on top of the catalogue these same steps already prove
 * works.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

async function createCollection(page: Page, name: string): Promise<void> {
  await page.goto('/merchandise');
  await expect(page.getByTestId('merchandise-page')).toBeVisible();
  await page.getByTestId('merchandise-new-name').fill(name);
  await page.getByTestId('merchandise-create-submit').click();
  const card = page.getByTestId('merchandise-collection-card').filter({ hasText: name });
  await expect(card).toHaveCount(1);
  await card.click();
}

async function addProduct(page: Page, productType: string, productName: string): Promise<void> {
  await expect(page.getByTestId('merchandise-catalogue')).toBeVisible();
  await page.getByTestId('merchandise-new-product-type').selectOption({ value: productType });
  await page.getByTestId('merchandise-new-product-name').fill(productName);
  await page.getByTestId('merchandise-product-create-submit').click();
  await expect(page.getByTestId('merchandise-product-card').filter({ hasText: productName })).toHaveCount(1);
}

/** The picker's own `<option>` text is `{icon} {product name}`, so an
 * EXACT label match (what `selectOption({ label })` requires) would need
 * the icon too — resolved by VALUE instead, found via the option's own
 * text, never by position.
 *
 * WAITS FOR THE ROW TO ACTUALLY APPEAR before returning — not merely for
 * the click to dispatch. Without this, calling `addToBundle` twice in a
 * row races the first add's own async success handler (which resets the
 * picker's selection) against the second add's `selectOption`, and the
 * first add's late-arriving reset can clobber the second's selection
 * before its submit is clicked. Found by this exact race, the first time
 * this test ran. */
async function addToBundle(page: Page, productName: string): Promise<void> {
  const select = page.getByTestId('merchandise-bundle-add-select');
  const option = select.locator('option').filter({ hasText: productName });
  const value = await option.getAttribute('value');
  await select.selectOption(value ?? '');
  await page.getByTestId('merchandise-bundle-add-submit').click();
  await expect(page.getByTestId('merchandise-bundle-member-row').filter({ hasText: productName })).toHaveCount(1);
}

test.describe('themed merchandise bundles', () => {
  test('creates a bundle, adds members from the real catalogue, and it appears on the collection page', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-create');
    await useSession(context, org);
    await createCollection(page, 'Movie X');
    await addProduct(page, 'tshirt', 'Movie X Tee');
    await addProduct(page, 'hoodie', 'Movie X Hoodie');
    await addProduct(page, 'bag', 'Movie X Tote');

    await expect(page.getByTestId('merchandise-bundles-section')).toBeVisible();
    await expect(page.getByTestId('merchandise-bundles-empty')).toBeVisible();

    await page.getByTestId('merchandise-bundle-new-name').fill('Movie X Fan Pack');
    await page.getByTestId('merchandise-bundle-new-description').fill('Everything from the premiere.');
    await page.getByTestId('merchandise-bundle-create-submit').click();

    const bundleCard = page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Movie X Fan Pack' });
    await expect(bundleCard).toHaveCount(1);
    await expect(bundleCard).toContainText('0 items');
    await bundleCard.click();

    await expect(page.getByTestId('merchandise-bundle-detail')).toBeVisible();
    await expect(page.getByTestId('merchandise-bundle-items-empty')).toBeVisible();

    for (const name of ['Movie X Tee', 'Movie X Hoodie', 'Movie X Tote']) {
      await addToBundle(page, name);
      await expect(page.getByTestId('merchandise-bundle-member-row').filter({ hasText: name })).toHaveCount(1);
    }
    await expect(page.getByTestId('merchandise-bundle-member-row')).toHaveCount(3);
    await expect(page.getByTestId('merchandise-bundle-all-added')).toBeVisible();

    // THE COLLECTION PAGE NOW SHOWS THE REAL COUNT — not the create-time 0.
    await page.goto(page.url().replace(/\/bundles\/.+$/, ''));
    await expect(page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Movie X Fan Pack' })).toContainText('3 items');
  });

  test('removes a member without deleting the product, reorders, edits metadata, and survives a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-edit');
    await useSession(context, org);
    await createCollection(page, 'Edit Rig Movie');
    await addProduct(page, 'tshirt', 'Edit Rig Tee');
    await addProduct(page, 'hoodie', 'Edit Rig Hoodie');

    await page.getByTestId('merchandise-bundle-new-name').fill('Edit Rig Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Edit Rig Pack' }).click();

    await addToBundle(page, 'Edit Rig Tee');
    await addToBundle(page, 'Edit Rig Hoodie');
    await expect(page.getByTestId('merchandise-bundle-member-row')).toHaveCount(2);

    // REORDER — the tee starts first; move it down, then confirm the
    // order a RELOAD reads back matches what was written, not merely
    // what the response of the write itself echoed. The move is
    // OPTIMISTIC on screen (see MerchandiseBundleDetail's own comment),
    // so reloading before the PATCH actually lands would race — wait for
    // the real response first, the same discipline this repo's own
    // `page.waitForResponse` convention already uses elsewhere.
    const bundleUrl = page.url();
    const rows = page.getByTestId('merchandise-bundle-member-row');
    await expect(rows.nth(0)).toContainText('Edit Rig Tee');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/items/order') && r.request().method() === 'PATCH'),
      rows.nth(0).getByTestId('merchandise-bundle-member-down').click(),
    ]);
    await expect(rows.nth(0)).toContainText('Edit Rig Hoodie');
    await expect(rows.nth(1)).toContainText('Edit Rig Tee');

    await page.reload();
    await expect(page).toHaveURL(bundleUrl);
    const reloadedRows = page.getByTestId('merchandise-bundle-member-row');
    await expect(reloadedRows.nth(0)).toContainText('Edit Rig Hoodie');
    await expect(reloadedRows.nth(1)).toContainText('Edit Rig Tee');

    // EDIT METADATA — staged, with a dirty indicator, same convention the
    // customiser already uses.
    await page.getByTestId('merchandise-bundle-name').fill('Edit Rig Pack, renamed');
    await expect(page.getByTestId('merchandise-bundle-dirty-indicator')).toBeVisible();
    await expect(page.getByTestId('merchandise-bundle-save')).toBeEnabled();
    await page.getByTestId('merchandise-bundle-save').click();
    await expect(page.getByTestId('merchandise-bundle-saved-indicator')).toBeVisible();

    // REMOVE A MEMBER — the product itself must still be a real product
    // afterward, reachable from the catalogue.
    await reloadedRows.filter({ hasText: 'Edit Rig Tee' }).getByTestId('merchandise-bundle-member-remove').click();
    await page.getByTestId('merchandise-bundle-member-remove-confirm').click();
    await expect(page.getByTestId('merchandise-bundle-member-row')).toHaveCount(1);

    await page.goto(page.url().replace(/\/bundles\/.+$/, ''));
    await expect(page.getByTestId('merchandise-product-card').filter({ hasText: 'Edit Rig Tee' })).toHaveCount(1);

    // RELOAD THE BUNDLE ITSELF — name, description and the removal all
    // persisted, not merely held in the page's own memory.
    await page.goto(bundleUrl);
    await expect(page.getByTestId('merchandise-bundle-name')).toHaveValue('Edit Rig Pack, renamed');
    await expect(page.getByTestId('merchandise-bundle-member-row')).toHaveCount(1);
    await expect(page.getByTestId('merchandise-bundle-member-row')).toContainText('Edit Rig Hoodie');
  });

  test('navigates from a bundle member to its real product, and to its saved design when one exists', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-navigate');
    await useSession(context, org);
    await createCollection(page, 'Navigate Rig Movie');
    await addProduct(page, 'tshirt', 'Navigate Rig Tee');

    // SAVE A REAL DESIGN on the product first, through the real customiser —
    // never fabricated, so the bundle's own "design where available" claim
    // is honest.
    await page.getByTestId('merchandise-product-card').filter({ hasText: 'Navigate Rig Tee' })
      .getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await page.getByTestId('merchandise-design-name').fill('Navigate Rig design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    const productUrl = page.url();

    await page.goto(page.url().replace(/\/products\/.+$/, ''));
    await page.getByTestId('merchandise-bundle-new-name').fill('Navigate Rig Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Navigate Rig Pack' }).click();
    await addToBundle(page, 'Navigate Rig Tee');

    const memberRow = page.getByTestId('merchandise-bundle-member-row');
    await expect(memberRow).not.toContainText('no saved design yet');
    await memberRow.getByTestId('merchandise-bundle-member-link').click();

    // LANDS ON THE REAL PRODUCT, WITH THE REAL DESIGN AUTO-LOADED — the
    // exact same `?design=` deep link Phase 9 built, reused here rather
    // than a second mechanism.
    await expect(page).toHaveURL(/\?design=/);
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Navigate Rig design');
    expect(new URL(page.url()).pathname).toBe(new URL(productUrl).pathname);
  });

  test('deleting a bundle removes it but leaves every member product and design untouched', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-delete');
    await useSession(context, org);
    await createCollection(page, 'Delete Rig Movie');
    await addProduct(page, 'tshirt', 'Delete Rig Tee');

    await page.getByTestId('merchandise-bundle-new-name').fill('Delete Rig Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Delete Rig Pack' }).click();
    await addToBundle(page, 'Delete Rig Tee');

    await page.getByTestId('merchandise-bundle-delete').click();
    await page.getByTestId('merchandise-bundle-delete-confirm').click();

    // RETURNS TO THE COLLECTION, which no longer lists the deleted bundle —
    // and the product it contained is still a real, customisable product.
    await expect(page.getByTestId('merchandise-catalogue')).toBeVisible();
    await expect(page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Delete Rig Pack' })).toHaveCount(0);
    await expect(page.getByTestId('merchandise-product-card').filter({ hasText: 'Delete Rig Tee' })).toHaveCount(1);
  });

  test('refuses adding the same product twice, and offers nothing once every product is already a member', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-duplicate');
    await useSession(context, org);
    await createCollection(page, 'Duplicate Rig Movie');
    await addProduct(page, 'tshirt', 'Duplicate Rig Tee');

    await page.getByTestId('merchandise-bundle-new-name').fill('Duplicate Rig Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Duplicate Rig Pack' }).click();

    await addToBundle(page, 'Duplicate Rig Tee');
    await expect(page.getByTestId('merchandise-bundle-member-row')).toHaveCount(1);

    // THE PICKER ITSELF NO LONGER OFFERS IT — the honest "everything is
    // already in" state, not a disabled option sitting there unexplained.
    await expect(page.getByTestId('merchandise-bundle-all-added')).toBeVisible();
    await expect(page.getByTestId('merchandise-bundle-add-select')).toHaveCount(0);
  });

  test('the bundle section and detail page do not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('bundles-responsive');
    await useSession(context, org);
    await createCollection(page, 'Responsive Rig Movie');
    await addProduct(page, 'tshirt', 'Responsive Rig Tee');
    await page.getByTestId('merchandise-bundle-new-name').fill('Responsive Rig Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Responsive Rig Pack' }).click();
    await addToBundle(page, 'Responsive Rig Tee');
    await expect(page.getByTestId('merchandise-bundle-detail')).toBeVisible();

    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  /**
   * THE SAME CONFIRM/CANCEL WIDENING Phase 40 found overflowing the
   * customizer's own saved-design row at 320px -- checked here too, since
   * this page reuses the identical `.merch-customizer__confirm-delete`
   * class for both the member-remove and the bundle-delete confirmations.
   * Verified clean (unlike the customizer's own row, this page's
   * `.merch-bundle-detail__member-link` already has `flex: 1; min-width:
   * 0`, so its text shrinks instead of forcing an overflow) -- recorded
   * as a permanent regression test rather than only a one-off finding.
   */
  test('member-remove and bundle-delete confirm states do not overflow at 320px', async ({ page, context }) => {
    const org = await seedOrg('bundles-confirm-320');
    await useSession(context, org);
    await createCollection(page, 'Confirm Width Movie');
    await addProduct(page, 'tshirt', 'Confirm Width Tee');
    await page.getByTestId('merchandise-bundle-new-name').fill('Confirm Width Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Confirm Width Pack' }).click();
    await addToBundle(page, 'Confirm Width Tee');

    await page.setViewportSize({ width: 320, height: 900 });

    await page.getByTestId('merchandise-bundle-member-remove').click();
    await expect(page.getByTestId('merchandise-bundle-member-remove-confirm')).toBeVisible();
    const overflowRemove = await page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ));
    expect(overflowRemove, 'horizontal overflow with member-remove confirm open at 320px').toBeLessThanOrEqual(0);
    await page.getByTestId('merchandise-bundle-member-row').getByRole('button', { name: 'Cancel' }).click();

    await page.getByTestId('merchandise-bundle-delete').click();
    await expect(page.getByTestId('merchandise-bundle-delete-confirm')).toBeVisible();
    const overflowDelete = await page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ));
    expect(overflowDelete, 'horizontal overflow with bundle-delete confirm open at 320px').toBeLessThanOrEqual(0);
  });

  /**
   * Phase 44: the same Delete/Remove <-> Confirm/Cancel swap
   * `merchandise.spec.ts`'s own saved-design row has, reused verbatim here
   * for bundle membership and for the bundle itself (`.merch-customizer
   * __confirm-delete`, the identical class) -- and the identical
   * focus-loss defect, confirmed missing before this fix the same way.
   */
  test('focus follows the Remove/Delete <-> Confirm/Cancel swap, both directions, for a keyboard user', async (
    { page, context },
  ) => {
    const org = await seedOrg('bundles-confirm-focus');
    await useSession(context, org);
    await createCollection(page, 'Confirm Focus Movie');
    await addProduct(page, 'tshirt', 'Confirm Focus Tee');
    await page.getByTestId('merchandise-bundle-new-name').fill('Confirm Focus Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Confirm Focus Pack' }).click();
    await addToBundle(page, 'Confirm Focus Tee');

    const removeButton = page.getByTestId('merchandise-bundle-member-remove');
    await removeButton.focus();
    await page.keyboard.press('Enter');
    const confirmRemove = page.getByTestId('merchandise-bundle-member-remove-confirm');
    await expect(confirmRemove).toBeVisible();
    await expect(confirmRemove).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('merchandise-bundle-member-row').getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(removeButton).toBeVisible();
    await expect(removeButton).toBeFocused();

    const deleteButton = page.getByTestId('merchandise-bundle-delete');
    await deleteButton.focus();
    await page.keyboard.press('Enter');
    const confirmDelete = page.getByTestId('merchandise-bundle-delete-confirm');
    await expect(confirmDelete).toBeVisible();
    await expect(confirmDelete).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.merch-bundle-detail__danger').getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(deleteButton).toBeVisible();
    await expect(deleteButton).toBeFocused();
  });

  /**
   * Phase 46: a real accessibility-tree check that a bundle-level error is
   * actually exposed to assistive tech -- not merely that it renders
   * visibly. Mocks a real failed DELETE the same way merchandise.spec.ts's
   * own "a failed save shows an error" test already does, since no
   * existing test otherwise triggers this specific failure.
   */
  test('a failed bundle delete exposes its error with role=alert', async ({ page, context }) => {
    const org = await seedOrg('bundles-delete-error-alert');
    await useSession(context, org);
    await createCollection(page, 'Alert Role Movie');
    await addProduct(page, 'tshirt', 'Alert Role Tee');
    await page.getByTestId('merchandise-bundle-new-name').fill('Alert Role Pack');
    await page.getByTestId('merchandise-bundle-create-submit').click();
    await page.getByTestId('merchandise-bundle-card').filter({ hasText: 'Alert Role Pack' }).click();

    await page.route('**/api/merchandise/bundles/*', async (route) => {
      if (route.request().method() !== 'DELETE') { await route.continue(); return; }
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'simulated failure' }) });
    });

    await page.getByTestId('merchandise-bundle-delete').click();
    await page.getByTestId('merchandise-bundle-delete-confirm').click();
    const error = page.getByTestId('merchandise-bundle-delete-error');
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute('role', 'alert');
  });
});
