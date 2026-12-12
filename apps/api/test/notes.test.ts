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

/*
 * HIS 4 DECEMBER NOTEPAD (0161): a note's form and its tags from the studio. Each read back from the rows;
 * every tag checked to be this studio's; a PATCH writes only what it was sent.
 */
describe('the notepad’s forms and tags (0161)', () => {
  interface T { kind: string; id: string; name: string; sub: string | null }
  interface F { id: string; format: string; tags: T[] }
  let character = '';
  let board = '';
  let elsewhere = '';
  beforeAll(async () => {
    character = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${production}, 'VESNA', 'VESNA') returning id`);
    board = await one(owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${production}, 'character', ${character}, 'Frost palette', ${users.designer}::uuid) returning id`);
    const other = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
    await owner`insert into orgs (id, org_id, name) values (${other}, ${other}, 'Elsewhere')`;
    const p = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${other}, 'Not ours') returning id`);
    elsewhere = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${other}, ${p}, 'THEIRS', 'THEIRS') returning id`);
  });

  it('keeps the form chosen and the tags, with their names now, read back from the rows', async () => {
    const r = await call('designer', 'POST', '/v1/notes', {
      body: 'Wool melton for the greatcoats.', format: 'checklist',
      tags: [{ kind: 'project', id: production }, { kind: 'character', id: character }, { kind: 'moodboard', id: board }, { kind: 'character', id: character }],
    });
    expect(r.statusCode, r.body).toBe(201);
    const made = (r.json() as { note: F }).note;
    expect(made.format).toBe('checklist');
    expect(made.tags).toEqual([
      { kind: 'project', id: production, name: 'Cold Meridian', sub: null },
      { kind: 'character', id: character, name: 'VESNA', sub: 'Cold Meridian' },
      { kind: 'moodboard', id: board, name: 'Frost palette', sub: 'Cold Meridian' },
    ]);
    const rows = await owner`select project_id, character_id, moodboard_id from notepad_note_tags where note_id = ${made.id}::uuid`;
    expect(rows).toHaveLength(3);
    const [row] = await owner<{ format: string }[]>`select format from notepad_notes where id = ${made.id}::uuid`;
    expect(row?.format).toBe('checklist');
  });

  it('a note with no form chosen is bullets, said in the insert rather than left to a default', async () => {
    const r = await call('designer', 'POST', '/v1/notes', { body: 'A plain note.' });
    expect((r.json() as { note: F }).note).toMatchObject({ format: 'bullets', tags: [] });
  });

  it('refuses a form a model would have to write, a tag that is not this studio’s, and too many tags — writing nothing', async () => {
    const before = await owner`select count(*)::int as n from notepad_notes`;
    for (const [body, words] of [
      [{ body: 'x', format: 'summary' }, 'bullets, a checklist or a document'],
      [{ body: 'x', tags: [{ kind: 'character', id: elsewhere }] }, 'not in this studio'],
      [{ body: 'x', tags: [{ kind: 'costume', id: character }] }, 'a production, a character or a mood board'],
      [{ body: 'x', tags: [{ kind: 'project', id: 'Cold Meridian' }] }, 'by id'],
      [{ body: 'x', tags: Array.from({ length: 21 }, () => ({ kind: 'project', id: production })) }, 'at most 20'],
      [{ body: 'x', tags: 'Cold Meridian' }, 'a list of'],
    ] as const) {
      const r = await call('designer', 'POST', '/v1/notes', body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect((r.json() as { error: string }).error).toContain(words);
    }
    expect(await owner`select count(*)::int as n from notepad_notes`).toEqual(before);
  });

  it('a PATCH with tags replaces them all; one without leaves them', async () => {
    const made = ((await call('designer', 'POST', '/v1/notes', { body: 'Swatches', tags: [{ kind: 'project', id: production }] })).json() as { note: F }).note;
    const kept = await call('designer', 'PATCH', `/v1/notes/${made.id}`, { format: 'document' });
    expect((kept.json() as { note: F }).note).toMatchObject({ format: 'document', tags: [{ kind: 'project', id: production }] });
    const swapped = await call('designer', 'PATCH', `/v1/notes/${made.id}`, { tags: [{ kind: 'moodboard', id: board }] });
    expect((swapped.json() as { note: F }).note.tags.map((t) => t.kind)).toEqual(['moodboard']);
    const cleared = await call('designer', 'PATCH', `/v1/notes/${made.id}`, { tags: [] });
    expect((cleared.json() as { note: F }).note.tags).toEqual([]);
  });

  it('two saves of one note at once both keep their field: neither puts back what the other changed', async () => {
    const made = ((await call('designer', 'POST', '/v1/notes', { title: 'Before', body: 'before' })).json() as { note: F }).note;
    const [a, b] = await Promise.all([
      call('designer', 'PATCH', `/v1/notes/${made.id}`, { title: 'After' }),
      call('designer', 'PATCH', `/v1/notes/${made.id}`, { body: 'after' }),
    ]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    const [row] = await owner<{ title: string; body: string }[]>`select title, body from notepad_notes where id = ${made.id}::uuid`;
    expect(row).toEqual({ title: 'After', body: 'after' });
  });

  it('an archived production cannot be tagged, and is not offered to tag', async () => {
    const shut = await one(owner<{ id: string }[]>`insert into projects (org_id, title, archived_at) values (${ORG}, 'Shut Reel', now()) returning id`);
    const r = await call('designer', 'POST', '/v1/notes', { body: 'x', tags: [{ kind: 'project', id: shut }] });
    expect(r.statusCode, r.body).toBe(409);
    const offered = (await call('designer', 'GET', '/v1/notes/taggable')).json() as Record<string, { id: string }[]>;
    expect(offered['project']?.map((p) => p.id)).not.toContain(shut);
  });

    it('what can be tagged: this studio’s productions, characters and mood boards, searched by name', async () => {
    const all = (await call('designer', 'GET', '/v1/notes/taggable')).json() as Record<string, { id: string; name: string; sub: string | null }[]>;
    expect(all['character']?.map((c) => c.name)).toEqual(['VESNA']);
    expect(all['moodboard']).toEqual([{ id: board, name: 'Frost palette', sub: 'Cold Meridian' }]);
    expect(all['project']?.map((p) => p.name)).toContain('Cold Meridian');
    const found = (await call('designer', 'GET', '/v1/notes/taggable?q=fro')).json() as Record<string, unknown[]>;
    expect([found['project']?.length, found['character']?.length, found['moodboard']?.length]).toEqual([0, 0, 1]);
    // A search for a wildcard is a search for that character, never "everything".
    const wild = (await call('designer', 'GET', '/v1/notes/taggable?q=%25')).json() as Record<string, unknown[]>;
    expect([wild['project']?.length, wild['character']?.length, wild['moodboard']?.length]).toEqual([0, 0, 0]);
  });
});

describe('files on a note (0201, his "Attach a file")', () => {
  interface F { id: string; name: string; kind: string; contentType: string; byteSize: number }
  const file = async (who: keyof typeof users, kind: string, name: string): Promise<string> => one(owner<{ id: string }[]>`
    insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, ${kind}, ${`org/${ORG}/org/${randomHex()}`}, ${randomHex()}, 2048, ${kind === 'picture' ? 'image/png' : 'application/pdf'}, ${name}, ${users[who]}::uuid)
    returning id`);
  const randomHex = (): string => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const filesOf = async (who: keyof typeof users, id: string): Promise<F[]> =>
    ((await call(who, 'GET', `/v1/notes/${id}`)).json() as { note: { files: F[] } }).note.files;

  it('the author attaches files they uploaded; the note reads them back from the rows, in the order attached, each once', async () => {
    const note = ((await call('designer', 'POST', '/v1/notes', { title: 'Fabric swatches' })).json() as { note: { id: string } }).note.id;
    const swatch = await file('designer', 'picture', 'swatch.png');
    const quote = await file('designer', 'document', 'dyer-quote.pdf');
    for (const f of [swatch, quote, swatch]) {
      const r = await call('designer', 'POST', `/v1/notes/${note}/files`, { fileId: f });
      expect(r.statusCode, r.body).toBe(200);
    }
    expect(await filesOf('designer', note)).toEqual([
      { id: swatch, name: 'swatch.png', kind: 'picture', contentType: 'image/png', byteSize: 2048 },
      { id: quote, name: 'dyer-quote.pdf', kind: 'document', contentType: 'application/pdf', byteSize: 2048 },
    ]);
    const rows = await owner<{ file_id: string }[]>`select file_id from notepad_note_files where note_id = ${note}::uuid order by created_at, id`;
    expect(rows.map((x) => x.file_id)).toEqual([swatch, quote]);
    // In the list too, so the cards can say how many.
    expect((await list('designer')).find((n) => n.id === note)).toMatchObject({ files: [{ id: swatch }, { id: quote }] });

    // Taken off: the link goes; the studio's file stays.
    const off = await call('designer', 'DELETE', `/v1/notes/${note}/files/${swatch}`);
    expect(off.statusCode, off.body).toBe(200);
    expect((await filesOf('designer', note)).map((f) => f.id)).toEqual([quote]);
    expect((await owner`select 1 from org_files where id = ${swatch}::uuid`).length).toBe(1);
    const again = await call('designer', 'DELETE', `/v1/notes/${note}/files/${swatch}`);
    expect([again.statusCode, (again.json() as { error: string }).error]).toEqual([404, 'That file is not on this note.']);
  });

  it('refuses somebody else’s file, an identity document, a colleague attaching to a shared note, and an eleventh file — writing nothing', async () => {
    const note = ((await call('designer', 'POST', '/v1/notes', { title: 'Shared plan', shared: true })).json() as { note: { id: string } }).note.id;
    const theirs = await file('assistant', 'picture', 'their.png');
    const id = await file('designer', 'kyc', 'passport.pdf');
    const mine = await file('designer', 'document', 'mine.pdf');
    const refused = async (who: keyof typeof users, fileId: unknown): Promise<[number, string]> => {
      const r = await call(who, 'POST', `/v1/notes/${note}/files`, { fileId });
      return [r.statusCode, (r.json() as { error: string }).error];
    };
    expect(await refused('designer', theirs)).toEqual([403, 'Attach a file you uploaded yourself; this one is somebody else’s.']);
    expect(await refused('designer', id)).toEqual([400, 'An identity document is not attached to a note; it stays where it was uploaded.']);
    expect(await refused('designer', 'not-an-id')).toEqual([400, 'Send the file as {fileId}, the id its upload gave.']);
    expect(await refused('designer', NIL)).toEqual([404, 'There is no such file in this studio.']);
    expect(await refused('assistant', theirs)).toEqual([403, 'Only the person who wrote a note can attach a file to it.']);
    expect((await owner`select 1 from notepad_note_files where note_id = ${note}::uuid`).length).toBe(0);
    // The colleague reads the shared note's files, and cannot take one off.
    expect((await call('designer', 'POST', `/v1/notes/${note}/files`, { fileId: mine })).statusCode).toBe(200);
    expect((await filesOf('assistant', note)).map((f) => f.id)).toEqual([mine]);
    const take = await call('assistant', 'DELETE', `/v1/notes/${note}/files/${mine}`);
    expect([take.statusCode, (take.json() as { error: string }).error]).toEqual([403, 'Only the person who wrote a note can take a file off it.']);
    // Ten is the most.
    for (let i = 0; i < 9; i += 1) expect((await call('designer', 'POST', `/v1/notes/${note}/files`, { fileId: await file('designer', 'document', `page-${i}.pdf`) })).statusCode).toBe(200);
    expect(await refused('designer', await file('designer', 'document', 'eleventh.pdf'))).toEqual([400, 'A note takes at most 10 files. Remove one to attach another.']);
    expect((await owner<{ n: number }[]>`select count(*)::int as n from notepad_note_files where note_id = ${note}::uuid`)[0]?.n).toBe(10);
    // Removing the note removes its links, not the files.
    expect((await call('designer', 'DELETE', `/v1/notes/${note}`)).statusCode).toBe(200);
    expect((await owner`select 1 from notepad_note_files where note_id = ${note}::uuid`).length).toBe(0);
    expect((await owner`select 1 from org_files where id = ${mine}::uuid`).length).toBe(1);
  });
});
