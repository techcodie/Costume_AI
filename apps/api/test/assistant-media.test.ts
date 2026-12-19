/**
 * THE ASSISTANT'S VOICE AND PICTURES, THROUGH ITS ROUTES (0235; routes/assistant-media.ts; the contract's last section).
 *
 * Pinned, each by what a customer or an admin would see:
 *   - a question asked by voice comes back with the words Talk says: the passages, no [n]; one typed does not;
 *   - an admin puts up to four pictures on a note, in his order, with captions; the answer that quotes the note
 *     carries them, in the customer's chat and in the admin's Try it, and an answer that quotes nothing carries none;
 *   - the same list saved twice changes nothing and leaves one audit row, not two;
 *   - a file is refused pictures, a fifth picture is refused, a picture nobody uploaded is refused, and a member who
 *     is not an administrator is refused all of it;
 *   - a picture that has been on a mood board is refused with 0227's sentence, and one marked after it was put on the
 *     note is withheld from the customer and shown to the admin as withheld, and the note cannot be saved with it,
 *     even unchanged;
 *   - deleting the note deletes its pictures.
 *
 * Every library text here is invented for the test. Written against a database; not run in the session that wrote it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer, REFERENCE_ONLY_SENTENCE } from '../src/app.js';
import type { AssistantAdminState, AssistantItem, AssistantItemPicture, AssistantReply, AssistantReplyMedia } from '../src/assistant/contract.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';
const STUDIO = 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b6b6';
const BASE = '/v1/admin/cms/assistant';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'member', { id: string; org: string }> = { boss: { id: '', org: HOME }, member: { id: '', org: STUDIO } };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
const anyoneAsk = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/v1/assistant/chat', payload });
type Answer = AssistantReply & AssistantReplyMedia;

const audits = async (target: string): Promise<number> =>
  Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = 'assistant.item_pictures' and target_id = ${target}`)[0]?.n ?? '-1');

/** A picture the CMS stored, as POST /v1/admin/cms/images records one; the bytes themselves are not needed here. */
let pictures = 0;
const stored = async (): Promise<string> => {
  pictures += 1;
  const sha = pictures.toString(16).padStart(64, 'c');
  await owner`insert into cms_images (sha256, content_type, byte_size, purpose, created_by) values (${sha}, 'image/png', 100, 'assistant_note', ${who.boss.id}::uuid)`;
  return sha;
};

let projectId = '';
let noteId = '';
let fileId = '';
const WORDS = 'Zarbelt cuffs are stitched twice at the wrist. A zarbelt cuff takes a narrow hem.';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Indigo Thread Studio')`;
  for (const [k, admin] of [['boss', true], ['member', false]] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@assistant-media.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${k === 'member' ? 'owner' : 'designer'})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  const s = (await as('boss', 'GET', BASE)).json() as AssistantAdminState;
  projectId = s.projects[0]?.id ?? '';
  const note = await as('boss', 'POST', `${BASE}/items`, { projectId, title: 'Zarbelt cuffs', text: WORDS, places: ['all'] });
  expect(note.statusCode, note.body).toBe(201);
  noteId = (note.json() as AssistantItem).id;
  const file = await as('boss', 'POST', `${BASE}/items/file`, {
    projectId, places: ['all'], file: { name: 'hems.txt', type: 'text/plain', data: Buffer.from('A quorlin seam hides its stitches inside the fold.').toString('base64') },
  });
  expect(file.statusCode, file.body).toBe(201);
  fileId = (file.json() as AssistantItem).id;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('Talk', () => {
  it('a question asked by voice comes back with the passages to say, with no [n]', async () => {
    const r = await anyoneAsk({ question: 'How are zarbelt cuffs stitched?', talk: true });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as Answer;
    expect(a.kind).toBe('answer');
    expect(a.spoken?.text).toBe(a.passages.map((p) => p.text).join(' '));
    expect(a.spoken?.text).not.toMatch(/\[\d+\]/);
  });

  it('a typed question carries nothing to say, and a fixed line is said as it is shown', async () => {
    expect('spoken' in (await anyoneAsk({ question: 'How are zarbelt cuffs stitched?' })).json()).toBe(false);
    const hi = (await anyoneAsk({ question: 'hi', talk: true })).json() as Answer;
    expect(hi.kind).toBe('greet');
    expect(hi.spoken?.text).toBe(hi.text);
  });
});

describe('a note’s pictures', () => {
  let front = '';
  let back = '';

  it('are put on the note in the admin’s order, with captions, and read back so', async () => {
    front = await stored();
    back = await stored();
    const r = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: back, caption: '  Back,   with the hem  ' }, { sha256: front, caption: null }] });
    expect(r.statusCode, r.body).toBe(200);
    const want: AssistantItemPicture[] = [
      { sha256: back, position: 0, caption: 'Back, with the hem', withheld: false },
      { sha256: front, position: 1, caption: null, withheld: false },
    ];
    expect(r.json()).toEqual(want);
    expect((await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json()).toEqual(want);
    expect(await audits(noteId)).toBe(1);
  });

  it('the same list again changes nothing and is not audited twice', async () => {
    const r = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: back, caption: 'Back, with the hem' }, { sha256: front, caption: null }] });
    expect(r.statusCode, r.body).toBe(200);
    expect(await audits(noteId)).toBe(1);
  });

  it('go with an answer that quotes the note, by the note’s id, in its order', async () => {
    const a = (await anyoneAsk({ question: 'How are zarbelt cuffs stitched?' })).json() as Answer;
    expect(a.sources.map((s) => s.itemId)).toContain(noteId);
    expect(a.pictures).toEqual([
      { itemId: noteId, sha256: back, position: 0, caption: 'Back, with the hem' },
      { itemId: noteId, sha256: front, position: 1, caption: null },
    ]);
  });

  it('go with the admin’s Try it answer too, as a customer would get them, and nothing is said', async () => {
    const r = await as('boss', 'POST', `${BASE}/try`, { question: 'How are zarbelt cuffs stitched?' });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as Answer;
    expect(a.pictures).toEqual([
      { itemId: noteId, sha256: back, position: 0, caption: 'Back, with the hem' },
      { itemId: noteId, sha256: front, position: 1, caption: null },
    ]);
    expect('spoken' in a).toBe(false);
  });

  it('an answer that quotes no note with pictures carries none', async () => {
    const a = (await anyoneAsk({ question: 'What is a quorlin?' })).json() as Answer;
    expect(a.kind).toBe('answer');
    expect(a.sources.map((s) => s.itemId)).not.toContain(noteId);
    expect('pictures' in a).toBe(false);
    expect('pictures' in (await anyoneAsk({ question: 'hi' })).json()).toBe(false);
  });

  it('refuses a file, a fifth picture, a picture nobody uploaded, the same picture twice and a caption over 200 characters', async () => {
    const one = await stored();
    const file = await as('boss', 'PUT', `${BASE}/items/${fileId}/pictures`, { pictures: [{ sha256: one, caption: null }] });
    expect(file.statusCode).toBe(400);
    expect(file.json()).toEqual({ error: 'Pictures go on notes. Write a note about this file and add the pictures to it.' });
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => stored()));
    expect((await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: five.map((sha256) => ({ sha256, caption: null })) })).statusCode).toBe(400);
    const nobody = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: 'e'.repeat(64), caption: null }] });
    expect(nobody.statusCode).toBe(400);
    expect(nobody.json()).toEqual({ error: 'That image was not uploaded. Choose it again.' });
    const twice = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: one, caption: null }, { sha256: one, caption: 'Again' }] });
    expect(twice.statusCode).toBe(400);
    const long = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: one, caption: 'x'.repeat(201) }] });
    expect(long.statusCode).toBe(400);
    // Nothing above changed the note's two pictures.
    expect(((await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json() as AssistantItemPicture[]).map((p) => p.sha256)).toEqual([back, front]);
    expect((await as('boss', 'GET', `${BASE}/items/00000000-0000-4000-8000-000000000000/pictures`)).statusCode).toBe(404);
  });

  it('refuses a member who is not an administrator, reading or writing', async () => {
    expect((await as('member', 'GET', `${BASE}/items/${noteId}/pictures`)).statusCode).toBe(403);
    expect((await as('member', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [] })).statusCode).toBe(403);
  });
});

describe('a reference-only picture (0227)', () => {
  it('is refused when it is put on a note, with 0227’s sentence', async () => {
    const pinned = await stored();
    await owner`insert into reference_only_pictures (sha256, origin) values (${pinned}, 'moodboard')`;
    const r = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: [{ sha256: pinned, caption: 'Pinned' }] });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json()).toEqual({ error: REFERENCE_ONLY_SENTENCE, code: 'reference_only' });
  });

  it('marked after it was put on the note, is withheld from the customer and shown to the admin as withheld', async () => {
    const current = (await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json() as AssistantItemPicture[];
    const first = current[0];
    expect(first, 'the note has no pictures to mark').toBeDefined();
    await owner`insert into reference_only_pictures (sha256, origin) values (${first?.sha256 ?? ''}, 'moodboard')`;
    const admin = (await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json() as AssistantItemPicture[];
    expect(admin.map((p) => [p.sha256, p.withheld])).toEqual(current.map((p, i) => [p.sha256, i === 0]));
    const a = (await anyoneAsk({ question: 'How are zarbelt cuffs stitched?' })).json() as Answer;
    expect((a.pictures ?? []).map((p) => p.sha256)).toEqual(current.slice(1).map((p) => p.sha256));
  });

  it('a note holding a withheld picture cannot be saved with it, even unchanged', async () => {
    const current = (await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json() as AssistantItemPicture[];
    expect(current.some((p) => p.withheld), 'no picture on the note is withheld').toBe(true);
    const r = await as('boss', 'PUT', `${BASE}/items/${noteId}/pictures`, { pictures: current.map((p) => ({ sha256: p.sha256, caption: p.caption })) });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json()).toEqual({ error: REFERENCE_ONLY_SENTENCE, code: 'reference_only' });
    expect((await as('boss', 'GET', `${BASE}/items/${noteId}/pictures`)).json()).toEqual(current);
  });
});

describe('deleting the note', () => {
  it('deletes its pictures with it', async () => {
    const before = Number((await owner<{ n: string }[]>`select count(*)::text as n from assistant_item_images where item_id = ${noteId}::uuid`)[0]?.n ?? '-1');
    expect(before).toBeGreaterThan(0);
    expect((await as('boss', 'DELETE', `${BASE}/items/${noteId}`)).statusCode).toBe(200);
    const after = Number((await owner<{ n: string }[]>`select count(*)::text as n from assistant_item_images where item_id = ${noteId}::uuid`)[0]?.n ?? '-1');
    expect(after).toBe(0);
  });
});
