/**
 * WHAT TALK SAYS FOR A REPLY — sir's 19 December call ("how will voice work?"): the chat corner's Talk asks by voice
 * and hears the answer read out (apps/web/lib/useTalk.ts).
 *
 * The words are the reply's own: an answer's passages — quoted from the library, or since 0245 the paragraphs AI wrote
 * from it when the website's switch is on — or the admin's fixed line for every other kind. Nothing is reworded and nothing is added, except one closing sentence when a long answer is cut. What
 * changes is only what a voice cannot say well: the [n] markers (the screen shows them beside each passage), a web
 * address (read out character by character, it means nothing), and markup a note may carry. A sign that carries
 * meaning in a measurement is said as the word a person reads it as ("< 2 cm" is "less than 2 cm"), never dropped.
 *
 * Pure: no database, no network.
 */
import type { AssistantReply, AssistantSpoken } from './contract.js';

/** The longest text one answer is read as: what a speech service takes in one request, and about four minutes aloud. */
export const SPOKEN_MAX = 4096;
/** Said after an answer cut at SPOKEN_MAX, so the listener knows it went on. */
export const SPOKEN_REST = 'The rest is on the screen.';

/** A sentence's end, where a voice pauses; Devanagari's danda too, for a Hindi note. */
const ENDS = /[.!?…।]["'”’)]*$/;

/** A web address: up to the last character that is not closing punctuation, so "see example.org." keeps its full stop. */
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]}'’”]/gi;

/** Tag names that are never words: removed wherever they stand, in any case, with or without a closing tag. */
const HTML_ONLY = 'br|hr|li|ul|ol|div|span|td|tr|th|tbody|thead|table|h[1-6]|em|sup|sub|blockquote|pre|code|font|ins';
/** Only in a tag's own shape: the name, then attributes or nothing, so "<pre-shrunk cotton>" and "<code 4B>" are words. */
const ALWAYS = new RegExp(`<\\/?(?:${HTML_ONLY})(?:\\s+[a-z][\\w:.-]*(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'<>]+))?)*\\s*\\/?>`, 'gi');
/** Tag names that are also words or sizes (<S>, <P>, <a few>, <Small>): a tag only around words, up to its own
 *  closing tag, or with an attribute written name="value". */
const MAYBE = 'a|b|i|u|s|p|small|strong|mark|del|strike';
/** Struck-out words with their tags, over lines too: no longer what the note says. Never across another opening of
 *  the same tag, so "<s>, <m> … <s>32</s>" strikes only the 32. */
const STRUCK = /<(s|del|strike)(?:\s[^<>]*)?>((?:(?!<\1[\s>])[\s\S])*?)<\/\1\s*>/gi;
const PAIRED = new RegExp(`<(${MAYBE})(?:\\s[^<>]*)?>((?:(?!<\\1[\\s>])[\\s\\S])*?)<\\/\\1\\s*>`, 'gi');
const WITH_ATTRIBUTE = new RegExp(`<(?:${MAYBE})\\s[^<>]*=[^<>]*>|<\\/(?:${MAYBE})\\s*>`, 'gi');

/**
 * A note's tags gone, and their words kept (a struck-out one's words gone too). "<S>", "<Small>", "<S M L>",
 * "<a few>" and "<strong interfacing>" are words, and are said.
 */
function untagged(text: string): string {
  let t = text.replace(STRUCK, ' ').replace(ALWAYS, ' ');
  for (let pass = 0; pass < 8; pass += 1) {
    const next = t.replace(PAIRED, ' $2 ');
    if (next === t) break;
    t = next;
  }
  return t.replace(WITH_ATTRIBUTE, ' ');
}

/**
 * One piece of the reply's text, as a voice should read it. Line by line first, so a note's bullets go and its lines
 * still end where they ended; then everything a voice would spell out; then one line with single spaces.
 */
export function speakable(text: string): string {
  return untagged(text)
    .split(/\r?\n/)
    // The "> " a quoted line starts with, then a bullet or a list number ("> - Fold" is "Fold"). Not before a number,
    // where ">" is always "more than", so a sign is never dropped ("> 42 in chest", "> 2.5 mtrs", "> 42. Use XXL").
    .map((line) => line
      .replace(/^\s*>+\s+(?!\s*(?:\d|\.\d))/, '')
      .replace(/^\s*(?:[-*•·–—]|\d{1,2}[.)])\s+/, ''))
    .join('\n')
    .replace(ADDRESS, 'a link')
    // Our [n], or a footnote marker the source printed: either way a number in brackets, never words.
    .replace(/\[\d{1,3}\]/g, ' ')
    // "~~5 cm~~" is struck out: no longer what the note says, so not said. Only a pair around words, as markdown
    // writes it, so text between two unrelated "~~" stays.
    .replace(/~~(?=\S)[^~\n]*?\S~~/g, ' ')
    .replace(/~{2,}/g, ' ')
    // An arrow between two numbers is a range: "30 -> 32 in" is 30 to 32.
    .replace(/(\d)\s*(?:→|-+>|=+>)\s*(?=\d)/g, '$1 to ')
    // "Design Studio › Size chart", or with an arrow, is a path; aloud it is a pause.
    .replace(/\s*(?:[›»→]|-+>|=+>)\s*/g, ', ')
    // A sign before a number means something: "< 2 cm" is less than 2 cm, "~5 cm" about 5 cm. Said as the words.
    .replace(/(?:<=|≤)\s*(?=\d|\.\d)/g, ' at most ')
    .replace(/(?:>=|≥)\s*(?=\d|\.\d)/g, ' at least ')
    .replace(/<\s*(?=\d|\.\d)/g, ' less than ')
    .replace(/>\s*(?=\d|\.\d)/g, ' more than ')
    .replace(/~\s*(?=\d|\.\d)/g, ' about ')
    // Markup a note may carry. An apostrophe and a hyphen are words' own and stay.
    .replace(/[*_`#|~^<>{}\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    // What a marker left behind: "washing [3]." is "washing .", which reads as it is written. Not a decimal's point:
    // "about .5 cm" keeps its space.
    .replace(/ ([.,;:!?…।])(?!\d)/g, '$1')
    .trim();
}

/** A passage ends a sentence before the next begins, so the voice pauses between them as the screen breaks them. */
function closed(t: string): string {
  return t === '' || ENDS.test(t) ? t : `${t}.`;
}

/**
 * At most SPOKEN_MAX characters. A longer text is cut after the last whole sentence that fits with SPOKEN_REST
 * after it; with no sentence end in reach, after the last whole word; and a run with no space in reach at all (one
 * unbroken string) at the limit itself — inside that run, as nothing else is possible, but never inside a character.
 */
export function capped(text: string): string {
  if (text.length <= SPOKEN_MAX) return text;
  const room = SPOKEN_MAX - SPOKEN_REST.length - 1;
  const head = text.slice(0, room + 1);
  let cut = -1;
  for (const m of head.matchAll(/[.!?…।]["'”’)]*(?=\s)/g)) {
    const end = (m.index ?? 0) + m[0].length;
    if (end <= room) cut = end;
  }
  if (cut <= 0) cut = head.lastIndexOf(' ');
  if (cut <= 0) {
    cut = room;
    // Not between the two halves of a character beyond the basic plane (an emoji, a rare script).
    const unit = text.charCodeAt(cut - 1);
    if (unit >= 0xd800 && unit <= 0xdbff) cut -= 1;
  }
  return `${text.slice(0, cut).trimEnd()} ${SPOKEN_REST}`;
}

/** What Talk says for one reply. Empty only when the reply has no words at all, and then Talk says nothing. */
export function spokenOf(reply: AssistantReply): AssistantSpoken {
  const parts = reply.kind === 'answer' ? reply.passages.map((p) => speakable(p.text)) : [speakable(reply.text)];
  return { text: capped(parts.filter((p) => p !== '').map(closed).join(' ')) };
}
