/**
 * MEASUREMENTS THAT REACH THE WORKSHOP (Update 5, Prompt 14f). Body-simulation
 * work requested by techcodie (Update 5, Prompt 14).
 *
 * One request, both sides, in a fresh org:
 *
 *   - sent through the product (a measurement guide naming the character), it
 *     puts the character's fit card on the workshop's desk;
 *   - the chest AND the waist change, and the team's card lists both — so a
 *     change detector that compared only the chest fails on the waist line;
 *   - "Send the update": the thread says what moved, the desk shows 104 and
 *     "Updated <date>" with the previous values, and the old card still exists;
 *   - a direct UPDATE of a sent card is refused by
 *     `tailor_request_measurements_append_only`, by name.
 */
import { expect, test } from '@playwright/test';

import { setupDesk, withSql } from './desk-session';

test('a request naming a character sends their card; the team sees what changed and sends the update; the desk keeps both', async ({ browser, page, context }) => {
  test.setTimeout(120_000);
  const desk = await setupDesk(browser, context, 'body-snapshots');
  const vesna = await withSql(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${desk.org.orgId}::uuid, ${desk.org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`;
    const cid = c?.id ?? '';
    await sql`insert into character_profiles (character_id, org_id, gender, updated_by)
              values (${cid}::uuid, ${desk.org.orgId}::uuid, 'female', ${desk.org.userId}::uuid)`;
    await sql`insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, hips_cm)
              values (${desk.org.orgId}::uuid, ${desk.org.projectId}::uuid, ${cid}::uuid, 168, 102, 86, 96)`;
    return cid;
  });

  /* Through the product's own send, so the snapshot is the one a request takes. */
  const made = await page.request.post(`/api/tailors/${desk.vendorId}/measurement-guides`, {
    data: { sceneKey: null, characters: [{ characterId: vesna, values: [{ garment: 'Jacket', point: 'Chest', value: '102', source: 'typed' }] }] },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const guideId = (await made.json() as { guideId: string }).guideId;
  const sent = await page.request.post(`/api/measurement-guides/${guideId}/send`);
  expect(sent.ok(), await sent.text()).toBe(true);
  const requestId = (await sent.json() as { requestId: string }).requestId;

  /* The desk: the card as sent, and no need to ask for it. */
  await desk.shop.goto(`/tailor/requests/${requestId}`);
  const deskCard = desk.shop.getByTestId('measurements-sent');
  await expect(deskCard).toHaveCount(1);
  await expect(deskCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '102.0');
  await expect(deskCard.getByTestId('measurements-sent-date')).toHaveText(/^Sent \d{1,2} \S+ \d{4}$/);
  await expect(desk.shop.getByTestId('quick-replies')).toBeVisible();
  await expect(desk.shop.getByTestId('quick-reply').filter({ hasText: 'Please send the measurements.' })).toHaveCount(0);

  /* The record moves on; the team's card says exactly what moved. */
  await withSql((sql) => sql`update character_measurements set chest_cm = 104, waist_cm = 88 where character_id = ${vesna}::uuid`);
  await page.goto(`/tailor-requests/${requestId}`);
  await expect(page.getByTestId('measurements-sent')).toHaveCount(1);
  await expect(page.getByTestId('measurements-changed')).toHaveText('Changed since sent: chest 102 → 104 cm, waist 86 → 88 cm');
  await expect(page.getByTestId('measurements-sent').getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '102.0');

  await page.getByTestId('measurements-send-update').click();
  await expect(page.getByTestId('measurements-changed')).toHaveCount(0);
  await expect(page.getByTestId('measurements-sent').getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '104.0');
  await expect(page.getByTestId('request-message').filter({ hasText: 'Measurements updated: Vesna — chest 102 → 104 cm, waist 86 → 88 cm.' }))
    .toHaveCount(1);

  /* The desk now works to the new card, and keeps what the old one said. */
  await desk.shop.reload();
  await expect(deskCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '104.0');
  await expect(deskCard.getByTestId('fit-card-row-waistCm')).toHaveAttribute('data-cm', '88.0');
  await expect(deskCard.getByTestId('measurements-updated')).toHaveText(/^Updated \d{1,2} \S+ \d{4}$/);
  await expect(deskCard.getByTestId('measurements-previous-card')).toHaveCount(1);
  await expect(deskCard.getByTestId('measurements-previous-card')).toContainText('chest 102 cm, waist 86 cm');

  const rows = await withSql((sql) => sql<{ id: string; supersedes_id: string | null }[]>`
    select id, supersedes_id from tailor_request_measurements where request_id = ${requestId}::uuid order by captured_at, id`);
  expect(rows).toHaveLength(2);
  expect(rows[1]?.supersedes_id).toBe(rows[0]?.id);
  await expect(withSql((sql) => sql`update tailor_request_measurements set character_name = 'Someone else' where id = ${rows[0]?.id ?? ''}::uuid`))
    .rejects.toMatchObject({ constraint_name: 'tailor_request_measurements_append_only' });
  await desk.shopContext.close();
});
