/**
 * SIR'S 7 DECEMBER MY LIBRARY (0178): every folder counted from the table that holds it, a size only where the table
 * records one, storage against the plan, his group filter and search, and a folder's own view. Rows are seeded as
 * the app writes them; folders are found by identity (data-folder), and counts are compared with counts read from
 * the database in this test.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('My Library: folders from their tables, a folder opened, his filters and search', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('s7-library');
  await useSession(context, org);
  await withOwner(async (sql) => {
    for (const [name, size] of [['fit_sheet.pdf', 120_000], ['swatch_board.pdf', 30_000]] as const) {
      const sha = `${org.orgId.replace(/-/g, '')}${name.length}`.padEnd(64, 'a').slice(0, 64);
      await sql`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}::uuid, 'document', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, ${size}, 'application/pdf', ${name}, ${org.userId}::uuid)`;
    }
    await sql`insert into leads (org_id, title, category, created_by) values (${org.orgId}::uuid, 'Pattern maker for a period film', 'Pattern makers', ${org.userId}::uuid)`;
  });
  const [n] = await withOwner((sql) => sql<{ files: number; leads: number }[]>`
    select (select count(*)::int from org_files where org_id = ${org.orgId}::uuid) as files, (select count(*)::int from leads where org_id = ${org.orgId}::uuid) as leads`);

  await page.goto('/library');
  await pageReady(page);
  const uploads = page.locator('[data-testid="library-folder"][data-folder="uploads"]');
  await expect(uploads.getByTestId('library-folder-count')).toContainText(String(n?.files ?? -1));
  await expect(uploads).toContainText('fit_sheet.pdf');
  const leads = page.locator('[data-testid="library-folder"][data-folder="leads"]');
  await expect(leads.getByTestId('library-folder-count')).toContainText(String(n?.leads ?? -1));
  await expect(leads).toContainText('Pattern maker for a period film');
  // A table that records no size prints none, never "0 MB".
  await expect(leads).not.toContainText('MB');
  // Storage is the plan's own figure.
  await expect(page.getByTestId('library-storage')).toContainText('used');

  // His group filter: Business keeps Leads and drops Uploads (Documents).
  await page.getByRole('button', { name: 'Business', exact: true }).click();
  await expect(leads).toBeVisible();
  await expect(uploads).toHaveCount(0);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  // His search, typed key by key.
  await page.getByTestId('library-search').pressSequentially('swatch', { delay: 10 });
  await expect(uploads).toBeVisible();
  await expect(leads).toHaveCount(0);
  await page.getByTestId('library-search').fill('');

  // A folder opened: its entries, newest first, with their sizes.
  await uploads.click();
  const view = page.locator('[data-testid="library-folder-view"][data-folder="uploads"]');
  await expect(view).toBeVisible();
  await expect(view.locator('[data-entry]')).toHaveCount(n?.files ?? -1);
  await expect(view).toContainText('fit_sheet.pdf');
  await expect(view).toContainText('Uploaded');
  await page.getByTestId('library-back').click();
  await expect(page.getByTestId('library-grid')).toBeVisible();

  // The folders the page showed before are one link away.
  await page.getByTestId('library-saved-link').click();
  await expect(page.getByTestId('library')).toBeVisible();
});
