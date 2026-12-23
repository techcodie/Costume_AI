/**
 * "WHAT DID RITIK DO THIS WEEK?" — sir's 22 December call: inside Costume AI, a person who may read the organisation's
 * activity log asks the chat what somebody did, and the answer is BUILT BY CODE from `activity_events` (activity.ts):
 * how many of each change, and the latest ten, newest first, each with its link. No model counts anything.
 *
 * A question is one of these when it names a member of the organisation AND says what kind of question it is: a work
 * word ("did", "worked", "kiya", "kaam", "activity", "changed") or a time word ("today", "this week", "pichle hafte",
 * "last 3 days"). A name two members share is asked back ("Which one?"), and the choice is sent by the member's id,
 * never by the name again. With no time word the last seven days are used, and the reply says so.
 *
 * Pure: the members and the clock are passed in.
 */

export interface Member { id: string; name: string }
export interface Period { from: Date; to: Date; words: string; assumed: boolean }

export type PeopleAsk =
  | { kind: 'none' }
  | { kind: 'which'; people: Member[]; period: Period }
  | { kind: 'person'; person: Member; period: Period };

/** Words that ask what somebody did: English, Hinglish, and Hindi in Devanagari. "do" alone is not one ("how do I…"). */
const WORK = /\b(did|done|doing|worked|working|activity|activities|changed|changes|updated|edited|kiya|kiye|kia|kari|kara|karke|kaam)\b|किया|किये|काम/i;
/** Time words, which also make a question about a member one of these. */
const TIME = /\b(today|yesterday|aaj|kal|week|weeks|hafte|hafta|month|mahine|mahina|days|din)\b|आज|कल|हफ्ते|हफ़्ते|महीने/i;

/** First names that are also everyday words: never taken for a person on their own. */
const COMMON = new Set(['will', 'may', 'june', 'mark', 'bill', 'art', 'rose', 'grace', 'hope', 'joy', 'sunny', 'rich', 'dawn', 'pat', 'sue', 'ray', 'kit',
  'max', 'can', 'page', 'chase', 'drew', 'gene', 'jack', 'love', 'faith', 'summer', 'admin', 'team', 'test', 'user', 'demo']);

/** The letters of a text as lower-case words; marks belong to their word (a Devanagari vowel sign is not a gap). */
function tokens(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((t) => t !== '');
}

/** A member's name as words: a display name, or an email's name before the @, split at dots, dashes and underscores. */
function nameWords(name: string): string[] {
  const at = name.indexOf('@');
  return tokens(at < 0 ? name : name.slice(0, at).replace(/[._+-]+/g, ' '));
}

/** Does `seq` occur in `words`, in order and next to each other? */
function contains(words: readonly string[], seq: readonly string[]): boolean {
  if (seq.length === 0) return false;
  for (let i = 0; i + seq.length <= words.length; i += 1) if (seq.every((w, j) => words[i + j] === w)) return true;
  return false;
}

const DAY = 24 * 60 * 60 * 1000;
function startOfDay(d: Date): Date { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }

/** The period a question names, in UTC days; with none, the last seven days, marked `assumed`. */
export function periodOf(question: string, now: Date): Period {
  const q = question.toLowerCase();
  const today = startOfDay(now);
  const n = /\b(?:last|past|pichle|pichhle|previous)\s+(\d{1,3})\s+(?:days?|din)\b/.exec(q);
  if (n !== null) {
    const days = Math.min(365, Math.max(1, Number(n[1])));
    return { from: new Date(now.getTime() - days * DAY), to: now, words: `the last ${days} day${days === 1 ? '' : 's'}`, assumed: false };
  }
  if (/\b(last|pichle|pichhle|previous)\s+(week|hafte|hafta)\b|पिछले\s*(हफ्ते|हफ़्ते)/.test(q)) {
    const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY);
    return { from: new Date(monday.getTime() - 7 * DAY), to: monday, words: 'last week', assumed: false };
  }
  if (/\b(last|pichle|pichhle|previous)\s+(month|mahine|mahina)\b|पिछले\s*महीने/.test(q)) {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)), to: first, words: 'last month', assumed: false };
  }
  if (/\b(this|is)\s+(week|hafte|hafta)\b|इस\s*(हफ्ते|हफ़्ते)/.test(q)) {
    const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY);
    return { from: monday, to: now, words: 'this week', assumed: false };
  }
  if (/\b(this|is)\s+(month|mahine|mahina)\b|इस\s*महीने/.test(q)) {
    return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), to: now, words: 'this month', assumed: false };
  }
  if (/\byesterday\b|\bkal\b|कल/.test(q)) return { from: new Date(today.getTime() - DAY), to: today, words: 'yesterday', assumed: false };
  if (/\btoday\b|\baaj\b|आज/.test(q)) return { from: today, to: now, words: 'today', assumed: false };
  return { from: new Date(now.getTime() - 7 * DAY), to: now, words: 'the last 7 days', assumed: true };
}

/** Is this a question about what a member did, and about whom? */
export function readPeopleQuestion(question: string, members: readonly Member[], now: Date): PeopleAsk {
  if (!WORK.test(question) && !TIME.test(question)) return { kind: 'none' };
  const words = tokens(question);
  const period = periodOf(question, now);
  const named = members.map((m) => ({ m, w: nameWords(m.name) })).filter((x) => x.w.length > 0);
  // A whole name of two words or more, said in full, decides first: "Ritik Sharma" over every other Ritik.
  const full = named.filter((x) => x.w.length > 1 && contains(words, x.w)).map((x) => x.m);
  if (full.length === 1 && full[0] !== undefined) return { kind: 'person', person: full[0], period };
  if (full.length > 1) return { kind: 'which', people: full, period };
  const first = named.filter((x) => {
    const f = x.w[0] ?? '';
    return f.length >= 3 && !COMMON.has(f) && words.includes(f);
  }).map((x) => x.m);
  if (first.length === 1 && first[0] !== undefined) return { kind: 'person', person: first[0], period };
  if (first.length > 1) return { kind: 'which', people: first, period };
  return { kind: 'none' };
}

/** "12 updated, 3 created" style counts, read by verb and kind, as the reply lists them. */
export interface PeopleCount { verb: string; kind: string; n: number }
