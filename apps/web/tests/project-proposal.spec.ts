/**
 * preview36 PHASE 2: A PRODUCTION'S COSTUME DESIGN PROPOSAL.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - what the proposal says about the production is the team's records, by
 *     identity: the house and its place, each character by id with the actor
 *     linked to it, each scene by its breakdown key with the script's number,
 *     and no part that silently failed to read;
 *   - what the designer adds is kept in this browser and survives a reload:
 *     the note (typed key by key, since it is saved on every key), a section
 *     switched off, a timeline step by its id, and "sent";
 *   - "Send" says it is not connected, and nothing claims the app sent it;
 *   - the printed proposal is the same document;
 *   - a reference is held by its image's id, and one whose image has left its
 *     board is said, not dropped.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, seedWarnedScript, useSession } from './fixtures';
import { openMoodboards, png, seedBoard, uploadTo, withOwner } from './moodboard-helpers';
import { keep, keptMember } from './preview-helpers';

test('the proposal reads the production’s records, and keeps the designer’s own words', async ({ page, context }) => {
  const org = await seedOrg('prop-records');
  await useSession(context, org);
  await seedWarnedScript(org);
  const ids = await withOwner(async (sql) => {
    const [house] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by, city, founded_year)
      values (${org.orgId}, 'Harbourside Pictures', ${org.userId}::uuid, 'Kochi', 2011) returning id`;
    await sql`update projects set production_house_id = ${house?.id ?? ''}::uuid, director = 'A. Rao' where id = ${org.projectId}::uuid`;
    const [vesna] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 2, 2) returning id`;
    const [dragutin] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic', 1, 1) returning id`;
    const [actor] = await sql<{ id: string }[]>`
      insert into performers (org_id, name, created_by) values (${org.orgId}, 'Ines Calloway', ${org.userId}::uuid) returning id`;
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by)
              values (${vesna?.id ?? ''}, ${actor?.id ?? ''}, ${org.orgId}, ${org.userId}::uuid)`;
    return { vesna: vesna?.id ?? '', dragutin: dragutin?.id ?? '' };
  });

  await page.goto(`/projects/${org.projectId}/proposal`);
  await expect(page.getByTestId('preview-note')).toBeVisible();
  // The team and the fee, kept in this browser as the setup keeps them.
  await keep(page, `project:${org.projectId}:team`, [keptMember('m-lead', 'Meera Iyer', '', 'Costume designer')]);
  await keep(page, `project:${org.projectId}:details`, { designerFee: '1200000', designerFeeExclGst: true, gstPercent: '18' });
  await page.reload();

  // The records, by identity. The house's text first, so the count after it is not of an unrendered page.
  await expect(page.getByTestId('proposal-section-house')).toContainText('Harbourside Pictures');
  await expect(page.getByTestId('proposal-section-house')).toContainText('Kochi · est. 2011');
  await expect(page.getByTestId('proposal-section-cover')).toContainText('A. Rao');
  await expect(page.getByTestId('proposal-unread')).toHaveCount(0);
  await expect(page.locator(`[data-testid="proposal-character"][data-character="${ids.vesna}"]`)).toContainText('Ines Calloway');
  await expect(page.locator(`[data-testid="proposal-character"][data-character="${ids.dragutin}"]`)).toContainText('Cast to be confirmed');
  await expect(page.getByTestId('proposal-scene')).toHaveCount(2);
  // The script prints 22 and 23, so the scenes carry its numbers, unmarked.
  await expect(page.locator('[data-testid="proposal-scene"][data-scene="p:wfp-0"]')).toContainText('22');
  await expect(page.locator('[data-testid="proposal-scene"][data-scene="p:wfp-1"]')).toContainText('INT. REVISED ROOM 1 - NIGHT');
  await expect(page.locator('[data-testid="proposal-member"][data-member="m-lead"]')).toContainText('Meera Iyer');
  await expect(page.getByTestId('proposal-fee')).toContainText('₹12,00,000 + ₹2,16,000 GST at 18% = ₹14,16,000');

  // The note is saved on every key, so it is typed key by key.
  const words = 'We dress the harbour in salt, rust and rope.';
  const intro = page.getByTestId('proposal-intro');
  await intro.pressSequentially(words);
  await expect(intro).toHaveValue(words);

  // A section switched off.
  await page.getByTestId('proposal-toggle-tailors').click();
  await expect(page.getByTestId('proposal-toggle-tailors')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('proposal-section-tailors')).toHaveCount(0);

  // The usual phases, then a date set on one step. A new step's only handle is
  // where it was added, so the ids are read once, after the count proves all five.
  await page.getByTestId('proposal-usual-phases').click();
  const steps = page.getByTestId('proposal-step');
  await expect(steps).toHaveCount(5);
  const stepIds = await steps.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-step') ?? ''));
  const first = stepIds[0] ?? '';
  expect(first).toMatch(/.+/);
  const when = page.locator(`[data-testid="proposal-step"][data-step="${first}"]`).getByTestId('proposal-step-when');
  await when.pressSequentially('1 to 7 December');
  await expect(when).toHaveValue('1 to 7 December');

  // Sending says it is not connected; marking it sent is the designer's own record.
  await page.getByTestId('proposal-send').click();
  await expect(page.getByTestId('proposal-send-panel')).toContainText('not connected');
  await page.getByTestId('proposal-mark-sent').click();
  await expect(page.getByTestId('proposal-status')).toHaveText(/^Sent \d/);

  await page.reload();
  await expect(page.getByTestId('proposal-intro')).toHaveValue(words);
  // The note is drawn only once what is kept is read, so this count is of a drawn document.
  await expect(page.getByTestId('proposal-section-tailors')).toHaveCount(0);
  await expect(page.locator(`[data-testid="proposal-step"][data-step="${first}"]`).getByTestId('proposal-step-when')).toHaveValue('1 to 7 December');
  await expect(page.getByTestId('proposal-status')).toHaveText(/^Sent \d/);

  // Printed: the same document, the note as text.
  await page.goto(`/projects/${org.projectId}/proposal/print`);
  const sheet = page.getByTestId('proposal-sheet');
  await expect(sheet.getByTestId('proposal-intro-text')).toHaveText(words);
  await expect(sheet.getByTestId('proposal-scene')).toHaveCount(2);
  await expect(sheet.getByTestId('proposal-section-tailors')).toHaveCount(0);
  await expect(sheet.locator(`[data-testid="proposal-step"][data-step="${first}"]`)).toContainText('1 to 7 December');
  await expect(sheet.locator(`[data-testid="proposal-character"][data-character="${ids.vesna}"]`)).toContainText('Ines Calloway');
});

test('a reference is picked by its image, and one that has left its board is said, not dropped', async ({ page, context }) => {
  const org = await seedOrg('prop-refs');
  await useSession(context, org);
  await seedBoard(org, 'Harbour looks');
  await openMoodboards(page);
  const imageId = await uploadTo(page, 'Harbour looks', png(6, 6, [40, 60, 140]));

  await page.goto(`/projects/${org.projectId}/proposal`);
  const pick = page.locator(`[data-testid="proposal-ref-pick"][data-image="${imageId}"]`);
  await expect(pick).toHaveAttribute('aria-pressed', 'false');
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-testid="proposal-ref"][data-image="${imageId}"]`)).toBeVisible();
  await page.reload();
  await expect(page.locator(`[data-testid="proposal-ref"][data-image="${imageId}"]`)).toBeVisible();

  await withOwner((sql) => sql`delete from moodboard_images where id = ${imageId}::uuid`);
  await page.reload();
  await expect(page.getByTestId('proposal-ref-missing')).toHaveText('1 picked reference is no longer on its board.');
  await expect(page.getByTestId('proposal-ref')).toHaveCount(0);
});
