import type { ClassifiedLine, ElementType, MarginProfile } from '../types.js';
import { isDisabled } from '../mutation.js';

/**
 * Margin analysis. Format-agnostic BY DESIGN — it consumes only x, xEnd, text
 * and case flags, so the PDF extractor reuses it unchanged. Nothing in here
 * may branch on where the geometry came from.
 *
 * THE RULE, learned three times the hard way:
 *
 *   ANYTHING THAT IS NOT MAIN-BODY TEXT MUST BE IDENTIFIED AND SEGREGATED
 *   BEFORE THE HISTOGRAM RUNS.
 *
 * The histogram has no way to recognise noise once it is in. Every left edge
 * it is given is evidence, and a column of non-body text is indistinguishable
 * from a column of body text by the only thing it can see. Three separate bugs
 * have had exactly this shape:
 *
 *   1. WATERMARKS. A diagonal "CONFIDENTIAL" and a right-aligned NDA footer
 *      formed their own peaks and competed for a body role. Fixed by removing
 *      them in layout/watermark.ts, before reconstruction.
 *   2. THE TITLE-PAGE CONTACT BLOCK. Five right-aligned lines at one column
 *      became a peak; the fix was to run title-page detection before margins,
 *      which took a document from 0.95 to 1.00 margin confidence and removed
 *      three phantom peaks.
 *   3. DUAL COLUMNS. A six-line dual block contributed peaks at 23, 25, 49 and
 *      53 on top of the real 15 and 19, and the left-hand cue then fell in no
 *      bucket at all. Fixed by excluding columnCount > 1 lines here — see
 *      isMeasurable — and classifying them positionally instead.
 *
 * When the next one appears, segregate it upstream. Do not try to teach the
 * histogram to ignore it.
 */

/** Histogram bin width. 3pt is under half a character column (7.2pt). */
const BIN_WIDTH = 3;

/** One Courier character column. See extract/text.ts for why this is exact. */
const POINTS_PER_COLUMN = 7.2;

/** A peak must hold at least this share of measured lines to count. */
const MIN_PEAK_SHARE = 0.02;

/**
 * A peak at or above this share of measured lines MUST be accounted for.
 *
 * Derived, not chosen. Across the corpus the smallest peak that ever carries a
 * real role is the parenthetical column, which runs 3–5% of measured lines; the
 * largest peak that has ever been correctly ignored is page furniture at under
 * 1%. 2% sits in that gap and is the same threshold the histogram already uses
 * to admit a peak at all — a peak worth detecting is a peak worth explaining.
 */
const MUST_EXPLAIN_SHARE = MIN_PEAK_SHARE;

/**
 * Heading-column line length bounds, from the corpus.
 *
 * An orphaned wrap fragment has a median of 4 characters; a real heading runs
 * 12–60. 8 sits below every heading column measured and well above every
 * fragment column, and 80 is past the longest heading in the corpus while still
 * refusing a prose column that somehow landed left of action.
 */
const MIN_HEADING_LENGTH = 8;
const MAX_HEADING_LENGTH = 80;

/** A line is in a bucket if within this many points of its margin. */
export const BUCKET_TOLERANCE = 10.8; // 1.5 character columns

export interface PeakStats {
  /** Representative x of the peak, in points. */
  x: number;
  count: number;
  /** Share of the peak's lines that are all-caps. */
  allCapsShare: number;
  /** Share that are caseless — case carries no signal for these. */
  caselessShare: number;
  /** Share wrapped in parentheses. */
  parenShare: number;
  /** Share whose text ends in a colon. */
  colonShare: number;
  /** Mean visible length in characters. */
  meanLength: number;
  /**
   * MEDIAN visible length. Median, not mean, because one long line among a
   * hundred fragments drags a mean up and leaves a median where it belongs.
   */
  medianLength: number;
  /** Total visible characters at this peak — its share of the document's text. */
  charMass: number;
  /** Share whose NEXT line sits at a strictly greater x than this peak. */
  followedByIndentShare: number;
  /** Mean right edge, for flush-right detection. */
  meanRight: number;
}

export interface MarginAnalysis {
  profile: MarginProfile;
  peaks: PeakStats[];
  /** Diagnostic: each peak's offset from the leftmost peak, as a share of W. */
  relativeOffsets: number[];
}

/**
 * An orphan wrap fragment must be no longer than this.
 *
 * They are the tail of a wrapped line, so one or two words. Body prose at the
 * same margin runs 25 to 60 characters in every corpus fixture.
 */
const MAX_ORPHAN_LENGTH = 20;

/** A one-off is not an exporter quirk. This many before we believe it. */
const MIN_ORPHAN_RUN = 5;

/*
 * NOT a purity ratio. The first version required 80% of a column's lines to be
 * confirmed orphans and found nothing: the same phantom column also holds the
 * `TO:` half of every `CUT TO:` the exporter split across two baselines, and
 * those fail the between-two-body-lines test because the line above them is a
 * flush-right `CUT`. Confirmed orphans were 205 of 320 — 0.64, and the column
 * was left in.
 *
 * The column's own MEDIAN LENGTH is the better second signal, and it is the
 * same statistic the action-margin ranking uses, which is the point: a real
 * body column cannot have a median of 4 characters, so no threshold tuning can
 * make this fire on one.
 */

/**
 * Orphaned wrap fragments — THE FIFTH instance of THE RULE, and different in
 * kind from the other four.
 *
 * The first four were non-body text: watermarks, a title block, page furniture,
 * dual columns. This is REAL BODY TEXT AT A FAKE POSITION. One exporter emits
 * the last word of every wrapped line on its own baseline at the frame's left
 * edge, so a 124-page script grew a 320-line peak of four-character words to
 * the left of its real action margin.
 *
 * Four signals, all local, all structural:
 *
 *   1. VERY SHORT. One or two words; the tail of a line, not a line.
 *   2. LEFT OF ITS NEIGHBOURS, which sit at the same x as each other — it is
 *      wedged into a run of body lines rather than starting a block.
 *   3. EVENLY SPACED. Its leading matches the body's, so it occupies a real
 *      baseline in the same grid rather than being a caption or an insert.
 *   4. RECURRING AT ONE COLUMN, which almost nothing else uses. A single
 *      short line left of its neighbours is a legitimate thing — a one-word
 *      paragraph of action. Three hundred of them at one x is a producer.
 *
 * Signal 4 is what makes this safe. Any of the first three alone would catch
 * ordinary writing.
 */
export function findOrphanWrapFragments(lines: ClassifiedLine[]): Set<number> {
  if (isDisabled('margins:orphan-segregation')) return new Set();
  const body = lines.filter(
    (l) => l.x !== null && l.y > 0 && l.type !== 'page_furniture' && l.type !== 'title_page',
  );
  const candidates: ClassifiedLine[] = [];
  for (let i = 1; i < body.length - 1; i += 1) {
    const line = body[i];
    const previous = body[i - 1];
    const next = body[i + 1];
    if (!line || !previous || !next) continue;
    if (line.page !== previous.page || line.page !== next.page) continue;
    if (line.text.length > MAX_ORPHAN_LENGTH) continue;
    // Neighbours at the same margin as each other, and this line left of both.
    if (Math.abs((previous.x ?? 0) - (next.x ?? 0)) > BUCKET_TOLERANCE) continue;
    if ((line.x ?? 0) >= (previous.x ?? 0) - BUCKET_TOLERANCE) continue;
    // On the same baseline grid: the gap above matches the gap below.
    const above = line.y - previous.y;
    const below = next.y - line.y;
    if (above <= 0 || below <= 0) continue;
    if (Math.abs(above - below) > Math.max(2, above * 0.25)) continue;
    candidates.push(line);
  }
  if (candidates.length < MIN_ORPHAN_RUN) return new Set();

  // Signal 4: they must dominate a column that nothing else uses.
  const byColumn = new Map<number, ClassifiedLine[]>();
  for (const line of candidates) {
    const bin = Math.round((line.x ?? 0) / BIN_WIDTH);
    byColumn.set(bin, [...(byColumn.get(bin) ?? []), line]);
  }
  const excluded = new Set<number>();
  for (const [bin, group] of byColumn) {
    if (group.length < MIN_ORPHAN_RUN) continue;
    const atColumn = body.filter((l) => Math.round((l.x ?? 0) / BIN_WIDTH) === bin);
    const lengths = atColumn.map((l) => l.text.length).sort((a, b) => a - b);
    const median = lengths[Math.floor(lengths.length / 2)] ?? 0;
    if (median > MAX_ORPHAN_LENGTH) continue;
    // The whole column goes, not only the lines that matched: a column that is
    // 80% orphans is a phantom margin, and its stragglers are orphans we failed
    // to recognise rather than evidence of a real tab stop.
    for (const line of atColumn) excluded.add(line.index);
  }
  return excluded;
}

function isMeasurable(line: ClassifiedLine): boolean {
  return (
    line.x !== null &&
    line.type !== 'page_furniture' &&
    line.type !== 'title_page' &&
    // Dual-column lines are excluded per THE RULE above. A dual block is a
    // handful of lines at columns that exist nowhere else in the document, and
    // every one of them is a phantom peak.
    line.dualGroupId === null
  );
}

/**
 * Build the left-edge histogram and pick out its peaks.
 *
 * A peak is a local maximum holding at least MIN_PEAK_SHARE of measured lines.
 * Page furniture is excluded: the page-number column and the (CONTINUED)
 * column are both strong peaks that belong to the page rather than the script,
 * and leaving them in stretches the document width used for every ratio below.
 */
export function findPeaks(lines: ClassifiedLine[], excluded?: Set<number>): PeakStats[] {
  const measured = lines.filter((l) => isMeasurable(l) && excluded?.has(l.index) !== true);
  if (measured.length === 0) return [];

  const bins = new Map<number, ClassifiedLine[]>();
  for (const line of measured) {
    const bin = Math.round((line.x ?? 0) / BIN_WIDTH);
    const bucket = bins.get(bin);
    if (bucket) bucket.push(line);
    else bins.set(bin, [line]);
  }

  const ordered = [...bins.entries()].sort((a, b) => a[0] - b[0]);
  const threshold = Math.max(2, Math.ceil(measured.length * MIN_PEAK_SHARE));
  const raw: { x: number; group: ClassifiedLine[] }[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const entry = ordered[i];
    if (!entry) continue;
    const [bin, group] = entry;
    if (group.length < threshold) continue;
    const before = ordered[i - 1];
    const after = ordered[i + 1];
    const isLocalMax =
      (!before || before[0] !== bin - 1 || before[1].length <= group.length) &&
      (!after || after[0] !== bin + 1 || after[1].length < group.length);
    if (!isLocalMax) continue;
    raw.push({ x: bin * BIN_WIDTH, group });
  }

  // Merge peaks less than one character column apart. A wrapped parenthetical
  // opens at one column and its continuation lines sit a column over; at 3pt
  // bins those land in separate bins and would be read as two different
  // margins. 7.2pt is one Courier column, so anything inside that is the same
  // margin with ragged input.
  const merged: { x: number; group: ClassifiedLine[] }[] = [];
  for (const peak of raw) {
    const previous = merged[merged.length - 1];
    if (previous && peak.x - previous.x <= POINTS_PER_COLUMN) {
      if (peak.group.length > previous.group.length) previous.x = peak.x;
      previous.group = [...previous.group, ...peak.group];
    } else {
      merged.push({ ...peak });
    }
  }
  return merged.map((p) => describePeak(p.x, p.group, lines));
}

function describePeak(x: number, group: ClassifiedLine[], all: ClassifiedLine[]): PeakStats {
  const n = group.length;
  let allCaps = 0;
  let caseless = 0;
  let paren = 0;
  let colon = 0;
  let length = 0;
  let right = 0;
  let followedByIndent = 0;
  for (const line of group) {
    if (line.isAllCaps) allCaps += 1;
    if (line.isCaseless) caseless += 1;
    if (/^\(/.test(line.text) || /\)$/.test(line.text)) paren += 1;
    if (line.text.endsWith(':')) colon += 1;
    length += line.text.length;
    right += line.xEnd ?? 0;
    const next = all[line.index + 1];
    if (next && next.x !== null && next.x > x + BUCKET_TOLERANCE) followedByIndent += 1;
  }
  const lengths = group.map((l) => l.text.length).sort((a, b) => a - b);
  return {
    x,
    count: n,
    charMass: length,
    medianLength: lengths[Math.floor(lengths.length / 2)] ?? 0,
    allCapsShare: allCaps / n,
    caselessShare: caseless / n,
    parenShare: paren / n,
    colonShare: colon / n,
    meanLength: length / n,
    meanRight: right / n,
    followedByIndentShare: followedByIndent / n,
  };
}

/**
 * Median visible length a peak must reach to be the ACTION margin.
 *
 * A screenplay's action margin carries PROSE — lines that wrap near the right
 * edge of the text block. Across all 51 corpus fixtures the action peak's
 * median line length runs 25 to 60 characters. The phantom peak that produced
 * this constant had a median of 4.
 */
const MIN_ACTION_MEDIAN_LENGTH = 15;

/**
 * Share of the largest peak's character mass an action candidate must carry.
 *
 * Corpus range is 0.32 to 1.00; the phantom was 0.024. Mass rather than COUNT
 * is the point: 320 four-character fragments outnumber 739 fifty-character
 * lines on a headcount and carry a twentieth of the text.
 */
const MIN_ACTION_MASS_SHARE = 0.1;

/**
 * Which peak is the action margin?
 *
 * NOT simply the leftmost, which is what this used to be, and not the most
 * populated either. A real 124-page script came back as ONE scene because its
 * exporter emitted the last word of every wrapped line on its own baseline at
 * the frame's left edge: 320 single words averaging four characters, forming a
 * peak to the left of the real action margin. Being leftmost, it took the
 * action role unopposed, and all 84 scene headings — which sat at the real
 * margin — then failed `atActionMargin` and produced ZERO candidates.
 *
 * The generalisation, and the reason this is worth a function: a margin is
 * defined by the TEXT IT CARRIES, not by where it sits or how many lines land
 * on it. Ordering is still a gate — action is the leftmost body column — but
 * it is applied to candidates that look like prose, not to every peak.
 *
 * Fails SOFT. When nothing qualifies we take the leftmost peak as before and
 * let the ordering sanity gate lower confidence, because a document with no
 * prose column at all is one we should be unsure about rather than silent.
 */
export function chooseActionPeak(peaks: PeakStats[]): PeakStats {
  const first = peaks[0] as PeakStats;
  if (isDisabled('margins:action-prose-rank')) return first;
  const maxMass = Math.max(1, ...peaks.map((p) => p.charMass));
  const prose = peaks.filter(
    (p) =>
      p.medianLength >= MIN_ACTION_MEDIAN_LENGTH &&
      p.charMass / maxMass >= MIN_ACTION_MASS_SHARE,
  );
  // Leftmost of the candidates that carry prose — ordering still decides
  // between two genuine body columns, as it must.
  return prose[0] ?? first;
}

/**
 * Assign element roles to peaks.
 *
 * Roles come from ORDER and RELATIVE SPACING, never from absolute inches:
 * scripts come out of Final Draft, Celtx, Word templates and production-house
 * templates whose tab stops all differ, and what matters is the internally
 * consistent set of columns THIS document uses.
 *
 * Fixed relative bands were tried and rejected. Bands of the form "dialogue
 * sits 0.25-0.45 W right of action" assume W runs out to a transition margin;
 * a document with no transition column collapses W onto the character margin
 * and every band then mis-assigns. Assignment is therefore EVIDENCE-first —
 * case, brackets, line length, and what follows the line — with the ordering
 * constraint as the gate. {@link MarginAnalysis.relativeOffsets} still reports
 * each peak's offset as a share of W, for inspection and for debugging a
 * document whose columns came out wrong.
 */
export function analyzeMargins(lines: ClassifiedLine[], pageWidth: number): MarginAnalysis {
  // SEGREGATE BEFORE THE HISTOGRAM. See findOrphanWrapFragments.
  const orphans = findOrphanWrapFragments(lines);
  const peaks = findPeaks(lines, orphans);
  const empty: MarginProfile = {
    pageWidth,
    buckets: [],
    action: null,
    heading: null,
    character: null,
    dialogue: null,
    parenthetical: null,
    transition: null,
    transitionRight: null,
    confidence: 0,
    isDualDialoguePresent: false,
  };
  if (peaks.length === 0) return { profile: empty, peaks, relativeOffsets: [] };

  const leftmost = peaks[0];
  if (!leftmost) return { profile: empty, peaks, relativeOffsets: [] };
  const rightmost = peaks[peaks.length - 1] ?? leftmost;
  const width = Math.max(1, rightmost.x - leftmost.x);
  const relativeOffsets = peaks.map((p) => (p.x - leftmost.x) / width);

  const actionPeak = chooseActionPeak(peaks);
  const action = actionPeak.x;

  /**
   * WHY A PEAK WAS NOT GIVEN A ROLE. Never left blank for a significant peak.
   *
   * See assertEveryPeakAccountedFor. A peak that is neither assigned nor
   * explained is a measurement the parser took and then threw away, and that
   * has now cost two documents.
   */
  const rejected = new Map<PeakStats, string>();

  /**
   * A HEADING COLUMN: significant, LEFT of action, and predominantly
   * heading-shaped.
   *
   * Structural, not positional — no constant says "54pt". A column left of the
   * body margin that is mostly ALL-CAPS, mostly short, and almost never
   * bracketed is not prose and not dialogue; the only screenplay element that
   * lives out there is a heading carrying its scene number. That is the
   * standard locked-shooting-script layout, and this is its second common
   * shape: exporters that emit the number and the heading as one run starting
   * at the number's position rather than as two objects. The two-object form
   * was already handled by reconstruction.
   *
   * The mirror image of the orphan-wrap column, which is left of action and
   * NOT heading-shaped — short fragments, mixed case, no caps discipline. The
   * two are separated by evidence, which is why neither needs a position rule.
   */
  const headingPeak =
    isDisabled('margins:heading-column') ? null :
    peaks.find((p) =>
      p !== actionPeak &&
      p.x < actionPeak.x &&
      p.allCapsShare >= 0.7 &&
      p.parenShare < 0.1 &&
      // Heading-shaped: longer than an orphaned word, shorter than prose.
      p.medianLength >= MIN_HEADING_LENGTH &&
      p.medianLength <= MAX_HEADING_LENGTH) ?? null;

  // Peaks LEFT of the action margin are not body columns. Excluding them from
  // every other role keeps a phantom column from being handed dialogue or
  // character as a consolation prize — but they are still ACCOUNTED FOR below.
  const rest = peaks.filter((p) => p !== actionPeak && p.x > actionPeak.x);
  for (const p of peaks) {
    if (p === actionPeak || p === headingPeak || p.x > actionPeak.x) continue;
    rejected.set(
      p,
      `left of the action margin at ${actionPeak.x.toFixed(1)}pt and not heading-shaped ` +
        `(all-caps ${(p.allCapsShare * 100).toFixed(0)}%, median length ` +
        `${p.medianLength.toFixed(0)}) — most likely wrapped-line fragments or furniture`,
    );
  }

  // Transition: flush RIGHT, so it is identified by its right edge and by the
  // trailing colon, not by where it starts. Two different transitions have two
  // different left edges precisely because the strings differ in length.
  const transitionPeak =
    [...rest].reverse().find((p) => p.colonShare >= 0.5 && p.allCapsShare >= 0.5) ?? null;

  const candidates = rest.filter((p) => p !== transitionPeak);

  // Parenthetical: overwhelmingly lines wrapped in brackets.
  const parentheticalPeak = candidates.find((p) => p.parenShare >= 0.5) ?? null;

  const remaining = candidates.filter((p) => p !== parentheticalPeak);

  // Dialogue is the column that most often DIRECTLY FOLLOWS a character cue.
  //
  // Population alone is not enough: a script that indents its action away from
  // the heading margin — headings at column 0, action at column 6 — has a
  // heavily populated action column sitting between the two, and "most
  // populated remaining peak" hands it the dialogue role. Following a cue is
  // structural and cannot be faked by an action block.
  const followCounts = new Map<PeakStats, number>();
  for (const peak of remaining) followCounts.set(peak, 0);
  for (let i = 1; i < lines.length; i += 1) {
    const previous = lines[i - 1];
    const line = lines[i];
    if (!previous || !line || line.x === null || previous.x === null) continue;
    if (!isMeasurable(line) || !isMeasurable(previous)) continue;
    if (orphans.has(line.index) || orphans.has(previous.index)) continue;
    // A cue is short, sits right of this line, and is not itself a candidate
    // for the column we are scoring.
    if (previous.x <= line.x || previous.text.length > 40) continue;
    for (const peak of remaining) {
      if (Math.abs(line.x - peak.x) <= BUCKET_TOLERANCE) {
        followCounts.set(peak, (followCounts.get(peak) ?? 0) + 1);
      }
    }
  }
  const bestFollow = remaining.reduce<PeakStats | null>(
    (best, p) =>
      !best || (followCounts.get(p) ?? 0) > (followCounts.get(best) ?? 0) ? p : best,
    null,
  );
  const dialoguePeak =
    bestFollow !== null && (followCounts.get(bestFollow) ?? 0) >= 2
      ? bestFollow
      : remaining.reduce<PeakStats | null>((best, p) => (!best || p.count > best.count ? p : best), null);

  // Character: right of dialogue, short lines, and — the signal that survives
  // in a caseless script — almost always followed by a line further left, at
  // the dialogue margin. All-caps is a bonus, never a requirement, because
  // Devanagari and other caseless scripts have no such thing.
  const scoreAsCharacter = (p: PeakStats): number =>
    // All-caps is a BONUS, never a requirement — a caseless script has no such
    // thing. The signals that survive everywhere are: short lines, and a line
    // further left underneath, because a cue is always followed by its speech.
    (p.allCapsShare >= 0.5 || p.caselessShare >= 0.5 ? 1 : 0) +
    (p.meanLength <= 30 ? 1 : 0) +
    (p.followedByIndentShare <= 0.25 ? 1 : 0) +
    (p.parenShare < 0.3 ? 1 : 0);

  const characterPeak =
    remaining
      .filter((p) => p !== dialoguePeak && dialoguePeak !== null && p.x > dialoguePeak.x)
      .reduce<PeakStats | null>((best, p) => {
        const score = scoreAsCharacter(p);
        if (score < 2) return best;
        if (best === null) return p;
        const bestScore = scoreAsCharacter(best);
        if (score !== bestScore) return score > bestScore ? p : best;
        return p.count > best.count ? p : best;
      }, null) ?? null;

  // Sanity gate. If the columns do not come out in the only order a screenplay
  // can have, we have mis-clustered — say so with a low confidence rather than
  // committing to a profile that will mislabel every line in the document.
  const ordered =
    dialoguePeak !== null &&
    characterPeak !== null &&
    action < dialoguePeak.x &&
    dialoguePeak.x < characterPeak.x;

  const measured = lines.filter((l) => isMeasurable(l) && !orphans.has(l.index)).length;
  const covered = peaks.reduce((sum, p) => sum + p.count, 0);
  const coverage = measured === 0 ? 0 : covered / measured;
  const confidence = ordered ? Math.min(1, 0.5 + coverage / 2) : Math.min(0.45, coverage / 2);

  // Everything right of action that took no role gets a reason too.
  for (const p of rest) {
    if (p === transitionPeak || p === parentheticalPeak) continue;
    if (p === dialoguePeak || p === characterPeak) continue;
    rejected.set(
      p,
      p === bestFollow
        ? 'follows a character cue but lost the dialogue role to a stronger column'
        : `no role fits: follows a cue ${followCounts.get(p) ?? 0} times, all-caps ` +
          `${(p.allCapsShare * 100).toFixed(0)}%, brackets ` +
          `${(p.parenShare * 100).toFixed(0)}%, median length ${p.medianLength.toFixed(0)}`,
    );
  }

  const labelFor = (p: PeakStats): ElementType | 'mixed' | 'heading' => {
    if (p === transitionPeak) return 'transition';
    if (p === parentheticalPeak) return 'parenthetical';
    if (p === dialoguePeak) return 'dialogue';
    if (p === characterPeak) return 'character';
    if (p === actionPeak) return 'action';
    if (p === headingPeak) return 'heading';
    return 'mixed';
  };

  const profile: MarginProfile = {
      pageWidth,
      buckets: peaks.map((p) => {
        const label = labelFor(p);
        const reason = label === 'mixed' ? rejected.get(p) ?? null : null;
        return { x: p.x, count: p.count, label, share: p.count / Math.max(1, measured), reason };
      }),
      action,
      heading: headingPeak?.x ?? null,
      character: characterPeak?.x ?? null,
      dialogue: dialoguePeak?.x ?? null,
      parenthetical: parentheticalPeak?.x ?? null,
      transition: transitionPeak?.x ?? null,
      transitionRight: transitionPeak?.meanRight ?? null,
      confidence,
      // A fact now, not an inference: reconstruction split these columns and
      // said so. The geometric heuristic remains for formats that give us
      // columns without saying so.
      isDualDialoguePresent:
        lines.some((l) => l.dualGroupId !== null) ||
        detectDualDialogue(lines, dialoguePeak, characterPeak),
  };

  assertEveryPeakAccountedFor(profile);
  return { peaks, relativeOffsets, profile };
}

/**
 * NO SIGNIFICANT PEAK MAY BE SILENTLY DISCARDED.
 *
 * The histogram is a measurement. Every peak it finds is evidence about the
 * document's columns, and a peak that ends up labelled 'mixed' with no reason
 * is evidence the parser gathered and then dropped on the floor — which is
 * exactly how both of the expensive layout bugs happened:
 *
 *   - An orphan-wrap column of 320 fragments took the ACTION role it should
 *     never have had, and 84 headings failed candidacy. Found by a user.
 *   - A heading column of 105 all-caps lines took NO role, 104 headings were
 *     never counted as candidates, style selection collapsed to 'none', and an
 *     85-page feature returned one scene. Also found by a user.
 *
 * Both were visible in the histogram at parse time. Nothing looked.
 *
 * So this converts the class from "found on real material" to "fails here":
 * assign a role, or say why not. It throws rather than warns because a missing
 * reason is a programming error in this file — a new branch that forgot to
 * record one — not a property of the document, and a warning would be filed
 * under things about the script rather than things about us.
 */
export function assertEveryPeakAccountedFor(profile: MarginProfile): void {
  const unexplained = profile.buckets.filter(
    (b) => b.label === 'mixed' && b.share >= MUST_EXPLAIN_SHARE && b.reason === null,
  );
  if (unexplained.length === 0) return;
  const described = unexplained
    .map((b) => `${b.count} lines at ${b.x.toFixed(1)}pt (${(b.share * 100).toFixed(0)}%)`)
    .join('; ');
  throw new Error(
    `margin analysis discarded a significant peak with no reason: ${described}. ` +
      'Every peak at or above the significance threshold must be assigned a role or ' +
      'rejected with a recorded reason — see assertEveryPeakAccountedFor. This is a bug ' +
      'in role assignment, not a property of the document.',
  );
}

/**
 * Dual dialogue: two dialogue-ish columns coexisting on one page.
 *
 * With no y coordinate in a text file we cannot test overlapping y-ranges, so
 * the proxy is two distinct cue columns interleaving within a single page. A
 * PDF, which does have y, should tighten this.
 */
function detectDualDialogue(
  lines: ClassifiedLine[],
  dialoguePeak: PeakStats | null,
  characterPeak: PeakStats | null,
): boolean {
  if (dialoguePeak === null || characterPeak === null) return false;

  // Count CUE-LIKE lines per column per page. Cue-like means: right of the
  // dialogue margin, not furniture, and followed by a line further left —
  // a cue is always followed by the speech it introduces. Requiring two per
  // column stops a single flush-right transition from reading as a second
  // speaker; requiring two columns is the actual dual-dialogue condition.
  const perPage = new Map<number, Map<number, number>>();
  for (const line of lines) {
    if (line.x === null || line.x <= dialoguePeak.x) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    if (!line.isAllCaps && !line.isCaseless) continue;
    const next = lines[line.index + 1];
    if (!next || next.x === null || next.x >= line.x) continue;

    const columns = perPage.get(line.page) ?? new Map<number, number>();
    const bin = Math.round(line.x / BIN_WIDTH);
    columns.set(bin, (columns.get(bin) ?? 0) + 1);
    perPage.set(line.page, columns);
  }
  for (const columns of perPage.values()) {
    const populated = [...columns.values()].filter((n) => n >= 2).length;
    if (populated >= 2) return true;
  }
  return false;
}

/** Nearest margin bucket for a line, or null when it matches none. */
export function bucketOf(
  x: number | null,
  profile: MarginProfile,
): 'action' | 'dialogue' | 'parenthetical' | 'character' | 'transition' | null {
  if (x === null) return null;
  const candidates: [typeof profile.action, 'action' | 'dialogue' | 'parenthetical' | 'character' | 'transition'][] =
    [
      [profile.action, 'action'],
      [profile.dialogue, 'dialogue'],
      [profile.parenthetical, 'parenthetical'],
      [profile.character, 'character'],
      [profile.transition, 'transition'],
    ];
  let best: { role: 'action' | 'dialogue' | 'parenthetical' | 'character' | 'transition'; delta: number } | null =
    null;
  for (const [value, role] of candidates) {
    if (value === null) continue;
    const delta = Math.abs(x - value);
    if (delta <= BUCKET_TOLERANCE && (best === null || delta < best.delta)) best = { role, delta };
  }
  return best?.role ?? null;
}
