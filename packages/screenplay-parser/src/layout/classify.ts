import type { ClassifiedLine, ElementType, HeaderStyle, MarginProfile } from '../types.js';
import { decideBoundary, type BoundaryDecision } from '../rules/registry.js';
import type { MarginNumberInfo } from '../rules/types.js';
import { isDisabled } from '../mutation.js';
import { bucketOf, BUCKET_TOLERANCE } from './margins.js';

/**
 * Assign an element type to every line from margin bucket, case, blankBefore
 * and any declared type.
 *
 * SLUGLINE DETECTION IS NOT PART OF classifyLines. A line at the action margin
 * comes back as 'action' even when it is obviously a scene heading;
 * promoteSluglines at the bottom of this file does the promotion once the
 * winning header style is known, so every boundary is attributable to exactly
 * one named rule.
 */

const RE_PAREN = /^\(.*\)$/;
const RE_TRANSITION_TAIL = /\bTO:$/;
const FIXED_TRANSITIONS = new Set(['FADE IN:', 'FADE OUT.', 'FADE OUT', 'FADE TO BLACK.', 'THE END']);

export interface ClassifyResult {
  /** True when classification fell back to content rules only. */
  usedContentFallback: boolean;
}

function looksLikeTransition(line: ClassifiedLine): boolean {
  const upper = line.text.toUpperCase();
  if (FIXED_TRANSITIONS.has(upper)) return true;
  return (line.isAllCaps || line.isCaseless) && RE_TRANSITION_TAIL.test(upper);
}

/**
 * Classify with geometry.
 *
 * The margin bucket leads and content is corroboration, because column is the
 * only signal that survives a caseless script. Each line records every signal
 * that fired in {@link ClassifiedLine.reason} — when a costume director
 * reports a missing scene, that string is how we find out which rule did it.
 */
export function classifyLines(
  lines: ClassifiedLine[],
  profile: MarginProfile,
): ClassifyResult {
  const useGeometry = profile.confidence >= 0.5;

  // Ordinal position within each dual column. A dual block is a tiny, highly
  // constrained structure — a human reads it positionally, not statistically —
  // and it is far too small for peak detection or role ordering to work on.
  // Per-block margin derivation is the general form of this and may be worth
  // building if we ever meet an inserted document set in its own block, a
  // letter or a telegram. Not built speculatively.
  const dualOrdinal = new Map<string, number>();
  const ordinalOf = new Map<number, number>();
  for (const line of lines) {
    if (line.dualGroupId === null) continue;
    const key = `${line.dualGroupId}|${line.column ?? '?'}`;
    const next = dualOrdinal.get(key) ?? 0;
    ordinalOf.set(line.index, next);
    dualOrdinal.set(key, next + 1);
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;

    if (line.dualGroupId !== null) {
      const ordinal = ordinalOf.get(line.index) ?? 0;
      const isParen = RE_PAREN.test(line.text);
      line.type = ordinal === 0 ? 'character' : isParen ? 'parenthetical' : 'dialogue';
      // High confidence: this is a structural fact about the form, not an
      // inference. The first line of a dual column IS the cue.
      line.confidence = 0.95;
      line.reason = `dual:ordinal + column:${line.column ?? '?'} + index:${ordinal}`;
      continue;
    }

    const signals: string[] = [];
    let type: ElementType = 'action';
    let confidence = 0.5;

    const previous = previousBodyLine(lines, i);
    const inDialogueRun =
      previous !== null &&
      (previous.type === 'character' ||
        previous.type === 'dialogue' ||
        previous.type === 'parenthetical');

    if (useGeometry) {
      const bucket = bucketOf(line.x, profile);
      if (bucket !== null) signals.push(`margin:${bucket}`);
      if (line.isAllCaps) signals.push('allcaps');
      if (line.isCaseless) signals.push('caseless');
      if (line.blankBefore > 0) signals.push(`blankBefore:${line.blankBefore}`);

      // Flush-right transitions are keyed on the RIGHT edge; their left edges
      // differ from each other by the length of the string.
      if (
        profile.transitionRight !== null &&
        line.xEnd !== null &&
        Math.abs(line.xEnd - profile.transitionRight) <= BUCKET_TOLERANCE &&
        looksLikeTransition(line)
      ) {
        type = 'transition';
        confidence = 0.9;
        signals.push('rule:transition.rightedge.v1');
      } else if (bucket === 'parenthetical' && RE_PAREN.test(line.text)) {
        type = 'parenthetical';
        confidence = 0.95;
        signals.push('rule:paren.margin.v1');
      } else if (bucket === 'parenthetical' && inDialogueRun) {
        // A wrapped parenthetical continuation: same column, no leading '('
        // because the bracket opened three lines above.
        type = 'parenthetical';
        confidence = 0.7;
        signals.push('rule:paren.wrapped.v1');
      } else if (bucket === 'character') {
        type = 'character';
        confidence = line.isAllCaps || line.isCaseless ? 0.95 : 0.6;
        signals.push('rule:character.margin.v1');
      } else if (bucket === 'dialogue') {
        type = 'dialogue';
        confidence = inDialogueRun ? 0.95 : 0.75;
        signals.push('rule:dialogue.margin.v1');
      } else if (bucket === null && RE_PAREN.test(line.text) && inDialogueRun) {
        // A document with only one or two parentheticals never forms a peak,
        // so the margin clusterer has no bucket to offer. Bracketed text
        // inside a dialogue run is a parenthetical regardless.
        type = 'parenthetical';
        confidence = 0.75;
        signals.push('rule:paren.nopeak.v1');
      } else if (bucket === 'action' || bucket === null) {
        type = looksLikeTransition(line) ? 'transition' : 'action';
        confidence = bucket === null ? 0.4 : 0.8;
        signals.push(bucket === null ? 'rule:action.nobucket.v1' : 'rule:action.margin.v1');
      } else {
        type = 'action';
        signals.push('rule:action.default.v1');
      }
    } else {
      // Content-only fallback. Used when the margin profile did not separate
      // cleanly, or when the document is flush-left and has no x at all.
      signals.push('fallback:content-only');
      if (line.isAllCaps) signals.push('allcaps');
      if (line.isCaseless) signals.push('caseless');
      if (looksLikeTransition(line)) {
        type = 'transition';
        confidence = 0.6;
        signals.push('rule:transition.content.v1');
      } else if (RE_PAREN.test(line.text) && inDialogueRun) {
        type = 'parenthetical';
        confidence = 0.6;
        signals.push('rule:paren.content.v1');
      } else if (line.isAllCaps && !inDialogueRun && nextIsAdjacent(lines, i)) {
        type = 'character';
        confidence = 0.5;
        signals.push('rule:character.content.v1');
      } else if (inDialogueRun) {
        type = 'dialogue';
        confidence = 0.5;
        signals.push('rule:dialogue.content.v1');
      } else {
        type = 'action';
        confidence = 0.4;
        signals.push('rule:action.content.v1');
      }
    }

    // Preserve facts an earlier stage established. isContinuation is set by
    // cleanup when a (MORE)/(CONT'D) pair straddles a page break, and the
    // audit trail has to keep saying so.
    if (line.isContinuation) signals.push('contd-resumes-after-page-break');
    if (line.dualGroupId !== null) signals.push(`dual:${line.column ?? '?'}`);

    line.type = type;
    line.confidence = confidence;
    line.reason = signals.join(' + ');
  }

  demoteCuesWithoutSpeech(lines);

  return { usedContentFallback: !useGeometry };
}

/**
 * A character cue with nothing spoken under it is not a character cue.
 *
 * // A cue and the speech beneath it are ONE unit of screenplay format: the cue
 * // exists solely to attribute the dialogue that follows. Text set at the
 * // character margin with no speech under it is therefore not a person — it is
 * // text that appears on screen: a superimposed date, a location card, a
 * // chyron, a subtitle, a shop sign or a name plate read in shot.
 *
 * WHY THIS IS STRUCTURAL AND NOT A WORD LIST. The instinct on finding
 * `NOVEMBER 3, 1991` in a cast list is to reject things that look like dates.
 * That fixes one document. The same script sets a taxi driver's name plate,
 * a jeweller's shopfront and a production-company card in the same column, and
 * a name plate reads EXACTLY like a character cue — it is a person's name in
 * caps. No vocabulary can separate those, because the words are genuinely
 * identical to a cue's words. What separates them is that nobody speaks.
 *
 * NON_SPLITTERS cannot do this job either, despite already holding SUPER and
 * TITLE CARD: that list is consulted only for lines offered to the boundary
 * rules, and only 'action' and 'unknown' lines are ever offered. A line at the
 * character margin never reaches it.
 *
 * A PARENTHETICAL COUNTS AS SPEECH for this purpose. `VESNA` followed by
 * `(silent, staring)` and nothing else is a real cue — a wryly belongs to a
 * character and to nothing else, and that character is in the scene and needs
 * a costume. A super never carries one.
 */
function demoteCuesWithoutSpeech(lines: ClassifiedLine[]): void {
  if (isDisabled('classify:cue-nospeech')) return;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || line.type !== 'character') continue;

    const next = nextBodyLine(lines, i);
    if (next !== null && (next.type === 'dialogue' || next.type === 'parenthetical')) continue;

    line.type = 'super';
    line.confidence = 0.9;
    line.reason = `${line.reason} + demoted:cue.nospeech.v1(next=${next?.type ?? 'end-of-document'})`;
  }
}

/**
 * The next line that is part of the script rather than the page.
 *
 * Page furniture is skipped rather than treated as an interruption: a cue at
 * the foot of a page is followed by a page number and a `CONTINUED:` before
 * its dialogue resumes, and treating that as "nothing spoken" would delete a
 * real character at every page break.
 */
function nextBodyLine(lines: ClassifiedLine[], i: number): ClassifiedLine | null {
  for (let j = i + 1; j < lines.length; j += 1) {
    const line = lines[j];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    return line;
  }
  return null;
}

function previousBodyLine(lines: ClassifiedLine[], i: number): ClassifiedLine | null {
  for (let j = i - 1; j >= 0; j -= 1) {
    const line = lines[j];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    // A blank line closes a dialogue run.
    return (lines[i]?.blankBefore ?? 0) > 0 ? null : line;
  }
  return null;
}

/** True when the next body line follows with no blank line between. */
function nextIsAdjacent(lines: ClassifiedLine[], i: number): boolean {
  const next = lines[i + 1];
  return next !== undefined && next.blankBefore === 0;
}

/**
 * Promote lines the boundary rules claim from 'action' to 'slugline'.
 *
 * Runs AFTER profiling, because a rule only applies under the winning style.
 * Classification proper cannot do this: it sees one line at a time and the
 * style is a property of the whole document.
 */
export function promoteSluglines(
  lines: ClassifiedLine[],
  style: HeaderStyle,
  margins: MarginProfile | null,
  textCounts: Map<string, number>,
  shapeCounts: Map<string, number>,
  marginNumbers?: Map<number, MarginNumberInfo>,
  bodyRightEdge?: number,
): Map<number, BoundaryDecision> {
  const boundaries = new Map<number, BoundaryDecision>();
  if (style === 'none') return boundaries;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    // Only content that classification left as action or unknown is a
    // candidate. A line already identified as dialogue by its column is not a
    // scene heading however much it looks like one — this is what keeps the
    // quoted slugline in text-dialogue-mentions.txt out of the boundary set.
    if (line.type !== 'action' && line.type !== 'unknown') continue;

    const decision = decideBoundary(
      {
        line, index: i, lines, margins, textCounts, shapeCounts,
        ...(marginNumbers ? { marginNumbers } : {}),
        ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }),
      },
      style,
    );
    if (!decision) continue;
    line.type = 'slugline';
    line.confidence = decision.match.confidence;
    line.reason = `${line.reason} + promoted:${decision.ruleId}`;
    boundaries.set(i, decision);
  }
  return boundaries;
}
