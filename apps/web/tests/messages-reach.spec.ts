/**
 * UPDATE 5, PROMPT 7 — A SCREEN SAYS TRUTHFULLY WHETHER A MAIL WENT.
 *
 * What is asserted: a message to a freelancer reaches Mailpit with the right
 * recipient and Reply-To, and its line reads Sent once the mail's row does;
 * when the mail server refused it (the row failed, as the worker leaves it
 * after five attempts), the line says "Could not send: …" with the reason and
 * nothing on the page claims it was sent; the bell's settings switch a kind's
 * email off and keep it.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;

test('a freelancer’s message reaches their inbox and says Sent; a refused one says why, and never Sent', async ({ page, context }) => {
  const org = await seedOrg('reach');
  await useSession(context, org);
  const email = `wren-${org.orgId}@prints.e2e`;
  const talent = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into talent_profiles (org_id, name, role, email, created_by) values (${org.orgId}, 'Wren Hollis', 'surface_design', ${email}, ${org.userId}::uuid) returning id`)[0]?.id ?? '');

  await page.goto(`/graphic-designers/${talent}`);
  await page.getByTestId('talent-message-text').pressSequentially('Swatches by Friday?');
  await page.getByTestId('talent-message-send').click();
  const line = page.getByTestId('talent-message');
  await expect(line.getByTestId('mail-state')).toHaveAttribute('data-status', 'sent', { timeout: 30_000 });
  await expect(line.getByTestId('mail-state')).toHaveText('Sent');

  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json() as { messages?: { ID: string }[] };
  const id = list.messages?.[0]?.ID ?? '';
  const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { ReplyTo?: { Address: string }[]; Text?: string };
  expect(msg.ReplyTo?.[0]?.Address).toBe(`reach-${org.orgId}@e2e.test`);
  expect(msg.Text).toContain('Swatches by Friday?');

  // The mail server refused it: the row is failed with the reason, as the worker leaves it after its last attempt.
  await withOwner((sql) => sql`update mail_outbox set status = 'failed', sent_at = null, last_error = 'connect ECONNREFUSED 127.0.0.1:1025'
    where org_id = ${org.orgId}::uuid and to_email = ${email}`);
  await page.reload();
  await expect(line.getByTestId('mail-state')).toHaveAttribute('data-status', 'failed');
  await expect(line.getByTestId('mail-state')).toHaveText('Could not send: connect ECONNREFUSED 127.0.0.1:1025');
  await expect(page.getByTestId('talent-messages')).not.toContainText(/\bSent\b(?! to)/);
});

test('a kind’s email can be switched off, and stays off', async ({ page, context }) => {
  const org = await seedOrg('reach-prefs');
  await useSession(context, org);
  await page.goto('/account/notifications');
  const discussion = page.locator('[data-testid="notification-pref"][data-kind="discussion"]').getByTestId('notification-pref-email');
  await expect(discussion).toBeChecked();
  await discussion.uncheck();
  await expect.poll(async () => ((await (await page.request.get('/api/notifications/prefs')).json()) as { kinds: { kind: string; email: boolean }[] })
    .kinds.find((k) => k.kind === 'discussion')?.email).toBe(false);
  await page.reload();
  await expect(page.locator('[data-testid="notification-pref"][data-kind="discussion"]').getByTestId('notification-pref-email')).not.toBeChecked();
});
