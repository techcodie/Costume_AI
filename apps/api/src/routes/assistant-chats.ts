/**
 * SAVED CHATS, A VISITOR'S FILES, PAGE READING AND THE LOOK (0244; assistant/chats-contract.ts lists every route).
 *
 * The chat corner keeps its conversations: one per page of a website (or one for the whole website, as its admin
 * chooses), for as many days as the admin says, and coming back to a page opens that page's latest chat. A visitor
 * may add a file to a chat — a PDF, a Word file or a text file, as big as the admin allows — which is read in the
 * background page by page (assistant/chat-reader.ts) and searched with Postgres full-text from then on.
 *
 * Who owns a chat, established here and nowhere else: in this app's own corner (`home`) a signed-in member, by the
 * session the web forwards; otherwise a visitor, by the random id their browser keeps (`x-assistant-visitor`), of
 * which only the sha256 reaches the database. A website's corner (`site_…`) has visitors only, and answers only this
 * app's /embed window or the website's own origins, as the website's other public routes do.
 *
 * `begin` is how the two question routes (/v1/assistant/chat and /v1/sites/:siteId/messages) take part: it reads
 * the page's text and the owner's files into things to quote, and saves the question and its reply afterwards. A
 * question that carries neither a chat nor a page is answered exactly as before.
 *
 * Expired chats, with their files, are deleted when the API boots and once a day after, in this process (live has
 * no queue server); a file a stopped server left half read is read again at boot.
 *
 * 0246 · A VOICE NOTE is a chat file too (assistant/voice-notes.ts): checked against the website's voice-note limits
 * and who may send one (an anonymous visitor only when the website allows it), then turned into words in the
 * background by the transcription service. It counts as one of the website's questions for the day (another
 * website's; this app's own corner has no daily count, as its answers have none) and against its monthly cap, which
 * is checked before the service is asked and charged with what it cost after.
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { createChatReader, type ChatReader, type ChatFileKind } from '../assistant/chat-reader.js';
import {
  chatFileKind, chatKeyOf, DEFAULT_PREFS, FILE_HITS, FILE_KINDS_LINE, fileItems, fileQuery, pageItem, pageKeyOf, replyText, shownOf, titleOf, visitorHash,
  type FileHit,
} from '../assistant/chats.js';
import type {
  AssistantChat, AssistantChatFile, AssistantChatFileStarted, AssistantChatPrefs, AssistantChatsState, AssistantChatsVoiceState, AssistantChatSummary,
  AssistantVoicePrefs,
} from '../assistant/chats-contract.js';
import type { AssistantReply, AssistantWritten } from '../assistant/contract.js';
import type { EngineItem } from '../assistant/engine.js';
import {
  VOICE_CAP, VOICE_DAY, VOICE_DEFAULTS, VOICE_OFF, voiceAllowed, voiceTooBig, voiceTooLong, tooLong, type VoicePrefs,
} from '../assistant/voice-notes.js';
import { originAllowed, originOfUrl, PUBLIC_ID, requestOrigin } from '../assistant/websites.js';
import { LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import type { Storage } from '../storage.js';
import { call, callJson, idOf, NO_WEBSITE, obj, websiteOf } from './assistant.js';
import { optionOn } from './assistant-rules.js';
import { FILES_OFF } from '../assistant/rules.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const FILES_PER_MINUTE = 60;

const NO_VISITOR = 'This browser did not say who it is, so the chat cannot be kept. Reload the page and try again.';
const NO_CHAT = 'That chat is no longer here. Start a new one.';
const NO_FILE = 'That file is no longer here.';
const NOT_LISTED = 'This website is not on the list of websites allowed to use this assistant.';
const BUSY = (s: number): string => `Lots of files are being added just now. Try again in ${s} second${s === 1 ? '' : 's'}.`;
const TOO_BIG = (mb: number): string => `This file is over ${mb} MB, the largest this chat takes.`;

export interface Owner { user: string | null; visitor: string | null }
interface At { websiteId: string; home: boolean }

/** What a question route needs from the chats: things to quote first, and a way to keep the question and its reply. */
export type ChatTurn =
  | { ok: true; extra: { items: EngineItem[]; libraryOff: boolean } | undefined; save: (reply: AssistantReply & AssistantWritten) => Promise<AssistantChatSummary | null>;
      /** 0248: whose chat this is and which (null: one this question starts), for the pages pasted in it; null with no chat. */
      chat: { id: string | null; owner: Owner } | null }
  | { ok: false; status: number; error: string };

export interface AssistantChats {
  /** For a question route: `home` is this app's own corner. */
  /** Whether a question takes part at all: it names a chat (`chatId`, null for a new one) or sends its page's text. */
  wanted(body: Record<string, unknown>): boolean;
  begin(request: FastifyRequest, body: Record<string, unknown>, at: At, asked: { question: string; path: string }): Promise<ChatTurn>;
  reader: ChatReader;
}

/** A Postgres error raised by app.assistant_chat_owner_checked or a CHECK: never the visitor's fault, so thrown on. */
async function one<T>(rows: Promise<{ v: T }[]>): Promise<T> {
  const [row] = await rows;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return row.v;
}

const prefsOf = async (sql: postgres.Sql, websiteId: string): Promise<AssistantChatPrefs> =>
  (await one(sql<{ v: AssistantChatPrefs | null }[]>`select app.assistant_chat_prefs(${websiteId}::uuid) as v`)) ?? DEFAULT_PREFS;

/** 0246: a website's voice-note limits, his defaults when it has none. */
const voicePrefsOf = async (sql: postgres.Sql, websiteId: string): Promise<VoicePrefs> =>
  (await one(sql<{ v: VoicePrefs | null }[]>`select app.assistant_voice_prefs(${websiteId}::uuid) as v`)) ?? VOICE_DEFAULTS;

/** 0246: whether the website's monthly cap (0245) is reached. */
const capReached = async (sql: postgres.Sql, websiteId: string): Promise<boolean> =>
  (await one(sql<{ v: { capReached: boolean } }[]>`select app.assistant_outputs(${websiteId}::uuid) as v`)).capReached;

export function createAssistantChats(options: {
  sql: postgres.Sql;
  storage: Storage;
  /** The signed-in member a request's session names, or null (no session, or one that is not usable). */
  member: (request: FastifyRequest) => Promise<string | null>;
  log: (line: string) => void;
}): AssistantChats {
  const { sql } = options;
  const reader = createChatReader({ sql, storage: options.storage, log: options.log });

  async function ownerOf(request: FastifyRequest, body: Record<string, unknown>, home: boolean): Promise<Owner | null> {
    if (home) {
      const user = await options.member(request);
      if (user !== null) return { user, visitor: null };
    }
    const header = request.headers['x-assistant-visitor'];
    const visitor = visitorHash(Array.isArray(header) ? header[0] : header ?? body['visitor']);
    return visitor === null ? null : { user: null, visitor };
  }

  return {
    reader,
    wanted: (body) => Object.prototype.hasOwnProperty.call(body, 'chatId') || body['page'] !== undefined,
    async begin(request, body, at, asked) {
      const wantsChat = Object.prototype.hasOwnProperty.call(body, 'chatId');
      const page = pageItem(body['page']);
      if (!wantsChat && page === null) return { ok: true, extra: undefined, save: async () => null, chat: null };
      const rawChat = body['chatId'];
      const chatId = rawChat === null || rawChat === undefined ? null : idOf(rawChat);
      if (wantsChat && rawChat !== null && chatId === null) return { ok: false, status: 404, error: NO_CHAT };
      const prefs = await prefsOf(sql, at.websiteId);
      const owner = wantsChat ? await ownerOf(request, body, at.home) : null;
      if (wantsChat && owner === null) return { ok: false, status: 400, error: NO_VISITOR };
      const items: EngineItem[] = page === null ? [] : [page];
      const query = fileQuery(asked.question);
      if (owner !== null && query !== '') {
        const hits = await one(sql<{ v: FileHit[] }[]>`select app.assistant_chat_search(${at.websiteId}::uuid, ${owner.user}::uuid, ${owner.visitor}::text,
          ${pageKeyOf(asked.path)}::text, ${prefs.filesOn}::text, ${query}::text, ${FILE_HITS}::integer) as v`);
        items.push(...fileItems(hits));
      }
      // "Only this page": the page and the visitor's own files. Without the page's text (a server asking), the library as before.
      const extra = { items, libraryOff: prefs.answerFrom === 'only' && page !== null };
      const save = async (reply: AssistantReply & AssistantWritten): Promise<AssistantChatSummary | null> => {
        if (owner === null) return null;
        const say = async (id: string): Promise<AssistantChatSummary | null> => one(sql<{ v: AssistantChatSummary | null }[]>`select app.assistant_chat_say(${id}::uuid,
          ${at.websiteId}::uuid, ${owner.user}::uuid, ${owner.visitor}::text, ${asked.question}::text, ${replyText(reply)}::text, ${JSON.stringify(shownOf(reply))}::text::jsonb) as v`);
        const start = async (): Promise<AssistantChatSummary> => one(sql<{ v: AssistantChatSummary }[]>`select app.assistant_chat_start(${at.websiteId}::uuid,
          ${owner.user}::uuid, ${owner.visitor}::text, ${chatKeyOf(prefs, asked.path)}::text, ${titleOf(asked.question)}::text) as v`);
        // A chat that expired or was deleted in another tab since: the question starts a new one rather than being lost.
        const said = chatId === null ? null : await say(chatId);
        if (said !== null) return said;
        const fresh = await say((await start()).id);
        if (fresh === null) throw new Error('impossible: a chat just started is not its owner\'s');
        return fresh;
      };
      return { ok: true, extra: items.length === 0 && !extra.libraryOff ? undefined : extra, save, chat: owner === null ? null : { id: chatId, owner } };
    },
  };
}

export function registerAssistantChats(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: {
  chats: AssistantChats; storage: Storage; publicUrl: string; throttle: ThrottleConfig;
  member: (request: FastifyRequest) => Promise<string | null>;
  /** Tests only: how often expired chats are looked for; a day by default. */
  sweepMs?: number;
}): void {
  const own = originOfUrl(options.publicUrl) ?? options.publicUrl;
  const fileGate = new LoginThrottle(options.throttle, FILES_PER_MINUTE);
  const { reader } = options.chats;

  /* ── boot and daily: expired chats go, half-read files are read again ── */

  const sweep = async (): Promise<void> => {
    for (let round = 0; round < 100; round += 1) {
      const out = await one(sql<{ v: { chats: number; storageKeys: string[] } }[]>`select app.assistant_chats_expire(${200}::integer) as v`);
      for (const key of out.storageKeys) {
        await options.storage.delete(key).catch((err: unknown) => app.log.warn({ err }, 'an expired chat file could not be deleted from storage'));
      }
      if (out.chats === 0) return;
    }
  };
  let timer: ReturnType<typeof setInterval> | null = null;
  app.addHook('onReady', async () => {
    void sweep().catch((err: unknown) => app.log.warn({ err }, 'expired assistant chats could not be cleaned up'));
    void reader.resume().catch((err: unknown) => app.log.warn({ err }, 'half-read assistant chat files could not be resumed'));
    timer = setInterval(() => { void sweep().catch((err: unknown) => app.log.warn({ err }, 'expired assistant chats could not be cleaned up')); }, options.sweepMs ?? DAY_MS);
    timer.unref();
  });
  app.addHook('onClose', async () => {
    if (timer !== null) clearInterval(timer);
    await reader.stop();
  });

  /* ── which website, and who ── */

  type Admitted = { ok: true; at: At } | { ok: false; status: number; error: string };
  async function admit(request: FastifyRequest): Promise<Admitted> {
    const site = (request.params as { site: string }).site;
    if (site === 'home') return { ok: true, at: { websiteId: await one(sql<{ v: string }[]>`select app.assistant_home() as v`), home: true } };
    if (!PUBLIC_ID.test(site)) return { ok: false, status: 404, error: NO_WEBSITE };
    const s = await one(sql<{ v: { website: { id: string; origins: string[]; status: string }; version: number | null } | null }[]>`select app.assistant_site(${site}, ${null}, false) as v`);
    if (s === null) return { ok: false, status: 404, error: NO_WEBSITE };
    if (!originAllowed(requestOrigin(request.headers, own), own, s.website.origins)) return { ok: false, status: 403, error: NOT_LISTED };
    if (s.website.status !== 'active' || s.version === null) return { ok: false, status: 403, error: 'This website\'s assistant is not open just now.' };
    return { ok: true, at: { websiteId: s.website.id, home: false } };
  }

  async function ownerOf(request: FastifyRequest, home: boolean): Promise<Owner | null> {
    if (home) {
      const user = await options.member(request);
      if (user !== null) return { user, visitor: null };
    }
    const header = request.headers['x-assistant-visitor'];
    const visitor = visitorHash(Array.isArray(header) ? header[0] : header);
    return visitor === null ? null : { user: null, visitor };
  }

  /** The website and the owner, or the refusal sent (`refused`, for the handler to return). */
  async function who(request: FastifyRequest, reply: FastifyReply): Promise<{ ok: true; at: At; owner: Owner } | { ok: false; refused: FastifyReply }> {
    reply.header('cache-control', 'no-store');
    const a = await admit(request);
    if (!a.ok) return { ok: false, refused: reply.code(a.status).send({ error: a.error }) };
    const owner = await ownerOf(request, a.at.home);
    if (owner === null) return { ok: false, refused: reply.code(400).send({ error: NO_VISITOR }) };
    return { ok: true, at: a.at, owner };
  }

  const fileOut = (f: AssistantChatFile & { storageKey?: string }): AssistantChatFile => {
    const { storageKey: _key, ...rest } = f;
    return rest;
  };

  /* ── the corner's chats ── */

  app.get('/v1/chats/:site', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const q = obj(request.query);
    const path = typeof q['path'] === 'string' && q['path'].length <= 2000 ? q['path'] : '/';
    const prefs = await prefsOf(sql, w.at.websiteId);
    const chats = await one(sql<{ v: AssistantChatSummary[] }[]>`select app.assistant_chats_of(${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
    const pageKey = chatKeyOf(prefs, path);
    // The newest chat of this page: chosen by its key, from a list the database ordered newest first.
    const latest = chats.find((c) => c.pageKey === pageKey) ?? null;
    const current = latest === null ? null
      : await one(sql<{ v: AssistantChat | null }[]>`select app.assistant_chat_get(${latest.id}::uuid, ${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
    const voice = await voicePrefsOf(sql, w.at.websiteId);
    // 0246's who-may-send, and 0247's "Voice notes" switch (tab 09): both must allow it.
    const voiceOn = voiceAllowed(voice, w.owner.user !== null) && await optionOn(sql, w.at.websiteId, 'voiceNotes');
    const out: AssistantChatsState & AssistantChatsVoiceState = {
      voiceNotes: { on: voiceOn, maxMB: voice.maxMB, maxMinutes: voice.maxMinutes },
      prefs: {
        chatsPer: prefs.chatsPer, filesOn: prefs.filesOn, answerFrom: prefs.answerFrom, look: prefs.look,
        maxFileMB: w.owner.user === null ? prefs.visitorFileMB : prefs.memberFileMB,
      },
      signedIn: w.owner.user !== null,
      pageKey,
      chats,
      current: current === null ? null : { ...current, files: current.files.map(fileOut) },
    };
    return out;
  });

  // A static segment before `:chatId`, so "files" is never read as a chat.
  app.post('/v1/chats/:site/files', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const gate = fileGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const b = obj(request.body);
    const name = typeof b['name'] === 'string' ? b['name'].trim() : '';
    const size = b['size'];
    const path = typeof b['path'] === 'string' && b['path'].length <= 2000 ? b['path'] : '/';
    if (name === '' || name.length > 255 || typeof size !== 'number' || !Number.isInteger(size) || size < 1) {
      return reply.code(400).send({ error: 'Send the file\'s name and size.' });
    }
    const kind: ChatFileKind | null = chatFileKind(name);
    if (kind === null) return reply.code(400).send({ error: FILE_KINDS_LINE });
    const prefs = await prefsOf(sql, w.at.websiteId);
    // 0246: a voice note, by the website's voice-note rules: who may send one, how big and how long, and the month.
    const declared = typeof b['seconds'] === 'number' && Number.isFinite(b['seconds']) && b['seconds'] >= 0 ? b['seconds'] : null;
    // 0247: tab 09's switches, "Voice notes" for a voice note and "Visitors' files" for any other file.
    if (!(await optionOn(sql, w.at.websiteId, kind === 'voice' ? 'voiceNotes' : 'visitorFiles'))) {
      return reply.code(403).send({ error: kind === 'voice' ? VOICE_OFF : FILES_OFF });
    }
    if (kind === 'voice') {
      const voice = await voicePrefsOf(sql, w.at.websiteId);
      if (!voiceAllowed(voice, w.owner.user !== null)) return reply.code(403).send({ error: VOICE_OFF });
      if (size > voice.maxMB * 1024 * 1024) return reply.code(413).send({ error: voiceTooBig(voice.maxMB) });
      if (tooLong(declared, voice.maxMinutes)) return reply.code(413).send({ error: voiceTooLong(voice.maxMinutes) });
      if (await capReached(sql, w.at.websiteId)) return reply.code(429).send({ error: VOICE_CAP });
    } else {
      const mb = w.owner.user === null ? prefs.visitorFileMB : prefs.memberFileMB;
      if (size > mb * 1024 * 1024) return reply.code(413).send({ error: TOO_BIG(mb) });
    }
    const presignAt = options.storage.presignUploadAt;
    if (presignAt === undefined) return reply.code(503).send({ error: 'Files cannot be added here just now.' });
    const rawChat = b['chatId'];
    let chat: AssistantChatSummary | null;
    if (rawChat === null || rawChat === undefined) {
      chat = await one(sql<{ v: AssistantChatSummary }[]>`select app.assistant_chat_start(${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text,
        ${chatKeyOf(prefs, path)}::text, ${titleOf(name)}::text) as v`);
    } else {
      const id = idOf(rawChat);
      const got = id === null ? null : await one(sql<{ v: AssistantChat | null }[]>`select app.assistant_chat_get(${id}::uuid, ${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
      if (got === null) return reply.code(404).send({ error: NO_CHAT });
      chat = got;
    }
    const fileId = randomUUID();
    const storageKey = `assistant-chats/${w.at.websiteId}/${fileId}`;
    const file = await one(sql<{ v: AssistantChatFile | null }[]>`select app.assistant_chat_file_add(${fileId}::uuid, ${chat.id}::uuid, ${w.at.websiteId}::uuid,
      ${w.owner.user}::uuid, ${w.owner.visitor}::text, ${pageKeyOf(path)}::text, ${name}::text, ${kind}::text, ${size}::bigint, ${storageKey}::text) as v`);
    if (file === null) return reply.code(404).send({ error: NO_CHAT });
    if (kind === 'voice' && declared !== null) {
      const seconds = Math.min(7200, Math.round(declared));
      await sql`select app.assistant_chat_voice_seconds(${fileId}::uuid, ${seconds}::integer)`;
      file.seconds = seconds;
    }
    const { id, pageKey, title, createdAt, updatedAt, expiresAt } = chat;
    const out: AssistantChatFileStarted = { chat: { id, pageKey, title, createdAt, updatedAt, expiresAt }, file, upload: { url: presignAt.call(options.storage, storageKey).url } };
    return reply.code(201).send(out);
  });

  const fileOf = async (w: { at: At; owner: Owner }, raw: unknown): Promise<(AssistantChatFile & { storageKey: string }) | null> => {
    const id = idOf(raw);
    if (id === null) return null;
    return one(sql<{ v: (AssistantChatFile & { storageKey: string }) | null }[]>`select app.assistant_chat_file_get(${id}::uuid, ${w.at.websiteId}::uuid,
      ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
  };

  // The bytes are in storage: checked against the limit before a page is read, then read in the background.
  app.post('/v1/chats/:site/files/:fileId/uploaded', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const f = await fileOf(w, (request.params as { fileId: string }).fileId);
    if (f === null) return reply.code(404).send({ error: NO_FILE });
    if (f.status !== 'waiting') return fileOut(f);
    const head = await options.storage.head(f.storageKey);
    const prefs = await prefsOf(sql, w.at.websiteId);
    const mb = w.owner.user === null ? prefs.visitorFileMB : prefs.memberFileMB;
    const fail = async (why: string): Promise<AssistantChatFile> => {
      await sql`select app.assistant_chat_file_mark(${f.id}::uuid, 'failed', 0, ${null}::integer, 0, ${why}::text)`;
      return { ...fileOut(f), status: 'failed', reason: why };
    };
    if (head === null) return fail('The file did not arrive. Add it again.');
    const voice = f.kind === 'voice' ? await voicePrefsOf(sql, w.at.websiteId) : null;
    const limitMB = voice === null ? mb : voice.maxMB;
    if (head.size > limitMB * 1024 * 1024) {
      await options.storage.delete(f.storageKey).catch((err: unknown) => request.log.warn({ err }, 'an oversized chat file could not be deleted'));
      return fail(voice === null ? TOO_BIG(mb) : voiceTooBig(limitMB));
    }
    if (voice !== null) {
      // The money is about to be spent: the month first, then (another website's) the day, which this note uses up one of.
      if (await capReached(sql, w.at.websiteId)) return fail(VOICE_CAP);
      if (!w.at.home) {
        const counted = await one(sql<{ v: { ok: boolean } }[]>`select app.assistant_site_count(${w.at.websiteId}::uuid) as v`);
        if (!counted.ok) return fail(VOICE_DAY);
      }
    }
    await sql`select app.assistant_chat_file_mark(${f.id}::uuid, 'reading', 0, ${null}::integer, 0, ${null}::text)`;
    reader.read({ id: f.id, kind: f.kind, storageKey: f.storageKey, name: f.name, websiteId: w.at.websiteId });
    return { ...fileOut(f), status: 'reading' } satisfies AssistantChatFile;
  });

  app.get('/v1/chats/:site/files/:fileId', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const f = await fileOf(w, (request.params as { fileId: string }).fileId);
    return f === null ? reply.code(404).send({ error: NO_FILE }) : fileOut(f);
  });

  // "Get the text": what was read out of the file, page by page, as a download.
  app.get('/v1/chats/:site/files/:fileId/text', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const id = idOf((request.params as { fileId: string }).fileId);
    const got = id === null ? null : await one(sql<{ v: { name: string; text: string } | null }[]>`select app.assistant_chat_file_text(${id}::uuid,
      ${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
    if (got === null) return reply.code(404).send({ error: 'That file is not read yet, or is no longer here.' });
    const base = got.name.replace(/\.[A-Za-z0-9]+$/, '').replace(/[^A-Za-z0-9 ._-]+/g, '_').slice(0, 100) || 'file';
    return reply.header('content-type', 'text/plain; charset=utf-8').header('content-disposition', `attachment; filename="${base}.txt"`).send(got.text);
  });

  app.get('/v1/chats/:site/:chatId', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const id = idOf((request.params as { chatId: string }).chatId);
    const c = id === null ? null : await one(sql<{ v: AssistantChat | null }[]>`select app.assistant_chat_get(${id}::uuid, ${w.at.websiteId}::uuid, ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
    return c === null ? reply.code(404).send({ error: NO_CHAT }) : { ...c, files: c.files.map(fileOut) };
  });

  // The chat and its files go: the rows here, the files' bytes from storage.
  app.delete('/v1/chats/:site/:chatId', async (request, reply) => {
    const w = await who(request, reply);
    if (!w.ok) return w.refused;
    const id = idOf((request.params as { chatId: string }).chatId);
    const out = id === null ? null : await one(sql<{ v: { storageKeys: string[] } | null }[]>`select app.assistant_chat_remove(${id}::uuid, ${w.at.websiteId}::uuid,
      ${w.owner.user}::uuid, ${w.owner.visitor}::text) as v`);
    if (out === null) return reply.code(404).send({ error: NO_CHAT });
    for (const key of out.storageKeys) {
      await options.storage.delete(key).catch((err: unknown) => request.log.warn({ err }, 'a deleted chat\'s file could not be deleted from storage'));
    }
    return { removed: true };
  });

  /* ── the admin's two cards: Chats and files, and Look ── */

  const prefsPath = '/v1/admin/cms/assistant/chat-prefs';
  app.get(prefsPath, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    return callJson<AssistantChatPrefs>(tx, request, reply, (sp) => sp`select app.cms_assistant_chat_prefs(${site.id}::uuid) as v`);
  }));

  /* 0246 · the website's voice notes, beside its files: the largest and longest, and who may send one. */
  const voicePath = '/v1/admin/cms/assistant/voice-notes';
  app.get(voicePath, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    return callJson<AssistantVoicePrefs>(tx, request, reply, (sp) => sp`select app.cms_assistant_voice_prefs(${site.id}::uuid) as v`);
  }));
  app.put(voicePath, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const body = obj(request.body);
    return call(tx, request, reply, async (sp) => one(sp<{ v: AssistantVoicePrefs }[]>`select app.cms_assistant_voice_prefs_save(${site.id}::uuid,
      ${JSON.stringify(body)}::text::jsonb) as v`));
  }));

  app.put(prefsPath, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const b = obj(request.body);
    const s = (k: string): string | null => (typeof b[k] === 'string' ? b[k] : null);
    const n = (k: string): number | null => (typeof b[k] === 'number' && Number.isInteger(b[k]) ? b[k] : null);
    const look = b['look'] ?? {};
    const done = await call(tx, request, reply, async (sp) => one(sp<{ v: AssistantChatPrefs }[]>`select app.cms_assistant_chat_prefs_save(${site.id}::uuid,
      ${s('chatsPer')}::text, ${n('keepDays')}::integer, ${s('filesOn')}::text, ${s('answerFrom')}::text, ${n('visitorFileMB')}::integer,
      ${n('memberFileMB')}::integer, ${JSON.stringify(look)}::text::jsonb) as v`));
    return done;
  }));
}
