/**
 * ══ J.3 AN ACTOR'S OWN CHART — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation, two people in two browsers: the designer, and the
 * actor, who arrives as a guest by signing up from the invitation the
 * designer's click mailed (Mailpit). The mailed link is the actor's first
 * page; after it, and after the designer's first page, the walk moves ONLY by
 * clicking, so a missing link fails here, at the step that needed it.
 *
 *   1. The designer invites a cast member for a character, from the
 *      character's page.
 *   2. As the cast member: sign up from the invitation link, land on their
 *      cast portal (their home, as preview36 has it), and open it and My
 *      measurements from the sidebar.
 *   3. Share their chart for this production with the costume team.
 *   4. As the designer: the character's Measurements & body tab shows
 *      "<Actor>'s own chart" beside the team's; Copy it in, and the team's
 *      chart holds the number, in centimetres.
 *
 * ── WHERE THIS STOPS SHORT OF APPENDIX J, AND WHY ──
 *
 * Two of J.3's sentences are not asserted, because what they read does not
 * exist and each needs an API change, which a journey does not make:
 *
 *   - step 2, "My measurements shows the Body view": the cast chart's values
 *     are free text with no build (`PUT /v1/portal/me/measurements` accepts
 *     only `MEAS_FIELDS`), and the Body view draws nothing without one (D48).
 *     Prompt 14's build log records the same wait.
 *   - step 4, the Body view's provenance "Shared by <actor> on <date>":
 *     `lib/body-view.ts` can print it (`sharedBy`), but the copy
 *     (`POST /v1/characters/:id/shared-charts/:setId/copy`) records nowhere
 *     that the team's numbers came from a shared chart, so no read can say so.
 *
 * Seeded, because it is where the journey starts: one character (characters
 * come from a parsed script), and the designer's confirmed email (inviting
 * waits for it, Prompt 6). Records are addressed by identity.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from '../fixtures';
import { withOwner } from '../moodboard-helpers';
import { PASSWORD, browserFor, confirmEmail, mailedLink } from './people';

test('J.3 an actor’s own chart: invited, signed up, shared, copied into the team’s chart, by clicking', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const org = await seedOrg('j3-cast-chart');
  await confirmEmail(org);
  const vesna = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
    values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`)[0]?.id ?? '');
  const actorEmail = `ana-marsh-${randomBytes(4).toString('hex')}@journeys.e2e`;

  // 1 · The designer invites a cast member for the character, from the character's page.
  await useSession(context, org);
  await page.goto(`/characters/${vesna}`);
  // The casting panel's own read has finished, so React is running and the field keeps its keys.
  await expect(page.getByTestId('casting-panel')).toHaveAttribute('data-phase', 'ready');
  const invite = page.getByTestId('cast-invite');
  // Asserted before typing, so a page without the invitation fails here, named, rather than at the test's timeout.
  await expect(invite).toBeVisible();
  await invite.getByTestId('cast-invite-email').pressSequentially(actorEmail);
  await expect(invite.getByTestId('cast-invite-email')).toHaveValue(actorEmail);
  await invite.getByTestId('cast-invite-send').click();
  await expect(invite.getByTestId('cast-invite-sent')).toHaveAttribute('data-email', actorEmail);
  // "Sent" only once the mail's own row says so.
  await expect(invite.getByTestId('mail-state')).toHaveAttribute('data-status', 'sent', { timeout: 30_000 });

  // 2 · As the cast member: sign up from the mailed link.
  const link = await mailedLink(actorEmail, /https?:\/\/\S+\/invite\/[A-Za-z0-9_%-]+/);
  const actor = await browserFor(browser, null);
  try {
    await actor.page.goto(link);
    await expect(actor.page.locator('[data-testid="account-form"][data-state="form"][data-hydrated="true"]')).toBeVisible();
    await expect(actor.page.getByTestId('account-invitation')).toContainText('invited you');
    await expect(actor.page.getByTestId('account-email')).toHaveValue(actorEmail);
    await actor.page.getByTestId('account-name').pressSequentially('Ana Marsh');
    await expect(actor.page.getByTestId('account-name')).toHaveValue('Ana Marsh');
    await actor.page.getByTestId('account-password').pressSequentially(PASSWORD);
    await actor.page.getByTestId('sign-up-submit').click();
    // An actor lands on their own projects: preview36's cast home is `cast-portal` (navigation as preview36).
    await expect(actor.page).toHaveURL(/\/portal\/cast$/, { timeout: 30_000 });
    await expect(actor.page.getByTestId('nav-portal-cast')).toHaveAttribute('aria-current', 'page');

    // Their cast portal, from the sidebar: the production, and the character they play.
    await actor.page.getByTestId('nav-portal-cast').click();
    await expect(actor.page).toHaveURL(/\/portal\/cast$/);
    const production = actor.page.locator(`[data-testid="portal-production"][data-project="${org.projectId}"]`);
    await expect(actor.page.getByTestId('portal-production')).toHaveCount(1);
    await expect(production).toContainText('You play Vesna');

    // 3 · My measurements, from the sidebar: a chart for this production, a number typed key by key, shared.
    await actor.page.getByTestId('nav-me-measurements').click();
    await expect(actor.page).toHaveURL(/\/me\/measurements$/);
    await actor.page.locator(`[data-testid="me-make-project"][data-project="${org.projectId}"]`).click();
    const chart = actor.page.locator('[data-testid="me-set"][data-kind="project"]');
    await expect(chart).toHaveCount(1);
    const chest = chart.locator('[data-testid="me-field"][data-field="chest"]');
    await chest.pressSequentially('34.5');
    await expect(chest).toHaveValue('34.5');
    await chart.getByTestId('me-save').click();
    await expect(chart.getByRole('status')).toHaveText('Saved.');
    await expect(chart.getByTestId('me-shared')).toHaveText('Not shared with the costume team.');
    await chart.getByTestId('me-share').click();
    await expect(chart.getByTestId('me-shared')).toContainText('Shared ');
  } finally {
    await actor.close();
  }

  // 4 · As the designer: the actor's own chart, beside the team's, on the Measurements & body tab.
  await page.getByTestId('profile-tab-measurements').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${vesna}/measurements$`));
  const shared = page.getByTestId('shared-chart');
  await expect(shared).toHaveCount(1);
  await expect(shared).toContainText('Ana Marsh’s own chart, shared');
  await expect(shared.locator('dd[data-field="chest"]')).toHaveText('34.5');
  // Not copied until somebody presses Copy: the team's chart is still empty.
  await expect(page.getByTestId('field-chestCm')).toHaveValue('');
  await shared.getByTestId('shared-chart-copy').click();
  await expect(page.getByTestId('shared-chart-note')).toContainText('Copied 1 measurement into');
  // The team's chart now holds it, in centimetres (34.5 in = 87.6 cm).
  await expect(page.getByTestId('field-chestCm')).toHaveValue('87.6');
});
