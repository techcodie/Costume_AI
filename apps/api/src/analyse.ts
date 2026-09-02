/**
 * Generate costume metadata for a script's scenes.
 *
 * ── ONE CODE PATH, NOT A SERVER COPY ──
 *
 * This calls the SAME `provider.extract()` the CLI eval calls, which means the
 * same batch runner, the same repair path, the same provider-versus-schema
 * failure separation, the same pacing and backoff, the same spend ledger and
 * the same cost ceiling. Nothing here re-implements batching.
 *
 * That is not tidiness. The CLI and the API once ran DIFFERENT PARSER BUILDS —
 * the CLI from source, the server from a stale `dist` — and the result was a
 * fix that was live in one and invisible in the other for forty minutes of
 * confused debugging. A second extraction path would reproduce that failure in
 * a place where the divergence is measured in model output rather than in
 * scene counts, which is far harder to notice.
 *
 * ── NO QUEUE YET, DELIBERATELY ──
 *
 * POST starts, GET polls. A 112-scene script is ~14 calls and finishes in
 * under a minute, which polling handles. BullMQ arrives when concurrency is
 * real; adding it now would be infrastructure guarding against a load that
 * does not exist.
 */
import { createHash } from 'node:crypto';

import { throttlesSoFar,
  costOf, currentUsage, estimateTokens, getProvider, isOpenAiModel,
  MEASURED_OUTPUT_TOKENS_PER_SCENE, PROMPT_VERSION, renderScene, systemPrompt,
  type ExtractionOutcome, type ProviderName,
} from '@costume/llm';
import { PARSER_VERSION } from '@costume/screenplay-parser';

import type { OrgTx } from './org-context.js';
import { breakdownKeyOf, loadBreakdown, type SceneDto } from './scene-dto.js';
import type { BreakdownScene } from './breakdown/types.js';

/**
 * Per-SCRIPT ceiling, on top of the per-run one.
 *
 * A UI can now spend money, and a button is pressed more often than a command
 * is typed. The per-run ceiling stops one runaway job; this stops a script
 * being re-analysed into a budget. Both are real usage against a $5 total.
 */
export const MAX_COST_PER_SCRIPT_USD = 0.10;

export interface AnalysisJob {
  scriptId: string;
  status: 'running' | 'done' | 'failed';
  scenesTotal: number;
  scenesDone: number;
  provider: ProviderName;
  model: string;
  promptVersion: string;
  costUsd: number | null;
  /** Provider failures — NEVER merged with schema failures. See batch-runner. */
  providerFailures: number;
  /**
   * 429s the provider returned during this run, INCLUDING ones a retry
   * absorbed. `providerFailures` counts only calls that exhausted their
   * attempts, so a run can be throttled repeatedly and still report clean —
   * this is the number that says whether the derived concurrency sits under
   * the token ceiling or merely survives being over it.
   */
  throttles: number;
  schemaValid: number;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

/** In-memory, because there is no queue. Lost on restart, and that is honest. */
const jobs = new Map<string, AnalysisJob>();

export function jobFor(scriptId: string): AnalysisJob | null {
  return jobs.get(scriptId) ?? null;
}

/** Raised when a script already has metadata and `force` was not passed. */
export class AlreadyAnalysed extends Error {
  constructor(readonly scriptId: string, readonly costUsd: number | null) {
    super(`script ${scriptId} already has metadata`);
    this.name = 'AlreadyAnalysed';
  }
}

/**
 * Throw if this run has taken the script past its allowance.
 *
 * A named export so it can be TESTED. A ceiling nobody has watched stop
 * anything is untested — and this one went unwired precisely because the only
 * caller of the original guard was the eval CLI, which made it unreachable and
 * therefore unprovable from the server.
 *
 * `startUsd` is the run's own baseline: the accumulator is process-wide, so
 * only the delta belongs to this run.
 */
export function assertScriptUnderCeiling(
  startUsd: number, alreadySpent: number, ceilingUsd: number,
): void {
  const spentThisRun = currentUsage().usd - startUsd;
  if (alreadySpent + spentThisRun > ceilingUsd) {
    throw new ScriptCostCeiling(alreadySpent + spentThisRun, ceilingUsd);
  }
}

export class ScriptCostCeiling extends Error {
  constructor(readonly spentUsd: number, readonly ceilingUsd: number) {
    super(`script spend $${spentUsd.toFixed(4)} exceeds the per-script ceiling $${ceilingUsd.toFixed(2)}`);
    this.name = 'ScriptCostCeiling';
  }
}

interface SceneRow {
  id: string;
  slug: string;
  body: string;
  time_of_day: string | null;
  page_start: number | null;
  page_end: number | null;
}

/**
 * What the model is given, assembled from the APPLIED BREAKDOWN.
 *
 * Not from the `scenes` rows. The breakdown is what the user reviewed and
 * edited, so it is what gets analysed: a merged scene goes to the model ONCE,
 * as one scene with one body, and an added scene goes at all. Reading the rows
 * instead would analyse the pre-merge document and quietly disagree with the
 * screen.
 *
 * Deliberately the same five fields the eval sends — slug, body, speaking
 * roster, time of day, page count — and deliberately no location, no INT/EXT
 * and no scene number. Those are parsed facts; putting them in the prompt
 * invites the model to have opinions about them. A test in @costume/llm pins
 * the field list, and this must not drift from it.
 *
 * An added scene has no page range at all, so its page count is 1 — the
 * minimum, not a guess at what somebody might write.
 */
export type AnalysisScope = 'all' | 'missing' | 'scene';

export interface AnalysisTarget {
  /** Breakdown identity: a scenes.id, or m:… / a:… */
  key: string;
  /** The parsed row, or null for a merged or added scene. */
  input: {
    slug: string;
    body: string;
    speakingCharacters: { cue: string; physicallyPresent: boolean }[];
    timeOfDay: string | null;
    pageCount: number;
  };
}

/**
 * The scenes a run would cover.
 *
 * `missing` is ungenerated AND invalidated — a merged scene's constituents'
 * briefs describe something that no longer exists, so the merged scene has no
 * metadata and lands here. That is the default the UI offers, because silently
 * regenerating 112 briefs to pick up two is money nobody agreed to spend.
 */
export async function analysisTargets(
  tx: OrgTx, scriptId: string, scope: AnalysisScope, sceneKey?: string,
): Promise<AnalysisTarget[]> {
  const { scenes } = await loadBreakdown(tx, scriptId);
  return targetsFrom(scenes, scope, sceneKey);
}

/**
 * The selection, WITHOUT loading anything.
 *
 * Split out so a caller answering about several scopes computes the breakdown
 * once. The estimate endpoint needs both `missing` and `all` on every request,
 * and loading twice for that doubled a full scene scan on every scene load —
 * enough, on a CI runner, to time out an unrelated upload.
 */
export function targetsFrom(
  scenes: readonly BreakdownScene<SceneDto>[], scope: AnalysisScope, sceneKey?: string,
): AnalysisTarget[] {
  // 'scene' is Re-analyze: one scene, deliberately, and it regenerates even
  // when that scene already has a brief — which is the whole point of asking.
  const wanted = scope === 'scene'
    ? scenes.filter((s) => s.id === sceneKey)
    : scope === 'all' ? scenes : scenes.filter((s) => s.metadata === null);
  return wanted.map((s) => ({
    // The DERIVED identity, not the row id — see breakdownKeyOf. A row uuid
    // does not survive a re-parse and keying on one cost ~500 analyses.
    key: breakdownKeyOf(s),
    input: {
      slug: s.slug,
      body: s.body,
      speakingCharacters: s.characters.map((c) => ({
        cue: c.cue, physicallyPresent: c.physicallyPresent,
      })),
      timeOfDay: s.timeOfDay,
      pageCount: Math.max(1, (s.pageEnd ?? s.pageStart ?? 1) - (s.pageStart ?? 1) + 1),
    },
  }));
}

/**
 * What a run would cost, before it runs.
 *
 * Uses the SAME estimator and the SAME price table as the real call — see
 * estimate.ts and costOf() — rather than a second projection that can drift
 * from what is actually billed. It is an ESTIMATE and says so: token counts
 * come from a calibrated chars-per-token ratio, not a tokenizer.
 *
 * A user is entitled to see what they are about to spend even when the answer
 * is a cent. Especially then: a figure that only appears above some threshold
 * teaches people that no figure means free.
 */
export function projectCost(
  targets: readonly AnalysisTarget[], model: string,
): { scenes: number; inputTokens: number; outputTokens: number; costUsd: number | null } {
  const system = systemPrompt(PROMPT_VERSION);
  let inputTokens = 0;
  for (const t of targets) {
    // batchSize 1: every call carries the whole system prompt. Caching makes
    // that cheap in practice and the estimate does NOT assume it — projecting
    // the discount would under-report the worst case, which is the number that
    // matters when the budget is single-digit dollars.
    inputTokens += estimateTokens(system) + estimateTokens(renderScene(t.input));
  }
  const outputTokens = targets.length * MEASURED_OUTPUT_TOKENS_PER_SCENE;
  const price = isOpenAiModel(model)
    ? costOf(model, { inputTokens, outputTokens })
    : null;
  return { scenes: targets.length, inputTokens, outputTokens, costUsd: price };
}

/**
 * Run the whole script through the provider and write the results.
 *
 * The transaction is opened by the caller; everything here is inside the
 * caller's org context, so RLS applies to every write exactly as it does
 * everywhere else.
 */
export async function analyseScript(
  tx: OrgTx,
  input: {
    orgId: string; scriptId: string; providerName: ProviderName;
    /** `missing` = ungenerated and invalidated only. The UI's default. */
    scope: AnalysisScope;
    /** Override the per-script ceiling. For tests, and for a caller with a budget. */
    maxCostUsd?: number;
    /** Required when scope is 'scene'. The breakdown key to regenerate. */
    sceneKey?: string;
    /**
     * Called once with what the provider actually billed, on a connection
     * OUTSIDE this transaction. See spend/usage.ts — a receipt that rolls back
     * with the work is no receipt at all, and this run has already lost $0.0168
     * that way.
     */
    onSpend?: (usage: {
      inputTokens: number; outputTokens: number; costUsd: number | null;
    }) => Promise<void>;
  },
): Promise<AnalysisJob> {
  const [script] = await tx<{ parser_version: string }[]>`
    select parser_version from scripts where id = ${input.scriptId}::uuid`;
  if (script === undefined) throw new Error(`script ${input.scriptId} not found`);

  /**
   * A DOUBLE-CLICKED BUTTON MUST NOT BILL TWICE.
   *
   * Scope replaced `force`, so "already analysed" is no longer a refusal — the
   * UI shows the count and cost before the click and `missing` covers nothing
   * when nothing is missing. What is still needed is the double-click guard: a
   * run already in flight for this script is a 409 rather than a second bill.
   */
  const running = jobs.get(input.scriptId);
  if (running?.status === 'running') {
    const [existing] = await tx<{ cost: string | null }[]>`
      select sum(cost_usd) as cost from scene_analyses
      where script_id = ${input.scriptId}::uuid and is_current`;
    throw new AlreadyAnalysed(
      input.scriptId, existing?.cost == null ? null : Number(existing.cost),
    );
  }

  const targets = await analysisTargets(tx, input.scriptId, input.scope, input.sceneKey);
  const rows = targets;
  const inputs = targets.map((t) => t.input);
  const provider = getProvider(input.providerName);
  const model = provider.modelFor({ promptVersion: PROMPT_VERSION });

  const job: AnalysisJob = {
    scriptId: input.scriptId,
    status: 'running',
    scenesTotal: rows.length,
    scenesDone: 0,
    provider: input.providerName,
    model,
    promptVersion: PROMPT_VERSION,
    costUsd: null,
    providerFailures: 0,
    throttles: 0,
    schemaValid: 0,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  };
  jobs.set(input.scriptId, job);

  /*
   * WHAT THIS SCRIPT HAS ALREADY COST, read BEFORE the run rather than after.
   *
   * Read after, it was a receipt. Read before, it sets the allowance this run
   * gets — and a script already over the ceiling is refused without spending
   * anything at all, which is the only place a spend guard can be free.
   */
  const [prior] = await tx<{ cost: string | null }[]>`
    select sum(cost_usd) as cost from scene_analyses
    where script_id = ${input.scriptId}::uuid`;
  const alreadySpent = prior?.cost == null ? 0 : Number(prior.cost);
  const ceiling = input.maxCostUsd ?? MAX_COST_PER_SCRIPT_USD;
  if (alreadySpent >= ceiling) {
    jobs.delete(input.scriptId);
    throw new ScriptCostCeiling(alreadySpent, ceiling);
  }

  /**
   * BATCH SIZE 1, AND IT IS A CORRECTNESS PARAMETER RATHER THAN A COST KNOB.
   *
   * At batch 8, 7 of 112 briefs described OTHER scenes in the same call by
   * ref, and 6 fields echoed the prompt's own examples. At batch 1 on the same
   * 20 scenes both went to zero and every brief was about its own scene. See
   * docs/parser-design.md §9.
   *
   * The cost difference is ~$0.007 per feature film. Per-scene cost barely
   * doubles rather than multiplying by eight, because prompt caching absorbs
   * the repeated system prompt. Wall clock is a CONCURRENCY question — batch 1
   * is embarrassingly parallel — not a property of this choice.
   */
  /*
   * THE CEILING IS CHECKED BETWEEN BATCHES, WHICH IS THE POINT OF HAVING ONE.
   *
   * `assertUnderCeiling` existed with exactly one caller — the eval CLI — so on
   * the server path nothing checked spend while a run was going. The per-script
   * ceiling was read AFTER the run and only set `job.error`, which is a receipt
   * rather than a guard: the money is already gone by the time it fires.
   *
   * A guard whose only caller is a test harness is a guard that does not exist,
   * and this one is attached to money.
   *
   * THE CEILING FOR THIS RUN IS WHAT IS LEFT of the per-script allowance, so
   * the second run on an already-expensive script is bounded by the same number
   * as the first — which is the case a UI creates and a CLI does not.
   *
   * WHAT THE DELTA MEASURES, honestly: `currentUsage()` is a process-wide
   * accumulator shared with any other run in flight, so a concurrent analysis
   * inflates this delta. That aborts EARLY rather than late, which is the safe
   * direction for a spend guard, and it is stated here rather than discovered.
   */
  const startUsd = currentUsage().usd;
  const result = await provider.extract(inputs, {
    promptVersion: PROMPT_VERSION,
    batchSize: 1,
    /*
     * PROGRESS IS REPORTED AS CALLS LAND, not after the run.
     *
     * `scenesDone` used to be set only in the write loop below, so
     * `GET /analyse` reported 0 of 112 for the whole run and then 112 — which
     * is indistinguishable from a hang for the minute it takes. The hook
     * already fires once per completed batch for the spend ceiling, and at
     * batchSize 1 a batch IS a scene.
     *
     * COUNTED, NOT ESTIMATED. This is scenes whose call has RETURNED — not a
     * percentage that can round to 100 while work is outstanding, and not a
     * time projection. The number can only go up and only when something real
     * finished.
     *
     * It counts ATTEMPTS, including the ones that failed. `providerFailures`
     * and `schemaValid` on the same job say how many of them produced a usable
     * answer, and the two must not be conflated: a run that finishes 112 of 112
     * with 3 provider failures is not a run that analysed 112 scenes.
     */
    onBatchComplete: () => {
      job.scenesDone = Math.min(job.scenesDone + 1, job.scenesTotal);
      assertScriptUnderCeiling(startUsd, alreadySpent, ceiling);
    },
  });
  const extended = result as typeof result & { providerErrors?: Map<number, string> };

  /*
   * Supersede the previous generation rather than deleting it. `is_current`
   * has a unique partial index, so exactly one row per breakdown scene can be
   * current and the history stays queryable.
   *
   * Scoped to the keys ACTUALLY being rewritten. A blanket update would
   * un-current every scene in the script, so a `missing` run of two scenes
   * would blank the other 110 on screen while charging for two.
   */
  const keys = targets.map((t) => t.key);
  if (keys.length > 0) {
    await tx`
      update scene_analyses set is_current = false
      where is_current and script_id = ${input.scriptId}::uuid
        and breakdown_key = any(${keys}::text[])`;
  }

  const perScene = rows.length === 0 ? 0 : 1 / rows.length;
  let written = 0;
  for (const [i, row] of rows.entries()) {
    const outcome: ExtractionOutcome | null = result.data[i] ?? null;
    const failed = outcome === null || !outcome.ok;
    const providerError = extended.providerErrors?.get(i);
    if (providerError !== undefined) job.providerFailures += 1;
    else if (!failed) job.schemaValid += 1;

    const value = outcome !== null && outcome.ok ? outcome.value : null;
    await tx`
      insert into scene_analyses (
        org_id, script_id, breakdown_key,
        provider, model, prompt_version, parser_version,
        input_hash, present_characters, background_count, setting_type, weather,
        continuity_notes, costume_brief, garments, mood_tag, mood_label, mood_confidence,
        mood_declined, tokens_in, tokens_out, cost_usd, latency_ms, is_current, status
      ) values (
        ${input.orgId}::uuid,
        ${input.scriptId}::uuid, ${row.key},
        ${input.providerName}, ${model}, ${PROMPT_VERSION},
        ${script.parser_version},
        ${createHash('sha256').update(row.input.body).digest('hex')},
        ${tx.array(value?.present_characters ?? [])},
        ${value?.background_count ?? 0},
        ${value?.setting_type ?? null}, ${value?.weather ?? null},
        ${tx.array(value?.continuity_notes ?? [])},
        ${value?.costume_brief ?? null},
        -- Items and tiers only. There is no money column here and there will
        -- not be one; the rate card is the only place a currency exists.
        ${tx.json((value?.garments ?? []) as never)},
        ${value?.mood_tag ?? null}, ${value?.mood_label ?? null},
        ${value?.mood_confidence ?? null},
        -- "declined" and "nothing came back" are different answers and the UI
        -- renders them differently. See migration 0008.
        ${value?.mood_declined ?? false},
        ${Math.round(result.usage.inputTokens * perScene)},
        ${Math.round(result.usage.outputTokens * perScene)},
        ${result.costUsd === null ? null : result.costUsd * perScene},
        ${Math.round(result.latencyMs * perScene)},
        true,
        ${providerError !== undefined ? 'failed' : failed ? 'failed' : 'ok'}
      )`;
    written += 1;
    // NOT `= written`: progress already counted every call that returned, and
    // rewinding it to the number of rows written would make the count go
    // BACKWARDS on a run with failures — the one case a user is watching it.
    job.scenesDone = Math.max(job.scenesDone, written);
  }

  /*
   * THE RECEIPT, before the job is marked done and regardless of what happens
   * to this transaction afterwards. The money is already gone by this line.
   */
  if (input.onSpend !== undefined) {
    await input.onSpend({
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: result.costUsd,
    });
  }

  job.costUsd = result.costUsd;
  job.throttles = throttlesSoFar(input.providerName);
  job.status = 'done';
  job.finishedAt = new Date().toISOString();
  return job;
}

export { PARSER_VERSION, PROMPT_VERSION };
