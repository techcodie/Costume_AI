/** Vendor Network, Client Directory and My Contacts, through the screens. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, signToken, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('a client is added and shown on a card, an imported contact is moved to vendors, and the hub counts workshops', async ({ page, context, browser }) => {
  const org = await seedOrg('directory');
  await useSession(context, org);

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

  // Private until moved: the page says so, and a second member of the studio is shown the client and not the contact.
  await expect(page.getByTestId('dirx-privacy')).toContainText('Own contacts are private to you');
  const second = randomUUID();
  await withOwner(async (sql) => {
    await sql`insert into users (id, email) values (${second}, ${`b-${second}@e2e.test`})`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${second}, 'owner')`;
  });
  const other = await browser.newContext();
  await useSession(other, { ...org, userId: second, token: signToken(second) });
  const theirs = await other.newPage();
  await theirs.goto('/directory/contacts');
  await expect(theirs.getByTestId('dirx-row')).toHaveCount(1);
  await expect(theirs.getByTestId('dirx-row')).toContainText('Kalyani Studio');

  // Moving it asks first: refused, it stays private; agreed, the studio has it.
  const asked: string[] = [];
  page.once('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await page.getByLabel('Category of Rohan Mehta').selectOption('vendor');
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toContain('Everyone in your studio will be able to see, edit and delete');
  await expect(page.getByLabel('Category of Rohan Mehta')).toHaveValue('own');
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByLabel('Category of Rohan Mehta').selectOption('vendor');
  await expect(page.getByRole('button', { name: 'Vendors 1' })).toBeVisible();
  await page.screenshot({ path: 'test-results/directory-contacts.png' });
  await theirs.reload();
  await expect(theirs.getByTestId('dirx-row')).toHaveCount(2);
  await other.close();

  await page.goto('/vendor-network');
  await expect(page.getByTestId('vnet-card')).toHaveCount(4);
  await expect(page.getByTestId('vnet-total')).toHaveText('0 vendors');
  await page.screenshot({ path: 'test-results/vendor-network.png' });
});

test('send email: a card opens the builder with its person, a template fills the message, and each tab adds to it', async ({ page, context }) => {
  await useSession(context, await seedOrg('directory-mail'));
  await page.goto('/directory/clients');
  await page.getByTestId('dirx-add').click();
  await page.getByTestId('dirx-f-name').fill('Kalyani Studio');
  await page.getByTestId('dirx-f-email').fill('buying@kalyani.example');
  await page.getByTestId('dirx-save').click();
  await expect(page.getByTestId('dirx-count')).toHaveText('1 client');
  await page.getByTestId('dirx-card').getByRole('link', { name: 'Send email' }).click();
  await expect(page.getByTestId('dirx-to')).toHaveCount(1);

  const message = page.getByRole('textbox', { name: 'Message' });
  await page.getByTestId('dirx-use').first().click();
  await expect(message).toContainText('Dear {{name}},');
  await page.getByRole('tab', { name: 'Builder' }).click();
  await page.getByTestId('dirx-block-callout').click();
  await expect(message).toContainText('Highlight an offer');
  await page.getByRole('tab', { name: 'Form' }).click();
  await expect(page.getByTestId('dirx-question')).toHaveCount(2);
  await page.getByTestId('dirx-addform').click();
  await expect(message).toContainText('Which fabric do you prefer?');
  await page.getByRole('tab', { name: 'Design' }).click();
  await page.getByTestId('dirx-design-lookbook').click();
  await page.screenshot({ path: 'test-results/send-email.png' });

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('iframe[title="Email preview"]').getByText('Dear Kalyani Studio,')).toBeVisible();
  await page.screenshot({ path: 'test-results/send-preview.png' });
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();

  await page.getByLabel('Send via').selectOption('eml');
  const saved = page.waitForEvent('download');
  await page.getByTestId('dirx-send').click();
  expect((await saved).suggestedFilename()).toBe('draft.eml');
});

test('my canvas: a saved brand is counted in its box, opens as a card, and Remove takes the save off', async ({ page, context }) => {
  await useSession(context, await seedOrg('canvas'));
  await page.goto('/my-canvas');
  await expect(page.getByTestId('canv-total')).toHaveText('0 saved items');
  const made = await page.evaluate(async () => (await fetch('/api/shop-bookmarks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Indigo Loom', url: 'https://indigo.example' }) })).status);
  expect(made).toBe(201);
  await page.reload();
  await expect(page.getByTestId('canv-total')).toHaveText('1 saved item');
  await page.screenshot({ path: 'test-results/my-canvas.png' });
  await page.getByTestId('canv-box-sb').click();
  await expect(page.getByTestId('canv-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('canv-card')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('canv-total')).toHaveText('0 saved items');
});
