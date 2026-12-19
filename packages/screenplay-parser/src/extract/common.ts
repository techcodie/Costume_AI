import type { ClassifiedLine, ElementType } from '../types.js';
import { computeCaseFlags } from '../text-utils.js';
import type { ExtractedDocument } from './types.js';

export interface LineDraft {
  type: ElementType;
  text: string;
  rawText: string;
  page: number;
  blankBefore: number;
  reason: string;
  confidence: number;
  column?: 'left' | 'right' | null;
  dualGroupId?: string | null;
  isContinuation?: boolean;
  revisionMark?: boolean;
  declaredType?: ElementType | null;
  isBold?: boolean;
}

/**
 * Could this text be a character cue at the head of a dual-dialogue column?
 *
 * A cue is a NAME: no lower case once its extensions are set aside (an
 * exporter may print `(cont'd)` in lower case), and no colon — `SFX:`,
 * `LOCATION:` and `NARRATOR (V.O.): <line>` head the columns of documents that
 * are not two speeches side by side. Caseless scripts carry no case signal
 * and pass on the colon test alone. Used by the PDF and plain-text readers
 * alike, so both decide "is this two speeches?" by one rule.
 */
export function isCueShaped(text: string): boolean {
  const name = text.replace(/\([^)]*\)/g, ' ').trim();
  if (name === '' || name.includes(':')) return false;
  const { isAllCaps, isCaseless } = computeCaseFlags(name);
  return isAllCaps || isCaseless;
}

/**
 * The head of a dual-dialogue column: a cue, judged by its role rather than
 * its letter case.
 *
 * // Dual dialogue opens with two speakers' names side by side. A script that
 * // types its cues `NAME:` (the inline style) or in title case does so in the
 * // dual block too, and refusing the block there lost both speakers and
 * // credited the left-hand name, which sits at the dialogue margin, as a line
 * // of the previous speech.
 *
 * Accepted: anything `isCueShaped` accepts once ONE trailing colon is removed
 * (`MARIA:` — while `LOCATION: The quay.` keeps text after its colon and is
 * still refused), or a short name — one to three capitalised words, an
 * optional parenthetical, no sentence punctuation. Whether the rows beneath
 * make a speech under each name is the caller's test.
 */
export function isDualHeadCue(text: string): boolean {
  const t = text.trim().replace(/\s*:$/, '');
  if (isCueShaped(t)) return true;
  return /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}(?: ?\([^)]*\))?$/u.test(t) && !/[.]$/.test(t);
}

/**
 * Build a ClassifiedLine, filling the geometry fields with the "no geometry"
 * values.
 *
 * fdx and fountain are semantic formats: they name their elements and carry
 * no page layout at all. x/xEnd/y/fontSize are null rather than zero because
 * null means "this format cannot tell us", which is a different claim from
 * "the left edge is at zero points".
 */
export function makeLine(index: number, draft: LineDraft): ClassifiedLine {
  const { isAllCaps, isCaseless } = computeCaseFlags(draft.text);
  return {
    index,
    page: draft.page,
    y: 0,
    x: null,
    xEnd: null,
    text: draft.text,
    rawText: draft.rawText,
    fontSize: null,
    isBold: draft.isBold ?? false,
    isAllCaps,
    isCaseless,
    blankBefore: draft.blankBefore,
    revisionMark: draft.revisionMark ?? false,
    declaredType: draft.declaredType ?? draft.type,
    type: draft.type,
    column: draft.column ?? null,
    dualGroupId: draft.dualGroupId ?? null,
    isContinuation: draft.isContinuation ?? false,
    confidence: draft.confidence,
    reason: draft.reason,
  };
}

/**
 * Assemble normalizedText and the per-line offsets into it.
 *
 * Page furniture is excluded — it is printed by the page, not written by the
 * author, and Scene.charStart/charEnd must not index into it. Excluded lines
 * get offset -1.
 */
export function buildNormalizedText(lines: ClassifiedLine[]): {
  normalizedText: string;
  lineOffsets: number[];
} {
  const offsets: number[] = [];
  const parts: string[] = [];
  let cursor = 0;
  for (const line of lines) {
    if (line.type === 'page_furniture') {
      offsets.push(-1);
      continue;
    }
    offsets.push(cursor);
    parts.push(line.text);
    cursor += line.text.length + 1; // +1 for the joining newline
  }
  return { normalizedText: parts.join('\n'), lineOffsets: offsets };
}

/** Finish an extraction: derive normalizedText, offsets and page count. */
export function finishDocument(
  lines: ClassifiedLine[],
  sceneNumbers: Map<number, string>,
  extra: { revision?: RevisionInfoLike; sceneLengths?: Map<number, number> } = {},
): ExtractedDocument {
  const { normalizedText, lineOffsets } = buildNormalizedText(lines);
  const pageCount = lines.reduce((max, l) => Math.max(max, l.page), 1);
  return {
    lines,
    sceneNumbers,
    sceneLengths: extra.sceneLengths ?? new Map(),
    normalizedText,
    lineOffsets,
    pageCount,
    ...(extra.revision ? { revision: extra.revision } : {}),
  };
}

type RevisionInfoLike = NonNullable<ExtractedDocument['revision']>;
