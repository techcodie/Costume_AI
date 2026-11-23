/**
 * GUESTS AND CUSTOMER CARE — preview36 completion (23 November 2026).
 *
 * preview36 gives every kind of user Customer care. A guest's token reaches
 * the guest allowlist only (D32), so its forms were drawn and refused. Pinned:
 *
 *   - a guest reads the care addresses and the training videos, and sends both
 *     requests; each is kept under the studio it was sent from, with the guest as
 *     its author, and its mail is queued to the care address;
 *   - a guest reads the state of a mail THEY sent, and of no other — another
 *     member's mail answers exactly as a mail that does not exist;
 *   - a studio member still reads any mail of the studio, as before;
 *   - a guest's `/v1/portal/productions` names only the productions they are on;
 *   - against another organisation the guest's token reaches nothing, and writes nothing there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { theirs: '', notTheirs: '', elsewhere: '' };

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const call = (who: string, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>, org = ORG) =>
  app.inject({ method, url, headers: h(who, org), ...(payload === undefined ? {} : { payload }) });
const count = async (q: Promise<{ n: number }[]>): Promise<number> => (await q)[0]?.n ?? 0;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Care Studio'), (${OTHER}, ${OTHER}, 'Other Studio')`;
  for (const [who, org, role, persona] of [
    ['designer', ORG, 'owner', 'designer'], ['actor', ORG, 'guest', 'crew'], ['stranger', OTHER, 'owner', 'designer'],
  ] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${`${who}@care.test`}, ${who}, ${persona}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const [p1] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Their Film') returning id`;
  const [p2] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Another Film') returning id`;
  const [p3] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`;
  ids.theirs = p1?.id ?? ''; ids.notTheirs = p2?.id ?? ''; ids.elsewhere = p3?.id ?? '';
  await owner`insert into project_members (org_id, project_id, user_id, role) values (${ORG}, ${ids.theirs}::uuid, ${users['actor'] ?? ''}::uuid, 'crew')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a guest and Customer care', () => {
  it('reads the care addresses and the training videos', async () => {
    const care = await call('actor', 'GET', '/v1/care');
    expect(care.statusCode, care.body).toBe(200);
    expect((care.json() as { contacts?: unknown }).contacts).toBeDefined();
    const videos = await call('actor', 'GET', '/v1/care/training-videos');
    expect(videos.statusCode, videos.body).toBe(200);
  });

  it('sends a message, kept under this studio as theirs, its mail queued to the care address', async () => {
    const before = await count(owner<{ n: number }[]>`select count(*)::int as n from care_messages`);
    const r = await call('actor', 'POST', '/v1/care/messages', { subject: 'My fitting', body: 'Which day is my fitting?', contact: 'actor@care.test', page: '/portal/cast' });
    expect(r.statusCode, r.body).toBe(201);
    const { id, mailId } = r.json() as { id: string; mailId: string };
    const [row] = await owner<{ org_id: string; user_id: string; mail_id: string }[]>`select org_id, user_id, mail_id from care_messages where id = ${id}::uuid`;
    expect(row).toEqual({ org_id: ORG, user_id: users['actor'], mail_id: mailId });
    const [mail] = await owner<{ created_by: string; kind: string }[]>`select created_by, kind from mail_outbox where id = ${mailId}::uuid`;
    expect(mail).toEqual({ created_by: users['actor'], kind: 'care' });
    expect(await count(owner<{ n: number }[]>`select count(*)::int as n from care_messages`)).toBe(before + 1);
  });

  it('asks for a call', async () => {
    const r = await call('actor', 'POST', '/v1/care/calls', {
      topic: 'Support', date: '2026-12-01', time: '11:30', minutes: 30, timeZone: 'Asia/Kolkata', name: 'Vee Menon', email: 'actor@care.test', page: '/portal/cast',
    });
    expect(r.statusCode, r.body).toBe(201);
    const [row] = await owner<{ org_id: string; user_id: string }[]>`select org_id, user_id from call_requests where id = ${(r.json() as { id: string }).id}::uuid`;
    expect(row).toEqual({ org_id: ORG, user_id: users['actor'] });
  });

  it('reads the state of a mail they sent, and of no other', async () => {
    const mine = (await call('actor', 'POST', '/v1/care/messages', { subject: 'Status', body: 'Is this arriving?' })).json() as { mailId: string };
    const theirs = (await call('designer', 'POST', '/v1/care/messages', { subject: 'Designer', body: 'A studio question.' })).json() as { mailId: string };
    const own = await call('actor', 'GET', `/v1/mail/${mine.mailId}/status`);
    expect(own.statusCode, own.body).toBe(200);
    expect((own.json() as { id: string }).id).toBe(mine.mailId);
    const other = await call('actor', 'GET', `/v1/mail/${theirs.mailId}/status`);
    const missing = await call('actor', 'GET', '/v1/mail/00000000-0000-4000-8000-000000000000/status');
    expect(other.statusCode).toBe(404);
    // The same answer as a mail that does not exist, so neither confirms an id.
    expect({ status: other.statusCode, body: other.json() }).toEqual({ status: missing.statusCode, body: missing.json() });
    // A studio member reads any mail of the studio, as before.
    const member = await call('designer', 'GET', `/v1/mail/${mine.mailId}/status`);
    expect(member.statusCode, member.body).toBe(200);
  });

  it('reads the studio they are in — only its id, name and whether it is demo data', async () => {
    const r = await call('actor', 'GET', '/v1/orgs/current');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ id: ORG, name: 'Care Studio', source: 'user' });
  });

  it('names only the productions they are on', async () => {
    const r = await call('actor', 'GET', '/v1/portal/productions');
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { productions: { id: string; title: string; roles: string[] }[] }).productions)
      .toEqual([{ id: ids.theirs, title: 'Their Film', roles: ['crew'] }]);
  });

  it('reaches nothing in another organisation, and writes nothing there', async () => {
    const before = await count(owner<{ n: number }[]>`select count(*)::int as n from care_messages where org_id = ${OTHER}`);
    const sent = await call('actor', 'POST', '/v1/care/messages', { subject: 'Wrong studio', body: 'Should not land.' }, OTHER);
    expect(sent.statusCode).toBeGreaterThanOrEqual(400);
    const listed = await call('actor', 'GET', '/v1/portal/productions', undefined, OTHER);
    expect(listed.statusCode).toBeGreaterThanOrEqual(400);
    expect(await count(owner<{ n: number }[]>`select count(*)::int as n from care_messages where org_id = ${OTHER}`)).toBe(before);
  });
});
