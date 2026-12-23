/**
 * WHAT A REPLY ADDS SINCE 0245, AND WHAT CAN BE DONE WITH IT (components/studio/AssistantAnswer.tsx draws it; sir's
 * assistant v2, tabs 07 and 13, and his call of 22 December 2026).
 *
 *   writtenOf      the answer written from the sources (`writtenBy: 'ai'`), or the exact passages (`'extract'`), with
 *                  its paragraphs, whether it is long and what the website does with a long one, its sealed PDF, and
 *                  whether to offer the team.
 *   shareText      the answer as words to copy or send: its paragraphs with their [n], then the sources by title.
 *   whatsappHref   a wa.me link with that text, cut at a word to a length every phone opens, with "…".
 *   teamMessage    the question and the answer as a message to the team's inbox (Customer care).
 *   peopleOf       "What did someone do?": the API's reply read, or null when it is not one (the chat then asks the
 *                  library as before).
 *
 * No React here; unit/assistant-answer.test.ts holds these.
 */
import type { AssistantLongAs } from './assistant-contract';

export interface ShownWritten {
  question: string;
  /** Null: an API from before 0245, which says neither. */
  by: 'ai' | 'extract' | null;
  /** The written answer's paragraphs, each with every source it names. Null for the exact passages. */
  paragraphs: { id: string; text: string; sources: number[] }[] | null;
  /** A long answer, and what this website does with one; null for one that is not long. */
  long: AssistantLongAs | null;
  /** The answer as the server will print it; null when it cannot be printed (a script the PDF's font lacks). */
  pdf: { doc: string; seal: string; letterhead: boolean } | null;
  /** Nothing in the library answers it: "Talk to the team" goes under the not-found line. */
  offerTeam: boolean;
}

/**
 * The corner's line under its greeting while the website writes answers with AI (StudioChat.tsx); with it off, the
 * line is lib/assistant-document.ts QUOTED_LINE.
 */
export const WRITTEN_HOW = 'Answers are written by AI from our library, with their sources. When AI cannot answer, the exact passages are quoted.';
/** Said under a people answer when the question named no period. */
export const PEOPLE_HINT_NOTE = 'No time was named, so this covers the last 7 days.';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const LONG_AS: readonly string[] = ['ask', 'chat', 'pdf'];

/** What a reply adds since 0245, read defensively: anything unreadable is taken as absent, never as an error. */
export function writtenOf(question: string, reply: unknown, mint: () => string): ShownWritten {
  const r = isRecord(reply) ? reply : {};
  const by = r['writtenBy'] === 'ai' || r['writtenBy'] === 'extract' ? r['writtenBy'] : null;
  const raw = r['paragraphs'];
  const paragraphs = by === 'ai' && Array.isArray(raw)
    ? raw.filter((p): p is { text: string; sources: number[] } => isRecord(p) && typeof p['text'] === 'string'
      && Array.isArray(p['sources']) && p['sources'].every((n) => typeof n === 'number'))
      .map((p) => ({ id: mint(), text: p.text, sources: p.sources }))
    : null;
  const long = isRecord(r['long']) && typeof r['long']['as'] === 'string' && LONG_AS.includes(r['long']['as']) ? r['long']['as'] as AssistantLongAs : null;
  const pdf = isRecord(r['pdf']) && typeof r['pdf']['doc'] === 'string' && typeof r['pdf']['seal'] === 'string'
    ? { doc: r['pdf']['doc'], seal: r['pdf']['seal'], letterhead: r['pdf']['letterhead'] === true } : null;
  return { question, by, paragraphs: paragraphs === null || paragraphs.length === 0 ? null : paragraphs, long, pdf, offerTeam: r['offerTeam'] === true };
}

/** A source's link, when the API sent one that is a plain address. */
export function sourceHref(s: unknown): string | undefined {
  if (!isRecord(s) || typeof s['href'] !== 'string') return undefined;
  const h = s['href'].trim();
  return h === '' ? undefined : h;
}

export interface Shareable {
  kind: string;
  text: string;
  passages: { text: string; source: number }[];
  sources: { n: number; title: string; page: number | null; href?: string }[];
  written?: ShownWritten;
}

const mark = (ns: readonly number[]): string => ns.map((n) => `[${n}]`).join('');

/** The answer's own words, paragraph by paragraph, each with the sources it names. */
export function answerText(r: Shareable): string {
  if (r.kind !== 'answer') return r.text;
  const paragraphs = r.written?.paragraphs;
  if (paragraphs !== null && paragraphs !== undefined) return paragraphs.map((p) => `${p.text} ${mark(p.sources)}`.trim()).join('\n\n');
  return r.passages.map((p) => `${p.text} ${mark([p.source])}`.trim()).join('\n\n');
}

/** The answer, then its sources by title (and page and link where it has them): what Copy puts on the clipboard. */
export function shareText(r: Shareable, origin = ''): string {
  const body = answerText(r);
  if (r.sources.length === 0) return body;
  const lines = r.sources.map((s) => {
    const link = s.href === undefined ? '' : ` — ${absolute(s.href, origin)}`;
    return `[${s.n}] ${s.title}${s.page === null ? '' : `, page ${s.page}`}${link}`;
  });
  return `${body}\n\nSources:\n${lines.join('\n')}`;
}

function absolute(href: string, origin: string): string {
  if (origin === '' || !href.startsWith('/')) return href;
  try { return new URL(href, origin).toString(); } catch { return href; }
}

/** wa.me carries the text in its address; past this many characters some phones open an empty message. */
export const WHATSAPP_CHARS = 1500;

/** Text cut at a word to `max` characters, "…" in place of the rest; uncut when it fits. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max * 0.6 ? head.slice(0, space) : head).trimEnd()}…`;
}

export function whatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(cut(text, WHATSAPP_CHARS))}`;
}

/** The question and the answer as a message to the team (POST /api/care/messages: subject 200, body 4,000). */
export function teamMessage(question: string, answer: string, bot: string): { subject: string; body: string } {
  return {
    subject: cut(`From the chat: ${question}`, 200),
    body: cut(`Question:\n${question}\n\n${bot} answered:\n${answer}`, 4000),
  };
}

/* ── "What did someone do?" ─────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Worth asking the activity log first: a work word or a time word, as the API reads them (apps/api/src/assistant/
 * people.ts). The API decides whether a member is named; this only saves a request for every other question.
 */
export const PEOPLE_HINT = /\b(did|done|doing|worked|working|activity|activities|changed|changes|updated|edited|kiya|kiye|kia|kari|kara|karke|kaam|today|yesterday|aaj|kal|week|weeks|hafte|hafta|month|mahine|mahina|days|din)\b|किया|किये|काम|आज|कल|हफ्ते|हफ़्ते|महीने/i;

export interface PeoplePeriod { words: string; assumed: boolean }
export interface PeopleRow { id: string; verb: string; kind: string; identity: string; summary: string; at: string; removed: boolean; label: string | null; parent: string | null }
export type ShownPeople =
  | { kind: 'which'; question: string; people: { id: string; name: string }[]; period: PeoplePeriod }
  | { kind: 'person'; question: string; person: { id: string; name: string }; period: PeoplePeriod; total: number;
      counts: { verb: string; kind: string; n: number }[]; latest: PeopleRow[] };

const isPerson = (x: unknown): x is { id: string; name: string } => isRecord(x) && typeof x['id'] === 'string' && typeof x['name'] === 'string';
const periodOfBody = (x: unknown): PeoplePeriod | null =>
  (isRecord(x) && typeof x['words'] === 'string' && typeof x['assumed'] === 'boolean' ? { words: x['words'], assumed: x['assumed'] } : null);

/** The API's answer to `POST /api/activity-log/ask`, or null when it is not one of these questions. */
export function peopleOf(question: string, body: unknown): ShownPeople | null {
  if (!isRecord(body)) return null;
  const period = periodOfBody(body['period']);
  if (period === null) return null;
  if (body['kind'] === 'which' && Array.isArray(body['people']) && body['people'].every(isPerson) && body['people'].length > 1) {
    return { kind: 'which', question, people: body['people'].map((p) => ({ id: p.id, name: p.name })), period };
  }
  if (body['kind'] !== 'person' || !isPerson(body['person']) || typeof body['total'] !== 'number') return null;
  const counts = Array.isArray(body['counts']) ? body['counts'].filter((c): c is { verb: string; kind: string; n: number } =>
    isRecord(c) && typeof c['verb'] === 'string' && typeof c['kind'] === 'string' && typeof c['n'] === 'number') : [];
  const latest = Array.isArray(body['latest']) ? body['latest'].filter((r): r is PeopleRow => isRecord(r)
    && typeof r['id'] === 'string' && typeof r['verb'] === 'string' && typeof r['kind'] === 'string' && typeof r['identity'] === 'string'
    && typeof r['summary'] === 'string' && typeof r['at'] === 'string' && typeof r['removed'] === 'boolean'
    && (r['label'] === null || typeof r['label'] === 'string') && (r['parent'] === null || typeof r['parent'] === 'string')) : [];
  return { kind: 'person', question, person: { id: body['person'].id, name: body['person'].name }, period, total: body['total'], counts, latest };
}

/** "Vesna Kovac made 12 changes in the last 7 days." — counted by the API, said in words here. */
export function peopleHeadline(p: Extract<ShownPeople, { kind: 'person' }>): string {
  const what = p.total === 0 ? 'made no changes' : `made ${p.total} change${p.total === 1 ? '' : 's'}`;
  return `${p.person.name} ${what} ${p.period.words.startsWith('the ') ? 'in ' : ''}${p.period.words}.`;
}

/** The plain words of a people answer, for Copy, Talk and a saved chat. */
export function peopleText(p: ShownPeople): string {
  if (p.kind === 'which') return `More than one person matches: ${p.people.map((x) => x.name).join(', ')}. Which one?`;
  const counts = p.counts.map((c) => `${c.n} ${c.verb} ${c.kind.replace(/_/g, ' ')}`).join(', ');
  const latest = p.latest.map((r) => `- ${r.summary}`).join('\n');
  return [peopleHeadline(p), counts, latest].filter((x) => x !== '').join('\n');
}
