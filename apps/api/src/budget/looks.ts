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

/**
 * HOW MANY TIMES A REFUSED LOOK IS ASKED BEFORE IT IS REPORTED AS UNCOSTABLE.
 *
 * `gpt-5-nano` cannot take `temperature: 0`, so its output is a draw. Four
 * looks refused on one run came back compliant on the next, with no code
 * change — the panel had been reporting a sampling outcome as a property of
 * the script. Three is the smallest number that can show a majority, the same
 * reason the span-split detector uses it.
 *
 * THIS IS NOT RETRY-UNTIL-GREEN. All N draws are taken even after one is
 * accepted, and the count is reported. Stopping at the first pass would be the
 * flaky-test wrong-green with a label on it: it converts "the model is
 * unreliable here" into "this look is fine", silently, and the more unreliable
 * the model the more often it would appear to succeed.
 *
 * The count is the deliverable. `refused 3 of 3` is a finding about the
 * script — there is something here the validator will not accept. `refused 1
 * of 3` is a finding about the model, and the script is blameless.
 */
export const LOOK_DRAWS = 3;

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
  /** Costumes that took more than one draw because the first was refused. */
  redrawn: number;
  /** Of those, how many were still refused on every draw. */
  refusedEveryDraw: number;
}

/** One draw: what came back, and whether we would accept it. */
interface Draw {
  status: 'ok' | 'failed' | 'invalid';
  look: { items?: { item: string; complexity: string; sourcing: string }[];
    notes?: string; confidence?: number; } | null;
  violations: { code: string; field: string; detail: string }[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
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
    truncatedChars: 0, violations: [], redrawn: 0, refusedEveryDraw: 0,
  };

  for (const costume of costumes) {
    const spanScenes = costume.sceneKeys
      .map((k) => byKey.get(k))
      .filter((s): s is NonNullable<typeof s> => s !== undefined)
      .map((s) => ({ slug: s.slug, body: s.body }));
    if (spanScenes.length === 0) continue;

    const { text, truncatedChars } = renderLook({ character: costume.character, scenes: spanScenes });
    run.truncatedChars += truncatedChars;

    /*
     * ONE DRAW, AND N ONLY IF THE FIRST IS REFUSED.
     *
     * Drawing N times for every costume would triple the bill to measure
     * something that is only in question when the validator objects. Drawing
     * once and stopping is what produced a panel reporting a coin toss. So:
     * one draw normally, the full N the moment one comes back refused, and
     * every one of those N taken even after a later draw is accepted.
     */
    const draws: Draw[] = [await drawLook(input.model, text)];
    if (draws[0]?.status !== 'ok') {
      run.redrawn += 1;
      for (let i = 1; i < LOOK_DRAWS; i += 1) draws.push(await drawLook(input.model, text));
    }

    for (const draw of draws) {
      run.called += 1;
      run.inputTokens += draw.inputTokens;
      run.outputTokens += draw.outputTokens;
      if (run.costUsd !== null && draw.costUsd !== null) run.costUsd += draw.costUsd;
      else if (draw.costUsd === null) run.costUsd = null;
    }

    /*
     * WHICH DRAW GETS STORED. The first accepted one, or — when every draw was
     * refused — the first refusal, so the reason shown is the one that came
     * back first rather than whichever happened to be last.
     */
    const refusedDraws = draws.filter((d) => d.status !== 'ok').length;
    const chosen = draws.find((d) => d.status === 'ok') ?? draws[0];
    if (chosen === undefined) continue;

    if (chosen.status === 'ok') run.ok += 1;
    else if (chosen.status === 'invalid') run.invalid += 1;
    else run.failed += 1;
    if (refusedDraws === draws.length && draws.length > 1) run.refusedEveryDraw += 1;
    for (const v of chosen.violations) {
      run.violations.push({ costumeKey: costume.id, code: v.code, detail: v.detail });
    }

    await writeLook(tx, input, costume, {
      items: chosen.look?.items ?? [],
      notes: chosen.look?.notes ?? null,
      confidence: chosen.look?.confidence ?? null,
      inputTokens: draws.reduce((n, d) => n + d.inputTokens, 0),
      outputTokens: draws.reduce((n, d) => n + d.outputTokens, 0),
      costUsd: draws.reduce<number | null>(
        (n, d) => (n === null || d.costUsd === null ? null : n + d.costUsd), 0,
      ),
      truncatedChars,
      status: chosen.status,
      violations: chosen.violations,
      draws: draws.length,
      refusedDraws,
    });
  }

  return run;
}

/** Ask once. No retry, no judgement about what to do with the answer. */
async function drawLook(model: string, text: string): Promise<Draw> {
  const result = await completeJson({
    model,
    system: LOOK_SYSTEM_PROMPT,
    user: text,
    schemaName: 'costume_look',
    schema: LOOK_JSON_SCHEMA,
    // One outfit is small. Sized from the schema rather than the span: a
    // 30-scene span does not produce a longer answer than a 3-scene one.
    maxOutputTokens: 700,
  });

  const look = result.json as Draw['look'];
  const shared = {
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    costUsd: result.costUsd,
  };

  /*
   * The refusal and its reason are produced together and written together.
   *
   * They used to live only in the HTTP response of the run that produced them,
   * so a refused look reached the panel as a bare "refused" — which reads as a
   * defect in the SCRIPT. Every refusal seen so far is a defect in OUR output,
   * and telling a director otherwise sends them to read a screenplay for a
   * problem that is not in it.
   */
  if (result.providerError !== undefined || look === null) {
    return {
      status: 'failed',
      look: null,
      violations: [{
        code: 'provider_failed',
        field: '',
        detail: result.providerError ?? 'the provider returned no answer',
      }],
      ...shared,
    };
  }

  const check = checkLook(look, { maxItems: MAX_OUTFIT_ITEMS });
  return {
    status: check.ok ? 'ok' : 'invalid',
    look,
    violations: check.violations.map((v) => ({ code: v.code, field: v.field, detail: v.detail })),
    ...shared,
  };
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
    draws: number; refusedDraws: number;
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
      truncated_chars, status, violations, draws, refused_draws
    ) values (
      ${input.orgId}::uuid, ${input.scriptId}::uuid, ${costume.id}, ${costume.character},
      ${tx.array(costume.sceneKeys)}, ${tx.json(row.items as never)}, ${row.notes},
      ${row.confidence}, 'openai', ${input.model}, ${LOOK_PROMPT_VERSION},
      ${row.inputTokens}, ${row.outputTokens}, ${row.costUsd},
      ${row.truncatedChars}, ${row.status}, ${tx.json(row.violations as never)},
      ${row.draws}, ${row.refusedDraws}
    )`;
}
