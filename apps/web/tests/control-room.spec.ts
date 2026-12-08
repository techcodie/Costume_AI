/**
 * UPDATE 5 · PROMPT 16a — Settings as the studio's control room (D57), in a
 * fresh org. Since sir's 7 December Settings, each tab lives in the section
 * of his page that fits it: Overview and Productions in Usage, People and
 * Activity in Team, Connections in Integrations, Data in Account.
 *
 * Asserted:
 *   - an owner sees the control room; a designer sees only their own
 *     preferences, and no control room;
 *   - the overview's productions count equals the rows, read first;
 *   - Archive takes a production out of the switcher's list and lists it
 *     under Archived, keeping it readable; Restore brings it back;
 *   - removing a member needs the studio's name typed, key by key;
 *   - Connections name each service and never a key;
 *   - Export everything makes a zip whose link is offered on the Data tab,
 *     beside Prompt 15's data health;
 *   - the Activity tab is the studio's feed: the archive and the restore are
 *     in it, against the production, by identity.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('an owner runs the studio from Settings; a designer sees only their own preferences', async ({ page, context, browser }) => {
  const org = await seedOrg('control-room');
  const name = await withOwner(async (sql) => {
    await sql`update memberships set role = 'owner' where user_id = ${org.userId}::uuid`;
    return (await sql<{ name: string }[]>`select name from orgs where id = ${org.orgId}::uuid`)[0]?.name ?? '';
  });
  const second = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into projects (org_id, title) values (${org.orgId}::uuid, 'Second film') returning id`)[0]?.id ?? '');
  const member = await withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`leaving-${org.orgId}@e2e.test`}, 'Leaving Designer') returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${u?.id ?? ''}::uuid, 'designer')`;
    return u?.id ?? '';
  });
  await useSession(context, org);
  await page.goto('/settings?tab=usage');
  await expect(page.getByTestId('ops-overview')).toBeVisible();

  // Overview: the productions count is the rows'.
  const active = await withOwner(async (sql) => Number((await sql<{ n: string }[]>`select count(*)::text as n from projects where org_id = ${org.orgId}::uuid and archived_at is null`)[0]?.n ?? '-1'));
  await expect(page.getByTestId('ops-productions')).toHaveText(String(active));

  // Productions (Usage): archive the second film; it leaves the list the switcher reads, and waits under Archived.
  const row = page.locator(`[data-testid="ops-production"][data-project="${second}"]`);
  await expect(row).toHaveCount(1);
  await row.getByTestId('ops-archive').click();
  await expect(page.locator(`[data-testid="ops-archived"][data-project="${second}"]`)).toHaveCount(1);
  const listed = await page.request.get('/api/projects');
  expect(((await listed.json()) as { projects: { id: string }[] }).projects.map((p) => p.id)).toEqual([org.projectId]);
  await page.locator(`[data-testid="ops-archived"][data-project="${second}"]`).getByTestId('ops-restore').click();
  await expect(page.locator(`[data-testid="ops-production"][data-project="${second}"]`)).toHaveCount(1);

  // Activity (Team): the studio's feed holds the archive and the restore, against that production.
  await page.getByTestId('s7set-nav-team').click();
  const rows = page.getByTestId('ops-activity').locator(`[data-testid="activity-row"][data-kind="production"][data-identity="${second}"]`);
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Archived the production Second film' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Restored the production Second film' })).toHaveCount(1);

  // People (Team, already open): removing a member needs the studio's name, typed.
  const person = page.locator(`[data-testid="ops-person"][data-person="${member}"]`);
  await expect(person).toHaveCount(1);
  await person.getByTestId('ops-remove').click();
  await person.getByTestId('ops-remove-confirm').pressSequentially('not the name');
  await person.getByTestId('ops-remove-go').click();
  await expect(page.getByTestId('ops-people-problem')).toHaveText('Type the studio’s name exactly to confirm.');
  await person.getByTestId('ops-remove').click();
  await person.getByTestId('ops-remove-confirm').pressSequentially(name);
  await person.getByTestId('ops-remove-go').click();
  await expect(page.locator(`[data-testid="ops-person"][data-person="${member}"]`)).toHaveCount(0);

  // Connections: by name, never a key; on this stack nothing paid is set up.
  await page.getByTestId('s7set-nav-integ').click();
  await expect(page.getByTestId('ops-service')).toHaveCount(6);
  await expect(page.locator('[data-testid="ops-service"][data-service="aiText"]').getByTestId('ops-service-state')).toHaveText(/^(Ready|Not set up yet — the platform team sets this|Turned off by the platform team)$/);
  await expect(page.getByTestId('ops-connections')).not.toContainText(/sk-|key_|secret/i);

  // Data (Account): export everything; the link is offered once it is ready.
  await page.getByTestId('s7set-nav-account').click();
  await page.getByTestId('ops-export').click();
  const exportRow = page.getByTestId('ops-export-row');
  await expect(exportRow).toHaveCount(1);
  await expect(exportRow).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  await expect(exportRow.getByTestId('ops-export-download')).toBeVisible();
  // Prompt 15's data health sits on the same tab, each check with its count or why it was not checked.
  await expect(page.getByTestId('ops-data-health').getByTestId('ops-health-check')).not.toHaveCount(0);
  await expect(page.locator('[data-testid="ops-health-check"][data-check="costume-character-missing"]').getByTestId('ops-health-count')).toHaveText('0');

  // A designer of the same studio: their own preferences, and no control room.
  const designer = await browser.newContext();
  try {
    const d = await seedOrg('control-room-designer');
    await useSession(designer, d);
    const dp = await designer.newPage();
    await dp.goto('/settings?tab=billing');
    await expect(dp.getByTestId('settings-plan')).toBeVisible();
    // Team shows who is in the studio, and none of the control room's People.
    await dp.getByTestId('s7set-nav-team').click();
    await expect(dp.getByTestId('s7set-members')).toBeVisible();
    await expect(dp.getByTestId('ops-people')).toHaveCount(0);
    await dp.getByTestId('s7set-nav-usage').click();
    await expect(dp.getByTestId('s7set-meter-storage')).toBeVisible();
    await expect(dp.getByTestId('ops-overview')).toHaveCount(0);
  } finally {
    await designer.close();
  }
});
