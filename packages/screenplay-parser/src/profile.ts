import type { ClassifiedLine, HeaderStyle, MarginProfile, ParseWarning } from './types.js';
import { RULES, type RuleContext } from './rules/registry.js';
import { lineShape, timedLineShape, type MarginNumberInfo } from './rules/types.js';
import { matchNonSplitter } from './rules/nonSplitters.js';
import { isCustomHeaderShape } from './rules/slugCustom.js';
import { slugUnnumberedV1 } from './rules/slugUnnumbered.js';
import { collapseWhitespace, isBareNumericToken } from './text-utils.js';
import { isDisabled } from './mutation.js';

/**
 * Two-pass header-style profiling.
 *
 * Pass 1 scores every style and picks a winner. Pass 2 parses with the winner
 * only. Counting alone is not enough: slug.numbered.v1 will happily match four
 * hundred numbered list items in a ninety-page document and win on volume.
 *
 * THREE GATES, in this order. An earlier version used only the density
 * ceiling, and it rejected twelve of twenty-nine corpus fixtures — because
 * page count is an ESTIMATE for most text documents, and density cannot
 * separate a compact test fixture (3-6 scenes per estimated page) from a rule
 * matching list items (4-5 per page). Both look identical to a density test.
 * The two new gates need no page count at all.
 */

/** Scenes per page in a normal screenplay. */
const EXPECTED_SCENES_PER_PAGE = 1.2;
const MIN_SCENES_PER_PAGE = 0.6;
const MAX_SCENES_PER_PAGE = 2.5;

/** Below this plausibility a style is rejected by the density gate. */
const MIN_PLAUSIBILITY = 0.25;

/** Lines per printed page, INCLUDING blank lines. */
const LINES_PER_PAGE = 45;

/**
 * A lower-priority style must not exceed a higher-priority one by this factor.
 *
 * The 400-list-items document is not characterised by 400 matches; it is
 * characterised by containing BOTH 90 real intext headings AND 400 numbered
 * false matches at once. That co-occurrence is the tell, and it is scale-free:
 * it holds on a 5-page excerpt and a 200-page script alike.
 */
const RELATIVE_REJECT_FACTOR = 3;

/**
 * Share of a style's candidate scenes that must contain a character cue.
 *
 * Real scenes mostly contain dialogue. A numbered list never contains a
 * character cue; a screenplay almost always does. Needs no page count.
 */
const MIN_DIALOGUE_SHARE = 0.2;

/** Minimum MEASURED pages before the density ceiling is allowed to run. */
const MIN_PAGES_FOR_DENSITY = 5;

/** Tie-break order, and the priority order the relative gate uses. */
const STYLE_PRECEDENCE: HeaderStyle[] = ['intext', 'scene_keyword', 'numbered', 'custom'];

export type GateName = 'relative' | 'dialogue' | 'density';

export interface StyleScore {
  style: HeaderStyle;
  count: number;
  /** Share of candidate scenes containing at least one character cue. */
  dialogueShare: number;
  plausibility: number;
  /**
   * Candidates whose match itself carries an INT/EXT token — `SCENE 3 – INT.
   * …`. A heading on intext's own definition, so never evidence that this
   * style is over-matching intext. See GATE 1.
   */
  carryingIntExt: number;
  /**
   * Candidates in the bare `PLACE - TIME` form (timedLineShape) — a heading by
   * the format's own definition, so never evidence that the custom style is
   * over-matching intext. See GATE 1.
   */
  timedForm: number;
  rejected: boolean;
  /** Which gate rejected it, if any. */
  rejectedBy: GateName | null;
}

export interface ProfileResult {
  style: HeaderStyle;
  confidence: number;
  candidateCounts: Record<HeaderStyle, number>;
  scores: StyleScore[];
  /** Which gates were eligible to run on this document. */
  gatesRun: GateName[];
  usedLineEstimate: boolean;
  pagesUsed: number;
  /** True when pageCount came from form feeds, furniture or real geometry. */
  pageCountMeasured: boolean;
}

export interface ProfileOptions {
  forceHeaderStyle?: HeaderStyle;
  /**
   * The format DECLARED its headings (fdx, fountain), so the scene count is a
   * fact rather than a guess. No gate may veto it, and — more importantly —
   * the style must come from the DECLARED headings rather than from voting.
   * A file that states its own structure is not a thing to take opinions on.
   */
  declared?: boolean;
  /** Raw line count including blanks, for the page estimate. */
  rawLineCount?: number;
  marginNumbers?: Map<number, MarginNumberInfo>;
  bodyRightEdge?: number;
  /** True when pageCount is a measurement, not an estimate. */
  pageCountMeasured?: boolean;
  /**
   * The input records the blank lines between its paragraphs. Default true.
   *
   * slug.custom.v1 has no keyword to read: it reads a bare location heading by
   * the blank line above it (hasSeparationAbove) and by standing alone
   * (lineShape). A Final Draft file records no blank lines — every paragraph
   * is extracted with `blankBefore: 0` — so on one those signals are absent,
   * and only the document's first line passes ("start of document counts as
   * separated"). The custom style then read a title as the one heading of a
   * one-scene document, with no warning. Where nothing is separated, the
   * custom style's premise does not describe the input and it does not vote.
   */
  separationRecorded?: boolean;
}

/**
 * Right edge of the body text block.
 *
 * Margin numbers have already been lifted out of the line stream by
 * reconstruction, so what remains IS body, and its widest right edge bounds
 * the block. Anything printed beyond it is in the page margin.
 */
export function computeBodyRightEdge(lines: ClassifiedLine[]): number | undefined {
  let max: number | undefined;
  for (const line of lines) {
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    // FOURTH instance of the rule at the top of layout/margins.ts: anything
    // that is not main-body text must be kept out of the geometry before the
    // geometry is measured.
    //
    // A bare numeral is never body text. It reaches here when reconstruction
    // deliberately KEEPS a margin number rather than harvesting it — the two
    // margins of `52 ... 53` disagree, so no scene number can be read and all
    // three fragments survive so the oddity stays visible. Surviving is right;
    // being counted as the right-hand edge of the body block is not. Left in,
    // the stray number pushed bodyRightEdge past the true margin and
    // slug.marginnumber.v1 then read every scene number in the document as
    // being INSIDE the text block. One page-three typo silently cost the
    // OMITTED scene on page one.
    if (isBareNumericToken(line.text)) continue;
    if (line.xEnd === null) continue;
    max = max === undefined ? line.xEnd : Math.max(max, line.xEnd);
  }
  return max;
}

/**
 * Shapes belonging to lines whose TEXT recurs.
 *
 * NOT "every shape that recurs". Action-paragraph first lines share a shape
 * with each other in any document, so a bare shape-recurrence test promotes
 * five of them per fixture — it took corpus precision to 0.970 with five
 * phantom scenes, all of them opening lines of action.
 *
 * The property that actually distinguishes a header is being shaped like a
 * line that repeats VERBATIM. THE ALLOTMENT and THE KITCHEN each appear twice;
 * THE LANE appears once but is shaped exactly like them, and a header
 * appearing once among recurring peers is still a header. An action line is
 * shaped like other action lines, none of which repeat word for word.
 */
export function buildShapeCounts(lines: ClassifiedLine[]): Map<string, number> {
  const textCounts = buildTextCounts(lines);
  const counts = new Map<string, number>();
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    const recurs = (textCounts.get(collapseWhitespace(line.text).toUpperCase()) ?? 0) >= 2;
    if (!recurs) continue;
    const key = lineShape(line, lines[i + 1]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    // A recurring `LOCATION - TIME` line also vouches for its form, whatever
    // its length: see timedLineShape.
    const timed = timedLineShape(line, lines[i + 1]);
    if (timed !== null) counts.set(timed, (counts.get(timed) ?? 0) + 1);
  }
  return counts;
}

/** Count each normalized line text, for slug.custom.v1's recurrence test. */
export function buildTextCounts(lines: ClassifiedLine[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    const key = collapseWhitespace(line.text).toUpperCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function plausibility(observed: number, pages: number): number {
  if (observed === 0) return 0;
  const expected = Math.max(1, pages * EXPECTED_SCENES_PER_PAGE);
  const low = Math.max(1, pages * MIN_SCENES_PER_PAGE);
  const high = Math.max(2, pages * MAX_SCENES_PER_PAGE);
  if (observed >= low && observed <= high) return 1;
  return Math.max(0, 1 - Math.min(1, Math.abs(observed - expected) / expected));
}

/**
 * Line indices a rule claims, under no style assumption, and how many of those
 * matches carry an INT/EXT token of their own.
 */
function candidateIndices(
  rule: (typeof RULES)[number],
  lines: ClassifiedLine[],
  margins: MarginProfile | null,
  textCounts: Map<string, number>,
  shapeCounts: Map<string, number>,
  marginNumbers?: Map<number, MarginNumberInfo>,
  bodyRightEdge?: number,
): { hits: number[]; carryingIntExt: number; timedForm: number } {
  const hits: number[] = [];
  let carryingIntExt = 0;
  let timedForm = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    if (matchNonSplitter(line.text) !== null) continue;
    const ctx: RuleContext = { line, index: i, lines, margins, textCounts, shapeCounts, ...(marginNumbers ? { marginNumbers } : {}), ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }) };
    const match = rule.test(ctx);
    if (match === null) continue;
    hits.push(i);
    if (match.intExt !== undefined && match.intExt !== null) carryingIntExt += 1;
    if (timedLineShape(line, lines[i + 1]) !== null) timedForm += 1;
  }
  return { hits, carryingIntExt, timedForm };
}

/**
 * Share of the spans between candidate boundaries that contain a cue.
 *
 * This is the structural gate. It asks whether the thing a style carved the
 * document into looks like scenes at all.
 */
function dialogueShare(boundaries: number[], lines: ClassifiedLine[]): number {
  if (boundaries.length === 0) return 0;
  let withCue = 0;
  for (let i = 0; i < boundaries.length; i += 1) {
    const from = boundaries[i] ?? 0;
    const to = boundaries[i + 1] ?? lines.length;
    for (let j = from; j < to; j += 1) {
      if (lines[j]?.type === 'character') {
        withCue += 1;
        break;
      }
    }
  }
  return withCue / boundaries.length;
}

/**
 * Did the density gate reject this reading for finding too FEW headings?
 *
 * The gate's plausibility is symmetric: it rejects a count far below the page
 * count's expectation as surely as one far above it. The two are different
 * findings — too many is a rule over-matching, too few is a reading that may
 * still be right about every line it found — and the gates that act on a
 * density rejection must know which one they hold.
 */
function rejectedAsSparse(score: StyleScore, pagesUsed: number): boolean {
  return score.rejectedBy === 'density' && score.count < pagesUsed * EXPECTED_SCENES_PER_PAGE;
}

export function profileDocument(
  lines: ClassifiedLine[],
  margins: MarginProfile | null,
  pageCount: number,
  warn: (w: ParseWarning) => void,
  options: ProfileOptions = {},
): ProfileResult {
  const { forceHeaderStyle, declared = false, pageCountMeasured = false, marginNumbers, separationRecorded = true } = options;
  const bodyRightEdge = options.bodyRightEdge ?? computeBodyRightEdge(lines);
  const textCounts = buildTextCounts(lines);
  const shapeCounts = buildShapeCounts(lines);
  const candidateCounts: Record<HeaderStyle, number> = {
    intext: 0,
    numbered: 0,
    scene_keyword: 0,
    custom: 0,
    none: 0,
  };
  const boundariesByStyle = new Map<HeaderStyle, number[]>();
  const carryingIntExtByStyle = new Map<HeaderStyle, number>();
  const timedFormByStyle = new Map<HeaderStyle, number>();

  const body = lines.filter((l) => l.type !== 'page_furniture' && l.type !== 'title_page');
  const countForPages = options.rawLineCount ?? body.length;
  const estimatedPages = Math.max(1, Math.round(countForPages / LINES_PER_PAGE));
  const usedLineEstimate = !pageCountMeasured && estimatedPages > pageCount;
  const pagesUsed = usedLineEstimate ? estimatedPages : pageCount;

  for (const rule of RULES) {
    // slug.montage.v1 is style-agnostic and must not vote for a style. Nor may
    // a rule that runs under styles OTHER than its own (slug.unnumbered.v1): it
    // reads an exception inside a numbered script, which is not evidence that
    // the document is intext — and voting it would hand intext the very
    // documents whose numbering it exists to respect.
    if (rule.alwaysRuns === true || rule.runsUnder !== undefined) continue;
    // A declared format states its own style; slug.custom.v1 in particular
    // must not run there, because voting on a file that already told us the
    // answer is wrong in principle and not merely inaccurate.
    if (declared && rule.style === 'custom') continue;
    // Nor where the input records no separation between paragraphs: see
    // ProfileOptions.separationRecorded.
    if (!separationRecorded && rule.style === 'custom' && !isDisabled('custom:needs-separation')) continue;
    if (isDisabled(`rule:${rule.id}`)) continue;
    const { hits, carryingIntExt, timedForm } = candidateIndices(rule, lines, margins, textCounts, shapeCounts, marginNumbers, bodyRightEdge);
    candidateCounts[rule.style] += hits.length;
    boundariesByStyle.set(rule.style, hits);
    carryingIntExtByStyle.set(rule.style, carryingIntExt);
    timedFormByStyle.set(rule.style, timedForm);
  }

  if (forceHeaderStyle !== undefined) {
    warn({
      code: 'style_forced_by_user',
      message: `Header style forced to "${forceHeaderStyle}"; detection was skipped.`,
      severity: 'info',
    });
    return {
      style: forceHeaderStyle,
      confidence: 1,
      candidateCounts,
      scores: [],
      gatesRun: [],
      usedLineEstimate,
      pagesUsed,
      pageCountMeasured,
    };
  }

  if (declared) {
    const best = STYLE_PRECEDENCE.reduce((a, b) =>
      candidateCounts[b] > candidateCounts[a] ? b : a,
    );
    const total = lines.filter((l) => l.type === 'slugline').length;
    return {
      style: candidateCounts[best] > 0 ? best : 'none',
      confidence: total === 0 ? 0 : Math.min(1, candidateCounts[best] / total),
      candidateCounts,
      scores: [],
      gatesRun: [],
      usedLineEstimate: false,
      pagesUsed,
      pageCountMeasured,
    };
  }

  // The density ceiling runs ONLY against a measured page count on a document
  // long enough for the number to mean something. On an estimate it cannot
  // distinguish a dense fixture from an over-matching rule, which is exactly
  // how it came to reject twelve valid documents.
  const densityEligible = pageCountMeasured && pageCount >= MIN_PAGES_FOR_DENSITY;
  const gatesRun: GateName[] = ['relative', 'dialogue', ...(densityEligible ? ['density' as const] : [])];

  // Intext candidates slug.unnumbered.v1 would read, under a wrapper style,
  // as a scene inserted without a number. Computed once, on first use.
  let inserted: number | null = null;
  const insertedUnderWrapper = (): number => {
    if (inserted !== null) return inserted;
    inserted = 0;
    for (const i of boundariesByStyle.get('intext') ?? []) {
      const line = lines[i];
      if (!line) continue;
      const ctx: RuleContext = { line, index: i, lines, margins, textCounts, shapeCounts, ...(marginNumbers ? { marginNumbers } : {}), bodyRightEdge };
      if (slugUnnumberedV1.test(ctx) !== null) inserted += 1;
    }
    return inserted;
  };

  const scores: StyleScore[] = STYLE_PRECEDENCE.map((style) => {
    const count = candidateCounts[style];
    const share = dialogueShare(boundariesByStyle.get(style) ?? [], lines);
    const p = plausibility(count, pagesUsed);
    return {
      style, count, dialogueShare: share, plausibility: p,
      carryingIntExt: carryingIntExtByStyle.get(style) ?? 0,
      timedForm: timedFormByStyle.get(style) ?? 0,
      rejected: count === 0, rejectedBy: null,
    };
  });

  for (const score of scores) {
    if (score.rejected) continue;

    // GATE 1 — relative. A lower-priority style that dwarfs a higher-priority
    // one is matching something other than scene headings.
    //
    // AGAINST INTEXT, A CANDIDATE THAT CARRIES ITS OWN INT/EXT TOKEN IS NOT
    // COUNTED. `SCENE 3 – INT. CUSTOMS SHED – DAY` is a scene heading by
    // intext's own definition — the keyword only wraps one — so it cannot be
    // the "something other than scene headings" this gate exists to catch.
    // Counted, it turned the gate upside down on a script that types its
    // numbers several ways: eight keyword headings, every one carrying INT/EXT,
    // against ONE intext match (the heading under a bare `SCENE 1`), read as
    // the keyword style over-matching — when it was intext UNDER-matching,
    // because intext cannot read a heading with a keyword in front of it. No
    // style survived and the whole film came back as one scene.
    //
    // The comparison still runs on everything else: keyword lines with no
    // INT/EXT, numbered list items, recurring custom lines. No constant moves.
    //
    // AND AN INTEXT CANDIDATE THE WRAPPER WOULD READ AS ITS OWN INSERTED SCENE
    // IS NOT COUNTED AGAINST IT. One `INT. BRIDGE – MORNING` typed without a
    // number into a script of nineteen `SCENE n – LOCATION – TIME` headings is
    // the case slug.unnumbered.v1 exists for — but it runs only under the
    // wrapper, and the wrapper never got there: 19 >= 1 x 3 rejected it here,
    // intext won with ONE boundary, and the ten scenes above the inserted
    // heading belonged to no scene at all. Those lines are evidence that the
    // wrapper's script gained a scene, not that the wrapper over-matches.
    //
    // AND A CUSTOM CANDIDATE IN THE `PLACE - TIME` FORM IS NOT COUNTED AGAINST
    // INTEXT EITHER. Screenplay format ends a heading in its time of day after
    // a dash, so `TRAM DEPOT - DAY` standing alone is a heading by the
    // format's own definition, as an INT/EXT token is by intext's — never the
    // list items or recurring action lines this gate exists to catch. Counted,
    // a script typing INT. on two headings and dropping it on six lost its
    // custom reading to those two lines (6 >= 2 x 3), and came back as one
    // scene. Recurring action lines and other bare lines are still counted.
    const priority = STYLE_PRECEDENCE.indexOf(score.style);
    for (let i = 0; i < priority; i += 1) {
      const higher = scores.find((s) => s.style === STYLE_PRECEDENCE[i]);
      if (!higher || higher.count === 0) continue; // nothing to arbitrate against
      if (isDisabled('gate:relative')) break;
      const timed = higher.style === 'intext' && score.style === 'custom' && !isDisabled('gate:relative-timed-custom')
        ? score.timedForm
        : 0;
      const competing = (higher.style === 'intext' && !isDisabled('gate:relative-carrying-intext')
        ? score.count - score.carryingIntExt
        : score.count) - timed;
      const against = higher.style === 'intext' && (score.style === 'scene_keyword' || score.style === 'numbered')
        && !isDisabled('gate:relative-inserted-intext')
        ? higher.count - insertedUnderWrapper()
        : higher.count;
      if (against <= 0) continue; // every intext line is one the wrapper reads itself
      if (competing >= against * RELATIVE_REJECT_FACTOR) {
        score.rejected = true;
        score.rejectedBy = 'relative';
        break;
      }
    }
    if (score.rejected) continue;

    // GATE 2 — structural. Do the resulting spans look like scenes?
    if (!isDisabled('gate:dialogue') && score.dialogueShare < MIN_DIALOGUE_SHARE) {
      score.rejected = true;
      score.rejectedBy = 'dialogue';
      warn({
        code: 'no_header_style_detected',
        message:
          `Rejected header style "${score.style}": only ` +
          `${(score.dialogueShare * 100).toFixed(0)}% of the ${score.count} candidate scenes ` +
          'contain a character cue, so the candidates are unlikely to be scene headings.',
        severity: 'info',
      });
      continue;
    }

    // GATE 3 — density, measured page counts only.
    if (densityEligible && !isDisabled('gate:density') && score.plausibility < MIN_PLAUSIBILITY) {
      score.rejected = true;
      score.rejectedBy = 'density';
    }
  }

  const viable = scores.filter((s) => !s.rejected);
  if (viable.length === 0) {
    // Distinguish "no headers at all" from "plenty of bare location headers,
    // none of which recur". The second is a real custom-style script we cannot
    // parse, and saying so is the difference between a user retrying as .fdx
    // and a user concluding the tool is broken.
    let customShaped = 0;
    // Of those, the ones that STAND ALONE (a blank line after them, as a
    // heading has and the wrapped first line of an action paragraph has not)
    // and that slug.intext.v1 does not claim: heading-like lines no reading
    // accounts for. See the sparse intext reading below.
    let unclaimedAlone = 0;
    const intextHits = new Set(boundariesByStyle.get('intext') ?? []);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      if (line.type === 'page_furniture' || line.type === 'title_page') continue;
      if (matchNonSplitter(line.text) !== null) continue;
      if (isCustomHeaderShape({ line, index: i, lines, margins, textCounts, shapeCounts })) {
        customShaped += 1;
        const next = lines[i + 1];
        const standsAlone = next === undefined || next.blankBefore >= 1;
        if (standsAlone && !intextHits.has(i)) unclaimedAlone += 1;
      }
    }
    /**
     * NAME A LARGE UNASSIGNED COLUMN FIRST, when there is one.
     *
     * The previous message described the LAST THING TRIED rather than the
     * cause, and it cost a working day. On an 85-page locked shooting script it
     * reported "205 lines shaped like bare location headers, none of which
     * recurs" — the documented custom-style limitation — when the real cause
     * was upstream of style selection entirely: 104 headings sat in a column
     * the margin analysis had detected, labelled 'mixed', and given no role, so
     * they were never counted as candidates by any style.
     *
     * Both readers of that warning went to the custom-style code and found
     * nothing wrong with it, because nothing was.
     *
     * "a column of 105 all-caps lines at 54pt was not assigned a role" is the
     * sentence that ends that investigation in one read, so it is now the first
     * thing said whenever such a column exists.
     */
    const unassigned = (margins?.buckets ?? [])
      .filter((b) => b.label === 'mixed' && b.share >= 0.02)
      .sort((a, b) => b.count - a.count);
    const largest = unassigned[0];

    /**
     * A SPARSE INTEXT READING IS NOT REJECTED IN FAVOUR OF NOTHING — when
     * nothing else could have read the document.
     *
     * // Screenplay format: an INT./EXT. heading starts a scene however long
     * // the scene runs. A long-take excerpt — two scenes over eight or nine
     * // pages — is a real document with few headings.
     *
     * The density gate's premise is a rule that over-matches, and its
     * plausibility is symmetric, so it also rejects a reading that found too
     * FEW headings. With no other style surviving the outcome is the whole
     * document as one scene, sparser still than the reading refused. So the
     * sparse reading stands — but only where its premise holds: NO OTHER
     * READING COULD TAKE THE DOCUMENT. "Every style was rejected" is not that
     * claim. Two INT./EXT. headings among five bare ones that never recur:
     * the custom style found nothing to vote with, every style was rejected,
     * and the sparse reading took the document with two scenes of seven, at
     * full confidence, in silence.
     *
     * Another reading is made of heading-like lines, so the premise is tested
     * on them: at most one line shaped like a bare heading and standing alone
     * that slug.intext.v1 does not claim, and no unassigned margin column.
     * A style the RELATIVE gate rejected does not by itself block it: after
     * GATE 1's carve-outs that gate rejects a reading of lines that are not
     * headings by any format's definition — on a long-take excerpt, the
     * custom style reading recurring first lines of action — and such a
     * reading could not take the document. Were its lines bare headings, they
     * would stand alone and be counted here.
     *
     * When it stands it SAYS SO: the density rejection stays in the gate
     * record, the confidence is the reading's own plausibility (the count
     * over what the page count expects), and sparse_intext_reading names the
     * count and the pages. A silent partial reading is the worst outcome
     * there is; this one is partial only by length, and says it.
     */
    const sparse = scores.find((sc) => sc.style === 'intext');
    if (
      sparse !== undefined
      && !isDisabled('gate:density-sparse-intext')
      && rejectedAsSparse(sparse, pagesUsed)
      && largest === undefined
      && unclaimedAlone < 2
    ) {
      const expected = Math.round(pagesUsed * EXPECTED_SCENES_PER_PAGE);
      warn({
        code: 'sparse_intext_reading',
        message:
          `Only ${sparse.count} INT./EXT. heading${sparse.count === 1 ? '' : 's'} over ` +
          `${pagesUsed} measured pages, where a screenplay of that length usually has about ${expected}, ` +
          'so the heading format could not be confirmed by its count. No other heading format fits ' +
          `this document, so ${sparse.count === 1 ? 'it was' : 'they were'} read as the scene headings ` +
          'and each scene runs for pages. Check that no heading was missed.',
        severity: 'warn',
      });
      return {
        style: 'intext',
        confidence: sparse.plausibility,
        candidateCounts,
        scores,
        gatesRun,
        usedLineEstimate,
        pagesUsed,
        pageCountMeasured,
      };
    }

    if (largest !== undefined) {
      warn({
        code: 'unassigned_margin_column',
        message:
          `A column of ${largest.count} lines at ${largest.x.toFixed(0)}pt ` +
          `(${(largest.share * 100).toFixed(0)}% of the document) was not assigned a role` +
          `${largest.reason === null ? '' : ` — ${largest.reason}`}. ` +
          'Lines there were not counted as heading candidates by any style, which is the ' +
          'most likely reason no style was selected. If those lines are the scene headings, ' +
          'this is a fault in our column analysis and not in the script.',
        severity: 'warn',
      });
    } else if (customShaped >= 2) {
      warn({
        code: 'custom_style_no_recurrence',
        message:
          `Found ${customShaped} lines shaped like bare location headers, but none of them ` +
          'recurs, so we could not confirm which are scene headings, and none was read as the ' +
          // Not the outcome: no candidate gives no scene, any other gives the whole document as one, which
          // whole_document_one_scene says where it happens (parse.ts). This line is true of both.
          'start of a scene. Please confirm the format, or supply the script as .fdx ' +
          'or .fountain where the headings are labelled.',
        severity: 'warn',
      });
    }

    /**
     * WHY selection failed, not merely that it did.
     *
     * Every style's candidate count and the gate that rejected it, in one line.
     * "intext 9, rejected by density" is a diagnosis; "no header style
     * survived" is a shrug.
     */
    const gateRejections = scores
      .filter((sc) => sc.rejectedBy !== null)
      .map((sc) => `${sc.style} by ${String(sc.rejectedBy)}`);
    const summary = Object.entries(candidateCounts)
      .filter(([, n]) => n > 0)
      .map(([style, n]) => `${style} ${n}`)
      .join(', ');
    warn({
      code: 'no_header_style_detected',
      message:
        // Not the outcome, for the same reason as custom_style_no_recurrence above: true of no scene and of one.
        'No header style survived profiling, so no line was read as the start of a scene. ' +
        `Candidates found: ${summary === '' ? 'none' : summary}. ` +
        `Gates run: ${gatesRun.join(', ') || 'none'}` +
        `${gateRejections.length === 0 ? '' : `; rejected ${gateRejections.join(', ')}`}.`,
      severity: 'warn',
    });
    return {
      style: 'none',
      confidence: 0,
      candidateCounts,
      scores,
      gatesRun,
      usedLineEstimate,
      pagesUsed,
      pageCountMeasured,
    };
  }

  // scene_keyword is checked before intext because the keyword is the OUTER
  // structure of a hybrid heading — it carries the scene number and appears on
  // every heading, including the ones with no INT/EXT at all.
  // scene_keyword and numbered are OUTER structures: each carries the scene
  // number and wraps a heading that may itself contain an INT/EXT token. When
  // a wrapper covers at least as many headings as intext does, the wrapper is
  // the document's style and intext is describing its insides.
  //
  // PRECEDENCE DECIDES, NOT COUNT. Sorting viable styles by candidate count
  // hands the document to whichever rule matched most, which is precisely
  // backwards: the loosest rule matches most. slug.custom.v1 with shape
  // recurrence out-counted slug.intext.v1 on ordinary screenplays and won,
  // taking corpus precision from 1.000 to 0.624 in one step. Count is only
  // ever a tie-break between a wrapper style and intext.
  const intext = viable.find((s) => s.style === 'intext');
  const wrapper = (['scene_keyword', 'numbered'] as const)
    .map((style) => viable.find((s) => s.style === style))
    .find((s) => s !== undefined && (!intext || s.count >= intext.count));
  const byPrecedence = STYLE_PRECEDENCE.map((style) =>
    viable.find((s) => s.style === style),
  ).find((s): s is StyleScore => s !== undefined);
  const winner = wrapper ?? intext ?? (byPrecedence as StyleScore);

  return {
    style: winner.style,
    confidence: Math.max(0.5, Math.min(1, winner.dialogueShare)),
    candidateCounts,
    scores,
    gatesRun,
    usedLineEstimate,
    pagesUsed,
    pageCountMeasured,
  };
}
