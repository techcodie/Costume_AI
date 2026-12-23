import type { BoundaryRuleId } from './rules/registry.js';
import type { HeadingHints } from './heading-hints.js';

/**
 * Domain types for the deterministic screenplay parser.
 *
 * The pipeline runs in four stages and each stage has its own vocabulary here:
 *
 *   1. Extraction       raw bytes            -> PositionedLine[] + normalizedText
 *   2. Layout analysis  PositionedLine[]     -> MarginProfile + ClassifiedLine[]
 *   3. Format profiling ClassifiedLine[]     -> ParseProfile
 *   4. Scene assembly   ClassifiedLine[]     -> Scene[] -> ParseResult
 *
 * Every stage is deterministic. No stage may call a model.
 */

// ---------------------------------------------------------------------------
// Stage 1: extraction produces positioned lines
// ---------------------------------------------------------------------------

/**
 * The container format the script arrived in.
 *
 * `fdx` and `fountain` are *semantic* formats: they already name their own
 * elements, so extraction fills {@link PositionedLine.declaredType} and layout
 * analysis mostly gets to agree with them. `pdf` and `text` are *visual*
 * formats where element type must be inferred from geometry.
 */
export type SourceFormat = 'fdx' | 'fountain' | 'pdf' | 'text';

/**
 * One physical line of the document, with whatever positional information the
 * source format was able to give us.
 *
 * A "line" is a single rendered text run at one baseline — not a paragraph and
 * not a wrapped logical sentence. A three-line block of action is three
 * PositionedLines.
 */
export interface PositionedLine {
  /** 0-based position in document order across the whole file. */
  index: number;

  /** 1-based page number. Always `1` for formats that have no pagination. */
  page: number;

  /**
   * Baseline distance from the top of the page, in points (1/72 inch).
   * `0` when the format carries no vertical geometry.
   */
  y: number;

  /**
   * LEFT EDGE of the text run, in points from the left edge of the page.
   * `null` when the format has no geometry at all (fdx/fountain/text).
   *
   * This is the single most important signal in the whole parser. Screenplay
   * format is defined by tab stops, not by content: action sits at 1.5",
   * dialogue at 2.5", character cues at ~3.7", parentheticals at ~3.1".
   * Content heuristics ("is it all caps?") are tie-breakers on top of x —
   * never a replacement for it.
   */
  x: number | null;

  /**
   * RIGHT EDGE of the text run, in points from the left edge of the page.
   * `null` under the same conditions as {@link x}.
   *
   * Needed because transitions are flush-right, not flush-left: `CUT TO:` and
   * `SMASH CUT TO:` share a right edge but start at different left edges, so
   * they never cluster into one left-margin bucket. Right-aligned elements are
   * the only ones where this is the primary signal, but having it costs
   * nothing and rules out a whole class of near-miss.
   */
  xEnd: number | null;

  /** Line text with leading and trailing whitespace removed. */
  text: string;

  /**
   * The original line, leading whitespace preserved. For `text` sources this
   * is the only margin signal available, so it must survive extraction intact.
   */
  rawText: string;

  /** Point size of the run, or `null` if the format does not report it. */
  fontSize: number | null;

  isBold: boolean;

  /**
   * True when the line contains at least one CASED letter and no lowercase
   * letter.
   *
   * "Cased" is load-bearing. The obvious definition — no lowercase letters and
   * at least one letter — is satisfied by every line of a caseless script,
   * because Devanagari, Arabic, Hebrew, Thai, Han and Kana have no lowercase
   * to be absent. Under that definition every line of a Hindi screenplay
   * reads as all-caps, and the signal that normally separates a character cue
   * from a paragraph of action inverts into noise on exactly the scripts we
   * most need to get right.
   *
   * A line of pure digits or punctuation is also NOT all-caps here, which
   * keeps page numbers out of the character-cue candidate pool.
   *
   * See {@link isCaseless} for the other half of the pair.
   */
  isAllCaps: boolean;

  /**
   * True when the line contains letters but none of them are cased — a line
   * written entirely in a caseless script.
   *
   * When this is set, the classifier MUST NOT use case as a signal in either
   * direction: `isAllCaps` is false and that means nothing at all, not
   * "therefore lowercase, therefore body text". Fall back to margin
   * ({@link x}), {@link blankBefore}, and position within the document.
   *
   * A meaningful share of caseless lines should raise `non_latin_script`, so
   * that a low-confidence classification on a Hindi or Urdu script is visible
   * rather than silent.
   */
  isCaseless: boolean;

  /** Number of blank lines immediately above this line. */
  blankBefore: number;

  /**
   * True when this line was printed on the SAME ROW as the line before it: the
   * right-hand column of a dual-dialogue row in a plain-text export, cut from
   * its left-hand partner at the gutter (see `findDualBlocks` in
   * extract/text.ts). A row is one printed line however many columns it holds,
   * so anything that counts printed lines — a scene's length in eighths, a
   * line's position down its page — counts it once.
   *
   * Absent everywhere else. A PDF needs no flag: both halves of a row carry the
   * same baseline `y`, which is what its measurements read.
   */
  sameRowAsPrevious?: boolean;

  /**
   * True when this line carries a revision mark — the asterisk printed in the
   * margin of a revised shooting script page to flag changed lines.
   *
   * The mark itself is stripped from {@link text}; only this flag survives.
   * These marks are the production's own diff and are more authoritative than
   * anything we compute, so they must never be discarded as page furniture.
   */
  revisionMark: boolean;

  /**
   * Element type asserted by the source format itself. Set by fdx (which has
   * explicit `<Paragraph Type="...">`) and fountain (which has forcing
   * characters and unambiguous patterns). `null` for pdf/text, where nothing
   * is declared and everything must be inferred.
   *
   * A declared type is strong evidence, not gospel: writers mislabel elements
   * in Final Draft constantly. Layout analysis may override it, but must say
   * so in {@link ClassifiedLine.reason}.
   */
  declaredType: ElementType | null;
}

// ---------------------------------------------------------------------------
// Stage 2: layout analysis assigns an element type
// ---------------------------------------------------------------------------

/**
 * The role a line plays in the screenplay.
 *
 * `page_furniture` covers anything printed by the page rather than written by
 * the author: running headers, footers, page numbers, `CONTINUED:`, `(MORE)`,
 * revision slugs. It is never part of a scene body.
 *
 * `super` is TEXT THAT APPEARS ON SCREEN AND IS NOT SPOKEN — a superimposed
 * date, a location card, a chyron, a subtitle, a sign or a name plate read in
 * shot. It exists because these are set at the character margin in all caps,
 * making them typographically indistinguishable from a character cue, and
 * calling one a character puts a person who does not exist on a costume
 * breakdown. See `demoteCuesWithoutSpeech` in layout/classify.ts for the rule
 * that separates them, which is structural rather than a vocabulary of words —
 * and `demoteOnScreenTextCues` beside it for the one shape structure cannot
 * see: a keyword such as SUPER typed as a cue with the card's words beneath it
 * as though spoken. There the keyword itself is the signal, and the card text
 * is `super` too.
 *
 * Note there are no `dual_left` / `dual_right` members. Column position is
 * orthogonal to element role — a dual-dialogue column contains a character
 * cue *and* a parenthetical *and* dialogue — so it lives on
 * {@link ClassifiedLine.column} instead.
 */
export type ElementType =
  | 'slugline'
  | 'action'
  | 'character'
  | 'super'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'
  | 'shot'
  | 'page_furniture'
  | 'title_page'
  | 'unknown';

/**
 * Which column of a dual-dialogue block a line sits in.
 * `null` for the overwhelming majority of lines, which are single-column.
 */
export type DualColumn = 'left' | 'right';

/** A {@link PositionedLine} after layout analysis has assigned it a role. */
export type ClassifiedLine = PositionedLine & {
  type: ElementType;

  /**
   * Column position within a dual-dialogue block, or `null` when the line is
   * ordinary single-column content. Orthogonal to {@link type}: a line can be
   * `type: 'character'` with `column: 'left'`.
   */
  column: DualColumn | null;

  /**
   * Identifier shared by every line of one dual-dialogue block, pairing the
   * left column with the right. `null` outside dual dialogue.
   *
   * Without this, two simultaneous speakers are just two unattributed stacks
   * of lines and we cannot tell which pairs with which.
   */
  dualGroupId: string | null;

  /**
   * True when this line resumes something interrupted by a page break —
   * typically a `CHARACTER (CONT'D)` cue following a `(MORE)` at the foot of
   * the previous page.
   *
   * A continuation cue is NOT a new speaking instance. Counting it as one
   * inflates {@link SceneCharacter.lineCount} and splits a single speech in
   * two.
   */
  isContinuation: boolean;

  /**
   * 0..1. How much the classifier trusts this assignment. Low-confidence
   * lines are what the "wrong format?" UI control surfaces to the user.
   */
  confidence: number;

  /**
   * Human-readable audit trail for the decision, e.g.
   * `"margin:action + allcaps + rule:slug.intext.v1"`.
   *
   * Not decorative. When a costume director reports a missing scene this is
   * the field that tells us which rule fired and why.
   */
  reason: string;
};

/**
 * Derived tab stops for one document, recovered by clustering the observed
 * left edges of every line.
 *
 * We never hardcode the "standard" margins. Scripts come out of Final Draft,
 * Celtx, Word templates, and Indian production-house templates that are all
 * subtly different; what matters is the internally consistent set of columns
 * *this* document actually uses.
 */
export interface MarginProfile {
  /** Page width in points, used to normalize margins across page sizes. */
  pageWidth: number;

  /**
   * The observed left-edge clusters, most populated first. `label` is the
   * element type the bucket was resolved to, or `'mixed'` when the bucket
   * could not be attributed to a single role.
   */
  /**
   * Every detected peak, with the role it took OR the reason it took none.
   *
   * `reason` is non-null whenever `label` is 'mixed' and the peak is
   * significant. That is an INVARIANT, asserted in analyzeMargins — a peak the
   * histogram found and then silently discarded is a measurement thrown away,
   * and it has cost two documents: an orphan-wrap column that took the action
   * role it should not have, and a heading column that took no role at all.
   */
  buckets: {
    x: number;
    count: number;
    label: ElementType | 'mixed' | 'heading';
    /** Share of measured lines, so significance is legible without arithmetic. */
    share: number;
    /** Why no role. Null when the peak has one. */
    reason: string | null;
  }[];

  /** Derived left margin for action, in points. `null` if not recoverable. */
  action: number | null;
  /**
   * A heading column LEFT of the action margin, when one exists.
   *
   * The standard locked-shooting-script layout, in the shape where the exporter
   * flattens the scene number and the heading into one run beginning at the
   * number's position. Null for the overwhelming majority of documents.
   */
  heading: number | null;
  character: number | null;
  dialogue: number | null;
  parenthetical: number | null;

  /**
   * Left margin of transition lines. Recorded for completeness, but it is a
   * weak signal: transitions are flush-RIGHT, so their left edge varies with
   * the length of the text. The transition rule keys off
   * {@link transitionRight} instead.
   */
  transition: number | null;

  /**
   * Derived RIGHT margin that transition lines are flush against, in points.
   * This is the real signal for transition detection.
   */
  transitionRight: number | null;

  /**
   * 0..1. Low confidence means the buckets did not separate cleanly — usually
   * a PDF with inconsistent extraction, or a script with no real tab stops.
   * Downstream rules should fall back to content heuristics when this is low.
   */
  confidence: number;

  /**
   * True when at least one page shows two dialogue columns side by side.
   * Dual dialogue breaks the "one column per role" assumption, so the margin
   * clusterer has to be told not to merge the two dialogue stacks.
   */
  isDualDialoguePresent: boolean;
}

// ---------------------------------------------------------------------------
// Stage 3: format profiling
// ---------------------------------------------------------------------------

/**
 * How this document marks the start of a scene.
 *
 * - `intext`        — `INT. LOCATION - DAY`
 * - `numbered`      — `12. LOCATION - DAY` or `12  LOCATION`
 * - `scene_keyword` — `SCENE 12 - RAILWAY STATION - DAY` (common in Indian scripts)
 * - `custom`        — repeated bare location lines at the action margin, no
 *                     keyword. All-caps is the usual marker but must NOT be a
 *                     requirement: in a caseless script there is no such
 *                     thing, and what actually identifies these is that they
 *                     RECUR at the action margin with blank lines around them.
 * - `none`          — undetectable; the parser returns one scene plus a warning
 *
 * Exactly one style wins per document. Mixed-style documents pick the
 * dominant style and warn; they do not get two boundary detectors.
 */
export type HeaderStyle = 'intext' | 'numbered' | 'scene_keyword' | 'custom' | 'none';

/** What stage 3 concluded about the document as a whole. */
export interface ParseProfile {
  style: HeaderStyle;

  /** 0..1 confidence in {@link style}. */
  confidence: number;

  /** How many candidate headers each style found, for auditing the choice. */
  candidateCounts: Record<HeaderStyle, number>;

  /**
   * True when the source prints scene numbers. Scene numbers are locked at
   * the shooting schedule and must be read from the page, never generated.
   */
  hasSceneNumbers: boolean;

  /**
   * True when the document looks like a shooting script: locked scene numbers
   * in both margins, revision marks, `CONTINUED:` furniture.
   */
  isShootingScript: boolean;

  /** `null` for formats with no geometry (fdx/fountain/text). */
  margins: MarginProfile | null;

  /**
   * Scripts detected in the document, e.g. `['devanagari','latin']`.
   *
   * Used to relax the case heuristics, which carry no information in a script
   * without letter case. The per-line signal is
   * {@link PositionedLine.isCaseless}; this is the document-level summary of
   * it, and a document with a caseless hint should expect lower
   * {@link MarginProfile.confidence} to matter more, since margin is doing
   * work that case would otherwise share.
   */
  detectedLanguageHints: string[];

  /**
   * Which profiling gates were eligible to run, and which style each rejected.
   *
   * Recorded so a rejection can be explained rather than guessed at. The
   * density gate in particular only runs against a MEASURED page count on a
   * document of five pages or more — on an estimate it cannot tell a compact
   * document from an over-matching rule.
   */
  gates: {
    run: ('relative' | 'dialogue' | 'density')[];
    rejections: { style: HeaderStyle; by: 'relative' | 'dialogue' | 'density' }[];
  };

  warnings: ParseWarning[];
}

/**
 * Which revision of the screenplay this document is.
 *
 * Productions track revisions by paper color on a fixed rotation (white,
 * blue, pink, yellow, green, goldenrod, then buff/salmon/cherry) with the
 * revision date printed in the page header. Capturing this lets us label a
 * diff "changed in the Pink revision" instead of "changed at some point".
 */
export interface RevisionInfo {
  /** Colour name as printed, uppercased: `"BLUE"`, `"PINK"`. */
  color?: string;

  /** Revision date exactly as printed. Not parsed into a Date — formats vary. */
  date?: string;

  /** Full header text, e.g. `"BLUE REVISED 12/03/25"`. */
  label?: string;
}

// ---------------------------------------------------------------------------
// Stage 4: scenes
// ---------------------------------------------------------------------------

/**
 * What kind of unit a scene is.
 *
 * A montage, a series of shots, and an intercut are each scheduled as ONE
 * scene but span several locations and times of day. For a costume breakdown
 * that means several looks inside a single scene, which is why this is a kind
 * rather than a flag on the side — the breakdown UI has to render these
 * differently, not just tag them.
 *
 * `omitted` is deliberately NOT a member here. An omitted scene is a
 * numbering placeholder, not a kind of scene, and the two can coexist.
 */
export type SceneKind = 'standard' | 'montage' | 'series_of_shots' | 'intercut';

/** One scene: the unit a costume breakdown is built on. */
export interface Scene {
  /**
   * 0-based document order. Positional — shifts when a draft is revised, so
   * it is the LAST resort for matching. See {@link Scene.fingerprint}.
   */
  index: number;

  /**
   * The scene number exactly as printed: `"12"`, `"47A"`.
   * `null` on spec scripts, which carry no numbers.
   *
   * Inserted scenes are suffixed A-Z (47, 47A, 47B) and the sequence is
   * locked at the shooting schedule. NEVER auto-renumber and never synthesize
   * a value here — a fabricated scene number is worse than a missing one.
   */
  displayNumber: string | null;

  /**
   * Content-derived identity: a hash of the normalized slug plus the
   * normalized {@link Scene.body}. Stable across re-parses of the same text
   * and independent of position in the document.
   *
   * Unique within a script. A scene repeated word for word (a twin) would
   * otherwise share its fingerprint: the first keeps the plain hash and the
   * n-th identical repeat hashes `slug body#n` (`sceneFingerprint` in
   * scenes.ts), so n counts identical scenes only and no other edit moves it.
   *
   * This is the join key for revision diffing. When draft 2 arrives we must
   * reattach the user's existing costume breakdown to the right scenes
   * without destroying their edits, and `index` cannot do that — inserting
   * one scene on page 10 shifts every index after it.
   *
   * Intended match order when diffing a new draft against an old breakdown:
   *
   *   1. `fingerprint` equal                      -> unchanged scene
   *   2. (`slugFingerprint`, `slugOccurrence`) eq -> same scene, body edited
   *   3. positional fallback                      -> last resort, low confidence
   *
   * Anything that matches at neither 1 nor 2 is treated as added or deleted.
   */
  fingerprint: string;

  /**
   * Hash of the normalized slug alone, ignoring body text. Survives dialogue
   * and action rewrites, which is what makes step 2 of the match order work.
   *
   * NOT unique: a script can easily contain four scenes all reading
   * `INT. WAR ROOM - NIGHT`. Always pair it with {@link slugOccurrence}.
   */
  slugFingerprint: string;

  /**
   * 0-based ordinal of this scene among all scenes in the document sharing
   * the same {@link slugFingerprint}. The fourth `INT. WAR ROOM - NIGHT` has
   * `slugOccurrence: 3`.
   *
   * Gives revision diffing a deterministic tiebreak instead of an arbitrary
   * pick among identical slugs.
   */
  slugOccurrence: number;

  /** The full heading, whitespace normalized: `"INT. WAR ROOM - NIGHT"`. */
  slug: string;

  /**
   * Normalized interior/exterior marker, or `null` if the slug has none.
   *
   * The normalizer must fold the common spellings onto these five values:
   * `INT.`/`INT`, `EXT.`/`EXT`, `EST.`/`EST`, and for `INT/EXT` all of
   * `I/E`, `I./E.`, `INT./EXT.`, `INT/EXT`, `EXT./INT.` and `EXT/INT`.
   */
  intExt: 'INT' | 'EXT' | 'INT/EXT' | 'EST' | null;

  /**
   * The heading's location segments, in order, with the INT/EXT marker and
   * the time of day removed. For
   * `INT. STATE HOSPITAL - ADMINISTRATION - THIRD FLOOR - DAY` this is
   * `['STATE HOSPITAL', 'ADMINISTRATION', 'THIRD FLOOR']`.
   *
   * This is the authoritative form; {@link location} and {@link subLocation}
   * are derived conveniences for display. Keeping the parts separate matters
   * because grouping every scene at STATE HOSPITAL is how a breakdown is
   * scheduled and how costume continuity is tracked, and a rejoined
   * `"ADMINISTRATION - THIRD FLOOR"` cannot be re-split reliably — a segment
   * is free to contain a hyphen of its own, as `NIZAMUDDIN-BASTI CLINIC` does.
   *
   * Empty when the heading carries no location at all.
   */
  locationParts: string[];

  /** First entry of {@link locationParts}. Derived; do not group on it alone. */
  location: string | null;

  /** Location substring exactly as printed, before normalization. */
  locationRaw: string | null;

  /**
   * RESOLVED time of day: `DAY` | `NIGHT` | `DUSK` | `MORNING` | ...
   *
   * Relative time markers are handled in three classes, and which class a
   * marker falls into depends on whether the convention is definitional or a
   * guess:
   *
   * 1. INHERITING — the marker means "the same time as the scene before", so
   *    the previous scene's resolved value is copied here and
   *    {@link timeOfDayInherited} is set:
   *      CONTINUOUS, CONTINUOUS ACTION, SAME, SAME TIME,
   *      MOMENTS LATER, A MOMENT LATER
   *
   * 2. UNRESOLVABLE — bare `LATER`. It can cross a time boundary; an
   *    afternoon scene followed by "LATER" may well be night. Inheriting here
   *    would be a guess dressed as a rule, so `timeOfDay` stays `null`,
   *    {@link timeOfDayRaw} keeps `"LATER"`, and the parser emits
   *    `unresolved_relative_time`.
   *
   * 3. SELF-RESOLVING — the marker carries its own answer and no inheritance
   *    is involved: `THAT NIGHT` -> `NIGHT`, `THE NEXT MORNING` -> `MORNING`.
   *
   * The first scene of a document has nothing to inherit from. An inheriting
   * marker there resolves to `null` and warns.
   */
  timeOfDay: string | null;

  /**
   * Time-of-day substring exactly as printed, before any normalization or
   * inheritance: `"MAGIC HOUR"`, `"CONTINUOUS"`, `"MOMENTS LATER"`, `"SUBAH"`.
   *
   * ALWAYS carries what was on the page, in every one of the three classes
   * above. Normalization is lossy in a way that matters — a costume decision
   * turns on "magic hour" in a way it does not on "DUSK", and a scene printed
   * CONTINUOUS must still read CONTINUOUS on a breakdown even though
   * {@link timeOfDay} says NIGHT.
   */
  timeOfDayRaw: string | null;

  /**
   * True when {@link timeOfDay} was copied from the previous scene rather
   * than read off this scene's own heading. See class 1 above.
   *
   * Kept explicit so a downstream consumer can tell a stated NIGHT from an
   * inherited one — the inherited value is only as good as the chain behind
   * it, and one bad link propagates forward silently.
   */
  timeOfDayInherited: boolean;

  /**
   * {@link locationParts} after the first, rejoined with `" - "`.
   * Derived convenience for display only.
   */
  subLocation: string | null;

  /**
   * The other location(s) an intercut cuts to, as printed. Populated only
   * when {@link sceneKind} is `'intercut'`; empty otherwise.
   *
   * Read literally off the `INTERCUT WITH: <heading>` line, or off the paired
   * headings — never inferred, so this stays deterministic.
   *
   * Exists because an intercut scene's characters are NOT all at the
   * heading's location. Scene 1 of text-intercut.txt is headed
   * `INT. WAR ROOM - NIGHT` and VIKTORIA speaks in it from a submarine; she
   * is physically present and needs a costume, but reporting her as being in
   * the war room sends the AD a location-character pairing that is simply
   * false. Presence and place are separate facts and this field carries the
   * second one.
   */
  intercutWith: string[];

  /**
   * What kind of unit this scene is. Defaults to `'standard'`.
   * See {@link SceneKind} — this drives how many looks a scene can hold.
   */
  sceneKind: SceneKind;

  /** True when the source prints this slot as omitted, e.g. `47 OMITTED`. */
  omitted: boolean;

  /**
   * True when any line in this scene carried a revision mark. Lets a diff
   * defer to the production's own marks rather than our computed fingerprint.
   */
  revisionMarked: boolean;

  /**
   * PHYSICAL page index where the scene begins: 1-based, counted from the
   * first page of the parsed document, always in `1..pageCount`.
   *
   * This is the arithmetic space. Eighths, page ranges, and any future strip
   * board compute from this and never from {@link printedPageStart}.
   */
  pageStart: number;

  /**
   * Fraction down {@link pageStart} where the scene begins, `0..1`.
   * `0` is the top of the page's text block, `1` the bottom.
   */
  pageStartOffset: number;

  /** PHYSICAL page index where the scene ends. 1-based, in `1..pageCount`. */
  pageEnd: number;

  /** Fraction down {@link pageEnd} where the scene ends, `0..1`. */
  pageEndOffset: number;

  /**
   * The page number as PRINTED on the page the scene begins on, or `null`
   * when the source prints none.
   *
   * A string, not a number, on purpose. Revised scripts carry A-pages using
   * the same insertion convention as scene numbers — 22, 22A, 22B — so a
   * numeric type would silently truncate `"22A"` to `22` and collapse two
   * distinct pages into one.
   *
   * Disagreeing with {@link pageStart} is NORMAL, not a bug. An extract that
   * begins on printed page 22 has `pageStart: 1` and
   * `printedPageStart: "22"`, and a script with A-pages has more physical
   * pages than its printed numbering suggests. Never reconcile the two: the
   * physical index is for arithmetic, the printed number is what a human
   * looks for when you tell them where to turn.
   */
  printedPageStart: string | null;

  /** The page number as printed on the page the scene ends on. */
  printedPageEnd: string | null;

  /**
   * Scene length in eighths of a page. A full page is 8/8, so this value is
   * a count of 1/8 units and a 3 2/8 scene stores `26`. Minimum `1`: every
   * scene occupies at least one eighth even if it is a single line.
   *
   * Computed from the page offsets, not from the integer page numbers —
   * eighths is a sub-page measure and `pageEnd - pageStart` cannot express it.
   *
   * Always read {@link eighthsSource} alongside this.
   */
  eighths: number;

  /**
   * Whether {@link eighths} was measured or estimated.
   *
   * - `'measured'` — the source stated it. Final Draft writes
   *   `<SceneProperties Length="1 2/8">`, which is its own pagination, and a
   *   PDF gives real vertical geometry.
   * - `'estimated'` — derived from line count because the format carries no
   *   vertical geometry at all (fountain, and fdx without Length).
   *
   * Explicit because a schedule and a budget are built on these numbers. An
   * estimate presented as a measurement is not a cosmetic problem: it is a
   * day's shooting that nobody costed.
   */
  eighthsSource: 'measured' | 'estimated';

  /**
   * Raw scene text excluding the slugline.
   *
   * Strictly derived from the `lineStart`..`lineEnd` range; the line array is
   * the source of truth and this is a cached projection of it. It is also
   * what {@link fingerprint} hashes, so the two must be regenerated together.
   */
  body: string;

  /** Inclusive start index into the document's `ClassifiedLine[]`. */
  lineStart: number;

  /** Inclusive end index into the document's `ClassifiedLine[]`. */
  lineEnd: number;

  /**
   * Start offset of this scene, inclusive, into
   * {@link ParseResult.normalizedText}. Includes the slugline.
   *
   * Character offsets — not line indices — are what let the UI highlight a
   * scene inside the source document and what
   * `POST /v1/scenes/:id/split` takes as its split point.
   */
  charStart: number;

  /** End offset of this scene, exclusive, into {@link ParseResult.normalizedText}. */
  charEnd: number;

  characters: SceneCharacter[];

  /**
   * Identifier of the rule that created this split, e.g. `"slug.intext.v1"`.
   * Non-negotiable: every boundary must be attributable to exactly one rule,
   * so a bad split can be traced to code rather than argued about.
   *
   * Derived from the rule registry via `typeof RULES[number]['id']`, so adding
   * a rule extends this type and deleting one is a compile error everywhere it
   * was referenced. It was left as `string` until the registry existed
   * precisely so the union could not drift from the rules it names.
   */
  boundaryRuleId: BoundaryRuleId;

  /** 0..1 confidence in this scene's boundary and parsed slug fields. */
  confidence: number;
}

/** A character's appearance within one scene. */
export interface SceneCharacter {
  /** The cue exactly as printed, extensions stripped: `"CAPT. VIKTORIA"`. */
  cue: string;

  /** Uppercased, punctuation stripped: `"CAPT VIKTORIA"`. Mechanical only. */
  normalized: string;

  /** True when the character has at least one dialogue line in this scene. */
  speaking: boolean;

  /** Cue extensions found in this scene: `['V.O.']`, `['O.S.']`, `["CONT'D"]`. */
  extensions: string[];

  /**
   * False when every appearance in this scene is `(V.O.)` — a voice-over
   * character is heard, not seen, and therefore needs no costume.
   * `(O.S.)` counts as present: off-screen means out of frame, not absent.
   */
  physicallyPresent: boolean;

  /**
   * Dialogue line count in this scene. Cheap proxy for prominence.
   * Lines flagged {@link ClassifiedLine.isContinuation} are counted once, not
   * twice, when a speech straddles a page break.
   *
   * Lines under the character's OWN cues only. A line spoken together under a
   * joint cue (see {@link jointCues}) is not counted here: one printed line
   * cannot be two people's count without being counted twice, and
   * `attributeSpeech` gives it to the joint cue rather than to either name.
   */
  lineCount: number;

  /** Index into `ClassifiedLine[]` of this character's first cue in the scene. */
  firstLineIndex: number;

  /**
   * Joint cues, as printed, under which this character spoke TOGETHER with
   * others in this scene: `ZOE AND KIKI` credits ZOE and KIKI, and is not a
   * cast member itself. Present only when the parser split one, which it does
   * only when every name in the cue speaks alone somewhere in the script
   * (`creditJointCues` in characters.ts). Such a character is `speaking` even
   * where {@link lineCount} is 0.
   */
  jointCues?: string[];
}

/**
 * Stable, machine-readable warning codes.
 *
 * A union rather than a bare `string` so a typo cannot silently break a
 * frontend match. Same contract as `ParseErrorCode`: add members freely,
 * never repurpose or rename one.
 */
export type ParseWarningCode =
  | 'scanned_pdf'
  | 'low_margin_confidence'
  | 'no_header_style_detected'
  /**
   * A significant column of lines was detected by the margin analysis and given
   * no role. Emitted when style selection fails and such a column exists,
   * because it is the most likely cause and naming it ends the investigation
   * in one read. See assertEveryPeakAccountedFor.
   */
  | 'unassigned_margin_column'
  /**
   * The WHOLE DOCUMENT was returned as ONE scene, because no line could be
   * confirmed as the start of a scene while something in it looked like a
   * heading. For a screenplay that is the worst result there is — every page
   * and every speaker in one card — so it is never returned without saying so
   * in those words. Raised wherever the one-scene result is made (see
   * wholeDocumentScene); `no_header_style_detected` alongside it says why.
   */
  | 'whole_document_one_scene'
  /**
   * The document is a two-column audio/visual script (a VIDEO | AUDIO or
   * VISUAL | AUDIO table) and was NOT read as a screenplay: zero scenes, no
   * cast. Read as one, its column labels and audio cues became people.
   */
  | 'two_column_av_script'
  /**
   * The document is a stage play — speech inline after the speaker's name,
   * divided into acts or scenes, no INT./EXT. headings — and was NOT read as a
   * screenplay: zero scenes, no cast. See not-a-screenplay.ts.
   */
  | 'stage_play_script'
  /**
   * The document has neither of a screenplay's marks — no scene heading of
   * any style, and its speech written inline after the speaker's name more
   * often than under a cue — and was NOT read as a screenplay: zero scenes,
   * no cast. A creator's content plan is the case that raised it. See
   * not-a-screenplay.ts.
   */
  | 'inline_speech_no_headings'
  /**
   * The file was read as Fountain or Final Draft, which mark their own scene
   * headings, and no line in it is one: zero scenes, nothing guessed. Said so,
   * because an empty result with no word reads as a confident empty
   * breakdown. The usual cause is a text file sniffed as Fountain for a
   * handle or a hashtag at the start of a line; the message names that when
   * it is the reason. See parse.ts, the declared branch.
   */
  | 'declared_format_no_scene_heading'
  /**
   * A PDF whose fonts do not say which letters their joined glyphs are, so its
   * text came out garbled, and it was put right from the file itself. See
   * extract/pdf-text-repair.ts.
   */
  | 'garbled_text_repaired'
  /**
   * Garbled PDF text that could not be put right: a letter shown as U+FFFD, or
   * text left as the file gives it. Nothing is guessed.
   */
  | 'garbled_text_left'
  /**
   * Scene numbers the script prints and no scene here carries, one warning
   * each. Raised for a repaired PDF split by heading hints: the script writes
   * its headings another way too, and the hints do not describe it.
   */
  | 'skipped_scene_numbers'
  /**
   * The INT./EXT. headings found are far fewer than the page count suggests,
   * so the density gate rejected the reading — and no other heading format
   * could take the document, so it stands rather than the whole document
   * becoming one scene. A long-take excerpt is the real case: each scene runs
   * for pages. Said every time, because the reading was NOT confirmed by its
   * count and a missed heading would look exactly like a long scene. The
   * gate's rejection stays in the profile, and the confidence is low.
   */
  | 'sparse_intext_reading'
  /**
   * Headings in two conventions where the reading follows one. Raised for a
   * Final Draft file that declares its headings as Scene Heading paragraphs
   * and types others as Action, and for a document read in the custom style
   * that also prints INT./EXT. or SCENE n headings the custom style did not
   * read. Either way those lines start no scene. Counted and named by line,
   * never by text.
   */
  | 'mixed_header_styles'
  /**
   * The same `displayNumber` appeared on two scenes. Scene numbers are locked
   * production identifiers referenced by the schedule, the call sheets, and
   * every department's paperwork. A duplicate is never a stylistic choice —
   * something is broken, either in the source or in our reader.
   */
  | 'duplicate_scene_number'
  /**
   * A scene with NO printed number, in a script whose scenes are numbered —
   * usually one inserted after the script was numbered, its heading typed with
   * no number (slug.unnumbered.v1). It is a scene of its own and keeps
   * `displayNumber: null`: the parser never invents a number. Said once per
   * scene, naming the printed numbers either side of it, because a schedule
   * cannot cite it until the production numbers it.
   */
  | 'unnumbered_scene'
  /**
   * Character cues sit above the first scene's heading, so they belong to no
   * scene and their speakers are in no scene's cast. Either a cold open the
   * script never headed, or a heading the parser did not recognise; the
   * warning names the lines, never their text.
   */
  | 'content_before_first_scene'
  /**
   * A heading was printed twice in a row — same scene number, same words,
   * nothing between — and was read as ONE scene. The usual cause is a page
   * break: the heading lands alone at the foot of one page and is printed again
   * at the top of the next. Counted rather than silent, because the scene count
   * is one lower than the number of heading lines on the paper.
   */
  | 'repeated_heading'
  | 'unpaired_dual_dialogue'
  | 'unrecognized_time_of_day'
  /**
   * A relative time marker could not be resolved. Bare `LATER`, or an
   * inheriting marker on the first scene of the document, which has nothing
   * behind it to inherit from.
   */
  | 'unresolved_relative_time'
  /** The caller overrode header-style detection via ParseOptions.forceHeaderStyle. */
  | 'style_forced_by_user'
  /**
   * The document looks like it uses bare location headers, but no header
   * recurs, so there is nothing to bootstrap recognition from.
   *
   * slug.custom.v1 identifies a bare location line as a header by the fact
   * that it RECURS — a lone all-caps line at the action margin is
   * indistinguishable from a shout or an emphatic action line. A custom-style
   * script that visits every location exactly once is therefore genuinely
   * undecidable, and we return one scene rather than guess. Failing is
   * acceptable here; failing SILENTLY is not, which is what this code exists
   * to prevent.
   */
  | 'custom_style_no_recurrence'
  /** A page carried a /Rotate; its coordinates were normalised into the grid. */
  | 'rotated_page'
  /** Watermark text was detected and removed before layout analysis. */
  | 'watermark_detected'
  | 'page_limit_reached'
  | 'non_latin_script'
  | 'empty_scene_body'
  /**
   * More than 20% of lines classified as `page_furniture`. Real scripts run
   * a few percent. Crossing this means extraction failed upstream — usually a
   * PDF whose text layer came out interleaved — and every downstream number
   * (page counts, eighths, character line counts) is unreliable.
   */
  | 'excessive_page_furniture';

/**
 * A non-fatal parsing problem. Warnings are surfaced to the user; they never
 * abort the parse. Anything that must abort throws a `ParseError` instead.
 */
export interface ParseWarning {
  code: ParseWarningCode;

  /** Human-readable and safe to render directly in the UI. */
  message: string;

  page?: number;
  lineIndex?: number;
  severity: 'info' | 'warn' | 'error';
}

/** Document-level aggregate for one character across the whole script. */
export interface CharacterRosterEntry {
  normalized: string;

  /** Every distinct printed spelling that normalized to this entry. */
  cues: string[];

  sceneCount: number;
  speakingSceneCount: number;
}

/** Everything the parser knows about one document. */
/**
 * Intermediate state kept for the diagnostics commands.
 *
 * Only what cannot be recovered from {@link ParseResult.lines}. Margin
 * profile, text counts, shape counts and the body right edge are all pure
 * functions of the lines and are recomputed rather than stored.
 */
export interface ParseDiagnostics {
  /**
   * Scene numbers lifted out of the page margins, by line index.
   *
   * Unrecoverable by construction: reconstruction REMOVES the number from
   * `line.text`, so nothing in the final lines records that the baseline
   * carried one. Without this, `--why` would report "no scene number was
   * harvested" for every line that had one.
   */
  marginNumbers: Map<number, import('./rules/types.js').MarginNumberInfo>;
}

export interface ParseResult {
  sourceFormat: SourceFormat;

  /** Version of the parser that produced this result. */
  parserVersion: string;

  /**
   * Hash of the input bytes. Answers "have I already parsed this exact file?"
   * and anchors a revision diff to a specific source document.
   */
  sourceHash: string;

  /** Original filename, when the caller supplied one. */
  sourceName: string | null;

  /**
   * The extracted text the parser actually worked on, after cleanup —
   * page furniture removed, whitespace normalized, line endings unified.
   *
   * Every `Scene.charStart` / `charEnd` indexes into this exact string, so it
   * must be stored verbatim alongside the result. Re-deriving it later with a
   * changed cleanup step would silently invalidate every stored offset.
   */
  normalizedText: string;

  profile: ParseProfile;

  /** Present only when {@link ParseOptions.diagnostics} was set. */
  diagnostics?: ParseDiagnostics;

  /** Revision this document represents, when the pages declare one. */
  revision?: RevisionInfo;

  scenes: Scene[];

  /**
   * Stage 2 output, always present.
   *
   * The corpus harness asserts against it and the "wrong format?" control
   * highlights low-confidence lines from it. Included unconditionally — two
   * possible shapes of `ParseResult` is a worse problem than payload size,
   * and the API layer can strip this field on the way out.
   */
  lines: ClassifiedLine[];

  /**
   * Document-level character roster, aggregated across scenes.
   *
   * Alias resolution across genuinely different spellings (`VIKTORIA` vs
   * `THE CAPTAIN`) is a later, model-assisted step and does not happen here;
   * `normalized` is mechanical only.
   */
  characters: CharacterRosterEntry[];

  /**
   * Number of physical pages in the parsed document.
   *
   * For `text` sources, page boundaries may be derived ONLY from:
   *   (a) a form feed (`\f`), or
   *   (b) page furniture — the page-number line, and the
   *       `(CONTINUED)` / `CONTINUED:` pair straddling a break.
   *
   * NEVER from a lines-per-page count. A plain text export has no fixed
   * lines-per-page, and guessing one silently corrupts every page range,
   * every eighths figure, and the page column of the breakdown. A text file
   * with neither form feeds nor furniture is one page, however long it is.
   */
  pageCount: number;

  /**
   * True when parsing stopped early at `ParseOptions.maxPages`. Without this,
   * `pageCount` cannot distinguish a 40-page script from a script cut off at
   * page 40.
   */
  truncated: boolean;

  warnings: ParseWarning[];

  stats: {
    lineCount: number;
    parseMs: number;
    classifiedCounts: Record<ElementType, number>;
  };
}

/** Caller-supplied knobs. All optional; the parser must work with `{}`. */
export interface ParseOptions {
  /** Skip format sniffing and treat the input as this format. */
  format?: SourceFormat;

  /** User override from the "wrong format?" control in the UI. */
  forceHeaderStyle?: HeaderStyle;

  /**
   * How this script writes its headings, when the parser's own styles do not
   * read it. Ignored for fdx and fountain. See heading-hints.ts.
   */
  headingHints?: HeadingHints;

  /** Stop after this many pages. Guards against runaway documents. */
  maxPages?: number;

  /** Called as each warning is produced, in addition to being collected. */
  onWarning?: (w: ParseWarning) => void;

  /**
   * Password for an encrypted PDF.
   *
   * Never guessed and never brute-forced: a missing password and a wrong one
   * raise distinct ParseError codes so the caller can prompt appropriately.
   */
  password?: string;

  /**
   * Retain the intermediate state the `--why` and `--explain` diagnostics need.
   *
   * OFF by default and never on in production: it holds references the result
   * does not otherwise need. On because the alternative is worse — an explain
   * path that RE-DERIVES what the parser had would answer with what it thinks
   * the parser saw, and be most confidently wrong exactly where the two have
   * diverged, which is when someone is running `--why` in the first place.
   */
  diagnostics?: boolean;
}
