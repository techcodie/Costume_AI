import { collapseWhitespace, normalizeDashes } from './text-utils.js';

/** How a relative time marker resolves. See Scene.timeOfDay. */
export type TimeResolution =
  | { kind: 'absolute'; value: string }
  | { kind: 'inherit' }
  | { kind: 'unresolvable' };

/**
 * Markers meaning "the same time as the scene before".
 * Definitional, so inheriting is a rule rather than a guess.
 */
const INHERITING = new Set([
  'CONTINUOUS',
  'CONTINUOUS ACTION',
  'SAME',
  'SAME TIME',
  'MOMENTS LATER',
  'A MOMENT LATER',
]);

/**
 * Bare LATER only. It can cross a time boundary — an afternoon scene followed
 * by LATER may well be night — so inheriting would be a guess dressed as a
 * rule.
 */
const UNRESOLVABLE = new Set(['LATER']);

/** Markers carrying their own answer; no inheritance involved. */
const SELF_RESOLVING: Record<string, string> = {
  'THAT NIGHT': 'NIGHT',
  'THAT MORNING': 'MORNING',
  'THAT EVENING': 'EVENING',
  'THAT AFTERNOON': 'AFTERNOON',
  'THE NEXT MORNING': 'MORNING',
  'THE NEXT DAY': 'DAY',
  'THE NEXT NIGHT': 'NIGHT',
  'NEXT MORNING': 'MORNING',
  'NEXT DAY': 'DAY',
  'LATER THAT NIGHT': 'NIGHT',
  'LATER THAT DAY': 'DAY',
};

/** Plain times of day. */
const ABSOLUTE = new Set([
  'DAY',
  'NIGHT',
  'DAWN',
  'DUSK',
  'MORNING',
  'AFTERNOON',
  'EVENING',
  'MIDNIGHT',
  'NOON',
  'SUNRISE',
  'SUNSET',
  'MAGIC HOUR',
  'PRE-DAWN',
]);

/**
 * Is this heading segment a time of day at all?
 *
 * Trailing qualifiers in brackets are ignored for the test but kept in the
 * raw value: `DAY (FLASHBACK)` is a DAY scene, and losing the qualifier loses
 * the only signal that the scene is period.
 */
function classifyTime(segment: string): TimeResolution | null {
  const bare = collapseWhitespace(segment.replace(/\([^)]*\)/g, '')).toUpperCase();
  if (!bare) return null;
  if (ABSOLUTE.has(bare)) return { kind: 'absolute', value: bare };
  const self = SELF_RESOLVING[bare];
  if (self !== undefined) return { kind: 'absolute', value: self };
  if (INHERITING.has(bare)) return { kind: 'inherit' };
  if (UNRESOLVABLE.has(bare)) return { kind: 'unresolvable' };
  return null;
}

export interface ParsedHeading {
  intExt: 'INT' | 'EXT' | 'INT/EXT' | 'EST' | null;
  /** Normalized, uppercased. Scene.locationParts / location come from these. */
  locationParts: string[];
  /** Exactly as printed. Scene.locationRaw comes from this. */
  locationPartsRaw: string[];
  timeOfDayRaw: string | null;
  time: TimeResolution | null;
  omitted: boolean;
}

/**
 * A titled montage header names its montage, and the keyword is NOT the
 * location. `MONTAGE - THE LONG WINTER` is a scene at THE LONG WINTER, not a
 * scene at MONTAGE with a sublocation. Splitting it like an ordinary
 * dash-separated heading puts the keyword in the location column of the
 * breakdown, which is where a location the crew has to travel to is listed.
 */
const RE_MONTAGE_HEAD = /^(MONTAGE|SERIES OF SHOTS)\b\s*[-:]\s*/i;

/**
 * Interior/exterior spellings, longest first.
 *
 * `EXT./INT.` normalizes to INT/EXT even though the source order is reversed:
 * Scene.intExt has no EXT/INT member, and preserving source order here would
 * emit a value no consumer can handle.
 */
const INT_EXT_PATTERNS: [RegExp, ParsedHeading['intExt']][] = [
  [/^INT\.?\s*\/\s*EXT\.?/i, 'INT/EXT'],
  [/^EXT\.?\s*\/\s*INT\.?/i, 'INT/EXT'],
  [/^I\.?\s*\/\s*E\.?/i, 'INT/EXT'],
  [/^INT\.?(?=\s|$)/i, 'INT'],
  [/^EXT\.?(?=\s|$)/i, 'EXT'],
  [/^EST\.?(?=\s|$)/i, 'EST'],
];

/**
 * Split a scene heading into its parts.
 *
 * Segments are separated by ' - ' WITH surrounding spaces. Splitting on a bare
 * hyphen shreds hyphenated proper nouns: `NIZAMUDDIN-BASTI CLINIC` becomes two
 * locations that do not exist.
 */
export function parseHeading(slug: string): ParsedHeading {
  const collapsed = collapseWhitespace(slug);

  if (/^OMITTED$/i.test(collapsed)) {
    return {
      intExt: null,
      locationParts: [],
      locationPartsRaw: [],
      timeOfDayRaw: null,
      time: null,
      omitted: true,
    };
  }

  let rest = collapsed;
  let intExt: ParsedHeading['intExt'] = null;

  const montage = RE_MONTAGE_HEAD.exec(rest);
  if (montage) rest = rest.slice(montage[0].length).trim();

  for (const [pattern, value] of INT_EXT_PATTERNS) {
    const match = pattern.exec(rest);
    if (match) {
      intExt = value;
      rest = rest.slice(match[0].length).trim();
      break;
    }
  }

  const segments = normalizeDashes(rest)
    .split(' - ')
    .map((s) => s.trim())
    .filter((s) => s !== '');

  // The time of day is the LAST segment, and only if it looks like one. A
  // heading with no time keeps every segment as location.
  let timeOfDayRaw: string | null = null;
  let time: TimeResolution | null = null;
  if (segments.length > 0) {
    const last = segments[segments.length - 1] ?? '';
    const classified = classifyTime(last);
    if (classified !== null) {
      time = classified;
      timeOfDayRaw = last;
      segments.pop();
    }
  }

  return {
    intExt,
    // location and subLocation are NORMALIZED per their type docs; slug and
    // locationRaw keep what was printed. A title-case draft must not have its
    // heading shouted back, and must still group with the same location
    // written in caps elsewhere in the script.
    locationParts: segments.map((seg) => seg.toUpperCase()),
    locationPartsRaw: segments,
    timeOfDayRaw,
    time,
    omitted: false,
  };
}
