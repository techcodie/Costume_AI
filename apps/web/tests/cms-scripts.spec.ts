/**
 * SIR'S 14 DECEMBER SCRIPTS PAGE (0205): a script a studio uploaded reaches
 * the admin's Scripts page and the project's drawer, and what the admin does
 * there is kept.
 *
 *   - a parse with warnings is listed as Needs review; Mark reviewed turns it
 *     into Breakdown ready, in the table and in the database;
 *   - the project drawer lists the scripts uploaded to it;
 *   - a script with no stored original says so, and Download is off.
 */
import { createHash } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Scripts Admin' where id = ${org.userId}::uuid`);
}

async function seedScript(s: Seeded, filename: string, warned: boolean): Promise<string> {
  return withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, warnings, status)
    values (${s.orgId}::uuid, ${s.projectId}::uuid, ${filename}, ${createHash('sha256').update(`${filename}-${s.projectId}`).digest('hex')},
      'pdf', '0.1.0', 12, 4, ${sql.json(warned ? [{ code: 'low_margin_confidence', severity: 'warn', message: 'margins' }] as never : [] as never)}, 'ready')
    returning id`)[0]?.id ?? '');
}

test('a script with warnings Needs review until the admin marks it reviewed, and its project lists it', async ({ page, context }) => {
  test.setTimeout(90_000);
  const admin = await seedOrg('scripts-admin');
  await makeAdmin(admin);
  const studio = await seedOrg('scripts-studio');
  const scriptId = await seedScript(studio, 'revised-pages.pdf', true);

  await useSession(context, admin);
  await page.goto('/admin/scripts');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Scripts');
  await page.getByTestId('cms-search-scr').pressSequentially(scriptId);
  const row = page.locator(`[data-testid="cms-table-scr"] tr[data-row="${scriptId}"]`);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Needs review');
  await expect(row).toContainText('scripts-studio');

  await row.click();
  const drawer = page.getByTestId('script-drawer');
  await expect(drawer).toContainText('revised-pages.pdf');
  await expect(drawer).toContainText('No original file was stored for this script');
  await expect(page.getByTestId('script-download')).toBeDisabled();
  await page.getByTestId('script-review').click();
  await expect(row).toContainText('Breakdown ready');
  await expect.poll(async () => withOwner(async (sql) => (await sql<{ n: string }[]>`
    select count(*)::text as n from admin_audit where action = 'script.review' and target_id = ${scriptId} and actor_user_id = ${admin.userId}::uuid`)[0]?.n)).toBe('1');
  await expect.poll(async () => withOwner(async (sql) => (await sql<{ at: Date | null }[]>`select admin_reviewed_at as at from scripts where id = ${scriptId}::uuid`)[0]?.at !== null)).toBe(true);

  await page.goto('/admin/projects');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-pr').pressSequentially(studio.projectId);
  const project = page.locator(`[data-testid="cms-table-pr"] tr[data-row="${studio.projectId}"]`);
  await expect(project).toHaveCount(1);
  await project.click();
  const listed = page.getByTestId('project-scripts').locator(`[data-scrid="${scriptId}"]`);
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText('Breakdown ready');
});
