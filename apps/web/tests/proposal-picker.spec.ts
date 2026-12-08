/**
 * PREPARE A PROPOSAL, AS A PICKER (preview36 `openProposalPicker`) — Update 5,
 * Prompt 13b.
 *
 * What is asserted, in a fresh organisation with 205 productions: the Menu
 * bar's gold pill opens a dialog over the page with the HTML's words; it lists
 * production 205 of 205 — every one, each by its id, the newest included; each
 * card carries its type badge and where its proposal stands; "＋ New project
 * first" leads to the setup; Escape closes it and gives focus back to the
 * pill; choosing a production opens its proposal; `/designer/proposal` lists
 * the same 205.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('the gold pill opens a dialog of every production — 205 of 205 — and choosing one opens its proposal', async ({ page, context }) => {
  const org = await seedOrg('proposal-picker');
  await useSession(context, org);
  const { newest, typed } = await withOwner(async (sql) => {
    // 204 more, created after the seeded one, so the newest is the 205th the list would reach last.
    await sql`insert into projects (org_id, title, created_at)
      select ${org.orgId}::uuid, 'Production ' || lpad(n::text, 3, '0'), now() + (n || ' seconds')::interval
      from generate_series(1, 204) as n`;
    const [last] = await sql<{ id: string }[]>`select id from projects where org_id = ${org.orgId}::uuid and title = 'Production 204'`;
    // One with a type and a draft proposal, to read its badge and its standing.
    const [one] = await sql<{ id: string }[]>`
      update projects set content_type = 'feature' where org_id = ${org.orgId}::uuid and title = 'Production 100' returning id`;
    await sql`insert into proposals (org_id, project_id, status, created_by) values (${org.orgId}::uuid, ${one?.id ?? ''}::uuid, 'draft', ${org.userId}::uuid)`;
    return { newest: last?.id ?? '', typed: one?.id ?? '' };
  });
  const [{ n } = { n: -1 }] = await withOwner((sql) => sql<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${org.orgId}::uuid`);
  expect(n, 'the fixture holds 205 productions').toBe(205);

  await page.goto('/designer');
  /* The Menu bar's pill is gone with the old bar; the teacher's Send proposal (30 November 2026) opens
     /designer/proposal, the same grid. The dialog is Designer House's tab-row button's. */
  const pill = page.getByTestId('designer-prepare-proposal');
  await expect(pill).toHaveAccessibleName('Prepare a proposal');
  await pill.click();
  // The open one.
  const dialog = page.locator('[data-testid="proposal-picker-dialog"][open]');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/designer$/);
  await expect(dialog.getByRole('heading', { name: 'Prepare a proposal' })).toBeVisible();
  await expect(dialog).toContainText('Pick the project — the proposal builds itself from its characters, team, references, tailors, scenes and budget.');

  // Production 205 of 205: the count first, then the newest by its id.
  const picks = dialog.getByTestId('proposal-pick');
  await expect(picks).toHaveCount(205);
  await expect(dialog.locator(`[data-testid="proposal-pick"][data-project="${newest}"]`)).toContainText('Production 204');
  await expect(dialog.locator(`[data-testid="proposal-pick"][data-project="${org.projectId}"]`)).toContainText('proposal-picker Feature');
  const card = dialog.locator(`[data-testid="proposal-pick"][data-project="${typed}"]`);
  await expect(card).toContainText('Feature Film');
  await expect(card.getByTestId('proposal-standing')).toHaveText('Draft');
  await expect(dialog.locator(`[data-testid="proposal-pick"][data-project="${newest}"]`).getByTestId('proposal-standing')).toHaveText('Not started');
  await expect(dialog.getByTestId('proposal-new-project')).toHaveAttribute('href', '/projects/new');
  await expect(dialog.getByTestId('proposal-new-project')).toHaveText(/＋ New project first/);
  // preview36 puts it in the foot beside Cancel, not among the productions.
  await expect(dialog.getByTestId('proposal-picker').getByTestId('proposal-new-project')).toHaveCount(0);
  await expect(dialog.getByTestId('proposal-new-project')).toHaveCount(1);

  // Escape closes it and gives focus back to the pill.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(pill).toBeFocused();

  // Choosing one opens its proposal.
  await pill.click();
  await expect(dialog.getByTestId('proposal-pick')).toHaveCount(205);
  await dialog.locator(`[data-testid="proposal-pick"][data-project="${typed}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${typed}/proposal$`));
  await expect(page.getByTestId('proposal')).toBeVisible();

  // The deep link lists the same 205 (`?pick=1`: with none, the current production's proposal opens).
  await page.goto('/designer/proposal?pick=1');
  await expect(page.getByTestId('proposal-pick')).toHaveCount(205);
  await expect(page.locator(`[data-testid="proposal-pick"][data-project="${newest}"]`)).toBeVisible();
  await expect(page.getByTestId('proposal-picker').getByTestId('proposal-new-project')).toHaveCount(0);
  await expect(page.getByTestId('proposal-new-project')).toHaveAttribute('href', '/projects/new');
});
