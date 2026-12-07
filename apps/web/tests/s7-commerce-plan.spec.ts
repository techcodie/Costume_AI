/**
 * SIR'S 7 DECEMBER PLAN A COLLECTION (0160, 0178): Save collection keeps a named copy of the looks as the database
 * holds them; a look is saved to My Library in a folder named here, and shared to a teammate as a DM (a notification
 * they read on their bell). Looks are found by identity (data-look), saved collections by data-version.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('save a collection, save a look to My Library, share it with a teammate', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('s7-plan');
  await useSession(context, org);
  const ids = await withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${org.orgId}, ${org.projectId}::uuid, 'VESNA', 'VESNA') returning id`;
    const [l] = await sql<{ id: string }[]>`insert into collection_looks (org_id, project_id, character_id, scene, description, garments, cost_minor, status, position, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, ${c?.id ?? ''}::uuid, 'Sc 12', 'Officer greatcoat', 3, 8600000, 'sourcing', 0, ${org.userId}::uuid) returning id`;
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`s7-plan-mate-${org.orgId}@e2e.test`}, 'Kavya Rao') returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${u?.id ?? ''}::uuid, 'designer')`;
    return { look: l?.id ?? '', mate: u?.id ?? '' };
  });

  await page.goto('/collection-plan');
  await pageReady(page);
  const look = page.locator(`[data-testid="pcol-look"][data-look="${ids.look}"]`);
  await expect(look).toContainText('Officer greatcoat');

  // Save collection: a name typed on, then the copy read back from the database.
  await page.getByTestId('pcol-save').click();
  const save = page.getByTestId('pcol-save-dialog');
  await save.getByTestId('pcol-save-name').fill('');
  await save.getByTestId('pcol-save-name').pressSequentially('First pass for the lake', { delay: 10 });
  await save.getByTestId('pcol-save-confirm').click();
  await expect(save).toHaveCount(0);
  const [version] = await withOwner((sql) => sql<{ id: string; name: string; looks: { description: string; costMinor: number }[] }[]>`
    select id, name, looks from collection_plan_versions where project_id = ${org.projectId}::uuid`);
  expect(version?.name).toBe('First pass for the lake');
  expect(version?.looks).toEqual([expect.objectContaining({ description: 'Officer greatcoat', costMinor: 8600000 })]);
  await expect(page.locator(`[data-testid="pcol-versions"] [data-version="${version?.id ?? ''}"]`)).toContainText('First pass for the lake');

  // A look saved to My Library, in a folder named here.
  await look.click();
  const dialog = page.getByTestId('pcol-look-dialog');
  await dialog.getByTestId('pcol-look-library').click();
  const lib = page.getByTestId('save-dialog');
  await lib.getByTestId('save-new-folder').pressSequentially('Winter coats', { delay: 10 });
  await lib.getByTestId('save-confirm').click();
  await expect(lib).toHaveCount(0);
  const saves = await withOwner((sql) => sql<{ kind: string; ref_id: string; folder: string; area: string }[]>`
    select kind, ref_id, folder, area from library_saves where org_id = ${org.orgId}::uuid`);
  expect(saves).toEqual([{ kind: 'collection_look', ref_id: ids.look, folder: 'Winter coats', area: 'plan' }]);

  // Shared to a teammate as a DM: it reaches their bell, with the note typed here.
  await dialog.getByTestId('pcol-look-share').click();
  const share = page.getByTestId('share-dialog');
  // His member rows draw the box themselves over a hidden checkbox: a person clicks the row.
  await share.locator(`[data-member="${ids.mate}"]`).click();
  await expect(share.locator(`[data-member="${ids.mate}"] input`)).toBeChecked();
  await share.getByTestId('share-note').fill('');
  await share.getByTestId('share-note').pressSequentially('For the lake scenes?', { delay: 10 });
  await share.getByTestId('share-dm').click();
  await expect(share).toHaveCount(0);
  await expect.poll(async () => (await withOwner((sql) => sql<{ kind: string; body: string | null }[]>`
    select kind, body from notifications where user_id = ${ids.mate}::uuid`)).map((r) => [r.kind, r.body?.endsWith('For the lake scenes?') ?? false])).toEqual([['share', true]]);
});
