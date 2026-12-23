/**
 * SIR'S COSTUME ASSISTANT, VERSION 1 (design/uploads/assistant-v1-19-dec.html; 0232) — the routes of
 * assistant/contract.ts, which lists them all.
 *
 * The chat corner, for anyone (no session — routes/auth.ts isPublicAuthPath):
 *
 *   GET  /v1/assistant/config?path=   what the corner shows before the first question, on that page
 *   POST /v1/assistant/chat           one question, with the customer's file if they attached one
 *
 * The config says on only while the admin's switch is on AND the first project's library, which the corner answers
 * from, has a searched item (assistant/config.ts); the chat refuses (403) in both cases the config says off.
 *
 * His admin tabs, under /v1/admin/cms/assistant (app.ts refuses every /v1/admin route to anyone who is not a
 * platform administrator, and a team member without the Assistant section; each function checks the role again).
 *
 * An answer is passages from the library, found by the engine (assistant/engine.ts) and quoted with their source;
 * no model writes a word of it. A customer's file is read for their one question and never kept.
 *
 * The admin's `projectId` is read from the BODY only: the web's admin proxy adds `?projectId=` (a production) to
 * every call it forwards, which is not an assistant project.
 *
 * 0242 · ONE ASSISTANT, MANY WEBSITES. Every admin route takes `?website=<id>`: the website whose settings, lines,
 * menus, lanes, pages and projects it reads or changes; none is this app's own website, so every call made before
 * websites existed means what it meant. The chat corner here is always this app's, from its LIVE rows. Another
 * website's visitors are answered from its PUBLISHED version by routes/assistant-sites.ts, through `answer` below.
 */
import { runAssistantAnswer, type AssistantTurn } from '@costume/llm';
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import { isUuid, type DeferredReply, type OrgRouteWrapper } from '../app.js';
import { LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import { configOf, stockedOf, type ConfigSnapshot } from '../assistant/config.js';
import type { AssistantLane, AssistantMenu, AssistantOutputs, AssistantPage, AssistantReply, AssistantTryReply } from '../assistant/contract.js';
import { ask, fill, inLane, laneFor, menuWord, pageFor, rank, split, toReply, toTrace, type EngineItem, type EngineLane, type EnginePage, type Outcome } from '../assistant/engine.js';
import { candidatesFrom, composeReply, historyOf, inPlaceOrder, sealerFor, type Composed, type Sealer, type SiteOutputs } from '../assistant/answer.js';
import { pdfText, renderAnswerPdf } from '../assistant/pdf.js';
import {
  ExtractTimeout, FILE_BODY_LIMIT, FILE_MAX_BYTES, KIND_OF, NOTE_MAX_CHARS, PASSAGES_MAX, TEXT_MAX_CHARS, TOO_LONG, TOO_SLOW, clean, decodeFile, readFile,
} from '../assistant/files.js';
import { guideNotes } from '../assistant/guides.js';
import type { AssistantChats } from './assistant-chats.js';
import { withLinks, type PastedLinks } from '../assistant/pasted-turn.js';
import { shareOf } from './assistant-share.js';
import type { OrgTx } from '../org-context.js';
import { notePictures, replyMedia } from './assistant-media.js';
import { cms, isReply } from './cms.js';
import { addedAs, audienceOf, BAD_VISIBILITY, isHome, rulesOf, shapeAnswered, shapeAsk, visibilityOf, withRules, type AudienceOf } from './assistant-rules.js';
import { isRestricted, type RulesRead } from '../assistant/rules.js';

/** Everything the engine reads, in one statement (app.assistant_snapshot); `stocked` is ConfigSnapshot's. */
export interface Snapshot extends ConfigSnapshot {
  projects: { id: string; name: string; position: number }[];
  /** The project asked for, or the first; null for an id that is not a project. */
  projectId: string | null;
  /** The project's searchable items, newest first; `pages` a PDF's page for each passage, null for any other item. */
  items: { id: string; projectId: string; title: string; places: string[]; passages: string[]; pages: number[] | null }[];
}
type SnapshotRow = { v: Snapshot | null };

function snapshotOf(row: SnapshotRow | undefined): Snapshot {
  // 0232 seeds this app's settings row and 0242 makes one with every website; deleting a website deletes both.
  if (row === undefined || row.v === null) throw new Error('impossible: the assistant has no settings row');
  stockedOf(row.v);
  return row.v;
}

const QUESTION_MAX = 1000;
/** Answers made into a PDF, across all visitors, a minute. */
export const PDFS_PER_MINUTE = 60;
/** Every question asked on the site, across all visitors: the bound that holds even when no client can be told apart. */
const CHAT_PER_MINUTE = 240;
/** Customers' files read, across all visitors: a PDF can take seconds to read, a question takes milliseconds. */
const FILES_PER_MINUTE = 30;

const BUSY = (s: number): string => `The assistant is answering a lot of questions just now. Ask again in ${s} second${s === 1 ? '' : 's'}.`;
const BAD_FILE = 'The file could not be read as it was sent. Choose it again.';
/**
 * The switch is on and nothing in the library is searched. The corner's config says off then (assistant/config.ts),
 * so the corner never asks; a question that comes anyway is refused in the same words for everyone, rather than
 * answered "I could not find this in our material", which would read as a search of material that is not there.
 */
const UNSTOCKED = 'The assistant has nothing in its library to answer from yet.';
const CHAT_TOO_LONG = `This file has more text than one question can read (${TEXT_MAX_CHARS.toLocaleString('en-GB')} characters, or ${PASSAGES_MAX.toLocaleString('en-GB')} passages). Attach a shorter file.`;

export const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const texts = (v: unknown, maxItems: number, maxEach: number): string[] | null => {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const x of v as unknown[]) {
    if (typeof x !== 'string' || x.length > maxEach) return null;
    out.push(x);
  }
  return out;
};
/** An id from the path or the body, lowercased; null when it is not one. */
export const idOf = (v: unknown): string | null => (typeof v === 'string' && isUuid(v) ? v.toLowerCase() : null);

/** 0242's home website: this app's own. 0242 makes it and nothing removes it (app.assistant_home raises otherwise). */
async function homeWebsite(sql: postgres.Sql): Promise<string> {
  const [row] = await sql<{ v: string }[]>`select app.assistant_home() as v`;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return row.v;
}

/** A question as the contract sends it, or the sentence that says what is wrong with it. */
export interface Asked { question: string; laneId: string | undefined; path: string; projectId: string | null; file: unknown; history: AssistantTurn[] }
export function readAsk(raw: unknown): Asked | { status: number; error: string } {
  const b = obj(raw);
  const q = typeof b['question'] === 'string' ? b['question'].trim() : '';
  if (q === '') return { status: 400, error: 'Type a question first.' };
  if (q.length > QUESTION_MAX) return { status: 400, error: 'A question is 1,000 characters at most.' };
  // An empty id is no choice made: the first lane, the first project.
  const lane = b['laneId'] === '' ? undefined : b['laneId'];
  const project = b['projectId'] === '' ? undefined : b['projectId'];
  if (lane !== undefined && lane !== null && typeof lane !== 'string') return { status: 400, error: 'Pick a lane.' };
  if (project !== undefined && project !== null && typeof project !== 'string') return { status: 400, error: 'Pick a project.' };
  // An id that is not an id names no lane or project: the same 404 as one that has gone.
  if (typeof project === 'string' && idOf(project) === null) return { status: 404, error: 'There is no such project.' };
  const path = typeof b['path'] === 'string' && b['path'].length <= 2000 ? b['path'] : '/';
  return {
    question: q,
    laneId: typeof lane === 'string' ? lane.toLowerCase() : undefined,
    path,
    projectId: typeof project === 'string' ? idOf(project) : null,
    file: b['file'] ?? undefined,
    // 0245: the turns before this one, for a follow-up; never a source.
    history: historyOf(b['history']),
  };
}

export type Answered =
  /** `searched`: the items this question was searched in (the visitor's file first), for the written answer's candidates. */
  | { ok: true; outcome: Outcome; reply: AssistantReply; lane: EngineLane; page: EnginePage | null; searched: EngineItem[] }
  | { ok: false; status: number; error: string; retryAfter?: number };

/**
 * One question against one snapshot: sir's `send`. A customer's file is read here and searched with the library
 * for this question only (its source is "Your file: <name>", with no item id); nothing of it is stored.
 */
export async function answer(s: Snapshot, a: Asked, fileGate: LoginThrottle | null,
  /** 0244 (routes/assistant-chats.ts): the page's text and the visitor's saved files, searched first; `libraryOff` for "only this page". */
  extra?: { items: EngineItem[]; libraryOff: boolean }): Promise<Answered> {
  if (s.projectId === null) return { ok: false, status: 404, error: 'There is no such project.' };
  const lane = laneFor(a.laneId, s.lanes);
  if (lane === null) {
    // 0232 refuses to remove the last lane, so with none asked for there is always a first one.
    if (a.laneId === undefined) throw new Error('impossible: the assistant has no lane');
    return { ok: false, status: 404, error: 'There is no such lane.' };
  }
  const page = pageFor(a.path, s.pages);
  const bot = s.settings.bot;
  const menu = menuWord(page, s.menus);
  let attached: EngineItem | null = null;
  let file: AssistantReply['file'] = null;
  if (a.file !== undefined) {
    // Sir's tab 06: the customer's limit, never over his 5 MB.
    const d = decodeFile(a.file, Math.min(FILE_MAX_BYTES, s.settings.maxFileMB * 1024 * 1024));
    if (!d.ok && d.why === 'shape') return { ok: false, status: 400, error: BAD_FILE };
    if (!d.ok) {
      file = {
        name: d.name ?? '', read: 'refused',
        reason: d.why === 'type' ? fill(s.messages.fileType, bot, menu) : `${fill(s.messages.fileSize, bot, menu)} The limit is ${s.settings.maxFileMB} MB.`,
      };
    } else {
      if (fileGate !== null) {
        const gate = fileGate.check(null, Date.now());
        if (!gate.ok) return { ok: false, status: 429, error: BUSY(gate.retryAfterSeconds), retryAfter: gate.retryAfterSeconds };
      }
      let read: Awaited<ReturnType<typeof readFile>>;
      try {
        read = await readFile(d.file);
      } catch (error) {
        if (!(error instanceof ExtractTimeout)) throw error;
        read = { status: 'unreadable', text: '', passages: [], pages: null, cleaned: null, reason: TOO_SLOW };
      }
      if (read === 'tooLong') {
        file = { name: d.file.name, read: 'refused', reason: CHAT_TOO_LONG };
      } else if (read.status === 'indexed') {
        attached = { id: null, projectId: null, title: `Your file: ${d.file.name}`, places: ['all'], passages: read.passages, pages: read.pages };
        file = { name: d.file.name, read: 'text', reason: null };
      } else {
        file = { name: d.file.name, read: read.status, reason: read.reason };
      }
    }
  }
  const outcome = ask({
    question: a.question, menus: s.menus, topicWords: s.settings.topicWords, lane, page, projectId: s.projectId, library: s.items, attached,
    ...(extra === undefined ? {} : { extra: extra.items, libraryOff: extra.libraryOff }),
  });
  // What `ask` searched, for the written answer: the file sent with this question, the page's text and the visitor's
  // saved files (0244), then the library unless the website answers from the page alone.
  const searched = [
    ...(attached === null ? [] : [attached]),
    ...(extra?.items ?? []),
    ...(extra?.libraryOff === true ? [] : s.items.filter((it) => it.projectId === s.projectId && inLane(it, lane))),
  ];
  return { ok: true, outcome, reply: toReply(outcome, s.messages, bot, menu, file), lane, page, searched };
}

/** What app.assistant_outputs answers (0245): a website's switch, long answers and letterhead. */
export async function outputsOf(sql: postgres.ISql, websiteId: string | null): Promise<SiteOutputs> {
  const [row] = await sql<{ v: SiteOutputs }[]>`select app.assistant_outputs(${websiteId}::uuid) as v`;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return row.v;
}

/**
 * 0245 · THE REPLY, WRITTEN FROM WHAT WAS FOUND (assistant/answer.ts `composeReply`): the engine's ranking read as
 * candidates — this question's passages, then, for a follow-up, those of the last question with this one — and the
 * engine's own reply as the fallback. The website's settings and its spend go through the pool, so a receipt is kept
 * whatever becomes of the request's own transaction.
 */
export async function written(sql: postgres.Sql, s: Snapshot, a: Asked, r: Extract<Answered, { ok: true }>, websiteId: string | null, sealer: Sealer,
  log: FastifyBaseLogger,
  /** 0247: the items not for everyone. A reply resting on one, or written by AI from one, is marked `restricted`. */
  restricted?: RulesRead['restricted']): Promise<Composed> {
  const outputs = await outputsOf(sql, websiteId);
  const rankings = [inPlaceOrder(rank(a.question, r.searched, r.page).scored, r.page)];
  const before = [...a.history].reverse().find((t) => t.from === 'person');
  if (before !== undefined) rankings.push(inPlaceOrder(rank(`${before.text} ${a.question}`, r.searched, r.page).scored, r.page));
  const bot = s.settings.bot;
  const candidates = candidatesFrom(rankings, s.menus);
  const composed = await composeReply({
    question: a.question,
    history: a.history,
    candidates,
    website: { outputs, bot, notfound: fill(s.messages.notfound, bot, menuWord(r.page, s.menus)) },
    extract: r.reply,
  }, {
    write: (q, history, sources, opts) => runAssistantAnswer(q, history, sources, { botName: opts.botName, language: opts.language }),
    spent: async (id, cost) => { await sql`select app.assistant_ai_spent(${id}::uuid, ${cost}::numeric)`; },
    sealer,
    fellBack: (why, detail) => log.warn({ why, detail }, 'assistant answer given as the exact passages'),
  });
  if (restricted === undefined || composed.kind !== 'answer') return composed;
  const fromHidden = isRestricted(composed.sources, restricted)
    || (composed.writtenBy === 'ai' && candidates.some((c) => c.itemId !== null && restricted[c.itemId] !== undefined));
  return fromHidden ? { ...composed, restricted: true } : composed;
}

/** POST …/pdf: the answer a reply carried, sealed by this server, printed on the website's letterhead. */
export async function sendAnswerPdf(sql: postgres.Sql, sealer: Sealer, body: unknown, websiteId: string | null, address: string, reply: FastifyReply): Promise<FastifyReply> {
  const b = obj(body);
  const answer = sealer.open(b['doc'], b['seal']);
  if (answer === null) return reply.code(400).send({ error: 'This answer cannot be made into a PDF. Ask the question again.' });
  const outputs = await outputsOf(sql, websiteId);
  if (answer.websiteId !== outputs.websiteId) return reply.code(400).send({ error: 'This answer cannot be made into a PDF. Ask the question again.' });
  const lh = outputs.letterhead;
  if ([lh.company, lh.tagline, lh.address, lh.web, lh.footer, lh.signOff, lh.confidential].some((t) => pdfText(t) === null)) {
    return reply.code(422).send({ error: 'The letterhead has letters the PDF cannot print yet. Use Print instead.' });
  }
  const sources = answer.sources.map((src) => (src.href === undefined || !src.href.startsWith('/') || src.href.startsWith('//') ? src : { ...src, href: `${address}${src.href}` }));
  const pdf = await renderAnswerPdf({ ...answer, sources }, lh);
  const name = answer.question.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).slice(0, 6).join('-').toLowerCase() || 'answer';
  return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store')
    .header('content-disposition', `inline; filename="${name}.pdf"`).send(pdf);
}

/**
 * A CMS call (cms.ts `cms`: the audit row's IP, then 403/404/400 from the database's refusals), and the two
 * refusals that mean "not now" rather than "not allowed": 55000 is the functions' own (the last lane, a project
 * with items, a page address already used), 23505 a duplicate two admins raced to.
 */
export async function call<T>(tx: OrgTx, request: FastifyRequest, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await cms(tx, request, reply, run);
  } catch (error) {
    const e = error as { code?: string; message?: string };
    if (e.code === '55000') return reply.code(409).send({ error: e.message ?? 'That cannot be done just now.' });
    if (e.code === '23505') return reply.code(409).send({ error: 'Something with that name or address is already there. Reload the page and look again.' });
    throw error;
  }
}

/** The jsonb a function answers, through `call`. */
export async function callJson<T>(tx: OrgTx, request: FastifyRequest, reply: DeferredReply, run: (sp: OrgTx) => Promise<{ v: T }[]>): Promise<T | DeferredReply> {
  return call(tx, request, reply, async (sp) => {
    const [row] = await run(sp);
    if (row === undefined) throw new Error('impossible: a select of one function returned no row');
    return row.v;
  });
}

/**
 * The website an admin call is for: `?website=<id>`, or null (this app's own) when there is none. An id that is not
 * an id names no website: the database's 404 for one that has gone, said here for one that never was.
 */
export function websiteOf(request: FastifyRequest): { ok: true; id: string | null } | { ok: false } {
  const raw = obj(request.query)['website'];
  if (raw === undefined || raw === '') return { ok: true, id: null };
  const id = idOf(raw);
  return id === null ? { ok: false } : { ok: true, id };
}
export const NO_WEBSITE = 'There is no such website.';

export function registerAssistant(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: {
  throttle: ThrottleConfig; publicUrl: string; jwtSecret: string;
  /** 0244: saved chats and the page's own text (routes/assistant-chats.ts); absent, every question is answered as before. */
  chats?: AssistantChats;
  /** 0247: who is asking in this app's corner (routes/assistant-rules.ts); absent, everyone is a visitor. */
  audience?: AudienceOf;
  /** 0248: a link pasted in the question, read and quoted (assistant/pasted-turn.ts); absent, a link is only words. */
  links?: PastedLinks;
}): void {
  const sealer = sealerFor(options.jwtSecret);
  /** PDFs made, across all visitors: each takes a moment of the server's time. */
  const pdfGate = new LoginThrottle(options.throttle, PDFS_PER_MINUTE);
  /*
   * The public chat's limits. IN-PROCESS, as the login's are (auth/throttle.ts says why). Global only, on purpose:
   * a per-address limit tight enough to matter would refuse an office behind one address, and every e2e worker
   * shares one too. The key is null so LoginThrottle applies its cap across every source and nothing per source.
   */
  const chatGate = new LoginThrottle(options.throttle, CHAT_PER_MINUTE);
  const fileGate = new LoginThrottle(options.throttle, FILES_PER_MINUTE);

  /* ── the chat corner, for anyone ── */

  app.get('/v1/assistant/config', async (request, reply) => {
    const q = obj(request.query);
    const path = typeof q['path'] === 'string' && q['path'].length <= 2000 ? q['path'] : '/';
    const [row] = await sql<SnapshotRow[]>`select app.assistant_snapshot(${null}::uuid, ${null}::uuid, false) as v`;
    const outputs = await outputsOf(sql, null);
    const rules = await rulesOf(sql, null);
    // 0248: where shared answers go, and Costume AI's own demo page, for "Book a demo".
    const share = await shareOf(sql, null, '/demo');
    return reply.header('cache-control', 'no-store').send({ ...configOf(snapshotOf(row), path), writes: outputs.aiAnswers && !outputs.capReached,
      visitorFiles: rules.options.visitorFiles, share });
  });

  app.post('/v1/assistant/chat', { bodyLimit: FILE_BODY_LIMIT }, async (request, reply) => {
    const gate = chatGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = readAsk(request.body);
    if ('error' in a) return reply.code(a.status).send({ error: a.error });
    const [row] = await sql<SnapshotRow[]>`select app.assistant_snapshot(${null}::uuid, ${a.projectId}::uuid, true) as v`;
    const s = snapshotOf(row);
    if (!s.settings.onSite) return reply.code(403).send({ error: 'The assistant is switched off on this site.' });
    // `stocked` is about the project read; an id that names no project is answer()'s 404, as before, not this.
    if (s.projectId !== null && !s.stocked) return reply.code(403).send({ error: UNSTOCKED });
    // 0244: the page's own text and the visitor's saved files first, and the question and its reply kept in their chat.
    const body = obj(request.body);
    const turn = options.chats === undefined || !options.chats.wanted(body) ? null
      : await options.chats.begin(request, body, { websiteId: await homeWebsite(sql), home: true }, a);
    if (turn !== null && !turn.ok) return reply.code(turn.status).send({ error: turn.error });
    // 0248: a pasted link's page, read now, and the chat's earlier pages, searched first; a link alone gets one line.
    const pasted = options.links === undefined ? null : await options.links.take(a.question, await homeWebsite(sql), turn?.chat ?? null);
    const linked = pasted?.link === null || pasted === null ? {} : { link: pasted.link };
    if (pasted !== null && pasted.only !== null) {
      const said = turn === null ? null : await turn.save(pasted.only);
      await pasted.keep(said?.id ?? null);
      return reply.header('cache-control', 'no-store').send({ ...pasted.only, ...linked, ...(said === null ? {} : { chat: said }) });
    }
    const asked = pasted === null ? a : { ...a, question: pasted.question };
    // 0247: only what this person may see, as the website's switches say (routes/assistant-rules.ts). The pasted page
    // joins after the switches: it has its own (`pastedLinks`), and "Visitors' files" is not about it.
    const rules = await rulesOf(sql, null);
    const shaped = shapeAsk(rules, options.audience === undefined ? 'visitor' : await options.audience(request), s, asked, turn?.extra);
    const found = await answer(shaped.s, shaped.a, fileGate, pasted === null ? shaped.extra : withLinks(shaped.extra, pasted.items));
    if (!found.ok) {
      if (found.retryAfter !== undefined) reply.header('retry-after', String(found.retryAfter));
      return reply.code(found.status).send({ error: found.error });
    }
    const { r } = shapeAnswered(found, shaped.s.menus, shaped.shaping);
    // Never a trace: how the answer was found is for the admin's Try it panel only. With it, the words Talk says when
    // it was asked by voice, and the quoted notes' pictures (routes/assistant-media.ts).
    // 0245: written from what was found when the website's AI switch is on, the exact passages otherwise; the chat
    // keeps the reply as it was shown, written or quoted, with its sources.
    const composed = await written(sql, shaped.s, shaped.a, r, null, sealer, request.log, rules.restricted);
    const chat = turn === null ? null : await turn.save(composed);
    await pasted?.keep(chat?.id ?? null);
    const media = await replyMedia(composed, {
      talk: obj(request.body)['talk'] === true,
      read: (ids) => notePictures(sql, ids),
      missing: (err) => request.log.warn({ err }, 'assistant reply sent without its pictures'),
    });
    return reply.header('cache-control', 'no-store').send({ ...composed, ...media, ...linked, ...(chat === null ? {} : { chat }) });
  });

  // 0245: a reply's answer as a PDF on this app's letterhead (its own website's, tab 07).
  app.post('/v1/assistant/pdf', { bodyLimit: 512 * 1024 }, async (request, reply) => {
    const gate = pdfGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    return sendAnswerPdf(sql, sealer, request.body, null, options.publicUrl.replace(/\/+$/, ''), reply);
  });

  /* ── his admin tabs ── */

  const base = '/v1/admin/cms/assistant';

  app.get(base, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const state = await callJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_assistant(${site.id}::uuid) as v`);
    // 0247: with tabs 09–11 and who can see each item.
    return isReply(state) ? state : { ...(await withRules(tx, state, site.id)), appAddress: options.publicUrl };
  }));

  // Tab 07 Try it: the customer's chat, as it would answer, with how it found the answer. Works with the assistant off the site.
  app.post(`${base}/try`, { bodyLimit: FILE_BODY_LIMIT }, orgRoute(async ({ tx, request, reply }) => {
    const a = readAsk(request.body);
    if ('error' in a) return reply.code(a.status).send({ error: a.error });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    // 0247: "Customer is" — who the admin asks as. Only an admin reaches this route; the public chat never reads it.
    const customerIs = audienceOf(obj(request.body)['customerIs']);
    if (customerIs === null) return reply.code(400).send({ error: 'The customer is a visitor, a member or staff.' });
    // The website's LIVE rows, published or not: Try it is how an admin checks a setup before publishing it.
    const read = await call(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Content')`;
      const rules = await rulesOf(sp, site.id);
      return {
        s: snapshotOf((await sp<SnapshotRow[]>`select app.assistant_snapshot(${site.id}::uuid, ${a.projectId}::uuid, true) as v`)[0]),
        rules,
        home: await isHome(sp, rules.websiteId),
      };
    });
    if (isReply(read)) return read;
    // Another website's customers are all visitors (routes/assistant-sites.ts), so Try it asks as one there too.
    const asWho = read.home ? customerIs : 'visitor';
    const shaped = shapeAsk(read.rules, asWho, read.s, a, undefined);
    const found = await answer(shaped.s, shaped.a, null);
    if (!found.ok) return reply.code(found.status).send({ error: found.error });
    const { r, linked } = shapeAnswered(found, shaped.s.menus, shaped.shaping);
    const s = shaped.s;
    // 0245: as the customer would get it, written from what was found when the website's switch is on.
    const composed = await written(sql, s, shaped.a, r, site.id, sealer, request.log, read.rules.restricted);
    const tried: AssistantTryReply & Composed = {
      ...composed,
      trace: { ...toTrace(r.outcome, r.lane, r.page, s.menus), customerIs: asWho, hidden: shaped.shaping.hidden, linked },
    };
    // As a customer would get it: with the quoted notes' pictures (routes/assistant-media.ts). Read in his own
    // transaction, not a second connection, inside a savepoint so a failure leaves the transaction whole.
    const media = await replyMedia(composed, {
      talk: false,
      read: (ids) => tx.savepoint((sp) => notePictures(sp, ids)),
      missing: (err) => request.log.warn({ err }, 'assistant Try it answer sent without its pictures'),
    });
    return { ...tried, ...media };
  }));

  // Tab 06 Basics with tab 05's lines, saved together.
  app.put(`${base}/settings`, orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const st = obj(b['settings']);
    const m = b['messages'];
    const bot = text(st['bot'], 200), contact = text(st['contactHref'], 2000), topic = text(st['topicWords'], 5000);
    const idle = st['idleSeconds'], maxMB = st['maxFileMB'], onSite = st['onSite'];
    if (bot === null || contact === null || topic === null || typeof onSite !== 'boolean' || typeof m !== 'object' || m === null || Array.isArray(m)) {
      return reply.code(400).send({ error: 'Send the settings and every message.' });
    }
    if (typeof idle !== 'number' || !Number.isInteger(idle)) return reply.code(400).send({ error: 'Seconds of silence is a whole number from 3 to 600.' });
    if (typeof maxMB !== 'number' || !Number.isInteger(maxMB)) return reply.code(400).send({ error: 'The largest customer file is a whole number of MB from 1 to 5.' });
    if (!Object.values(m as Record<string, unknown>).every((v) => typeof v === 'string')) return reply.code(400).send({ error: 'Every message is words.' });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_settings_save(${site.id}::uuid, ${bot}::text, ${idle}::integer, ${contact}::text,
      ${maxMB}::integer, ${topic}::text, ${onSite}::boolean, ${JSON.stringify(m)}::text::jsonb)`);
    return isReply(done) ? done : { ok: true };
  }));

  /* 0245 · sir's tab 07: answers written with AI, long answers, the letterhead and the month's AI cap, per website. */
  app.get(`${base}/outputs`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    return callJson<AssistantOutputs>(tx, request, reply, (sp) => sp`select app.cms_assistant_outputs(${site.id}::uuid) as v`);
  }));

  app.put(`${base}/outputs`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const b = obj(request.body);
    // The function checks every field and refuses in words; only the shape is checked here.
    if (typeof b['letterhead'] !== 'object' || b['letterhead'] === null) return reply.code(400).send({ error: 'Send the card\'s settings.' });
    return callJson<AssistantOutputs>(tx, request, reply, (sp) => sp`select app.cms_assistant_outputs_save(${site.id}::uuid, ${JSON.stringify(b)}::text::jsonb) as v`);
  }));

  /* tab 03 Menus */
  const menuIn = (raw: unknown): { path: string; keywords: string; href: string } | null => {
    const b = obj(raw);
    const path = text(b['path'], 2000), keywords = text(b['keywords'], 5000), href = text(b['href'], 2000);
    return path === null || keywords === null || href === null ? null : { path, keywords, href };
  };
  const MENU_SHAPE = 'Send the menu path, its keywords and its link.';

  app.post(`${base}/menus`, orgRoute(async ({ tx, request, reply }) => {
    const v = menuIn(request.body);
    if (v === null) return reply.code(400).send({ error: MENU_SHAPE });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await callJson<AssistantMenu>(tx, request, reply, (sp) => sp`select app.cms_assistant_menu_save(${site.id}::uuid, ${null}::uuid, ${v.path}::text, ${v.keywords}::text, ${v.href}::text) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.put(`${base}/menus/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such menu.' });
    const v = menuIn(request.body);
    if (v === null) return reply.code(400).send({ error: MENU_SHAPE });
    // A menu is changed on its own website, whichever is asked for.
    return callJson<AssistantMenu>(tx, request, reply, (sp) => sp`select app.cms_assistant_menu_save(${null}::uuid, ${id}::uuid, ${v.path}::text, ${v.keywords}::text, ${v.href}::text) as v`);
  }));

  // Also taken off every item, lane and page that named it (the function does all three).
  app.delete(`${base}/menus/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such menu.' });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_menu_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /* tab 01's lanes */
  const laneIn = (raw: unknown): { name: string; everything: boolean; menuIds: string[] } | null => {
    const b = obj(raw);
    const name = text(b['name'], 200), menuIds = texts(b['menuIds'] ?? [], 500, 100);
    return name === null || typeof b['everything'] !== 'boolean' || menuIds === null ? null : { name, everything: b['everything'], menuIds };
  };
  const LANE_SHAPE = 'Send the lane name, whether it reads everything, and its menus.';

  app.post(`${base}/lanes`, orgRoute(async ({ tx, request, reply }) => {
    const v = laneIn(request.body);
    if (v === null) return reply.code(400).send({ error: LANE_SHAPE });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await callJson<AssistantLane>(tx, request, reply, (sp) => sp`select app.cms_assistant_lane_save(${site.id}::uuid, ${null}::uuid, ${v.name}::text, ${v.everything}::boolean, ${sp.array(v.menuIds)}::text[]) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.put(`${base}/lanes/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such lane.' });
    const v = laneIn(request.body);
    if (v === null) return reply.code(400).send({ error: LANE_SHAPE });
    return callJson<AssistantLane>(tx, request, reply, (sp) => sp`select app.cms_assistant_lane_save(${null}::uuid, ${id}::uuid, ${v.name}::text, ${v.everything}::boolean, ${sp.array(v.menuIds)}::text[]) as v`);
  }));

  app.delete(`${base}/lanes/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such lane.' });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_lane_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /* tab 04 Pages */
  const pageIn = (raw: unknown): { name: string; match: string; menuId: string | null; opening: string; quick: string[] } | 'menu' | null => {
    const b = obj(raw);
    const name = text(b['name'], 200), match = text(b['match'], 2000), opening = text(b['opening'], 5000), quick = texts(b['quick'] ?? [], 50, 1000);
    if (name === null || match === null || opening === null || quick === null) return null;
    const menu = b['menuId'];
    if (menu === null || menu === undefined || menu === '') return { name, match, menuId: null, opening, quick };
    const menuId = idOf(menu);
    return menuId === null ? 'menu' : { name, match, menuId, opening, quick };
  };
  const PAGE_SHAPE = 'Send the page name, its address, its menu, the opening line and the quick questions.';
  const PAGE_MENU = 'That menu is no longer there. Reload the page and pick again.';

  app.post(`${base}/pages`, orgRoute(async ({ tx, request, reply }) => {
    const v = pageIn(request.body);
    if (v === null) return reply.code(400).send({ error: PAGE_SHAPE });
    if (v === 'menu') return reply.code(404).send({ error: PAGE_MENU });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await callJson<AssistantPage>(tx, request, reply, (sp) => sp`select app.cms_assistant_page_save(${site.id}::uuid, ${null}::uuid, ${v.name}::text, ${v.match}::text,
      ${v.menuId}::uuid, ${v.opening}::text, ${sp.array(v.quick)}::text[]) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.put(`${base}/pages/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such page.' });
    const v = pageIn(request.body);
    if (v === null) return reply.code(400).send({ error: PAGE_SHAPE });
    if (v === 'menu') return reply.code(404).send({ error: PAGE_MENU });
    return callJson<AssistantPage>(tx, request, reply, (sp) => sp`select app.cms_assistant_page_save(${null}::uuid, ${id}::uuid, ${v.name}::text, ${v.match}::text,
      ${v.menuId}::uuid, ${v.opening}::text, ${sp.array(v.quick)}::text[]) as v`);
  }));

  app.delete(`${base}/pages/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such page.' });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_page_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /* tab 02's projects */
  app.post(`${base}/projects`, orgRoute(async ({ tx, request, reply }) => {
    const name = text(obj(request.body)['name'], 500);
    if (name === null) return reply.code(400).send({ error: 'Type a project name, 80 characters at most.' });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_project_add(${site.id}::uuid, ${name}::text) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.delete(`${base}/projects/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such project.' });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_project_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /* tab 02 Add data */
  const PLACES = 'Tick at least one place first.';

  // A note: his "Add note". With no title, the first 40 characters of the text are its title, as his file names it.
  app.post(`${base}/items`, orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const projectId = idOf(b['projectId']);
    if (projectId === null) return reply.code(404).send({ error: 'There is no such project.' });
    const places = texts(b['places'], 500, 100);
    if (places === null) return reply.code(400).send({ error: PLACES });
    const raw = text(b['text'], NOTE_MAX_CHARS);
    if (raw === null) return reply.code(400).send({ error: 'A note is 20,000 characters at most.' });
    const body = clean(raw).trim();
    if (body === '') return reply.code(400).send({ error: 'Write the note first.' });
    const given = typeof b['title'] === 'string' ? b['title'].trim() : '';
    const flat = body.replace(/\s+/g, ' ');
    const title = given !== '' ? given : `${flat.slice(0, 40)}${flat.length > 40 ? '…' : ''}`;
    const passages = split(body);
    // 0247: who can see it, set in the same transaction.
    const visibility = visibilityOf(b['visibility']);
    if (visibility === null) return reply.code(400).send({ error: BAD_VISIBILITY });
    const done = await callJson<unknown>(tx, request, reply, async (sp) => addedAs(sp, visibility, await sp<{ v: unknown }[]>`select app.cms_assistant_item_add(${projectId}::uuid, ${title}::text, ${'note'}::text,
      ${sp.array(places)}::text[], ${passages.length > 0 ? 'indexed' : 'no_text'}::text, ${Buffer.byteLength(body, 'utf8')}::integer,
      ${passages.length > 0 ? body : ''}::text, ${sp.array(passages)}::text[], ${null}::integer[], ${null}::integer, ${null}::integer) as v`));
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  // A file: PDF, Word or .txt, up to 5 MB, read here; one that cannot be read is kept with that status and no text. A PDF's
  // passages go with their pages, and a read file with what was left out of it (files.ts readFile).
  app.post(`${base}/items/file`, { bodyLimit: FILE_BODY_LIMIT }, orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const projectId = idOf(b['projectId']);
    if (projectId === null) return reply.code(404).send({ error: 'There is no such project.' });
    const places = texts(b['places'], 500, 100);
    if (places === null) return reply.code(400).send({ error: PLACES });
    const visibility = visibilityOf(b['visibility']);
    if (visibility === null) return reply.code(400).send({ error: BAD_VISIBILITY });
    const d = decodeFile(b['file'], FILE_MAX_BYTES);
    if (!d.ok) {
      if (d.why === 'type') return reply.code(400).send({ error: `${d.name ?? 'That file'}: only PDF, Word (.doc, .docx) or .txt files can be added.` });
      if (d.why === 'size') return reply.code(400).send({ error: `${d.name ?? 'That file'} is over 5 MB.` });
      return reply.code(400).send({ error: BAD_FILE });
    }
    let read: Awaited<ReturnType<typeof readFile>>;
    try {
      read = await readFile(d.file);
    } catch (error) {
      if (!(error instanceof ExtractTimeout)) throw error;
      return reply.code(422).send({ error: `${TOO_SLOW} Nothing was kept.` });
    }
    if (read === 'tooLong') return reply.code(422).send({ error: TOO_LONG });
    const r = read;
    const done = await callJson<unknown>(tx, request, reply, async (sp) => addedAs(sp, visibility, await sp<{ v: unknown }[]>`select app.cms_assistant_item_add(${projectId}::uuid, ${d.file.name.slice(0, 200)}::text,
      ${KIND_OF[d.file.ext]}::text, ${sp.array(places)}::text[], ${r.status}::text, ${d.file.bytes.length}::integer, ${r.text}::text,
      ${sp.array(r.passages)}::text[], ${r.pages === null ? null : sp.array(r.pages)}::integer[],
      ${r.cleaned?.repeatedLines ?? null}::integer, ${r.cleaned?.duplicatePassages ?? null}::integer) as v`));
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.get(`${base}/items/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    return callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_item(${id}::uuid) as v`);
  }));

  // His "Move here": another project, other places, or both; the text is not read again.
  app.patch(`${base}/items/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    const b = obj(request.body);
    const hasProject = b['projectId'] !== undefined && b['projectId'] !== null;
    const projectId = hasProject ? idOf(b['projectId']) : null;
    if (hasProject && projectId === null) return reply.code(404).send({ error: 'There is no such project.' });
    const hasPlaces = b['places'] !== undefined && b['places'] !== null;
    const places = hasPlaces ? texts(b['places'], 500, 100) : null;
    if (hasPlaces && places === null) return reply.code(400).send({ error: PLACES });
    return callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_item_move(${id}::uuid, ${projectId}::uuid,
      ${places === null ? null : sp.array(places)}::text[]) as v`);
  }));

  app.delete(`${base}/items/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_item_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  // The app's own help, one note per page (assistant/guides.ts); found again by source, so twice adds nothing.
  app.post(`${base}/import-guides`, orgRoute(async ({ tx, request, reply }) =>
    callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_guides_import(${JSON.stringify(guideNotes())}::text::jsonb) as v`)));
}
