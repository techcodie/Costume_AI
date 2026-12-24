/**
 * SAVED CHATS, A VISITOR'S FILES AND PAGE READING (0244; routes/assistant-chats.ts; assistant/chats.ts).
 *
 * Pinned, each by what a visitor or a member would see:
 *   - a page's key, a visitor's hash, and the full-text query are what the rules say, and the page's text is
 *     quoted first, marked as the page's;
 *   - a question that names no chat and sends no page is answered as before, and nothing is kept;
 *   - a question with `chatId: null` starts a chat on that page, and the next one is added to it; coming back to the
 *     page opens it, with its lines in order;
 *   - a visitor's file goes to storage by a presigned address, is read in the background to `ready` with its pages,
 *     is quoted with its page, and its text can be had back;
 *   - on another page the file is not searched while the website says "only that page", and is once it says
 *     "the whole website"; "only this page" leaves the library out;
 *   - another visitor, and a member, see none of it; a member's chats are theirs on any device;
 *   - a file over the limit is refused before and after it is uploaded; deleting a chat deletes its file;
 *   - an expired chat is gone from the list, and the cleanup deletes it.
 *
 * Every text here is invented for the test.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { chatKeyOf, fileItems, fileQuery, pageItem, pageKeyOf, pieces, visitorHash } from '../src/assistant/chats.js';
import type { AssistantChat, AssistantChatFile, AssistantChatFileStarted, AssistantChatsState } from '../src/assistant/chats-contract.js';
import type { AssistantReply } from '../src/assistant/contract.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME_ORG = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4';
const VISITOR = 'visitor-aaaaaaaaaaaaaaaa';
const OTHER = 'visitor-bbbbbbbbbbbbbbbb';

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
const storage = createS3Storage(TEST_STORAGE);

type Reply = AssistantReply & { chat?: { id: string; title: string; pageKey: string } };

const ask = async (body: Record<string, unknown>, who: { visitor?: string; member?: string } = { visitor: VISITOR }): Promise<{ status: number; body: Reply & { error?: string } }> => {
  const r = await app.inject({
    method: 'POST', url: '/v1/assistant/chat', payload: body,
    headers: {
      ...(who.visitor === undefined ? {} : { 'x-assistant-visitor': who.visitor }),
      ...(who.member === undefined ? {} : { authorization: `Bearer ${app.jwt.sign({ sub: who.member })}` }),
    },
  });
  return { status: r.statusCode, body: r.json() as Reply & { error?: string } };
};
const chats = async (method: 'GET' | 'POST' | 'DELETE', url: string, who: { visitor?: string; member?: string } = { visitor: VISITOR }, payload?: Record<string, unknown>) =>
  app.inject({
    method, url: `/v1/chats/home${url}`,
    headers: {
      ...(who.visitor === undefined ? {} : { 'x-assistant-visitor': who.visitor }),
      ...(who.member === undefined ? {} : { authorization: `Bearer ${app.jwt.sign({ sub: who.member })}` }),
    },
    ...(payload === undefined ? {} : { payload }),
  });
const admin = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: boss })}`, 'x-org-id': HOME_ORG }, ...(payload === undefined ? {} : { payload }),
});
const state = async (path: string, who: { visitor?: string; member?: string } = { visitor: VISITOR }): Promise<AssistantChatsState> => {
  const r = await chats('GET', `?path=${encodeURIComponent(path)}`, who);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantChatsState;
};
const setPrefs = async (over: Record<string, unknown>): Promise<void> => {
  const r = await admin('PUT', '/v1/admin/cms/assistant/chat-prefs', {
    chatsPer: 'page', keepDays: 30, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50, look: {}, ...over,
  });
  expect(r.statusCode, r.body).toBe(200);
};

/** 0245: the home website's "Write answers with AI" switch, its other answer settings as they default. */
async function writing(on: boolean): Promise<void> {
  const r = await admin('PUT', '/v1/admin/cms/assistant/outputs', {
    aiAnswers: on, longAs: 'ask', longPages: 20, capUsd: 10,
    letterhead: { company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true, footer: '', signOff: '', confidential: '' },
  });
  expect(r.statusCode, r.body).toBe(200);
}

/** A visitor adds a text file to a chat (null: a new one) on `path`, and waits until it is read. */
async function addFile(chatId: string | null, path: string, name: string, text: string): Promise<{ chat: string; file: AssistantChatFile }> {
  const bytes = Buffer.from(text, 'utf8');
  const r = await chats('POST', '/files', { visitor: VISITOR }, { chatId, path, name, type: 'text/plain', size: bytes.length });
  expect(r.statusCode, r.body).toBe(201);
  const started = r.json() as AssistantChatFileStarted;
  expect(started.file.status).toBe('waiting');
  const put = await fetch(started.upload.url, { method: 'PUT', body: bytes });
  expect(put.status).toBe(200);
  const done = await chats('POST', `/files/${started.file.id}/uploaded`);
  expect(done.statusCode, done.body).toBe(200);
  expect((done.json() as AssistantChatFile).status).toBe('reading');
  let f = done.json() as AssistantChatFile;
  for (let i = 0; i < 100 && (f.status === 'reading' || f.status === 'waiting'); i += 1) {
    await new Promise((r2) => setTimeout(r2, 100));
    f = (await chats('GET', `/files/${started.file.id}`)).json() as AssistantChatFile;
  }
  return { chat: started.chat.id, file: f };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME_ORG}, ${HOME_ORG}, 'Platform Home')`;
  boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('boss@chats.test', 'Person boss', true, now(), 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME_ORG}, ${boss}::uuid, 'designer')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  // The home library has one note, so the corner is on.
  const s = await admin('GET', '/v1/admin/cms/assistant');
  const project = (s.json() as { projects: { id: string }[] }).projects[0]?.id ?? '';
  const note = await admin('POST', '/v1/admin/cms/assistant/items', { projectId: project, title: 'Velvetine care', text: 'Velvetine drapes best when cut on the bias for a gown.', places: ['all'] });
  expect(note.statusCode, note.body).toBe(201);
  // 0245: these tests read the quoted replies; one below turns writing with AI on for itself.
  await writing(false);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the rules', () => {
  it('a page key, a chat key, a visitor, a query', () => {
    expect(pageKeyOf('/shop/?a=1#x')).toBe('/shop');
    expect(pageKeyOf('//shop//sneakers/')).toBe('/shop/sneakers');
    expect(pageKeyOf('/')).toBe('/');
    expect(pageKeyOf('not a path')).toBe('/');
    expect(chatKeyOf({ chatsPer: 'site' }, '/shop')).toBe('*');
    expect(chatKeyOf({ chatsPer: 'page' }, '/shop/')).toBe('/shop');
    expect(visitorHash(VISITOR)).toMatch(/^[0-9a-f]{64}$/);
    expect(visitorHash('short')).toBeNull();
    expect(visitorHash('has spaces in it, sixteen+')).toBeNull();
    // His stop words out, his suffixes cut, each a prefix; nothing a visitor types reaches the syntax.
    expect(fileQuery('What is the refund policy for shipped parcels?')).toBe('refund:* | policy:* | shipp:* | parcel:*');
    expect(fileQuery('!!! & | :* ()')).toBe('');
    // "ing" is three letters and all ending: cut to nothing, it is left out rather than sent as an empty prefix.
    expect(fileQuery('ing')).toBe('');
    expect(fileQuery('ing fabric')).toBe('fabric:*');
    expect(pieces('word '.repeat(1000)).every((p) => p.length <= 2000)).toBe(true);
  });

  it('the page is one more source, ahead on the same words, and says it is the page', () => {
    const item = pageItem({ text: 'Our studio opens at nine.\nFittings take an hour.', title: 'Visit us' });
    expect(item).toMatchObject({ id: null, title: 'This page: Visit us', from: 'page', boost: 0.5 });
    expect(item?.passages.length).toBeGreaterThan(0);
    expect(pageItem({ text: '   ' })).toBeNull();
    expect(pageItem('not an object')).toBeNull();
    const files = fileItems([
      { fileId: 'f1', name: 'a.pdf', page: 3, position: 9, text: 'one' },
      { fileId: 'f2', name: 'b.pdf', page: 1, position: 0, text: 'two' },
      { fileId: 'f1', name: 'a.pdf', page: 7, position: 20, text: 'three' },
    ]);
    expect(files.map((f) => [f.title, f.passages, f.pages])).toEqual([['a.pdf', ['one', 'three'], [3, 7]], ['b.pdf', ['two'], [1]]]);
  });
});

describe('a visitor\'s chats', () => {
  let first = '';

  it('a question with no chat and no page is answered as before, and nothing is kept', async () => {
    const r = await ask({ question: 'How does velvetine drape?', path: '/scene' });
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe('answer');
    expect(r.body.chat).toBeUndefined();
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from assistant_chats`;
    expect(n?.n).toBe(0);
  });

  it('the page\'s own text is quoted first, marked as the page, and kept only as the reply showed it', async () => {
    const r = await ask({ question: 'When do fittings start?', path: '/visit', chatId: null, page: { text: 'Fittings start at nine every morning. Bring your shoes.\nThe car park is behind the hall. Tea is served at four.', title: 'Visit us' } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.kind).toBe('answer');
    expect(r.body.sources[0]).toMatchObject({ n: 1, title: 'This page: Visit us', itemId: null, from: 'page' });
    expect(r.body.chat).toMatchObject({ pageKey: '/visit', title: 'When do fittings start?' });
    first = r.body.chat?.id ?? '';
    // A second question joins the same chat.
    const again = await ask({ question: 'How does velvetine drape?', path: '/visit', chatId: first });
    expect(again.body.chat?.id).toBe(first);
    const s = await state('/visit');
    expect(s.signedIn).toBe(false);
    expect(s.current?.id).toBe(first);
    expect(s.current?.messages.map((m) => [m.position, m.role])).toEqual([[0, 'visitor'], [1, 'bot'], [2, 'visitor'], [3, 'bot']]);
    expect(s.current?.messages[1]?.sources?.passages[0]?.text).toContain('Fittings start at nine');
    // The page's whole text is not kept: only the passage the reply showed.
    const [kept] = await owner<{ all: string }[]>`select string_agg(text || coalesce(sources::text, ''), ' ') as all from assistant_chat_messages`;
    expect(kept?.all).not.toContain('car park');
    // Another page has no chat yet; another visitor sees none of it.
    expect((await state('/elsewhere')).current).toBeNull();
    expect((await state('/visit', { visitor: OTHER })).chats).toEqual([]);
    expect((await chats('GET', `/${first}`, { visitor: OTHER })).statusCode).toBe(404);
    // With no visitor id at all, nothing can be kept.
    expect((await ask({ question: 'When do fittings start?', path: '/visit', chatId: null }, {})).status).toBe(400);
  });

  it('written with AI (0245): the page is the first source the writer reads, and the chat keeps the reply as written', async () => {
    const WRITER = 'visitor-cccccccccccccccc';
    await writing(true);
    try {
      const r = await ask({ question: 'When do fittings start?', path: '/written', chatId: null, page: { text: 'Fittings start at nine every morning. Bring your shoes.', title: 'Visit us' } }, { visitor: WRITER });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const written = r.body as Reply & { writtenBy?: string; paragraphs?: { text: string; sources: number[] }[] };
      expect(written.writtenBy).toBe('ai');
      expect(written.sources[0]).toMatchObject({ n: 1, title: 'This page: Visit us', itemId: null, from: 'page' });
      // The fake writer names each source it was sent, in order: the page's text went first, as S1.
      expect(written.paragraphs?.[0]?.text).toContain('S1 (This page');
      const kept = (await state('/written', { visitor: WRITER })).current?.messages[1]?.sources;
      expect(kept?.writtenBy).toBe('ai');
      expect(kept?.paragraphs).toEqual(written.paragraphs);
      expect(kept?.sources[0]).toMatchObject({ from: 'page' });
    } finally {
      await writing(false);
    }
  });

  it('a visitor\'s file is read in the background, quoted with its page, and its text can be had back', async () => {
    const text = 'Cover sheet for the order.\fThe saffron dupatta ships folded in muslin.\fReturns are taken within ten days.';
    const { chat, file } = await addFile(first, '/visit', 'order notes.txt', text);
    expect(chat).toBe(first);
    expect(file).toMatchObject({ status: 'ready', pagesDone: 3, pagesTotal: 3, reason: null });
    expect(file.passages).toBeGreaterThan(0);
    const r = await ask({ question: 'How is the saffron dupatta shipped?', path: '/visit', chatId: first });
    expect(r.body.kind).toBe('answer');
    expect(r.body.sources).toContainEqual({ n: 1, title: 'order notes.txt', itemId: null, page: 2 });
    const t = await chats('GET', `/files/${file.id}/text`);
    expect(t.statusCode).toBe(200);
    expect(t.headers['content-disposition']).toBe('attachment; filename="order notes.txt"');
    expect(t.body).toContain('[Page 2]');
    expect(t.body).toContain('saffron dupatta');
    expect((await chats('GET', `/files/${file.id}/text`, { visitor: OTHER })).statusCode).toBe(404);

    // Another page: the file is not searched while files work only where they were added…
    const away = await ask({ question: 'How is the saffron dupatta shipped?', path: '/other', chatId: null });
    expect(away.body.kind).not.toBe('answer');
    // …and is once the website says the whole website.
    await setPrefs({ filesOn: 'site' });
    const now = await ask({ question: 'How is the saffron dupatta shipped?', path: '/other', chatId: away.body.chat?.id ?? null });
    expect(now.body.kind).toBe('answer');
    expect(now.body.sources[0]?.title).toBe('order notes.txt');
    // "Only this page" leaves the library out.
    await setPrefs({ answerFrom: 'only' });
    const only = await ask({ question: 'How does velvetine drape?', path: '/visit', chatId: first, page: { text: 'Fittings start at nine.' } });
    expect(only.body.kind).not.toBe('answer');
    await setPrefs({});
  });

  it('refuses a file over the limit before and after it is uploaded, and photos', async () => {
    const big = await chats('POST', '/files', { visitor: VISITOR }, { chatId: first, path: '/visit', name: 'book.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 });
    expect(big.statusCode).toBe(413);
    const photo = await chats('POST', '/files', { visitor: VISITOR }, { chatId: first, path: '/visit', name: 'scan.jpg', type: 'image/jpeg', size: 100 });
    expect(photo.statusCode).toBe(400);
    expect((photo.json() as { error: string }).error).toContain('Scanned pages and photos can\'t be read yet');
    // Declared small, sent big: refused once the bytes are in, and the bytes deleted.
    const r = await chats('POST', '/files', { visitor: VISITOR }, { chatId: first, path: '/visit', name: 'liar.txt', type: 'text/plain', size: 10 });
    const started = r.json() as AssistantChatFileStarted;
    await fetch(started.upload.url, { method: 'PUT', body: Buffer.alloc(5 * 1024 * 1024 + 10, 97) });
    const done = (await chats('POST', `/files/${started.file.id}/uploaded`)).json() as AssistantChatFile;
    expect(done).toMatchObject({ status: 'failed', reason: 'This file is over 5 MB, the largest this chat takes.' });
    expect(await storage.head(`assistant-chats/${(await owner<{ id: string }[]>`select id from assistant_websites where home`)[0]?.id ?? ''}/${started.file.id}`)).toBeNull();
  });

  it('a member\'s chats are theirs, and a visitor\'s are not theirs', async () => {
    const r = await ask({ question: 'How does velvetine drape?', path: '/visit', chatId: null }, { member: boss });
    expect(r.body.chat?.id).toBeDefined();
    const mine = await state('/visit', { member: boss });
    expect(mine.signedIn).toBe(true);
    expect(mine.chats.map((c) => c.id)).toEqual([r.body.chat?.id]);
    expect((await chats('GET', `/${first}`, { member: boss })).statusCode).toBe(404);
  });

  it('deleting a chat deletes its file; an expired chat is gone, and the cleanup deletes it', async () => {
    const before = (await chats('GET', `/${first}`)).json() as AssistantChat;
    const key = (await owner<{ k: string }[]>`select storage_key as k from assistant_chat_files where chat_id = ${first}::uuid and status = 'ready'`)[0]?.k ?? '';
    expect(before.files.length).toBeGreaterThan(0);
    expect(await storage.head(key)).not.toBeNull();
    expect((await chats('DELETE', `/${first}`)).json()).toEqual({ removed: true });
    expect((await chats('GET', `/${first}`)).statusCode).toBe(404);
    expect(await storage.head(key)).toBeNull();

    const r = await ask({ question: 'How does velvetine drape?', path: '/old', chatId: null });
    const old = r.body.chat?.id ?? '';
    await owner`update assistant_chats set expires_at = now() - interval '1 minute', created_at = now() - interval '2 days' where id = ${old}::uuid`;
    expect((await state('/old')).chats.some((c) => c.id === old)).toBe(false);
    const [swept] = await owner<{ v: { chats: number } }[]>`select app.assistant_chats_expire(50) as v`;
    expect(swept?.v.chats).toBe(1);
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from assistant_chats where id = ${old}::uuid`;
    expect(left?.n).toBe(0);
  });

  it('the admin\'s choices are checked, and a look keeps only what it may hold', async () => {
    const bad = await admin('PUT', '/v1/admin/cms/assistant/chat-prefs', { chatsPer: 'page', keepDays: 0, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50, look: {} });
    expect(bad.statusCode).toBe(400);
    const look = await admin('PUT', '/v1/admin/cms/assistant/chat-prefs', {
      chatsPer: 'site', keepDays: 7, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50,
      look: { accent: '#9A2A12', font: 'Georgia, serif', corners: 'round', side: 'left', theme: 'dark', useSite: false },
    });
    expect(look.statusCode, look.body).toBe(200);
    expect(look.json()).toMatchObject({ chatsPer: 'site', keepDays: 7, look: { accent: '#9a2a12', font: 'Georgia, serif', corners: 'round', side: 'left', theme: 'dark', useSite: false } });
    expect((await admin('PUT', '/v1/admin/cms/assistant/chat-prefs', { chatsPer: 'page', keepDays: 7, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50, look: { accent: 'red' } })).statusCode).toBe(400);
    // One chat for the whole website: every page opens it.
    expect((await state('/anything')).pageKey).toBe('*');
    await setPrefs({});
  });
});
