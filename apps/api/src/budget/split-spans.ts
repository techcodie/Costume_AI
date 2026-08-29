/**
 * Re-examine the spans the model was least sure about, and split them.
 *
 * TRIGGERED ON LOW CONFIDENCE ONLY. `confidence` from the look call reports how
 * well "one outfit" fits the scenes it was handed, so a low value is the signal
 * that the SPAN is wrong rather than that the answer was vague — see
 * docs/parser-design.md §9. Three spans get a second call, not thirty-five.
 *
 * The question asked is closed: here is a span, is it one outfit or more, and
 * where does it change. The model does not choose the character or the range,
 * and any boundary outside the range is dropped and counted before use.
 */
import {
  completeJson, renderSpanSplit, SPAN_SPLIT_PROMPT_VERSION, SPAN_SPLIT_SYSTEM_PROMPT,
  usableChanges,
} from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import { costumeKey, deriveCostumes, type Costume } from './costumes.js';
import { storedLooks } from './service.js';

/**
 * Below this, ask again.
 *
 * 0.5 rather than a tuned value: the point is to catch the spans the model
 * flagged as ill-fitting, and on the real script the three worst sat at 0.18,
 * 0.18 and 0.22 while the bulk sat well above. A threshold picked to isolate a
 * known cluster is a threshold that will not generalise, so this one is
 * deliberately blunt and its effect is reported rather than assumed.
 */
export const LOW_CONFIDENCE = 0.5;

const SPLIT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['oneOutfit', 'changes', 'confidence'],
  properties: {
    oneOutfit: { type: 'boolean', description: 'Same clothes throughout?' },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['atScene', 'reason'],
        properties: {
          atScene: { type: 'integer', description: '1-based POSITION in the list given.' },
          reason: { type: 'string', description: 'What in the text says it changed.' },
        },
      },
    },
    confidence: { type: 'number' },
  },
};

export interface SplitOutcome {
  costumeKey: string;
  character: string;
  sceneCount: number;
  confidenceBefore: number | null;
  oneOutfit: boolean;
  splitAt: { atScene: number; reason: string }[];
  droppedBoundaries: number;
  /** The model's summary flag disagreed with its own list of changes. */
  disagreed: boolean;
  splitConfidence: number | null;
  costUsd: number | null;
  error?: string;
}

export interface SplitRun {
  examined: number;
  split: number;
  newSpans: number;
  costUsd: number | null;
  outcomes: SplitOutcome[];
}

/**
 * Ask about every low-confidence span and return what the model said.
 *
 * DOES NOT WRITE. The caller decides what to do with a split — a costume
 * boundary a director will correct belongs in the operation log, and inventing
 * one here would make it un-correctable in the same motion.
 */
export async function examineLowConfidenceSpans(
  tx: OrgTx,
  input: { scriptId: string; model: string; threshold?: number },
): Promise<SplitRun> {
  const threshold = input.threshold ?? LOW_CONFIDENCE;
  const { scenes } = await loadBreakdown(tx, input.scriptId);
  const byKey = new Map(scenes.map((s) => [s.id, s]));
  const spans = deriveCostumes(scenes);
  const looks = new Map((await storedLooks(tx, input.scriptId)).map((l) => [l.costumeKey, l]));

  const run: SplitRun = { examined: 0, split: 0, newSpans: 0, costUsd: 0, outcomes: [] };

  for (const span of spans) {
    const look = looks.get(span.id);
    const confidence = look?.confidence ?? null;
    // A span with no look has not been asked about at all; a span the model was
    // confident about is not what this exists for. Both are skipped, and a
    // one-scene span cannot contain a change.
    if (confidence === null || confidence >= threshold) continue;
    if (span.sceneRowIds.length < 2) continue;

    run.examined += 1;
    const spanScenes = span.sceneRowIds
      .map((k) => byKey.get(k))
      .filter((s): s is NonNullable<typeof s> => s !== undefined)
      .map((s) => ({ slug: s.slug, body: s.body }));

    const { text } = renderSpanSplit({ character: span.character, scenes: spanScenes });
    const result = await completeJson({
      model: input.model,
      system: SPAN_SPLIT_SYSTEM_PROMPT,
      user: text,
      schemaName: 'span_split',
      schema: SPLIT_JSON_SCHEMA,
      maxOutputTokens: 600,
    });
    if (run.costUsd !== null && result.costUsd !== null) run.costUsd += result.costUsd;
    else if (result.costUsd === null) run.costUsd = null;

    const answer = result.json as {
      oneOutfit?: boolean; changes?: { atScene: number; reason: string }[]; confidence?: number;
    } | null;
    if (result.providerError !== undefined || answer === null) {
      run.outcomes.push({
        costumeKey: span.id, character: span.character, sceneCount: span.sceneRowIds.length,
        confidenceBefore: confidence, oneOutfit: true, splitAt: [], droppedBoundaries: 0,
        disagreed: false, splitConfidence: null, costUsd: result.costUsd,
        error: result.providerError ?? 'no answer',
      });
      continue;
    }

    const { kept, dropped, disagreed } = usableChanges(
      { oneOutfit: answer.oneOutfit ?? true, changes: answer.changes ?? [] },
      span.sceneRowIds.length,
    );
    if (kept.length > 0) {
      run.split += 1;
      run.newSpans += kept.length;
    }
    run.outcomes.push({
      costumeKey: span.id,
      character: span.character,
      sceneCount: span.sceneRowIds.length,
      confidenceBefore: confidence,
      oneOutfit: kept.length === 0,
      splitAt: kept,
      droppedBoundaries: dropped,
      disagreed,
      splitConfidence: answer.confidence ?? null,
      costUsd: result.costUsd,
    });
  }

  return run;
}

/**
 * Apply the model's boundaries to a span, producing sub-spans.
 *
 * Pure, so the outcome can be inspected before anything is written. Each
 * sub-span keeps the parent's character and carries the rule that made it, so a
 * director looking at it can see it was a model judgement rather than an
 * explicit line in the script.
 */
export function applySplit(
  span: Costume, changes: readonly { atScene: number; reason: string }[],
): Costume[] {
  if (changes.length === 0) return [span];
  const bounds = [...changes].map((c) => c.atScene - 1).sort((a, b) => a - b);
  const out: Costume[] = [];
  let from = 0;
  for (const bound of [...bounds, span.sceneRowIds.length]) {
    const keys = span.sceneRowIds.slice(from, bound);
    if (keys.length === 0) { from = bound; continue; }
    out.push({
      ...span,
      // Extent-sensitive, like every other costume key — a sub-span must not
      // inherit the parent's identity and with it the parent's outfit.
      id: costumeKey(span.character, keys),
      sceneRowIds: keys,
      // Cleared: the parent's outfit described a span that no longer exists.
      garments: [],
      startedBy: from === 0 ? span.startedBy : 'costume.split.model_judged.v1',
      source: 'derived',
    });
    from = bound;
  }
  return out;
}
