/**
 * THE CHAT CORNER'S RULES, APART FROM REACT — sir's "CostumeAI assistant · version 1" (design/uploads/
 * assistant-v1-19-dec.html, 19 December 2026), its customer side: which files may be attached, where the team and
 * demo buttons go, and what the corner does after each kind of reply. lib/useAssistant.ts holds the conversation;
 * unit/assistant-chat.test.ts holds these to his file.
 *
 * The answers themselves are the API's (lib/assistant-contract.ts): passages quoted from the library an admin adds,
 * or, with the website's "Write answers with AI" on (0245), paragraphs written by AI from those passages; each with
 * its source. Nothing here writes an answer, and nothing here decides one.
 */
import {
  ASSISTANT_MESSAGE_KEYS,
  type AssistantConfig,
  type AssistantReply,
  type AssistantReplyKind,
} from './assistant-contract';

/**
 * What the corner's launcher says under "Ask Costume AI": where its answers come from, and nothing else.
 *
 * It said "Online · replies instantly" while the helper was in use. That was false whenever the AI service was off
 * or at its limit — on 22 December 2026 the live site's free plan refused every question — and the launcher cannot
 * know either until somebody asks. So it promises neither speed nor being online.
 */
export function launcherLine(assisting: boolean): string {
  return assisting ? 'Answers from our library' : 'Answers from the app’s guides';
}

/** A megabyte as his file counts one (`max*1048576`). */
const MB = 1024 * 1024;

/**
 * What a customer may attach: his PDF and Word, and plain text. The server reads .pdf, .docx and .txt; an old .doc
 * is let through and comes back `unreadable`, which the corner says in words rather than refusing it here.
 */
export const ATTACH_EXTENSIONS: readonly string[] = ['pdf', 'doc', 'docx', 'txt'];
export const ATTACH_ACCEPT = '.pdf,.doc,.docx,.txt';

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export type AttachProblem = { kind: 'type' } | { kind: 'size'; limitMB: number };

/** His file's two checks, in his order: the type first, then the size against the admin's limit (at most 5 MB). */
export function attachProblem(file: { name: string; size: number }, maxFileMB: number): AttachProblem | null {
  if (!ATTACH_EXTENSIONS.includes(extensionOf(file.name))) return { kind: 'type' };
  const limitMB = Math.min(5, maxFileMB);
  if (file.size > limitMB * MB) return { kind: 'size', limitMB };
  return null;
}

/** His `fmt`: bytes, whole kilobytes, or megabytes to one place. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / MB).toFixed(1)} MB`;
}

const MIME: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

/** The type the browser gave the file, or the one its extension names (a browser may give none for a .doc). */
export function mimeOf(name: string, browserType: string): string {
  return browserType !== '' ? browserType : MIME[extensionOf(name)] ?? 'application/octet-stream';
}

/**
 * An address the corner will put in a link: a path in this app, or an http(s), mailto or tel address. Anything else
 * (a `javascript:` URL, a protocol-relative `//host`) is shown as words, not followed.
 */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (h.startsWith('/') && !h.startsWith('//')) return h;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(h)) return h;
  return null;
}

/** His "Talk to our team" and "Book a demo": the contact page with `?type=team|demo`, kept before any `#`. */
export function withType(href: string, type: 'team' | 'demo'): string {
  const hash = href.indexOf('#');
  const base = hash < 0 ? href : href.slice(0, hash);
  const fragment = hash < 0 ? '' : href.slice(hash);
  return `${base}${base.includes('?') ? '&' : '?'}type=${type}${fragment}`;
}

/** `{bot}` filled with the bot's name. The API fills the messages; a page's opening is filled here too, harmlessly if it already was. */
export function fillBot(text: string, bot: string): string {
  return text.replace(/\{bot\}/g, bot);
}

/**
 * HIS `send`, AFTER THE REPLY: how many searches in a row found nothing, whether the team-or-demo prompt follows at
 * once, and whether the silence timer starts.
 *
 *   answer     the misses start again; the silence timer starts
 *   greet      nothing changes and no timer (his `send` returns before `armIdle`)
 *   notfound   one more miss; the second in a row brings the prompt with his "confused" line, and no timer
 *   offtopic   not a miss (he counts only on-topic misses); the timer starts
 *   confused   the reply IS the prompt; nothing else
 */
export function afterReply(kind: AssistantReplyKind, misses: number): { misses: number; prompt: boolean; idle: boolean } {
  switch (kind) {
    case 'answer': return { misses: 0, prompt: false, idle: true };
    case 'greet': return { misses, prompt: false, idle: false };
    case 'notfound': {
      const next = misses + 1;
      return next >= 2 ? { misses: next, prompt: true, idle: false } : { misses: next, prompt: false, idle: true };
    }
    case 'offtopic': return { misses, prompt: false, idle: true };
    case 'confused': return { misses, prompt: false, idle: false };
  }
}

/**
 * The page a source names, as it follows the source's title: " · p. 47", or nothing when it names none (a note, a
 * Word or text file). One spelling for the corner and the admin's Chatbot tab alike.
 */
export function pageMark(page: number | null | undefined): string {
  return page === null || page === undefined ? '' : ` · p. ${page}`;
}

/** What became of the customer's file, said plainly: read, or why not. */
export function fileReadLine(file: NonNullable<AssistantReply['file']>): string {
  const why = file.reason === null || file.reason.trim() === '' ? '.' : `: ${file.reason.trim()}`;
  switch (file.read) {
    case 'text': return `Your file “${file.name}” was read with your question.`;
    case 'no_text': return `Your file “${file.name}” has no text that could be read${why}`;
    case 'unreadable': return `Your file “${file.name}” could not be read${why}`;
    case 'refused': return `Your file “${file.name}” was not accepted${why}`;
  }
}

/* ── shapes read from the API: checked, never assumed ─────────────────────────────────────────────────────────── */

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === 'string';
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStringArray = (x: unknown): x is string[] => Array.isArray(x) && x.every(isString);
/** A page number: absent, or a whole number from 1. */
const isPage = (x: unknown): boolean => x === undefined || (isNumber(x) && Number.isInteger(x) && x >= 1);

/** Whether the config says the corner offers the assistant: `on`, and everything the corner reads is there. */
export function isAssistantConfig(x: unknown): x is AssistantConfig {
  if (!isRecord(x) || typeof x['on'] !== 'boolean') return false;
  const opening = x['opening'];
  const messages = x['messages'];
  const lanes = x['lanes'];
  return isString(x['bot'])
    && isNumber(x['idleSeconds'])
    && isString(x['contactHref'])
    && isNumber(x['maxFileMB']) && x['maxFileMB'] > 0
    && Array.isArray(lanes) && lanes.every((l) => isRecord(l) && isString(l['id']) && isString(l['name']))
    && isRecord(opening) && (opening['pageId'] === null || isString(opening['pageId'])) && isString(opening['name'])
    && isString(opening['text']) && isStringArray(opening['quick'])
    && isRecord(messages) && ASSISTANT_MESSAGE_KEYS.every((k) => isString(messages[k]));
}

/** `false` only when the API said so: a config that could not be read is not a config that says off. */
export function saysOff(x: unknown): boolean {
  return isRecord(x) && x['on'] === false;
}

const REPLY_KINDS: readonly string[] = ['answer', 'greet', 'notfound', 'offtopic', 'confused'];
const FILE_READS: readonly string[] = ['text', 'no_text', 'unreadable', 'refused'];

export function isAssistantReply(x: unknown): x is AssistantReply {
  if (!isRecord(x) || !isString(x['kind']) || !REPLY_KINDS.includes(x['kind']) || !isString(x['text'])) return false;
  const { passages, sources, visit, file } = x;
  return Array.isArray(passages) && passages.every((p) => isRecord(p) && isString(p['text']) && isNumber(p['source']))
    && Array.isArray(sources) && sources.every((s) => isRecord(s) && isNumber(s['n']) && isString(s['title']) && (s['itemId'] === null || isString(s['itemId']))
      && isPage(s['page']))
    && Array.isArray(visit) && visit.every((v) => isRecord(v) && isString(v['path']) && isString(v['href']))
    && (file === null || (isRecord(file) && isString(file['name']) && isString(file['read']) && FILE_READS.includes(file['read'])
      && (file['reason'] === null || isString(file['reason']))));
}
