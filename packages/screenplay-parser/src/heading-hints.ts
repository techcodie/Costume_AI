import type { ClassifiedLine, MarginProfile, ParseResult } from './types.js';
import type { BoundaryDecision } from './rules/registry.js';
import { pageLeading } from './extract/pdf.js';
import { parseHeading, type ParsedHeading, type TimeResolution } from './heading.js';
import { matchNonSplitter } from './rules/nonSplitters.js';
import { hasSeparationAbove, nextBodyLine, outsideBodyTextBlock, type RuleContext } from './rules/types.js';
import { collapseWhitespace, normalizeDashes } from './text-utils.js';

/**
 * HEADING HINTS: how one script writes its scene headings, as DATA.
 *
 * A hint is a handful of literal words ("the keyword is X, the number follows
 * it, these words mean night"). It is never a line number, a boundary or a
 * pattern: everything that decides where a scene starts is code in this file,
 * run over the whole document. A parse given no hints never reaches this file.
 *
 * Hints may have been proposed by a model that read an untrusted script, so
 * every value is cleaned, capped and compared as a literal.
 */

const NUMBER_POSITIONS = ['before_keyword', 'after_keyword', 'none'] as const;
const DIGIT_SYSTEMS = ['ascii', 'devanagari', 'bengali', 'other'] as const;
const TIME_MEANINGS = ['DAY', 'MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'DAWN', 'DUSK', 'CONTINUOUS', 'OTHER'] as const;

export type HintNumberPosition = (typeof NUMBER_POSITIONS)[number];
export type HintDigitSystem = (typeof DIGIT_SYSTEMS)[number];
export type HintTimeMeaning = (typeof TIME_MEANINGS)[number];

export interface HeadingHintStyle {
  /** The literal word a heading begins with, or '' when it has none. */
  keyword: string;
  numberPosition: HintNumberPosition;
  digitSystem: HintDigitSystem;
  separators: string[];
}

export interface HeadingHints {
  version: 1;
  language: string;
  headingStyles: HeadingHintStyle[];
  intWords: string[];
  extWords: string[];
  timeOfDayWords: { word: string; meaning: HintTimeMeaning }[];
}

/** A line by its index in `ParseResult.lines`. */
export interface HintLine {
  id: number;
  text: string;
}

const MAX_STYLES = 6;
const MAX_WORDS = 30;
const MAX_WORD_LENGTH = 30;
const MAX_SEPARATORS = 6;
const MAX_HEADING_LENGTH = 200;
/** A style must be seen this often to be kept, and one style this often for any to be. */
const MIN_STYLE_MATCHES = 2;
const MIN_MAIN_STYLE_MATCHES = 3;
/** What slug.custom.v1 gives a recurring heading: read by recurrence, not by a known form. */
export const HINTED_CONFIDENCE = 0.75;

// ── reading untrusted hint values ───────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const listOf = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const oneOf = <T extends string>(allowed: readonly T[], v: unknown): T | null =>
  allowed.find((a) => a === v) ?? null;

/** A literal word: NFC, one line, capped, holding at least one letter. */
function cleanWord(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > MAX_WORD_LENGTH * 2) return null;
  const word = collapseWhitespace(v.normalize('NFC')).replace(/[.:]$/, '').trim();
  if (word.length === 0 || word.length > MAX_WORD_LENGTH) return null;
  return /\p{L}/u.test(word) && !/\p{C}/u.test(word.replace(/[\u200c\u200d]/g, '')) ? word : null;
}

const wordsOf = (v: unknown): string[] =>
  [...new Set(listOf(v, MAX_WORDS).map(cleanWord).filter((w) => w !== null))];

function styleOf(v: unknown): HeadingHintStyle | null {
  if (!isRecord(v)) return null;
  const blank = typeof v['keyword'] === 'string' && v['keyword'].trim() === '';
  const keyword = blank ? '' : cleanWord(v['keyword']);
  const numberPosition = oneOf(NUMBER_POSITIONS, v['numberPosition']);
  const digitSystem = oneOf(DIGIT_SYSTEMS, v['digitSystem']);
  if (keyword === null || numberPosition === null || digitSystem === null) return null;
  const separators = listOf(v['separators'], MAX_SEPARATORS)
    .map((s) => (typeof s === 'string' ? normalizeDashes(s.normalize('NFC')).trim() : ''))
    .filter((s) => s.length >= 1 && s.length <= 3 && !/[\p{L}\p{M}\p{N}\p{C}\s]/u.test(s));
  return { keyword, numberPosition, digitSystem, separators: [...new Set(separators)] };
}

/** Clean a hint value of unknown origin. Null when no heading style survives. */
export function readHeadingHints(value: unknown): HeadingHints | null {
  if (!isRecord(value)) return null;
  const headingStyles = listOf(value['headingStyles'], MAX_STYLES).map(styleOf).filter((s) => s !== null);
  if (headingStyles.length === 0) return null;
  const language = typeof value['language'] === 'string' ? value['language'] : '';
  return {
    version: 1,
    language: /^[\p{L}\p{M} ()-]{1,40}$/u.test(language) ? language : '',
    headingStyles,
    intWords: wordsOf(value['intWords']),
    extWords: wordsOf(value['extWords']),
    timeOfDayWords: listOf(value['timeOfDayWords'], MAX_WORDS).flatMap((entry) => {
      const word = isRecord(entry) ? cleanWord(entry['word']) : null;
      const meaning = isRecord(entry) ? oneOf(TIME_MEANINGS, entry['meaning']) : null;
      return word === null || meaning === null ? [] : [{ word, meaning }];
    }),
  };
}

// ── matching one line ───────────────────────────────────────────────────────

const fold = (s: string): string => normalizeDashes(s).toLowerCase();

/** `text` with `word` removed from its start, when it starts with that whole word. */
function afterWord(text: string, word: string): string | null {
  if (fold(text.slice(0, word.length)) !== fold(word)) return null;
  const rest = text.slice(word.length);
  return /^[\p{L}\p{M}]/u.test(rest) ? null : rest;
}

/** Drop punctuation and spaces before the next word, keeping an opening quote or bracket. */
const stripLead = (text: string): string => text.replace(/^[^\p{L}\p{M}\p{N}"'“‘([]+/u, '');

const DIGIT_CLASS: Record<HintDigitSystem, string> = {
  ascii: '0-9',
  devanagari: '\\u0966-\\u096F',
  bengali: '\\u09E6-\\u09EF',
  other: '\\p{Nd}',
};
// Scene numbers may be suffixed on inserted scenes: 47, 47A, 47B. A series may
// print episode and scene as one number: 5.1.
const NUMBER_AT_START = Object.fromEntries(DIGIT_SYSTEMS.map((system) => {
  const d = `[${DIGIT_CLASS[system]}]`;
  return [system, new RegExp(`^(${d}{1,4}(?:\\.${d}{1,3})?\\p{L}?)(?![\\p{L}\\p{M}\\p{Nd}])`, 'u')];
}));

function takeNumber(text: string, system: HintDigitSystem): { number: string; rest: string } | null {
  const number = NUMBER_AT_START[system]?.exec(text)?.[1];
  return number === undefined ? null : { number, rest: text.slice(number.length) };
}

/** What may follow a scene number in any script; other marks only where the hints name them. */
const AFTER_NUMBER = '.:),]-\u0964';

/** `15 | PLACE - NIGHT` is a row of a table that lists the scenes, not a heading. */
function opensTableRow(afterNumber: string, separators: readonly string[]): boolean {
  const mark = /^\s*([^\p{L}\p{M}\p{N}\s"'“‘([])/u.exec(normalizeDashes(afterNumber))?.[1];
  return mark !== undefined && !AFTER_NUMBER.includes(mark) && !separators.includes(mark);
}

/**
 * // A heading's parts are divided by separators with a space on at least one
 * // side (`PLACE - TIME`, `Interior. Kitchen. Night.`); a hyphen inside a word
 * // divides nothing.
 */
function segmentsOf(text: string, separators: readonly string[]): string[] {
  const any = [...new Set(['-', ...separators])]
    .map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
    .join('|');
  const out: string[] = [];
  let from = 0;
  for (const m of normalizeDashes(text).matchAll(new RegExp(` (?:${any})(?: |$)|(?:${any})(?: |$)| (?:${any})`, 'gu'))) {
    out.push(text.slice(from, m.index));
    from = m.index + m[0].length;
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** A segment as a bare word: no bracketed qualifier, no closing punctuation. */
const bare = (segment: string): string =>
  fold(segment.replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+$/u, '')).trim();

const INT_WORDS = ['INT', 'INTERIOR'];
const EXT_WORDS = ['EXT', 'EXTERIOR'];

const RESOLUTION: Record<HintTimeMeaning, TimeResolution | null> = {
  DAY: { kind: 'absolute', value: 'DAY' },
  MORNING: { kind: 'absolute', value: 'MORNING' },
  AFTERNOON: { kind: 'absolute', value: 'AFTERNOON' },
  EVENING: { kind: 'absolute', value: 'EVENING' },
  NIGHT: { kind: 'absolute', value: 'NIGHT' },
  DAWN: { kind: 'absolute', value: 'DAWN' },
  DUSK: { kind: 'absolute', value: 'DUSK' },
  CONTINUOUS: { kind: 'inherit' },
  // The printed word is kept in timeOfDayRaw; no time is claimed for it.
  OTHER: null,
};

/** The document's own line spacing, in points; 0 when it records none. Worked out once per document. */
const LEADINGS = new WeakMap<readonly ClassifiedLine[], number>();
function documentLeading(lines: readonly ClassifiedLine[]): number {
  const known = LEADINGS.get(lines);
  if (known !== undefined) return known;
  const gaps = lines.flatMap((line, i) => {
    const above = lines[i - 1];
    return above === undefined || above.page !== line.page ? [] : [line.y - above.y];
  });
  const leading = pageLeading(gaps, gaps) ?? 0;
  LEADINGS.set(lines, leading);
  return leading;
}

/**
 * A blank line above, or the top of a page: nothing is printed above either.
 *
 * `blankBefore` counts in the spacing of ONE page, and a page of short separate
 * paragraphs has their gap for its spacing: no heading on it stood clear. So
 * the gap is also measured in the spacing of the whole document.
 */
function standsClear(ctx: RuleContext): boolean {
  if (hasSeparationAbove(ctx)) return true;
  for (let i = ctx.index - 1; i >= 0; i -= 1) {
    const above = ctx.lines[i];
    if (above === undefined || !isBody(above)) continue;
    const leading = documentLeading(ctx.lines);
    return above.page < ctx.line.page || (leading > 0 && ctx.line.y - above.y >= leading * 1.5);
  }
  return true;
}

/** Read INT/EXT, place and time out of heading text, by the hinted words. */
function readHeading(
  text: string, style: HeadingHintStyle, hints: HeadingHints,
): { parsed: ParsedHeading; marked: boolean } {
  const segments = segmentsOf(text, style.separators);
  const intWords = [...hints.intWords, ...INT_WORDS];
  const extWords = [...hints.extWords, ...EXT_WORDS];
  let int = false;
  let ext = false;

  // Time of day first: it is the last part that is a time and nothing else.
  let timeOfDayRaw: string | null = null;
  let time: TimeResolution | null = null;
  for (let i = segments.length - 1; i >= 0 && timeOfDayRaw === null; i -= 1) {
    const segment = segments[i] ?? '';
    const hinted = hints.timeOfDayWords.find((w) => fold(w.word) === bare(segment));
    const english = hinted === undefined && i === segments.length - 1 ? parseHeading(segment).time : null;
    if (hinted === undefined && english === null) continue;
    timeOfDayRaw = segment;
    time = hinted === undefined ? english : RESOLUTION[hinted.meaning];
    segments.splice(i, 1);
  }
  // A script that types no separator ends its heading in the time word.
  const last = segments.at(-1);
  if (timeOfDayRaw === null && last !== undefined && style.separators.length === 0) {
    const hinted = hints.timeOfDayWords.find((w) => bare(last).endsWith(` ${fold(w.word)}`));
    if (hinted !== undefined) {
      const at = fold(last).lastIndexOf(fold(hinted.word));
      timeOfDayRaw = last.slice(at).trim();
      time = RESOLUTION[hinted.meaning];
      segments[segments.length - 1] = last.slice(0, at).trim();
    }
  }

  // INT/EXT as a part of its own, wherever the script puts it.
  const place = segments.filter((segment) => {
    const isInt = intWords.some((w) => fold(w) === bare(segment));
    const isExt = extWords.some((w) => fold(w) === bare(segment));
    int ||= isInt;
    ext ||= isExt;
    return !isInt && !isExt;
  });
  // Otherwise leading the first part: `INT. PLACE`, `INT./EXT. PLACE`.
  const first = place[0];
  if (!int && !ext && first !== undefined) {
    let rest = first;
    for (let turn = 0; turn < 2; turn += 1) {
      const afterInt: string | null = int ? null : longest(rest, intWords);
      const afterExt: string | null = ext || afterInt !== null ? null : longest(rest, extWords);
      if (afterInt === null && afterExt === null) break;
      int ||= afterInt !== null;
      ext ||= afterExt !== null;
      rest = stripLead(afterInt ?? afterExt ?? '');
    }
    if (rest === '') place.shift();
    else place[0] = rest;
  }

  return {
    parsed: {
      intExt: int && ext ? 'INT/EXT' : int ? 'INT' : ext ? 'EXT' : null,
      locationParts: place.map((s) => s.toUpperCase()),
      locationPartsRaw: place,
      timeOfDayRaw,
      time,
      omitted: parseHeading(text).omitted,
      storyDay: null,
    },
    marked: int || ext || timeOfDayRaw !== null,
  };
}

function longest(text: string, words: readonly string[]): string | null {
  const rests = words.map((w) => afterWord(text, w)).filter((r) => r !== null);
  return rests.length === 0 ? null : rests.reduce((a, b) => (b.length < a.length ? b : a));
}

/**
 * Does this line start a scene, written in this hinted style?
 *
 * // A scene heading is never spoken or quoted text, so it sits outside the
 * // dialogue block, and the line under a bare `SCENE 1` may be the heading it
 * // numbers.
 */
function matchStyle(ctx: RuleContext, style: HeadingHintStyle, hints: HeadingHints): BoundaryDecision | null {
  const text = collapseWhitespace(ctx.line.text.normalize('NFC'));
  if (text.length > MAX_HEADING_LENGTH) return null;

  let rest = text;
  let displayNumber: string | null = null;
  const number = (): boolean => {
    const taken = takeNumber(stripLead(rest), style.digitSystem);
    if (taken === null || opensTableRow(taken.rest, style.separators)) return false;
    ({ number: displayNumber, rest } = taken);
    return true;
  };
  if (style.numberPosition === 'before_keyword' && !number()) return null;
  if (style.keyword !== '') {
    const after = afterWord(stripLead(rest), style.keyword);
    if (after === null) return null;
    rest = after;
  }
  if (style.numberPosition === 'after_keyword' && !number()) return null;
  // A shooting script prints the scene number in both margins.
  if (style.numberPosition === 'before_keyword' && displayNumber !== null && rest.endsWith(` ${String(displayNumber)}`)) {
    rest = rest.slice(0, -String(displayNumber).length);
  }
  rest = stripLead(rest).trim();

  if (!outsideBodyTextBlock(ctx)) return null;
  const decision = (slug: string, parsed: ParsedHeading, headingLine?: number): BoundaryDecision => ({
    ruleId: 'slug.hinted.v1',
    match: { slug, displayNumber, confidence: HINTED_CONFIDENCE, ...(headingLine === undefined ? {} : { headingLine }) },
    parsed,
  });

  if (rest === '') {
    if (style.keyword === '' || !standsClear(ctx)) return null;
    const below = nextBodyLine(ctx);
    if (below === null) return null;
    const belowText = collapseWhitespace(below.text.normalize('NFC'));
    // Taken for a cue, the keyword line made the heading under it a speech.
    const mistyped = ctx.line.type === 'character' && below.type === 'dialogue';
    if ((mistyped || HEADING_TYPES.has(below.type)) && belowText.length <= MAX_HEADING_LENGTH
      && outsideBodyTextBlock({ ...ctx, line: below, index: below.index })) {
      const read = readHeading(belowText, style, hints);
      if (read.marked) return decision(belowText, read.parsed, ctx.lines.indexOf(below));
    }
    return decision(text, {
      intExt: null, locationParts: [], locationPartsRaw: [], timeOfDayRaw: null, time: null, omitted: false, storyDay: null,
    });
  }

  const read = readHeading(rest, style, hints);
  if (style.keyword === '') {
    // No keyword: only an INT/EXT or time word makes it a heading.
    if (!read.marked || !standsClear(ctx)) return null;
  } else if (!read.marked && (!standsClear(ctx) || /[.!?,;।…]$/u.test(rest))) {
    // The keyword opening a sentence of prose is not a heading.
    return null;
  }
  return decision(rest, read.parsed);
}

/**
 * Types a heading may have been given before it was known to be one. A short
 * line directly above its action reads as a character cue.
 */
const HEADING_TYPES: ReadonlySet<ClassifiedLine['type']> = new Set(['action', 'unknown', 'character', 'slugline']);

interface HintedStart { decision: BoundaryDecision; style: HeadingHintStyle }

function findStarts(lines: ClassifiedLine[], margins: MarginProfile | null, hints: HeadingHints): Map<number, HintedStart> {
  const starts = new Map<number, HintedStart>();
  const taken = new Set<number>();
  for (const [index, line] of lines.entries()) {
    if (taken.has(index) || !HEADING_TYPES.has(line.type) || matchNonSplitter(line.text) !== null) continue;
    const ctx: RuleContext = { line, index, lines, margins, textCounts: new Map() };
    for (const style of hints.headingStyles) {
      const decision = matchStyle(ctx, style, hints);
      if (decision === null) continue;
      starts.set(index, { decision, style });
      if (decision.match.headingLine !== undefined) taken.add(decision.match.headingLine);
      break;
    }
  }
  return starts;
}

/**
 * Mark every hinted heading in freshly classified lines. The counterpart of
 * promoteSluglines. Empty, and nothing touched, when no line matches.
 */
export function promoteHintedHeadings(
  lines: ClassifiedLine[], margins: MarginProfile | null, hints: HeadingHints,
): Map<number, BoundaryDecision> {
  const boundaries = new Map<number, BoundaryDecision>();
  for (const [index, { decision }] of findStarts(lines, margins, hints)) {
    const at = decision.match.headingLine;
    for (const heading of at === undefined ? [index] : [index, at]) {
      const line = lines[heading];
      if (line === undefined) continue;
      // Read as a cue, it made the text beneath it a speech. It is action.
      if (line.type === 'character') {
        for (let i = heading + 1; i < lines.length; i += 1) {
          const next = lines[i];
          if (next === undefined || next.blankBefore > 0) break;
          if (next.type === 'dialogue' || next.type === 'parenthetical') next.type = 'action';
        }
      }
      line.type = heading === index ? 'slugline' : 'action';
      line.confidence = HINTED_CONFIDENCE;
      line.reason = `${line.reason} + promoted:${decision.ruleId}`;
    }
    boundaries.set(index, decision);
  }
  return boundaries;
}

// ── what a proposer is shown ────────────────────────────────────────────────

const isBody = (line: ClassifiedLine): boolean => line.type !== 'page_furniture' && line.type !== 'title_page';

/** `count` items spread evenly over `items`, first and last included. */
function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const picked = new Set(Array.from({ length: count }, (_, k) => Math.round((k * (items.length - 1)) / Math.max(1, count - 1))));
  return items.filter((_, i) => picked.has(i));
}

const toHintLine = (line: ClassifiedLine, id: number): HintLine =>
  ({ id, text: collapseWhitespace(line.text.normalize('NFC')).slice(0, MAX_HEADING_LENGTH) });

/** The opening of the script: 5 pages of body, or 250 lines when it has no pages. */
export function openingLines(result: ParseResult): HintLine[] {
  const body = result.lines.map((line, id) => ({ line, id })).filter(({ line }) => isBody(line));
  const lastPage = (body[0]?.line.page ?? 1) + 4;
  const chosen = result.pageCount > 1 ? body.filter(({ line }) => line.page <= lastPage) : body.slice(0, 250);
  return chosen.map(({ line, id }) => toHintLine(line, id));
}

/** Lines printed the way a heading is: short, clear of the line above, unpunctuated, outside the dialogue column. */
function couldBeHeadings(result: ParseResult): HintLine[] {
  const { lines } = result;
  return lines.flatMap((line, index) => {
    if (!isBody(line)) return [];
    const ctx: RuleContext = { line, index, lines, margins: result.profile.margins, textCounts: new Map() };
    const candidate = toHintLine(line, index);
    if (candidate.text.length < 2 || candidate.text.length > 90) return [];
    return /[.!?,;।…]$/u.test(candidate.text) || !standsClear(ctx) || !outsideBodyTextBlock(ctx) ? [] : [candidate];
  });
}

/**
 * Up to `max` lines from the WHOLE document that could be headings: short, a
 * blank line above, no closing punctuation, outside the dialogue column.
 * Repeated shapes come first, a dozen of each at most, spread start to end.
 */
export function headingCandidates(result: ParseResult, max = 150): HintLine[] {
  const groups = new Map<string, HintLine[]>();
  for (const candidate of couldBeHeadings(result)) {
    const words = fold(candidate.text).replace(/\p{Nd}+/gu, '#').split(' ');
    // The first word that is not a number: `1. KEY`, `KEY 1` and `KEY` differ.
    const shape = words.slice(0, words[0]?.includes('#') === true || words[1]?.includes('#') === true ? 2 : 1).join(' ');
    groups.set(shape, [...(groups.get(shape) ?? []), candidate]);
  }
  const repeated = [...groups.values()].filter((g) => g.length > 1).flatMap((g) => spread(g, 12));
  const once = [...groups.values()].filter((g) => g.length === 1).flat();
  const byPlace = (a: HintLine, b: HintLine): number => a.id - b.id;
  const kept = spread(repeated.sort(byPlace), max);
  return [...kept, ...spread(once.sort(byPlace), max - kept.length)].sort(byPlace);
}

/** What divides a heading before anybody has said what this script uses. */
const ANY_SEPARATOR = ['.', ',', ':', '|', '/', '\u0964'];
const MAX_PARTS = 80;
/** `12. PLACE` or `SCENE 12`. */
const NUMBERED_LINE = /^(?:[^\s\p{Nd}]+\s+)?(\p{Nd}{1,4})(?!\p{Nd})/u;

/**
 * The parts of lines that may be headings, exactly as the script prints them,
 * those most likely to be a time of day first. A proposal names one by its
 * place in this list and never writes it: a word it had respelled would match
 * no heading.
 *
 * // A heading ends in its time of day, and says it with the same few words
 * // over and over; its places are many. A time used once still shares its line
 * // with words that every heading uses (INT, EXT).
 */
export function headingParts(result: ParseResult): string[] {
  const { lines } = result;
  const parts = new Map<string, { text: string; heading: number; last: number; seen: number }>();
  const divided = lines.flatMap((line, index) => {
    if (!isBody(line)) return [];
    const ctx: RuleContext = { line, index, lines, margins: result.profile.margins, textCounts: new Map() };
    const text = collapseWhitespace(line.text.normalize('NFC'));
    if (text.length > MAX_HEADING_LENGTH || !outsideBodyTextBlock(ctx)) return [];
    const segments = segmentsOf(text, ANY_SEPARATOR);
    const numbered = NUMBERED_LINE.test(text);
    // No separator typed: the time is the last word.
    if (segments.length < 2 && !numbered) return [];
    const from = segments.length < 2 ? text.split(' ').slice(2).slice(-1) : segments;
    const keys = from.flatMap((segment, i) => {
      const word = cleanWord(segment.replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+$/u, ''));
      if (word === null || word.split(' ').length > 4) return [];
      const key = bare(segment);
      const part = parts.get(key) ?? { text: word, heading: 0, last: 0, seen: 0 };
      parts.set(key, { ...part, last: part.last + (i === from.length - 1 ? 1 : 0), seen: part.seen + 1 });
      return [key];
    });
    return [{ keys, numbered }];
  });
  for (const { keys, numbered } of divided) {
    const common = keys.filter((key) => (parts.get(key)?.seen ?? 0) >= MIN_MAIN_STYLE_MATCHES);
    for (const key of keys) {
      const part = parts.get(key);
      if (part !== undefined) part.heading = Math.max(part.heading, (numbered ? 2 : 0) + (common.some((other) => other !== key) ? 1 : 0));
    }
  }
  return [...parts.values()]
    .sort((a, b) => b.heading - a.heading || b.last - a.last || b.seen - a.seen)
    .slice(0, MAX_PARTS).map((p) => p.text);
}

/** The scenes that carry a printed number, by the line they start on and its value. */
const numberedScenes = (result: ParseResult): { at: number; n: number }[] =>
  result.scenes.flatMap((s) => (s.displayNumber === null ? [] : [{ at: s.lineStart, n: numberValue(s.displayNumber) }]));

/**
 * Heading-shaped lines that carry a number the hinted split skipped, where it
 * skipped it: evidence that the script writes headings one more way. Empty when
 * there are too few to be a style.
 *
 * // Scene numbers run upward without holes, and start again at 1 with a new
 * // episode: after 32 and before 3 come 33 onwards, and 1 and 2.
 */
export function missedHeadings(result: ParseResult, max = 150): HintLine[] {
  const numbered = numberedScenes(result);
  if (numbered.length === 0) return [];
  const missed = couldBeHeadings(result).filter(({ id, text }) => {
    const printed = NUMBERED_LINE.exec(text)?.[1];
    if (printed === undefined || numbered.some(({ at }) => at === id)) return false;
    const n = numberValue(printed);
    const before = numbered.filter(({ at }) => at < id).at(-1)?.n ?? 0;
    const after = numbered.find(({ at }) => at > id)?.n ?? Infinity;
    return before < after ? n > before && n < after : n > before || n < after;
  });
  return missed.length < MIN_MAIN_STYLE_MATCHES ? [] : spread(missed, max);
}

/** A jump longer than this is a number misread, not a run of scenes left out. */
const MAX_GAP = 50;

/**
 * The scene numbers a hinted split left out, once `missedHeadings` shows that
 * it did: those of the lines it names, and any other hole in the numbers found.
 * In document order, with the page where the line that carries it is known.
 */
export function skippedSceneNumbers(result: ParseResult): { number: number; page: number | null }[] {
  const missed = missedHeadings(result, Infinity);
  if (missed.length === 0) return [];
  const numbered = numberedScenes(result);
  // Per stretch between two numbered scenes: a second episode has a scene 5 of its own.
  const skipped = new Map<string, { stretch: number; number: number; page: number | null }>();
  for (const [stretch, { n }] of numbered.entries()) {
    const next = numbered[stretch + 1]?.n ?? 0;
    for (let number = n + 1; number < next && next - n <= MAX_GAP; number += 1) {
      skipped.set(`${stretch}:${number}`, { stretch, number, page: null });
    }
  }
  for (const { id, text } of missed) {
    const number = numberValue(NUMBERED_LINE.exec(text)?.[1] ?? '');
    const stretch = numbered.filter(({ at }) => at < id).length - 1;
    const known = skipped.get(`${stretch}:${number}`);
    if (known === undefined || known.page === null) {
      skipped.set(`${stretch}:${number}`, { stretch, number, page: result.lines[id]?.page ?? null });
    }
  }
  return [...skipped.values()].sort((a, b) => a.stretch - b.stretch || a.number - b.number)
    .map(({ number, page }) => ({ number, page }));
}

/** Two checked hints about one script as one. The times of day are the first's. */
export function mergeHeadingHints(first: HeadingHints, second: HeadingHints): HeadingHints {
  return {
    ...first,
    headingStyles: [...first.headingStyles, ...second.headingStyles].slice(0, MAX_STYLES),
    intWords: [...new Set([...first.intWords, ...second.intWords])].slice(0, MAX_WORDS),
    extWords: [...new Set([...first.extWords, ...second.extWords])].slice(0, MAX_WORDS),
  };
}

// ── deciding whether to believe a proposal ──────────────────────────────────

/**
 * A proposal checked against the document it is about. A style survives when a
 * line it CITES really is written that way, and when the document repeats it.
 * A time of day is a place in `headingParts` and a meaning: its spelling is
 * read from the document, and one the proposal wrote itself is ignored. With
 * `knownTimes` the times are already settled, and the proposal's are not read.
 */
export function hintsFromProposal(
  proposal: unknown, result: ParseResult, knownTimes?: HeadingHints['timeOfDayWords'],
): HeadingHints | null {
  if (!isRecord(proposal)) return null;
  const parts = headingParts(result);
  const words = readHeadingHints({
    ...proposal,
    timeOfDayWords: knownTimes ?? listOf(proposal['timeOfDayWords'], MAX_PARTS).flatMap((entry) => {
      const id = isRecord(entry) ? entry['wordId'] : null;
      const word = typeof id === 'number' ? parts[id] : undefined;
      return isRecord(entry) && word !== undefined ? [{ word, meaning: entry['meaning'] }] : [];
    }),
  });
  if (words === null) return null;
  const margins = result.profile.margins;
  // `5. INT. PLACE`: a word that says interior or exterior is not the heading's keyword, and taken
  // for one it is lost as what it says. Corrected in a PDF whose text was repaired; others are read as answered.
  const repaired = result.warnings.some((w) => w.code === 'garbled_text_repaired');
  const sides = new Set([...words.intWords, ...words.extWords, ...INT_WORDS, ...EXT_WORDS].map(fold));
  const headingStyles = listOf(proposal['headingStyles'], MAX_STYLES).flatMap((raw) => {
    const answered = styleOf(raw);
    const style = answered !== null && repaired && sides.has(fold(answered.keyword)) ? { ...answered, keyword: '' } : answered;
    const cited = isRecord(raw) ? new Set(listOf(raw['exampleLineIds'], 20)) : new Set();
    if (style === null) return [];
    const starts = findStarts(result.lines, margins, { ...words, headingStyles: [style] });
    return [...starts].some(([index, s]) => cited.has(index) || cited.has(s.decision.match.headingLine)) ? [style] : [];
  });
  if (headingStyles.length === 0) return null;

  const counts = new Map<HeadingHintStyle, number>();
  for (const { style } of findStarts(result.lines, margins, { ...words, headingStyles }).values()) {
    counts.set(style, (counts.get(style) ?? 0) + 1);
  }
  if (Math.max(0, ...counts.values()) < MIN_MAIN_STYLE_MATCHES) return null;
  return { ...words, headingStyles: headingStyles.filter((s) => (counts.get(s) ?? 0) >= MIN_STYLE_MATCHES) };
}

/** The value of a scene number's leading digits, in any decimal script. */
function numberValue(displayNumber: string): number {
  let value = 0;
  for (const ch of displayNumber) {
    if (!/\p{Nd}/u.test(ch)) break;
    const code = ch.codePointAt(0) ?? 0;
    // A decimal block starts at xxx0 or xxx6.
    const low = code & 15;
    const startsAtZero = /\p{Nd}/u.test(String.fromCodePoint(code - low));
    value = value * 10 + (startsAtZero ? low : low - 6);
  }
  return value;
}

/** Scenes a heading rule found, leaving out the whole-document stand-in. */
const realScenes = (result: ParseResult): ParseResult['scenes'] =>
  result.scenes.filter((s) => s.boundaryRuleId !== 'fallback.whole-document');

/**
 * Is the hinted split CLEARLY better than the parser's own? All must hold;
 * anything doubtful keeps the parser's result.
 */
export function isClearlyBetterSplit(current: ParseResult, hinted: ParseResult): boolean {
  const before = realScenes(current);
  const after = hinted.scenes.filter((s) => s.boundaryRuleId === 'slug.hinted.v1');
  if (after.length < 3 || after.length !== hinted.scenes.length) return false;

  // More scenes than before, without losing the headings already found. In a PDF
  // whose text was repaired, any scene more is one: the parser's own reading of
  // it was already held to the scenes of the garbled text (parse.ts).
  if (before.length > 0) {
    const repaired = current.warnings.some((w) => w.code === 'garbled_text_repaired');
    if (repaired ? after.length <= before.length
      : after.length < before.length * 1.5 || after.length < before.length + 2) return false;
    // By where it is printed: a hinted parse may keep a line the first one dropped,
    // and every index after it moves. By index where a format records no position.
    const printed = (result: ParseResult, s: ParseResult['scenes'][number]): string => {
      const line = result.lines[s.lineStart];
      return line === undefined || line.y === 0 ? String(s.lineStart) : JSON.stringify([line.page, line.y, line.text]);
    };
    const starts = new Set(after.map((s) => printed(hinted, s)));
    if (before.filter((s) => starts.has(printed(current, s))).length < before.length * 0.9) return false;
  }

  // Printed scene numbers run upward.
  const numbers = after.flatMap((s) => (s.displayNumber === null ? [] : [numberValue(s.displayNumber)]));
  const rises = numbers.filter((n, i) => i > 0 && n >= (numbers[i - 1] ?? 0)).length;
  if (numbers.length > 1 && rises < (numbers.length - 1) * 0.8) return false;

  // Scenes the size of scenes.
  const sizes = after.map((s) => (s.body === '' ? 0 : s.body.split('\n').length)).sort((a, b) => a - b);
  const body = hinted.lines.map((line, index) => ({ line, index })).filter(({ line }) => isBody(line));
  const unread = body.filter(({ index }) => index < (after[0]?.lineStart ?? 0)).length;
  return (sizes.at(-1) ?? 0) <= body.length * 0.6
    && (sizes[Math.floor(sizes.length / 2)] ?? 0) >= 2
    && sizes.filter((n) => n === 0).length <= sizes.length * 0.2
    && unread <= body.length * 0.2;
}
