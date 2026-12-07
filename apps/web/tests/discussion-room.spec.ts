/**
 * preview36 PHASE 3: THE DISCUSSION ROOM — on the server since Update 5,
 * Prompt 7, reaching the people in each group.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - a group is made of the production's people — a studio member by account,
 *     a team member by the email the setup keeps — through preview36's
 *     quick-add chips; a chip with nobody reachable behind it is off;
 *   - two people in two browsers: a message one sends appears in the other's
 *     open thread without a reload (live), and on their bell;
 *   - a picture's approval shows who and when to both, and the record keeps
 *     every decision in order; a comment is kept;
 *   - the team member known only by email is mailed the message (Mailpit),
 *     Reply-To the author;
 *   - all of it is there after a reload, the group opened by its id.
 *
 * Text is typed key by key (CLAUDE.md: a one-character test asserts nothing
 * about a field that loses focus).
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { seedOrg, signToken, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;

async function mailTo(to: string): Promise<{ Subject: string; ReplyTo?: { Address: string }[]; Text?: string } | null> {
  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages?: { ID: string }[] };
  const id = list.messages?.[0]?.ID;
  return id === undefined ? null : await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { Subject: string; ReplyTo?: { Address: string }[]; Text?: string };
}

const openGroup = async (page: Page, id: string): Promise<void> => {
  await page.locator(`[data-testid="room-group"][data-group="${id}"]`).click();
  await expect(page.getByTestId('room-thread')).toHaveAttribute('data-group', id);
};

test('a group reaches its people: live in a second browser, on the bell, and by email to the one without an account', async ({ page, context, browser }) => {
  const org = await seedOrg('room-live');
  await useSession(context, org);
  const tailorEmail = `tailor-${Date.now()}@room.e2e`;
  // A second person in the studio, with their own session behind their own token.
  const second = await withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`asha-${Date.now()}@room.e2e`}, 'Asha Rao') returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${u?.id ?? ''}, 'designer')`;
    await sql`update users set display_name = 'Lead Designer' where id = ${org.userId}::uuid`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${u?.id ?? ''}, ${org.orgId}, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { userId: u?.id ?? '', token: signToken(u?.id ?? '', s?.id ?? '') };
  });

  await page.goto('/discussion?view=groups');
  await expect(page.getByTestId('nav-discussion')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('room-connected')).toContainText('A message reaches the group');
  // The teacher's design (26 November 2026): the room opens on Create New Group, beside the groups; how a message
  // reaches people sits under them.
  await expect(page.getByTestId('room-new-form').getByRole('heading', { name: 'Create New Group' })).toBeVisible();
  // Both are waited on first: the order read below is one-shot.
  await expect(page.getByTestId('room-new')).toBeAttached();
  expect(await page.evaluate(() => {
    const groups = document.querySelector('[data-testid="room-new"]');
    const notice = document.querySelector('[data-testid="room-connected"]');
    return groups !== null && notice !== null && (groups.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }), 'the notice comes after the groups').toBe(true);
  await expect(page.getByTestId('room-no-groups')).toBeVisible();
  await seedRecord(page, org.projectId, 'team', [{ ...keptMember('m-rafiq', 'Master Rafiq', '', 'Tailor'), department: 'Costume', email: tailorEmail }]);
  await page.reload();

  await page.getByTestId('room-new').click();
  const name = page.getByTestId('room-new-name');
  await name.pressSequentially('Ball sequence');
  await expect(name).toHaveValue('Ball sequence');
  await expect(page.getByTestId('room-quick-direction')).toBeDisabled();
  await page.getByTestId('room-quick-costume').click();
  await expect(page.locator('[data-testid="room-new-person"][data-person="team:m-rafiq"]')).toBeChecked();
  await expect(page.locator(`[data-testid="room-new-person"][data-person="user:${second.userId}"]`)).toBeChecked();
  await expect(page.getByTestId('room-create')).toHaveText('Create Group (3)');
  await page.getByTestId('room-create').click();

  const thread = page.getByTestId('room-thread');
  await expect(thread.getByTestId('room-member')).toHaveCount(3);
  await expect(thread.locator(`[data-testid="room-member"][data-person="email:${tailorEmail}"]`)).toHaveText('Master Rafiq (by email)');
  await expect(page.getByTestId('room-group')).toHaveCount(1);
  const groupId = await page.getByTestId('room-group').getAttribute('data-group') ?? '';
  expect(groupId).toMatch(/^[0-9a-f-]{36}$/);

  // The second person opens the same group in their own browser.
  const other = await browser.newContext();
  try {
    await useSession(other, { ...org, userId: second.userId, token: second.token });
    const asha = await other.newPage();
    await asha.goto('/discussion?view=groups');
    await openGroup(asha, groupId);
    await expect(asha.getByTestId('room-empty')).toBeVisible();

    const text = page.getByTestId('room-text');
    await text.pressSequentially('Fittings move to Thursday.');
    await page.getByTestId('room-send').click();
    await expect(page.getByTestId('room-message')).toHaveCount(1);
    // Live: in the other browser with no reload.
    await expect(asha.getByTestId('room-message')).toContainText('Fittings move to Thursday.');
    await expect(asha.getByTestId('bell-count')).toHaveText('1');

    // A picture: approved in the other browser, then shown with who and when to both.
    await page.getByTestId('room-attach').setInputFiles({ name: 'coat.png', mimeType: 'image/png', buffer: png(8, 8, [120, 40, 40]) });
    await expect(page.getByTestId('room-picture-ready')).toContainText('coat.png');
    await text.pressSequentially('The revised coat');
    await page.getByTestId('room-send').click();
    const pictureOf = (p: Page) => p.getByTestId('room-message').filter({ has: p.getByTestId('room-review-state') });
    await expect(pictureOf(asha)).toHaveCount(1);
    await expect(pictureOf(asha).getByTestId('room-review-state')).toHaveText('Awaiting review');
    await pictureOf(asha).getByTestId('room-approve').click();
    await expect(pictureOf(page).getByTestId('room-review-state')).toHaveText(/^Approved by Asha Rao · /);
    await expect(pictureOf(asha).getByTestId('room-review-state')).toHaveText(/^Approved by Asha Rao · /);
    await pictureOf(page).getByTestId('room-reject').click();
    await expect(pictureOf(asha).getByTestId('room-review-state')).toHaveText(/^Rejected by Lead Designer · /);
    await expect(pictureOf(page).getByTestId('room-decisions').locator('li')).toHaveText([/^Asha Rao approved · /, /^Lead Designer rejected · /]);

    const comment = pictureOf(asha).getByTestId('room-comment-text');
    await comment.pressSequentially('Collar is a touch tight.');
    await expect(comment).toHaveValue('Collar is a touch tight.');
    await pictureOf(asha).getByTestId('room-comment-post').click();
    await expect(pictureOf(page).getByTestId('room-comment')).toContainText('Collar is a touch tight.');
  } finally {
    await other.close();
  }

  // The member without an account was mailed the first message, with replies to its author.
  await expect.poll(async () => (await mailTo(tailorEmail))?.Subject ?? '', { timeout: 30_000 }).toBe('Lead Designer in Ball sequence');
  const mail = await mailTo(tailorEmail);
  expect(mail?.ReplyTo?.[0]?.Address).toBe((await withOwner((sql) => sql<{ email: string }[]>`select email from users where id = ${org.userId}::uuid`))[0]?.email);

  // On the server: after a reload, opened by its id, with all of it there.
  await page.reload();
  await openGroup(page, groupId);
  await expect(page.getByTestId('room-message')).toHaveCount(2);
  const again = page.getByTestId('room-message').filter({ has: page.getByTestId('room-review-state') });
  await expect(again.getByTestId('room-review-state')).toHaveText(/^Rejected by Lead Designer · /);
  await expect(again.getByRole('img', { name: 'The revised coat' })).toBeVisible();
});

test('a team member with no email cannot be picked, and is said why', async ({ page, context }) => {
  const org = await seedOrg('room-noemail');
  await useSession(context, org);
  await page.goto('/discussion?view=groups');
  await seedRecord(page, org.projectId, 'team', [{ ...keptMember('m-dir', 'Bilal Khan', '', 'Director'), department: 'Direction' }]);
  await page.reload();
  await page.getByTestId('room-new').click();
  const person = page.locator('[data-testid="room-new-person"][data-person="team:m-dir"]');
  await expect(person).toBeDisabled();
  await expect(page.locator('label', { has: person })).toContainText('no email in the setup, so nothing could reach them');
  await expect(page.getByTestId('room-quick-direction')).toBeDisabled();
});
