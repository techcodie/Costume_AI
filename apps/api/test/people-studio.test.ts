/**
 * SIR'S 7 DECEMBER PEOPLE PAGES (0177).
 *
 * Two studios (A and B) and a viewer and a guest in A. Pinned here:
 *   - the room: a line saying what it is for; the list's last-message
 *     preview, open queries and mute; a mood board and a document in the
 *     chat; a muted member is told nothing; queries are asked, replied to,
 *     liked once per person, answered (with its time) and reopened; a viewer
 *     only reads; a guest shares no board;
 *   - "active now" counts this studio's people whose session was seen in the
 *     last five minutes — not an older session, not another studio's person;
 *   - the Global forum: A's discussion is read by B; B cannot write the table
 *     directly; a reply and a like cross studios; like counts say how many and
 *     never who; a viewer is refused by the function's own sentence; online
 *     per country comes from a person's place and session;
 *   - the tailor directory: a rating is the average of the studio's reviews
 *     and says how many; orders count purchase orders; "online" is a workshop
 *     desk's account seen in the last five minutes;
 *   - crew requirements: posted and published with their fields and pictures;
 *     a WhatsApp number is kept only with its country code; B saves one and
 *     applies; A sees the applicant count; a freelancer's identity check is a
 *     yes or no.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORGS = { a: 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', b: 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7' };

let app: FastifyInstance;
let owner: postgres.Sql;
let asApp: postgres.Sql;
const users: Record<string, { id: string; org: string }> = {};
let project = '';
let board = '';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const call = (who: string, method: Method, url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who]?.id ?? '' })}`, 'x-org-id': users[who]?.org ?? '' },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const inOrg = <T>(org: string, run: (tx: postgres.TransactionSql) => Promise<T>) => asApp.begin(async (tx) => {
  await tx`select set_config('app.current_org', ${org}, true)`;
  return run(tx);
}) as Promise<T>;
let shaN = 0;
const sha = (): string => (shaN += 1).toString(16).padStart(64, 'a');
/** A session row last seen `minutesAgo` minutes ago: what the API writes on every signed-in request. */
const seen = async (who: string, minutesAgo: number): Promise<void> => {
  const u = users[who];
  if (u === undefined) throw new Error(`no user ${who}`);
  await owner`insert into sessions (user_id, org_id, secret_hash, expires_at, last_seen_at)
    values (${u.id}::uuid, ${u.org}::uuid, ${sha()}, now() + interval '1 day', now() - make_interval(mins => ${minutesAgo}::int))`;
};
const file = async (org: string, by: string, kind: 'picture' | 'document', name: string): Promise<string> => {
  const s = sha();
  return one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${org}, ${kind}, ${`orgs/${org}/org/${s}`}, ${s}, 10, ${kind === 'picture' ? 'image/png' : 'application/pdf'}, ${name}, ${users[by]?.id ?? ''}::uuid) returning id`);
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  asApp = postgres(APP_URL, { max: 1, onnotice: () => {} });
  for (const [k, id] of Object.entries(ORGS)) await owner`insert into orgs (id, org_id, name) values (${id}, ${id}, ${`Studio ${k.toUpperCase()}`})`;
  for (const [who, org, role, country] of [
    ['a', ORGS.a, 'owner', 'India'], ['a2', ORGS.a, 'designer', 'India'], ['viewer', ORGS.a, 'viewer', null], ['guest', ORGS.a, 'guest', null],
    ['b', ORGS.b, 'owner', 'France'],
  ] as const) {
    const id = await one(owner<{ id: string }[]>`insert into users (email, display_name, country, city) values (${`${who}@people.test`}, ${`Person ${who}`}, ${country}, ${country === 'India' ? 'Mumbai' : null}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${id}::uuid, ${role})`;
    users[who] = { id, org };
  }
  project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORGS.a}, 'The Winter Palace') returning id`);
  await owner`insert into project_members (org_id, project_id, user_id, role) values (${ORGS.a}, ${project}::uuid, ${users['guest']?.id ?? ''}::uuid, 'crew')`;
  const character = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORGS.a}, ${project}, 'VESNA', 'VESNA') returning id`);
  board = await one(owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORGS.a}, ${project}, 'character', ${character}, 'Haveli at dusk', ${users['a']?.id ?? ''}) returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await asApp.end();
  await owner.end();
});

describe('the room as a chat', () => {
  let group = '';
  interface Listed { id: string; description: string | null; lastMessage: { authorId: string; body: string; kind: string } | null; openQueries: number; muted: boolean; unread: number }
  const listed = async (who: string): Promise<Listed | undefined> =>
    ((await call(who, 'GET', `/v1/discussion/projects/${project}`)).json().groups as Listed[]).find((g) => g.id === group);

  it('a room says what it is for, and the line can be changed and cleared', async () => {
    const r = await call('a', 'POST', `/v1/discussion/projects/${project}/groups`, {
      name: 'Studio huddle', description: 'Daily chat for the studio team.',
      members: [{ userId: users['a2']?.id, displayName: 'Person a2', kind: 'costume' }, { userId: users['guest']?.id, displayName: 'Person guest', kind: 'cast' }],
    });
    expect(r.statusCode, r.body).toBe(201);
    group = r.json().id as string;
    expect((await listed('a'))?.description).toBe('Daily chat for the studio team.');
    expect((await call('a', 'PATCH', `/v1/discussion/groups/${group}`, { description: 'Fittings and lunch.' })).statusCode).toBe(200);
    expect((await listed('a'))?.description).toBe('Fittings and lunch.');
    const long = await call('a', 'POST', `/v1/discussion/projects/${project}/groups`, { name: 'Long', description: 'x'.repeat(201) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toBe('Say what the room is for in 200 characters or fewer.');
    expect((await call('a', 'PATCH', `/v1/discussion/groups/${group}`, { description: '' })).statusCode).toBe(200);
    expect((await listed('a'))?.description).toBeNull();
  });

  it('the list shows the newest message as a preview, and the production\'s boards to share', async () => {
    await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { body: 'Fittings start at eleven.' });
    const answer = (await call('a2', 'GET', `/v1/discussion/projects/${project}`)).json() as { groups: Listed[]; boards: { id: string; title: string }[] };
    const g = answer.groups.find((x) => x.id === group);
    expect(g?.lastMessage).toEqual({ authorId: users['a']?.id, author: 'Person a', body: 'Fittings start at eleven.', kind: 'text' });
    expect(g?.unread).toBe(1);
    expect(answer.boards).toEqual([{ id: board, title: 'Haveli at dusk' }]);
  });

  it('a mood board and a document go into the chat; a guest shares no board', async () => {
    const m = await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { moodboardId: board });
    expect(m.statusCode, m.body).toBe(201);
    const doc = await file(ORGS.a, 'a', 'document', 'Fitting notes.pdf');
    expect((await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { fileId: doc })).statusCode).toBe(201);
    const page = (await call('a2', 'GET', `/v1/discussion/groups/${group}/messages`)).json().messages as { id: string; moodboard: unknown; fileKind: string | null; fileName: string | null; authorCity: string | null }[];
    expect(page[0]).toMatchObject({ fileKind: 'document', fileName: 'Fitting notes.pdf', authorCity: 'Mumbai' });
    expect(page.find((x) => x.id === m.json().id)?.moodboard).toEqual({ id: board, title: 'Haveli at dusk' });
    expect((await listed('a2'))?.lastMessage?.kind).toBe('document');
    const g = await call('guest', 'POST', `/v1/discussion/groups/${group}/messages`, { moodboardId: board });
    expect(g.statusCode).toBe(400);
    expect(g.json().error).toBe('Only the studio’s team shares its mood boards.');
    const other = await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { moodboardId: '00000000-0000-4000-8000-000000000000' });
    expect(other.json().error).toBe('That mood board is not one of this production’s.');
  });

  it('a board deleted after it was shared keeps its title and loses its id', async () => {
    const character = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORGS.a}, ${project}, 'DRAGUTIN MILOSAVLJEVIC', 'DRAGUTIN MILOSAVLJEVIC') returning id`);
    const gone = await one(owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORGS.a}, ${project}, 'character', ${character}, 'Station looks', ${users['a']?.id ?? ''}) returning id`);
    const m = (await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { moodboardId: gone })).json().id as string;
    await owner`delete from moodboards where id = ${gone}::uuid`;
    const page = (await call('a', 'GET', `/v1/discussion/groups/${group}/messages`)).json().messages as { id: string; moodboard: unknown }[];
    expect(page.find((x) => x.id === m)?.moodboard).toEqual({ id: null, title: 'Station looks' });
  });

  it('a muted member is told nothing about the room, and unmuting brings it back', async () => {
    const bell = async (): Promise<number> => (await owner<{ n: number }[]>`select count(*)::int as n from notifications where user_id = ${users['a2']?.id ?? ''}::uuid`)[0]?.n ?? -1;
    expect((await call('a2', 'PUT', `/v1/discussion/groups/${group}/mute`)).json()).toEqual({ muted: true });
    expect((await listed('a2'))?.muted).toBe(true);
    const before = await bell();
    await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { body: 'Lunch order closes at one.' });
    expect(await bell()).toBe(before);
    expect((await call('a2', 'DELETE', `/v1/discussion/groups/${group}/mute`)).json()).toEqual({ muted: false });
    await call('a', 'POST', `/v1/discussion/groups/${group}/messages`, { body: 'Steamer is free now.' });
    expect(await bell()).toBe(before + 1);
  });

  it('a query is asked, replied to, liked once per person, answered with its time, and reopened', async () => {
    const r = await call('a2', 'POST', `/v1/discussion/groups/${group}/queries`, { title: 'Who has the cuff notes for look 14?', body: 'The tailor needs them by evening.', important: true, moodboardId: board });
    expect(r.statusCode, r.body).toBe(201);
    const q = r.json().id as string;
    expect((await listed('a'))?.openQueries).toBe(1);
    expect((await call('a', 'POST', `/v1/discussion/queries/${q}/replies`, { body: 'On the rail by the window.' })).statusCode).toBe(201);
    expect((await call('a', 'PUT', `/v1/discussion/queries/${q}/like`)).json()).toEqual({ likes: 1, liked: true });
    expect((await call('a', 'PUT', `/v1/discussion/queries/${q}/like`)).json()).toEqual({ likes: 1, liked: true });
    expect((await call('a2', 'PUT', `/v1/discussion/queries/${q}/like`)).json()).toEqual({ likes: 2, liked: true });
    expect((await call('a', 'PATCH', `/v1/discussion/queries/${q}`, { state: 'answered' })).json()).toMatchObject({ state: 'answered', important: true });
    const [row] = await owner<{ answered_at: Date | null }[]>`select answered_at from discussion_queries where id = ${q}::uuid`;
    expect(row?.answered_at).toBeInstanceOf(Date);
    expect((await listed('a'))?.openQueries).toBe(0);
    const list = (await call('a', 'GET', `/v1/discussion/groups/${group}/queries`)).json().queries as { id: string; state: string; likes: number; liked: boolean; replies: { body: string }[]; moodboard: unknown }[];
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: q, state: 'answered', likes: 2, liked: true, moodboard: { id: board, title: 'Haveli at dusk' } });
    expect(list[0]?.replies.map((x) => x.body)).toEqual(['On the rail by the window.']);
    await call('a', 'PATCH', `/v1/discussion/queries/${q}`, { state: 'open', important: false });
    const [again] = await owner<{ state: string; important: boolean; answered_at: Date | null }[]>`select state, important, answered_at from discussion_queries where id = ${q}::uuid`;
    expect(again).toEqual({ state: 'open', important: false, answered_at: null });
    expect((await call('a', 'DELETE', `/v1/discussion/queries/${q}/like`)).json()).toEqual({ likes: 1, liked: false });
  });

  it('a viewer reads the queries and asks none; a bad title is refused by its sentence', async () => {
    const v = await call('viewer', 'POST', `/v1/discussion/groups/${group}/queries`, { title: 'Can I?' });
    expect(v.statusCode).toBe(403);
    expect(v.json().error).toBe('A viewer reads the room.');
    expect((await call('viewer', 'GET', `/v1/discussion/groups/${group}/queries`)).statusCode).toBe(200);
    const blank = await call('a', 'POST', `/v1/discussion/groups/${group}/queries`, { title: '  ' });
    expect(blank.json().error).toBe('Your question, in one line (200 characters or fewer).');
  });

  it('another studio cannot reach the room or its queries', async () => {
    expect((await call('b', 'GET', `/v1/discussion/groups/${group}/queries`)).statusCode).toBe(404);
    expect((await call('b', 'PUT', `/v1/discussion/groups/${group}/mute`)).statusCode).toBe(404);
  });
});

describe('active now', () => {
  it('counts this studio\'s people seen in the last five minutes, and nobody else', async () => {
    await seen('a', 1);
    await seen('a2', 30);
    await seen('b', 0);
    const r = (await call('a', 'GET', '/v1/people/active')).json() as { activeNow: number; userIds: string[]; minutes: number; designers: number };
    // Nobody has set Busy or Away (0199), so nobody is marked, and this person is Available.
    expect(r).toEqual({ minutes: 5, activeNow: 1, userIds: [users['a']?.id], designers: 0, busy: [], away: [], me: 'available' });
    const theirs = (await call('b', 'GET', '/v1/people/active')).json() as { userIds: string[] };
    expect(theirs.userIds).toEqual([users['b']?.id]);
  });
});

describe('Busy and Away (0199)', () => {
  it('a person sets their own status; the studio reads it in place of Active now, and back to Available clears it', async () => {
    const before = (await call('a', 'GET', '/v1/people/active')).json() as { userIds: string[]; busy: string[]; away: string[]; me: string };
    expect(before.me).toBe('available');
    expect(before.busy).toEqual([]);
    expect((await call('a2', 'PUT', '/v1/people/presence', { presence: 'busy' })).json()).toEqual({ presence: 'busy' });
    expect((await call('a', 'PUT', '/v1/people/presence', { presence: 'away' })).statusCode).toBe(200);
    const read = (await call('a', 'GET', '/v1/people/active')).json() as { userIds: string[]; busy: string[]; away: string[]; me: string; activeNow: number };
    expect([read.busy, read.away, read.me]).toEqual([[users['a2']?.id], [users['a']?.id], 'away']);
    // Someone marked Busy or Away is never also counted Active now.
    expect(read.userIds.filter((id) => id === users['a']?.id || id === users['a2']?.id)).toEqual([]);
    expect(read.activeNow).toBe(read.userIds.length);
    // Another studio does not read this studio's people.
    const other = (await call('b', 'GET', '/v1/people/active')).json() as { busy: string[]; away: string[] };
    expect([other.busy, other.away]).toEqual([[], []]);
    expect((await call('a', 'PUT', '/v1/people/presence', { presence: 'offline' })).json()).toEqual({ error: 'Choose Available, Busy or Away.' });
    expect((await call('a', 'PUT', '/v1/people/presence', { presence: 'busy', who: 'a2' })).statusCode).toBe(400);
    for (const who of ['a', 'a2']) expect((await call(who, 'PUT', '/v1/people/presence', { presence: 'available' })).statusCode).toBe(200);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from users where presence is not null`;
    expect(n).toBe(0);
  });
});

describe('the Global forum', () => {
  let post = '';

  it('A starts a discussion in India and B, another studio, reads it', async () => {
    const r = await call('a', 'POST', '/v1/forum/posts', { country: 'IN', title: 'Where do you source zari in small lots?', body: 'Two weeks of lead time is fine.' });
    expect(r.statusCode, r.body).toBe(201);
    post = r.json().id as string;
    const read = (await call('b', 'GET', '/v1/forum?country=IN')).json() as { posts: { id: string; author: string; mine: boolean; likes: number }[]; countries: { code: string; discussions: number }[] };
    expect(read.posts.map((p) => p.id)).toEqual([post]);
    expect(read.posts[0]).toMatchObject({ author: 'Person a', mine: false, likes: 0 });
    expect(read.countries.find((c) => c.code === 'IN')?.discussions).toBe(1);
    expect(read.countries.find((c) => c.code === 'FR')?.discussions).toBe(0);
  });

  it('nobody writes the table directly: B\'s INSERT is refused by the database', async () => {
    const direct = await inOrg(ORGS.b, (tx) => tx`insert into forum_posts (country, poster_org_id, author_user_id, author_name, title)
      values ('IN', ${ORGS.b}, ${users['b']?.id ?? ''}::uuid, 'Forged', 'Forged')`).catch((e: { code?: string }) => e.code);
    expect(direct).toBe('42501');
    const update = await inOrg(ORGS.b, (tx) => tx`update forum_posts set title = 'Mine now' where id = ${post}::uuid`).catch((e: { code?: string }) => e.code);
    expect(update).toBe('42501');
  });

  it('B replies and likes; the count says how many and never who', async () => {
    expect((await call('b', 'POST', `/v1/forum/posts/${post}/replies`, { body: 'Try the weavers in Surat directly.' })).statusCode).toBe(201);
    expect((await call('b', 'PUT', `/v1/forum/posts/${post}/like`)).json()).toEqual({ likes: 1, liked: true });
    expect((await call('a2', 'PUT', `/v1/forum/posts/${post}/like`)).json()).toEqual({ likes: 2, liked: true });
    const read = (await call('a', 'GET', '/v1/forum?country=IN')).json() as { posts: { likes: number; liked: boolean; replies: { author: string; body: string }[] }[] };
    expect(read.posts[0]).toMatchObject({ likes: 2, liked: false });
    expect(read.posts[0]?.replies).toMatchObject([{ author: 'Person b', body: 'Try the weavers in Surat directly.' }]);
    // A's studio reads only its own likes; B's like is a count, not a row A can see.
    expect(await inOrg(ORGS.a, (tx) => tx`select user_id from forum_likes`)).toEqual([{ user_id: users['a2']?.id }]);
  });

  it('a viewer reads and is refused a post by the function\'s own sentence; a country off the list is refused', async () => {
    expect((await call('viewer', 'GET', '/v1/forum?country=IN')).json().canPost).toBe(false);
    const v = await call('viewer', 'POST', '/v1/forum/posts', { country: 'IN', title: 'Hello there' });
    expect(v.statusCode).toBe(403);
    expect(v.json().error).toBe('Guests and viewers read the forum; members of a studio post.');
    const bad = await call('a', 'POST', '/v1/forum/posts', { country: 'XX', title: 'Elsewhere' });
    expect(bad.json().error).toBe('Choose one of the forum’s countries.');
  });

  it('online per country is people whose place names it and whose session was seen in the last five minutes', async () => {
    // From "active now" above: a (India) at 1 minute, a2 (India) at 30, b (France) at 0.
    const read = (await call('b', 'GET', '/v1/forum?country=FR')).json() as { countries: { code: string; online: number }[]; posts: unknown[] };
    expect(read.countries.find((c) => c.code === 'IN')?.online).toBe(1);
    expect(read.countries.find((c) => c.code === 'FR')?.online).toBe(1);
    expect(read.countries.find((c) => c.code === 'JP')?.online).toBe(0);
    expect(read.posts).toEqual([]);
  });

  it('the CMS hides a reply and a post, each with its reason, and puts them back; a studio cannot', async () => {
    const id = await one(owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values ('cms@people.test', 'Console admin', true) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORGS.b}, ${id}::uuid, 'designer')`;
    users['cms'] = { id, org: ORGS.b };
    interface Item { kind: string; id: string; postId: string; title: string; body: string | null; author: string; studio: string; hidden: boolean }
    const items = async (): Promise<Item[]> => ((await call('cms', 'GET', '/v1/admin/forum')).json() as { items: Item[] }).items;
    const before = await items();
    const p = before.find((i) => i.kind === 'forum_post' && i.id === post);
    const reply = before.find((i) => i.kind === 'forum_reply' && i.postId === post);
    expect(p).toMatchObject({ title: 'Where do you source zari in small lots?', author: 'Person a', studio: 'Studio A', hidden: false });
    expect(reply).toMatchObject({ body: 'Try the weavers in Surat directly.', author: 'Person b', studio: 'Studio B', hidden: false });
    const replyId = reply?.id ?? '';

    // A studio member is not the console, and cannot hide anything.
    expect((await call('a', 'GET', '/v1/admin/forum')).statusCode).toBe(403);
    expect((await call('a', 'POST', '/v1/admin/moderation/hide', { kind: 'forum_reply', id: replyId, reason: 'Off topic' })).statusCode).toBe(403);
    expect((await call('cms', 'POST', '/v1/admin/moderation/hide', { kind: 'forum_reply', id: replyId })).statusCode).toBe(400);

    const forum = async (): Promise<[string, number][]> =>
      ((await call('b', 'GET', '/v1/forum?country=IN')).json() as { posts: { id: string; replies: unknown[] }[] }).posts.map((x) => [x.id, x.replies.length]);
    expect(await forum()).toEqual([[post, 1]]);
    expect((await call('cms', 'POST', '/v1/admin/moderation/hide', { kind: 'forum_reply', id: replyId, reason: 'Off topic' })).statusCode).toBe(200);
    expect(await forum()).toEqual([[post, 0]]);
    const twice = await call('cms', 'POST', '/v1/admin/moderation/hide', { kind: 'forum_reply', id: replyId, reason: 'Again' });
    expect([twice.statusCode, twice.json()]).toEqual([404, { error: 'There is nothing published there to hide.' }]);
    expect((await call('cms', 'POST', '/v1/admin/moderation/hide', { kind: 'forum_post', id: post, reason: 'Spam' })).statusCode).toBe(200);
    expect(await forum()).toEqual([]);
    // The console still reads both, marked hidden.
    expect((await items()).filter((i) => i.id === post || i.id === replyId).map((i) => [i.kind, i.hidden])).toEqual([['forum_reply', true], ['forum_post', true]]);

    expect((await call('cms', 'POST', '/v1/admin/forum/show', { kind: 'forum_post', id: post, reason: 'Reported in error' })).statusCode).toBe(200);
    expect((await call('cms', 'POST', '/v1/admin/forum/show', { kind: 'forum_reply', id: replyId, reason: 'Reported in error' })).statusCode).toBe(200);
    expect(await forum()).toEqual([[post, 1]]);
    const again = await call('cms', 'POST', '/v1/admin/forum/show', { kind: 'forum_reply', id: replyId, reason: 'Once more' });
    expect([again.statusCode, again.json()]).toEqual([404, { error: 'That is not hidden.' }]);
    expect((await call('cms', 'POST', '/v1/admin/forum/show', { kind: 'lead', id: post, reason: 'Wrong kind' })).statusCode).toBe(400);

    const audit = await owner<{ action: string; reason: string }[]>`
      select action, reason from admin_audit where target_id in (${post}, ${replyId}) order by created_at, action`;
    expect(audit).toEqual([
      { action: 'forum_reply.hide', reason: 'Off topic' }, { action: 'forum_post.hide', reason: 'Spam' },
      { action: 'forum_post.show', reason: 'Reported in error' }, { action: 'forum_reply.show', reason: 'Reported in error' },
    ]);
  });
});

describe('the tailor directory', () => {
  let workshop = '';
  let quiet = '';

  beforeAll(async () => {
    const by = users['a']?.id ?? '';
    workshop = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, city, speciality, created_by) values (${ORGS.a}, 'Lakshmi Embroidery Works', 'tailor', 'Chennai', 'Zari and zardozi embroidery', ${by}) returning id`);
    quiet = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, city, created_by) values (${ORGS.a}, 'Ansh Tailoring', 'tailor', 'Jodhpur', ${by}) returning id`);
    await owner`insert into vendors (org_id, name, kind, created_by) values (${ORGS.a}, 'Fabric House', 'fabric', ${by})`;
    await owner`insert into reviews (org_id, vendor_id, rating, created_by) values (${ORGS.a}, ${workshop}, 5, ${by}), (${ORGS.a}, ${workshop}, 4, ${users['a2']?.id ?? ''})`;
    for (const title of ['Gold bustier', 'Sequin blazer']) {
      await owner`insert into purchase_orders (org_id, project_id, vendor_id, title, currency, status, ordered_on, created_by) values (${ORGS.a}, ${project}, ${workshop}, ${title}, 'INR', 'draft', current_date, ${by})`;
    }
    // The workshop's own account claimed a desk, and was seen a minute ago.
    const tailor = await one(owner<{ id: string }[]>`insert into users (email, display_name, persona) values ('desk@people.test', 'Desk', 'tailor') returning id`);
    users['desk'] = { id: tailor, org: ORGS.a };
    const linkId = await one(owner<{ id: string }[]>`insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${ORGS.a}, ${workshop}, ${sha()}, 'Desk', ${by}) returning id`);
    await owner`insert into workshop_desk_claims (org_id, link_id, user_id) values (${ORGS.a}, ${linkId}::uuid, ${tailor}::uuid)`;
    await seen('desk', 1);
  });

  it('lists only tailoring workshops, with a rating from reviews, orders from purchase orders, and online from a desk seen now', async () => {
    const r = (await call('a', 'GET', '/v1/tailor-directory')).json() as { workshops: { id: string; name: string; city: string | null; speciality: string | null; rating: number | null; reviews: number; orders: number; online: boolean }[] };
    expect(r.workshops.map((w) => w.id)).toEqual([quiet, workshop]);
    expect(r.workshops.find((w) => w.id === workshop)).toMatchObject({ city: 'Chennai', speciality: 'Zari and zardozi embroidery', rating: 4.5, reviews: 2, orders: 2, online: true });
    expect(r.workshops.find((w) => w.id === quiet)).toMatchObject({ rating: null, reviews: 0, orders: 0, online: false });
    expect((await call('b', 'GET', '/v1/tailor-directory')).json().workshops).toEqual([]);
  });

  it('the activity lists what was sent and the orders placed, by workshop', async () => {
    await owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by) values (${ORGS.a}, ${project}, ${workshop}, 'pattern', 'Bodice pattern', 'new', ${users['a']?.id ?? ''})`;
    const r = (await call('a', 'GET', '/v1/tailor-directory/activity')).json() as { sent: { subject: string; vendorName: string; projectTitle: string; kind: string }[]; orders: { title: string; vendorId: string }[] };
    expect(r.sent).toMatchObject([{ subject: 'Bodice pattern', vendorName: 'Lakshmi Embroidery Works', projectTitle: 'The Winter Palace', kind: 'pattern' }]);
    expect(r.orders.map((o) => o.title).sort()).toEqual(['Gold bustier', 'Sequin blazer']);
    expect(r.orders.every((o) => o.vendorId === workshop)).toBe(true);
  });
});

describe('crew requirements', () => {
  let publicId = '';
  let leadId = '';

  it('a WhatsApp number without its country code is refused by its sentence', async () => {
    const r = await call('a', 'POST', '/v1/gigs', { title: 'Dressers for a 3-day shoot', role: 'Dresser', whatsapp: '98765 43210' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('Write the WhatsApp number with its country code, starting + or 00 (for example +91 98765 43210).');
    const role = await call('a', 'POST', '/v1/gigs', { title: 'Jugglers', role: 'Juggler' });
    expect(role.statusCode).toBe(400);
  });

  it('is posted and published with its fields, its pictures and the number written plainly', async () => {
    const pic = await file(ORGS.a, 'a', 'picture', 'ref.png');
    const r = await call('a', 'POST', '/v1/gigs', {
      title: 'Dressers for a 3-day shoot', role: 'Dresser', crew: 6, engagement: 'Per day', pay: '₹1,800 / day', duration: '3 days', start: 'Next week',
      city: 'Delhi NCR', note: 'Back-to-back looks.', skills: 'Fast changes, Steaming', whatsapp: '+91 98765-43210', pictureFileIds: [pic],
    });
    expect(r.statusCode, r.body).toBe(201);
    ({ id: leadId, publicId } = r.json() as { id: string; publicId: string });
    const [row] = await owner<Record<string, unknown>[]>`select role, engagement, crew, duration_text, start_text, skills, whatsapp, category, cardinality(picture_keys) as pictures from public_leads where id = ${publicId}::uuid`;
    expect(row).toEqual({ role: 'Dresser', engagement: 'Per day', crew: 6, duration_text: '3 days', start_text: 'Next week', skills: ['Fast changes', 'Steaming'], whatsapp: '+919876543210', category: 'Other', pictures: 1 });
  });

  it('B reads it on the board, saves it, applies, and A sees one applicant', async () => {
    const board = (await call('b', 'GET', '/v1/gigs')).json() as { hiring: { id: string; whatsapp: string | null; pictures: string[]; mine: boolean; applicants: number | null; poster: string }[] };
    const g = board.hiring.find((x) => x.id === publicId);
    expect(g).toMatchObject({ whatsapp: '+919876543210', mine: false, applicants: null, poster: 'Studio A' });
    expect(g?.pictures).toHaveLength(1);
    expect((await call('b', 'PUT', `/v1/gigs/${publicId}/save`)).json()).toEqual({ saved: true });
    expect((await call('b', 'PUT', `/v1/gigs/${publicId}/save`)).json()).toEqual({ saved: true });
    expect(((await call('b', 'GET', '/v1/gigs')).json() as { saved: string[] }).saved).toEqual([publicId]);
    expect((await call('b', 'POST', `/v1/leads/board/${publicId}/apply`, { message: 'I have dressed forty shoots.' })).statusCode).toBe(201);
    const mine = (await call('a', 'GET', '/v1/gigs')).json() as { hiring: { id: string; applicants: number | null }[]; mine: { id: string; applications: { name: string }[] }[] };
    expect(mine.hiring.find((x) => x.id === publicId)?.applicants).toBe(1);
    expect(mine.mine.find((x) => x.id === leadId)?.applications.map((a) => a.name)).toEqual(['Person b']);
    const theirs = (await call('b', 'GET', '/v1/gigs')).json() as { applications: { publicLeadId: string; status: string }[] };
    expect(theirs.applications).toMatchObject([{ publicLeadId: publicId, status: 'new' }]);
    expect((await call('b', 'DELETE', `/v1/gigs/${publicId}/save`)).json()).toEqual({ saved: false });
  });

  it('a closed requirement leaves the board', async () => {
    expect((await call('a', 'POST', `/v1/leads/${leadId}/status`, { status: 'filled' })).statusCode).toBe(200);
    expect(((await call('b', 'GET', '/v1/gigs')).json() as { hiring: { id: string }[] }).hiring.map((x) => x.id)).not.toContain(publicId);
  });

  it('a freelancer\'s identity check is a yes or no, and WhatsApp only for a shown number with its country code', async () => {
    const free = await one(owner<{ id: string }[]>`insert into users (email, display_name, persona, kyc_status) values ('free@people.test', 'Imran', 'freelancer', 'verified') returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORGS.b}, ${free}::uuid, 'owner')`;
    users['free'] = { id: free, org: ORGS.b };
    const put = await call('free', 'PUT', '/v1/community/mine', { name: 'Imran', role: 'Tailor', category: 'tailoring', phone: '+91 90000 11111', showContact: true });
    expect(put.statusCode, put.body).toBe(200);
    expect((await call('free', 'POST', '/v1/community/mine/publish')).statusCode).toBeLessThan(300);
    const t = ((await call('a', 'GET', '/v1/gigs')).json() as { talent: { name: string; kycVerified: boolean; whatsapp: string | null; mine: boolean }[] }).talent;
    expect(t.find((x) => x.name === 'Imran')).toMatchObject({ kycVerified: true, whatsapp: '+919000011111', mine: false });
    expect((await call('a', 'GET', '/v1/people/active')).json().designers).toBe(1);
    await owner`update users set kyc_status = 'pending' where id = ${free}::uuid`;
    const again = ((await call('a', 'GET', '/v1/gigs')).json() as { talent: { name: string; kycVerified: boolean }[] }).talent;
    expect(again.find((x) => x.name === 'Imran')?.kycVerified).toBe(false);
  });
});
