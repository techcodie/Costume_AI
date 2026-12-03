/**
 * ASK COSTUME AI (preview36's "Costume AI" helper, `aiReply`): what the helper
 * decides without asking anybody, and the words of the email and the call
 * request.
 *
 * The answers themselves come from `POST /v1/ask` (Update 5, Prompt 10b;
 * `lib/use-ask.ts`): Claude Haiku 5.5, answering only from the app's own
 * guides. The word matcher that answered here before is gone; the guides it
 * read are what the model is now given.
 *
 * Emailing the team and asking for a call are written out here and sent by the
 * API to the care team (Update 5, Prompt 7: `/v1/care`).
 *
 * No React here.
 */
import { HELP, type PageHelp } from './help';
import { navItem } from './nav';

export interface GuideAnswer {
  /** The page key, which is also the Help entry's key. */
  key: string;
  name: string;
  href: string;
  help: PageHelp;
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
/** 15 since 0152: the teacher's Support panel offers "Pick a 15-minute slot". */
export const CALL_LENGTHS: readonly number[] = [15, 30, 45, 60];
/** A call requested on this page: the person's own list reads again. */
export const CALL_REQUESTED_EVENT = 'care:call-requested';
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
