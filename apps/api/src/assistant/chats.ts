/**
 * SAVED CHATS, A VISITOR'S FILES AND PAGE READING (0244) — the rules, kept pure so each is tested without a server.
 *
 *   - which chat a page opens: its normalised path, or '*' when the website keeps one chat for every page;
 *   - who a visitor is: the random id their browser keeps, of which only the sha256 is stored;
 *   - the page's own text, cut into passages for one question and never kept;
 *   - a saved file's passages, page by page, and the full-text query that finds them;
 *   - what a reply showed, as a chat keeps it.
 */
import { createHash } from 'node:crypto';

import type { AssistantReply, AssistantWritten } from './contract.js';
import type { AssistantChatPrefs, AssistantShown } from './chats-contract.js';
import { pathOf, split, toks, uniq, type EngineItem } from './engine.js';
import { voiceTitle, voiceTypeOf } from './voice-notes.js';

/** The visible text of a page read for one question: 20,000 characters at most, as embed.js caps it. */
export const PAGE_TEXT_MAX = 20_000;
/** A passage kept from a file: the database holds 4,000 characters at most; a longer run of text is cut into pieces. */
export const CHUNK_MAX = 2_000;
/** The passages a file search hands the answer, best first. */
export const FILE_HITS = 12;
/** The question's words a file search asks with. */
const QUERY_WORDS = 12;

export const DEFAULT_PREFS: AssistantChatPrefs = {
  chatsPer: 'page', keepDays: 30, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50, look: {},
};

/**
 * A page's key: its path without query or fragment, one trailing slash dropped ("/shop/" is "/shop"), runs of
 * slashes made one, 300 characters at most. The page a visitor is on, as the chats and files of that page name it.
 */
export function pageKeyOf(raw: string | undefined): string {
  let p = pathOf(raw).replace(/\/{2,}/g, '/');
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p.slice(0, 300);
}

/** The chat a page opens: its own, or the one for the whole website. */
export function chatKeyOf(prefs: Pick<AssistantChatPrefs, 'chatsPer'>, path: string | undefined): string {
  return prefs.chatsPer === 'site' ? '*' : pageKeyOf(path);
}

/** A visitor's id as embed.js and the corner mint it: 16 to 100 letters, digits, '-' or '_'. */
const VISITOR = /^[A-Za-z0-9_-]{16,100}$/;

/** The sha256 of a visitor's id, the only form stored; null for anything that is not one. */
export function visitorHash(raw: unknown): string | null {
  if (typeof raw !== 'string' || !VISITOR.test(raw)) return null;
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/** A chat's title: the first question, on one line, 80 characters at most. */
export function titleOf(question: string): string {
  const flat = question.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}

/** Characters Postgres cannot keep (NUL) or that are not text; a tab and a line break stay. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** A passage's pieces, each CHUNK_MAX at most, cut at a space where one is near. */
export function pieces(text: string): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > CHUNK_MAX) {
    const space = rest.lastIndexOf(' ', CHUNK_MAX);
    const cut = space > CHUNK_MAX / 2 ? space : CHUNK_MAX;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== '') out.push(rest);
  return out;
}

/** One page's passages, as sir's `split` cuts them, none over CHUNK_MAX. */
export function pagePassages(text: string): string[] {
  return split(text.replace(/\r\n?/g, '\n').replace(CONTROL, ' ')).flatMap(pieces);
}

/**
 * The page the question was asked on, as one more thing to quote, searched first: its own passages, a half point
 * ahead of anything else with the same words. Null when there is no text. Nothing of it is kept but what a reply shows.
 */
export function pageItem(raw: unknown): EngineItem | null {
  const o = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  const text = typeof o?.['text'] === 'string' ? o['text'].slice(0, PAGE_TEXT_MAX) : '';
  if (text.trim() === '') return null;
  const passages = pagePassages(text).slice(0, 1000);
  if (passages.length === 0) return null;
  const given = typeof o?.['title'] === 'string' ? o['title'].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  return { id: null, projectId: null, title: given === '' ? 'This page' : `This page: ${given}`, places: ['all'], passages, pages: null, boost: 0.5, from: 'page' };
}

/**
 * The full-text query for a question: its words as sir's `toks` finds them (three letters or more, his stop words
 * out, -ing/-ed/-es/-s cut), each a prefix, any one enough: "refunded policies" finds "refund" and "policy's"
 * pages. Only a-z ever reach it, so nothing the visitor typed is read as query syntax. Empty: nothing to search with.
 */
export function fileQuery(question: string): string {
  // A word that is only an ending ("ing") is cut to nothing by `toks`; an empty prefix would make the query invalid.
  return uniq(toks(question).filter((w) => w !== '')).slice(0, QUERY_WORDS).map((w) => `${w}:*`).join(' | ');
}

/** 0246: `kind` and `seconds`, so a voice note is cited as one; absent from a hit read before 0246. */
export interface FileHit { fileId: string; name: string; page: number; position: number; text: string; kind?: string; seconds?: number | null }

/**
 * The hits of a file search as things to quote: one per file, its passages in the order found (best first) with
 * their pages, titled by its name (the chat adds "your file"). Hits from one file stay one item, so one file is one source per page.
 */
export function fileItems(hits: readonly FileHit[]): EngineItem[] {
  const byFile = new Map<string, { name: string; passages: string[]; pages: number[]; voice: boolean; seconds: number | null }>();
  for (const h of hits) {
    const f = byFile.get(h.fileId) ?? { name: h.name, passages: [], pages: [], voice: h.kind === 'voice', seconds: h.seconds ?? null };
    f.passages.push(h.text);
    f.pages.push(h.page);
    byFile.set(h.fileId, f);
  }
  // A voice note has no pages: it is cited by its length and name ("Voice note, 0:42 · notes.m4a"), never "p. 1".
  return [...byFile.values()].map((f) => ({
    id: null, projectId: null, title: f.voice ? voiceTitle(f.name, f.seconds) : f.name, places: ['all'], passages: f.passages,
    pages: f.voice ? null : f.pages,
    ...(f.voice ? { voice: true as const } : {}),
  }));
}

/**
 * What a reply showed, as the chat keeps it: no pictures and no spoken words, which are drawn again from the library.
 * A reply written by AI keeps its paragraphs and that it was written, so it never comes back as a quotation.
 */
export function shownOf(reply: AssistantReply & AssistantWritten): AssistantShown {
  return {
    kind: reply.kind,
    text: reply.text,
    passages: reply.passages.map((p) => ({ text: p.text, source: p.source })),
    sources: reply.sources.map((s) => ({ n: s.n, title: s.title, itemId: s.itemId, ...(s.page === undefined ? {} : { page: s.page }), ...(s.from === undefined ? {} : { from: s.from }) })),
    visit: reply.visit.map((v) => ({ path: v.path, href: v.href })),
    ...(reply.writtenBy === undefined ? {} : { writtenBy: reply.writtenBy }),
    ...(reply.writtenBy === 'ai' && reply.paragraphs !== undefined
      ? { paragraphs: reply.paragraphs.map((p) => ({ text: p.text, sources: [...p.sources] })) } : {}),
    // 0247: a reply resting on members-only or staff-only material stays unshareable when the chat is opened again.
    ...(reply.restricted === true ? { restricted: true as const } : {}),
  };
}

/** The reply's words on one line of the chat: an answer's passages, or the fixed line. */
export function replyText(reply: AssistantReply): string {
  return (reply.kind === 'answer' ? reply.passages.map((p) => p.text).join(' ') : reply.text).slice(0, 50_000);
}

/**
 * A file a visitor may add: PDF, Word (.docx) or text, or (0246) a voice note — mp3, wav, m4a, ogg or webm — whose words
 * the transcription service reads. A photo or a scan is not one: nothing here can read it yet.
 */
export function chatFileKind(name: string): 'pdf' | 'word' | 'txt' | 'voice' | null {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  const ext = (m?.[1] ?? '').toLowerCase();
  if (voiceTypeOf(name) !== null) return 'voice';
  return ext === 'pdf' ? 'pdf' : ext === 'docx' ? 'word' : ext === 'txt' ? 'txt' : null;
}

export const FILE_KINDS_LINE = 'Add a PDF, a Word file (.docx) or a text file. Scanned pages and photos can\'t be read yet.';
