import type { ClassifiedLine, MarginProfile } from '../../src/types.js';
import { computeCaseFlags } from '../../src/text-utils.js';
import type { RuleContext } from '../../src/rules/types.js';

/** Build a minimal ClassifiedLine for a rule test. */
export function line(text: string, over: Partial<ClassifiedLine> = {}): ClassifiedLine {
  const { isAllCaps, isCaseless } = computeCaseFlags(text);
  return {
    index: 0, page: 1, y: 0, x: null, xEnd: null, text, rawText: text,
    fontSize: null, isBold: false, isAllCaps, isCaseless, blankBefore: 1,
    revisionMark: false, declaredType: null, type: 'action', column: null,
    dualGroupId: null, isContinuation: false, confidence: 0, reason: '',
    ...over,
  };
}

export function ctx(target: ClassifiedLine, over: Partial<RuleContext> = {}): RuleContext {
  const lines = over.lines ?? [target, line('Some action follows.', { blankBefore: 0 })];
  return {
    line: target,
    index: lines.indexOf(target) === -1 ? 0 : lines.indexOf(target),
    lines,
    margins: null,
    textCounts: new Map(),
    ...over,
  };
}

export const MARGINS: MarginProfile = {
  pageWidth: 612, buckets: [], heading: null, action: 0, character: 158.4, dialogue: 72,
  parenthetical: 108, transition: null, transitionRight: null,
  confidence: 1, isDualDialoguePresent: false,
};
