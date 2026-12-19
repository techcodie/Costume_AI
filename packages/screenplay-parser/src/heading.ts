import { collapseWhitespace, DASH_CHARS, normalizeDashes } from './text-utils.js';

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
  // A qualified time of day is the plain one, early or late: `- LATE NIGHT`
  // is a NIGHT scene. The printed words stay in timeOfDayRaw; resolving to
  // the plain time is what lets story days and night work read it as night.
  // Unlisted, LATE NIGHT was filed as a sub-location (stress script, 11 Dec).
  'LATE NIGHT': 'NIGHT',
  'EARLY MORNING': 'MORNING',
  'LATE AFTERNOON': 'AFTERNOON',
  'EARLY EVENING': 'EVENING',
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
  /**
   * The story day the heading PRINTS (`DAY 3 <location>` gives 3), or null.
   * A day count stated by the page, never a time of day — see RE_STORY_DAY_HEAD.
   */
  storyDay: number | null;
}

/**
 * A titled montage header names its montage, and the keyword is NOT the
 * location. `MONTAGE - THE LONG WINTER` is a scene at THE LONG WINTER, not a
 * scene at MONTAGE with a sublocation. Splitting it like an ordinary
 * dash-separated heading puts the keyword in the location column of the
 * breakdown, which is where a location the crew has to travel to is listed.
 */
//
// Any dash: a slug keeps the dash that was printed (`MONTAGE – THE LONG
// WINTER`), and the keyword is no more the location after an en dash than
// after a hyphen.
const RE_MONTAGE_HEAD = new RegExp(String.raw`^(MONTAGE|SERIES OF SHOTS)\b\s*[\-${DASH_CHARS}:]\s*`, 'i');

/**
 * A story-day label LEADING the place: `DAY 3 <location>`, `DAY 3 - <location>`.
 *
 * Some series scripts print the story day in every heading, between the scene
 * number and the place. It is a day COUNT, not a time of day — the numbers run
 * up through an episode (1, 4, 9 …), so it never sets `timeOfDay`. Only the
 * leading position, and only with a number and more words after it: a time
 * of day ends a heading, and a place never begins with "DAY <n>". The slug
 * keeps the label, as it keeps everything printed, so scene identity (which
 * hashes the slug) does not move.
 */
const RE_STORY_DAY_HEAD = /^DAY\s+\d{1,4}(?:\s*[-–—:·,.]\s*|\s+)(?=\S)/i;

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
 * ── THE SEPARATOR IS A DASH WITH WHITESPACE ON AT LEAST ONE SIDE ──
 *
 * It required whitespace on BOTH sides, and the reason was sound: splitting on
 * a bare hyphen shreds hyphenated proper nouns, and `NIZAMUDDIN-BASTI CLINIC`
 * becomes two locations that do not exist.
 *
 * What both-sides did not handle is a writer who omits one space. On a real
 * script:
 *
 *     ... - LATER     9 scenes    time marker lifted out, location clean
 *     ... -LATER      2 scenes    the marker stayed INSIDE the location
 *
 * **The same marker, written two ways, parsed two ways — and the nine spaced
 * cases specify which is right.** No convention had to be guessed at; the
 * parser's own behaviour on the majority is the specification. The cost was a
 * location string carrying a continuity marker, an inflated premises count, and
 * a missing `timeOfDayRaw`, none of which announced itself.
 *
 * ONE SIDE IS ENOUGH, AND THE HYPHENATED NOUN IS STILL SAFE, because the case
 * that motivated the original rule has whitespace on NEITHER side:
 *
 *     NIZAMUDDIN-BASTI CLINIC     no space either side  -> not split
 *     RESTAURANT -LATER           space before          -> split
 *     RESTAURANT- LATER           space after           -> split
 *     RESTAURANT - LATER          space both            -> split
 *
 * The remaining exposure is a hyphenated proper noun typed with a space on
 * exactly one side. That is a typo rather than a convention, and it now
 * produces a visible extra segment instead of a silently swallowed time marker
 * — the failure moved from invisible to obvious, which is the direction to
 * move it in.
 *
 * SCENE IDENTITY IS UNAFFECTED, and this was checked before the rule changed.
 * `fingerprint` and `slugFingerprint` hash `normalizeName(slug)`, which
 * replaces every non-alphanumeric character with a space — so the hyphen and
 * its spacing are erased before hashing and both spellings already hash
 * identically. Segmentation is downstream of identity. No merge, add, approve
 * or tag anchor moves.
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
      storyDay: null,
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

  // A printed STORY-DAY label in front of the place is not part of the place:
  // `SCENE 12  DAY 3  <location>`. Left in, one location becomes a different
  // location on every story day of the script.
  const storyDayLabel = RE_STORY_DAY_HEAD.exec(rest);
  if (storyDayLabel) rest = rest.slice(storyDayLabel[0].length).trim();
  const storyDay = storyDayLabel ? Number(/\d+/.exec(storyDayLabel[0])?.[0] ?? '') : null;

  const segments = normalizeDashes(rest)
    // A dash with whitespace on at least one side. `A-B` keeps its hyphen.
    .split(/\s+-\s*|\s*-\s+/)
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
    storyDay: storyDay !== null && Number.isFinite(storyDay) ? storyDay : null,
  };
}
