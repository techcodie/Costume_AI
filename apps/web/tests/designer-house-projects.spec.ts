/**
 * preview36 PHASE 2: DESIGNER HOUSE'S PROJECTS STRIP, ITS PROJECTS AND TEAM
 * HIERARCHY TABS, AND "PREPARE A PROPOSAL" (layer 23; the Menu bar link is
 * layer 31's).
 *
 * Every production is matched by its id, never by where it sits in a list: a
 * card's `data-project`, and the profile it opens (`/projects/<id>`). The
 * team a hierarchy card draws is the one kept for that production, by member
 * id.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

async function secondProduction(orgId: string, userId: string): Promise<string> {
  return withOwner(async (sql) => {
    const [house] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by) values (${orgId}, 'Quiet Reel', ${userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`
      insert into projects (org_id, title, production_house_id, created_at)
      values (${orgId}, 'Second Light', ${house?.id ?? ''}::uuid, now() + interval '1 minute') returning id`;
    return p?.id ?? '';
  });
}

test('the strip and the Projects tab open each production by its id; + New project opens the setup', async ({ page, context }) => {
  const org = await seedOrg('dh-strip');
  await useSession(context, org);
  const second = await secondProduction(org.orgId, org.userId);

  await page.goto('/designer');
  await expect(page.getByTestId('designer-strip-project')).toHaveCount(2);
  const card = page.locator(`[data-testid="designer-strip-project"][data-project="${second}"]`);
  await expect(card).toHaveAttribute('href', `/projects/${second}`);
  await expect(card).toContainText('Quiet Reel');
  await expect(page.getByTestId('designer-strip-new')).toHaveAttribute('href', '/projects/new');
  // preview36's tab row has four tabs, so Production Home (the production you are in) opens from the strip.
  await expect(page.getByTestId('designer-production-home')).toHaveAttribute('href', '/dashboard');
  // The Projects tab carries the count it read.
  await expect(page.getByTestId('designer-entry-projects-count')).toHaveText('2');

  await page.getByTestId('designer-entry-projects').click();
  await expect(page).toHaveURL(/\/designer\/projects$/);
  await expect(page.getByTestId('designer-entry-projects')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('designer-project-card')).toHaveCount(2);
  // preview36's project card: the type on the poster, the house, then Designer · Characters · scenes · Looks approved, each read.
  const mineCard = page.locator(`[data-testid="designer-project-card"][data-project="${org.projectId}"]`);
  const secondCard = page.locator(`[data-testid="designer-project-card"][data-project="${second}"]`);
  await expect(mineCard).toContainText('No script yet');
  await expect(secondCard).toContainText('Quiet Reel');
  await expect(secondCard.getByTestId('designer-project-counts')).toHaveText('0 · —');
  await expect(secondCard.getByTestId('designer-project-looks')).toHaveText('0/0');
  await expect(secondCard.getByTestId('designer-project-designer')).toHaveText('Not set');
  // The designer is the team member kept for the production whose role says designer — never anyone else.
  await seedRecord(page, second, 'team', [
    keptMember('m-prod', 'Arjun Rao', '', 'Producer'),
    keptMember('m-des', 'Meera Iyer', 'm-prod', 'Costume designer'),
  ]);
  await page.reload();
  await expect(secondCard.getByTestId('designer-project-designer')).toHaveText('Meera Iyer');
  await secondCard.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${second}$`));
  await expect(page.getByTestId('pc-project')).toHaveAttribute('data-project', second);
});

test('Team hierarchy draws the team kept for each production, by who reports to whom', async ({ page, context }) => {
  const org = await seedOrg('dh-hier');
  await useSession(context, org);
  const second = await secondProduction(org.orgId, org.userId);

  await page.goto('/designer/hierarchy');
  await expect(page.getByTestId('designer-hierarchy-card')).toHaveCount(2);
  await seedRecord(page, org.projectId, 'team', [
    keptMember('m-lead', 'Meera Iyer', '', 'Costume designer'),
    keptMember('m-asst', 'Rhea Sen', 'm-lead', 'Assistant'),
  ]);
  await page.reload();

  const mine = page.locator(`[data-testid="designer-hierarchy-card"][data-project="${org.projectId}"]`);
  const lead = mine.locator('[data-testid="designer-hierarchy-member"][data-member="m-lead"]');
  await expect(lead).toContainText('Meera Iyer');
  await expect(lead.locator('[data-testid="designer-hierarchy-member"][data-member="m-asst"]')).toContainText('Rhea Sen');
  // Team first among the card's figures, as preview36 orders them.
  await expect(mine.locator('.dhp__counts dt')).toHaveText(['Team', 'Scenes', 'Characters', 'To review']);
  await expect(mine.getByTestId('designer-hierarchy-team')).toHaveText('2');

  const other = page.locator(`[data-testid="designer-hierarchy-card"][data-project="${second}"]`);
  await expect(other.getByTestId('designer-hierarchy-empty')).toBeVisible();
  await expect(other).toContainText('Quiet Reel');
  // The parser's count, read: this production has no characters.
  await expect(other.getByTestId('designer-hierarchy-characters')).toHaveText('0');
});

test('Prepare a proposal: from the tab row and Send proposal, pick a production and its proposal opens', async ({ page, context }) => {
  const org = await seedOrg('dh-proposal');
  await useSession(context, org);

  // The tab row opens the picker as a dialog over the page (Update 5, Prompt 13b), as preview36 does.
  await page.goto('/designer');
  await page.getByTestId('designer-prepare-proposal').click();
  // The open one: the Menu bar's gold pill has a picker of its own, closed, on this page too.
  await expect(page.locator('[data-testid="proposal-picker-dialog"][open]')).toBeVisible();
  await expect(page).toHaveURL(/\/designer$/);
  const pick = page.locator(`[data-testid="proposal-pick"][data-project="${org.projectId}"]`);
  await expect(pick.getByTestId('proposal-standing')).toHaveText('Not started');
  await pick.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/proposal$`));
  await expect(page.getByTestId('project-tab-proposal')).toHaveAttribute('aria-current', 'page');

  await page.getByTestId('proposal-send').click();
  // No house is set, so the panel says there is nobody to send it to, and it stays a draft.
  await expect(page.getByTestId('proposal-send-panel')).toContainText('no production house');
  await expect(page.getByTestId('proposal-send-now')).toHaveCount(0);
  await expect(page.getByTestId('proposal-status')).toHaveText('Draft');
  // Sent another way, recorded as sent (the record route takes a status, as the API's own tests use it).
  await seedRecord(page, org.projectId, 'proposal', { off: [], intro: '', refs: [], timeline: [], status: 'sent', sentOn: new Date().toISOString().slice(0, 10) });
  await page.reload();
  await expect(page.getByTestId('proposal-status')).toHaveText(/^Sent \d/);

  // The teacher's Send proposal (7 December 2026) opens as a page straight onto the current production, and its
  // Sent tab says where the proposal stands.
  await page.getByTestId('menu-prop').click();
  await page.getByTestId('workspace-proposal').click();
  await expect(page).toHaveURL(/\/designer\/proposal$/);
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-project', org.projectId);
  await page.getByTestId('proposal-tab-send').click();
  await expect(page.locator(`[data-testid="proposal-sent-row"][data-project="${org.projectId}"]`)).toHaveAttribute('data-status', 'sent');
  // Its picker, `?pick=1`, still says the same where it lists every production.
  await page.goto('/designer/proposal?pick=1');
  await expect(page.locator(`[data-testid="proposal-pick"][data-project="${org.projectId}"]`).getByTestId('proposal-standing')).toHaveText(/^Sent \d/);
});
