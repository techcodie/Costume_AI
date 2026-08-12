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
