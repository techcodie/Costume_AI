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

import { getProvider, type ProviderName, type ExtractionOutcome } from '@costume/llm';
import { PROMPT_VERSION } from '@costume/llm';
import { PARSER_VERSION } from '@costume/screenplay-parser';

import type { OrgTx } from './org-context.js';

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
 * What the model is given, assembled from STORED scene data.
 *
 * Deliberately the same five fields the eval sends — slug, body, speaking
 * roster, time of day, page count — and deliberately no location, no INT/EXT
 * and no scene number. Those are parsed facts; putting them in the prompt
 * invites the model to have opinions about them. A test in @costume/llm pins
 * the field list, and this must not drift from it.
 */
async function sceneInputs(tx: OrgTx, scriptId: string): Promise<{
  rows: SceneRow[];
  inputs: Parameters<ReturnType<typeof getProvider>['extract']>[0];
}> {
  const rows = await tx<SceneRow[]>`
    select id, slug, body, time_of_day, page_start, page_end
    from scenes where script_id = ${scriptId}::uuid
    order by order_key asc`;

  const cues = await tx<{ scene_id: string; cue: string; physically_present: boolean }[]>`
    select scene_id, cue, physically_present
    from scene_characters sc
    where sc.scene_id in (select id from scenes where script_id = ${scriptId}::uuid)`;
  const byScene = new Map<string, { cue: string; physicallyPresent: boolean }[]>();
  for (const c of cues) {
    const list = byScene.get(c.scene_id) ?? [];
    list.push({ cue: c.cue, physicallyPresent: c.physically_present });
    byScene.set(c.scene_id, list);
  }

  return {
    rows,
    inputs: rows.map((r) => ({
      slug: r.slug,
      body: r.body,
      speakingCharacters: byScene.get(r.id) ?? [],
      timeOfDay: r.time_of_day,
      pageCount: Math.max(1, (r.page_end ?? r.page_start ?? 1) - (r.page_start ?? 1) + 1),
    })),
  };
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
  input: { orgId: string; scriptId: string; providerName: ProviderName; force: boolean },
): Promise<AnalysisJob> {
  const [script] = await tx<{ parser_version: string }[]>`
    select parser_version from scripts where id = ${input.scriptId}::uuid`;
  if (script === undefined) throw new Error(`script ${input.scriptId} not found`);

  /**
   * A DOUBLE-CLICKED BUTTON MUST NOT BILL TWICE.
   *
   * Existing metadata plus no `force` is a refusal, not a silent no-op and not
   * a second run. The caller gets 409 and the cost of the run that already
   * happened, so the UI can say "this already exists and cost $x" rather than
   * spending again to find out.
   */
  const [existing] = await tx<{ n: number; cost: string | null }[]>`
    select count(*)::int as n, sum(cost_usd) as cost
    from scene_analyses a
    join scenes s on s.id = a.scene_id
    where s.script_id = ${input.scriptId}::uuid and a.is_current`;
  if (!input.force && (existing?.n ?? 0) > 0) {
    throw new AlreadyAnalysed(input.scriptId, existing?.cost === null ? null : Number(existing?.cost));
  }

  const { rows, inputs } = await sceneInputs(tx, input.scriptId);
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
    schemaValid: 0,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  };
  jobs.set(input.scriptId, job);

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
  const result = await provider.extract(inputs, {
    promptVersion: PROMPT_VERSION,
    batchSize: 1,
  });
  const extended = result as typeof result & { providerErrors?: Map<number, string> };

  // Supersede the previous generation rather than deleting it. `is_current`
  // has a unique partial index, so exactly one row per scene can be current
  // and the history stays queryable.
  if (input.force) {
    await tx`
      update scene_analyses set is_current = false
      where is_current and scene_id in (
        select id from scenes where script_id = ${input.scriptId}::uuid)`;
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
        org_id, scene_id, provider, model, prompt_version, parser_version,
        input_hash, present_characters, background_count, setting_type, weather,
        continuity_notes, costume_brief, mood_tag, mood_label, mood_confidence,
        mood_declined, tokens_in, tokens_out, cost_usd, latency_ms, is_current, status
      ) values (
        ${input.orgId}::uuid, ${row.id}::uuid,
        ${input.providerName}, ${model}, ${PROMPT_VERSION},
        ${script.parser_version},
        ${createHash('sha256').update(row.body).digest('hex')},
        ${tx.array(value?.present_characters ?? [])},
        ${value?.background_count ?? 0},
        ${value?.setting_type ?? null}, ${value?.weather ?? null},
        ${tx.array(value?.continuity_notes ?? [])},
        ${value?.costume_brief ?? null},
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
    job.scenesDone = written;
  }

  job.costUsd = result.costUsd;
  job.status = 'done';
  job.finishedAt = new Date().toISOString();

  /**
   * THE PER-SCRIPT CEILING IS CHECKED AFTER, AND THAT IS ADMITTED RATHER THAN
   * HIDDEN. The run is one provider.extract() call internally batched, so
   * there is no seam to abort at that the per-run ceiling does not already
   * cover. This catches the SECOND run on a script that is already expensive,
   * which is the case a UI creates and a CLI does not.
   */
  const [total] = await tx<{ cost: string | null }[]>`
    select sum(cost_usd) as cost from scene_analyses a
    join scenes s on s.id = a.scene_id
    where s.script_id = ${input.scriptId}::uuid`;
  const spent = total?.cost === null || total?.cost === undefined ? 0 : Number(total.cost);
  if (spent > MAX_COST_PER_SCRIPT_USD) {
    job.error = new ScriptCostCeiling(spent, MAX_COST_PER_SCRIPT_USD).message;
  }

  return job;
}

export { PARSER_VERSION, PROMPT_VERSION };
