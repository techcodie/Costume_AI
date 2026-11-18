/**
 * UPDATE 5 · PROMPT 4 — the organisation's knowledge on the server (0121).
 *
 * Pinned here:
 *   - each collection round-trips in the screen's own shape (tags as typed,
 *     a folder named by its client id, '' for unset);
 *   - two people saving the same collection never delete each other's rows;
 *   - an item can be sent alone with its position in the whole list;
 *   - removing a folder removes its videos and their files; removing an own
 *     term removes its notes and pictures and their files;
 *   - every refusal names the item, the field and why, and writes nothing;
 *   - another organisation's files and rows are refused or invisible (404);
 *   - a preference is the signed-in person's own;
 *   - importing kept items twice changes nothing the second time.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b4b4';
const OTHER = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const storage = createS3Storage(TEST_STORAGE);

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const put = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'PUT', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });
const k = (c: string) => `/v1/knowledge/${c}`;
type Kept = Record<string, unknown> & { id: string };
const part = (body: unknown, name: string): Kept[] => ((body as Record<string, Kept[]>)[name] ?? []);

async function fileRow(org: string, user: string, kind: string, contentType: string): Promise<{ id: string; key: string }> {
  const bytes = new TextEncoder().encode(`${kind}-${randomUUID()}`);
  const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const key = storageKeyFor(org, 'org', sha);
  await storage.put(key, bytes, contentType);
  const [f] = await owner<{ id: string }[]>`
    insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${org}, ${kind}, ${key}, ${sha}, ${bytes.length}, ${contentType}, ${`${kind}.bin`}, ${user}::uuid) returning id`;
  return { id: f?.id ?? '', key };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Knowledge Co')`;
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['assistant', ORG, 'designer'], ['outsider', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@knowledge.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the knowledge base', () => {
  it('folders and articles round-trip in the screen’s shape, an article naming its folder by client id', async () => {
    const r = await put('designer', k('knowledge-base'), {
      folders: { items: [{ id: 'f-period', name: 'Period wear', category: 'Research' }], removed: [] },
      articles: { items: [{ id: 'a-1', folderId: 'f-period', title: 'Angrakha cuts', body: 'Overlap left over right.', tags: 'cut, pattern, cut' }], removed: [] },
    });
    expect(r.statusCode, r.body).toBe(200);
    const [a] = part(r.json(), 'articles');
    expect(a).toMatchObject({ id: 'a-1', folderId: 'f-period', title: 'Angrakha cuts', body: 'Overlap left over right.', tags: 'cut, pattern, cut' });
    expect(typeof a?.['updatedAt']).toBe('string');
    expect(part(r.json(), 'folders')).toHaveLength(1);
  });

  it('a second person’s save does not delete the first person’s new article', async () => {
    const mine = part((await get('designer', k('knowledge-base'))).json(), 'articles');
    // The assistant read the base before the designer's next article, and saves an edit of what they saw.
    await put('designer', k('knowledge-base'), { articles: { items: [{ id: 'a-2', folderId: 'f-period', title: 'Lehenga panels', body: '', tags: '' }], removed: [] } });
    const r = await put('assistant', k('knowledge-base'), { articles: { items: mine.map((a) => ({ ...a, title: `${String(a['title'])} (checked)` })), removed: [] } });
    expect(r.statusCode, r.body).toBe(200);
    const ids = part(r.json(), 'articles').map((a) => a.id).sort();
    expect(ids).toEqual(['a-1', 'a-2']);
  });

  it('one article sent alone keeps the position it was given in the whole list', async () => {
    await put('designer', k('knowledge-base'), { articles: { items: [{ id: 'a-2', folderId: 'f-period', title: 'Lehenga panels', position: 0 }, { id: 'a-1', folderId: 'f-period', title: 'Angrakha cuts', position: 1 }], removed: [] } });
    const r = await put('designer', k('knowledge-base'), { articles: { items: [{ id: 'a-1', folderId: 'f-period', title: 'Angrakha cuts, revised', position: 1 }], removed: [] } });
    expect(part(r.json(), 'articles').map((a) => a.id)).toEqual(['a-2', 'a-1']);
  });

  it('refuses an article in a folder that is not here, naming the item and the field, and writes nothing', async () => {
    const before = part((await get('designer', k('knowledge-base'))).json(), 'articles').length;
    const r = await put('designer', k('knowledge-base'), { articles: { items: [{ id: 'a-3', folderId: 'f-nowhere', title: 'Lost' }, { id: 'a-4', folderId: 'f-period', title: 'Kept?' }], removed: [] } });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'a-3: folderId names a folder that is not in this studio' });
    expect(part((await get('designer', k('knowledge-base'))).json(), 'articles')).toHaveLength(before);
  });

  it('another organisation sees none of it, and cannot name one of its folders', async () => {
    expect(part((await get('outsider', k('knowledge-base'), OTHER)).json(), 'folders')).toEqual([]);
    const r = await put('outsider', k('knowledge-base'), { articles: { items: [{ id: 'x-1', folderId: 'f-period', title: 'Borrowed' }], removed: [] } }, OTHER);
    expect(r.json()).toEqual({ error: 'x-1: folderId names a folder that is not in this studio' });
  });

  it('removing a folder removes its articles', async () => {
    const r = await put('designer', k('knowledge-base'), { folders: { items: [], removed: ['f-period'] } });
    expect(part(r.json(), 'folders')).toEqual([]);
    expect(part(r.json(), 'articles')).toEqual([]);
  });

  it('refuses a part the collection does not have, and a collection that does not exist (404)', async () => {
    expect((await put('designer', k('knowledge-base'), { chapters: { items: [] } })).json()).toEqual({ error: 'knowledge-base has no part called chapters' });
    expect((await get('designer', k('recipes'))).statusCode).toBe(404);
  });
});

describe('the glossary', () => {
  it('an own term, a note on a starter term and a picture on the own term round-trip', async () => {
    const pic = await fileRow(ORG, users['designer'] ?? '', 'picture', 'image/png');
    const term = randomUUID();
    const r = await put('designer', k('glossary'), {
      own: { items: [{ id: term, term: 'Kalidar', category: 'Silhouettes', definition: 'A flared panelled kurta.', onSet: '' }], removed: [] },
      notes: { items: [{ id: 's:khadi', termKey: 's:khadi', note: 'Ask for the handspun.' }], removed: [] },
      pictures: { items: [{ id: pic.id, termKey: `o:${term}`, fileId: pic.id }], removed: [] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'own')[0]).toMatchObject({ id: term, term: 'Kalidar', category: 'Silhouettes', onSet: '' });
    expect(part(r.json(), 'notes')[0]).toMatchObject({ termKey: 's:khadi', note: 'Ask for the handspun.' });
    expect(part(r.json(), 'pictures')[0]).toMatchObject({ termKey: `o:${term}`, fileId: pic.id });
  });

  it('removing an own term removes its notes and pictures, and the picture’s file', async () => {
    const pic = await fileRow(ORG, users['designer'] ?? '', 'picture', 'image/png');
    const term = randomUUID();
    await put('designer', k('glossary'), {
      own: { items: [{ id: term, term: 'Gher', category: 'Silhouettes' }], removed: [] },
      notes: { items: [{ id: `o:${term}`, termKey: `o:${term}`, note: 'Measure the hem.' }], removed: [] },
      pictures: { items: [{ id: pic.id, termKey: `o:${term}`, fileId: pic.id }], removed: [] },
    });
    const r = await put('designer', k('glossary'), { own: { items: [], removed: [term] } });
    expect(part(r.json(), 'notes').some((n) => n['termKey'] === `o:${term}`)).toBe(false);
    expect(part(r.json(), 'pictures').some((p) => p['fileId'] === pic.id)).toBe(false);
    const [f] = await owner`select id from org_files where id = ${pic.id}::uuid`;
    expect(f).toBeUndefined();
    expect(await storage.head(pic.key)).toBeNull();
  });

  it('refuses a note on an own term that is not here, and a picture that is another organisation’s file', async () => {
    const stranger = randomUUID();
    expect((await put('designer', k('glossary'), { notes: { items: [{ id: 'n-x', termKey: `o:${stranger}`, note: 'x' }] } })).json())
      .toEqual({ error: 'n-x: termKey names a term that is not in this studio’s glossary' });
    const theirs = await fileRow(OTHER, users['outsider'] ?? '', 'picture', 'image/png');
    expect((await put('designer', k('glossary'), { pictures: { items: [{ id: 'p-x', termKey: 's:khadi', fileId: theirs.id }] } })).json())
      .toEqual({ error: 'p-x: fileId names a file that is not in this studio' });
  });

  it('a category outside the starter categories is refused by name', async () => {
    const r = await put('designer', k('glossary'), { own: { items: [{ id: randomUUID(), term: 'Mojari', category: 'Shoes' }] } });
    expect(r.statusCode).toBe(400);
    expect(String(r.json().error)).toContain('category must be one of Fabrics');
  });
});

describe('videos, references and inspiration', () => {
  it('a video is a link or an uploaded video, never both; removing its folder removes it and its file', async () => {
    const vid = await fileRow(ORG, users['designer'] ?? '', 'video', 'video/mp4');
    const both = await put('designer', k('videos'), {
      folders: { items: [{ id: 'vf-1', name: 'Talks' }] },
      videos: { items: [{ id: 'v-both', folderId: 'vf-1', title: 'Both', url: 'https://youtu.be/abcdefghijk', fileId: vid.id }] },
    });
    expect(both.json()).toEqual({ error: 'refused by saved_videos_one_source' });
    const r = await put('designer', k('videos'), {
      folders: { items: [{ id: 'vf-1', name: 'Talks' }] },
      videos: { items: [
        { id: 'v-link', folderId: 'vf-1', title: 'Zardozi', url: 'http://example.test/zardozi', fileId: '', fileName: '', note: '' },
        { id: 'v-file', folderId: 'vf-1', title: 'Fitting', url: '', fileId: vid.id, fileName: 'fitting.mp4', note: '' },
      ] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'videos').map((v) => v.id).sort()).toEqual(['v-file', 'v-link']);
    const gone = await put('designer', k('videos'), { folders: { items: [], removed: ['vf-1'] } });
    expect(part(gone.json(), 'videos')).toEqual([]);
    expect((await owner`select id from org_files where id = ${vid.id}::uuid`).length).toBe(0);
  });

  it('a video file must be a video, a reference must be a picture', async () => {
    const pic = await fileRow(ORG, users['designer'] ?? '', 'picture', 'image/png');
    await put('designer', k('videos'), { folders: { items: [{ id: 'vf-2', name: 'Craft' }] } });
    expect((await put('designer', k('videos'), { videos: { items: [{ id: 'v-pic', folderId: 'vf-2', title: 'Wrong', fileId: pic.id }] } })).json())
      .toEqual({ error: 'v-pic: fileId must be a video file' });
    expect((await put('designer', k('references'), { items: { items: [{ id: 'r-none', title: 'Collar' }] } })).json())
      .toEqual({ error: 'r-none: fileId is required' });
    const r = await put('designer', k('references'), { items: { items: [{ id: 'r-1', title: 'Collar', note: '', fileId: pic.id }] } });
    expect(part(r.json(), 'items')[0]).toMatchObject({ id: 'r-1', title: 'Collar', note: '', fileId: pic.id });
  });

  it('an inspiration link round-trips with when it was added; a javascript: link is refused', async () => {
    const r = await put('designer', k('inspiration'), { items: { items: [{ id: 'i-1', url: 'https://www.instagram.com/p/x', caption: 'Drape', category: 'Styling', platform: 'Instagram', fileId: '' }] } });
    expect(part(r.json(), 'items')[0]).toMatchObject({ id: 'i-1', url: 'https://www.instagram.com/p/x', platform: 'Instagram', fileId: '' });
    expect(typeof part(r.json(), 'items')[0]?.['addedAt']).toBe('string');
    // A category of the person's own (the board offers seven and lets them add one).
    const own = await put('designer', k('inspiration'), { items: { items: [{ id: 'i-3', url: 'https://example.test/b', caption: '', category: 'Bridal reels', platform: 'Other', fileId: '', position: 1 }] } });
    expect(part(own.json(), 'items').find((i) => i.id === 'i-3')?.['category']).toBe('Bridal reels');
    expect((await put('designer', k('inspiration'), { items: { items: [{ id: 'i-2', url: 'javascript:alert(1)', category: 'Other', platform: 'Other' }] } })).json())
      .toEqual({ error: 'i-2: url must be a web link (http:// or https://)' });
  });
});

describe('preferences', () => {
  it('are each person’s own: the assistant does not see the designer’s folder', async () => {
    expect((await get('designer', '/v1/me/preferences/research.folder')).json()).toEqual({ value: null });
    expect((await put('designer', '/v1/me/preferences/research.folder', { value: { folderId: 'b-1' } })).json()).toEqual({ value: { folderId: 'b-1' } });
    expect((await get('designer', '/v1/me/preferences/research.folder')).json()).toEqual({ value: { folderId: 'b-1' } });
    expect((await get('assistant', '/v1/me/preferences/research.folder')).json()).toEqual({ value: null });
    expect((await get('outsider', '/v1/me/preferences/research.folder', OTHER)).json()).toEqual({ value: null });
  });

  it('refuses a key that is not lower-case words joined by dots', async () => {
    expect((await get('designer', '/v1/me/preferences/Research..x')).statusCode).toBe(400);
  });
});

describe('importing what a browser kept', () => {
  it('moves folders then articles; the second import changes nothing', async () => {
    const post = (c: string, items: unknown[]) => app.inject({ method: 'POST', url: `/v1/imports/${c}`, headers: h('designer'), payload: { items } });
    const folders = [{ id: 'imp-f', name: 'Imported', category: '', updatedAt: '2026-10-01T00:00:00.000Z' }];
    const articles = [{ id: 'imp-a', folderId: 'imp-f', title: 'From the browser', body: 'Kept text', tags: 'a, b', updatedAt: '2026-10-01T00:00:00.000Z' }];
    expect((await post('kb-folders', folders)).json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
    expect((await post('kb-articles', articles)).json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
    expect((await post('kb-folders', folders)).json()).toEqual({ imported: 0, alreadyThere: 1, refused: [] });
    expect((await post('kb-articles', articles)).json()).toEqual({ imported: 0, alreadyThere: 1, refused: [] });
    const got = part((await get('designer', k('knowledge-base'))).json(), 'articles').find((a) => a.id === 'imp-a');
    expect(got).toMatchObject({ folderId: 'imp-f', body: 'Kept text', tags: 'a, b' });
  });

  it('counts an item it cannot keep, with the reason, and keeps the rest', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/imports/inspiration', headers: h('designer'), payload: { items: [
      { id: 'imp-i1', url: 'https://example.test/one', caption: '', category: 'Styling', platform: 'Other', fileId: '' },
      { id: 'imp-i2', url: '', caption: 'Nothing to point at', category: 'Styling', platform: 'Other', fileId: '' },
    ] } });
    expect(r.json()).toEqual({ imported: 1, alreadyThere: 0, refused: [{ clientId: 'imp-i2', reason: 'refused by inspiration_items_has_source' }] });
  });
});
