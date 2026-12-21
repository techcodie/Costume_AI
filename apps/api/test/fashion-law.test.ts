/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026; routes/fashion-law.ts, 0229).
 *
 * Pinned:
 *   - the library is eleven books and 202 chapters, every code its own; a chapter reads whole with where it sits,
 *     the chapters either side and three to check also; an unknown chapter or book is a 404 in words;
 *   - asking: tagged chapters are exactly the chapters written from, in the order tagged; with no model configured,
 *     the month's budget used, an answer refused or the chapters not answering, the answer is the library's own text,
 *     says so, names no model and carries a note; a matter asked about is the person's own;
 *   - drafts are normalised to the contract's shape, and a picture that was not uploaded here is refused; a picture's
 *     size is the upload's, never the client's;
 *   - two copies of one draft: a write names the version it was based on; a stale one is a 409 naming the stored
 *     version and body, and writes nothing; a write naming no version is refused; two "Start a new design" at once
 *     put the matter aside once;
 *   - pictures: a JPEG round-trips under the studio's own storage prefix, read back byte for byte; a PNG, a JPEG with
 *     no readable size and a size that disagrees are refused; a studio past its plan's storage adds none; one person
 *     adds at most 60 new pictures and sends at most 10 reviews in any 24 hours;
 *   - "Start a new design" puts a named matter aside once and starts a new one;
 *   - saved answers: the same id twice is one row, unchanged; the library's text is checked as the library's;
 *   - reviews: a lawyer's copy is "downloaded" and mails nobody; a request to the team is "sent" with one mail to the
 *     care address; an unnamed matter is refused; what was sent does not change when the draft does;
 *   - the reviewer's side needs a platform administrator (or a Consult us team member); Reviewed needs a reply, and
 *     the reply is what the sender then reads;
 *   - a colleague in the same studio and a member of another studio read none of a person's drafts, answers,
 *     pictures or reviews, at the database tier and the storage tier.
 *
 * The model is the FAKE (`LLM_PROVIDER` unset, NODE_ENV not production), which answers from the sources it is sent;
 * "no model configured" is LLM_PROVIDER=anthropic with no key, as video-analyses.test.ts does it.
 */
import { createHash, randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { setFakeJsonPlan } from '@costume/llm';

import { buildServer } from '../src/app.js';
import { libraryAnswer, chapterOf, type Located } from '../src/fashion-law/library.js';
import { PICTURE_NOT_HERE } from '../src/fashion-law/drafts.js';
import { LAW_NOTES, lawModelConnected, matterLine } from '../src/routes/fashion-law.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { PER_DAY, SAID, startFakeCompat, useCompat } from './fake-compat.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const HOME = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';
const FULL = 'f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f4f4';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'designer' | 'colleague' | 'outsider' | 'boss' | 'consultDesk' | 'creatorDesk' | 'fresh' | 'twoTabs' | 'busy' | 'cramped';
const ids: Record<Who, string> = {
  designer: '', colleague: '', outsider: '', boss: '', consultDesk: '', creatorDesk: '', fresh: '', twoTabs: '', busy: '', cramped: '',
};
const ORG_OF: Record<Who, string> = {
  designer: ORG, colleague: ORG, outsider: OTHER, boss: HOME, consultDesk: HOME, creatorDesk: HOME, fresh: ORG, twoTabs: ORG, busy: ORG, cramped: FULL,
};

const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': ORG_OF[who] },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});

/* ── shapes read back ── */
interface IndexChapter { code: string; title: string; summary: string; keywords: string; source: string }
interface IndexBook { id: string; name: string; cat: string; chapters: IndexChapter[] }
interface AskAnswer {
  question: string; answer: string; chapters: string[]; writtenBy: 'library' | 'model'; modelLabel: string | null;
  tagged: boolean; note: string | null; matter: string; askedOn: string;
}
interface View { sha: string; w: number; h: number; label: string; cap: string }
interface MatterFile { n: string; type: string; size: number; sha: string | null; w: number | null; h: number | null }
interface Matter { id: string; name: string; date: string; event: string; notes: string; files: MatterFile[] }
interface Dossier {
  matter: Matter; title: string; article: string; cls: string; started: string; views: View[];
  hours: Record<string, string>; mats: { m: string }[]; log: { d: string; t: string }[]; [k: string]: unknown;
}
interface Review { id: string; recipient: string; matterName: string; title: string; note: string; status: string; reply: string | null; repliedAt: string | null; sentAt: string }
interface Saved { id: string; question: string; answer: string; chapters: string[]; writtenBy: string; modelLabel: string | null; savedAt: string }
type Kind = 'dossier' | 'letter' | 'checks';
interface State {
  dossier: Dossier; letter: Record<string, unknown>; checks: Record<string, boolean>;
  matters: Matter[]; answers: Saved[]; reviews: Review[];
  versions: Record<Kind, string | null>;
}
/** A draft's version: updated_at to the microsecond, in UTC. */
const VERSION = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

const state = async (who: Who): Promise<State> => {
  const r = await call(who, 'GET', '/v1/fashion-law/state');
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as State;
};

/* ── pictures, made here ── */

/** A JPEG's header as a browser canvas writes one: SOI, JFIF, a comment (so each seed is its own picture), SOF0, EOI. */
function jpeg(width: number, height: number, seed: number): Buffer {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xfe, 0x00, 0x03, seed & 0xff,
    0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

/**
 * A JPEG no earlier run made: its comment is a fresh uuid. Storage outlives the test database, so an assertion that
 * nothing was stored needs a picture no earlier run could have stored.
 */
function freshJpeg(width: number, height: number): Buffer {
  const base = jpeg(width, height, 0);
  const note = Buffer.from(randomUUID(), 'utf8');
  // The comment segment is bytes 20 to 24 (FF FE, its length, one byte); the rest is the frame and the end.
  return Buffer.concat([base.subarray(0, 20), Buffer.from([0xff, 0xfe, 0x00, note.length + 2]), note, base.subarray(25)]);
}
const dataUrl = (bytes: Buffer, type = 'image/jpeg'): string => `data:${type};base64,${bytes.toString('base64')}`;
const upload = async (who: Who, width: number, height: number, seed: number): Promise<{ sha: string; w: number; h: number }> => {
  const r = await call(who, 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(jpeg(width, height, seed)), width, height });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as { sha: string; w: number; h: number };
};

/* ── the library, by identity ── */
let books: IndexBook[] = [];
const book = (id: string): IndexBook => {
  const b = books.find((x) => x.id === id);
  if (b === undefined) throw new Error(`the library has no book ${id}`);
  return b;
};
const located = (codes: readonly string[]): Located[] => codes.map((c) => {
  const l = chapterOf(c);
  if (l === null) throw new Error(`no chapter ${c}`);
  return l;
});

/** A whole dossier as the page sends it, from a blank one, with the given changes. */
const dossierWith = (base: Dossier, over: Record<string, unknown>): Record<string, unknown> => ({ ...base, ...over });
/** A draft written as the page writes it: based on the version named, or by default on the one stored now. */
const putDraft = async (who: Who, kind: Kind, draft: unknown, basedOn?: string | null) =>
  call(who, 'PUT', `/v1/fashion-law/drafts/${kind}`, { body: draft, basedOn: basedOn === undefined ? (await state(who)).versions[kind] : basedOn });
const putDossier = (who: Who, dossier: Record<string, unknown>, basedOn?: string | null) => putDraft(who, 'dossier', dossier, basedOn);

const careMail = async (): Promise<{ n: number; text: string[] }> => {
  const [setting] = await owner<{ v: string }[]>`select value #>> '{}' as v from platform_settings where key = 'care.emailDesigner'`;
  const rows = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = ${setting?.v ?? ''} order by created_at, id`;
  return { n: rows.length, text: rows.map((r) => r.text_body) };
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Ikat House'), (${OTHER}, ${OTHER}, 'Elsewhere Co'),
    (${HOME}, ${HOME}, 'Platform Home'), (${FULL}, ${FULL}, 'Full Studio')`;
  for (const who of Object.keys(ids) as Who[]) {
    const admin = who === 'boss' || who === 'consultDesk' || who === 'creatorDesk';
    const role = who === 'boss' ? 'super_admin' : admin ? 'team' : null;
    const [u] = await owner<{ id: string }[]>`
      insert into users (email, display_name, is_platform_admin, admin_role) values (${`${who.toLowerCase()}@law.test`}, ${`Person ${who}`}, ${admin}, ${role}) returning id`;
    ids[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_OF[who]}, ${ids[who]}::uuid, ${admin ? 'admin' : 'designer'})`;
  }
  for (const [who, section] of [['consultDesk', 'consult'], ['creatorDesk', 'infl']] as const) {
    await owner`insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
      values (${`${who.toLowerCase()}@law.test`}, 'Desk', ${[section]}, 'pending', ${['Mon']}, '10:00', '18:00', 'Office', 0, '1st', ${ids.boss}::uuid, ${ids.boss}::uuid)`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
  const lib = await call('designer', 'GET', '/v1/fashion-law/library');
  expect(lib.statusCode, lib.body).toBe(200);
  books = (lib.json() as { books: IndexBook[] }).books;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

afterEach(() => { setFakeJsonPlan(null); });

/* ════════════════════════════════════════════════════════════════════════ */

describe('the library', () => {
  it('is eleven books and 202 chapters, every chapter code its own, and the index carries no chapter bodies', () => {
    expect(books.length).toBe(11);
    const codes = books.flatMap((b) => b.chapters.map((c) => c.code));
    expect(codes.length).toBe(202);
    expect(new Set(codes).size).toBe(202);
    expect(new Set(books.map((b) => b.id)).size).toBe(11);
    for (const b of books) for (const c of b.chapters) expect(Object.keys(c).sort()).toEqual(['code', 'keywords', 'source', 'summary', 'title']);
  });

  it('reads a chapter whole: where it sits, the chapters either side, and three others to check also', async () => {
    const da = book('DA');
    expect(da.chapters.length).toBeGreaterThan(3);
    const [first, second, third] = [da.chapters[0], da.chapters[1], da.chapters[2]];
    if (first === undefined || second === undefined || third === undefined) throw new Error('DA has fewer than three chapters');
    const r = await call('designer', 'GET', `/v1/fashion-law/chapters/${second.code}`);
    expect(r.statusCode, r.body).toBe(200);
    const read = r.json() as { chapter: { code: string; body: string[]; points: string[] }; book: { id: string; name: string }; index: number; count: number;
      prev: { code: string; title: string } | null; next: { code: string; title: string } | null; related: { code: string; title: string; book: string; cat: string }[] };
    expect(read.chapter.code).toBe(second.code);
    expect(read.chapter.body.length).toBeGreaterThan(0);
    expect(read.book).toMatchObject({ id: 'DA', name: da.name });
    expect(read.index).toBe(1);
    expect(read.count).toBe(da.chapters.length);
    expect(read.prev).toEqual({ code: first.code, title: first.title });
    expect(read.next).toEqual({ code: third.code, title: third.title });
    expect(read.related.length).toBe(3);
    const names = new Set(books.map((b) => b.name));
    for (const rel of read.related) {
      expect(rel.code).not.toBe(second.code);
      expect(chapterOf(rel.code)?.chapter.title).toBe(rel.title);
      expect(names.has(rel.book)).toBe(true);
    }
    const head = (await call('designer', 'GET', `/v1/fashion-law/chapters/${first.code}`)).json() as { prev: unknown };
    expect(head.prev).toBeNull();
    const last = da.chapters[da.chapters.length - 1];
    const tail = (await call('designer', 'GET', `/v1/fashion-law/chapters/${last?.code ?? ''}`)).json() as { next: unknown };
    expect(tail.next).toBeNull();
  });

  it('reads a book whole, every chapter with its body', async () => {
    const r = await call('designer', 'GET', '/v1/fashion-law/books/DA');
    expect(r.statusCode, r.body).toBe(200);
    const read = (r.json() as { book: { id: string; chapters: { code: string; body: string[] }[] } }).book;
    expect(read.chapters.map((c) => c.code)).toEqual(book('DA').chapters.map((c) => c.code));
    expect(read.chapters.every((c) => c.body.length > 0)).toBe(true);
  });

  it('an unknown chapter or book is a 404 in words', async () => {
    for (const url of ['/v1/fashion-law/chapters/ZZ-99', '/v1/fashion-law/chapters/not a code', '/v1/fashion-law/books/ZZ']) {
      const r = await call('designer', 'GET', url);
      expect(r.statusCode, url).toBe(404);
      expect((r.json() as { error: string }).error).toMatch(/^There is no such (chapter|book) in the library\.$/);
    }
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('asking', () => {
  const ask = (who: Who, over: Record<string, unknown>) => call(who, 'POST', '/v1/fashion-law/ask', {
    question: 'How long does a registered design last?', tags: [], book: 'DA', everyBook: false, matterId: null, ...over,
  });

  it('with tags, the answer is written from exactly the tagged chapters, in the order tagged, each paragraph citing them by code', async () => {
    const tags = [book('TM').chapters[0]?.code ?? '', book('DA').chapters[3]?.code ?? ''];
    const r = await ask('designer', { tags });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AskAnswer;
    expect(a.chapters).toEqual(tags);
    expect(a.tagged).toBe(true);
    expect(a.writtenBy).toBe('model');
    expect(a.modelLabel).toBe('the FAKE provider (no model ran)');
    expect(a.note).toBeNull();
    const lines = a.answer.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toMatch(new RegExp(`^FAKE ANSWER, no model ran: source S1 is .*\\[${tags[0]}\\].* \\[${tags[0]}\\]$`));
    expect(lines[1]).toMatch(new RegExp(` \\[${tags[1]}\\]$`));
  });

  it('with no model configured, the library answers in its own words, says so, and names no model', async () => {
    const saved = { provider: process.env['LLM_PROVIDER'], key: process.env['ANTHROPIC_API_KEY'] };
    process.env['LLM_PROVIDER'] = 'anthropic';
    delete process.env['ANTHROPIC_API_KEY'];
    let r;
    try {
      r = await ask('designer', {});
    } finally {
      if (saved.provider === undefined) delete process.env['LLM_PROVIDER']; else process.env['LLM_PROVIDER'] = saved.provider;
      if (saved.key !== undefined) process.env['ANTHROPIC_API_KEY'] = saved.key;
    }
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AskAnswer;
    expect(a.chapters.length).toBeGreaterThan(0);
    expect(a.chapters.every((c) => c.startsWith('DA-'))).toBe(true);
    expect(a).toEqual({
      question: 'How long does a registered design last?',
      answer: libraryAnswer(located(a.chapters)),
      chapters: a.chapters,
      writtenBy: 'library',
      modelLabel: null,
      tagged: false,
      note: LAW_NOTES.unavailable,
      matter: '',
      askedOn: new Date().toISOString().slice(0, 10),
    });
    expect(a.answer.startsWith('Here is what the library says on this.\n')).toBe(true);
  });

  it('a model answer that says the chapters do not answer it, or that is refused, is the library’s text with the reason', async () => {
    setFakeJsonPlan({ draws: [{ unanswerable: true }] });
    const none = (await ask('designer', {})).json() as AskAnswer;
    expect(none).toMatchObject({ writtenBy: 'library', modelLabel: null, note: LAW_NOTES.unanswerable });
    expect(none.answer).toBe(libraryAnswer(located(none.chapters)));
    setFakeJsonPlan({ draws: [{ citeLabel: 'S9' }] });
    const refused = (await ask('designer', {})).json() as AskAnswer;
    expect(refused).toMatchObject({ writtenBy: 'library', modelLabel: null, note: LAW_NOTES.refused });
  });

  it("the free AI service's day used up: the library answers, and the note says why and when to ask again", async () => {
    const compat = await startFakeCompat();
    const undo = useCompat(compat);
    try {
      compat.replies.push(PER_DAY());
      const r = await ask('designer', {});
      expect(r.statusCode, r.body).toBe(200);
      const a = r.json() as AskAnswer;
      expect(a).toMatchObject({ writtenBy: 'library', modelLabel: null, note: LAW_NOTES.limit(SAID.perDay) });
      expect(a.note).toBe(`${SAID.perDay} Meanwhile, this shows the library text.`);
      expect(a.answer).toBe(libraryAnswer(located(a.chapters)));
      expect(r.body).not.toContain('org_');
    } finally {
      undo();
      await compat.close();
    }
  });

  it('on a production server with no model connected (LLM_PROVIDER=fake), the library answers and says AI is off', async () => {
    expect(lawModelConnected({ NODE_ENV: 'production', LLM_PROVIDER: 'fake' })).toBe(false);
    expect(lawModelConnected({ NODE_ENV: 'production', LLM_PROVIDER: 'openai' })).toBe(true);
    expect(lawModelConnected({ NODE_ENV: 'production' })).toBe(true);
    expect(lawModelConnected({ NODE_ENV: 'test', LLM_PROVIDER: 'fake' })).toBe(true);
    const was = { node: process.env['NODE_ENV'], llm: process.env['LLM_PROVIDER'] };
    process.env['NODE_ENV'] = 'production';
    process.env['LLM_PROVIDER'] = 'fake';
    try {
      const a = (await ask('designer', {})).json() as AskAnswer;
      expect(a).toMatchObject({ writtenBy: 'library', modelLabel: null, note: LAW_NOTES.unavailable });
      expect(a.answer).toBe(libraryAnswer(located(a.chapters)));
      expect(a.answer).not.toMatch(/FAKE/);
    } finally {
      if (was.node === undefined) delete process.env['NODE_ENV']; else process.env['NODE_ENV'] = was.node;
      if (was.llm === undefined) delete process.env['LLM_PROVIDER']; else process.env['LLM_PROVIDER'] = was.llm;
    }
    // Back on the test bench, the fake answers again: the switch above is the only thing that sent it to the library.
    expect(((await ask('designer', {})).json() as AskAnswer).writtenBy).toBe('model');
  });

  it('with the month’s AI budget used, the library answers and says when it renews', async () => {
    expect((await call('boss', 'PUT', `/v1/admin/ai-budgets/${ORG}`, { capUsd: 0, reason: 'Testing the cap' })).statusCode).toBe(200);
    try {
      const a = (await ask('designer', {})).json() as AskAnswer;
      expect(a.writtenBy).toBe('library');
      expect(a.modelLabel).toBeNull();
      expect(a.note).toMatch(/^This month’s AI budget is used, so this shows the library text\. It renews on 1 [A-Z][a-z]+ \d{4}\.$/);
    } finally {
      await owner`delete from org_ai_budgets where org_id = ${ORG}`;
    }
  });

  it('refuses a question out of length, a ninth tag, a tag or book not in the library, and a missing scope, in words', async () => {
    const codes = books.flatMap((b) => b.chapters.map((c) => c.code)).slice(0, 9);
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ question: '   ' }, /^Ask a question of 1 to 500 characters\.$/],
      [{ question: 'q'.repeat(501) }, /^Ask a question of 1 to 500 characters\.$/],
      [{ tags: codes }, /^Tag at most 8 chapters\.$/],
      [{ tags: ['ZZ-1'] }, /^A tagged chapter is not in the library/],
      [{ book: 'ZZ' }, /^Open one of the library’s books/],
      [{ everyBook: 'yes' }, /^Say whether to search every book\.$/],
      [{ whatever: 1 }, /^unknown field/],
    ];
    for (const [over, words] of cases) {
      const r = await ask('designer', over);
      expect(r.statusCode, JSON.stringify(over)).toBe(400);
      expect((r.json() as { error: string }).error).toMatch(words);
    }
  });

  it('a matter’s file listed by its name only says so to the model, beside a picture that was uploaded', () => {
    const line = matterLine({ id: randomUUID(), name: 'Monsoon edit', date: '', event: '', notes: '', files: [
      { n: 'swatch.jpg', type: 'image/jpeg', size: 1, sha: 'a'.repeat(64), w: 10, h: 10 },
      { n: 'brief.pdf', type: 'application/pdf', size: 1, sha: null, w: null, h: null },
    ] });
    expect(line).toContain('Attached files: swatch.jpg, brief.pdf (listed by name only, not uploaded).');
  });

  it('a question about the person’s own matter names it; another person’s matter, or none, is a 404', async () => {
    const blank = (await state('designer')).dossier;
    const mine = await putDossier('designer', dossierWith(blank, { matter: { ...blank.matter, name: 'Monsoon edit', date: '2026-11-02' } }));
    expect(mine.statusCode, mine.body).toBe(200);
    const r = await ask('designer', { matterId: blank.matter.id });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as AskAnswer).matter).toBe('Monsoon edit');
    // The same id, asked by a colleague in the same studio and by another studio: neither holds that matter.
    expect((await ask('colleague', { matterId: blank.matter.id })).statusCode).toBe(404);
    expect((await ask('outsider', { matterId: blank.matter.id })).statusCode).toBe(404);
    expect((await ask('designer', { matterId: randomUUID() })).statusCode).toBe(404);
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('pictures', () => {
  it('a JPEG round-trips: its size read from its own header, kept under the studio’s prefix, read back byte for byte', async () => {
    const bytes = jpeg(320, 240, 1);
    const first = await call('designer', 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(bytes), width: 320, height: 240 });
    expect(first.statusCode, first.body).toBe(201);
    const { sha, w, h } = first.json() as { sha: string; w: number; h: number };
    expect({ w, h }).toEqual({ w: 320, h: 240 });
    const again = await call('designer', 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(bytes), width: 320, height: 240 });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ sha, w: 320, h: 240 });
    const back = await call('designer', 'GET', `/v1/fashion-law/images/${sha}`);
    expect(back.statusCode).toBe(200);
    expect(back.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.from(back.rawPayload).equals(bytes)).toBe(true);
    const storage = createS3Storage(TEST_STORAGE);
    expect(await storage.head(`fashion-law/${ORG}/${sha}`)).toEqual({ size: bytes.length });
    expect(await storage.head(`fashion-law/${OTHER}/${sha}`)).toBeNull();
  });

  it('refuses a PNG, PNG bytes called a JPEG, a JPEG whose size cannot be read, and a size that is not the picture’s', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x10, 0x08, 0x02, 0x00, 0x00, 0x00]);
    const noFrame = Buffer.concat([jpeg(10, 10, 2).subarray(0, 25), Buffer.from([0xff, 0xd9])]);
    const cases: [Record<string, unknown>, string][] = [
      [{ dataUrl: dataUrl(png, 'image/png'), width: 16, height: 16 }, 'Add the picture as a JPEG.'],
      [{ dataUrl: dataUrl(png), width: 16, height: 16 }, 'Add the picture as a JPEG.'],
      [{ dataUrl: dataUrl(noFrame), width: 10, height: 10 }, 'That picture could not be read. Add it again.'],
      [{ dataUrl: dataUrl(jpeg(320, 240, 3)), width: 240, height: 320 }, 'The picture’s width and height are not the ones it was sent with. Add it again.'],
      [{ dataUrl: dataUrl(jpeg(4001, 10, 4)), width: 4001, height: 10 }, 'A picture is 4,000 pixels a side at most.'],
    ];
    for (const [payload, error] of cases) {
      const r = await call('designer', 'POST', '/v1/fashion-law/images', payload);
      expect(r.statusCode, error).toBe(400);
      expect(r.json()).toEqual({ error });
    }
  });
});

describe('what one person may add', () => {
  /** A picture's row as an upload leaves it, for a sha that is not a real picture: only the rows are counted. */
  const seedPictures = async (who: Who, n: number, at: string): Promise<void> => {
    await owner`insert into law_images (org_id, user_id, sha256, media_type, bytes, width, height, added_at)
      select ${ORG_OF[who]}::uuid, ${ids[who]}::uuid, encode(sha256(convert_to(${`${who}-${at}-`} || g::text, 'UTF8')), 'hex'), 'image/jpeg', 10, 10, 10,
        now() - ${at}::interval
      from generate_series(1, ${n}) g`;
  };

  it('60 new pictures in 24 hours, then a refusal that says when; a picture already added is still answered', async () => {
    const who: Who = 'busy';
    const first = await upload(who, 120, 80, 40);
    await seedPictures(who, 59, '1 minute');
    // An old one is outside the 24 hours and does not count.
    await seedPictures(who, 5, '25 hours');
    const refused = freshJpeg(120, 80);
    const r = await call(who, 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(refused), width: 120, height: 80 });
    expect(r.statusCode, r.body).toBe(429);
    expect(r.json()).toEqual({ error: 'You have added 60 pictures in the last 24 hours, the most a day allows. You can add more in about 24 hours.' });
    const refusedSha = createHash('sha256').update(refused).digest('hex');
    expect((await owner<{ n: number }[]>`select count(*)::int as n from law_images where sha256 = ${refusedSha}`)[0]?.n).toBe(0);
    expect(await createS3Storage(TEST_STORAGE).head(`fashion-law/${ORG}/${refusedSha}`)).toBeNull();
    // The same picture again adds nothing, so it is answered as before.
    const again = await call(who, 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(jpeg(120, 80, 40)), width: 120, height: 80 });
    expect(again.statusCode, again.body).toBe(200);
    expect((again.json() as { sha: string }).sha).toBe(first.sha);
    // Once one leaves the 24 hours there is a place again: the window rolls.
    await owner`update law_images set added_at = now() - interval '25 hours' where user_id = ${ids[who]}::uuid and sha256 = ${first.sha}`;
    const now = await call(who, 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(refused), width: 120, height: 80 });
    expect(now.statusCode, now.body).toBe(201);
    expect((now.json() as { sha: string }).sha).toBe(refusedSha);
  });

  it('10 reviews in 24 hours, then a refusal that says when, and nothing is kept or mailed', async () => {
    const who: Who = 'busy';
    const blank = (await state(who)).dossier;
    expect((await putDossier(who, dossierWith(blank, { matter: { ...blank.matter, name: 'Busy week' } }))).statusCode).toBe(200);
    await owner`insert into law_reviews (org_id, user_id, recipient, matter_name, dossier, status, sent_at)
      select ${ORG}::uuid, ${ids[who]}::uuid, 'lawyer', 'Busy week', '{}'::jsonb, 'downloaded', now() - interval '2 hours'
      from generate_series(1, 9)`;
    const tenth = await call(who, 'POST', '/v1/fashion-law/reviews', { recipient: 'lawyer', note: '' });
    expect(tenth.statusCode, tenth.body).toBe(201);
    const mails = (await careMail()).n;
    const eleventh = await call(who, 'POST', '/v1/fashion-law/reviews', { recipient: 'styleit', note: 'One more, please.' });
    expect(eleventh.statusCode, eleventh.body).toBe(429);
    expect(eleventh.json()).toEqual({ error: 'You have sent 10 design reviews in the last 24 hours, the most a day allows. You can send another in about 22 hours.' });
    expect((await state(who)).reviews).toHaveLength(10);
    expect((await careMail()).n).toBe(mails);
    // Once the older ones leave the 24 hours, another goes.
    await owner`update law_reviews set sent_at = now() - interval '25 hours' where user_id = ${ids[who]}::uuid and sent_at < now() - interval '1 hour'`;
    expect((await call(who, 'POST', '/v1/fashion-law/reviews', { recipient: 'lawyer', note: '' })).statusCode).toBe(201);
  });

  it('a studio past its plan’s storage adds no picture, in the plan’s own words, and keeps nothing', async () => {
    await owner`update subscriptions set plan = 'enterprise', status = 'active', trial_ends_at = null,
      custom_limits = '{"storageGb": 0, "generations": 0, "scripts": 0, "productions": 0}' where org_id = ${FULL}`;
    const bytes = freshJpeg(64, 48);
    const r = await call('cramped', 'POST', '/v1/fashion-law/images', { dataUrl: dataUrl(bytes), width: 64, height: 48 });
    expect(r.statusCode, r.body).toBe(402);
    const sentence = 'Your plan, Enterprise, allows 0 GB of storage — you have 0.00 GB. See Plans & pricing.';
    expect(r.json()).toEqual({ error: sentence, code: 'plan_limit', message: sentence });
    const sha = createHash('sha256').update(bytes).digest('hex');
    expect((await owner<{ n: number }[]>`select count(*)::int as n from law_images where org_id = ${FULL}`)[0]?.n).toBe(0);
    expect(await createS3Storage(TEST_STORAGE).head(`fashion-law/${FULL}/${sha}`)).toBeNull();
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('drafts', () => {
  it('a dossier is kept in the contract’s shape: unknown keys dropped, words cut, lists capped, dates and choices checked', async () => {
    const blank = (await state('fresh')).dossier;
    const shot = await upload('fresh', 900, 1200, 10);
    const sent = dossierWith(blank, {
      secret: 'not kept',
      matter: { ...blank.matter, name: 'Ikat kurta', date: '2026-02-30', smuggled: true, files: [{ n: 'swatch.jpg', type: 'image/jpeg', size: 1200, sha: shot.sha, w: 1, h: 1, extra: 'x' }] },
      title: `Ikat kurta ${'x'.repeat(300)}`,
      article: 'Spaceship', cls: 'class two', started: '2026-11-02', completed: 'last week',
      views: [{ sha: shot.sha, w: 1, h: 1, label: 'Front', cap: 'Front, flat' }, { sha: shot.sha, w: 2, h: 2, label: 'Sideways', cap: '' }],
      hours: { Research: '12', Sketching: '4', Lunch: '1' },
      mats: Array.from({ length: 70 }, (_, i) => ({ m: `Silk ${i}`, s: 'Mill', q: '2 m', c: '₹400', colour: 'red' })),
      log: Array.from({ length: 130 }, (_, i) => ({ d: '2026-11-03', t: `Sketch ${i}` })),
      logo: 'yes',
    });
    const r = await putDossier('fresh', sent);
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { version: string }).version).toMatch(VERSION);
    const kept = (await state('fresh')).dossier;
    expect(kept['secret']).toBeUndefined();
    expect(Object.keys(kept.matter).sort()).toEqual(['date', 'event', 'files', 'id', 'name', 'notes']);
    expect(kept.matter).toMatchObject({ id: blank.matter.id, name: 'Ikat kurta', date: '' });
    expect(kept.matter.files).toEqual([{ n: 'swatch.jpg', type: 'image/jpeg', size: 1200, sha: shot.sha, w: 900, h: 1200 }]);
    expect(kept.title.length).toBe(200);
    expect(kept.title.startsWith('Ikat kurta x')).toBe(true);
    expect(kept).toMatchObject({ article: "Women's garment", cls: '02', started: '2026-11-02', completed: '', logo: false });
    // The size is the upload's, whatever the page said; a label not in sir's list reads as Reference.
    expect(kept.views).toEqual([
      { sha: shot.sha, w: 900, h: 1200, label: 'Front', cap: 'Front, flat' },
      { sha: shot.sha, w: 900, h: 1200, label: 'Reference', cap: '' },
    ]);
    expect(kept.hours).toEqual({ Research: '12', Sketching: '4', Patternmaking: '', Sampling: '', 'Print or embroidery': '', Finishing: '' });
    expect(kept.mats.length).toBe(60);
    expect(kept.mats[0]).toEqual({ m: 'Silk 0', s: 'Mill', q: '2 m', c: '₹400' });
    expect(kept.log.length).toBe(120);
  });

  it('a letter and the checklist are kept in shape: a right it does not know is copyright, and only chapter codes are checks', async () => {
    const letter = await putDraft('fresh', 'letter', { me: 'Ikat House', them: 'Copycat Ltd', right: 'patent', created: '2026-13-01', days: '14', cc: 'x' });
    expect(letter.statusCode, letter.body).toBe(200);
    const checks = await putDraft('fresh', 'checks', { 'EN-1': true, 'EN-3': false, 'XX-9': true, 'EN-2': 'yes', '0': true });
    expect(checks.statusCode, checks.body).toBe(200);
    const s = await state('fresh');
    expect(s.letter).toEqual({ me: 'Ikat House', them: 'Copycat Ltd', product: '', url: '', right: 'cp', regno: '', created: '', first: '', days: '14' });
    expect(s.checks).toEqual({ 'EN-1': true, 'EN-3': false });
    expect((await call('fresh', 'PUT', '/v1/fashion-law/drafts/notes', { body: {} })).statusCode).toBe(404);
    expect((await call('fresh', 'PUT', '/v1/fashion-law/drafts/letter', { body: 'a letter' })).statusCode).toBe(400);
  });

  it('a picture that was not uploaded here — by nobody, or by a colleague — is refused, and the draft is unchanged', async () => {
    const before = (await state('designer')).dossier;
    const theirs = await upload('colleague', 640, 480, 20);
    for (const sha of ['a'.repeat(64), theirs.sha, 'not-a-sha']) {
      for (const over of [{ views: [{ sha, w: 640, h: 480, label: 'Front', cap: '' }] },
        { matter: { ...before.matter, files: [{ n: 'x.jpg', type: 'image/jpeg', size: 1, sha, w: 1, h: 1 }] } }]) {
        const r = await putDossier('designer', dossierWith(before, over));
        expect(r.statusCode, `${sha}: ${r.body}`).toBe(400);
        expect(r.json()).toEqual({ error: PICTURE_NOT_HERE });
      }
    }
    expect((await state('designer')).dossier).toEqual(before);
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('two copies of one draft (a second tab, another device)', () => {
  const who: Who = 'twoTabs';

  it('a write based on an older version is a 409 naming the stored version and body, and the newer work stays', async () => {
    const read = await state(who);
    expect(read.versions).toEqual({ dossier: null, letter: null, checks: null });
    const blank = read.dossier;
    // Tab one writes first: nothing was stored, so it is based on null and inserts.
    const first = await putDossier(who, dossierWith(blank, { title: 'Tab one' }), null);
    expect(first.statusCode, first.body).toBe(200);
    const v1 = (first.json() as { version: string }).version;
    expect(v1).toMatch(VERSION);
    const second = await putDossier(who, dossierWith(blank, { title: 'Tab one, later' }), v1);
    expect(second.statusCode, second.body).toBe(200);
    const v2 = (second.json() as { version: string }).version;
    expect(v2).toMatch(VERSION);
    expect(v2).not.toBe(v1);

    // Tab two read before either write (null), or between them (v1): both are refused, and say what is stored.
    for (const stale of [null, v1]) {
      const r = await putDossier(who, dossierWith(blank, { title: 'Tab two, older copy' }), stale);
      expect(r.statusCode, `${String(stale)}: ${r.body}`).toBe(409);
      const answer = r.json() as { error: string; version: string | null; body: Dossier | null };
      expect(answer.error).toBe('This was changed in another tab or on another device after this page read it, so this change was not saved. Load the newer version, or keep what you typed here.');
      expect(answer.version).toBe(v2);
      expect(answer.body?.title).toBe('Tab one, later');
    }
    const after = await state(who);
    expect(after.dossier.title).toBe('Tab one, later');
    expect(after.versions.dossier).toBe(v2);

    // "Keep what I typed here": based on the version the 409 named, the older tab's words land.
    const kept = await putDossier(who, dossierWith(blank, { title: 'Tab two, kept' }), v2);
    expect(kept.statusCode, kept.body).toBe(200);
    expect((await state(who)).dossier.title).toBe('Tab two, kept');
  });

  it('each kind has its own version: a letter is written on its own, and a stale letter is refused without touching the dossier', async () => {
    const before = await state(who);
    expect(before.versions.dossier).toMatch(VERSION);
    expect(before.versions.letter).toBeNull();
    const letter = await putDraft(who, 'letter', { me: 'Two Tabs Studio' }, null);
    expect(letter.statusCode, letter.body).toBe(200);
    const stale = await putDraft(who, 'letter', { me: 'Older copy' }, null);
    expect(stale.statusCode, stale.body).toBe(409);
    expect((stale.json() as { body: { me: string } }).body.me).toBe('Two Tabs Studio');
    const after = await state(who);
    expect(after.letter['me']).toBe('Two Tabs Studio');
    expect(after.versions.dossier).toBe(before.versions.dossier);
    expect(after.versions.letter).toBe((letter.json() as { version: string }).version);
  });

  it('a write naming no version, or one that is not a version, is refused and tells the person to reload; nothing is written', async () => {
    const before = await state(who);
    const reload = 'This page is out of date and cannot save. Copy anything you need from it, then reload the page.';
    const cases: Record<string, unknown>[] = [
      { body: dossierWith(before.dossier, { title: 'From a page opened before the update' }) },
      { body: dossierWith(before.dossier, { title: 'Version undefined' }), basedOn: 'yesterday' },
      { body: dossierWith(before.dossier, { title: 'Version a number' }), basedOn: 3 },
      // Milliseconds only: what a JavaScript Date would make, and never a version.
      { body: dossierWith(before.dossier, { title: 'Version cut short' }), basedOn: new Date().toISOString() },
    ];
    for (const payload of cases) {
      const r = await call(who, 'PUT', '/v1/fashion-law/drafts/dossier', payload);
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json()).toEqual({ error: reload });
    }
    const after = await state(who);
    expect(after.dossier).toEqual(before.dossier);
    expect(after.versions).toEqual(before.versions);
  });

  it('two "Start a new design" at once put the matter aside once, and each answers the version it wrote', async () => {
    const base = await state(who);
    const named = await putDossier(who, dossierWith(base.dossier, { matter: { ...base.dossier.matter, name: 'Twice-cleared capsule' } }));
    expect(named.statusCode, named.body).toBe(200);
    const matterId = base.dossier.matter.id;
    const asideRows = async (): Promise<number> => (await owner<{ n: number }[]>`
      select count(*)::int as n from law_matters where user_id = ${ids[who]}::uuid and matter ->> 'name' = 'Twice-cleared capsule'`)[0]?.n ?? -1;
    expect(await asideRows()).toBe(0);

    // Both calls are held at the same point — after reading the dossier, before putting its matter aside — by a lock
    // that lets every read through and no insert, so the race is the same on every run rather than a matter of timing.
    const held: { both?: Promise<Awaited<ReturnType<typeof call>>[]> } = {};
    await owner.begin(async (sql) => {
      await sql`lock table law_matters in share mode`;
      held.both = Promise.all([
        call(who, 'POST', '/v1/fashion-law/dossier/new', {}),
        call(who, 'POST', '/v1/fashion-law/dossier/new', {}),
      ]);
      const deadline = Date.now() + 15_000;
      for (;;) {
        const [w] = await owner<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
        if ((w?.n ?? 0) >= 2) break;
        if (Date.now() > deadline) throw new Error('the two calls never both reached a lock');
        await new Promise((resolve) => { setTimeout(resolve, 25); });
      }
      // The lock is released when this transaction ends, and the two calls go on from where they were held.
    });
    if (held.both === undefined) throw new Error('the two calls were never made');
    const answers = await held.both;
    expect(answers.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await asideRows()).toBe(1);
    const after = await state(who);
    expect(after.matters.filter((m) => m.name === 'Twice-cleared capsule').map((m) => m.id)).toEqual([matterId]);
    // The one written last is what is stored, and its answer named the version stored.
    const versions = answers.map((r) => (r.json() as { version: string }).version);
    for (const v of versions) expect(v).toMatch(VERSION);
    expect(versions).toContain(after.versions.dossier);
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('starting a new design', () => {
  it('puts a named matter aside once, newest first, and starts again with a new matter; an unnamed one is not kept', async () => {
    const who: Who = 'fresh';
    const first = (await state(who)).dossier;
    expect(first.matter.name).toBe('Ikat kurta');
    const r = await call(who, 'POST', '/v1/fashion-law/dossier/new', {});
    expect(r.statusCode, r.body).toBe(200);
    const after = r.json() as { dossier: Dossier; matters: Matter[] };
    expect(after.dossier.matter.id).not.toBe(first.matter.id);
    expect(after.dossier.matter.name).toBe('');
    expect(after.matters.map((m) => m.id)).toEqual([first.matter.id]);
    expect(after.matters[0]).toMatchObject({ name: 'Ikat kurta' });
    // The new, unnamed matter is not put aside; a second named one goes first.
    const again = (await call(who, 'POST', '/v1/fashion-law/dossier/new', {})).json() as { dossier: Dossier; matters: Matter[] };
    expect(again.matters.map((m) => m.id)).toEqual([first.matter.id]);
    const second = again.dossier;
    expect((await putDossier(who, dossierWith(second, { matter: { ...second.matter, name: 'Block print sari' } }))).statusCode).toBe(200);
    const third = (await call(who, 'POST', '/v1/fashion-law/dossier/new', {})).json() as { matters: Matter[] };
    expect(third.matters.map((m) => m.id)).toEqual([second.matter.id, first.matter.id]);
    expect((await state(who)).matters.map((m) => m.name)).toEqual(['Block print sari', 'Ikat kurta']);
    // A matter put aside is still one the questions can be about.
    const asked = await call(who, 'POST', '/v1/fashion-law/ask', { question: 'Can I file a print?', tags: [], book: 'DA', everyBook: true, matterId: first.matter.id });
    expect((asked.json() as AskAnswer).matter).toBe('Ikat kurta');
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('saved answers', () => {
  const libraryInput = (id: string, codes: string[]) => ({
    id, question: 'How long does a registered design last?', answer: libraryAnswer(located(codes)), chapters: codes,
    matter: '', writtenBy: 'library', modelLabel: null, askedOn: '2026-12-16',
  });

  it('saves one, keeps it unchanged when the same id comes again, and removes it', async () => {
    const codes = book('DA').chapters.slice(0, 3).map((c) => c.code);
    const id = randomUUID();
    const r = await call('designer', 'POST', '/v1/fashion-law/answers', libraryInput(id, codes));
    expect(r.statusCode, r.body).toBe(201);
    const twice = await call('designer', 'POST', '/v1/fashion-law/answers', { ...libraryInput(id, codes), question: 'Something else entirely?' });
    expect(twice.statusCode, twice.body).toBe(200);
    expect((twice.json() as { answer: Saved }).answer.question).toBe('How long does a registered design last?');
    const kept = (await state('designer')).answers.filter((a) => a.id === id);
    expect(kept.length).toBe(1);
    expect(kept[0]).toMatchObject({ writtenBy: 'library', modelLabel: null, chapters: codes });
    expect((await call('designer', 'DELETE', `/v1/fashion-law/answers/${id}`)).statusCode).toBe(204);
    expect((await call('designer', 'DELETE', `/v1/fashion-law/answers/${id}`)).statusCode).toBe(404);
    expect((await state('designer')).answers.some((a) => a.id === id)).toBe(false);
  });

  it('a library answer must be the library’s own text; a model answer must name its model; the library’s names none', async () => {
    const codes = book('DA').chapters.slice(0, 2).map((c) => c.code);
    const cases: [Record<string, unknown>, string][] = [
      [{ ...libraryInput(randomUUID(), codes), answer: 'The library says you are fine.' }, 'That is not the library’s own text for those chapters.'],
      [{ ...libraryInput(randomUUID(), codes), modelLabel: 'Test Model 1' }, 'The library’s own answer names no model.'],
      [{ ...libraryInput(randomUUID(), codes), writtenBy: 'model', modelLabel: null }, 'A model’s answer names the model.'],
      [{ ...libraryInput(randomUUID(), codes), chapters: ['ZZ-1'] }, 'An answer names the one to eight library chapters it was written from.'],
    ];
    for (const [payload, error] of cases) {
      const r = await call('designer', 'POST', '/v1/fashion-law/answers', payload);
      expect(r.statusCode, error).toBe(400);
      expect(r.json()).toEqual({ error });
    }
    const model = await call('designer', 'POST', '/v1/fashion-law/answers', {
      ...libraryInput(randomUUID(), codes), answer: 'Ten years from filing [DA-11].', writtenBy: 'model', modelLabel: 'Test Model 1',
    });
    expect(model.statusCode, model.body).toBe(201);
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('review requests', () => {
  let sentId = '';
  let lawyerId = '';
  let viewSha = '';

  it('an unnamed matter is refused: “Name your matter first.”', async () => {
    const r = await call('outsider', 'POST', '/v1/fashion-law/reviews', { recipient: 'styleit', note: '' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Name your matter first.' });
  });

  it('a lawyer’s copy is recorded as downloaded and mails nobody', async () => {
    const before = await careMail();
    const r = await call('designer', 'POST', '/v1/fashion-law/reviews', { recipient: 'lawyer', note: 'For Ms Rao.' });
    expect(r.statusCode, r.body).toBe(201);
    const review = (r.json() as { review: Review }).review;
    expect(review).toMatchObject({ recipient: 'lawyer', status: 'downloaded', matterName: 'Monsoon edit', note: 'For Ms Rao.', reply: null });
    lawyerId = review.id;
    expect((await careMail()).n).toBe(before.n);
  });

  it('a request to the Styleit team is sent, with exactly one mail to the care address linking to Consult us', async () => {
    const before = await careMail();
    const blank = (await state('designer')).dossier;
    const shot = await upload('designer', 900, 600, 30);
    viewSha = shot.sha;
    expect((await putDossier('designer', dossierWith(blank, { title: 'Monsoon ikat kurta', views: [{ sha: shot.sha, w: 900, h: 600, label: 'Front', cap: '' }] }))).statusCode).toBe(200);
    const r = await call('designer', 'POST', '/v1/fashion-law/reviews', { recipient: 'styleit', note: 'Please check the class.' });
    expect(r.statusCode, r.body).toBe(201);
    const review = (r.json() as { review: Review }).review;
    expect(review).toMatchObject({ recipient: 'styleit', status: 'sent', matterName: 'Monsoon edit', title: 'Monsoon ikat kurta', note: 'Please check the class.' });
    sentId = review.id;
    const after = await careMail();
    expect(after.n).toBe(before.n + 1);
    const mail = after.text[after.text.length - 1] ?? '';
    expect(mail).toContain('Person designer sent a design for review');
    expect(mail).toContain('Design: Monsoon ikat kurta. Matter: Monsoon edit.');
    expect(mail).toContain('Their note: Please check the class.');
    expect(mail).toContain('https://studio.example/admin/consult');
    // What was sent does not change when the draft does.
    const now = (await state('designer')).dossier;
    expect((await putDossier('designer', dossierWith(now, { title: 'Renamed later' }))).statusCode).toBe(200);
    const read = (await call('boss', 'GET', `/v1/admin/cms/consult/law-reviews/${sentId}`)).json() as { review: { title: string; dossier: Dossier } };
    expect(read.review.title).toBe('Monsoon ikat kurta');
    expect(read.review.dossier.title).toBe('Monsoon ikat kurta');
  });

  it('refuses a recipient it does not know and an overlong note', async () => {
    expect((await call('designer', 'POST', '/v1/fashion-law/reviews', { recipient: 'court', note: '' })).statusCode).toBe(400);
    expect((await call('designer', 'POST', '/v1/fashion-law/reviews', { recipient: 'admin', note: 'n'.repeat(2001) })).statusCode).toBe(400);
  });

  describe('the reviewer’s side (Consult us ▸ Design reviews)', () => {
    it('is refused to a member who is not a platform administrator, and to a team member without Consult us', async () => {
      for (const who of ['designer', 'creatorDesk'] as const) {
        expect((await call(who, 'GET', '/v1/admin/cms/consult/law-reviews')).statusCode, who).toBe(403);
        expect((await call(who, 'POST', `/v1/admin/cms/consult/law-reviews/${sentId}/move`, { status: 'in_review' })).statusCode, who).toBe(403);
      }
    });

    it('lists what was sent to the team (never a lawyer’s copy), reads one with its dossier, and shows only that dossier’s pictures', async () => {
      for (const who of ['boss', 'consultDesk'] as const) {
        const r = await call(who, 'GET', '/v1/admin/cms/consult/law-reviews');
        expect(r.statusCode, `${who}: ${r.body}`).toBe(200);
        const list = (r.json() as { reviews: { id: string; ref: string; to: string; matter: string; who: string; org: string; images: number }[] }).reviews;
        const mine = list.find((x) => x.id === sentId);
        expect(mine).toMatchObject({ to: 'styleit', matter: 'Monsoon edit', who: 'Person designer', org: 'Ikat House', images: 1 });
        expect(mine?.ref).toMatch(/^LAW-/);
        expect(list.some((x) => x.id === lawyerId)).toBe(false);
      }
      expect((await call('boss', 'GET', `/v1/admin/cms/consult/law-reviews/${lawyerId}`)).statusCode).toBe(404);
      const picture = await call('boss', 'GET', `/v1/admin/cms/consult/law-reviews/${sentId}/images/${viewSha}`);
      expect(picture.statusCode).toBe(200);
      expect(picture.headers['content-type']).toBe('image/jpeg');
      expect(Buffer.from(picture.rawPayload).equals(jpeg(900, 600, 30))).toBe(true);
      const other = await upload('designer', 50, 50, 31);
      expect((await call('boss', 'GET', `/v1/admin/cms/consult/law-reviews/${sentId}/images/${other.sha}`)).statusCode).toBe(404);
    });

    it('Reviewed needs a reply; with one, the sender reads it; a reviewed request moves no further', async () => {
      const move = (status: string, reply?: string) => call('boss', 'POST', `/v1/admin/cms/consult/law-reviews/${sentId}/move`, { status, ...(reply === undefined ? {} : { reply }) });
      const blank = await move('reviewed', '   ');
      expect(blank.statusCode).toBe(400);
      expect(blank.json()).toEqual({ error: 'Write the reply the designer will read.' });
      expect((await move('in_review')).json()).toEqual({ id: sentId, status: 'in_review', sent: null });
      expect((await state('designer')).reviews.find((x) => x.id === sentId)).toMatchObject({ status: 'in_review', reply: null });
      const done = await move('reviewed', 'Class 02 is right. File before the show on 3 January.');
      expect(done.statusCode, done.body).toBe(200);
      // The designer is told by email that the reply is there, with the reply in it.
      expect(done.json()).toEqual({ id: sentId, status: 'reviewed', sent: { queued: 1, failed: 0 } });
      const told = await owner<{ text_body: string; subject: string }[]>`
        select text_body, subject from mail_outbox where to_email = 'designer@law.test' order by created_at, id`;
      expect(told).toHaveLength(1);
      expect(told[0]?.subject).toMatch(/^Your design review: /);
      expect(told[0]?.text_body).toContain('Class 02 is right. File before the show on 3 January.');
      expect(told[0]?.text_body).toContain('/fashion-law#saved');
      const seen = (await state('designer')).reviews.find((x) => x.id === sentId);
      expect(seen).toMatchObject({ status: 'reviewed', reply: 'Class 02 is right. File before the show on 3 January.' });
      expect(typeof seen?.repliedAt).toBe('string');
      // Each move left one audit row, naming the request and the step, as every write in sir's panel does.
      const audited = await owner<{ action: string; before: { status: string }; after: { status: string } }[]>`
        select action, before, after from admin_audit where target_kind = 'law_review' and target_id = ${sentId} order by created_at, id`;
      expect(audited.map((a) => [a.action, a.before.status, a.after.status])).toEqual([
        ['law_review.move', 'sent', 'in_review'], ['law_review.move', 'in_review', 'reviewed']]);
      const later = await move('in_review');
      expect(later.statusCode).toBe(400);
      expect((await call('boss', 'POST', `/v1/admin/cms/consult/law-reviews/${sentId}/move`, { status: 'closed' })).statusCode).toBe(400);
      expect((await call('boss', 'POST', `/v1/admin/cms/consult/law-reviews/${lawyerId}/move`, { status: 'in_review' })).statusCode).toBe(404);
    });
  });
});

/* ════════════════════════════════════════════════════════════════════════ */

describe('a person’s library is their own', () => {
  it('a colleague in the same studio and a member of another studio read none of the drafts, answers, pictures or reviews', async () => {
    const mine = await state('designer');
    // Non-vacuity: there is something of the designer's to leak.
    expect(mine.dossier.matter.name).toBe('Monsoon edit');
    expect(mine.answers.length).toBeGreaterThan(0);
    expect(mine.reviews.length).toBeGreaterThan(0);
    const picture = mine.dossier.views[0]?.sha ?? '';
    expect(picture).toMatch(/^[0-9a-f]{64}$/);
    const answer = mine.answers[0]?.id ?? '';

    for (const who of ['colleague', 'outsider'] as const) {
      const theirs = await state(who);
      expect(theirs.dossier.matter.id, who).not.toBe(mine.dossier.matter.id);
      expect(theirs.dossier.matter.name, who).toBe('');
      expect(theirs.matters, who).toEqual([]);
      expect(theirs.answers, who).toEqual([]);
      expect(theirs.reviews, who).toEqual([]);
      expect((await call(who, 'GET', `/v1/fashion-law/images/${picture}`)).statusCode, who).toBe(404);
      expect((await call(who, 'DELETE', `/v1/fashion-law/answers/${answer}`)).statusCode, who).toBe(404);
      // Saving under the designer's answer id neither reads nor changes it.
      const clash = await call(who, 'POST', '/v1/fashion-law/answers', {
        id: answer, question: 'Mine now?', answer: 'Ten years [DA-11].', chapters: ['DA-11'], matter: '', writtenBy: 'model', modelLabel: 'Test Model 1', askedOn: '2026-12-16',
      });
      expect(clash.statusCode, who).toBe(409);
      expect(clash.body, who).not.toContain(mine.answers[0]?.question ?? 'unreachable');
    }
    expect((await state('designer')).answers.find((a) => a.id === answer)).toEqual(mine.answers[0]);
    // The storage tier: another studio's upload of the same bytes is under its own prefix, and reads back its own row only.
    const storage = createS3Storage(TEST_STORAGE);
    expect(await storage.head(`fashion-law/${OTHER}/${picture}`)).toBeNull();
  });
});
