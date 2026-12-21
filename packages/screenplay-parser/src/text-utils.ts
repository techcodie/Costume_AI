/**
 * Shared, dependency-free text helpers.
 *
 * Everything here is Unicode-aware by construction. An ASCII character class
 * anywhere in this package is a bug: the scripts we most need to get right —
 * Devanagari, Urdu, Bengali, Tamil — are outside it.
 */

import { isDisabled } from './mutation.js';

/** Case classification for one line. See PositionedLine.isAllCaps/isCaseless. */
export interface CaseFlags {
  isAllCaps: boolean;
  isCaseless: boolean;
}

const RE_LOWER = /\p{Ll}/u;
const RE_CASED = /\p{Lu}|\p{Ll}|\p{Lt}/u;
const RE_LETTER = /\p{L}/u;

/**
 * `isAllCaps` requires at least one CASED letter and no lowercase letter.
 *
 * The naive version — at least one letter, no lowercase — is true of every
 * line in a caseless script, because Devanagari and friends have no lowercase
 * to be absent. That inverts the strongest content signal in the parser on
 * exactly the documents where margin is already doing the most work.
 */
export function computeCaseFlags(text: string): CaseFlags {
  const hasLower = RE_LOWER.test(text);
  const hasCased = RE_CASED.test(text);
  const hasLetter = RE_LETTER.test(text);
  return {
    isAllCaps: hasCased && !hasLower,
    isCaseless: hasLetter && !hasCased,
  };
}

/** Uppercase, strip punctuation by Unicode class, collapse whitespace. */
export function normalizeName(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The roster key of a CHARACTER NAME: `normalizeName`, except that combining
 * marks are kept and the result is NFC.
 *
 * Unicode rule, not a screenplay one: every Indic script writes its dependent
 * vowels, its virama and its nukta as combining marks (category M, not L). The
 * letters-and-numbers class of `normalizeName` turned each of them into a
 * space, so two names that differ only in a vowel sign — two different people —
 * keyed alike and became one roster entry, and in a scene where both spoke one
 * of them left the cast. The same class split ONE person in two when an accent
 * was typed decomposed (`E` + U+0301) in one cue and precomposed in another;
 * NFC folds the two spellings onto one key. A Latin cue made only of
 * unaccented or precomposed capitals keys as before; a decomposed accent, or
 * one with no precomposed capital (J + U+030C, a stacked dot and acute), now
 * keys with its mark.
 *
 * THE TRADE, made on purpose. Spellings the old key folded together now key
 * apart: a name with a nukta and the same name without it, candrabindu
 * against anusvara, any two vowel signs. Whether two such spellings are one
 * person is alias resolution, which is not mechanical and not this
 * function's job; folding them here is what made two people one. Canonically
 * equivalent spellings still fold: U+095B and U+091C U+093C are one key.
 * Pinned in test/character-name-marks.test.ts.
 *
 * Names only. Scene fingerprints keep `normalizeName`: they are stored scene
 * identities, and changing their hash would orphan everything keyed on them.
 * The roster key IS stored too (characters.normalized), and for a name with
 * a mark it moves: test/corpus/CHANGELOG.md, 2026-12-21, has the query that
 * counts the stored rows this touches.
 */
export function normalizeCharacterName(text: string): string {
  if (isDisabled('roster:keep-marks')) return normalizeName(text);
  return dropJoiners(text.normalize('NFC'))
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * ZERO WIDTH NON-JOINER and ZERO WIDTH JOINER (U+200C, U+200D) deleted.
 *
 * Unicode rule, not a screenplay one: both are default-ignorable format
 * characters (category Cf) that ask for a different GLYPH of the same letters
 * — an explicit virama instead of a conjunct, a half form, an eyelash ra —
 * and change nothing about which letters are written. Input methods differ in
 * whether they type one, so one person's name arrives with it in one cue and
 * without it in the next. Outside the letter-and-mark class, a joiner became
 * a space inside the word, and once marks were kept the two spellings keyed
 * apart: one person, two cast entries.
 */
function dropJoiners(text: string): string {
  return isDisabled('roster:drop-joiners') ? text : text.replace(/[\u200C\u200D]/g, '');
}

/**
 * Document text placed inside a message, in straight double quotes.
 *
 * Every message that names document text puts it in double quotes and
 * nowhere else, and `--redact` destroys exactly the quoted spans
 * (Redactor.quoted pairs the marks left to right). A straight double quote
 * INSIDE the text — a heading typed `EXT. "BARGE HOUSE" DOCK` — would throw
 * that pairing off and print the quoted part in clear, so it becomes a single
 * quote here, once, for every producer.
 */
export function quoteText(text: string): string {
  return `"${text.replace(/"/g, "'")}"`;
}

/** Collapse runs of whitespace to single spaces and trim. Nothing else. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Every dash a heading may be typed with, as the BODY of a regex character
 * class: U+2010–U+2015 (hyphen, non-breaking hyphen, figure dash, en dash, em
 * dash, horizontal bar) and U+2212 (minus). ASCII `-` is not in it; a class
 * that wants it says `\-` alongside.
 *
 * One definition, because two spellings of one set drift: a rule that
 * recognises a separator and the normaliser that erases it must agree on what
 * a dash is.
 */
export const DASH_CHARS = '‐-―−';

const RE_DASHES = new RegExp(`[${DASH_CHARS}]`, 'g');

/**
 * Normalize Unicode dashes to ASCII hyphen. Leaves everything else alone.
 *
 * FOR MATCHING, NEVER FOR A SLUG. A slug is the heading as printed; a writer
 * typing in Word gets an en dash, and handing back a hyphen spells one
 * heading two ways depending on which rule read it. Length-preserving — one
 * character in, one out — so an index into the normalised text is an index
 * into the printed text.
 */
export function normalizeDashes(text: string): string {
  return text.replace(RE_DASHES, '-');
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** Decode the XML entity subset Final Draft emits. */
export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9A-Fa-f]+|[A-Za-z]+);/g, (match, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body] ?? match;
  });
}

const SCRIPT_PROBES: [string, RegExp][] = [
  ['latin', /\p{Script=Latin}/u],
  ['devanagari', /\p{Script=Devanagari}/u],
  ['arabic', /\p{Script=Arabic}/u],
  ['bengali', /\p{Script=Bengali}/u],
  ['tamil', /\p{Script=Tamil}/u],
  ['telugu', /\p{Script=Telugu}/u],
  ['han', /\p{Script=Han}/u],
  ['cyrillic', /\p{Script=Cyrillic}/u],
];

/**
 * Scripts with no upper/lower distinction. A document containing any of these
 * has lines where case carries no classification signal at all.
 */
export const CASELESS_SCRIPTS = new Set(['devanagari', 'arabic', 'bengali', 'tamil', 'telugu', 'han']);

/** Which writing systems appear in the document. Order is not significant. */
export function detectLanguageHints(text: string): string[] {
  return SCRIPT_PROBES.filter(([, probe]) => probe.test(text)).map(([name]) => name);
}

/**
 * A line that is nothing but a number — brackets, trailing dot or colon and a
 * revision mark allowed.
 *
 * NEVER body text in a screenplay. Printed page numbers, scene numbers set in
 * the page margins, and the orphaned halves of a heading whose two margins
 * disagree all take this shape, and none of them may contribute to a
 * measurement of where the BODY text block ends.
 */
export function isBareNumericToken(text: string): boolean {
  return /^\(?\d{1,4}[A-Z]?\)?[.:]?\s*[*|]{0,2}$/.test(text.trim());
}
