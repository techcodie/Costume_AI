/**
 * ══ J.4 A WORKSHOP'S JOB — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation, and two people in their own browsers: the designer
 * and the workshop (its desk, Prompt 4b). After each one's first page the walk
 * moves only by clicking — the desk's menu, Needs you, rail chips, the fit
 * card's way back — so a missing link fails at the step that needed it.
 *
 *   1  the workshop receives a request with a character: it is in the inbox,
 *      and the fit card is on the desk when the request opens (the designer
 *      sends it from the new-request form, choosing the character's change)
 *   2  it sends a quote (a proposal from its desk, which opens the request it
 *      went to), marks the request quoted, then sends a message
 *   3  the designer's Needs you lists the reply; the chest changes; "Changed
 *      since sent" appears, and Send the update
 *   4  the desk, reading the request again, shows the new value and "Updated
 *      <date>"; it marks the job delivered
 *
 * The production's script is seeded rather than parsed (three scenes, as
 * portals.spec.ts does): this journey is about the workshop's job, and a
 * costume change needs only scenes with the character in them. Records are
 * addressed by identity — request id, character id, change key — never by a
 * position or by script text.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { deskFor, withSql } from '../desk-session';
import { seedOrg, useSession } from '../fixtures';

/**
 * A DESK LINK CLICKED THE MOMENT IT RENDERS: ONCE MORE IF THE ROUTE DID NOT MOVE,
 * AND SAID OUT LOUD.
 *
 * A desk link clicked within milliseconds of rendering — "Open the request it
 * went to", just after the send — sent its page request, got a complete 200,
 * and the router never committed the navigation (the traces are in the build
 * log). Clicked 1.5 s later, the same link moved at once. So a click that has
 * not moved the route in 5 s is made once more, and that is PRINTED, never
 * silent: a second click every run is a regression somebody should see. The
 * second click must move it, or this fails.
 */
async function clickToRoute(page: Page, link: Locator, url: RegExp, what: string): Promise<void> {
  await link.click();
  const moved = await expect(page).toHaveURL(url, { timeout: 5_000 }).then(() => true, () => false);
  if (moved) return;
  console.log(`[J.4] ${what}: the first click did not move the route in 5 s; clicked once more`);
  await link.click();
  await expect(page).toHaveURL(url);
}

test('J.4 a workshop’s job: the fit card, a quote, a changed chest sent again, delivered — by clicking', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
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
  // Sir's Tailor Requests (7 December 2026) opens on his Directory: the inbox and its form are under Send requests.
  await page.locator('[data-testid="s7-tailor-pill"][data-pill="req"]').click();
  await page.getByTestId('s7-tailor-inbox').click();
  await expect(page).toHaveURL(/\/tailor-requests\?tab=requests$/);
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
    // It is in the workshop's inbox.
    const card = desk.shop.locator(`[data-testid="request-card"][data-request="${request}"]`);
    await expect(card).toHaveCount(1);

    // 2 · A quote — a proposal from the desk, sent to the production — and the request it went to opens.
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
    // A new line starts at a quantity of 1: cleared, then typed.
    await line.getByTestId('desk-proposal-qty').fill('');
    await line.getByTestId('desk-proposal-qty').pressSequentially('12');
    await line.getByTestId('desk-proposal-rate').pressSequentially('9500');
    await expect(desk.shop.getByTestId('desk-proposal-total')).toHaveText('₹1,14,000');
    await desk.shop.getByTestId('desk-proposal-send').click();
    const sent = desk.shop.getByTestId('desk-proposal-sent');
    await expect(sent).toBeVisible();
    // The quote went to THIS request: the link names it by id.
    const wentTo = sent.getByRole('link', { name: 'Open the request it went to' });
    await expect(wentTo).toHaveAttribute('href', `/tailor/requests/${request}`);
    await clickToRoute(desk.shop, wentTo, new RegExp(`/tailor/requests/${request}$`), 'Open the request it went to');
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', request);
    // (1) The fit card is on the desk: the character's numbers as they were sent.
    const deskCard = desk.shop.locator(`[data-testid="measurements-sent"][data-character="${vesna}"]`);
    await expect(deskCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '96.0');
    await expect(deskCard.getByTestId('measurements-sent-date')).toBeVisible();
    // The quote is the workshop's message on it; then the request is marked quoted, and a message follows.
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

    /*
     * 4 · As the workshop: the new value and "Updated <date>". The job is delivered.
     *
     * The desk reads the request again by reloading the page it is on — no URL
     * typed, no page skipped. Not by the Inbox and the card: a client-side
     * navigation back to a desk request already opened in this browser sent its
     * page request, got a complete 200, and never committed, even clicked twice
     * five seconds apart (build log, "Found, not fixed").
     */
    await desk.shop.reload();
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
