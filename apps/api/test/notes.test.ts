/**
 * THE TEACHER'S NOTEPAD (0153).
 *
 * Pinned, each read back from the rows:
 *   - a note is kept exactly as typed, and says something (a title or a body);
 *   - a note is its author's: a colleague neither lists nor opens it — until
 *     the author shares it, and then only reads it: changing or removing stays
 *     the author's;
 *   - search, a production, "no production", mine and team narrow the list;
 *     pinned notes come first;
 *   - a note filed under an archived production is read-only (0133);
 *   - a guest of the studio has no notepad here.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { ARCHIVED_SENTENCE, buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b4b4';
const NIL = '00000000-0000-4000-8000-000000000000';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<'designer' | 'assistant' | 'guest', string> = { designer: '', assistant: '', guest: '' };
let production = '';
let archived = '';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (who: keyof typeof users, method: Method, url: string, payload?: unknown) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
interface N { id: string; title: string | null; body: string; projectId: string | null; projectTitle: string | null; pinned: boolean; shared: boolean; mine: boolean; author: string }
const list = async (who: keyof typeof users, query = ''): Promise<N[]> => {
  const r = await call(who, 'GET', `/v1/notes${query}`);
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { notes: N[] }).notes;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Notes Studio')`;
  for (const [who, role] of [['designer', 'owner'], ['assistant', 'designer'], ['guest', 'guest']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@notes.test`}, ${`Person ${who}`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users[who]}::uuid, ${role})`;
  }
  production = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Cold Meridian') returning id`);
  archived = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Old Harbour') returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the notepad', () => {
  let fitting = '';
  let indigo = '';

  it('keeps a note exactly as typed, filed under a production, and reads it back from the row', async () => {
    const body = '  Second fitting:\n\n  - take in the waist 2 cm\n  - VESNA’s coat: shorten the hem  ';
    const r = await call('designer', 'POST', '/v1/notes', { title: '  Fitting notes  ', body, projectId: production });
    expect(r.statusCode, r.body).toBe(201);
    const made = (r.json() as { note: N }).note;
    fitting = made.id;
    expect(made).toMatchObject({ title: 'Fitting notes', body, projectId: production, projectTitle: 'Cold Meridian', pinned: false, shared: false, mine: true });
    const [row] = await owner<{ user_id: string; title: string; body: string; project_id: string }[]>`
      select user_id, title, body, project_id from notepad_notes where id = ${fitting}::uuid`;
    expect(row).toEqual({ user_id: users.designer, title: 'Fitting notes', body, project_id: production });
  });

  it('a note that is only a body, pinned', async () => {
    const r = await call('designer', 'POST', '/v1/notes', { body: 'Call the dyer about the indigo batch.', pinned: true });
    expect(r.statusCode, r.body).toBe(201);
    indigo = (r.json() as { note: N }).note.id;
  });

  it('refuses a note that says nothing, a title past its length, and a production not in this studio — writing nothing', async () => {
    const before = await owner<{ n: string }[]>`select count(*)::text as n from notepad_notes`;
    for (const [payload, error] of [
      [{ title: '  ', body: '   ' }, 'Write a title or something in the note.'],
      [{ title: 'x'.repeat(201) }, 'A title is at most 200 characters.'],
      [{ title: 'Elsewhere', projectId: NIL }, 'That production is not in this studio.'],
      [{ title: 'Odd', pinned: 'yes' }, 'pinned is true or false.'],
    ] as const) {
      const r = await call('designer', 'POST', '/v1/notes', payload);
      expect([r.statusCode, (r.json() as { error: string }).error], JSON.stringify(payload)).toEqual([400, error]);
    }
    const after = await owner<{ n: string }[]>`select count(*)::text as n from notepad_notes`;
    expect(after).toEqual(before);
  });

  it('pinned notes come first; search, a production and "no production" narrow the list', async () => {
    const all = await list('designer');
    expect(all.length).toBe(2);
    expect(all[0]?.id, 'the pinned note is first').toBe(indigo);
    expect((await list('designer', '?q=INDIGO')).map((n) => n.id)).toEqual([indigo]);
    expect((await list('designer', '?q=hem')).map((n) => n.id)).toEqual([fitting]);
    expect((await list('designer', `?production=${production}`)).map((n) => n.id)).toEqual([fitting]);
    expect((await list('designer', '?production=none')).map((n) => n.id)).toEqual([indigo]);
    // The session's production, which the web's proxy adds to every request as projectId, narrows nothing.
    expect((await list('designer', `?projectId=${production}`)).map((n) => n.id).sort()).toEqual([fitting, indigo].sort());
  });

  it('a colleague neither lists nor opens a private note', async () => {
    expect(await list('assistant')).toEqual([]);
    expect((await call('assistant', 'GET', `/v1/notes/${fitting}`)).statusCode).toBe(404);
  });

  it('shared with the team, a colleague reads it — and still cannot change or remove it', async () => {
    const s = await call('designer', 'PATCH', `/v1/notes/${fitting}`, { shared: true });
    expect(s.statusCode, s.body).toBe(200);
    const theirs = await list('assistant');
    expect(theirs.map((n) => [n.id, n.mine, n.author])).toEqual([[fitting, false, 'Person designer']]);
    expect((await list('assistant', '?scope=team')).map((n) => n.id)).toEqual([fitting]);
    expect(await list('assistant', '?scope=mine')).toEqual([]);
    const change = await call('assistant', 'PATCH', `/v1/notes/${fitting}`, { title: 'Mine now' });
    expect([change.statusCode, (change.json() as { error: string }).error]).toEqual([403, 'Only the person who wrote a note can change it.']);
    const remove = await call('assistant', 'DELETE', `/v1/notes/${fitting}`);
    expect([remove.statusCode, (remove.json() as { error: string }).error]).toEqual([403, 'Only the person who wrote a note can remove it.']);
    const [row] = await owner<{ title: string }[]>`select title from notepad_notes where id = ${fitting}::uuid`;
    expect(row?.title).toBe('Fitting notes');
  });

  it('the author changes a note: the title cleared keeps the body; moved to no production', async () => {
    const r = await call('designer', 'PATCH', `/v1/notes/${fitting}`, { title: null, projectId: null });
    expect(r.statusCode, r.body).toBe(200);
    const [row] = await owner<{ title: string | null; project_id: string | null; updated_after: boolean }[]>`
      select title, project_id, updated_at > created_at as updated_after from notepad_notes where id = ${fitting}::uuid`;
    expect(row).toEqual({ title: null, project_id: null, updated_after: true });
    // Clearing the title of a note with no body would leave it saying nothing.
    const empty = await call('designer', 'POST', '/v1/notes', { title: 'Only a title' });
    const id = (empty.json() as { note: N }).note.id;
    const refused = await call('designer', 'PATCH', `/v1/notes/${id}`, { title: null });
    expect([refused.statusCode, (refused.json() as { error: string }).error]).toEqual([400, 'Write a title or something in the note.']);
  });

  it('a note filed under an archived production is read-only', async () => {
    const r = await call('designer', 'POST', '/v1/notes', { title: 'Wrap list', projectId: archived });
    const id = (r.json() as { note: N }).note.id;
    await owner`update projects set archived_at = now() where id = ${archived}::uuid`;
    const change = await call('designer', 'PATCH', `/v1/notes/${id}`, { body: 'More' });
    expect([change.statusCode, (change.json() as { error: string }).error]).toEqual([409, ARCHIVED_SENTENCE]);
    const filed = await call('designer', 'POST', '/v1/notes', { title: 'Another', projectId: archived });
    expect(filed.statusCode).toBe(409);
  });

  it('the author removes a note', async () => {
    const r = await call('designer', 'DELETE', `/v1/notes/${indigo}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(await owner`select 1 from notepad_notes where id = ${indigo}::uuid`).toHaveLength(0);
  });

  it('a guest of the studio has no notepad here', async () => {
    expect((await call('guest', 'GET', '/v1/notes')).statusCode).toBe(403);
    expect((await call('guest', 'POST', '/v1/notes', { title: 'Hello' })).statusCode).toBe(403);
  });
});
