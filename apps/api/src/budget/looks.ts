/**
 * Ask the model ONE question per costume: what is this outfit?
 *
 * The span is decided before the model is involved — character from the
 * parser's roster, boundaries from explicit evidence in the text — so this call
 * has exactly one job and cannot get the cast or the continuity wrong.
 *
 * Validated before it is written. An outfit with more items than an outfit can
 * have, or one garment named twice, is REFUSED and stored with status
 * `invalid` rather than costed: the whole point of moving to this unit was that
 * the previous one produced an eighteen-item "outfit", and a guard that runs
 * after the number reaches a panel is not a guard.
 */
import {
  checkLook, completeJson, costOf, estimateTokens, isOpenAiModel, LOOK_PROMPT_VERSION,
  LOOK_SYSTEM_PROMPT, MAX_OUTFIT_ITEMS, MEASURED_OUTPUT_TOKENS_PER_SCENE, renderLook,
} from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import { deriveCostumes, type Costume } from './costumes.js';
import { userBoundaries } from './service.js';

/**
 * What re-asking a set of costumes would cost, before it runs.
 *
 * Same estimator and price table as the real call, for the same reason the
 * analyse gate uses them: a second projection drifts from what is billed and
 * the drift only shows up on the invoice.
 */
export async function projectLooks(
  tx: OrgTx, input: { scriptId: string; model: string; only?: readonly string[] },
): Promise<{ costumes: number; inputTokens: number; outputTokens: number; costUsd: number | null }> {
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const byKey = new Map(scenes.map((s) => [s.id, s]));
  const boundaries = await userBoundaries(tx, input.scriptId, scenes, log);
  const all = deriveCostumes(scenes, boundaries);
  const wanted = input.only === undefined ? null : new Set(input.only);
  const costumes = wanted === null ? all : all.filter((c) => wanted.has(c.id));

  let inputTokens = 0;
  for (const costume of costumes) {
    const spanScenes = costume.sceneKeys
      .map((k) => byKey.get(k))
      .filter((s): s is NonNullable<typeof s> => s !== undefined)
      .map((s) => ({ slug: s.slug, body: s.body }));
    if (spanScenes.length === 0) continue;
    const { text } = renderLook({ character: costume.character, scenes: spanScenes });
    inputTokens += estimateTokens(LOOK_SYSTEM_PROMPT) + estimateTokens(text);
  }
  const outputTokens = costumes.length * MEASURED_OUTPUT_TOKENS_PER_SCENE;
  return {
    costumes: costumes.length,
    inputTokens,
    outputTokens,
    // Null for a model with no price on file. UNKNOWN, never free.
    costUsd: isOpenAiModel(input.model)
      ? costOf(input.model, { inputTokens, outputTokens })
      : null,
  };
}

/** OpenAI strict mode: every property required, no extras. */
const LOOK_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'notes', 'confidence'],
  properties: {
    items: {
      type: 'array',
      description: `The pieces of this ONE outfit. At most ${MAX_OUTFIT_ITEMS}. Never a price.`,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['item', 'complexity', 'sourcing'],
        properties: {
          item: { type: 'string', description: 'One garment, few words.' },
          complexity: { type: 'string', enum: ['simple', 'standard', 'complex', 'specialist'] },
          sourcing: { type: 'string', enum: ['rent', 'make', 'either'] },
        },
      },
    },
    notes: { type: 'string', description: 'One sentence for a designer. "" when nothing to add.' },
    confidence: { type: 'number', description: '0 to 1.' },
  },
};

export interface LookRun {
  costumes: number;
  called: number;
  ok: number;
  invalid: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  truncatedChars: number;
  violations: { costumeKey: string; code: string; detail: string }[];
}

/**
 * Derive the spans, ask once per span, write the answers.
 *
 * Sequential rather than concurrent: the shared pacer already spaces calls, and
 * a burst of 35 would spend the whole per-run budget before the first 429 could
 * slow anything down.
 */
export async function runLooks(
  tx: OrgTx,
  input: {
    orgId: string; scriptId: string; model: string;
    /** Restrict to these costume keys. Undefined means every costume. */
    only?: readonly string[];
  },
): Promise<LookRun> {
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const byKey = new Map(scenes.map((s) => [s.id, s]));
  const boundaries = await userBoundaries(tx, input.scriptId, scenes, log);
  const all = deriveCostumes(scenes, boundaries);
  // After a split the sub-spans are new costumes with new keys, and only they
  // need asking. Re-asking all 35 to pick up two is money nobody agreed to
  // spend — the same rule as the analyse gate's default scope.
  const wanted = input.only === undefined ? null : new Set(input.only);
  const costumes = wanted === null ? all : all.filter((c) => wanted.has(c.id));

  const run: LookRun = {
    costumes: costumes.length, called: 0, ok: 0, invalid: 0, failed: 0,
    inputTokens: 0, outputTokens: 0, costUsd: isOpenAiModel(input.model) ? 0 : null,
    truncatedChars: 0, violations: [],
  };

  for (const costume of costumes) {
    const spanScenes = costume.sceneKeys
      .map((k) => byKey.get(k))
      .filter((s): s is NonNullable<typeof s> => s !== undefined)
      .map((s) => ({ slug: s.slug, body: s.body }));
    if (spanScenes.length === 0) continue;

    const { text, truncatedChars } = renderLook({ character: costume.character, scenes: spanScenes });
    run.truncatedChars += truncatedChars;
    run.called += 1;

    const result = await completeJson({
      model: input.model,
      system: LOOK_SYSTEM_PROMPT,
      user: text,
      schemaName: 'costume_look',
      schema: LOOK_JSON_SCHEMA,
      // One outfit is small. Sized from the schema rather than the span: a
      // 30-scene span does not produce a longer answer than a 3-scene one.
      maxOutputTokens: 700,
    });

    run.inputTokens += result.inputTokens;
    run.outputTokens += result.outputTokens;
    if (run.costUsd !== null && result.costUsd !== null) run.costUsd += result.costUsd;
    else if (result.costUsd === null) run.costUsd = null;

    const look = result.json as {
      items?: { item: string; complexity: string; sourcing: string }[];
      notes?: string; confidence?: number;
    } | null;

    let status: 'ok' | 'failed' | 'invalid' = 'ok';
    /*
     * The refusal and its reason are written together.
     *
     * They used to live only in the HTTP response of the run that produced
     * them, so a refused look reached the panel as a bare "refused" — which
     * reads as a defect in the SCRIPT. Every refusal seen so far is a defect in
     * OUR output, and telling a director otherwise sends them to read a
     * screenplay for a problem that is not in it.
     */
    let violations: { code: string; field: string; detail: string }[] = [];
    if (result.providerError !== undefined || look === null) {
      status = 'failed';
      run.failed += 1;
      violations = [{
        code: 'provider_failed',
        field: '',
        detail: result.providerError ?? 'the provider returned no answer',
      }];
    } else {
      const check = checkLook(look, { maxItems: MAX_OUTFIT_ITEMS });
      if (!check.ok) {
        status = 'invalid';
        run.invalid += 1;
        violations = check.violations.map((v) => ({
          code: v.code, field: v.field, detail: v.detail,
        }));
        for (const v of check.violations) {
          run.violations.push({ costumeKey: costume.id, code: v.code, detail: v.detail });
        }
      } else {
        run.ok += 1;
      }
    }

    await writeLook(tx, input, costume, {
      items: look?.items ?? [],
      notes: look?.notes ?? null,
      confidence: look?.confidence ?? null,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd: result.costUsd,
      truncatedChars,
      status,
      violations,
    });
  }

  return run;
}

async function writeLook(
  tx: OrgTx,
  input: { orgId: string; scriptId: string; model: string },
  costume: Costume,
  row: {
    items: unknown[]; notes: string | null; confidence: number | null;
    inputTokens: number; outputTokens: number; costUsd: number | null;
    truncatedChars: number; status: 'ok' | 'failed' | 'invalid';
    violations: { code: string; field: string; detail: string }[];
  },
): Promise<void> {
  // Supersede rather than delete. One current row per costume is a unique
  // partial index; the history stays queryable.
  await tx`
    update costume_looks set is_current = false
    where is_current and script_id = ${input.scriptId}::uuid
      and costume_key = ${costume.id}`;
  await tx`
    insert into costume_looks (
      org_id, script_id, costume_key, "character", scene_keys, items, notes, confidence,
      provider, model, prompt_version, input_tokens, output_tokens, cost_usd,
      truncated_chars, status, violations
    ) values (
      ${input.orgId}::uuid, ${input.scriptId}::uuid, ${costume.id}, ${costume.character},
      ${tx.array(costume.sceneKeys)}, ${tx.json(row.items as never)}, ${row.notes},
      ${row.confidence}, 'openai', ${input.model}, ${LOOK_PROMPT_VERSION},
      ${row.inputTokens}, ${row.outputTokens}, ${row.costUsd},
      ${row.truncatedChars}, ${row.status}, ${tx.json(row.violations as never)}
    )`;
}
