/**
 * THE DISCUSSION ROOM AS THE TEACHER DREW IT (26 November 2026, 0140).
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the room OPENS ON "Create New Group" for a studio member — the teacher's
 *     words: "as we open, it should start this way itself" — and a guest, who
 *     cannot make a group, is not shown it;
 *   - the group type chosen is the one kept (read back from the database, not
 *     from the screen that chose it);
 *   - Quick add selects by ROLE: the guest directing this production under
 *     Director, the studio's tailoring workshop under Tailors; a guest of
 *     another production is not offered at all;
 *   - the people search narrows the cards, and Select All takes only those
 *     shown;
 *   - each group says how long since anybody wrote there and how many messages
 *     the reader has not read; the newest activity is first; opening a group
 *     reads it, and the server keeps that across a reload.
 *
 * Text is typed key by key (CLAUDE.md: a one-character test asserts nothing
 * about a field that loses focus). Rows are found by their ids, never by
 * position, except where the ORDER is the claim.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { guestOf, memberOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

const person = (key: string) => `[data-testid="room-new-person"][data-person="${key}"]`;

test('the room opens on Create New Group: its type is kept, Quick add picks by role, search and Select All', async ({ page, context }) => {
  const org = await seedOrg('room-design-new');
  const mira = await memberOf(org, { name: 'Mira Sethi', persona: 'designer', role: 'designer' });
  const director = await guestOf(org, { name: 'Demo Director', persona: 'director', role: 'director' });
  const elsewhere = await withOwner(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title, created_by) values (${org.orgId}::uuid, 'Another production', ${org.userId}::uuid) returning id`;
    return p?.id ?? '';
  });
  const otherGuest = await guestOf({ ...org, projectId: elsewhere }, { name: 'Other Show Director', persona: 'director', role: 'director' });
  const workshop = await withOwner(async (sql) => {
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, kind, email, created_by)
      values (${org.orgId}::uuid, 'Needle Row', 'tailor', 'needle@row.e2e', ${org.userId}::uuid) returning id`;
    return v?.id ?? '';
  });

  await useSession(context, org);
  await page.goto('/discussion?view=groups');
  await pageReady(page);
  const form = page.getByTestId('room-new-form');
  await expect(form.getByRole('heading', { name: 'Create New Group' })).toBeVisible();
  await expect(page.getByTestId('room-no-groups')).toBeVisible();

  // The design's five types, Project / Scene chosen first.
  await expect(form.getByTestId('room-new-type')).toHaveText([/Project \/ Scene/, /Department/, /Star Cast/, /Costume Team/, /Other/]);
  await expect(form.locator('[data-testid="room-new-type"][data-kind="scene"]')).toHaveAttribute('aria-pressed', 'true');
  await form.locator('[data-testid="room-new-type"][data-kind="department"]').click();
  await expect(form.locator('[data-testid="room-new-type"][data-kind="department"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(form.locator('[data-testid="room-new-type"][data-kind="scene"]')).toHaveAttribute('aria-pressed', 'false');

  // Offered: this production's guest and the workshop. Not offered: another production's guest.
  await expect(page.locator(person(`user:${director.userId}`))).toBeVisible();
  await expect(page.locator(person(`vendor:${workshop}`))).toBeVisible();
  await expect(page.locator(person(`user:${otherGuest.userId}`))).toHaveCount(0);

  // Quick add by role.
  await page.getByTestId('room-quick-direction').click();
  await expect(page.locator(person(`user:${director.userId}`))).toBeChecked();
  await expect(page.locator(person(`user:${mira.userId}`))).not.toBeChecked();
  await page.getByTestId('room-quick-tailors').click();
  await expect(page.locator(person(`vendor:${workshop}`))).toBeChecked();
  await expect(page.getByTestId('room-create')).toHaveText('Create Group (3)');
  await page.getByTestId('room-quick-tailors').click();
  await expect(page.locator(person(`vendor:${workshop}`))).not.toBeChecked();

  // The search narrows the cards; Select All takes only those shown.
  const search = page.getByTestId('room-search-people');
  await search.pressSequentially('mira');
  await expect(search).toHaveValue('mira');
  await expect(page.getByTestId('room-new-person')).toHaveCount(1);
  await page.getByTestId('room-select-all').check();
  await expect(page.locator(person(`user:${mira.userId}`))).toBeChecked();
  await search.fill('');
  await expect(page.locator(person(`vendor:${workshop}`))).not.toBeChecked();
  await expect(page.getByTestId('room-create')).toHaveText('Create Group (3)');

  const name = page.getByTestId('room-new-name');
  await name.pressSequentially('Direction notes');
  await expect(name).toHaveValue('Direction notes');
  await page.getByTestId('room-create').click();

  const thread = page.getByTestId('room-thread');
  await expect(thread.getByTestId('room-member')).toHaveCount(3);
  const groupId = await thread.getAttribute('data-group') ?? '';
  expect(groupId).toMatch(/^[0-9a-f-]{36}$/);
  const row = page.locator(`[data-testid="room-group"][data-group="${groupId}"]`);
  await expect(row).toHaveAttribute('data-kind', 'department');
  await expect(row.getByTestId('room-group-active')).toHaveText('Active');
  const [kept] = await withOwner((sql) => sql<{ kind: string }[]>`select kind from discussion_groups where id = ${groupId}::uuid`);
  expect(kept?.kind).toBe('department');
});

test('each group says how long since its last message and how many are unread; opening it reads it', async ({ page, context }) => {
  const org = await seedOrg('room-design-unread');
  const asha = await memberOf(org, { name: 'Asha Rao', persona: 'designer', role: 'designer' });
  const { recent, older } = await withOwner(async (sql) => {
    const group = async (name: string, kind: string): Promise<string> => {
      const [g] = await sql<{ id: string }[]>`insert into discussion_groups (org_id, project_id, name, kind, created_by, created_at)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${kind}, ${org.userId}::uuid, now() - interval '5 days') returning id`;
      const id = g?.id ?? '';
      for (const [userId, who] of [[org.userId, 'Lead'], [asha.userId, 'Asha Rao']] as const) {
        await sql`insert into discussion_members (org_id, group_id, user_id, display_name, kind, created_by)
          values (${org.orgId}::uuid, ${id}::uuid, ${userId}::uuid, ${who}, 'costume', ${org.userId}::uuid)`;
      }
      return id;
    };
    const say = (groupId: string, body: string, ago: string) => sql`insert into discussion_messages (org_id, group_id, author_id, body, created_at)
      values (${org.orgId}::uuid, ${groupId}::uuid, ${asha.userId}::uuid, ${body}, now() - ${ago}::interval)`;
    const older = await group('Tailors', 'tailors');
    await say(older, 'Buttons arrive Friday.', '3 days');
    const recent = await group('Costume Team', 'costume');
    await say(recent, 'Swatches are in.', '25 minutes');
    await say(recent, 'The blue is darker than the board.', '20 minutes');
    return { recent, older };
  });

  await useSession(context, org);
  await page.goto('/discussion?view=groups');
  await pageReady(page);
  const rowOf = (id: string) => page.locator(`[data-testid="room-group"][data-group="${id}"]`);
  await expect(rowOf(recent).getByTestId('room-group-when')).toHaveText('20m ago');
  await expect(rowOf(recent).getByTestId('room-group-unread')).toHaveText('2 unread');
  await expect(rowOf(older).getByTestId('room-group-when')).toHaveText('3 days ago');
  await expect(rowOf(older).getByTestId('room-group-unread')).toHaveText('1 unread');
  // The newest activity first: here the order IS the claim, so it is read as an order.
  await expect(page.getByTestId('room-group')).toHaveCount(2);
  expect(await page.getByTestId('room-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-group')))).toEqual([recent, older]);

  // Opening a group reads it: Active while open, and no count once left.
  await rowOf(recent).click();
  await expect(page.getByTestId('room-message')).toHaveCount(2);
  await expect(rowOf(recent).getByTestId('room-group-active')).toBeVisible();
  await page.getByTestId('room-new').click();
  await expect(rowOf(recent).getByTestId('room-group-when')).toHaveText('20m ago');
  await expect(rowOf(recent).getByTestId('room-group-unread')).toHaveCount(0);
  // The server kept it: after a reload the opened group has nothing unread and the other still has its one.
  await page.reload();
  await pageReady(page);
  await expect(rowOf(older).getByTestId('room-group-unread')).toHaveText('1 unread');
  await expect(rowOf(recent).getByTestId('room-group-unread')).toHaveCount(0);

  // The groups' search.
  const search = page.getByTestId('room-search-groups');
  await search.pressSequentially('tail');
  await expect(search).toHaveValue('tail');
  await expect(page.getByTestId('room-group')).toHaveCount(1);
  await expect(rowOf(older)).toBeVisible();
});

test('a guest, who cannot make a group, is not shown Create New Group', async ({ page, context }) => {
  const org = await seedOrg('room-design-guest');
  const guest = await guestOf(org, { name: 'Guest Director', persona: 'director', role: 'director' });
  await useSession(context, guest);
  await page.goto('/discussion?view=groups');
  await pageReady(page);
  await expect(page.getByTestId('room-no-groups')).toBeVisible();
  await expect(page.getByTestId('room-new-form')).toHaveCount(0);
  await expect(page.getByTestId('room-new')).toHaveCount(0);
});
