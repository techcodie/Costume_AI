/**
 * ══ J.4 A WORKSHOP'S JOB — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation, and two people in their own browsers: the designer
 * and the workshop (its desk, Prompt 4b). After each one's first page the walk
 * moves only by clicking — the desk's menu, Needs you, rail chips, the fit
 * card's way back — so a missing link fails at the step that needed it.
 *
 *   1  the workshop receives a request with a character: the fit card is on
 *      the desk (the designer sends it from the new-request form, choosing the
 *      character's costume change)
 *   2  it sends a quote (a proposal from its desk), then a message
 *   3  the designer's Needs you lists the reply; the chest changes; "Changed
 *      since sent" appears, and Send the update
 *   4  the desk shows the new value and "Updated <date>"; it marks the job
 *      delivered
 *
 * The production's script is seeded rather than parsed (three scenes, as
 * portals.spec.ts does): this journey is about the workshop's job, and a
 * costume change needs only scenes with the character in them. Records are
 * addressed by identity — request id, character id, change key — never by a
 * position or by script text.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { deskFor, withSql } from '../desk-session';
import { seedOrg, useSession } from '../fixtures';

test('J.4 a workshop’s job: the fit card, a quote, a changed chest sent again, delivered — by clicking', async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('j4-workshop-job');
  await useSession(context, org);
  const vendorId = randomUUID();
  const vendorName = 'Kala Stitch House';
  const fingerprints = [0, 1, 2].map(() => randomBytes(16).toString('hex'));
  const vesna = await withSql(async (sql) => {
    await sql`insert into vendors (id, org_id, name, city, phone, created_by)
      values (${vendorId}, ${org.orgId}, ${vendorName}, 'Pune', '+91 98220 22222', ${org.userId}::uuid)`;
    const [script] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`;
    const characterId = c?.id ?? '';
    for (const [i, fp] of fingerprints.entries()) {
      const [scene] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${1000 * (i + 1)}, ${fp},
          ${`sfp-${fp}`}, 0, ${`INT. WAR ROOM ${i + 1} - NIGHT`}, ${sql.array(['WAR ROOM'])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`;
      await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${characterId}::uuid, 'VESNA', true, true, 2)`;
    }
    await sql`insert into character_measurements (org_id, project_id, character_id, chest_cm, waist_cm, hips_cm)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${characterId}::uuid, 96, 78, 100)`;
    return characterId;
  });
  const changeKey = `c:VESNA:p:${fingerprints[0] ?? ''}`;

  // 1 · The designer sends a request about VESNA's costume change; the workshop receives it with its fit card.
  await page.goto('/tailor-requests');
  await expect(page.getByTestId('new-request-open')).toBeEnabled();
  await page.getByTestId('new-request-open').click();
  await expect(page.locator(`[data-testid="new-request-vendor"] option[value="${vendorId}"]`)).toBeAttached();
  await page.getByTestId('new-request-vendor').selectOption(vendorId);
  await page.getByTestId('new-request-subject').pressSequentially('War room tunic, full make');
  const costumeChip = page.locator(`[data-testid="new-request-costume"][data-change="${changeKey}"]`);
  await costumeChip.click();
  await expect(costumeChip).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('new-request-send').click();
  await expect(page).toHaveURL(/\/tailor-requests\/[0-9a-f-]{36}$/);
  const request = new URL(page.url()).pathname.split('/').pop() ?? '';
  const sentCard = page.locator(`[data-testid="measurements-sent"][data-character="${vesna}"]`);
  await expect(sentCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '96.0');
  // The designer goes back to the list while the workshop works.
  await page.getByTestId('request-view').getByRole('link', { name: '← Back' }).click();
  await expect(page).toHaveURL(/\/tailor-requests$/);

  const desk = await deskFor(browser, { org, vendorId, vendorName });
  try {
    const card = desk.shop.locator(`[data-testid="request-card"][data-request="${request}"]`);
    await expect(card).toHaveCount(1);
    await card.click();
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', request);
    const deskCard = desk.shop.locator(`[data-testid="measurements-sent"][data-character="${vesna}"]`);
    await expect(deskCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '96.0');
    await expect(deskCard.getByTestId('measurements-sent-date')).toBeVisible();

    // 2 · A quote — a proposal from the desk, sent to the production — then a message.
    await desk.shop.getByTestId('desk-nav-proposals').click();
    await expect(desk.shop.getByTestId('desk-proposals')).toHaveAttribute('data-phase', 'ready');
    await desk.shop.getByTestId('desk-proposal-new').click();
    await desk.shop.getByTestId('desk-proposal-title').pressSequentially('War room tunic');
    await desk.shop.getByTestId('desk-proposal-client').pressSequentially('j4 production');
    await expect(desk.shop.locator(`[data-testid="desk-proposal-project"] option[value="${org.projectId}"]`)).toBeAttached();
    await desk.shop.getByTestId('desk-proposal-project').selectOption(org.projectId);
    await desk.shop.getByTestId('desk-proposal-days').pressSequentially('14');
    const line = desk.shop.getByTestId('desk-proposal-line');
    await expect(line).toHaveCount(1);
    await line.getByTestId('desk-proposal-style').pressSequentially('Tunic, lined');
    await line.getByTestId('desk-proposal-qty').pressSequentially('2');
    await line.getByTestId('desk-proposal-rate').pressSequentially('9500');
    await expect(desk.shop.getByTestId('desk-proposal-total')).toHaveText('₹19,000');
    await desk.shop.getByTestId('desk-proposal-send').click();
    const sent = desk.shop.getByTestId('desk-proposal-sent');
    await expect(sent).toBeVisible();
    await sent.getByRole('link', { name: 'Open the request it went to' }).click();
    await expect(desk.shop).toHaveURL(new RegExp(`/tailor/requests/${request}$`));
    await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(1);
    await expect(desk.shop.getByTestId('request-view-status')).toBeEnabled();
    await desk.shop.getByTestId('request-view-status').selectOption('quoted');
    await expect(desk.shop.getByTestId('request-view-status')).toHaveValue('quoted');
    await desk.shop.getByTestId('reply-body').pressSequentially('Fabric is booked; the first fitting can be on Friday.');
    await desk.shop.getByTestId('reply-send').click();
    await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(2);

    // 3 · As the designer: Needs you lists the reply. Open it.
    await page.getByTestId('bell-button').click();
    const tailor = page.getByTestId('needs-you-short').locator('[data-testid="needs-source"][data-source="tailor"]');
    await expect(tailor).toHaveAttribute('data-state', 'ok');
    const reply = tailor.locator(`[data-testid="needs-item"][data-item="${request}"]`);
    await expect(reply).toHaveCount(1);
    await expect(reply.getByTestId('needs-chip')).toHaveAttribute('data-state', 'linked');
    await reply.getByTestId('needs-chip').click();
    await expect(page).toHaveURL(new RegExp(`/tailor-requests/${request}$`));
    await expect(page.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(2);

    // Change the chest: the request's character, by its fit card, and the fit card's way back to the character.
    await page.getByTestId('connected').locator(`[data-section="characters"] [data-identity="${vesna}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/characters/${vesna}/fit-card$`));
    await page.getByTestId('print-back').click();
    await expect(page).toHaveURL(new RegExp(`/characters/${vesna}/measurements$`));
    await expect(page.getByTestId('field-chestCm')).toHaveValue(/^96(\.0)?$/);
    await page.getByTestId('field-chestCm').fill('');
    await page.getByTestId('field-chestCm').pressSequentially('98');
    await page.getByTestId('save-measurements').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    // Back to the request from the character's rail: "Changed since sent", then Send the update.
    await page.getByTestId('connected').locator(`[data-section="tailor-requests"] [data-identity="${request}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/tailor-requests/${request}$`));
    const teamCard = page.locator(`[data-testid="measurements-sent"][data-character="${vesna}"]`);
    await expect(teamCard.getByTestId('measurements-changed')).toContainText('96');
    await expect(teamCard.getByTestId('measurements-changed')).toContainText('98');
    await teamCard.getByTestId('measurements-send-update').click();
    await expect(teamCard.getByTestId('measurements-changed')).toHaveCount(0);
    await expect(teamCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '98.0');

    // 4 · As the workshop: the new value and "Updated <date>". The job is delivered.
    await desk.shop.getByTestId('request-view').getByRole('link', { name: 'Inbox' }).click();
    await expect(desk.shop).toHaveURL(/\/tailor$/);
    await card.click();
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', request);
    const updated = desk.shop.locator(`[data-testid="measurements-sent"][data-character="${vesna}"]`);
    await expect(updated.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '98.0');
    await expect(updated.getByTestId('measurements-updated')).toContainText('Updated');
    await expect(updated.getByTestId('measurements-previous-card')).toHaveCount(1);
    await expect(desk.shop.getByTestId('request-view-status')).toBeEnabled();
    await desk.shop.getByTestId('request-view-status').selectOption('done');
    await expect(desk.shop.getByTestId('request-view-status')).toHaveValue('done');
  } finally {
    await desk.shopContext.close();
  }
  const [r] = await withSql((sql) => sql<{ status: string }[]>`select status from tailor_requests where id = ${request}::uuid`);
  expect(r?.status).toBe('done');
});
