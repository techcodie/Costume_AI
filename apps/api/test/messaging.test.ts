/**
 * UPDATE 5 · PROMPT 7 — what reaches a person (0124).
 *
 * Pinned here:
 *   - a Discussion group's message notifies its members with an account (the
 *     bell, unread count, mark read) and mails a member known only by email,
 *     Reply-To the author; the author is not told about their own message;
 *   - a member who turned the kind's email off gets the bell and no mail;
 *   - a picture decision is a record: who and when, newest last; a decision on
 *     words alone is refused;
 *   - a guest sees and writes only in their own groups and cannot make one;
 *   - a care message goes to the care address — the `care.emailDesigner`
 *     setting since Prompt 12, set here as an administrator would — Reply-To
 *     the person;
 *   - a call request mails the care address and the requester an .ics with
 *     DTSTART;TZID=<zone> and the duration;
 *   - a freelancer message goes to their email; none recorded is said, not sent;
 *   - a proposal stays a draft while its mail is queued and becomes sent, and
 *     is versioned once, when the mail is.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let project = '';

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': ORG });
const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const outbox = (to: string) => owner<{ id: string; subject: string; reply_to: string | null; text_body: string; attachments: { filename: string; text?: string }[]; status: string }[]>`
  select id, subject, reply_to, text_body, attachments, status from mail_outbox where to_email = ${to} order by created_at, id`;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Room Studio')`;
  for (const [who, role] of [['designer', 'owner'], ['assistant', 'designer'], ['actor', 'guest']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@room.test`}, ${who[0]?.toUpperCase() + who.slice(1)}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Letters') returning id`);
  // The care address is a platform setting (Update 5, Prompt 12, 0129); CARE_EMAIL is retired.
  await owner`update platform_settings set value = '"care@studio.example"'::jsonb where key = 'care.emailDesigner'`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the Discussion room', () => {
  let group = '';
  let picture = '';

  it('a group holds the people chosen; its maker is in it', async () => {
    const r = await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, {
      name: 'Costume team', kind: 'costume',
      members: [{ userId: users['assistant'], displayName: 'Assistant', kind: 'costume' }, { email: 'tailor@workshop.test', displayName: 'Master Rafiq', kind: 'tailors' }],
    });
    expect(r.statusCode, r.body).toBe(201);
    group = r.json().id;
    const list = await call('designer', 'GET', `/v1/discussion/projects/${project}`);
    const g = (list.json().groups as { id: string; members: { userId: string | null; email: string | null }[] }[]).find((x) => x.id === group);
    expect(g?.members.map((m) => m.userId ?? m.email).sort()).toEqual([users['assistant'], users['designer'], 'tailor@workshop.test'].sort());
  });

  it('refuses a member nothing could reach', async () => {
    const r = await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, { name: 'Ghosts', members: [{ displayName: 'Nobody' }] });
    expect(r.json()).toEqual({ error: 'Nobody has no account and no email, so nothing could reach them' });
  });

  it('a message rings the members’ bells and mails the member without an account, Reply-To the author', async () => {
    const r = await call('designer', 'POST', `/v1/discussion/groups/${group}/messages`, { body: 'The collar is fixed.' });
    expect(r.statusCode, r.body).toBe(201);
    expect((await call('assistant', 'GET', '/v1/notifications/unread')).json()).toEqual({ count: 1 });
    expect((await call('designer', 'GET', '/v1/notifications/unread')).json()).toEqual({ count: 0 });
    const bell = (await call('assistant', 'GET', '/v1/notifications')).json().items as { title: string; body: string; link: string }[];
    expect(bell[0]).toMatchObject({ title: 'Designer in Costume team', body: 'The collar is fixed.', link: `/discussion?project=${project}&group=${group}` });
    const mailed = await outbox('tailor@workshop.test');
    expect(mailed).toHaveLength(1);
    expect(mailed[0]).toMatchObject({ subject: 'Designer in Costume team', reply_to: 'designer@room.test' });
    expect(mailed[0]?.text_body).toContain('The collar is fixed.');
    expect((await call('assistant', 'POST', '/v1/notifications/read', {})).json()).toEqual({ marked: 1 });
    expect((await call('assistant', 'GET', '/v1/notifications/unread')).json()).toEqual({ count: 0 });
  });

  it('a member who turned the kind’s email off is told in-app and not mailed', async () => {
    expect((await call('assistant', 'PUT', '/v1/notifications/prefs', { kind: 'discussion', email: false })).json()).toEqual({ kind: 'discussion', email: false });
    const before = (await outbox('assistant@room.test')).length;
    await call('designer', 'POST', `/v1/discussion/groups/${group}/messages`, { body: 'Second fitting at four.' });
    expect((await call('assistant', 'GET', '/v1/notifications/unread')).json()).toEqual({ count: 1 });
    expect((await outbox('assistant@room.test')).length).toBe(before);
  });

  it('a picture’s decisions are a record — who and when, newest last; words alone cannot be approved', async () => {
    const sha = 'e'.repeat(64);
    picture = await one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'look.png', ${users['designer'] ?? ''}::uuid) returning id`);
    const m = (await call('designer', 'POST', `/v1/discussion/groups/${group}/messages`, { fileId: picture })).json().id as string;
    expect((await call('assistant', 'POST', `/v1/discussion/messages/${m}/decisions`, { state: 'approved' })).statusCode).toBe(201);
    expect((await call('designer', 'POST', `/v1/discussion/messages/${m}/decisions`, { state: 'rejected' })).statusCode).toBe(201);
    await call('assistant', 'POST', `/v1/discussion/messages/${m}/comments`, { body: 'Too bright on camera.' });
    const page = (await call('designer', 'GET', `/v1/discussion/groups/${group}/messages`)).json().messages as { id: string; decisions: { state: string; by: string }[]; comments: { text: string }[] }[];
    const msg = page.find((x) => x.id === m);
    expect(msg?.decisions.map((d) => [d.state, d.by])).toEqual([['approved', 'Assistant'], ['rejected', 'Designer']]);
    expect(msg?.comments.map((c) => c.text)).toEqual(['Too bright on camera.']);
    const words = page.find((x) => x.id !== m)?.id ?? '';
    expect((await call('designer', 'POST', `/v1/discussion/messages/${words}/decisions`, { state: 'approved' })).json()).toEqual({ error: 'Only a shared picture is approved or rejected.' });
  });

  it('a guest sees only their own groups, writes there, and cannot make one', async () => {
    const theirs = (await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, {
      name: 'Cast', kind: 'cast', members: [{ userId: users['actor'], displayName: 'Actor', kind: 'cast' }],
    })).json().id as string;
    const seen = (await call('actor', 'GET', `/v1/discussion/projects/${project}`)).json() as { groups: { id: string }[]; people: unknown[] };
    expect(seen.groups.map((g) => g.id)).toEqual([theirs]);
    expect(seen.people).toEqual([]);
    expect((await call('actor', 'POST', `/v1/discussion/groups/${theirs}/messages`, { body: 'Ready for the fitting.' })).statusCode).toBe(201);
    expect((await call('actor', 'GET', `/v1/discussion/groups/${group}/messages`)).statusCode).toBe(404);
    expect((await call('actor', 'POST', `/v1/discussion/projects/${project}/groups`, { name: 'Mine' })).statusCode).toBe(403);
  });
});

/*
 * THE ROOM AS THE TEACHER DREW IT (26 November 2026, 0140): a group's type, when
 * its newest message was written, how many the reader has not read, and the
 * people offered with the kind the Quick add chips select by.
 */
describe('the Discussion room as the teacher drew it (0140)', () => {
  type Listed = { id: string; kind: string; lastMessageAt: string | null; unread: number };
  const listed = async (who: string, id: string): Promise<Listed | undefined> =>
    ((await call(who, 'GET', `/v1/discussion/projects/${project}`)).json().groups as Listed[]).find((g) => g.id === id);
  let fittings = '';

  it('a group is one of the design’s five types; anything else is Other', async () => {
    const made: Record<string, string> = {};
    for (const kind of ['scene', 'department', 'cast', 'costume', 'custom', 'Department']) {
      const r = await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, { name: `Type ${kind}`, kind, members: [] });
      expect(r.statusCode, r.body).toBe(201);
      made[kind] = r.json().id as string;
    }
    for (const kind of ['scene', 'department', 'cast', 'costume', 'custom']) expect((await listed('designer', made[kind] ?? ''))?.kind).toBe(kind);
    expect((await listed('designer', made['Department'] ?? ''))?.kind).toBe('custom');
  });

  it('a group says when its newest message was written, and how many by others its member has not read', async () => {
    fittings = (await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, {
      name: 'Fittings', kind: 'scene', members: [{ userId: users['assistant'], displayName: 'Assistant', kind: 'costume' }],
    })).json().id as string;
    expect(await listed('assistant', fittings)).toMatchObject({ lastMessageAt: null, unread: 0 });
    const first = (await call('designer', 'POST', `/v1/discussion/groups/${fittings}/messages`, { body: 'Fitting at ten.' })).json() as { id: string; at: string };
    const second = (await call('designer', 'POST', `/v1/discussion/groups/${fittings}/messages`, { body: 'Bring the muslin.' })).json() as { id: string; at: string };
    expect(await listed('assistant', fittings)).toMatchObject({ lastMessageAt: second.at, unread: 2 });
    // The author has nothing to catch up on in their own words.
    expect(await listed('designer', fittings)).toMatchObject({ lastMessageAt: second.at, unread: 0 });

    // Read through the first: the second is still unread. Through the second: none.
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, { messageId: first.id })).json()).toEqual({ unread: 1 });
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, { messageId: second.id })).json()).toEqual({ unread: 0 });
    expect((await listed('assistant', fittings))?.unread).toBe(0);
    // A screen that loaded earlier and says so later un-reads nothing.
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, { messageId: first.id })).json()).toEqual({ unread: 0 });

    // A new message is unread; reading with no message named reads through the newest there is.
    await call('designer', 'POST', `/v1/discussion/groups/${fittings}/messages`, { body: 'Moved to eleven.' });
    expect((await listed('assistant', fittings))?.unread).toBe(1);
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, {})).json()).toEqual({ unread: 0 });
    // The assistant's own message is never unread to them.
    await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/messages`, { body: 'On my way.' });
    expect((await listed('assistant', fittings))?.unread).toBe(0);
    expect((await listed('designer', fittings))?.unread).toBe(1);
  });

  it('what has been read survives a change to the group’s members', async () => {
    await call('designer', 'POST', `/v1/discussion/groups/${fittings}/read`, {});
    expect((await listed('designer', fittings))?.unread).toBe(0);
    const r = await call('designer', 'PATCH', `/v1/discussion/groups/${fittings}`, {
      members: [{ userId: users['designer'], displayName: 'Designer', kind: 'you' }, { userId: users['assistant'], displayName: 'Assistant', kind: 'costume' }, { email: 'dyer@workshop.test', displayName: 'Dyer', kind: 'team' }],
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((await listed('designer', fittings))?.unread).toBe(0);
    expect((await listed('assistant', fittings))?.unread).toBe(0);
  });

  it('a studio member outside a group has nothing to catch up on there; a read names a message of that group', async () => {
    const solo = (await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, { name: 'Designer only', kind: 'custom', members: [] })).json().id as string;
    const m = (await call('designer', 'POST', `/v1/discussion/groups/${solo}/messages`, { body: 'Notes to self.' })).json().id as string;
    const seen = await listed('assistant', solo);
    expect(seen?.lastMessageAt).not.toBeNull();
    expect(seen?.unread).toBe(0);
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, { messageId: m })).json()).toEqual({ error: 'That message is not in this group.' });
    expect((await call('assistant', 'POST', `/v1/discussion/groups/${fittings}/read`, { messageId: 'nope' })).statusCode).toBe(400);
    // A guest reads only in their own groups.
    expect((await call('actor', 'POST', `/v1/discussion/groups/${fittings}/read`, {})).statusCode).toBe(404);
  });

  it('the people offered carry the kind Quick add selects by, and only this production’s guests', async () => {
    const other = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Paper Kites') returning id`);
    const person = (name: string, persona: string | null): Promise<string> =>
      one(owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${`${name.toLowerCase().replace(/\s/g, '.')}@room.test`}, ${name}, ${persona}) returning id`);
    const director = await person('Guest Director', 'director');
    const house = await person('Guest House', 'production');
    const elsewhere = await person('Other Show Director', 'director');
    const tailorAccount = await person('Studio Tailor', 'tailor');
    for (const [id, role] of [[director, 'guest'], [house, 'guest'], [elsewhere, 'guest'], [tailorAccount, 'designer']] as const) {
      await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${id}::uuid, ${role})`;
    }
    await owner`insert into project_members (org_id, project_id, user_id, role) values
      (${ORG}, ${project}::uuid, ${director}::uuid, 'director'), (${ORG}, ${project}::uuid, ${house}::uuid, 'production_house'), (${ORG}, ${other}::uuid, ${elsewhere}::uuid, 'director')`;
    const by = users['designer'] ?? '';
    const workshop = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, email, created_by) values (${ORG}, 'Needle Row', 'tailor', 'needle@row.test', ${by}::uuid) returning id`);
    const retired = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, email, created_by, retired_at, retired_reason) values (${ORG}, 'Closed Shop', 'tailor', 'closed@row.test', ${by}::uuid, now(), 'closed') returning id`);
    const fabric = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, kind, email, created_by) values (${ORG}, 'Silk House', 'fabric', 'silk@house.test', ${by}::uuid) returning id`);

    const people = (await call('designer', 'GET', `/v1/discussion/projects/${project}`)).json().people as { key: string; kind: string; email: string | null; role: string }[];
    const kindOf = (key: string): string | undefined => people.find((p) => p.key === key)?.kind;
    expect(kindOf(`user:${users['designer']}`)).toBe('you');
    expect(kindOf(`user:${users['assistant']}`)).toBe('costume');
    expect(kindOf(`user:${director}`)).toBe('direction');
    expect(kindOf(`user:${house}`)).toBe('production');
    expect(kindOf(`user:${tailorAccount}`)).toBe('tailors');
    expect(people.find((p) => p.key === `vendor:${workshop}`)).toMatchObject({ kind: 'tailors', email: 'needle@row.test', role: 'Tailor' });
    // Not offered: a guest on another production, a guest on none (the actor), a retired workshop, a fabric supplier.
    for (const key of [`user:${elsewhere}`, `user:${users['actor']}`, `vendor:${retired}`, `vendor:${fabric}`]) expect(people.map((p) => p.key)).not.toContain(key);
    // The other production offers its own guest, and not this one's.
    const there = (await call('designer', 'GET', `/v1/discussion/projects/${other}`)).json().people as { key: string; kind: string }[];
    expect(there.find((p) => p.key === `user:${elsewhere}`)?.kind).toBe('direction');
    expect(there.map((p) => p.key)).not.toContain(`user:${director}`);

    // A workshop joins a group by the email kept for it.
    const r = await call('designer', 'POST', `/v1/discussion/projects/${project}/groups`, {
      name: 'Tailors', kind: 'costume', members: [{ email: 'needle@row.test', displayName: 'Needle Row', kind: 'tailors' }],
    });
    expect(r.statusCode, r.body).toBe(201);
  });
});

describe('customer care', () => {
  it('a care message goes to the care address, Reply-To the person', async () => {
    const r = await call('designer', 'POST', '/v1/care/messages', { subject: 'Printing', body: 'The sheet prints blank.', contact: 'me@designer.test', page: '/reports' });
    expect(r.statusCode, r.body).toBe(201);
    const [m] = (await outbox('care@studio.example')).filter((x) => x.id === r.json().mailId);
    expect(m).toMatchObject({ subject: 'Care: Printing', reply_to: 'me@designer.test' });
  });

  it('a call request mails the care address and the requester an .ics in their own zone', async () => {
    const r = await call('designer', 'POST', '/v1/care/calls', { topic: 'Product demo', date: '2026-12-03', time: '11:30', minutes: 45, timeZone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@designer.test', page: '/care' });
    expect(r.statusCode, r.body).toBe(201);
    for (const to of ['care@studio.example', 'ira@designer.test']) {
      const mails = await outbox(to);
      const ics = mails.at(-1)?.attachments[0];
      expect(ics?.filename).toBe('costumeai-call.ics');
      expect(ics?.text).toContain('DTSTART;TZID=Asia/Kolkata:20261203T113000');
      expect(ics?.text).toContain('DURATION:PT45M');
      expect(ics?.text).toContain('SUMMARY:CostumeAI call — Product demo');
      expect(ics?.text).toContain('ORGANIZER;CN=CostumeAI:mailto:care@studio.example');
    }
    expect((await outbox('ira@designer.test')).at(-1)?.text_body).toContain('Requested — the team confirms and sends the meeting link.');
    expect((await call('designer', 'POST', '/v1/care/calls', { topic: 'Gossip', date: '2026-12-03', time: '11:30', minutes: 45, timeZone: 'Asia/Kolkata', name: 'I', email: 'i@x.test' })).statusCode).toBe(400);
  });
});

describe('a freelancer', () => {
  it('a message goes to their email, Reply-To the sender; with no email it is said, not sent', async () => {
    const wren = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, email, created_by) values (${ORG}, 'Wren Hollis', 'surface_design', 'wren@prints.test', ${users['designer'] ?? ''}::uuid) returning id`);
    const r = await call('designer', 'POST', `/v1/talent/${wren}/messages`, { body: 'Swatches by Friday?' });
    expect(r.statusCode, r.body).toBe(201);
    expect((await outbox('wren@prints.test'))[0]).toMatchObject({ reply_to: 'designer@room.test' });
    const list = (await call('designer', 'GET', `/v1/talent/${wren}/messages`)).json().messages as { text: string; mail: string }[];
    expect(list.map((m) => [m.text, m.mail])).toEqual([['Swatches by Friday?', 'queued']]);
    const silent = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'No Email', 'surface_design', ${users['designer'] ?? ''}::uuid) returning id`);
    expect((await call('designer', 'POST', `/v1/talent/${silent}/messages`, { body: 'Hello' })).statusCode).toBe(409);
  });
});

describe('sending a proposal', () => {
  it('stays a draft while its mail is queued, and is sent — once — when the mail is', async () => {
    const house = await one(owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Harbour Films', ${users['designer'] ?? ''}::uuid) returning id`);
    await owner`insert into house_profiles (org_id, client_id, house_id, email, contact_name, created_by) values (${ORG}, ${house}, ${house}::uuid, 'meera@harbour.test', 'Meera Iyer', ${users['designer'] ?? ''}::uuid)`;
    await owner`update projects set production_house_id = ${house}::uuid where id = ${project}::uuid`;
    await call('designer', 'PUT', `/v1/projects/${project}/records/proposal`, { intro: 'A palette of monsoon greys.', off: [], refs: [], timeline: [], status: 'draft' });
    const sent = await call('designer', 'POST', `/v1/projects/${project}/proposal/send`);
    expect(sent.statusCode, sent.body).toBe(202);
    const mailId = sent.json().mailId as string;
    const [mail] = await outbox('meera@harbour.test');
    expect(mail).toMatchObject({ id: mailId, reply_to: 'designer@room.test' });
    expect(mail?.text_body).toContain('Dear Meera Iyer');
    const queued = (await call('designer', 'GET', `/v1/projects/${project}/records/proposal`)).json().proposal as { status: string; sending: { state: string } };
    expect(queued.status).toBe('draft');
    expect(queued.sending.state).toBe('queued');
    // The mail worker sends it (here the row is marked as the worker marks it).
    await owner`update mail_outbox set status = 'sent', sent_at = now() where id = ${mailId}::uuid`;
    const after = (await call('designer', 'GET', `/v1/projects/${project}/records/proposal`)).json().proposal as { status: string };
    expect(after.status).toBe('sent');
    await call('designer', 'GET', `/v1/projects/${project}/records/proposal`);
    const versions = await owner`select pv.id from proposal_versions pv join proposals p on p.id = pv.proposal_id where p.project_id = ${project}::uuid`;
    expect(versions.length).toBe(1);
    expect((await call('designer', 'POST', `/v1/projects/${project}/proposal/send`)).json()).toEqual({ error: 'This proposal was already sent.' });
  });
});
