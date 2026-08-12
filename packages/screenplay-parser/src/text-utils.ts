/**
 * Shared, dependency-free text helpers.
 *
 * Everything here is Unicode-aware by construction. An ASCII character class
 * anywhere in this package is a bug: the scripts we most need to get right —
 * Devanagari, Urdu, Bengali, Tamil — are outside it.
 */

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

/** Collapse runs of whitespace to single spaces and trim. Nothing else. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Normalize Unicode dashes to ASCII hyphen. Leaves everything else alone. */
export function normalizeDashes(text: string): string {
  return text.replace(/[‐-―−]/g, '-');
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
