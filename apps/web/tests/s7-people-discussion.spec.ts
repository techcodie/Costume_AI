/**
 * SIR'S 7 DECEMBER DISCUSSION ROOM (components/people/DiscussionStudio.tsx, 0177).
 *
 * What is asserted, each against the database rather than the screen that
 * wrote it:
 *   - the Community head's "N active now" is the count of this studio's people
 *     whose session was seen in the last five minutes, read from `sessions`;
 *   - a room is made with + (its name and its line kept), opened, and a
 *     message typed into it is stored under that room;
 *   - another member's message makes an unread badge whose number is the
 *     count of unread rows, and opening the room clears it — after a reload;
 *   - a query is asked, marked answered (its time kept) and found under the
 *     Answered filter;
 *   - the Open filter finds no room and says why;
 *   - the Global forum: a discussion started in India is stored with its
 *     country and shown by its id; a reply lands under it;
 *   - viewing as a guest locks the team rooms and offers sign-in, not posting.
 *
 * Text is typed key by key; rows are found by their ids.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { addMember, withOwner } from './moodboard-helpers';

const open = async (page: import('@playwright/test').Page): Promise<void> => {
  await page.goto('/discussion');
  await pageReady(page);
  await expect(page.locator('[data-testid="s7-discussion"][data-hydrated="true"]')).toBeVisible();
};

test('the head counts who is active now from the sessions, not from the page', async ({ page, context }) => {
  const org = await seedOrg('s7-room-active');
  await useSession(context, org);
  await open(page);
  const chip = page.getByTestId('s7-active-now');
  await expect(chip).toHaveText(/^\d+ active now$/);
  const expected = await withOwner(async (sql) => (await sql<{ n: number }[]>`
    select count(distinct s.user_id)::int as n from sessions s join memberships m on m.user_id = s.user_id and m.org_id = ${org.orgId}::uuid
    where s.revoked_at is null and s.expires_at > now() and s.last_seen_at >= now() - interval '5 minutes'`)[0]?.n ?? -1);
  expect(expected, 'the person viewing has a live session').toBeGreaterThanOrEqual(1);
  await expect(chip).toHaveText(`${expected} active now`);
});

test('a room is made, opened and written in; another member\'s message is unread until it is opened', async ({ page, context }) => {
  const org = await seedOrg('s7-room-chat');
  const other = await addMember(org, 'designer', 'Vesna Petrovic');
  await useSession(context, org);
  await open(page);

  await page.getByTestId('s7-room-new').click();
  const dialog = page.getByTestId('s7-room-create');
  await dialog.getByTestId('s7-room-name').pressSequentially('Fittings and alterations');
  await dialog.getByTestId('s7-room-about').pressSequentially('Fitting slots and alteration rounds');
  await dialog.getByTestId('s7-room-create-ok').click();
  await expect(dialog).toHaveCount(0);
  const [room] = await withOwner((sql) => sql<{ id: string; description: string | null }[]>`
    select id, description from discussion_groups where org_id = ${org.orgId}::uuid and name = 'Fittings and alterations'`);
  expect(room?.description).toBe('Fitting slots and alteration rounds');
  const id = room?.id ?? '';
  await expect(page.locator(`[data-testid="s7-room-open"][data-room="${id}"]`)).toBeVisible();

  await page.getByTestId('s7-message').pressSequentially('Fittings start at eleven today.');
  await page.getByTestId('s7-send').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ body: string }[]>`
    select body from discussion_messages where group_id = ${id}::uuid order by created_at desc limit 1`)[0]?.body)).toBe('Fittings start at eleven today.');
  const [mine] = await withOwner((sql) => sql<{ id: string }[]>`select id from discussion_messages where group_id = ${id}::uuid`);
  await expect(page.locator(`[data-testid="s7-message-row"][data-message="${mine?.id ?? ''}"]`)).toContainText('Fittings start at eleven today.');

  // Another member writes twice: two unread rows, and the badge says so.
  await withOwner(async (sql) => {
    await sql`insert into discussion_members (org_id, group_id, user_id, display_name, kind, created_by)
              values (${org.orgId}, ${id}::uuid, ${other.userId}::uuid, 'Vesna Petrovic', 'costume', ${org.userId}::uuid)`;
    for (const body of ['The steamer is on level two.', 'Cuffs for look fourteen are pinned.']) {
      await sql`insert into discussion_messages (org_id, group_id, author_id, body) values (${org.orgId}, ${id}::uuid, ${other.userId}::uuid, ${body})`;
    }
  });
  // Asked for a room that does not exist, the page opens none — so nothing reads the room before its badge is checked.
  await page.goto('/discussion?group=00000000-0000-4000-8000-000000000000');
  await expect(page.locator('[data-testid="s7-discussion"][data-hydrated="true"]')).toBeVisible();
  const row = page.locator(`[data-testid="s7-room"][data-room="${id}"]`);
  const unread = await withOwner(async (sql) => (await sql<{ n: number }[]>`
    select count(*)::int as n from discussion_messages m where m.group_id = ${id}::uuid and m.author_id <> ${org.userId}::uuid
      and m.created_at > coalesce((select read_at from discussion_reads r where r.group_id = ${id}::uuid and r.user_id = ${org.userId}::uuid), '-infinity')`)[0]?.n ?? -1);
  expect(unread).toBe(2);
  await expect(row.getByTestId('s7-room-unread')).toHaveText(String(unread));
  // Every word the toast shows from here on, however briefly.
  await page.evaluate(() => {
    const w = window as unknown as { toastsSeen: string[] };
    w.toastsSeen = [];
    const t = document.querySelector('[data-testid="toast"]');
    if (t !== null) new MutationObserver(() => { const s = (t.textContent ?? '').trim(); if (s !== '') w.toastsSeen.push(s); }).observe(t, { childList: true, subtree: true, characterData: true });
  });
  await row.click();
  await expect(page.locator(`[data-testid="s7-room-open"][data-room="${id}"][data-hydrated="true"]`)).toBeVisible();
  await expect(row).toHaveAttribute('data-unread', '0');
  // Opening a room marks it read; nobody saved anything, so nothing says "Saved". The toast fires before the read's
  // answer reaches the room, so by the badge clearing it would already have been seen.
  expect(await page.evaluate(() => (window as unknown as { toastsSeen: string[] }).toastsSeen)).toEqual([]);
  await page.reload();
  await expect(page.locator(`[data-testid="s7-room"][data-room="${id}"]`)).toHaveAttribute('data-unread', '0');
});

test('a query is asked, answered with its time, and found under Answered; the Open filter says why it is empty', async ({ page, context }) => {
  const org = await seedOrg('s7-room-query');
  const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into discussion_groups (org_id, project_id, name, created_by) values (${org.orgId}, ${org.projectId}::uuid, 'Fabric sourcing', ${org.userId}::uuid) returning id`)[0]?.id ?? '');
  await withOwner((sql) => sql`insert into discussion_members (org_id, group_id, user_id, display_name, kind, created_by)
    values (${org.orgId}, ${id}::uuid, ${org.userId}::uuid, 'Me', 'you', ${org.userId}::uuid)`);
  await useSession(context, org);
  await page.goto(`/discussion?group=${id}`);
  await expect(page.locator(`[data-testid="s7-room-open"][data-room="${id}"][data-hydrated="true"]`)).toBeVisible();

  await page.locator('[data-testid="s7-room-tab"][data-tab="q"]').click();
  await page.getByTestId('s7-query-ask').click();
  await page.getByTestId('s7-query-title').pressSequentially('Where do we find zari in small lots?');
  await page.getByTestId('s7-query-body').pressSequentially('Two weeks of lead time is fine.');
  await page.getByTestId('s7-query-imp').check();
  await page.getByTestId('s7-query-post').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ id: string }[]>`select id from discussion_queries where group_id = ${id}::uuid`)[0]?.id ?? '')).not.toBe('');
  const [query] = await withOwner((sql) => sql<{ id: string; important: boolean }[]>`select id, important from discussion_queries where group_id = ${id}::uuid`);
  expect(query?.important).toBe(true);
  const card = page.locator(`[data-testid="s7-query"][data-query="${query?.id ?? ''}"]`);
  await expect(card).toHaveAttribute('data-state', 'open');
  await expect(page.getByTestId('s7-room-open-queries')).toHaveText('1');

  await card.click();
  await page.getByTestId('s7-query-answered').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ answered: boolean }[]>`
    select state = 'answered' and answered_at is not null as answered from discussion_queries where id = ${query?.id ?? ''}::uuid`)[0]?.answered)).toBe(true);
  await page.getByTestId('s7-query-back').click();
  await page.locator('[data-testid="s7-query-filter"][data-filter="answered"]').click();
  await expect(page.locator(`[data-testid="s7-query"][data-query="${query?.id ?? ''}"]`)).toHaveAttribute('data-state', 'answered');
  await page.locator('[data-testid="s7-query-filter"][data-filter="open"]').click();
  await expect(page.getByTestId('s7-queries-none')).toBeVisible();

  await page.locator('[data-testid="s7-room-filter"][data-filter="open"]').click();
  await expect(page.getByTestId('s7-room-none')).toContainText('the Global forum is open to everyone');
  await expect(page.getByTestId('s7-room')).toHaveCount(0);
});

test('the Global forum: a discussion in India is stored with its country, and a reply lands under it', async ({ page, context }) => {
  const org = await seedOrg('s7-forum');
  await useSession(context, org);
  await open(page);
  await page.locator('[data-testid="s7-mode"][data-mode="global"]').click();
  await expect(page.locator('[data-testid="s7-forum"][data-hydrated="true"]')).toBeVisible();
  await page.locator('[data-testid="s7-forum-country"][data-country="IN"]').click();
  await page.getByTestId('s7-forum-start').click();
  const title = `Natural dyes under stage lights ${org.orgId.slice(0, 8)}`;
  await page.getByTestId('s7-forum-title').pressSequentially(title);
  await page.getByTestId('s7-forum-body').pressSequentially('Madder faded after two shows.');
  await page.getByTestId('s7-forum-post').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ country: string }[]>`select country from forum_posts where title = ${title}`)[0]?.country)).toBe('IN');
  const [post] = await withOwner((sql) => sql<{ id: string }[]>`select id from forum_posts where title = ${title}`);
  const row = page.locator(`[data-testid="s7-forum-post-row"][data-post="${post?.id ?? ''}"]`);
  await expect(row).toContainText(title);
  await page.getByTestId('s7-forum-reply').pressSequentially('Try a fixative after the mordant.');
  await page.getByTestId('s7-forum-reply-send').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from forum_replies where post_id = ${post?.id ?? ''}::uuid`)[0]?.n)).toBe(1);
  await expect(row.locator('[data-reply]')).toHaveCount(1);
});

test('viewing as a guest locks the team rooms and offers sign-in instead of posting', async ({ page, context }) => {
  const org = await seedOrg('s7-guest-view');
  await useSession(context, org);
  await open(page);
  await page.locator('[data-testid="s7-view-as"][data-as="guest"]').click();
  await expect(page.locator('[data-testid="s7-forum"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('s7-forum-signin')).toBeVisible();
  await expect(page.getByTestId('s7-forum-start')).toHaveCount(0);
  await page.locator('[data-testid="s7-mode"][data-mode="team"]').click();
  await expect(page.getByTestId('s7-room-locked')).toBeVisible();
  await page.locator('[data-testid="s7-view-as"][data-as="me"]').click();
  await expect(page.getByTestId('s7-rooms')).toBeVisible();
});

test('a person sets their own status in the head: Busy is stored on them, survives a reload, and Available clears it', async ({ page, context }) => {
  const org = await seedOrg('s7-room-status');
  await useSession(context, org);
  await open(page);
  const pick = page.getByTestId('s7-my-status');
  await expect(pick).toHaveValue('available');
  const stored = async (): Promise<string | null | undefined> =>
    withOwner(async (sql) => (await sql<{ presence: string | null }[]>`select presence from users where id = ${org.userId}::uuid`)[0]?.presence);
  expect(await stored()).toBeNull();

  const [set] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/people/presence')),
    pick.selectOption('busy'),
  ]);
  expect(set.status()).toBe(200);
  expect(await stored()).toBe('busy');
  await open(page);
  await expect(page.getByTestId('s7-my-status')).toHaveValue('busy');
  // Marked Busy, this person is not counted Active now.
  await expect(page.getByTestId('s7-active-now')).toHaveText('0 active now');

  const [back] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/people/presence')),
    page.getByTestId('s7-my-status').selectOption('available'),
  ]);
  expect(back.status()).toBe(200);
  expect(await stored()).toBeNull();
});
