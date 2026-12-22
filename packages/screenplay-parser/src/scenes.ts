import { createHash } from 'node:crypto';

import type { ClassifiedLine, ParseWarning, Scene, SceneKind } from './types.js';
import type { ExtractedDocument } from './extract/types.js';
import type { BoundaryDecision, BoundaryRuleId } from './rules/registry.js';
import { matchNonSplitter, namesAnIntercut } from './rules/nonSplitters.js';
import { parseHeading } from './heading.js';
import { extractCharacters } from './characters.js';
import { collapseWhitespace, normalizeName, quoteText } from './text-utils.js';
import { isDisabled } from './mutation.js';

/**
 * Lines to a printed page when nothing better is known. A page is 8/8.
 *
 * A PROPERTY OF THE PAGE, NOT OF THE CONTENT, and that distinction is the
 * whole of the eighths bug. Normalising against how much text the fullest page
 * happens to carry means a document where no page is full inflates every
 * figure — and a document where no page is full is completely ordinary.
 *
 * 55 is the US Letter / Courier 12 convention: 792pt of paper, an inch of
 * margin top and bottom, 12pt of leading. It is the FALLBACK now rather than
 * the rule — see linesPerPage below.
 */
const NOMINAL_LINES_PER_PAGE = 55;

/** A screenplay's top and bottom margin. One inch each, by convention. */
const MARGIN_PT = 72;

/**
 * HOW MANY LINES FIT ON THIS DOCUMENT'S PAGE.
 *
 * ── THE BUG THIS CLOSES, AND WHY IT HID FOR SO LONG ──
 *
 * This was the constant 55. The comment above it named the limit exactly —
 * "a document set to a different page or type size is measured against the
 * wrong page here" — and prescribed this fix. Nothing exercised it, because
 * the corpus is almost entirely 792pt at 12pt leading, where 55 is right. Of
 * eighteen PDF fixtures, sixteen derive to exactly 55.
 *
 * The first real script was 843pt at 17.2pt leading. Forty-two lines to a
 * page, not fifty-five, so every scene was measured against a page a third
 * larger than the one it was printed on. It reported 717 eighths — 89 5/8
 * pages — for a document of 124 physical pages, and the two figures sat beside
 * each other on the summary with nothing relating them.
 *
 * The error is SYSTEMATIC and one-directional: always short, never long. That
 * is the direction that hurts, because eighths drive the shooting schedule and
 * a schedule that is short is one nobody costed.
 *
 * ── THE DERIVATION, AND WHAT IT REFUSES TO DO ──
 *
 *     lines = (pageHeight - 2 inches of margin) / leading + 1
 *
 * Both inputs are properties of the PAPER and the TYPE, never of how much was
 * written. That is the line the old comment drew and it still holds: measuring
 * the content is what produced the original bug, where a document nobody
 * filled reported every scene as longer than it printed.
 *
 * The margin is the one assumption, and it is a real convention rather than a
 * guess. It was checked against the script that exposed this: implied margins
 * of 0.95in top and 1.01in bottom, and the derivation lands on 42 — the same
 * number as the observed fullest page, arrived at without looking at content.
 *
 * ── AND IT REFUSES RATHER THAN GUESSES ──
 *
 * No page height, or no leading, means the fallback. A derived figure from a
 * missing input would be a measurement with nothing behind it, which is worse
 * than a convention that at least says what it assumes. Same for a result that
 * comes out absurd: a page holding four lines or four hundred means one of the
 * inputs is wrong, and a wildly wrong denominator is worse than a nominal one.
 *
 * NOT named `linesPerPage`: assembleScenes has a local Map by that name
 * counting array entries per page, which is a different quantity — how many
 * lines a page HAS, not how many it HOLDS.
 */
function derivedLinesPerPage(pageHeight: number | undefined, leading: number): number {
  /*
   * THE FIRST MUTATION SWITCH IN THIS FILE, and the file is the point.
   *
   * Every other switch in the parser is in layout/, rules/, profile/ or
   * extract/ — all of them about WHICH LINES ARE WHAT and WHERE A SCENE
   * STARTS. Nothing about what a scene MEASURES once found was ever mutable,
   * so `corpus:mutate` could not have reported this mechanism uncovered
   * however many times it ran. See §4.
   *
   * Disabling it restores the constant 55, which is exactly the state this
   * derivation replaced.
   */
  if (isDisabled('eighths:derived-page')) return NOMINAL_LINES_PER_PAGE;
  if (pageHeight === undefined || pageHeight <= 0 || leading <= 0) {
    return NOMINAL_LINES_PER_PAGE;
  }
  const usable = pageHeight - 2 * MARGIN_PT;
  if (usable <= 0) return NOMINAL_LINES_PER_PAGE;
  const derived = Math.round(usable / leading) + 1;
  /*
   * SANITY BOUNDS, not tuning. 20 lines is a page of nothing but dialogue at
   * double spacing; 120 is six-point type. Outside that the inputs disagree
   * with reality and the convention is the safer answer.
   */
  return derived >= 20 && derived <= 120 ? derived : NOMINAL_LINES_PER_PAGE;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 32);
}

/**
 * A scene's content identity, with TWINS told apart.
 *
 * A script can repeat a scene word for word — same heading, same body (a
 * recurring establishing shot, a beat played twice). The content hash alone
 * gives both the same fingerprint, so both get the same `p:<fingerprint>`
 * scene key, and every tag, analysis, costume span and log entry anchored on
 * one lands on the other as well.
 *
 * The rule: the FIRST scene with a given normalized `slug body` keeps exactly
 * the plain hash it always had, so every existing key on a script without
 * twins (and on the first twin) is unchanged. The n-th identical repeat, n >= 2
 * in document order, hashes `slug body#n`. `normalizeName` turns every
 * non-alphanumeric character into a space, so no normalized content contains
 * `#`, and a repeat's input can never equal any first occurrence's.
 *
 * This is identity, not position: n counts only IDENTICAL scenes, so adding,
 * removing or reordering any scene that is not a twin leaves every
 * fingerprint, the twins' included, as it was.
 */
function sceneFingerprint(content: string, twinOrdinal: number): string {
  return sha256(twinOrdinal <= 1 ? content : `${content}#${twinOrdinal}`);
}

/** Baselines by page, for formats that have them. Empty for fdx/fountain. */
function groupBaselines(lines: ClassifiedLine[]): Map<number, number[]> {
  const byPage = new Map<number, number[]>();
  for (const line of lines) {
    if (line.y <= 0) continue;
    const bucket = byPage.get(line.page) ?? [];
    bucket.push(line.y);
    byPage.set(line.page, bucket);
  }
  return byPage;
}

export interface AssembleContext {
  /** Line index -> the rule that claimed it. Empty for declared formats. */
  boundaries: Map<number, BoundaryDecision>;
  /** Used for fdx/fountain, where the format itself declares the headings. */
  declaredRuleId?: BoundaryRuleId;
  warn: (warning: ParseWarning) => void;
}

const RE_MONTAGE = /^(MONTAGE|SERIES OF SHOTS)\b/i;

/** Non-splitter tokens that tell us what KIND of scene we are inside. */
const KIND_TOKENS: [RegExp, SceneKind][] = [
  [/^INTERCUT/, 'intercut'],
  [/^SERIES OF SHOTS$/, 'series_of_shots'],
  [/^(MONTAGE|END MONTAGE|END OF MONTAGE)$/, 'montage'],
];

export function assembleScenes(doc: ExtractedDocument, ctx: AssembleContext): Scene[] {
  const { lines, lineOffsets, sceneNumbers, sceneLengths, normalizedText } = doc;

  const starts: number[] = [];
  lines.forEach((line, i) => {
    if (line.type === 'slugline') starts.push(i);
  });
  if (starts.length === 0) return [];

  // Printed rows per page, and each line's row. The right half of a
  // plain-text dual-dialogue row shares its partner's row (sameRowAsPrevious).
  const linesPerPage = new Map<number, number>();
  for (const line of lines) {
    if (line.sameRowAsPrevious === true) continue;
    linesPerPage.set(line.page, (linesPerPage.get(line.page) ?? 0) + 1);
  }
  const pageOrdinal = new Map<number, number>();
  const ordinalOf = new Map<number, number>();
  for (const line of lines) {
    const n = pageOrdinal.get(line.page) ?? 0;
    if (line.sameRowAsPrevious === true) {
      ordinalOf.set(line.index, Math.max(0, n - 1));
      continue;
    }
    ordinalOf.set(line.index, n);
    pageOrdinal.set(line.page, n + 1);
  }
  // Vertical extent of each page's text block, for formats that have one.
  const yRange = new Map<number, { min: number; max: number }>();
  for (const line of lines) {
    if (line.y <= 0) continue;
    const range = yRange.get(line.page);
    if (range) {
      range.min = Math.min(range.min, line.y);
      range.max = Math.max(range.max, line.y);
    } else {
      yRange.set(line.page, { min: line.y, max: line.y });
    }
  }

  /**
   * Height of the document's text block, in points.
   *
   * ONE height for the whole document, taken as the largest extent any page
   * fills, NOT each page's own extent.
   *
   * An eighth is a fixed physical quantity — one eighth of a printed page —
   * and dividing by the page's own observed extent makes the unit vary from
   * page to page. Every page that stops early then inflates: the last page of
   * a script, a page ending on a short scene, a revised page with three lines
   * on it. A scene measured at 9/8 came back 11/8, which in production terms
   * over-states a shooting day.
   *
   * Every page prints the same block; short pages simply do not fill it, so
   * the full pages are what define it. Invisible until the fixtures paginated
   * faithfully — with every page rendered to exactly 55 lines, per-page extent
   * and document extent are the same number.
   */
  let blockHeight = 0;
  for (const range of yRange.values()) {
    blockHeight = Math.max(blockHeight, range.max - range.min);
  }

  /**
   * One line's leading, in points: the modal gap between adjacent baselines.
   *
   * Modal rather than mean, and per-document rather than per-page, for the
   * reason `pdf:modal-leading` exists: exporters jitter leading line to line,
   * and `fontSize * 1.2` is an assumption rather than a measurement.
   */
  const gapCounts = new Map<number, number>();
  for (const [, ys] of groupBaselines(lines)) {
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = Math.round(((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)) * 4) / 4;
      if (gap > 0) gapCounts.set(gap, (gapCounts.get(gap) ?? 0) + 1);
    }
  }
  let leading = 0;
  let leadingCount = 0;
  for (const [gap, count] of gapCounts) {
    if (count > leadingCount) {
      leading = gap;
      leadingCount = count;
    }
  }

  /**
   * One line's PITCH, in points: the smallest gap between baselines that
   * recurs — a wrapped paragraph's second line sits exactly this far below its
   * first. Not the modal `leading` above: in a short document the commonest
   * gap is the BLANK LINE between paragraphs (two lines), and a wrap test that
   * took that for one line would join a heading to the action under it.
   * Three sightings at least, and 6pt at least, so baseline jitter is not it.
   */
  let pitch = 0;
  for (const [gap, count] of gapCounts) {
    if (count >= 3 && gap >= 6 && (pitch === 0 || gap < pitch)) pitch = gap;
  }

  /*
   * WHAT A PAGE IS WORTH, for this document. Derived where the format states
   * its paper, the 55-line convention where it does not. See linesPerPage.
   */
  const perPage = derivedLinesPerPage(doc.pageHeight, leading);

  /**
   * The same count for a format with no geometry at all — fdx, fountain, text.
   *
   * Reconstructed from `blankBefore`, NOT from how many array entries the
   * scene spans. Blank lines are not entries, so counting entries reports a
   * generously spaced scene as shorter than it prints — and white space is
   * most of what separates a page of dialogue from a page of action.
   *
   * The blank run ABOVE the heading is excluded: it separates this scene from
   * the one before and belongs to neither.
   */
  const printedLines = (from: number, to: number): number => {
    let total = 0;
    for (let i = from; i <= to; i += 1) {
      const line = lines[i];
      if (!line || !isBodyLine(line)) continue;
      // Two columns on one row are one printed line.
      if (line.sameRowAsPrevious === true) continue;
      total += 1 + (i === from ? 0 : line.blankBefore);
    }
    return total;
  };

  /**
   * How many printed lines a scene occupies, or null without geometry.
   *
   * SUMMED PER PAGE, never measured first-baseline-to-last across a page
   * break. Between the last baseline of one page and the first of the next
   * lies a bottom margin plus a top margin — two inches, thirteen-odd lines —
   * and a single measurement across that gap bills it to the scene as though
   * it were content.
   *
   * Each page's extent gets ONE LINE added to it, because an extent is the
   * distance between baselines and a scene of one line spans zero points while
   * occupying one line of the page.
   *
   * Furniture and title-page lines contribute nothing: they are printed by the
   * page, not written by the author, and nobody shoots them.
   */
  const occupiedLines = (from: number, to: number): number | null => {
    if (leading <= 0) return null;
    const perPage = new Map<number, { min: number; max: number }>();
    for (let i = from; i <= to; i += 1) {
      const line = lines[i];
      if (!line || line.y <= 0 || !isBodyLine(line)) continue;
      const range = perPage.get(line.page);
      if (range) {
        range.min = Math.min(range.min, line.y);
        range.max = Math.max(range.max, line.y);
      } else {
        perPage.set(line.page, { min: line.y, max: line.y });
      }
    }
    if (perPage.size === 0) return null;
    let total = 0;
    for (const range of perPage.values()) {
      total += Math.round((range.max - range.min) / leading) + 1;
    }
    return total;
  };

  /**
   * Fraction down the page's TEXT BLOCK a line sits, 0..1.
   *
   * Measured from y where the format supplies it — which is what makes eighths
   * a measurement rather than an estimate. Counting line ordinals instead
   * silently ignores blank lines, and a scene separated by white space then
   * reads as shorter than it prints.
   */
  const offsetOf = (line: ClassifiedLine): number => {
    const range = yRange.get(line.page);
    if (range && blockHeight > 0) {
      return Math.min(1, Math.max(0, (line.y - range.min) / blockHeight));
    }
    const total = linesPerPage.get(line.page) ?? 1;
    return total <= 1 ? 0 : (ordinalOf.get(line.index) ?? 0) / (total - 1);
  };

  /**
   * A heading's full text — the rule's match, plus its wrapped second line (see
   * headingWrap) — and `end`, the last line that belongs to the heading. The
   * scene's body starts after `end`.
   *
   * The heading may sit BELOW the boundary line: `SCENE 1` typed alone above
   * `INT. ROOM - DAY` starts the scene at the keyword, and the rule says which
   * line it read the heading from (RuleMatch.headingLine). That line is part of
   * the heading, so it is not the scene's first line of action.
   */
  const headingAt = (lineStart: number): { slug: string; end: number } | null => {
    const head = lines[lineStart];
    if (!head) return null;
    const decision = ctx.boundaries.get(lineStart);
    const match = decision?.match;
    const printed = collapseWhitespace(match?.slug ?? head.text);
    const at = match?.headingLine ?? lineStart;
    const headingLine = lines[at] ?? head;
    const wrap = decision?.parsed === undefined && parseHeading(printed).time === null ? headingWrap(headingLine, lines[at + 1], pitch) : null;
    return {
      slug: wrap === null ? printed : collapseWhitespace(`${printed} ${wrap.text}`),
      end: wrap === null ? at : at + 1,
    };
  };
  const numberAt = (lineStart: number): string | null =>
    ctx.boundaries.get(lineStart)?.match.displayNumber ?? sceneNumbers.get(lineStart) ?? null;

  /*
   * ── ONE HEADING PRINTED TWICE IS ONE SCENE ──
   *
   * A scene heading must not sit alone at the foot of a page; screenwriting
   * software carries it over to the next page with its scene. Some exports
   * print it in both places instead: once alone at the bottom of a page, and
   * again at the top of the next, where the scene actually starts. Read
   * literally that is two scenes with the same number, the first one empty —
   * a card nobody can cost, and a count one higher than the script's own.
   *
   * The test is identity, all three parts of it: the SAME printed scene
   * number (never null — a spec script has no number to confirm the pair, so
   * it is left alone), the SAME heading words, and NOT ONE body line between
   * the two. The first copy then becomes page furniture — what a carried-over
   * heading is, like a (CONTINUED) mark — so it is neither a scene nor stray
   * action in the scene before it. Nothing is dropped: the copy had no body.
   *
   * Counted, not silent: the paper has one more heading line than the
   * breakdown has scenes, and the warning says why.
   */
  for (let s = starts.length - 2; s >= 0; s -= 1) {
    const at = starts[s];
    const next = starts[s + 1];
    if (at === undefined || next === undefined) continue;
    const number = numberAt(at);
    if (number === null || number !== numberAt(next)) continue;
    const first = headingAt(at);
    const second = headingAt(next);
    if (first === null || second === null) continue;
    if (normalizeName(first.slug) !== normalizeName(second.slug)) continue;
    const bodyFrom = first.end + 1;
    if (lines.slice(bodyFrom, next).some(isBodyLine)) continue;
    for (let i = at; i < bodyFrom; i += 1) {
      const line = lines[i];
      if (line) line.type = 'page_furniture';
    }
    starts.splice(s, 1);
    const page = lines[at]?.page;
    ctx.warn({
      code: 'repeated_heading',
      message: `The heading of scene ${number} is printed twice in a row with nothing between, so it was read as one scene.`,
      lineIndex: at,
      ...(page === undefined ? {} : { page }),
      // 'warn', so the strip SHOWS it: 'info' is filtered out of the page.
      severity: 'warn',
    });
  }

  const scenes: Scene[] = [];
  const slugCounts = new Map<string, number>();
  /** How many scenes so far had each content hash — the twin rule in `sceneFingerprint`. */
  const contentCounts = new Map<string, number>();
  let previousTime: string | null = null;

  for (let s = 0; s < starts.length; s += 1) {
    const lineStart = starts[s] ?? 0;
    const lineEnd = (starts[s + 1] ?? lines.length) - 1;
    const head = lines[lineStart];
    if (!head) continue;

    const decision = ctx.boundaries.get(lineStart);
    /*
     * ── PROVENANCE IS NOT DEFAULTED. IT IS ESTABLISHED OR IT THROWS. ──
     *
     * This ended `?? 'declared.fdx'`, which labelled a scene as declared by
     * Final Draft when NOTHING had established that. `boundaryRuleId` exists to
     * answer "what claimed this boundary" — a provenance field naming a format
     * it did not observe is the one answer it must never give, and it is the
     * same shape as a rank fallback that made an ordering assertion
     * unfalsifiable: a stand-in value that satisfies every consumer.
     *
     * Unreachable today — every slugline start carries a decision for pdf and
     * text, and `declaredRuleId` is set for fdx and fountain, which the corpus
     * confirms at exactly 34 `declared.fdx` against the 4 + 10 + 20 scenes of
     * the three fdx fixtures. But "unreachable" is a property of today's
     * callers, and this is the field a reader trusts to say where a scene came
     * from.
     *
     * THROWN RATHER THAN COUNTED, by the repo's own test: continuing produces a
     * breakdown that is CONFIDENTLY WRONG about provenance, on a value no
     * downstream consumer can question. There is no partial answer to preserve.
     */
    const ruleId = decision?.ruleId ?? ctx.declaredRuleId;
    if (ruleId === undefined) {
      throw new Error(
        `scene at line ${lineStart} has no boundary provenance: no rule claimed it `
        + 'and the format declared none. Refusing to label it as declared by a '
        + 'format that did not declare it — see scenes.ts.',
      );
    }
    // A heading too long for one line continues on the next — see headingWrap.
    const heading = headingAt(lineStart);
    if (heading === null) continue;
    const { slug } = heading;
    const parsed = decision?.parsed ?? parseHeading(slug);

    // --- time of day, per the three-class rule -----------------------------
    let timeOfDay: string | null = null;
    let timeOfDayInherited = false;
    if (parsed.time?.kind === 'absolute') {
      timeOfDay = parsed.time.value;
    } else if (parsed.time?.kind === 'inherit') {
      if (previousTime === null) {
        ctx.warn({
          code: 'unresolved_relative_time',
          message: `Scene ${quoteText(slug)} is marked ${parsed.timeOfDayRaw === null ? 'relative' : quoteText(parsed.timeOfDayRaw)} but there is no previous scene to inherit a time of day from.`,
          lineIndex: lineStart,
          severity: 'warn',
        });
      } else {
        timeOfDay = previousTime;
        timeOfDayInherited = true;
      }
    } else if (parsed.time?.kind === 'unresolvable') {
      ctx.warn({
        code: 'unresolved_relative_time',
        message: `Scene ${quoteText(slug)} is marked ${parsed.timeOfDayRaw === null ? 'LATER' : quoteText(parsed.timeOfDayRaw)}, which can cross a time boundary and cannot be resolved deterministically.`,
        lineIndex: lineStart,
        severity: 'warn',
      });
    }
    previousTime = timeOfDay ?? previousTime;

    // --- kind, and the far end of an intercut -------------------------------
    // Read off the heading and off the non-splitter markers INSIDE the scene.
    // A montage or intercut is scheduled as one unit but spans several
    // locations, which for a breakdown means several looks in one scene.
    let sceneKind: SceneKind = RE_MONTAGE.test(slug) ? 'montage' : 'standard';
    const intercutWith: string[] = [];
    for (let i = lineStart; i <= lineEnd; i += 1) {
      const line = lines[i];
      if (!line || line.type === 'page_furniture') continue;
      const marker = matchNonSplitter(line.text);
      if (!marker) continue;
      for (const [pattern, kind] of KIND_TOKENS) {
        if (pattern.test(marker.token) && sceneKind === 'standard') sceneKind = kind;
      }
      if (marker.trailingHeading !== null && !intercutWith.includes(marker.trailingHeading)) {
        intercutWith.push(marker.trailingHeading);
      }
    }
    if (intercutWith.length > 0 && sceneKind === 'standard') sceneKind = 'intercut';
    // A marker line that names the intercut anywhere in it —
    // `PHONE CONVERSATION - INTERCUT:`, `SPLIT SCREEN:` — is the same fact as
    // a leading INTERCUT, and slug.unnumbered.v1 reads it as one. Applied
    // here too, so the scene it keeps whole is also called an intercut.
    if (sceneKind === 'standard') {
      for (let i = lineStart; i <= lineEnd; i += 1) {
        const line = lines[i];
        if (!line || line.type === 'page_furniture' || line.type === 'character' || line.type === 'dialogue') continue;
        if (namesAnIntercut(collapseWhitespace(line.text))) {
          sceneKind = 'intercut';
          break;
        }
      }
    }

    // The heading's wrapped second line, or the heading under a bare `SCENE n`,
    // is part of the heading, not the first line of action.
    const bodyLines = lines.slice(heading.end + 1, lineEnd + 1).filter(isBodyLine);
    const body = bodyLines.map((l) => l.text).join('\n');

    const charStart = lineOffsets[lineStart] ?? 0;
    const charEnd = endOffsetOf(lines, lineOffsets, lineStart, lineEnd, normalizedText.length);

    const slugFingerprint = sha256(normalizeName(slug));
    const occurrence = slugCounts.get(slugFingerprint) ?? 0;
    slugCounts.set(slugFingerprint, occurrence + 1);

    const content = `${normalizeName(slug)} ${normalizeName(body)}`;
    const twinOrdinal = (contentCounts.get(content) ?? 0) + 1;
    contentCounts.set(content, twinOrdinal);

    // The last line of a scene is its last CONTENT line. Trailing furniture —
    // the next page's number, a (CONTINUED) footer — sits between two scenes
    // and belongs to neither, and letting it set pageEnd pushes every scene
    // that precedes a page break onto the following page.
    let tail = head;
    for (let i = lineEnd; i > lineStart; i -= 1) {
      const candidate = lines[i];
      if (candidate && isBodyLine(candidate)) {
        tail = candidate;
        break;
      }
    }
    const pageStart = head.page;
    const pageEnd = tail.page;
    const pageStartOffset = offsetOf(head);
    const pageEndOffset = offsetOf(tail);
    const measuredEighths = sceneLengths.get(lineStart);

    // Eighths, as one number of LINES over one number of lines per page.
    // Measured and estimated differ only in how the numerator is obtained —
    // real baselines where the format has them, a count of array entries where
    // it does not — and never in what a page is worth.
    //
    // The count of array entries is the weaker of the two because blank lines
    // are not entries: a scene set with generous white space reads shorter
    // than it prints. That is what eighthsSource is for.
    const occupied = occupiedLines(lineStart, lineEnd) ?? printedLines(lineStart, lineEnd);
    const estimated = Math.round((occupied / perPage) * 8);

    const locationParts = parsed.locationParts;
    scenes.push({
      index: s,
      displayNumber: decision?.match.displayNumber ?? sceneNumbers.get(lineStart) ?? null,
      fingerprint: sceneFingerprint(content, twinOrdinal),
      slugFingerprint,
      slugOccurrence: occurrence,
      slug,
      intExt: decision?.match.intExt ?? parsed.intExt,
      locationParts,
      location: locationParts[0] ?? null,
      locationRaw: parsed.locationPartsRaw[0] ?? null,
      timeOfDay,
      timeOfDayRaw: parsed.timeOfDayRaw,
      timeOfDayInherited,
      subLocation: locationParts.length > 1 ? locationParts.slice(1).join(' - ') : null,
      sceneKind,
      intercutWith,
      omitted: parsed.omitted,
      revisionMarked: lines.slice(lineStart, lineEnd + 1).some((l) => l.revisionMark),
      pageStart,
      pageStartOffset,
      pageEnd,
      pageEndOffset,
      printedPageStart: doc.printedPageNumbers?.get(pageStart) ?? null,
      printedPageEnd: doc.printedPageNumbers?.get(pageEnd) ?? null,
      eighths: Math.max(1, measuredEighths ?? estimated),
      // 'measured' when the source gave real vertical geometry to measure, or
      // stated the length itself. An estimate from line counts is never
      // labelled measured: a schedule built on one is a day nobody costed.
      eighthsSource:
        measuredEighths !== undefined || yRange.size > 0 ? 'measured' : 'estimated',
      body,
      lineStart,
      lineEnd,
      charStart,
      charEnd,
      characters: extractCharacters(lines.slice(lineStart, lineEnd + 1)),
      boundaryRuleId: ruleId,
      confidence: head.confidence,
    });
  }

  /*
   * Scene numbers are locked production identifiers (47, 47A, 47B), and the
   * parser never renumbers. So a number on two scenes is shown as printed —
   * and SAID, once per number, because a schedule or call sheet that cites it
   * now names two scenes. The code was declared with its UI copy and never
   * raised, so until now a duplicate went unmentioned.
   */
  const byNumber = new Map<string, Scene[]>();
  for (const scene of scenes) {
    if (scene.displayNumber === null) continue;
    const bucket = byNumber.get(scene.displayNumber);
    if (bucket === undefined) byNumber.set(scene.displayNumber, [scene]);
    else bucket.push(scene);
  }
  for (const [number, sharing] of byNumber) {
    const second = sharing[1];
    if (second === undefined) continue;
    ctx.warn({
      code: 'duplicate_scene_number',
      message: `Scene number ${number} is printed on ${sharing.length} scenes.`,
      lineIndex: second.lineStart,
      page: second.pageStart,
      severity: 'warn',
    });
  }

  /*
   * A scene the script did not number, in a script whose scenes are numbered
   * (slug.unnumbered.v1). Read as a scene and left without a number — and SAID,
   * once per scene, by the printed numbers either side of it: those are how a
   * person finds it on the paper, and a schedule cannot cite it until the
   * production numbers it.
   */
  scenes.forEach((scene, at) => {
    if (scene.boundaryRuleId !== 'slug.unnumbered.v1') return;
    const before = scenes.slice(0, at).reverse().find((s) => s.displayNumber !== null)?.displayNumber ?? null;
    const after = scenes.slice(at + 1).find((s) => s.displayNumber !== null)?.displayNumber ?? null;
    // With no numbered scene anywhere (a numbered style FORCED on an unnumbered
    // script), "a script whose scenes are numbered" would be false.
    const where =
      before !== null && after !== null ? `, in a script whose scenes are numbered, between scenes ${before} and ${after}`
        : before !== null ? `, in a script whose scenes are numbered, after scene ${before}`
          : after !== null ? `, in a script whose scenes are numbered, before scene ${after}`
            : ', and no scene in this script carries a printed number';
    ctx.warn({
      code: 'unnumbered_scene',
      message:
        `Scene ${quoteText(scene.slug)} has no printed scene number${where}. ` +
        'It is read as a scene of its own and left without a number: we do not invent one.',
      lineIndex: scene.lineStart,
      page: scene.pageStart,
      severity: 'warn',
    });
  });

  // Nothing above the first heading belongs to a scene. A cue there is a
  // speaker in no scene's cast, and that loss said nothing: one unrecognised
  // heading, or a cold open with no heading of its own, emptied it silently.
  // Counted and named by line, never by text.
  const firstStart = scenes[0]?.lineStart ?? 0;
  const cuesAbove = lines.filter((l) => l.index < firstStart && l.type === 'character');
  const firstCue = cuesAbove[0];
  if (firstCue !== undefined) {
    ctx.warn({
      code: 'content_before_first_scene',
      message:
        `${cuesAbove.length} character cue${cuesAbove.length === 1 ? '' : 's'} above the first scene ` +
        `heading (from line ${firstCue.index}, before line ${firstStart}) belong${cuesAbove.length === 1 ? 's' : ''} to no ` +
        'scene, so those speakers are in no scene\'s cast. If the lines are a scene, its heading was not recognised.',
      lineIndex: firstCue.index,
      page: firstCue.page,
      severity: 'warn',
    });
  }

  return scenes;
}

/**
 * A document with no detectable header style is ONE scene, not zero.
 *
 * A costume director who uploads a treatment and gets an empty breakdown
 * assumes the tool is broken. One scene plus a visible warning is recoverable.
 *
 * THE WARNING IS PART OF THE RESULT, so it is raised here rather than left to
 * each caller. One of the two callers never raised one: a style was chosen,
 * no line started a scene under it, and a two-column ad script came back as
 * "1 scene" with nothing on the page saying the one scene was the whole
 * document. `cause` says why no scene could be found, in a reader's words.
 */
export function wholeDocumentScene(
  doc: ExtractedDocument,
  warn: (warning: ParseWarning) => void,
  cause: string,
): Scene[] {
  const body = doc.lines.filter(isBodyLine);
  if (body.length === 0) return [];
  const text = body.map((l) => l.text).join('\n');
  warn({
    code: 'whole_document_one_scene',
    message:
      `The whole document is shown as ONE scene: ${cause}. That one scene is not a ` +
      'breakdown — every page and every speaker of the document are in it. If this is a ' +
      'screenplay, choosing its heading format may let us find its scenes.',
    severity: 'warn',
  });
  return [
    {
      index: 0,
      displayNumber: null,
      fingerprint: sha256(normalizeName(text)),
      slugFingerprint: sha256(''),
      slugOccurrence: 0,
      slug: '',
      intExt: null,
      locationParts: [],
      location: null,
      locationRaw: null,
      timeOfDay: null,
      timeOfDayRaw: null,
      timeOfDayInherited: false,
      subLocation: null,
      sceneKind: 'standard',
      intercutWith: [],
      omitted: false,
      revisionMarked: doc.lines.some((l) => l.revisionMark),
      pageStart: 1,
      pageStartOffset: 0,
      pageEnd: doc.pageCount,
      pageEndOffset: 1,
      printedPageStart: doc.printedPageNumbers?.get(1) ?? null,
      printedPageEnd: doc.printedPageNumbers?.get(doc.pageCount) ?? null,
      eighths: Math.max(1, doc.pageCount * 8),
      eighthsSource: 'estimated',
      body: text,
      lineStart: 0,
      lineEnd: doc.lines.length - 1,
      charStart: 0,
      charEnd: doc.normalizedText.length,
      characters: extractCharacters(doc.lines),
      boundaryRuleId: 'fallback.whole-document',
      confidence: 0,
    },
  ];
}

/**
 * A SCENE HEADING TOO LONG FOR ONE LINE WRAPS ONTO THE NEXT, as every paragraph
 * in a screenplay does at the right margin. Final Draft and its peers break
 * `INT. HAVELI - COURTYARD DECORATED FOR THE SANGEET - NIGHT` after a word and
 * set the rest directly beneath, at the heading's own left edge, in capitals.
 * Read as one line, the scene loses its time of day and the rest of its
 * location, and the second line reads as the first line of action. Found by a
 * 60-scene stress script on 11 Dec 2026.
 *
 * The continuation is recognised by geometry, never by what it says:
 *   - the very next line, on the same page, ONE line pitch below. A heading
 *     is always followed by a blank line before its action — two pitches — so
 *     a line at one pitch is still the heading's paragraph;
 *   - at the heading's own left edge, within one character;
 *   - typed as action by the layout pass, and in capitals;
 *   - and the caller only asks when the heading as printed has no time of day,
 *     so a complete heading (`INT. ROOM - NIGHT`) never absorbs anything.
 * Formats without geometry (fdx, fountain, text) carry a heading as one
 * paragraph or one line, never wrapped, and have no x — so they never match.
 */
function headingWrap(head: ClassifiedLine, next: ClassifiedLine | undefined, pitch: number): ClassifiedLine | null {
  if (next === undefined || head.x === null || next.x === null || pitch <= 0) return null;
  if (next.page !== head.page || next.type !== 'action') return null;
  const dy = next.y - head.y;
  if (dy < pitch * 0.75 || dy > pitch * 1.25) return null;
  // One character of a 12pt monospace face is 7.2pt: 0.6 of the font size.
  if (Math.abs(next.x - head.x) > (head.fontSize ?? 12) * 0.6) return null;
  if (!/[A-Z]/.test(next.text) || next.text !== next.text.toUpperCase()) return null;
  return next;
}

function isBodyLine(line: ClassifiedLine): boolean {
  return line.type !== 'page_furniture' && line.type !== 'title_page';
}

function endOffsetOf(
  lines: ClassifiedLine[],
  offsets: number[],
  from: number,
  to: number,
  fallback: number,
): number {
  for (let i = to; i >= from; i -= 1) {
    const offset = offsets[i];
    const line = lines[i];
    if (offset !== undefined && offset >= 0 && line) return offset + line.text.length;
  }
  return fallback;
}
