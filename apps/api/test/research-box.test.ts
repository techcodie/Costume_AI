/**
 * THE RESEARCH BOX (sir's 30 November file) — Attach, Search books, YouTube
 * research and Web sources, on the search and on the answer.
 *
 * Pinned here:
 *   - a kept file's text is read once and what it came to is recorded: a PDF
 *     by its pages, a Word document as text with no pages claimed, a picture
 *     or a damaged file as having none — never guessed;
 *   - a book is searched only when asked, and cited by its page;
 *   - an attachment is read for its question, its passages first, and its
 *     first passage when nothing in it matches;
 *   - the web is searched only with a key, through the guarded GET with the
 *     key in its header, its results plain text with their links — and a
 *     server without a key says so instead of answering;
 *   - a YouTube link brings the video's title from oEmbed and the lines of a
 *     transcript the studio keeps for it; a link that is not YouTube is refused;
 *   - removing a book removes its file and its bytes; a viewer cannot add one;
 *     another organisation's document cannot be attached.
 *
 * The answer model is the FAKE, which cites the first two sources it is sent.
 * The web and YouTube are a local server standing in for both, reached the way
 * the link importer's tests reach theirs (MOODBOARD_FETCH_TEST_ORIGIN).
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import PDFDocument from 'pdfkit';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { DOCX_TYPE, docxText, extractText, toPassages, PASSAGE_CHARS } from '../src/research/extract.js';
import { WEB_OFF } from '../src/research/web.js';
import { sniffType } from '../src/routes/files.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const OTHER = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';
const VIDEO = 'abcDEF12345';

let app: FastifyInstance;
let appOff: FastifyInstance;
let owner: postgres.Sql;
let fake: http.Server;
const users: Record<string, string> = {};
const heard: { host: string; path: string; token: string | null }[] = [];

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, path: string, org = ORG, on = app) => on.inject({ method: 'GET', url: path, headers: h(who, org) });
const post = (who: string, path: string, payload: unknown, org = ORG, on = app) => on.inject({ method: 'POST', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function pdf(pages: readonly string[]): Promise<Uint8Array> {
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));
  for (const p of pages) { doc.addPage(); doc.fontSize(12).text(p); }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

/** A zip of deflated entries, as Word writes one. */
function zip(files: readonly (readonly [string, string])[]): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8');
    const comp = deflateRawSync(data);
    const n = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
    parts.push(local, n, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

const docx = (paragraphs: readonly string[]): Uint8Array => zip([
  ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p.replace(/&/g, '&amp;')}</w:t></w:r></w:p>`).join('')}<w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r></w:p></w:body></w:document>`],
]);

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);

/** Upload as every file is uploaded, then read it for research. */
async function addDocument(who: string, bytes: Uint8Array, contentType: string, name: string, kind: 'attachment' | 'book', org = ORG): Promise<{ id: string; textState: string; passages: number; pagesKnown: boolean; fileId: string; title: string }> {
  const claim = { kind: 'document', projectId: null, sha256: sha(bytes), byteSize: bytes.length, contentType, name };
  const pre = await post(who, '/v1/files/presign', claim, org);
  expect(pre.statusCode, pre.body).toBe(200);
  const put = await fetch(pre.json().uploadUrl as string, { method: 'PUT', body: bytes.slice().buffer });
  expect(put.ok).toBe(true);
  const conf = await post(who, '/v1/files/confirm', claim, org);
  expect(conf.statusCode, conf.body).toBe(201);
  const r = await post(who, '/v1/research/documents', { fileId: conf.json().file.id, kind }, org);
  expect([200, 201], r.body).toContain(r.statusCode);
  return r.json().document as { id: string; textState: string; passages: number; pagesKnown: boolean; fileId: string; title: string };
}

interface Source { kind: string; id: string; title: string; excerpt: string; href: string; hits: number; label?: string }
interface Searched { words: string[]; sources: Source[]; web: { state: string; message?: string; provider?: string; count?: number }; books: { count: number } | null; attachments: { id: string; textState: string }[]; youtube: unknown }

async function search(query: string, on = app): Promise<Searched> {
  const r = await get('designer', `/v1/research/search?${query}`, ORG, on);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Searched;
}

beforeAll(async () => {
  fake = http.createServer((req, res) => {
    const host = String(req.headers['x-original-host'] ?? '');
    const path = req.url ?? '';
    heard.push({ host, path, token: typeof req.headers['x-subscription-token'] === 'string' ? req.headers['x-subscription-token'] : null });
    if (host === 'api.search.brave.com' && path.startsWith('/res/v1/web/search')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ web: { results: [
        { title: 'Ruffs of the <strong>Elizabethan</strong> court', url: 'https://example.org/ruffs', description: 'Starched &amp; set ruffs, pleated in figure-eights.' },
        { title: 'Farthingales explained', url: 'https://example.org/farthingale', description: 'A hooped underskirt that held the skirt from the hips.' },
        { title: 'Not a page', url: 'javascript:alert(1)', description: 'Refused: not a link.' },
      ] } }));
      return;
    }
    if (host === 'www.youtube.com' && path.startsWith('/oembed')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ title: 'Dressing the Tudor court', author_name: 'Costume Archive' }));
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', () => resolve()));
  const origin = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/`;

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${org === ORG ? 'Box Co' : 'Elsewhere'})`;
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['outsider', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@box.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const by = users['designer'] ?? '';
  const [v] = await owner<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, video_url, created_by)
    values (${ORG}, 'v-tudor', 'Tudor video', ${`https://www.youtube.com/watch?v=${VIDEO}`}, ${by}) returning id`;
  const [t] = await owner<{ id: string }[]>`insert into transcripts (org_id, client_id, video_id, title, created_by)
    values (${ORG}, 't-tudor', ${v?.id ?? ''}, 'Tudor talk', ${by}) returning id`;
  for (const [i, line] of ['Welcome to the archive.', 'The farthingale was a hooped petticoat.'].entries()) {
    await owner`insert into transcript_lines (org_id, client_id, position, transcript_id, text, created_by) values (${ORG}, ${`l-${i}`}, ${i}, ${t?.id ?? ''}, ${line}, ${by})`;
  }

  const moodboards = readMoodboardConfig({ MOODBOARD_FETCH_TEST_ORIGIN: origin });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, moodboards, webSearch: { provider: 'brave', name: 'Brave Search', apiKey: 'test-brave-key' } });
  await app.ready();
  appOff = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, moodboards, webSearch: null });
  await appOff.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await appOff.close();
  await owner.end();
  await new Promise<void>((resolve) => fake.close(() => resolve()));
});

describe('a file is kept as a document, and its text is read once', () => {
  it('takes a Word document as a document by its zip, never text, and never as a picture', () => {
    const word = docx(['Hello']);
    expect(sniffType(word.slice(0, 64), 'document')).toBe(DOCX_TYPE);
    expect(sniffType(word.slice(0, 64), 'picture')).toBeNull();
    expect(sniffType(new TextEncoder().encode('<html><script>'), 'document')).toBeNull();
  });

  it('reads a PDF by its pages, a Word document as text with no pages, and a picture or a damaged file as none', async () => {
    const two = await extractText(await pdf(['The ruff was starched linen worn at the neck by the court.', 'The farthingale held the skirt out from the hips.']), 'application/pdf');
    expect(two.state).toBe('text');
    expect(two.pagesKnown).toBe(true);
    expect(two.passages.map((p) => p.pageNo)).toEqual([1, 2]);
    expect(two.passages[1]?.text).toContain('farthingale');
    const word = await extractText(docx(['Bodices were boned with whalebone.', 'Sleeves tied on with points & laces.']), DOCX_TYPE);
    expect(word).toMatchObject({ state: 'text', pagesKnown: false });
    expect(word.passages.map((p) => p.pageNo)).toEqual([null]);
    expect(word.passages[0]?.text).toBe('Bodices were boned with whalebone. Sleeves tied on with points & laces. A B');
    expect(await extractText(PNG, 'image/png')).toEqual({ state: 'no_text', pagesKnown: false, passages: [] });
    expect((await extractText(new TextEncoder().encode('%PDF-1.4 broken'), 'application/pdf')).state).toBe('unreadable');
    expect((await extractText(new TextEncoder().encode('PK not a zip'), DOCX_TYPE)).state).toBe('unreadable');
  });

  it('keeps passages within one source and the words whole', () => {
    const long = Array.from({ length: 900 }, (_, i) => `word${i}${i % 40 === 39 ? '.' : ''}`).join(' ');
    const parts = toPassages(long);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= PASSAGE_CHARS)).toBe(true);
    expect(parts.join(' ').split(' ')).toEqual(long.split(' '));
    expect(docxText('<w:p><w:r><w:t>Tom &amp; Jerry</w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p>')).toBe('Tom & Jerry');
  });
});

describe('books and attachments in research', () => {
  let book: Awaited<ReturnType<typeof addDocument>>;
  let word: Awaited<ReturnType<typeof addDocument>>;
  let picture: Awaited<ReturnType<typeof addDocument>>;

  beforeAll(async () => {
    book = await addDocument('designer', await pdf(['Chapter one: the ruff and its starch.', 'Chapter two: the farthingale, hooped and stiff.']), 'application/pdf', 'Tudor Costume.pdf', 'book');
    word = await addDocument('designer', docx(['Notes for scene twelve: the queen wears a cartwheel ruff.', 'Budget for lace: modest.']), DOCX_TYPE, 'Queen notes.docx', 'attachment');
    picture = await addDocument('designer', PNG, 'image/png', 'swatch.png', 'attachment');
  }, 60_000);

  it('records what each reading came to, and the same file read again is the same document', async () => {
    expect(book).toMatchObject({ textState: 'text', passages: 2, pagesKnown: true, title: 'Tudor Costume' });
    expect(word).toMatchObject({ textState: 'text', pagesKnown: false });
    expect(picture).toMatchObject({ textState: 'no_text', passages: 0 });
    const again = await post('designer', '/v1/research/documents', { fileId: book.fileId, kind: 'book' });
    expect(again.statusCode).toBe(200);
    expect(again.json().document.id).toBe(book.id);
    const shelf = await get('designer', '/v1/research/documents?kind=book');
    expect((shelf.json().documents as { id: string }[]).map((d) => d.id)).toEqual([book.id]);
    const caps = await get('designer', '/v1/research/capabilities');
    expect(caps.json()).toMatchObject({ web: { offered: true, provider: 'Brave Search' }, books: { count: 1 }, attachments: { max: 4 } });
  });

  it('searches the books only when asked, and cites a book by its page', async () => {
    const without = await search('q=farthingale%20hoops');
    expect(without.sources.some((s) => s.kind === 'Book')).toBe(false);
    expect(without.books).toBeNull();
    const withBooks = await search('q=farthingale%20hoops&books=1');
    expect(withBooks.books).toEqual({ count: 1 });
    const hit = withBooks.sources.find((s) => s.kind === 'Book');
    expect(hit).toMatchObject({ id: `book:${book.id}:2`, title: 'Tudor Costume, p. 2', href: `/research/documents/${book.id}?page=2` });
  });

  it('reads an attachment first, its closest passage, and its first when nothing matches; a picture is listed as having no text', async () => {
    const r = await search(`q=cartwheel%20ruff&att=${word.id},${picture.id}`);
    expect(r.attachments).toEqual([
      { id: word.id, title: 'Queen notes', textState: 'text', passages: 1 },
      { id: picture.id, title: 'swatch', textState: 'no_text', passages: 0 },
    ]);
    expect(r.sources[0]).toMatchObject({ kind: 'Attachment', id: `att:${word.id}:1`, title: 'Queen notes, part 1' });
    const unmatched = await search(`q=zeppelin%20propellers&att=${word.id}`);
    expect(unmatched.sources.map((s) => s.id)).toEqual([`att:${word.id}:1`]);
  });

  it('answers from an attachment, citing it', async () => {
    const r = await post('designer', '/v1/research/answer', { question: 'What ruff does the queen wear?', attachments: [word.id] });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { paragraphs: { text: string; sources: string[] }[]; sources: Source[] };
    expect(body.sources[0]).toMatchObject({ label: 'S1', kind: 'Attachment', id: `att:${word.id}:1` });
    expect(body.paragraphs[0]?.sources).toEqual(['S1']);
  });

  it('refuses another studio’s document, and a viewer adding one', async () => {
    const theirs = await addDocument('outsider', docx(['Elsewhere.']), DOCX_TYPE, 'theirs.docx', 'attachment', OTHER);
    const r = await get('designer', `/v1/research/search?q=elsewhere&att=${theirs.id}`);
    expect(r.statusCode).toBe(404);
    expect((await get('outsider', '/v1/research/documents?kind=book', OTHER)).json()).toEqual({ documents: [] });
    const viewer = await post('viewer', '/v1/research/documents', { fileId: book.fileId, kind: 'attachment' });
    expect(viewer.statusCode).toBe(403);
    const tooMany = await get('designer', `/v1/research/search?q=ruff&att=${[1, 2, 3, 4, 5].map(() => crypto.randomUUID()).join(',')}`);
    expect(tooMany.statusCode).toBe(400);
  });

  it('removes a book with its file and its bytes', async () => {
    const gone = await addDocument('designer', await pdf(['A book to remove, with enough words to be read as text.']), 'application/pdf', 'Removed.pdf', 'book');
    const [file] = await owner<{ storage_key: string }[]>`select storage_key from org_files where id = ${gone.fileId}::uuid`;
    const r = await app.inject({ method: 'DELETE', url: `/v1/research/documents/${gone.id}`, headers: h('designer') });
    expect(r.statusCode).toBe(204);
    expect(await owner`select 1 from org_files where id = ${gone.fileId}::uuid`).toHaveLength(0);
    expect(await createS3Storage(TEST_STORAGE).head(file?.storage_key ?? '')).toBeNull();
  });
});

describe('the web, with a key and without', () => {
  it('searches the web with the key in its header, and gives plain titles with their links', async () => {
    const before = heard.length;
    const r = await search('q=Elizabethan%20ruffs&web=1');
    expect(r.web).toEqual({ state: 'ok', provider: 'Brave Search', count: 2 });
    const web = r.sources.filter((s) => s.kind === 'Web');
    expect(web.map((s) => [s.title, s.href])).toEqual([
      ['Ruffs of the Elizabethan court', 'https://example.org/ruffs'],
      ['Farthingales explained', 'https://example.org/farthingale'],
    ]);
    expect(web[0]?.excerpt).toBe('Starched & set ruffs, pleated in figure-eights.');
    const call = heard.slice(before).find((x) => x.host === 'api.search.brave.com');
    expect(call?.token).toBe('test-brave-key');
    expect(call?.path).toContain('q=Elizabethan+ruffs');
  });

  it('answers from the web, asked again for the answer', async () => {
    const r = await post('designer', '/v1/research/answer', { question: 'Elizabethan ruffs', web: true });
    expect(r.statusCode, r.body).toBe(200);
    const sources = (r.json() as { sources: Source[] }).sources;
    expect(sources.filter((s) => s.kind === 'Web').map((s) => s.href)).toEqual(['https://example.org/ruffs', 'https://example.org/farthingale']);
  });

  it('a server without a key says so, and finds no web page', async () => {
    const r = await search('q=Elizabethan%20ruffs&web=1', appOff);
    expect(r.web).toEqual({ state: 'not_offered', message: WEB_OFF });
    expect(r.sources.some((s) => s.kind === 'Web')).toBe(false);
    const caps = await get('designer', '/v1/research/capabilities', ORG, appOff);
    expect(caps.json().web).toEqual({ offered: false, provider: null });
  });
});

describe('a YouTube link', () => {
  it('brings the video’s title and the transcript the studio keeps for it, however the link was written', async () => {
    const r = await get('designer', `/v1/research/youtube?url=${encodeURIComponent(`https://youtu.be/${VIDEO}`)}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({
      videoId: VIDEO, title: 'Dressing the Tudor court', author: 'Costume Archive', oembed: 'ok',
      transcripts: [{ clientId: 't-tudor', title: 'Tudor talk', lines: 2 }],
    });
    const s = await search(`q=farthingale&yt=${encodeURIComponent(`https://www.youtube.com/shorts/${VIDEO}`)}`);
    expect(s.sources[0]).toMatchObject({ kind: 'YouTube transcript', title: 'Dressing the Tudor court — transcript, part 1', href: '/transcription?tab=transcripts&transcript=t-tudor' });
  });

  it('refuses a link that is not YouTube', async () => {
    expect((await get('designer', '/v1/research/youtube?url=https%3A%2F%2Fexample.org%2Fvideo')).statusCode).toBe(400);
    expect((await get('designer', '/v1/research/search?q=ruff&yt=https%3A%2F%2Fexample.org%2Fx')).statusCode).toBe(400);
  });
});
