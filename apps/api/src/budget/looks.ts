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
  BATCH_PATIENCE, checkLook, completeJson, completeJsonCostUsd, currentUsage, defaultProviderName, estimateTokens,
  LOOK_JSON_SCHEMA, LOOK_OUTPUT_TOKENS, LOOK_PROMPT_VERSION, LOOK_SYSTEM_PROMPT, MAX_OUTFIT_ITEMS,
  MEASURED_OUTPUT_TOKENS_PER_SCENE, renderLookWithin, requestTokenBudgetFor, serviceLimitMessage,
  type ProviderName, type ServiceLimit,
} from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { breakdownKeyOf, loadBreakdown } from '../scene-dto.js';
import { aggregateDraws } from './aggregate.js';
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
): Promise<{
  costumes: number; skipped: number; draws: number;
  /** Requests the run would make: one per draw of every costume asked. On a free plan, the scarce thing. */
  requests: number;
  inputTokens: number; outputTokens: number;
  costUsd: number | null;
}> {
  const provider = defaultProviderName();
  const draws = lookDrawsFor(provider);
  const budget = provider === 'compat' ? requestTokenBudgetFor('compat') : null;
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const byKey = new Map(scenes.map((s) => [s.id, s]));
  const boundaries = await userBoundaries(tx, input.scriptId, scenes, log);
  const all = deriveCostumes(scenes, boundaries);
  const wanted = input.only === undefined ? null : new Set(input.only);
  const costumes = wanted === null ? all : all.filter((c) => wanted.has(c.id));

  let inputTokens = 0;
  let skipped = 0;
  for (const costume of costumes) {
    const { scenes: spanScenes } = spanScenesFor(costume, byKey);
    /*
     * A SKIP IS COUNTED, NEVER SILENT.
     *
     * A span whose scenes do not resolve renders no text, so this costume
     * contributes nothing to the projection — and the caller was about to be
     * told `costumes: N`. Quoting a figure for N while pricing fewer is the
     * shape that reads low on a number a user approves money against.
     *
     * The known cause of an unresolvable key is fixed (0032 moved this column
     * to derived identity). Converting the keys removed the TRIGGER, not the
     * MECHANISM: any future cause of an empty span vanishes identically, which
     * is why the counter is here and not the conversion.
     */
    if (spanScenes.length === 0) { skipped += 1; continue; }
    const { text } = renderLookWithin({ character: costume.character, scenes: spanScenes }, budget);
    inputTokens += estimateTokens(LOOK_SYSTEM_PROMPT) + estimateTokens(text);
  }
  /*
   * MULTIPLIED BY THE DRAW COUNT, and the caller is told the count.
   *
   * Every costume is asked N times. A projection that quoted one draw would be
   * wrong by a factor of five in the direction that matters — the user approves
   * a figure and is billed another — and it would be wrong silently, showing up
   * only on the invoice. `draws` travels with the number so the screen can say
   * "5 draws each" rather than leaving a reader to wonder why it went up.
   */
  inputTokens *= draws;
  /*
   * PRICED OVER WHAT WILL ACTUALLY BE ASKED, not over the costume count. A
   * skipped costume produces no call and therefore no output tokens; charging
   * for it would make the projection high in the same breath the input half
   * went low.
   */
  const outputTokens = (costumes.length - skipped) * MEASURED_OUTPUT_TOKENS_PER_SCENE * draws;
  return {
    costumes: costumes.length,
    /** Of those, how many priced nothing because their span was empty. */
    skipped,
    draws,
    requests: (costumes.length - skipped) * draws,
    inputTokens,
    outputTokens,
    // Null for a model with no price on file, or a compatible service with no
    // price declared. UNKNOWN, never free.
    costUsd: completeJsonCostUsd(input.model, { inputTokens, outputTokens }),
  };
}

/**
 * The scenes of a costume's span, and which of its keys did not resolve.
 *
 * ── WHY THIS IS A FUNCTION AND NOT TWO INLINE `.filter()` CALLS ──
 *
 * Both callers used to do
 *
 *     costume.sceneRowIds.map((k) => byKey.get(k)).filter(defined)
 *
 * which turns "this key does not resolve" into "there is no scene", and those
 * are different facts. The `missing` count is the difference, returned rather
 * than discarded.
 *
 * ── AND WHY IT IS EXPORTED ──
 *
 * The empty-span branch is unreachable through the server: `byKey` and
 * `sceneRowIds` are both built from the one array `loadBreakdown` returns, and
 * `deriveCostumes` only ever puts a `scene.id` from that array into a span. So
 * production cannot enter it today — which is exactly why it needs a test that
 * a future change cannot quietly erase. A hand-built map reaches it; nothing
 * else can.
 *
 * `deriveCostumes` lives in another file, so the invariant crosses a module
 * boundary and can be broken without this file changing.
 */
export function spanScenesFor(
  costume: Pick<Costume, 'sceneRowIds'>,
  byKey: ReadonlyMap<string, { slug: string; body: string }>,
): { scenes: { slug: string; body: string }[]; missing: number } {
  const scenes: { slug: string; body: string }[] = [];
  let missing = 0;
  for (const key of costume.sceneRowIds) {
    const scene = byKey.get(key);
    if (scene === undefined) { missing += 1; continue; }
    scenes.push({ slug: scene.slug, body: scene.body });
  }
  return { scenes, missing };
}

/**
 * HOW MANY TIMES EVERY COSTUME IS ASKED.
 *
 * `gpt-5-nano` cannot take `temperature: 0`, so its output is a draw. Three
 * complete runs over one script produced grand totals of 8,59,625 / 10,25,570 /
 * 7,90,050 — a 26.4% spread on byte-identical input, 34 of 35 costumes moving.
 * A single draw tells you the model produced an answer; it does not tell you
 * the answer is a property of the script.
 *
 * FIVE, AND FOR EVERY COSTUME rather than only the refused ones. Five is the
 * smallest odd number giving a majority with room to spare — a garment needs
 * three of five, so one eccentric draw cannot carry it and one missing draw
 * cannot sink it.
 *
 * THIS IS NOT RETRY-UNTIL-GREEN. Every draw is taken regardless of what the
 * earlier ones returned. Stopping at the first accepted answer would be the
 * flaky-test wrong-green with a label on it — it converts "the model is
 * unreliable here" into "this look is fine", and the more unreliable the model
 * the more often it would appear to succeed. Taking every draw is what makes
 * the counts a measurement rather than a search.
 *
 * WHAT THE DRAWS BUY, beyond a range:
 *
 *   SUPPORT       how many draws named a garment. Three of five is committed;
 *                 one of five is a maybe the model invented that time.
 *   MODAL TIER    `complexity` is drawn too, and the rate card spreads 3x
 *                 across tiers — so a single draw lets the model pick a PRICE
 *                 through a classification. The mode removes that for nothing.
 *   AGREEMENT     an empirical confidence, computed from our own calls rather
 *                 than reported by the thing being measured.
 *
 * The cost is N times a single run — about $0.025 for a 112-scene script — and
 * every projection multiplies by this constant and says so.
 */
export const LOOK_DRAWS = 5;

/**
 * HOW MANY DRAWS THIS PROVIDER NEEDS.
 *
 * The five exist because `gpt-5-nano` cannot be sent `temperature: 0`, so one
 * answer is a sample. The compatible service IS sent `temperature: 0`
 * (compat.ts), and on a free plan of 100 requests a day per model five draws
 * of a 35-costume script is 175 requests — a run that could never finish in a
 * day, spending four fifths of what it did spend re-asking the same question
 * at the same temperature. So one draw there, and the projection, the quote
 * and every stored row say one.
 */
export function lookDrawsFor(provider: ProviderName): number {
  return provider === 'compat' ? 1 : LOOK_DRAWS;
}

/**
 * WHAT A LOOK CALL COSTS, MEASURED, AND WHAT A RUN IS ALLOWED TO SPEND.
 *
 * Three full five-draw runs over the 112-scene script cost $0.0225, $0.0224 and
 * $0.0226 — 175 calls each, so $0.000129 a call. Rounded up.
 *
 * The ceiling SCALES WITH THE WORK rather than being a flat figure. A flat one
 * would either block a legitimately larger script or sit so far above a normal
 * run that it stops being a guard — the same mistake `DEFAULT_MAX_COST_USD` was
 * briefly making at $0.25. Three times the measured rate means a run costing
 * three times what this exact work has been measured to cost is not the run we
 * sized for, whatever the script's length.
 */
const MEASURED_USD_PER_LOOK_CALL = 0.00013;
const LOOK_CEILING_MULTIPLE = 3;

/** What this run may spend, from the work it is about to do. */
export function lookRunCeiling(costumes: number): number {
  return costumes * LOOK_DRAWS * MEASURED_USD_PER_LOOK_CALL * LOOK_CEILING_MULTIPLE;
}

/**
 * Throw if this run has spent past its ceiling.
 *
 * A named export rather than an inline closure so it can be TESTED. A ceiling
 * nobody has watched stop anything is untested, and the reason this one went
 * unwired for so long is that the only thing which could reach the original
 * guard was the eval CLI — it was unreachable from here and therefore
 * unprovable from here.
 *
 * Takes the run's starting figure rather than reading an absolute: the
 * accumulator is process-wide and shared with anything else in flight, so only
 * the DELTA belongs to this run. Concurrency inflates that delta, which aborts
 * early rather than late.
 */
export function assertLookRunUnderCeiling(startUsd: number, ceilingUsd: number): void {
  const spent = currentUsage().usd - startUsd;
  if (spent > ceilingUsd) throw new LookCostCeiling(spent, ceilingUsd);
}

/**
 * Thrown when a look run crosses its ceiling, with what it had spent.
 *
 * A distinct type rather than a string so the route can answer 409 with the
 * figure. "It stopped" without "it had spent $x" is a message somebody has to
 * go and investigate.
 */
export class LookCostCeiling extends Error {
  constructor(readonly spentUsd: number, readonly ceilingUsd: number) {
    super(
      `look run spend $${spentUsd.toFixed(4)} exceeds this run's ceiling `
      + `$${ceilingUsd.toFixed(4)}`,
    );
    this.name = 'LookCostCeiling';
  }
}

export interface LookRun {
  costumes: number;
  /**
   * Costumes NOT asked about, because their span resolved to no scenes.
   *
   * On the interface rather than in a log, because a run where every span was
   * dead must not read as a successful run of N costumes. `ok + invalid +
   * failed + skipped === costumes` is the identity a reader can check.
   */
  skipped: number;
  called: number;
  ok: number;
  invalid: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  truncatedChars: number;
  violations: { costumeKey: string; code: string; detail: string }[];
  /** Costumes where at least one draw was refused. */
  withRefusedDraw: number;
  /** Of those, how many were refused on EVERY draw — the script, not the model. */
  refusedEveryDraw: number;
  /** Draws asked of each costume (lookDrawsFor). */
  draws: number;
  /**
   * Costumes left UNASKED by the AI service's own limits: its allowance used
   * up (the run stops there), or a span too long for one request. Nothing is
   * written for them, so a costume's earlier outfit, if it had one, is kept.
   * `ok + invalid + failed + skipped + limited === costumes`.
   */
  limited: number;
  /** Of `limited`, spans too long for one request. */
  tooLong: number;
  /** Why the run stopped short, in words; null when it did not. */
  limitMessage: string | null;
}

/** One draw: what came back, and whether we would accept it. */
interface Draw {
  status: 'ok' | 'failed' | 'invalid';
  look: { items?: {
    item: string; layer?: string; worn?: string; alternatives?: string[];
    complexity: string; sourcing: string;
  }[];
    notes?: string; confidence?: number; } | null;
  violations: { code: string; field: string; detail: string }[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  /** The service refused this draw for one of its limits; nothing was billed. */
  limit?: ServiceLimit;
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
    /** Override the derived ceiling. For tests, and for a caller with a budget. */
    maxCostUsd?: number;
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

  /*
   * `currentUsage()` is a process-wide accumulator shared with any other run in
   * flight, so a concurrent analysis inflates this delta. That aborts EARLY
   * rather than late, which is the safe direction for a spend guard, and it is
   * stated here rather than discovered.
   */
  const ceiling = input.maxCostUsd ?? lookRunCeiling(costumes.length);
  const startUsd = currentUsage().usd;

  const provider = defaultProviderName();
  const drawsEach = lookDrawsFor(provider);
  const budget = provider === 'compat' ? requestTokenBudgetFor('compat') : null;
  const run: LookRun = {
    costumes: costumes.length, skipped: 0, called: 0, ok: 0, invalid: 0, failed: 0,
    inputTokens: 0, outputTokens: 0, costUsd: completeJsonCostUsd(input.model, { inputTokens: 0, outputTokens: 0 }),
    truncatedChars: 0, violations: [], withRefusedDraw: 0, refusedEveryDraw: 0,
    draws: drawsEach, limited: 0, tooLong: 0, limitMessage: null,
  };

  for (const [index, costume] of costumes.entries()) {
    const { scenes: spanScenes } = spanScenesFor(costume, byKey);
    /*
     * COUNTED, because otherwise this costume leaves no trace at all: no row
     * written, no counter moved, and a summary still reporting `costumes: N`.
     * A run where every span was dead reported success over nothing.
     */
    if (spanScenes.length === 0) { run.skipped += 1; continue; }

    const { text, truncatedChars } = renderLookWithin({ character: costume.character, scenes: spanScenes }, budget);

    /*
     * THE CEILING IS CHECKED BETWEEN DRAWS.
     *
     * This loop is the largest unguarded spend in the system: five calls per
     * costume, 175 on a feature, with nothing between them and the bill. The
     * check goes INSIDE the draw loop rather than around the costume loop
     * because a run is crossed by at most one call that way — the tightest a
     * client-side guard can honestly be, since a call already in flight is
     * already billed.
     */
    const draws: Draw[] = [];
    for (let i = 0; i < drawsEach; i += 1) {
      const draw = await drawLook(input.model, text);
      draws.push(draw);
      assertLookRunUnderCeiling(startUsd, ceiling);
      if (draw.limit !== undefined) break;
    }

    /*
     * THE SERVICE SAID NO FOR ONE OF ITS LIMITS: nothing written for this
     * costume, so the outfit it had stays. A span too long for one request is
     * that costume alone; an allowance used up is every costume after it too,
     * and the run stops here rather than sending each to be refused.
     */
    const limit = draws.find((d) => d.limit !== undefined)?.limit;
    if (limit !== undefined) {
      for (const draw of draws) {
        run.inputTokens += draw.inputTokens;
        run.outputTokens += draw.outputTokens;
      }
      if (limit.kind === 'too_large') {
        run.limited += 1;
        run.tooLong += 1;
        run.limitMessage ??= serviceLimitMessage(limit);
        continue;
      }
      run.limited += costumes.length - index;
      run.limitMessage = serviceLimitMessage(limit);
      break;
    }
    run.truncatedChars += truncatedChars;

    for (const draw of draws) {
      run.called += 1;
      run.inputTokens += draw.inputTokens;
      run.outputTokens += draw.outputTokens;
      if (run.costUsd !== null && draw.costUsd !== null) run.costUsd += draw.costUsd;
      else if (draw.costUsd === null) run.costUsd = null;
    }

    const accepted = draws.filter((d) => d.status === 'ok');
    const refusedDraws = draws.length - accepted.length;
    if (refusedDraws > 0) run.withRefusedDraw += 1;
    const shared = {
      /*
       * DERIVED KEYS, BECAUSE THE ROW UUIDS DO NOT SURVIVE A RE-PARSE.
       *
       * This column stored `scene.id` — a row uuid — and a re-parse replaces
       * every scene row. Measured on the dev database after one re-parse: 0 of
       * 304 stored keys resolve to a scene, while `scene_analyses` keyed on
       * `p:<fingerprint>` came through it at 194 of 194.
       *
       * It is the same defect as the one `costumeKey` was fixed for, one
       * column over, and it survived that fix because the fix hashed the
       * derived keys without changing what was written beside them.
       *
       * `u:` for a key that does not resolve. It cannot happen on this path —
       * these keys came from the same derive that produced `byKey` — but the
       * alternative to naming it is dropping the entry, and a dropped entry
       * makes a short span indistinguishable from a real one.
       */
      sceneRowIds: costume.sceneRowIds.map((k) => {
        const scene = byKey.get(k);
        return scene === undefined ? `u:${k}` : breakdownKeyOf(scene);
      }),
      drawItems: draws.map((d) => d.look?.items ?? []),
      /*
       * WHY EACH DRAW WAS REFUSED, POSITIONAL AGAINST `drawItems`.
       *
       * `violations` below carries the FIRST draw's, and only when zero were
       * accepted — so on 91 stored looks it is `[]` while `refused_draws` sums
       * to 47. The count was recorded and the cause was thrown away.
       *
       * Replaying `checkLook` over `drawItems` recovers most of it and cannot
       * recover all of it: a draw's `notes` are not stored per draw, and the
       * currency guard reads them. A `currency_leak` in a draw's notes was
       * seen, counted, and is permanently unrecoverable. Written here, from
       * the object the validator actually examined, there is no such gap.
       *
       * An accepted draw contributes an empty array rather than being omitted,
       * because the array is positional — a compacted list would make entry i
       * describe some other draw.
       */
      drawViolations: draws.map((d) => d.violations),
      inputTokens: draws.reduce((n, d) => n + d.inputTokens, 0),
      outputTokens: draws.reduce((n, d) => n + d.outputTokens, 0),
      costUsd: draws.reduce<number | null>(
        (n, d) => (n === null || d.costUsd === null ? null : n + d.costUsd), 0,
      ),
      truncatedChars,
      draws: draws.length,
      refusedDraws,
    };

    /*
     * REFUSED ON EVERY DRAW is a finding about the script — there is something
     * here the validator will not accept however the model phrases it. Refused
     * on some is a finding about the model, and the accepted draws still
     * describe an outfit, so the costume stays costed.
     */
    if (accepted.length === 0) {
      const first = draws[0];
      const everyDrawFailed = draws.every((d) => d.status === 'failed');
      if (everyDrawFailed) run.failed += 1; else run.invalid += 1;
      run.refusedEveryDraw += 1;
      for (const v of first?.violations ?? []) {
        run.violations.push({ costumeKey: costume.id, code: v.code, detail: v.detail });
      }
      await writeLook(tx, input, costume, {
        ...shared,
        items: [],
        notes: first?.look?.notes ?? null,
        confidence: first?.look?.confidence ?? null,
        agreement: null,
        status: everyDrawFailed ? 'failed' : 'invalid',
        violations: first?.violations ?? [],
        acceptedDraws: 0,
      });
      continue;
    }

    run.ok += 1;
    const aggregate = aggregateDraws(accepted.map((d) => d.look?.items ?? []));
    /*
     * THE NOTES COME FROM ONE DRAW, not from all of them. They are free text a
     * designer reads, and five concatenated is not five times as useful — it is
     * a paragraph nobody finishes. The first accepted draw's, because that is
     * the one that would have been used if N were 1.
     */
    await writeLook(tx, input, costume, {
      ...shared,
      items: aggregate.garments.map((g) => ({
        item: g.item, layer: g.layer ?? 'unspecified',
        worn: g.worn ?? '', alternatives: g.alternatives ?? [],
        complexity: g.complexity, sourcing: g.sourcing, support: g.support,
      })),
      notes: accepted[0]?.look?.notes ?? null,
      confidence: accepted[0]?.look?.confidence ?? null,
      agreement: aggregate.agreement,
      status: 'ok',
      violations: [],
      acceptedDraws: accepted.length,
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
    maxOutputTokens: LOOK_OUTPUT_TOKENS,
    // A whole script's costumes: wait out the service's minute as it asks.
    patience: BATCH_PATIENCE,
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
      ...(result.limit === undefined ? {} : { limit: result.limit }),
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
    items: unknown[]; drawItems: unknown[][];
    drawViolations: { code: string; field: string; detail: string }[][];
    notes: string | null;
    confidence: number | null; agreement: number | null;
    inputTokens: number; outputTokens: number; costUsd: number | null;
    truncatedChars: number; status: 'ok' | 'failed' | 'invalid';
    violations: { code: string; field: string; detail: string }[];
    draws: number; acceptedDraws: number; refusedDraws: number;
    /**
     * The span's scenes as DERIVED keys, `p:`/`m:`/`a:` — never row uuids.
     *
     * Passed in rather than read off `costume.sceneRowIds` here, because that
     * field is row uuids on purpose: it is what the UI looks a scene up by,
     * within the request that derived it. Converting at the point of the WRITE
     * is what stops the in-memory shape leaking into storage.
     */
    sceneRowIds: string[];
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
      truncated_chars, status, violations, draws, refused_draws,
      accepted_draws, agreement, draw_items, draw_violations
    ) values (
      ${input.orgId}::uuid, ${input.scriptId}::uuid, ${costume.id}, ${costume.character},
      ${tx.array(row.sceneRowIds)}, ${tx.json(row.items as never)}, ${row.notes},
      ${row.confidence}, ${defaultProviderName() === 'compat' ? 'compat' : 'openai'}, ${input.model}, ${LOOK_PROMPT_VERSION},
      ${row.inputTokens}, ${row.outputTokens}, ${row.costUsd},
      ${row.truncatedChars}, ${row.status}, ${tx.json(row.violations as never)},
      ${row.draws}, ${row.refusedDraws},
      ${row.acceptedDraws}, ${row.agreement}, ${tx.json(row.drawItems as never)},
      ${tx.json(row.drawViolations as never)}
    )`;
}
