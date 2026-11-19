/**
 * ASK COSTUME AI, WITHOUT THE AI (preview36's "Costume AI" helper, `aiReply`):
 * a question answered from the app's own page guides — `lib/help.ts`, the
 * text of every page's Help panel — by the words it shares with them.
 *
 * The design answered from thirteen canned sentences, several describing
 * things this app does not do, and called the helper an AI. These answers are
 * the Help panel's own words, so the helper and the panel cannot disagree, and
 * the page says no AI wrote them (decision D13).
 *
 * Emailing the team and booking a call are written out here and sent by the
 * API to the care team (Update 5, Prompt 7: `/v1/care`).
 *
 * No React here.
 */
import { HELP, type PageHelp } from './help';
import { navItem } from './nav';
import { wordsOf } from './research';

export interface GuideAnswer {
  /** The page key, which is also the Help entry's key. */
  key: string;
  name: string;
  href: string;
  help: PageHelp;
}

/**
 * The page guides a question's words are found in, best first: a word in the
 * page's name counts twice. Ties keep the order of lib/help.ts. A guide whose
 * page has no navigation entry is left out: it has no name to show and no way
 * to take you there.
 */
export function guideAnswers(question: string, limit = 3): GuideAnswer[] {
  const words = wordsOf(question);
  if (words.length === 0) return [];
  return Object.entries(HELP)
    .map(([key, help], order) => {
      const item = navItem(key);
      if (item === undefined || item.href === undefined) return null;
      const name = item.name.toLowerCase();
      const rest = `${help.purpose} ${help.about} ${help.steps.join(' ')}`.toLowerCase();
      const score = words.reduce((n, w) => n + (name.includes(w) ? 2 : rest.includes(w) ? 1 : 0), 0);
      return { answer: { key, name: item.name, href: item.href, help }, score, order };
    })
    .filter((x): x is { answer: GuideAnswer; score: number; order: number } => x !== null && x.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((x) => x.answer);
}

/** One page's guide, when the page is one the helper can name and take you to. */
export function guideFor(key: string): GuideAnswer | null {
  const help = HELP[key];
  const item = navItem(key);
  if (help === undefined || item === undefined || item.href === undefined) return null;
  return { key, name: item.name, href: item.href, help };
}

export type Intent = 'email' | 'call' | 'this-page' | 'guides';

/**
 * What a question asks for, by its words. "Call" alone is not enough: a call
 * sheet is a production document, so only a call to book counts.
 */
export function intentOf(question: string): Intent {
  const q = question.toLowerCase();
  if (/\b(e-?mail|mail (us|the team)|write to (you|us|the team))\b/.test(q)) return 'email';
  if (/\b(book a call|schedule a call|a call with|zoom|video call|meeting|demo|appointment|talk to (someone|a person|the team|you|us))\b/.test(q)) return 'call';
  if (/\b(this page|this screen)\b/.test(q)) return 'this-page';
  return 'guides';
}

export const CALL_SLOTS: readonly string[] = ['10:00', '11:30', '14:00', '16:30'];
export const CALL_LENGTHS: readonly number[] = [30, 45, 60];
export const CALL_TOPICS: readonly string[] = ['Product demo', 'Pricing & plans', 'Customisation', 'Support'];

export interface EmailDraft { subject: string; message: string; name: string; contact: string; page: string | null }
export interface CallRequest { topic: string; date: string; time: string; minutes: number; timeZone: string; name: string; email: string; page: string | null }

export function emailText(d: EmailDraft): string {
  return [
    `Subject: ${d.subject}`,
    '',
    'Hello team,',
    '',
    d.message,
    '',
    ...(d.name === '' && d.contact === '' ? [] : [[d.name, d.contact].filter((x) => x !== '').join('\n'), '']),
    ...(d.page === null ? [] : [`(Written on the ${d.page} page)`]),
  ].join('\n').trim();
}

export function callText(c: CallRequest): string {
  return [
    `Call request: ${c.topic}`,
    `Date: ${c.date}`,
    `Time: ${c.time} (${c.timeZone} time), ${c.minutes} minutes`,
    `Name: ${c.name}`,
    ...(c.email === '' ? [] : [`Email: ${c.email}`]),
    ...(c.page === null ? [] : [`Asked from: the ${c.page} page`]),
  ].join('\n');
}

/** Today in the browser's own calendar, as a date input writes it. */
export function todayInput(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
