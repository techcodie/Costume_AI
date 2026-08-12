/**
 * Diagnostics: why a line did — or did not — become a scene boundary.
 *
 * THE MISSING SCENE IS THE FAILURE THAT MATTERS. A wrong scene is visible in
 * the output and someone will report it; a scene that never appeared is
 * invisible, and the costume director finds it in week three. "Why did line
 * 412 not become a boundary?" is the question this file exists to answer, and
 * the answer is almost always a guard rejecting the line for a reason nobody
 * would guess from reading the line.
 *
 * So the reasons are PRINTED, not inferred. Every decline comes from the rule
 * that made it, via the decline sink in rules/types.ts, running the same
 * `test()` the parser ran.
 */

import type { ClassifiedLine, HeaderStyle, MarginProfile, ParseResult, Scene } from './types.js';
import {
  explainBoundary,
  type BoundaryDecision,
  type RuleVerdict,
} from './rules/registry.js';
import { buildShapeCounts, buildTextCounts, computeBodyRightEdge } from './profile.js';

export interface LineExplanation {
  line: ClassifiedLine;
  /**
   * Was the line offered to the rules at all?
   *
   * Classification runs FIRST, and only lines it left as `action` or `unknown`
   * reach the rule set. That gate is the answer more often than any rule is:
   * a line sitting in the dialogue column is not a scene heading however
   * exactly it is shaped like one.
   */
  offeredToRules: boolean;
  /** Why not, when it was not. */
  gate: string | null;
  /** Set when the line was removed before classification even saw it. */
  removedAs: string | null;
  nonSplitter: { token: string; trailingHeading: string | null } | null;
  verdicts: RuleVerdict[];
  decision: BoundaryDecision | null;
  style: HeaderStyle;
  margins: MarginProfile | null;
}

/** Lines either side, so a decision can be read in the context that made it. */
export interface Neighbourhood {
  from: number;
  to: number;
  lines: ClassifiedLine[];
}

export function neighbourhood(
  result: ParseResult,
  index: number,
  radius = 4,
): Neighbourhood {
  const from = Math.max(0, index - radius);
  const to = Math.min(result.lines.length - 1, index + radius);
  return { from, to, lines: result.lines.slice(from, to + 1) };
}

/**
 * Why this line is, or is not, a boundary.
 *
 * `result.lines` are POST-promotion, so a line that became a scene now reads
 * `type: 'slugline'` — which the eligibility gate would report as ineligible
 * if taken at face value. The `promoted:` marker classification leaves in
 * `reason` is what distinguishes "was promoted by a rule" from "was never
 * offered to one".
 */
export function explainLine(result: ParseResult, index: number): LineExplanation | null {
  const line = result.lines[index];
  if (!line) return null;

  const style = result.profile.style;
  const margins = result.profile.margins;
  const textCounts = buildTextCounts(result.lines);
  const shapeCounts = buildShapeCounts(result.lines);
  const bodyRightEdge = computeBodyRightEdge(result.lines);
  const marginNumbers = result.diagnostics?.marginNumbers;

  const promoted = line.reason.includes('promoted:');
  let removedAs: string | null = null;
  let gate: string | null = null;
  let offeredToRules = true;

  if (line.type === 'page_furniture' || line.type === 'title_page') {
    removedAs = line.type === 'title_page' ? 'title page' : 'page furniture';
    gate = `removed as ${removedAs} — ${line.reason || 'no mechanism recorded'}`;
    offeredToRules = false;
  } else if (!promoted && line.type !== 'action' && line.type !== 'unknown') {
    gate =
      `classified as ${line.type} before the rules ran, and only action/unknown lines ` +
      `are offered to them — ${line.reason || 'no signals recorded'}`;
    offeredToRules = false;
  }

  const explanation = explainBoundary(
    {
      line,
      index,
      lines: result.lines,
      margins,
      textCounts,
      shapeCounts,
      ...(marginNumbers ? { marginNumbers } : {}),
      ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }),
    },
    style,
  );

  return {
    line,
    offeredToRules,
    gate,
    removedAs,
    nonSplitter: explanation.nonSplitter,
    verdicts: explanation.verdicts,
    // A rule firing here is hypothetical when the line never reached the rules.
    decision: offeredToRules ? explanation.decision : null,
    style,
    margins,
  };
}

/** The scene whose heading is this line, if any. */
export function sceneAtLine(result: ParseResult, index: number): Scene | null {
  for (const scene of result.scenes) {
    if (scene.lineStart <= index && index <= scene.lineEnd) return scene;
  }
  return null;
}

/** Which margin bucket a line's left edge falls in, named. */
export function marginBucket(line: ClassifiedLine, margins: MarginProfile | null): string {
  if (line.x === null) return 'no geometry';
  if (margins === null) return 'no margin profile';
  const named: [string, number | null][] = [
    ['action', margins.action],
    ['dialogue', margins.dialogue],
    ['character', margins.character],
    ['parenthetical', margins.parenthetical],
    ['transition', margins.transition],
  ];
  let best: string | null = null;
  let bestGap = Infinity;
  for (const [name, x] of named) {
    if (x === null) continue;
    const gap = Math.abs(line.x - x);
    if (gap < bestGap) {
      best = name;
      bestGap = gap;
    }
  }
  if (best === null) return 'no buckets resolved';
  // 10.8pt is BUCKET_TOLERANCE: a line and a tab stop within a character
  // and a half of each other are the same column.
  return bestGap <= 10.8 ? `${best} (${bestGap.toFixed(1)}pt off)` : `none (nearest ${best}, ${bestGap.toFixed(1)}pt off)`;
}
