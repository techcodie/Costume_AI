import type { ClassifiedLine, ElementType, HeaderStyle, MarginProfile } from '../types.js';
import { decideBoundary, type BoundaryDecision } from '../rules/registry.js';
import { onScreenTextKeyword } from '../rules/nonSplitters.js';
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
/** slug.scenekeyword.v1's number: `SCENE 12`, `SC. 12`, `Sc 4`, `SCENE NO. 12`. */
const RE_SCENE_KEYWORD_LINE = /^(?:SCENE|SC\.?)\s*(?:NO\.?\s*)?\d{1,3}[A-Z]?\b/i;
/** A heading by its INT/EXT token, optionally numbered. */
const RE_INTEXT_TOKEN_FIRST =
  /^(?:\d{1,3}[A-Z]?[.)]?\s+)?(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\.?\s*\/\s*E|INT|EXT|EST)(?=[\s.]|$)/i;

/**
 * Is this line a scene heading's own text, or the keyword line above one?
 *
 * // A scene heading starts a scene; it is never a speaker's name. `SCENE 1`
 * // typed alone above `INT. FLAT – NIGHT` is the first line of a two-line
 * // heading, and the heading line under it is not its speech.
 *
 * Content-only classification types an all-caps line with an adjacent next
 * line as a cue. A flush-left `SCENE 1` directly above its heading is exactly
 * that, so the keyword line became a cast member and the heading its
 * dialogue — and neither was offered to the boundary rules, which only read
 * action. Not a vote on the style: it only stops these lines being typed as
 * speech, so the rules can read them.
 */
function isHeadingText(text: string): boolean {
  const t = text.replace(/\s+/g, ' ').trim();
  return RE_SCENE_KEYWORD_LINE.test(t) || RE_INTEXT_TOKEN_FIRST.test(t);
}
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
      } else if (isHeadingText(line.text) && !isDisabled('classify:heading-not-cue')) {
        type = 'action';
        confidence = 0.5;
        signals.push('rule:heading-text.content.v1');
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

    const dual = line.dualGroupId !== null && line.column !== null && !isDisabled('classify:dual-own-column');
    const next = dual ? nextInColumn(lines, i) : nextBodyLine(lines, i);
    if (next !== null && (next.type === 'dialogue' || next.type === 'parenthetical')) continue;

    line.type = 'super';
    line.confidence = 0.9;
    const end = dual ? 'end-of-column' : 'end-of-document';
    line.reason = `${line.reason} + demoted:cue.nospeech.v1(next=${next?.type ?? end})`;
  }
}

/**
 * The next line of a DUAL-DIALOGUE cue's own column, or null when its block
 * ends first.
 *
 * // Dual dialogue sets two speeches side by side, each column complete: its
 * // cue at the top, its lines beneath. Read row by row the columns
 * // interleave, so the line after the LEFT cue in reading order is the RIGHT
 * // cue — and asking "what follows this cue?" of reading order demoted every
 * // left-hand speaker to on-screen text. The speech under a dual cue is in its
 * // own column.
 *
 * The corpus fixture pdf-dual-dialogue could not show it: its left-hand
 * speakers also speak single-column in the same scene, so the cast came out
 * right with both left cues demoted.
 */
function nextInColumn(lines: ClassifiedLine[], i: number): ClassifiedLine | null {
  const cue = lines[i];
  if (!cue) return null;
  for (let j = i + 1; j < lines.length; j += 1) {
    const line = lines[j];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    if (line.dualGroupId !== cue.dualGroupId) return null;
    if (line.column === cue.column) return line;
  }
  return null;
}

/**
 * A cue whose name announces on-screen text is not a character — and the card
 * beneath it is nobody's line.
 *
 * // Screenplay convention: SUPER, TITLE CARD, CAPTION, CHYRON, LOWER THIRD,
 * // INSERT, SIGN... introduce text printed on the picture. A writer who centres
 * // a card types the keyword in the cue column and the card's words in the
 * // dialogue column — or the inline form `SUPER: <card>` — and the result is a
 * // cue and a speech in every respect except meaning. Nobody is called SUPER.
 *
 * `demoteCuesWithoutSpeech` cannot see this shape: there IS text under the
 * keyword, so by its structural test somebody speaks. This is the one place a
 * vocabulary is the right signal, because the keyword is not a name — it is
 * the word that says "this is not a name". The vocabulary is ON_SCREEN_TEXT,
 * the list NON_SPLITTERS already uses for the same words at the action margin.
 *
 * THE CARD GOES TOO. Left as `dialogue`, the card text would be counted to the
 * PREVIOUS speaker, because speech runs to the next cue — the shot's date card
 * would become a line somebody says.
 *
 * Runs on every format, because Final Draft and Fountain DECLARE the keyword
 * a Character element and the card Dialogue. A declared type is evidence,
 * not gospel; the override is recorded in the reason.
 */
export function demoteOnScreenTextCues(lines: ClassifiedLine[]): void {
  if (isDisabled('classify:onscreen-keyword')) return;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || line.type !== 'character') continue;
    if (onScreenTextKeyword(line.text) === null) continue;

    line.type = 'super';
    line.confidence = 0.9;
    line.reason = `${line.reason} + demoted:cue.onscreen.v1`;
    for (const j of speechOf(lines, i)) {
      const card = lines[j];
      if (!card) continue;
      card.type = 'super';
      card.confidence = 0.9;
      card.reason = `${card.reason} + demoted:cue.onscreen.v1(card-under-keyword)`;
    }
  }
}

/**
 * The indices of the speech a cue introduces: the parentheticals and dialogue
 * that follow it, up to the first line that is neither.
 *
 * // Dual dialogue sets two speeches side by side, each column complete — its
 * // cue at the top, its lines beneath. In reading order the columns
 * // interleave, so a dual cue's speech is the lines of ITS OWN column in its
 * // own block, and the block's end is the speech's end.
 */
function speechOf(lines: ClassifiedLine[], i: number): number[] {
  const cue = lines[i];
  if (!cue) return [];
  const out: number[] = [];
  for (let j = i + 1; j < lines.length; j += 1) {
    const line = lines[j];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    if (cue.dualGroupId !== null && cue.column !== null) {
      if (line.dualGroupId !== cue.dualGroupId) break;
      if (line.column !== cue.column) continue;
    }
    if (line.type !== 'dialogue' && line.type !== 'parenthetical') break;
    out.push(j);
  }
  return out;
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
