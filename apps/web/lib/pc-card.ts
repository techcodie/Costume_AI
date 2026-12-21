/**
 * THE WORDS AND THE LINK ON THE TEACHER'S 4 DECEMBER CHARACTER CARD, as pure
 * functions (unit/pc-card.test.ts). The card renders what these return and
 * nothing else, so what a card can say is decided here and tested here.
 */
import { EARLIER_ONLY } from './api';

/**
 * The budget's tier for a character, in the words the cards print it in: the
 * Characters page and Scene Studio's Characters tab both read this, so a
 * principal is "Lead" on both. `group` is a name only a person added.
 */
export const STANDING_WORD: Readonly<Record<string, string>> = {
  principal: 'Lead', supporting: 'Supporting', incidental: 'Incidental', group: 'Added by hand',
};

/** His own words for a character nobody has typed a number for. */
export const NO_PHONE = 'No phone yet';

/** The line under the name: the phone as typed on the Identity tab, or his words when there is none. */
export function phoneLine(phone: string | null | undefined): string {
  const typed = phone?.trim() ?? '';
  return typed === '' ? NO_PHONE : typed;
}

/**
 * WhatsApp's own link for a character's number, or null.
 *
 * His card links the digits of any number. A number typed without its country
 * ("98200 11111") does not say which country it is in, and wa.me would read
 * those digits as some other country's number: a stranger's chat, opened in
 * this person's name. So a link is made only from a number that names its
 * country, written with "+" or "00" in front, 8 to 15 digits long (15 is the
 * longest international number), with nothing but spaces, dots, dashes or
 * brackets between the digits. Any other number still shows on the card; it
 * just has no button.
 *
 * The WhatsApp number wins over the phone when both are typed, as in his card.
 */
export function whatsappHref(whatsapp: string | null | undefined, phone: string | null | undefined): string | null {
  const wa = whatsapp?.trim() ?? '';
  const raw = wa !== '' ? wa : phone?.trim() ?? '';
  const prefix = raw.startsWith('+') ? '+' : raw.startsWith('00') ? '00' : null;
  if (prefix === null) return null;
  const rest = raw.slice(prefix.length);
  if (!/^[\d\s().-]+$/.test(rest)) return null;
  const digits = rest.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  return `https://wa.me/${digits}`;
}

/**
 * The figures under the bar: who plays them, then scenes, costumes and measurements, each a count of rows. A name only
 * an earlier reading printed says so in place of its scenes: the count it kept is that reading's, not the script's.
 */
export function cardFigures(
  c: { actors: readonly string[]; sceneCount: number; costumeCount: number; measured: number; leftBehind: boolean },
  measureTotal: number,
): string {
  const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
  const who = c.actors.length > 0 ? `${c.actors.join(', ')} · ` : '';
  const scenes = c.leftBehind ? EARLIER_ONLY : count(c.sceneCount, 'scene');
  return `${who}${scenes} · ${count(c.costumeCount, 'costume')} · ${c.measured}/${measureTotal} measured`;
}

/**
 * The list's count line: the characters shown, and apart from them the names only an earlier reading printed, so a
 * production's figure here is the one Sizes & Measurements and Scene Studio give.
 */
export function listCount(shown: readonly { projectId: string; leftBehind: boolean }[]): string {
  const people = shown.filter((c) => !c.leftBehind).length;
  const earlier = shown.length - people;
  const across = new Set(shown.map((c) => c.projectId)).size;
  return `${people} character${people === 1 ? '' : 's'} · ${across} production${across === 1 ? '' : 's'}`
    + (earlier === 0 ? '' : ` · ${earlier} ${EARLIER_ONLY}`);
}
