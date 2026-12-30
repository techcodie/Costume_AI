/** Vendor Network, Client Directory and My Contacts, through the screens. */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test('a client is added and shown on a card, an imported contact is moved to vendors, and the hub counts workshops', async ({ page, context }) => {
  await useSession(context, await seedOrg('directory'));

  await page.goto('/directory/clients');
  await page.getByTestId('dirx-add').click();
  await page.getByTestId('dirx-f-name').fill('Kalyani Studio');
  await page.getByTestId('dirx-f-location').fill('Mumbai, India');
  await page.getByTestId('dirx-f-linkedin').fill('linkedin.com/company/kalyani');
  await page.getByTestId('dirx-save').click();
  await expect(page.getByTestId('dirx-count')).toHaveText('1 client');
  await expect(page.getByTestId('dirx-card')).toHaveCount(1);
  await expect(page.getByTestId('dirx-card')).toContainText('Mumbai, India');
  await page.screenshot({ path: 'test-results/directory-clients.png' });

  await page.goto('/directory/contacts');
  await expect(page.getByTestId('dirx-row')).toHaveCount(1);
  await page.getByTestId('dirx-file').setInputFiles({ name: 'book.csv', mimeType: 'text/csv', buffer: Buffer.from('name,phone\r\nRohan Mehta,+91 98200 30001\r\n') });
  await page.getByTestId('dirx-import').click();
  await expect(page.getByTestId('dirx-row')).toHaveCount(2);
  await page.getByLabel('Category of Rohan Mehta').selectOption('vendor');
  await expect(page.getByRole('button', { name: 'Vendors 1' })).toBeVisible();
  await page.screenshot({ path: 'test-results/directory-contacts.png' });

  await page.goto('/vendor-network');
  await expect(page.getByTestId('vnet-card')).toHaveCount(4);
  await expect(page.getByTestId('vnet-total')).toHaveText('0 vendors');
  await page.screenshot({ path: 'test-results/vendor-network.png' });
});
