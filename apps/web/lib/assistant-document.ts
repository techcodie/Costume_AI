/**
 * THE CHAT AS A DOCUMENT (sir's 19 December call: a long answer kept, printed or saved as a PDF;
 * components/studio/AssistantDocument.tsx draws it).
 *
 * The document is the conversation as it was shown, in the order it was shown, and nothing else:
 * - each question;
 * - each answer's passages with their [n] (quoted word for word, or written by AI from the library since 0245, and
 *   the sheet says which), the sources they came from, and the pictures of the notes they came from;
 * - the corner's own lines.
 * A question that never got an answer says so; it is not left out. No count, date or number appears here that the
 * conversation did not hold, apart from when the copy was saved.
 *
 * Rows keep the chat's own ids. No React here; unit/assistant-document.test.ts holds these.
 */
import { fileReadLine, pageMark } from './assistant-chat';
import { mediaLine, pictureKey, pictureName, pictureUrl, sourceMark } from './assistant-media';
import type { ChatEntry, ShownReply } from './useAssistant';

export interface DocPicture { key: string; url: string; name: string; n: number }
export interface DocLink { id: string; path: string; url: string }

export type DocBlock =
  | { id: string; kind: 'asked'; text: string; file: string | null }
  /** An answer from the library: passages quoted word for word, each marked with the source it came from. */
  | { id: string; kind: 'answer'; passages: { id: string; text: string; source: number }[]; sources: string[]; pictures: DocPicture[]; lines: string[]; visit: DocLink[];
      /** 0245: written by AI from the sources; absent when the passages are quoted word for word. */
      written?: true }
  /** Any other reply: the admin's fixed line for it (nothing found, off topic…). */
  | { id: string; kind: 'said'; text: string; lines: string[]; visit: DocLink[] }
  /** The corner's own words: a file accepted or refused, a lane chosen, the team-or-demo offer. */
  | { id: string; kind: 'aside'; text: string }
  /** A question with no answer: the failure's words, or that it was still being answered. */
  | { id: string; kind: 'unanswered'; text: string };

export interface ChatDocument {
  /** What a saved PDF is called: the browser names the file after the page title. */
  title: string;
  bot: string;
  /** The page the conversation happened on: its name and its address. */
  page: { name: string; url: string };
  /** When this copy was saved, in words. */
  saved: string;
  blocks: DocBlock[];
  /** How its answers were made: quoted, written by AI, or some of each (0245). */
  how: string;
}

export const STILL_LOOKING = 'This question was still being answered when the conversation was saved.';
export const QUOTED_LINE = 'Answers are quoted from our library, with where each one comes from.';
/** 0245: what the saved chat says when AI wrote its answers, or some of them. */
export const WRITTEN_LINE = 'Answers were written by AI from our library, with the sources each one rests on.';
export const MIXED_LINE = 'Answers marked “Written by AI from” were written by AI from our library; the others are quoted from it word for word.';

/** The line under a saved chat's title: quoted, written by AI, or some of each, as its answers were. */
export function howLine(blocks: readonly DocBlock[]): string {
  const answers = blocks.filter((b) => b.kind === 'answer');
  const byAi = answers.filter((b) => b.kind === 'answer' && b.written === true).length;
  if (byAi === 0) return QUOTED_LINE;
  return byAi === answers.length ? WRITTEN_LINE : MIXED_LINE;
}

/** A source as the corner lists it: "[2] Kurta fit note · p. 3 · your file" — the same words, built the same way. */
export function sourceLine(s: ShownReply['sources'][number]): string {
  return `${sourceMark(s.n)} ${s.title}${pageMark(s.page)}${s.own ? ' · your file' : ''}`;
}

/** An address as a person can type it from paper: in full, on this site. */
function fullUrl(href: string, origin: string): string {
  try {
    return new URL(href, origin).toString();
  } catch {
    return href;
  }
}

/** When the copy was saved, as the reader's own clock says it: "19 Dec 2026, 4:20 am". */
export function savedAt(at: Date, timeZone?: string): string {
  return at.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', ...(timeZone === undefined ? {} : { timeZone }) });
}

/** The date in the saved file's name: "19 Dec 2026". */
export function savedDay(at: Date, timeZone?: string): string {
  return at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(timeZone === undefined ? {} : { timeZone }) });
}

function replyBlock(id: string, r: ShownReply, origin: string): DocBlock {
  const lines: string[] = [];
  const pictures = mediaLine(r.media);
  if (r.kind === 'answer' && pictures !== null) lines.push(pictures);
  if (r.file !== null) lines.push(fileReadLine(r.file));
  const visit = r.visit.map((v) => ({ id: v.id, path: v.path, url: fullUrl(v.href, origin) }));
  // A people answer (0245) is read from the activity log, not the library: its words, as said.
  if (r.kind !== 'answer' || r.people !== undefined) return { id, kind: 'said', text: r.text, lines, visit };
  return {
    id,
    kind: 'answer',
    passages: r.passages.map((p) => ({ id: p.id, text: p.text, source: p.source })),
    sources: r.sources.map(sourceLine),
    pictures: r.media.bySource.flatMap((g) => g.pictures.map((p) => ({ key: pictureKey(p), url: pictureUrl(p.sha256), name: pictureName(p, g.title), n: g.n }))),
    lines,
    visit,
    ...(r.written?.by === 'ai' && r.written.paragraphs !== null ? { written: true as const } : {}),
  };
}

/** True when there is something to save: at least one question has been asked. */
export function hasConversation(entries: readonly ChatEntry[]): boolean {
  return entries.some((e) => e.kind === 'asked');
}

export function documentOf(entries: readonly ChatEntry[], o: { bot: string; pageName: string; path: string; origin: string; at: Date; timeZone?: string }): ChatDocument {
  const blocks: DocBlock[] = entries.map((e): DocBlock => {
    switch (e.kind) {
      case 'asked': return { id: e.id, kind: 'asked', text: e.text, file: e.file };
      case 'looking': return { id: e.id, kind: 'unanswered', text: STILL_LOOKING };
      case 'failed': return { id: e.id, kind: 'unanswered', text: e.text };
      case 'reply': return replyBlock(e.id, e.reply, o.origin);
      case 'line': return { id: e.id, kind: 'aside', text: e.text };
      case 'note': return { id: e.id, kind: 'aside', text: e.text };
      case 'prompt': return { id: e.id, kind: 'aside', text: e.text };
      // The human assistant: a command spoken to her reads as asked, her own line as an aside.
      case 'voice': return e.by === 'person' ? { id: e.id, kind: 'asked', text: e.text, file: null } : { id: e.id, kind: 'aside', text: `${e.name}: ${e.text}` };
    }
  });
  return {
    title: `${o.bot} – conversation, ${savedDay(o.at, o.timeZone)}`,
    bot: o.bot,
    page: { name: o.pageName, url: fullUrl(o.path, o.origin) },
    saved: savedAt(o.at, o.timeZone),
    blocks,
    how: howLine(blocks),
  };
}
