/**
 * UPDATE 5 · PROMPT 3 — a production's records are the team's, not a browser's.
 *
 *   - what one browser saves in the setup, a SECOND browser context reads (the
 *     real test of "kept for the team");
 *   - a browser still holding Update 4's kept items is offered the move once;
 *     after it, the items are on the server and the offer is gone;
 *   - a KYC document needs the consent tick, and the member shows a badge only;
 *   - scenes can be planned before a script exists (D10).
 * All in fresh orgs; rows addressed by their ids.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { keep } from './preview-helpers';
import { seedRecord } from './record-helpers';

const member = (id: string, name: string, reportsToId = ''): Record<string, string> => ({
  id, name, role: '', department: 'Costume', mobile: '', city: '', from: '', to: '', reportsToId,
});

test('what one browser saves in the setup, a second browser context reads', async ({ page, context, browser }) => {
  const org = await seedOrg('rec-two');
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/edit?tab=locations`);
  await expect(page.getByTestId('setup-save')).toBeEnabled();
  await page.getByTestId('setup-tab-overview').click();
  await page.getByTestId('setup-language').pressSequentially('Konkani');
  await page.getByTestId('setup-save').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}$`));
  // The save lands on the teacher's project view; the kept records head the production's other tabs, e.g. Team.
  await page.goto(`/projects/${org.projectId}/team`);
  await expect(page.getByTestId('project-kept')).toContainText('Konkani');

  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const second = await other.newPage();
    await second.goto(`/projects/${org.projectId}/team`);
    await expect(second.getByTestId('project-kept')).toContainText('Konkani');
  } finally {
    await other.close();
  }
});

test('a browser holding kept items is offered the move once; after it they are the team’s', async ({ page, context }) => {
  const org = await seedOrg('rec-move');
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/edit`);
  await keep(page, `project:${org.projectId}:locations`, [
    { id: 'kept-loc-1', name: 'Fort walls', address: '', intExt: 'EXT', scenes: 'Sc 3' },
    { id: 'kept-loc-2', name: 'Courtyard', address: '', intExt: '', scenes: '' },
  ]);
  await page.reload();
  const banner = page.locator('[data-testid="import-banner"][data-collection="locations"]');
  await expect(banner).toHaveAttribute('data-state', 'pending');
  await expect(banner).toContainText('This browser holds 2 items saved before they could be shared with your team.');
  await banner.getByTestId('import-move').click();
  await expect(banner).toHaveAttribute('data-state', 'done');
  await expect(banner).toContainText('2 moved, 0 already there, 0 could not be moved');

  const listed = await page.request.get(`/api/project-records/${org.projectId}/records/locations`);
  const items = (await listed.json() as { items: { id: string; name: string }[] }).items;
  expect(items.map((i) => i.id)).toEqual(['kept-loc-1', 'kept-loc-2']);

  await page.reload();
  await expect(page.locator('[data-testid="import-banner"][data-collection="locations"]')).toHaveCount(0);
});

test('an identity document needs the consent tick, and the member shows only a badge', async ({ page, context }) => {
  const org = await seedOrg('rec-kyc');
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/edit?tab=team`);
  await seedRecord(page, org.projectId, 'team', [member('m-ira', 'Ira Menon')]);
  await page.reload();
  const row = page.locator('[data-testid="kyc-member"][data-member="m-ira"]');
  await expect(row).toContainText('No documents');
  await expect(row.getByTestId('kyc-file')).toBeDisabled();
  await row.getByTestId('kyc-consent').check();
  await row.getByTestId('kyc-kind').selectOption('aadhaar');
  await row.getByTestId('kyc-file').setInputFiles({
    name: 'id.pdf', mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n% identity ${Date.now()}\n`),
  });
  await expect(row.locator('[data-testid="kyc-badge"][data-kind="aadhaar"]')).toHaveText(/Aadhaar ✓/);
  // A designer never gets a link to open it: the API refuses, and the screen offers none.
  await expect(row.getByRole('link')).toHaveCount(0);
});

test('scenes can be planned before a script exists', async ({ page, context }) => {
  const org = await seedOrg('rec-planned');
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/edit?tab=scenes`);
  const planned = page.getByTestId('planned-scenes');
  await expect(planned).toContainText('No scenes planned yet.');
  await planned.getByTestId('planned-number').pressSequentially('1A');
  await planned.getByTestId('planned-title').pressSequentially('Dawn at the harbour');
  await planned.getByTestId('planned-characters').pressSequentially('VESNA, ALEXEI');
  await planned.getByTestId('planned-add').click();
  await expect(planned.getByTestId('planned-scene')).toHaveCount(1);
  await expect(planned.getByTestId('planned-scene')).toContainText('1A · Dawn at the harbour — VESNA, ALEXEI');
  await page.reload();
  await expect(page.getByTestId('planned-scene')).toHaveCount(1);
});
