/**
 * SHARING AN ANSWER, AND THE DEMO PAGE'S PIECES (0248; the client's assistant v2, tabs 13 and 15). AssistantAnswer.tsx
 * draws the buttons and DemoPage.tsx the page; these decide what they say and where they go.
 *
 *   shareFrom      the corner's config's `share`, read defensively: absent or unreadable is the defaults below
 *   fillLayout     the website's message layout with {title}, {text} and {link} filled; only the answer is cut to fit
 *   whatsappTo     wa.me to the team's number when it has one, else to whomever the person picks
 *   mailtoTo       mailto: that opens the person's own mail app (no mail service): to the team, or to nobody yet
 *   teamWayOf      what "Send to our team" does here: Customer care, the team's email, its WhatsApp, or nothing
 *   linkReadOf     a reply's pasted link (read, or why not), read defensively
 *   videoOf        a tutorial's address as a YouTube embed or a Vimeo link card
 *
 * No React here; unit/assistant-share.test.ts holds these.
 */
import { cut, WHATSAPP_CHARS } from './assistant-answer';
import { ASSISTANT_SHARE_BUTTONS, type AssistantLinkRead, type AssistantShare, type AssistantShareButton } from './assistant-contract';
import { platformOf, youTubeId } from './knowledge';

export const DEFAULT_LAYOUT = '{title}\n\n{text}\n\n{link}';

/** What a website shares with until its admin saves the tab: every button, the plain layout, no team address. */
export const DEFAULT_SHARE: AssistantShare = { teamEmail: '', teamWhatsapp: '', buttons: [...ASSISTANT_SHARE_BUTTONS], layout: DEFAULT_LAYOUT, demoHref: '' };

/** The buttons' names, in the admin's tab and under an answer. */
export const BUTTON_NAMES: Record<AssistantShareButton, string> = { team: 'Send to our team', whatsapp: 'WhatsApp', email: 'Email', copy: 'Copy' };

/** mailto: carries the message in its address; past this many characters some mail apps open nothing. */
export const MAIL_CHARS = 1500;
/** An email's subject line, at most. */
export const SUBJECT_CHARS = 120;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isButton = (x: unknown): x is AssistantShareButton => typeof x === 'string' && (ASSISTANT_SHARE_BUTTONS as readonly string[]).includes(x);

/** The config's `share`; an API from before 0248, or anything unreadable, shares as the defaults do. */
export function shareFrom(raw: unknown): AssistantShare {
  if (!isRecord(raw)) return DEFAULT_SHARE;
  const s = (k: string): string => (typeof raw[k] === 'string' ? raw[k] as string : '');
  const buttons = Array.isArray(raw['buttons']) ? raw['buttons'].filter(isButton) : DEFAULT_SHARE.buttons;
  const layout = s('layout').includes('{text}') ? s('layout') : DEFAULT_LAYOUT;
  return { teamEmail: s('teamEmail'), teamWhatsapp: s('teamWhatsapp'), buttons: [...new Set(buttons)], layout, demoHref: s('demoHref') };
}

/**
 * The layout with {title} the question, {text} the answer with its sources, and {link} the page, in `max` characters
 * at most: the question and the link are kept whole and the answer is cut at a word, with "…". Lines left empty by an
 * empty part are closed up. `max` Infinity: nothing is cut (Copy).
 */
export function fillLayout(layout: string, parts: { title: string; text: string; link: string }, max: number): string {
  const TOKEN = /\{(title|text|link)\}/g;
  const fill = (text: string): string => layout.replace(TOKEN, (_whole, k: 'title' | 'text' | 'link') => (k === 'text' ? text : parts[k]))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const whole = fill(parts.text);
  if (whole.length <= max) return whole;
  const uses = (layout.match(/\{text\}/g) ?? []).length;
  const around = fill('').length;
  const room = uses === 0 ? 0 : Math.floor((max - around) / uses);
  const text = room >= 2 ? cut(parts.text, room) : '…';
  const out = fill(text);
  // Only a question or a link longer than the whole allowance leaves this still too long: cut it all, then.
  return out.length <= max ? out : cut(out, max);
}

/** The digits wa.me wants: a number with + and spaces as the digits alone; '' when it is not a phone number. */
export function waDigits(number: string): string {
  const digits = number.replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 15 && !digits.startsWith('0') ? digits : '';
}

/** A wa.me link with `text` cut to what every phone opens: to the team's number, or to whomever the person picks. */
export function whatsappTo(number: string, text: string): string {
  const to = waDigits(number);
  return `https://wa.me/${to}?text=${encodeURIComponent(cut(text, WHATSAPP_CHARS))}`;
}

/**
 * A mailto: link that opens the person's own mail app, addressed to `email` ('' leaves the address to them), with the
 * subject and body cut to what every mail app opens. Spaces are %20, never +, which some mail apps show as a plus.
 */
export function mailtoTo(email: string, subject: string, body: string): string {
  const to = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) ? encodeURIComponent(email.trim()).replace(/%40/g, '@') : '';
  return `mailto:${to}?subject=${encodeURIComponent(cut(subject, SUBJECT_CHARS))}&body=${encodeURIComponent(cut(body, MAIL_CHARS))}`;
}

/**
 * What "Send to our team" does in this corner: a signed-in member in Costume AI writes to Customer care, as before
 * 0248; anybody else, the team's email in their own mail app, else the team's WhatsApp; with neither, it is not shown.
 */
export type TeamWay = 'care' | 'mail' | 'whatsapp' | null;
export function teamWayOf(share: AssistantShare, careMember: boolean): TeamWay {
  if (!share.buttons.includes('team')) return null;
  if (careMember) return 'care';
  if (share.teamEmail.trim() !== '') return 'mail';
  if (waDigits(share.teamWhatsapp) !== '') return 'whatsapp';
  return null;
}

/** A shared answer's subject line: the question, or the bot's name when there is none. */
export function subjectOf(question: string, bot: string): string {
  const q = question.trim();
  return q === '' ? `An answer from ${bot}` : `From the chat: ${q}`;
}

/** A reply's pasted link (0248 AssistantReply `link`), read defensively: `{ link }` when it is one, else nothing. */
export function linkReadOf(reply: unknown): { link?: AssistantLinkRead } {
  const l = isRecord(reply) ? reply['link'] : undefined;
  if (!isRecord(l) || typeof l['url'] !== 'string' || (l['read'] !== 'text' && l['read'] !== 'failed')) return {};
  const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);
  return { link: { url: l['url'], title: str(l['title']), read: l['read'], reason: str(l['reason']), readAt: str(l['readAt']) } };
}

/* ── the demo page ───────────────────────────────────────────────────────────────────────────────────────────────── */

const VIMEO = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{1,12})(?:[/?#]|$)/;

/**
 * How a tutorial is shown: a YouTube video in its privacy-enhanced player (the site's CSP allows that player alone),
 * and anything else — Vimeo — as a card that opens it on its own site. Nothing is uploaded or stored here.
 */
export type TutorialVideo = { kind: 'youtube'; embed: string } | { kind: 'link'; href: string; site: string };
export function videoOf(url: string): TutorialVideo | null {
  if (!url.startsWith('https://')) return null;
  if (platformOf(url) === 'YouTube') {
    const id = youTubeId(url);
    return id === null ? { kind: 'link', href: url, site: 'YouTube' } : { kind: 'youtube', embed: `https://www.youtube-nocookie.com/embed/${id}` };
  }
  if (VIMEO.test(url)) return { kind: 'link', href: url, site: 'Vimeo' };
  return null;
}

/** A menu's group, for the page's filter: "Design Studio › Moodboards" is "Design Studio"; '' is no menu. */
export function menuGroup(menu: string): string {
  return menu.split('›')[0]?.trim() ?? '';
}

/** "3:20" as "3 min 20 s"; '' stays ''. */
export function durationWords(d: string): string {
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/.exec(d.trim());
  if (m === null) return '';
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  return [h > 0 ? `${h} h` : '', min > 0 ? `${min} min` : '', s > 0 ? `${s} s` : ''].filter((x) => x !== '').join(' ') || '0 s';
}
