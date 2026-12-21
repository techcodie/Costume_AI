/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): the library, asking it, and what a person keeps while they use it.
 * The shapes are apps/web/lib/fashion-law/contract.ts, route for route.
 *
 *   GET    /v1/fashion-law/library             every book, its chapters' titles, summaries, keywords
 *   GET    /v1/fashion-law/chapters/:code      one chapter whole, where it sits, three to check also
 *   GET    /v1/fashion-law/books/:id           one book whole
 *   POST   /v1/fashion-law/ask                 {question, tags, book, everyBook, matterId} → an answer
 *   GET    /v1/fashion-law/state               the drafts, matters put aside, saved answers, reviews, and each draft's version
 *   PUT    /v1/fashion-law/drafts/:kind        {body, basedOn} → {version}; dossier | letter | checks; 409 when basedOn is stale
 *   POST   /v1/fashion-law/dossier/new         puts the matter aside (when named) → {dossier, matters, version}
 *   POST   /v1/fashion-law/answers             a saved answer → 201; the same id again → 200, unchanged
 *   DELETE /v1/fashion-law/answers/:id         204
 *   POST   /v1/fashion-law/images              {dataUrl (JPEG), width, height} → {sha, w, h}; 402 past the plan's storage,
 *                                              429 past LAW_DAILY.images new pictures in 24 hours
 *   GET    /v1/fashion-law/images/:sha         the picture, only one of the person's own
 *   POST   /v1/fashion-law/reviews             {recipient, note} → 201 {review}: the stored dossier, as it is now;
 *                                              429 past LAW_DAILY.reviews in 24 hours
 *
 *   Sir's CMS, Consult us ▸ Design reviews (Leads; a Consult us team member reaches it through 0209's gate, whose
 *   `cms/consult` route covers everything below it):
 *   GET    /v1/admin/cms/consult/law-reviews
 *   GET    /v1/admin/cms/consult/law-reviews/:id
 *   GET    /v1/admin/cms/consult/law-reviews/:id/images/:sha
 *   POST   /v1/admin/cms/consult/law-reviews/:id/move   {status: in_review | reviewed, reply?}
 *
 * ── WHO WROTE AN ANSWER ──
 *
 * The chapters an answer is written from are found by the library's word match (fashion-law/library.ts), never by
 * a model. A model then writes from exactly those chapters — the research answer, which refuses a citation to
 * anything it was not given — and the answer says which model. When no model can (switched off, the month's budget
 * used, the answer refused, or the chapters do not answer it), the answer is the library's own text for those
 * chapters, says so (`writtenBy: 'library'`, no model named), and carries a note saying why.
 *
 * Everything a person keeps is theirs alone in their studio: every query names the user as well as RLS (0229).
 *
 * ── TWO COPIES OF ONE DRAFT ──
 *
 * The page reads the drafts once and sends each one whole, so a second tab or device holding an older copy would
 * put it back over newer work, and both would say "Saved". So each draft has a VERSION — its row's updated_at — and
 * a write names the version it was based on (`basedOn`, null when no row was read). A write based on anything but
 * the stored version is refused 409 with the stored version and body, and the page asks the person which to keep.
 * A write that names no version at all is a page from before this rule: it is refused, never let through.
 */
import { createHash, randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ProviderUnavailableError, defaultProviderName, modelLabel, runResearchAnswer } from '@costume/llm';

import { isUuid, type DeferredReply, type OrgRouteWrapper } from '../app.js';
import { budgetFor, renewalWords } from '../ai-budget.js';
import { limitReply } from '../ai-limits.js';
import { limitRefusal } from '../billing/state.js';
import {
  CHAPTER_CODE, bookOf, chapterOf, libraryAnswer, libraryIndex, relatedTo, sourcesFor, type Located,
} from '../fashion-law/library.js';
import {
  PICTURE_NOT_HERE, SHA256, blankDossier, blankLetter, day, named, readChecks, readDossier, readLetter, readMatter, withSizes,
  type Dossier, type Matter,
} from '../fashion-law/drafts.js';
import { jpegSize, pictureType } from '../images/picture-type.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';
import { sendCmsMessage, type Recipient as MessageRecipient } from '../cms/messages.js';
import { careAddress } from './messaging.js';

const MAX_QUESTION = 500;
const MAX_TAGS = 8;
/** A picture as the page sends it: resized to 900px (sir's resizeImg) is far below this. */
export const LAW_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 4000;

/** Sir's own words where he has them (his ui.js, the `ask` catch), else in the same voice. */
export const LAW_NOTES = {
  unavailable: 'AI answers are switched off for this page, so this shows the library text.',
  refused: 'The AI answer could not be completed, so this shows the library text.',
  unanswerable: 'The chapters found do not answer this directly, so this shows what the library says in them.',
  budget: (renewsOn: string): string => `This month’s AI budget is used, so this shows the library text. It renews on ${renewalWords(renewsOn)}.`,
  /** The AI service's own limit (service-limits.ts): its sentence, then what is shown instead. */
  limit: (said: string): string => `${said} Meanwhile, this shows the library text.`,
} as const;

/**
 * Whether a model can be asked at all. A production server set to LLM_PROVIDER=fake has none connected (the live
 * site runs so, to bill nobody): there the library answers in its own words, as sir's file does without a key. The
 * fake's text is a test bench's, labelled as such, and never what a person reads on the real site.
 */
export function lawModelConnected(env: NodeJS.ProcessEnv = process.env): boolean {
  return !(env['NODE_ENV'] === 'production' && defaultProviderName(env) === 'fake');
}

/**
 * What one person may add in any 24 hours: new pictures (each kept in storage) and reviews sent (each a whole copy of
 * the dossier, and for the team an email). A picture already added counts once, however often it is sent again.
 */
export const LAW_DAILY = { images: 60, reviews: 10 } as const;

/**
 * Null when the person may add one more of `what` now; else why not, and in about how many hours they may. Held per
 * person and per kind (an advisory lock to the transaction's end), so two at the same moment cannot both pass the last
 * place. The hours are counted by the database's own clock, from the one that leaves the 24 hours next.
 */
async function dailyRefusal(tx: OrgTx, who: Membership, what: keyof typeof LAW_DAILY): Promise<string | null> {
  const cap = LAW_DAILY[what];
  await tx`select pg_advisory_xact_lock(hashtextextended(${`law_daily:${what}:${who.userId}`}, 0))`;
  // The cap-th newest in the window: while one is there, the window is full, and it is the next to leave it.
  const [full] = what === 'images'
    ? await tx<{ hours: number }[]>`
      select ceil(extract(epoch from (added_at + interval '24 hours' - now())) / 3600)::int as hours from law_images
      where user_id = ${who.userId}::uuid and added_at > now() - interval '24 hours'
      order by added_at desc offset ${cap - 1} limit 1`
    : await tx<{ hours: number }[]>`
      select ceil(extract(epoch from (sent_at + interval '24 hours' - now())) / 3600)::int as hours from law_reviews
      where user_id = ${who.userId}::uuid and sent_at > now() - interval '24 hours'
      order by sent_at desc offset ${cap - 1} limit 1`;
  if (full === undefined) return null;
  const hours = Math.max(1, full.hours);
  const wait = `in about ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return what === 'images'
    ? `You have added ${cap} pictures in the last 24 hours, the most a day allows. You can add more ${wait}.`
    : `You have sent ${cap} design reviews in the last 24 hours, the most a day allows. You can send another ${wait}.`;
}

const RECIPIENT_NAMES = { styleit: 'the Styleit team', admin: 'the Admin', lawyer: 'a lawyer' } as const;
type Recipient = keyof typeof RECIPIENT_NAMES;
const isRecipient = (v: unknown): v is Recipient => v === 'styleit' || v === 'admin' || v === 'lawyer';

const body = (request: FastifyRequest): Record<string, unknown> => {
  const b = request.body;
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {};
};
const today = (): string => new Date().toISOString().slice(0, 10);
const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const imageKey = (orgId: string, sha: string): string => `fashion-law/${orgId}/${sha}`;

/**
 * A draft's version as the API says it: updated_at in UTC to the microsecond, made by Postgres in every query below as
 *   to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
 * which `::text::timestamptz` reads back exactly. It never passes through a JavaScript Date, which keeps milliseconds
 * only — and a parameter cast straight to timestamptz does: the driver then sends it as a Date, the microseconds are
 * cut, and no stored version ever matches. Hence `::text` first, as `::text::jsonb` is everywhere here.
 */
const VERSION = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** What a refused draft write says, in words a person can act on. */
export const DRAFT_WORDS = {
  changedElsewhere: 'This was changed in another tab or on another device after this page read it, so this change was not saved. Load the newer version, or keep what you typed here.',
  reload: 'This page is out of date and cannot save. Copy anything you need from it, then reload the page.',
} as const;

/** A chapter's whole text for the model: its summary, every paragraph, and its key points. */
function sourceText({ chapter }: Located): string {
  return [chapter.summary, ...chapter.body, ...(chapter.points.length > 0 ? [`Key points: ${chapter.points.join(' ')}`] : [])].join('\n');
}

/**
 * A matter's file listed by its name only — any file not a picture, or a picture that could not be made — has nothing
 * uploaded, and says so wherever the files are listed (the page's lib/fashion-law/docs.ts NAME_ONLY, the same words).
 */
export const NAME_ONLY = 'listed by name only, not uploaded';

/** One short line about the matter a question is asked about, as sir's prompt carried it. */
export function matterLine(m: Matter): string {
  const notes = m.notes.trim().length > 300 ? `${m.notes.trim().slice(0, 300)}…` : m.notes.trim();
  return [
    `The question is about the matter "${m.name.trim()}"${m.date === '' ? '' : ` (${m.date})`}.`,
    ...(m.event.trim() === '' ? [] : [`Event: ${m.event.trim()}.`]),
    ...(notes === '' ? [] : [`Notes: ${notes}`]),
    ...(m.files.length === 0 ? [] : [
      `Attached files: ${m.files.filter((f) => f.n !== '').map((f) => (f.sha === null ? `${f.n} (${NAME_ONLY})` : f.n)).join(', ')}.`,
    ]),
  ].join(' ');
}

/* ── what a person keeps ─────────────────────────────────────────────────── */

type DraftKind = 'dossier' | 'letter' | 'checks';
interface StoredDraft { body: unknown; version: string }

/** A kind's stored draft and its version; undefined when none is stored. `lock` holds the row to the transaction's end. */
async function storedDraft(tx: OrgTx, who: Membership, kind: DraftKind, lock: 'lock' | 'read' = 'read'): Promise<StoredDraft | undefined> {
  const [row] = lock === 'lock'
    ? await tx<StoredDraft[]>`
      select body, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version
      from law_drafts where user_id = ${who.userId}::uuid and kind = ${kind} for update`
    : await tx<StoredDraft[]>`
      select body, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version
      from law_drafts where user_id = ${who.userId}::uuid and kind = ${kind}`;
  return row;
}

/** A stored dossier, normalised; null when none is stored (the page then starts a blank one). */
function dossierOf(raw: StoredDraft | undefined): Dossier | null {
  if (raw === undefined) return null;
  const read = readDossier(raw.body);
  // Written through readDossier, so this cannot fail; if it ever does, the page starts again rather than reading a lie.
  return 'error' in read ? null : read.dossier;
}

async function storedDossier(tx: OrgTx, who: Membership): Promise<Dossier | null> {
  return dossierOf(await storedDraft(tx, who, 'dossier'));
}

/** A stored draft in the contract's shape, for the 409 that names it. */
function shapeOf(kind: DraftKind, raw: StoredDraft): unknown {
  if (kind === 'letter') return readLetter(raw.body);
  if (kind === 'checks') return readChecks(raw.body);
  return dossierOf(raw);
}

/**
 * A write based on `basedOn`: the stored version, or null when no row was read. It lands only when that is still
 * the stored version — an UPDATE whose WHERE names it (a concurrent write holds the row, and the WHERE is checked
 * again on the row it leaves), or an INSERT that finds no row — and answers the new version. Otherwise nothing is
 * written, and the answer is the draft as it is stored now.
 */
async function putDraft(
  tx: OrgTx, who: Membership, kind: DraftKind, value: object, basedOn: string | null,
): Promise<{ version: string } | { stale: StoredDraft | undefined }> {
  const body = JSON.stringify(value);
  const [row] = basedOn === null
    ? await tx<{ version: string }[]>`
      insert into law_drafts (org_id, user_id, kind, body, updated_at)
      values (${who.orgId}::uuid, ${who.userId}::uuid, ${kind}, ${body}::text::jsonb, clock_timestamp())
      on conflict (org_id, user_id, kind) do nothing
      returning to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version`
    : await tx<{ version: string }[]>`
      update law_drafts set body = ${body}::text::jsonb, updated_at = clock_timestamp()
      where user_id = ${who.userId}::uuid and kind = ${kind} and updated_at = ${basedOn}::text::timestamptz
      returning to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version`;
  if (row !== undefined) return { version: row.version };
  return { stale: await storedDraft(tx, who, kind) };
}

/** A write whatever is stored: only "Start a new design", which holds the row (storedDraft 'lock') while it decides. */
async function replaceDraft(tx: OrgTx, who: Membership, kind: DraftKind, value: object): Promise<string> {
  const [row] = await tx<{ version: string }[]>`
    insert into law_drafts (org_id, user_id, kind, body, updated_at)
    values (${who.orgId}::uuid, ${who.userId}::uuid, ${kind}, ${JSON.stringify(value)}::text::jsonb, clock_timestamp())
    on conflict (org_id, user_id, kind) do update set body = excluded.body, updated_at = excluded.updated_at
    returning to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version`;
  if (row === undefined) throw new Error('impossible: an upsert of law_drafts returned no row');
  return row.version;
}

async function mattersAside(tx: OrgTx, who: Membership): Promise<Matter[]> {
  const rows = await tx<{ id: string; matter: unknown }[]>`
    select id, matter from law_matters where user_id = ${who.userId}::uuid
    order by put_aside_at desc, id`;
  return rows.flatMap((r) => {
    const read = readMatter({ ...(typeof r.matter === 'object' && r.matter !== null ? r.matter : {}), id: r.id });
    return 'error' in read ? [] : [read.matter];
  });
}

interface AnswerRow {
  id: string; question: string; answer: string; chapters: string[]; matter: string;
  written_by: 'library' | 'model'; model_label: string | null; asked_on: string; saved_at: Date;
}
const answerShape = (r: AnswerRow) => ({
  id: r.id, question: r.question, answer: r.answer, chapters: r.chapters, matter: r.matter,
  writtenBy: r.written_by, modelLabel: r.model_label, askedOn: r.asked_on, savedAt: iso(r.saved_at),
});

interface ReviewRow {
  id: string; recipient: Recipient; matter_name: string; title: string; note: string;
  status: 'sent' | 'in_review' | 'reviewed' | 'downloaded'; reply: string | null; replied_at: Date | null; sent_at: Date;
}
const reviewShape = (r: ReviewRow) => ({
  id: r.id, recipient: r.recipient, matterName: r.matter_name, title: r.title, note: r.note, status: r.status,
  reply: r.reply, repliedAt: r.replied_at === null ? null : iso(r.replied_at), sentAt: iso(r.sent_at),
});

/** The sizes of the pictures a draft names, from the person's own uploads; null when one is not theirs. */
async function uploadedSizes(tx: OrgTx, who: Membership, shas: readonly string[]): Promise<Map<string, { w: number; h: number }> | null> {
  const wanted = [...new Set(shas)];
  if (wanted.length === 0) return new Map();
  const rows = await tx<{ sha256: string; width: number; height: number }[]>`
    select sha256, width, height from law_images
    where user_id = ${who.userId}::uuid and sha256 = any(${wanted}::text[])`;
  const sizes = new Map(rows.map((r) => [r.sha256, { w: r.width, h: r.height }]));
  return wanted.every((s) => sizes.has(s)) ? sizes : null;
}

function sendPicture(reply: DeferredReply, bytes: Uint8Array): DeferredReply {
  reply.header('content-type', 'image/jpeg');
  reply.header('x-content-type-options', 'nosniff');
  reply.header('content-security-policy', "default-src 'none'; sandbox");
  reply.header('cache-control', 'private, max-age=3600');
  return reply.code(200).send(Buffer.from(bytes));
}

export function registerFashionLaw(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: { publicUrl: string }): void {
  /* ── the library ───────────────────────────────────────────────────────── */

  app.get('/v1/fashion-law/library', orgRoute(async () => libraryIndex()));

  app.get('/v1/fashion-law/chapters/:code', orgRoute(async ({ request, reply }) => {
    const { code } = request.params as { code: string };
    const here = CHAPTER_CODE.test(code) ? chapterOf(code) : null;
    if (here === null) return reply.code(404).send({ error: 'There is no such chapter in the library.' });
    const { chapter, book } = here;
    const index = book.chapters.findIndex((c) => c.code === chapter.code);
    const prev = book.chapters[index - 1];
    const next = book.chapters[index + 1];
    return {
      chapter,
      book: { id: book.id, name: book.name, kind: book.kind, cat: book.cat, scope: book.scope },
      index,
      count: book.chapters.length,
      prev: prev === undefined ? null : { code: prev.code, title: prev.title },
      next: next === undefined ? null : { code: next.code, title: next.title },
      // As sir's "Check also" shows them: the chapter, and its book's name and category.
      related: relatedTo(chapter.code).map((l) => ({ code: l.chapter.code, title: l.chapter.title, book: l.book.name, cat: l.book.cat })),
    };
  }));

  app.get('/v1/fashion-law/books/:id', orgRoute(async ({ request, reply }) => {
    const { id } = request.params as { id: string };
    const book = bookOf(id);
    if (book === null) return reply.code(404).send({ error: 'There is no such book in the library.' });
    return { book };
  }));

  /* ── asking ────────────────────────────────────────────────────────────── */

  app.post('/v1/fashion-law/ask', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const b = body(request);
    const unknown = Object.keys(b).filter((k) => !['question', 'tags', 'book', 'everyBook', 'matterId'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const question = typeof b['question'] === 'string' ? b['question'].trim() : '';
    if (question === '' || question.length > MAX_QUESTION) return reply.code(400).send({ error: `Ask a question of 1 to ${MAX_QUESTION} characters.` });
    const rawTags = b['tags'];
    if (!Array.isArray(rawTags) || !rawTags.every((t): t is string => typeof t === 'string')) {
      return reply.code(400).send({ error: 'Send the tagged chapters as a list of codes.' });
    }
    const tags = [...new Set(rawTags)];
    if (tags.length > MAX_TAGS) return reply.code(400).send({ error: `Tag at most ${MAX_TAGS} chapters.` });
    const unknownTag = tags.find((t) => chapterOf(t) === null);
    if (unknownTag !== undefined) return reply.code(400).send({ error: 'A tagged chapter is not in the library. Untag it and ask again.' });
    const book = typeof b['book'] === 'string' ? bookOf(b['book']) : null;
    if (book === null) return reply.code(400).send({ error: 'Open one of the library’s books to ask in.' });
    if (typeof b['everyBook'] !== 'boolean') return reply.code(400).send({ error: 'Say whether to search every book.' });
    const everyBook = b['everyBook'];
    const rawMatter = b['matterId'] ?? null;
    if (rawMatter !== null && (typeof rawMatter !== 'string' || !isUuid(rawMatter))) return reply.code(404).send({ error: 'There is no such matter.' });

    let matter: Matter | null = null;
    if (rawMatter !== null) {
      const id = rawMatter.toLowerCase();
      const dossier = await storedDossier(tx, membership);
      if (dossier !== null && dossier.matter.id === id) matter = dossier.matter;
      else matter = (await mattersAside(tx, membership)).find((m) => m.id === id) ?? null;
      if (matter === null) return reply.code(404).send({ error: 'There is no such matter.' });
    }

    const sources = sourcesFor(question, tags, book, everyBook);
    const chapters = sources.map((l) => l.chapter.code);
    const answered = (answer: string, writtenBy: 'library' | 'model', label: string | null, note: string | null) => ({
      question, answer, chapters, writtenBy, modelLabel: label, tagged: tags.length > 0, note,
      matter: matter === null ? '' : matter.name.trim(), askedOn: today(),
    });
    const fromLibrary = (note: string) => answered(libraryAnswer(sources), 'library', null, note);

    if (!lawModelConnected()) return fromLibrary(LAW_NOTES.unavailable);
    const budget = await budgetFor(tx);
    if (budget.used) return fromLibrary(LAW_NOTES.budget(budget.renewsOn));

    const labelled = sources.map((l, i) => ({ label: `S${i + 1}`, code: l.chapter.code, located: l }));
    const codeOf = new Map(labelled.map((s) => [s.label, s.code]));
    let outcome;
    try {
      outcome = await runResearchAnswer(
        matter === null ? question : `${question}\n${matterLine(matter)}`,
        labelled.map(({ label, located }) => ({
          label, kind: located.book.kind,
          title: `[${located.chapter.code}] ${located.chapter.title} (${located.book.name})`,
          text: sourceText(located),
        })),
      );
    } catch (error) {
      if (error instanceof ProviderUnavailableError) return fromLibrary(LAW_NOTES.unavailable);
      throw error;
    }
    const { call } = outcome;
    // Recorded whenever the model was reached: a refused or unusable answer was billed too.
    if (call.inputTokens + call.outputTokens > 0) {
      await recordUsage({ kind: 'research', inputTokens: call.inputTokens, outputTokens: call.outputTokens, costUsd: call.costUsd });
    }
    if (outcome.kind === 'refused') {
      const limited = limitReply(call);
      return fromLibrary(limited === null ? LAW_NOTES.refused : LAW_NOTES.limit(limited.body.message));
    }
    const { paragraphs, unanswerable } = outcome.value;
    if (unanswerable || paragraphs.length === 0) return fromLibrary(LAW_NOTES.unanswerable);
    // Each paragraph, then the chapters it rests on, by the library's own codes.
    const text = paragraphs.map((p) => `${p.text} ${p.sources.map((s) => `[${codeOf.get(s) ?? s}]`).join(' ')}`).join('\n');
    return answered(text, 'model', modelLabel(call.model), null);
  }));

  /* ── what a person keeps ───────────────────────────────────────────────── */

  app.get('/v1/fashion-law/state', orgRoute(async ({ tx, membership }) => {
    const dossierRow = await storedDraft(tx, membership, 'dossier');
    const dossier = dossierOf(dossierRow) ?? blankDossier(randomUUID());
    const letterRow = await storedDraft(tx, membership, 'letter');
    const checksRow = await storedDraft(tx, membership, 'checks');
    const answers = await tx<AnswerRow[]>`
      select id, question, answer, chapters, matter, written_by, model_label, asked_on::text as asked_on, saved_at
      from law_answers where user_id = ${membership.userId}::uuid
      order by saved_at desc, id`;
    const reviews = await tx<ReviewRow[]>`
      select id, recipient, matter_name, title, note, status, reply, replied_at, sent_at
      from law_reviews where user_id = ${membership.userId}::uuid
      order by sent_at desc, id`;
    return {
      dossier,
      letter: letterRow === undefined ? blankLetter() : readLetter(letterRow.body),
      checks: checksRow === undefined ? {} : readChecks(checksRow.body),
      matters: await mattersAside(tx, membership),
      answers: answers.map(answerShape),
      reviews: reviews.map(reviewShape),
      // What each write is based on: null where nothing is stored, so the first write inserts.
      versions: { dossier: dossierRow?.version ?? null, letter: letterRow?.version ?? null, checks: checksRow?.version ?? null },
    };
  }));

  app.put('/v1/fashion-law/drafts/:kind', orgRoute(async ({ tx, membership, request, reply }) => {
    const { kind } = request.params as { kind: string };
    if (kind !== 'dossier' && kind !== 'letter' && kind !== 'checks') return reply.code(404).send({ error: 'There is no such draft.' });
    const b = body(request);
    const raw = b['body'];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return reply.code(400).send({ error: 'Send the draft as an object.' });
    // No version named (undefined) is a page from before versions: its copy may be older than what is stored, so it
    // never lands.
    const basedOn = b['basedOn'];
    if (basedOn !== null && (typeof basedOn !== 'string' || !VERSION.test(basedOn))) return reply.code(400).send({ error: DRAFT_WORDS.reload });
    let value: object;
    if (kind === 'letter') value = readLetter(raw);
    else if (kind === 'checks') value = readChecks(raw);
    else {
      const read = readDossier(raw);
      if ('error' in read) return reply.code(400).send({ error: read.error });
      const sizes = await uploadedSizes(tx, membership, read.shas);
      if (sizes === null) return reply.code(400).send({ error: PICTURE_NOT_HERE });
      value = withSizes(read.dossier, sizes);
    }
    const put = await putDraft(tx, membership, kind, value, basedOn);
    if ('version' in put) return { version: put.version };
    const { stale } = put;
    return reply.code(409).send({
      error: DRAFT_WORDS.changedElsewhere,
      version: stale?.version ?? null,
      body: stale === undefined ? null : shapeOf(kind, stale),
    });
  }));

  /**
   * Sir's "Start a new design": a named matter is put aside (once), and the dossier starts again with a new matter.
   * The stored dossier is read HELD (for update): a second call at the same moment waits, then reads the blank one this
   * call wrote, so one matter is never put aside twice.
   */
  app.post('/v1/fashion-law/dossier/new', orgRoute(async ({ tx, membership }) => {
    const current = dossierOf(await storedDraft(tx, membership, 'dossier', 'lock'));
    if (current !== null && named(current.matter)) {
      const m = current.matter;
      const kept = { name: m.name, date: m.date, event: m.event, notes: m.notes, files: m.files };
      // Its own id when it is free; a matter id is a uuid the page minted, so it is taken only if someone sent another's.
      const [own] = await tx<{ id: string }[]>`
        select id from law_matters where id = ${m.id}::uuid and user_id = ${membership.userId}::uuid`;
      if (own === undefined) {
        const inserted = await tx<{ id: string }[]>`
          insert into law_matters (id, org_id, user_id, matter)
          values (${m.id}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid, ${JSON.stringify(kept)}::text::jsonb)
          on conflict (id) do nothing returning id`;
        if (inserted.length === 0) {
          await tx`insert into law_matters (id, org_id, user_id, matter)
            values (${randomUUID()}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid, ${JSON.stringify(kept)}::text::jsonb)`;
        }
      }
    }
    const dossier = blankDossier(randomUUID());
    const version = await replaceDraft(tx, membership, 'dossier', dossier);
    return { dossier, matters: await mattersAside(tx, membership), version };
  }));

  app.post('/v1/fashion-law/answers', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request);
    const id = typeof b['id'] === 'string' && isUuid(b['id']) ? b['id'].toLowerCase() : null;
    if (id === null) return reply.code(400).send({ error: 'The answer has no id. Ask again and save it.' });
    const question = typeof b['question'] === 'string' ? b['question'].trim() : '';
    if (question === '' || question.length > 1000) return reply.code(400).send({ error: 'The question is 1 to 1,000 characters.' });
    const answer = typeof b['answer'] === 'string' ? b['answer'] : '';
    if (answer.trim() === '' || answer.length > 8000) return reply.code(400).send({ error: 'The answer is 1 to 8,000 characters.' });
    const chapters = b['chapters'];
    if (!Array.isArray(chapters) || chapters.length < 1 || chapters.length > MAX_TAGS
      || !chapters.every((c): c is string => typeof c === 'string' && chapterOf(c) !== null)) {
      return reply.code(400).send({ error: 'An answer names the one to eight library chapters it was written from.' });
    }
    const matter = typeof b['matter'] === 'string' ? b['matter'] : '';
    if (matter.length > 200) return reply.code(400).send({ error: 'A matter’s name is 200 characters at most.' });
    const writtenBy = b['writtenBy'];
    const label = b['modelLabel'] ?? null;
    if (writtenBy === 'model') {
      if (typeof label !== 'string' || label.trim() === '' || label.length > 200) return reply.code(400).send({ error: 'A model’s answer names the model.' });
    } else if (writtenBy === 'library') {
      if (label !== null) return reply.code(400).send({ error: 'The library’s own answer names no model.' });
      // The library's text is the library's: it is checked, so a saved answer never says the library wrote other words.
      const located = chapters.flatMap((c) => { const l = chapterOf(c); return l === null ? [] : [l]; });
      if (answer !== libraryAnswer(located)) return reply.code(400).send({ error: 'That is not the library’s own text for those chapters.' });
    } else {
      return reply.code(400).send({ error: 'Say who wrote the answer: the library or a model.' });
    }
    const askedOn = day(b['askedOn']);
    if (askedOn === '') return reply.code(400).send({ error: 'Say the day it was asked, as YYYY-MM-DD.' });

    const inserted = await tx<AnswerRow[]>`
      insert into law_answers (id, org_id, user_id, question, answer, chapters, matter, written_by, model_label, asked_on)
      values (${id}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid, ${question}, ${answer}, ${chapters}::text[],
        ${matter}, ${writtenBy}, ${label}, ${askedOn}::date)
      on conflict (id) do nothing
      returning id, question, answer, chapters, matter, written_by, model_label, asked_on::text as asked_on, saved_at`;
    const fresh = inserted[0];
    if (fresh !== undefined) return reply.code(201).send({ answer: answerShape(fresh) });
    const [kept] = await tx<AnswerRow[]>`
      select id, question, answer, chapters, matter, written_by, model_label, asked_on::text as asked_on, saved_at
      from law_answers where id = ${id}::uuid and user_id = ${membership.userId}::uuid`;
    if (kept === undefined) return reply.code(409).send({ error: 'That answer cannot be saved under this id. Ask again and save it.' });
    return reply.code(200).send({ answer: answerShape(kept) });
  }));

  app.delete('/v1/fashion-law/answers/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!isUuid(id)) return reply.code(404).send({ error: 'There is no such saved answer.' });
    const gone = await tx`
      delete from law_answers where id = ${id}::uuid and user_id = ${membership.userId}::uuid
      returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such saved answer.' });
    return reply.code(204).send(undefined);
  }));

  /* ── pictures ──────────────────────────────────────────────────────────── */

  app.post('/v1/fashion-law/images', { bodyLimit: Math.ceil(LAW_IMAGE_MAX_BYTES * 1.4) + 4096 }, orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request);
    const m = typeof b['dataUrl'] === 'string' ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b['dataUrl']) : null;
    if (m === null) return reply.code(400).send({ error: 'Add the picture as a JPEG.' });
    const bytes = new Uint8Array(Buffer.from(m[1] ?? '', 'base64'));
    if (bytes.length === 0 || bytes.length > LAW_IMAGE_MAX_BYTES) return reply.code(400).send({ error: 'A picture is 4 MB at most.' });
    if (pictureType(bytes) !== 'image/jpeg') return reply.code(400).send({ error: 'Add the picture as a JPEG.' });
    // The PDF a dossier exports to embeds the JPEG as it is, at the size its own header says: read it, never trust it.
    const size = jpegSize(bytes);
    if (size === null) return reply.code(400).send({ error: 'That picture could not be read. Add it again.' });
    if (size.width > MAX_SIDE || size.height > MAX_SIDE) return reply.code(400).send({ error: 'A picture is 4,000 pixels a side at most.' });
    if (b['width'] !== size.width || b['height'] !== size.height) {
      return reply.code(400).send({ error: 'The picture’s width and height are not the ones it was sent with. Add it again.' });
    }
    const sha = createHash('sha256').update(bytes).digest('hex');
    // A picture this person already added takes no new place and no new space; a new one is held to both.
    const [had] = await tx<{ n: number }[]>`
      select count(*)::int as n from law_images where user_id = ${membership.userId}::uuid and sha256 = ${sha}`;
    if ((had?.n ?? 0) === 0) {
      const tooMany = await dailyRefusal(tx, membership, 'images');
      if (tooMany !== null) return reply.code(429).send({ error: tooMany });
      // The plan's storage, as every other upload is held to it (files.ts, scripts.ts).
      const overLimit = await limitRefusal(tx, 'storage', bytes.length);
      if (overLimit !== null) return reply.code(402).send(overLimit);
    }
    // Under the studio's own prefix, by the bytes' hash: the same picture twice is one object.
    await storage.put(imageKey(membership.orgId, sha), bytes, 'image/jpeg');
    const added = await tx<{ sha256: string }[]>`
      insert into law_images (org_id, user_id, sha256, media_type, bytes, width, height)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${sha}, 'image/jpeg', ${bytes.length}, ${size.width}, ${size.height})
      on conflict (org_id, user_id, sha256) do nothing returning sha256`;
    return reply.code(added.length > 0 ? 201 : 200).send({ sha, w: size.width, h: size.height });
  }));

  app.get('/v1/fashion-law/images/:sha', orgRoute(async ({ tx, membership, request, reply }) => {
    const { sha } = request.params as { sha: string };
    if (!SHA256.test(sha)) return reply.code(404).send({ error: 'There is no such picture.' });
    const [row] = await tx<{ sha256: string }[]>`
      select sha256 from law_images where user_id = ${membership.userId}::uuid and sha256 = ${sha}`;
    if (row === undefined) return reply.code(404).send({ error: 'There is no such picture.' });
    return sendPicture(reply, await storage.get(imageKey(membership.orgId, sha)));
  }));

  /* ── review requests ───────────────────────────────────────────────────── */

  app.post('/v1/fashion-law/reviews', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request);
    const recipient = b['recipient'];
    if (!isRecipient(recipient)) return reply.code(400).send({ error: 'Choose who reviews it: the Styleit team, the Admin or a lawyer.' });
    const rawNote = b['note'] ?? '';
    const note = typeof rawNote === 'string' ? rawNote.trim() : null;
    if (note === null || note.length > 2000) return reply.code(400).send({ error: 'A note is 2,000 characters at most.' });
    const tooMany = await dailyRefusal(tx, membership, 'reviews');
    if (tooMany !== null) return reply.code(429).send({ error: tooMany });
    // What the reviewer reads is the dossier as it is kept now; later edits do not change what was sent.
    const dossier = await storedDossier(tx, membership);
    if (dossier === null || !named(dossier.matter)) return reply.code(400).send({ error: 'Name your matter first.' });
    const matterName = dossier.matter.name.trim();
    const status = recipient === 'lawyer' ? 'downloaded' : 'sent';
    const [row] = await tx<ReviewRow[]>`
      insert into law_reviews (org_id, user_id, recipient, matter_name, title, note, dossier, status)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${recipient}, ${matterName}, ${dossier.title.trim()}, ${note},
        ${JSON.stringify(dossier)}::text::jsonb, ${status})
      returning id, recipient, matter_name, title, note, status, reply, replied_at, sent_at`;
    if (row === undefined) throw new Error('impossible: an insert into law_reviews returned no row');
    if (recipient !== 'lawyer') {
      const [me] = await tx<{ email: string; name: string; org: string }[]>`
        select u.email, coalesce(nullif(btrim(u.display_name), ''), u.email) as name, o.name as org
        from users u, orgs o where u.id = ${membership.userId}::uuid and o.id = ${membership.orgId}::uuid`;
      const design = dossier.title.trim() === '' ? 'Untitled design' : dossier.title.trim();
      await enqueueMail(tx, membership, {
        to: await careAddress(tx), kind: 'care', replyTo: me?.email ?? null,
        ...layout({
          subject: `Design review for ${RECIPIENT_NAMES[recipient]}: ${matterName}`,
          heading: `${me?.name ?? 'A designer'} sent a design for review`,
          paragraphs: [
            `Design: ${design}. Matter: ${matterName}.`,
            `For ${RECIPIENT_NAMES[recipient]}.`,
            ...(note === '' ? [] : [`Their note: ${note}`]),
            `From ${me?.name ?? ''} — ${me?.email ?? ''}${me?.org === undefined ? '' : `, ${me.org}`}.`,
            'Read the dossier and reply in the CMS, under Consult us, Design reviews. They read your reply under Saved.',
          ],
          button: { label: 'Open Consult us', href: `${options.publicUrl}/admin/consult` },
        }),
      });
    }
    return reply.code(201).send({ review: reviewShape(row) });
  }));

  /* ── the reviewer's side: sir's CMS, Consult us ▸ Design reviews ───────── */

  const reviewId = (request: FastifyRequest): string | null => {
    const { id } = request.params as { id: string };
    return isUuid(id) ? id : null;
  };

  app.get('/v1/admin/cms/consult/law-reviews', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown>(tx, request, reply, (sp) => sp<{ v: unknown }[]>`select app.cms_law_reviews() as v`);
    return isReply(v) ? v : { reviews: v };
  }));

  app.get('/v1/admin/cms/consult/law-reviews/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = reviewId(request);
    if (id === null) return reply.code(404).send({ error: 'There is no such review request.' });
    const v = await cmsJson<unknown>(tx, request, reply, (sp) => sp<{ v: unknown }[]>`select app.cms_law_review(${id}::uuid) as v`);
    if (isReply(v)) return v;
    if (v === null || v === undefined) return reply.code(404).send({ error: 'There is no such review request.' });
    return { review: v };
  }));

  app.get('/v1/admin/cms/consult/law-reviews/:id/images/:sha', orgRoute(async ({ tx, request, reply }) => {
    const id = reviewId(request);
    const { sha } = request.params as { sha: string };
    if (id === null || !SHA256.test(sha)) return reply.code(404).send({ error: 'There is no such picture in this review.' });
    const key = await cmsJson<string | null>(tx, request, reply, (sp) => sp<{ v: string | null }[]>`select app.cms_law_review_image(${id}::uuid, ${sha}) as v`);
    if (isReply(key)) return key;
    if (key === null || key === undefined) return reply.code(404).send({ error: 'There is no such picture in this review.' });
    return sendPicture(reply, await storage.get(key));
  }));

  app.post('/v1/admin/cms/consult/law-reviews/:id/move', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = reviewId(request);
    if (id === null) return reply.code(404).send({ error: 'There is no such review request.' });
    const b = body(request);
    const status = b['status'];
    if (status !== 'in_review' && status !== 'reviewed') return reply.code(400).send({ error: 'Move it to In review or Reviewed.' });
    const raw = b['reply'] ?? null;
    if (raw !== null && (typeof raw !== 'string' || raw.length > 4000)) return reply.code(400).send({ error: 'A reply is 4,000 characters at most.' });
    const moved = await cms(tx, request, reply, async (sp) => {
      const v = (await sp<{ v: { id: string; status: string; to: (MessageRecipient & { matter: string; title: string }) | null } }[]>`
        select app.cms_law_review_move(${id}::uuid, ${status}, ${raw}) as v`)[0]?.v ?? null;
      if (v === null) return null;
      // A reply is the designer's to read: an email says it is there, as Consult us tells a customer of a step.
      const to = v.to;
      const sent = to === null || typeof raw !== 'string' ? null : await sendCmsMessage(sp, membership, {
        channels: ['Email'], template: 'Design review reply', to: [{ id: to.id, name: to.name, email: to.email, phone: null }],
        subject: `Your design review: ${(to.title.trim() === '' ? to.matter : to.title).slice(0, 120)}`,
        body: `Hi {name}, your design "${to.title.trim() === '' ? to.matter : to.title}" has been reviewed.\n\n${
          raw.trim().length > 3000 ? `${raw.trim().slice(0, 3000)}…` : raw.trim()}\n\nThe whole reply is in the Fashion Law Library, under Saved: ${options.publicUrl}/fashion-law#saved`,
      });
      return { id: v.id, status: v.status, sent };
    });
    if (isReply(moved)) return moved;
    if (moved === null) throw new Error('impossible: app.cms_law_review_move answered no row');
    return moved;
  }));
}
