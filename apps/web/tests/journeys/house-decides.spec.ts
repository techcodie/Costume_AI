/**
 * ══ J.2 A PRODUCTION HOUSE DECIDES — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation, two people in two browsers: the designer, and the
 * production house, a guest of the studio on this production (Prompt 6). After
 * each person's first page the walk moves ONLY by clicking — tabs, Needs you's
 * chip, the portal's buttons, the sidebar — so a missing link fails here, at
 * the step that needed it.
 *
 *   1. The designer writes and sends the proposal (Prompt 7); it reads Sent only
 *      once its mail is.
 *   2. As the house: Needs you lists it; its chip opens the production in the
 *      house portal, where the house accepts.
 *   3. The proposal reads Accepted on the designer's production, and the
 *      production's activity feed records it.
 *   4. The house approves a look from the portal. It reads Approved in the
 *      portal (the look, the review, the house's count) and on the designer's
 *      Look reviews.
 *
 * Seeded, because they are where the journey starts rather than steps of it:
 * the production's house and its contact (whom "Send" mails), one character
 * and one look on it. Records are addressed by identity (`data-project`,
 * `data-look`, `data-identity`), never by a name.
 */
import { expect, test } from '@playwright/test';

import { clickSideItem, pageReady, seedOrg, useSession } from '../fixtures';
import { withOwner } from '../moodboard-helpers';
import { browserFor, guestOf } from './people';

test('J.2 a production house decides: the proposal sent, accepted from Needs you, a look approved, by clicking', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('j2-house-decides');
  const w = await withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
    const house = await one(sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by, city)
      values (${org.orgId}, 'Harbourside Pictures', ${org.userId}::uuid, 'Kochi') returning id`);
    await sql`update projects set production_house_id = ${house}::uuid where id = ${org.projectId}::uuid`;
    await sql`insert into house_profiles (org_id, client_id, house_id, email, contact_name, created_by)
              values (${org.orgId}, ${house}, ${house}::uuid, ${`contact-${org.orgId}@harbourside.e2e`}, 'Leela Menon', ${org.userId}::uuid)`;
    const vesna = await one(sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`);
    const gown = await one(sql<{ id: string }[]>`
      insert into costumes (org_id, project_id, character_id, name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 'Ball gown') returning id`);
    return { vesna, gown };
  });
  const houseUser = await guestOf(org, { name: 'Hari Kapoor', persona: 'production', role: 'production_house' });

  // 1 · The designer sends the proposal, from the production's Proposal tab.
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  await page.getByTestId('project-tab-proposal').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/proposal$`));
  await expect(page.getByTestId('proposal-status')).toHaveAttribute('data-status', 'draft');
  // A proposal is written before it is sent: the note is saved with the production's records on every key.
  const words = 'We dress the harbour in salt, rust and rope.';
  const intro = page.getByTestId('proposal-intro');
  await intro.pressSequentially(words);
  await expect(intro).toHaveValue(words);
  await expect.poll(async () => (await withOwner((sql) => sql<{ intro: string | null }[]>`
    select intro from proposals where project_id = ${org.projectId}::uuid`))[0]?.intro ?? null,
  { message: 'the proposal’s note never reached the server' }).toBe(words);
  await page.getByTestId('proposal-send').click();
  await page.getByTestId('proposal-send-now').click();
  // Sent only once the mail is: the worker hands it to Mailpit, and the tab says to whom.
  await expect(page.getByTestId('proposal-sent-note')).toContainText('Sent to Harbourside Pictures', { timeout: 30_000 });
  await expect(page.getByTestId('proposal-status')).toHaveAttribute('data-status', 'sent');

  // 2 · As the house: Needs you lists it, and its chip opens the production in the house portal.
  const house = await browserFor(browser, houseUser);
  try {
    await house.page.goto('/home');
    const proposals = house.page.getByTestId('needs-you').locator('[data-source="proposals"]');
    await expect(proposals).toHaveAttribute('data-state', 'ok');
    await expect(proposals.getByTestId('needs-count')).toHaveText('1');
    await proposals.locator(`[data-testid="needs-chip"][data-identity="${org.projectId}"]`).click();
    await expect(house.page).toHaveURL(new RegExp(`/portal/house/${org.projectId}$`));
    await expect(house.page.getByTestId('portal-proposal')).toHaveAttribute('data-status', 'sent');
    await house.page.getByTestId('portal-accept').click();
    await expect(house.page.getByTestId('portal-proposal')).toHaveAttribute('data-status', 'accepted');

    // 3 · The designer: the activity feed records it, and the proposal reads Accepted.
    await page.getByTestId('project-tab-activity').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/activity`));
    const decided = page.getByTestId('activity-row').filter({ hasText: 'The production house accepted the proposal' });
    await expect(decided).toHaveCount(1);
    await expect(decided).toHaveAttribute('data-identity', org.projectId);
    await page.getByTestId('project-tab-proposal').click();
    await expect(page.getByTestId('proposal-status')).toHaveAttribute('data-status', 'accepted');
    await expect(page.getByTestId('proposal-status')).toHaveText('Accepted by Harbourside Pictures');

    // 4 · The house approves a look from the portal, as its own role — on its workspace's Looks tab (preview36 completion).
    await house.page.getByTestId('house-tab-looks').click();
    const look = house.page.locator(`[data-testid="lrv-look"][data-look="${w.gown}"]`);
    await look.click();
    await expect(house.page.getByTestId('lrv-review')).toHaveAttribute('data-look', w.gown);
    await expect(house.page.getByTestId('lrv-as')).toHaveText('You write as Production house: your role on this production.');
    await house.page.getByTestId('lrv-approve').click();
    await expect(house.page.getByTestId('lrv-status')).toHaveText('Approved');
    await expect(look.getByTestId('lrv-look-status')).toHaveText('Approved');
    // The house's own count, from its portal's front page.
    await clickSideItem(house.page, 'portal-house');
    await expect(house.page).toHaveURL(/\/portal\/house$/);
    await expect(house.page.getByTestId('portal-kpi')).toHaveCount(4);
    await expect(house.page.locator('[data-testid="portal-kpi"][data-kpi="approved"] b')).toHaveText('1 of 1');
  } finally {
    await house.close();
  }

  // …and on the designer's production, its Look reviews. Each step lands before the next is taken.
  await page.getByTestId('project-tab-looks').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/looks$`));
  await page.locator(`[data-testid="lrv-character"][data-character="${w.vesna}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/looks\\?character=${w.vesna}$`));
  await expect(page.locator(`[data-testid="lrv-look"][data-look="${w.gown}"]`).getByTestId('lrv-look-status')).toHaveText('Approved');
});
