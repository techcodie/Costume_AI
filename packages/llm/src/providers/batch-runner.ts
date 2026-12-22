/**
 * The batching engine, shared by every adapter.
 *
 * Adapters differ only in how they make ONE call. Everything else — chunking,
 * ref integrity, per-scene repair, counting provider failures apart from model
 * failures — is identical and lives here, because three copies of this logic
 * would drift and the drift would land in the numbers.
 */

import type { EvalSceneInput } from '../eval-types.js';
import type { ExtractionOutcome, ExtractOptions, ProviderName, ProviderResult } from '../provider.js';

import { normaliseExtraction, parseBatch, parseExtraction, type WireBatchItem } from '../schema.js';
import { checkContent } from '../content-validity.js';
import type { CostumeExtraction } from '../eval-types.js';
import type { ServiceLimit } from '../service-limits.js';

/**
 * Cue normalisation, matching how the parser normalises its own cues.
 *
 * Uppercase, extensions stripped, punctuation collapsed. Anything else and
 * "MARIA" fails to match "Maria (V.O.)" and the strip below silently does
 * nothing.
 */
function normaliseCue(value: string): string {
  return value
    .toUpperCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Counts for the deterministic clean-up, reported so drift is visible. */
export interface CleanupCounts {
  rosterRepeats: number;
  duplicates: number;
}

/**
 * Strip what the model should not have returned, DETERMINISTICALLY.
 *
 * Two of the four delta-precision failure modes need no judgement at all:
 *
 *   ROSTER REPETITION. The prompt already says not to repeat the supplied
 *   speaking roster and the model did it four times anyway. Asking again is
 *   hope; comparing two normalised strings is a fix.
 *
 *   DUPLICATES within one scene's list. Same.
 *
 * They are handled here rather than in the prompt because a prompt that has to
 * carry deterministic rules gets longer, and every line added to it competes
 * for attention with the lines that need judgement. The counts are logged: a
 * RISING strip count means the prompt is drifting and the model is leaning on
 * this net.
 */
/**
 * Is this name just roster entries wearing a disguise?
 *
 * THE CASE THIS EXISTS FOR: a model returned `"ZOUCHE YARDLEY"` for a scene
 * whose roster held ZOUCHE and YARDLEY as separate speaking characters. Two
 * roster names concatenated into one string. The exact-match check passed it
 * through — the joined string equals neither name — so a roster repeat entered
 * the delta as an invented character, and it would have been scored as a false
 * positive against a label that could never contain it.
 *
 * STRUCTURAL, not a special case for two-name joins. A returned name whose
 * tokens are WHOLLY accounted for by roster tokens is a repeat however it was
 * assembled — two names, three, or reordered.
 *
 * TWO CONDITIONS KEEP IT SAFE, and both are needed:
 *   - at least two tokens, so a single-token name is left to the exact match
 *     above and a one-word delta is never touched
 *   - EVERY token covered. "GRAHAM'S MOTHER" against a roster holding GRAHAM
 *     survives, because MOTHER is not a roster token — which is right, she is
 *     a different person.
 *
 * THE RESIDUAL RISK, stated rather than hidden: a genuine character whose full
 * name is composed only of tokens that also appear as separate roster entries
 * — a roster of REDFIELD and TREHAM plus a distinct person "REDFIELD TREHAM" —
 * would be stripped. No scene in the corpus has that shape, and the counts are
 * reported every run, so a rising strip count is the signal that one has
 * arrived.
 */
function isRosterRecombination(name: string, rosterTokens: Set<string>): boolean {
  const tokens = normaliseCue(name).split(' ').filter((t) => t !== '');
  if (tokens.length < 2) return false;
  return tokens.every((t) => rosterTokens.has(t));
}

export function stripUnwantedDelta(
  extraction: CostumeExtraction,
  roster: { cue: string }[],
  counts: CleanupCounts,
): CostumeExtraction {
  const known = new Set(roster.map((c) => normaliseCue(c.cue)));
  const rosterTokens = new Set(
    roster.flatMap((c) => normaliseCue(c.cue).split(' ')).filter((t) => t !== ''),
  );
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const name of extraction.present_characters) {
    const key = normaliseCue(name);
    if (key === '') continue;
    if (known.has(key) || isRosterRecombination(name, rosterTokens)) {
      counts.rosterRepeats += 1;
      continue;
    }
    if (seen.has(key)) {
      counts.duplicates += 1;
      continue;
    }
    seen.add(key);
    kept.push(name);
  }
  return { ...extraction, present_characters: kept };
}

/** What one provider call returns, before any interpretation. */
export interface RawCall {
  /** Parsed JSON body of the model's structured output, or null if none. */
  json: unknown;
  /** Raw payload, kept for debugging. */
  payload: unknown;
  inputTokens: number;
  outputTokens: number;
  /**
   * The model this call ACTUALLY went to.
   *
   * Reported by the adapter because the adapter is the only layer that knows —
   * `provider.ts` forbids anything above it from naming a model. Required, so a
   * new adapter cannot forget it and have its results attributed to whatever
   * the caller happened to ask for.
   */
  model: string;
  /** Set when the CALL failed rather than the model — 429, 5xx, no JSON. */
  providerError?: string;
  /** Set when the SERVICE refused for one of its own limits; nothing was billed. */
  limit?: ServiceLimit;
}

/**
 * Which model tier a call is for.
 *
 * THE ENGINE CHOOSES WHEN, THE ADAPTER CHOOSES WHAT. `provider.ts`: "NEVER
 * HARDCODE A PROVIDER ABOVE THE ADAPTER LAYER. Anything that names a model, a
 * URL, an env var or a pricing table lives below this line." So this file
 * decides that a failed scene's repair goes up a tier, and never learns that
 * the tier is called Sonnet.
 *
 * An adapter with no higher tier maps both values to the same model. That is a
 * provider which does not escalate, NOT one that failed to — see the
 * falling-through note on {@link repairOne}.
 */
export type CallTier = 'primary' | 'escalated';

/** Everything a call needs to know beyond the scenes themselves. */
export interface CallContext {
  tier: CallTier;
  /**
   * Validation errors from the attempt being repaired, for the prompt.
   *
   * Empty on a first attempt. §4.3 asks for "one repair attempt that includes
   * the validation error"; without these the repair is the same prompt at
   * temperature 0, which is a second charge for the first answer.
   */
  violations: readonly string[];
}

export type CallFn = (
  scenes: { ref: string; input: EvalSceneInput }[],
  batched: boolean,
  context: CallContext,
) => Promise<RawCall>;

/** A first attempt: primary tier, nothing to correct. */
const FIRST_ATTEMPT: CallContext = { tier: 'primary', violations: [] };

/**
 * Price one model's tokens, or null when that model has no entry.
 *
 * A FUNCTION RATHER THAN A SINGLE PRICE, because a run can now span two models
 * and summed tokens x one price is wrong the moment it does. See the costing
 * note in {@link runBatched}.
 */
export type PriceLookup = (model: string) => TokenPrice | null;

/**
 * What the engine needs to know about an adapter's models, and no more.
 *
 * One parameter rather than two so the arity does not creep, and so the two
 * facts that must agree — which model a first attempt uses, and how to price
 * whatever comes back — are supplied together. Both stay BELOW the adapter
 * line: the engine receives a string it never interprets and a function it
 * never looks inside.
 */
export interface AdapterModels {
  /** The model a first attempt uses, after defaults and env overrides. */
  primary: string;
  priceOf: PriceLookup;
}

export interface BatchRunResult extends ProviderResult {
  cleanup: CleanupCounts;
  /** Batches that came back with every required field empty. See below. */
  degenerateBatches: number;
  /** Extractions that were the right SHAPE and the wrong CONTENT. */
  contentRepairs: number;
  /** Scene index -> why the PROVIDER failed. Never merged with model quality. */
  providerErrors: Map<number, string>;
  /**
   * Scene index -> the service limit that left it unanswered (too large, or the
   * minute's or the day's allowance used up). A subset of `providerErrors`'
   * keys: those scenes have NO answer and, for the refused call, nothing
   * billed, so a caller can keep what it had for them rather than overwrite it.
   */
  serviceLimits: Map<number, ServiceLimit>;
  /** Refs that came back missing or duplicated. A provider failure. */
  refFailures: string[];
  batchSize: number;
  /**
   * Scenes whose repair ran on the escalated tier.
   *
   * ON THE INTERFACE, NOT IN A LOG. Same reasoning as the `cleanup` counters
   * above, which `architecture.md` §4.3 states: "a RISING count means the
   * prompt is drifting". An escalation is a validation failure that cost extra
   * money to recover from, so a rising rate is both a quality signal and a
   * billing one — and the caller is what decides whether a run meant anything.
   */
  escalations: number;
  /**
   * `escalations` over scenes attempted.
   *
   * Carried beside the count rather than instead of it, because
   * `test/eval/README.md` requires a denominator in the output: "`0.125 (7/56)`
   * invites the question `7/56 of what?`; `0.125` does not." The denominator is
   * `data.length`, which is on this interface already.
   */
  escalationRate: number;
  /**
   * Distinct models that actually ran, in first-seen order.
   *
   * One entry is the normal case. Two means the run escalated, and a report
   * naming only the requested model would be describing half of it.
   */
  modelsUsed: string[];
}

/**
 * Run a whole eval set through one adapter's call function.
 *
 * `scene_ref` is `s0`, `s1`… by position, so a dropped or duplicated scene is
 * detectable rather than merely suspected.
 */
/**
 * USD per million tokens for one model. `null` anywhere this is expected means
 * the model is not in the table and its cost is UNKNOWN — never free.
 */
export interface TokenPrice {
  input: number;
  output: number;
}

/**
 * Look a model up in an adapter's pricing table.
 *
 * Exists so the lookup is one greppable call rather than a `??` at each call
 * site, because the `??` is where the wrong default gets written. There is no
 * default here on purpose: a miss returns null and null means unknown.
 */
export function priceFor(
  table: Record<string, TokenPrice>,
  model: string,
): TokenPrice | null {
  return table[model] ?? null;
}

export async function runBatched(
  provider: ProviderName,
  scenes: EvalSceneInput[],
  options: ExtractOptions,
  call: CallFn,
  models: AdapterModels,
): Promise<BatchRunResult> {
  const { primary: primaryModel, priceOf } = models;
  const batchSize = Math.max(1, options.batchSize ?? 8);
  const batched = batchSize > 1;
  const started = Date.now();
  const escalate = options.escalateOnValidationFailure ?? true;

  const data: (ExtractionOutcome | null)[] = new Array(scenes.length).fill(null);
  const raw: unknown[] = new Array(scenes.length).fill(null);
  const providerErrors = new Map<number, string>();
  const serviceLimits = new Map<number, ServiceLimit>();
  const refFailures: string[] = [];
  const cleanup: CleanupCounts = { rosterRepeats: 0, duplicates: 0 };
  let degenerateBatches = 0;
  let contentRepairs = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let escalations = 0;

  /*
   * ── COSTING A RUN THAT SPANS TWO MODELS ──
   *
   * This used to sum every call's tokens and multiply the total by ONE price.
   * That was correct while a run was single-model and silently wrong the moment
   * escalation made it otherwise: a scene repaired on the dearer tier would have
   * been billed at the cheaper one, UNDER-reporting spend. Under-reporting is
   * the dangerous direction for a money figure — it is the direction nobody
   * audits, because the number looks affordable.
   *
   * So cost accrues PER CALL, at the price of the model that made that call.
   *
   * AND AN UNKNOWN POISONS THE TOTAL rather than being skipped. `sumCost` in the
   * eval runner already holds this line — "0.5 + unknown is not 0.5" — and the
   * same has to be true here: one call on an unpriced model makes the whole
   * run's cost unknown, not the sum of the priced rest. Treating the unpriced
   * call as zero would understate, in the direction nobody audits.
   */
  let costUsd = 0;
  let anyUnpriced = false;
  const modelsUsed: string[] = [];

  /** Record one call's real usage against the model that actually made it. */
  function accrue(result: RawCall): void {
    inputTokens += result.inputTokens;
    outputTokens += result.outputTokens;
    if (!modelsUsed.includes(result.model)) modelsUsed.push(result.model);
    const price = priceOf(result.model);
    if (price === null) {
      anyUnpriced = true;
      return;
    }
    costUsd +=
      (result.inputTokens / 1e6) * price.input + (result.outputTokens / 1e6) * price.output;
  }

  /*
   * ── THE LOOP WAS THE SERIALISER, NOT JUST THE PACING ──
   *
   * `await runOneBatch(start)` in sequence meant one call in flight however
   * generous the rate limit was. The provider adapter now holds a semaphore
   * derived from the measured TPM (see `concurrencyFor`), so the work is
   * started as a set and the ADAPTER decides how many actually run at once.
   * This loop no longer decides anything about rate; it only decides ordering,
   * and there is no ordering requirement between batches.
   *
   * SAFE BECAUSE THE SHARED STATE IS DISJOINT OR ATOMIC. `raw`, `data` and
   * `providerErrors` are written at indices derived from `start`, which no two
   * batches share. The counters (`inputTokens`, `contentRepairs`,
   * `degenerateBatches`, `cleanup`) are read-modify-written in a single
   * synchronous statement immediately after their own `await`, and a
   * single-threaded runtime cannot interleave inside one. Checked
   * deliberately rather than assumed — a `+=` straddling an `await` would be a
   * real lost update.
   *
   * `allSettled`, not `all`: one batch throwing must not abandon the rest,
   * because every batch that has already spent money still has an answer worth
   * recording. A rejection is re-raised after the set completes.
   */
  const failures: unknown[] = [];
  await Promise.allSettled(
    Array.from({ length: Math.ceil(scenes.length / batchSize) }, (_, n) => n * batchSize)
      .map(async (start) => {
        /*
         * TWO CATCHES, NOT A `finally`, AND THE DIFFERENCE IS A LIVE GUARD.
         *
         * ── WHAT WAS WRONG ──
         *
         * This was `try { runOneBatch } catch { failures.push } finally {
         * onBatchComplete() }`, and A THROW FROM A `finally` DOES NOT REACH THE
         * SIBLING `catch`. It propagates out of this async arrow instead,
         * `Promise.allSettled` records a rejection nobody reads, `failures`
         * stays empty, and the `if (firstFailure !== undefined)` re-raise below
         * never fires. The run then completes normally and reports success.
         *
         * `onBatchComplete` is THE ONLY WAY A COST CEILING STOPS A RUN, and both
         * callers throw to do it — `assertUnderCeiling` for the eval's
         * `--max-cost`, `assertScriptUnderCeiling` for the API's per-script 409.
         * So the MID-RUN ceiling could not abort anything: it spent to the end
         * of the script either way.
         *
         * WHY IT SURVIVED. The PRE-RUN check is a different code path and was
         * never affected — `analyse.ts` refuses a script already over its
         * allowance before calling any provider — and that is the path the
         * existing tests drive: "a 409 carrying the spend, BEFORE any provider is
         * called" (architecture.md §4.5). `budget.test.ts` likewise calls the
         * guard function directly. Nothing drove a throwing hook THROUGH
         * `runBatched`, which is the half that was broken.
         *
         * Exactly the shape §4.5 warns about, in its own words: "a guard that
         * silently does not apply is worse than no guard — it is a guard
         * somebody trusts."
         *
         * ── WHY NOT JUST A CALL AT THE END OF THE BODY ──
         *
         * The original reasoning holds and is kept: the body has several early
         * returns — provider error, single-scene, batch parse failure,
         * degeneracy — and a hook placed after them would be skipped by exactly
         * the batches most worth stopping on. A run that is failing AND spending
         * is the case `--max-cost` exists for.
         *
         * Two sequential try/catch blocks keep both properties at once: the hook
         * runs whatever the body did, and its throw is recorded where the
         * re-raise can find it.
         */
        try {
          await runOneBatch(start);
        } catch (error) {
          failures.push(error);
        }
        try {
          options.onBatchComplete?.();
        } catch (error) {
          failures.push(error);
        }
      }),
  );
  // Surfaced, never swallowed. An abort or a budget stop is a real signal and
  // the caller decides what it means.
  const firstFailure = failures[0];
  if (firstFailure !== undefined) throw firstFailure;

  async function runOneBatch(start: number): Promise<void> {
    const slice = scenes.slice(start, start + batchSize);
    const refs = slice.map((_, i) => `s${start + i}`);
    const tagged = slice.map((input, i) => ({ ref: refs[i] as string, input }));

    const result = await call(tagged, batched, FIRST_ATTEMPT);
    accrue(result);
    for (let i = 0; i < slice.length; i += 1) raw[start + i] = result.payload;

    if (result.providerError !== undefined) {
      for (let i = 0; i < slice.length; i += 1) {
        providerErrors.set(start + i, result.providerError);
        if (result.limit !== undefined) serviceLimits.set(start + i, result.limit);
        data[start + i] = {
          ok: false, errors: [result.providerError], attempts: 1, text: '',
          model: result.model, escalated: false,
        };
      }
      return;
    }

    if (!batched) {
      const parsed = parseExtraction(result.json);
      const only = slice[0];
      /*
       * BATCH SIZE 1 STILL ESCALATES.
       *
       * This path used to record a failure outright, reasoning that "there is no
       * smaller call to retry with" — true, and about BATCH SIZE, which is a
       * different axis from MODEL TIER. A schema violation on a scene sent
       * entirely on its own cannot be contamination from a neighbour, so it is
       * the purest case of the model simply not managing the contract, which is
       * exactly what the higher tier is for.
       *
       * Compatible with size 1's job as the isolation control: escalation
       * introduces no neighbour influence. A run that must stay on one model
       * sets `escalateOnValidationFailure: false`.
       */
      if (!parsed.ok) {
        data[start] = only === undefined || !escalate
          ? {
            ok: false, errors: parsed.errors, attempts: 1,
            text: JSON.stringify(result.json).slice(0, 400),
            model: result.model, escalated: false,
          }
          : await repairOne({ ref: refs[0] as string, input: only }, start, parsed.errors);
        return;
      }
      const single = stripUnwantedDelta(parsed.value, only?.speakingCharacters ?? [], cleanup);
      const singleContent = checkContent(single);
      if (!singleContent.ok) {
        // Recorded as a failure rather than written when the repair also fails:
        // a scene reporting UNGENERATED is honest; a stored brief we know is
        // wrong is not.
        contentRepairs += 1;
        const violations = singleContent.violations.map((v) => `content: ${v.field} ${v.detail}`);
        data[start] = only === undefined || !escalate
          ? {
            ok: false, errors: violations, attempts: 1,
            text: JSON.stringify(single).slice(0, 400),
            model: result.model, escalated: false,
          }
          : await repairOne({ ref: refs[0] as string, input: only }, start, violations);
        return;
      }
      data[start] = {
        ok: true, value: single, attempts: 1, model: result.model, escalated: false,
      };
      return;
    }

    const parsed = parseBatch(result.json);
    if (!parsed.ok) {
      // The whole batch failed to parse. Every scene in it gets repaired
      // individually below rather than being written off together — one bad
      // scene must not fail the other seven.
      for (const [i, input] of slice.entries()) {
        data[start + i] = await repairOne(
          { ref: refs[i] as string, input }, start + i, parsed.errors,
        );
      }
      return;
    }

    // REF INTEGRITY. Exactly once each, no strangers.
    const byRef = new Map<string, WireBatchItem>();
    const duplicates: string[] = [];
    for (const item of parsed.items) {
      if (byRef.has(item.scene_ref)) duplicates.push(item.scene_ref);
      else byRef.set(item.scene_ref, item);
    }
    const missing = refs.filter((r) => !byRef.has(r));
    const strangers = [...byRef.keys()].filter((r) => !refs.includes(r));
    if (missing.length > 0 || duplicates.length > 0 || strangers.length > 0) {
      refFailures.push(
        `batch ${start}: missing ${missing.length}, duplicate ${duplicates.length}, ` +
          `unknown ${strangers.length}`,
      );
    }

    // BATCH DEGENERACY. Eight scenes agreeing that they have no costume brief
    // is not eight independent judgements — it is mode collapse, and it
    // happened: batch 0 of a real run returned an empty costume_brief for
    // every one of its eight scenes. Intermittent, so it will recur.
    //
    // Treated as a PROVIDER failure rather than model output, because a batch
    // that answers as one unit has stopped being a batch of answers. Retried
    // at size 1; only if the scenes still come back empty individually is it a
    // real result.
    const allEmpty =
      slice.length > 1 &&
      refs.every((r) => {
        const item = byRef.get(r);
        return item !== undefined && item.costume_brief.trim() === '';
      });
    if (allEmpty) {
      degenerateBatches += 1;
      for (const [i, input] of slice.entries()) {
        data[start + i] = await repairOne(
          { ref: refs[i] as string, input }, start + i,
          [`batch ${start} returned an empty costume_brief for every scene in it`],
        );
      }
      return;
    }

    for (const [i, input] of slice.entries()) {
      const ref = refs[i] as string;
      const item = byRef.get(ref);
      if (item === undefined) {
        // Dropped by the provider. Retry alone; still counted as a provider
        // failure if that also fails.
        data[start + i] = await repairOne(
          { ref, input }, start + i,
          [`the batch omitted scene_ref ${ref}`],
        );
        continue;
      }
      const { scene_ref: _ref, ...rest } = item;
      const value = stripUnwantedDelta(
        normaliseExtraction(rest), input.speakingCharacters, cleanup,
      );
      /**
       * CONTENT VALIDITY IS A GATE, NOT A SCORE.
       *
       * A brief that names another scene is the wrong shape of wrong: correct
       * types, plausible prose, describing something else. Counting it and
       * storing it anyway would put a specific, confident, wrong costume note
       * in front of a costume director.
       *
       * So it takes the SAME road a schema failure takes — repair the scene
       * alone, and if that also fails, record a failure rather than write it.
       * The repair is at batch size 1 by construction, which is exactly the
       * condition under which cross-scene contamination does not occur.
       *
       * THIS ALSO MAKES BATCH SIZE SELF-POLICING. Raising it later to save
       * money reintroduces contamination, and the gate catches it on the next
       * run rather than a document nobody reads catching it in review.
       */
      const content = checkContent(value);
      if (!content.ok) {
        contentRepairs += 1;
        data[start + i] = await repairOne(
          { ref, input }, start + i,
          content.violations.map((v) => `content: ${v.field} ${v.detail}`),
        );
        continue;
      }
      data[start + i] = {
        ok: true, value, attempts: 1, model: result.model, escalated: false,
      };
    }
  }

  return {
    data,
    usage: { inputTokens, outputTokens },
    // NULL, not zero, when ANY call ran on a model the adapter holds no price
    // for. See ProviderResult.costUsd — a cost nobody can compute must not be
    // reported as a cost of nothing — and the costing note above for why one
    // unpriced call poisons the whole total rather than being skipped.
    costUsd: anyUnpriced ? null : costUsd,
    latencyMs: Date.now() - started,
    raw,
    providerErrors,
    serviceLimits,
    refFailures,
    cleanup,
    degenerateBatches,
    contentRepairs,
    batchSize,
    escalations,
    // Denominator is data.length, which is on this interface. A zero-scene run
    // is rate 0 rather than NaN: nothing was attempted, so nothing escalated.
    escalationRate: scenes.length === 0 ? 0 : escalations / scenes.length,
    modelsUsed,
  };

  /**
   * Retry ONE scene on its own, ONE time, on the escalated tier.
   *
   * A schema violation in a batch is usually about that scene rather than the
   * batch, and failing the other seven with it would turn one bad extraction
   * into eight.
   *
   * ── WHAT ESCALATION IS AND IS NOT ──
   *
   * `architecture.md` §4.1: route Haiku-first, escalate on validation failure.
   * §4.3: "On failure: **one** repair attempt that includes the validation
   * error, escalated to Sonnet 5. On second failure, mark that scene
   * `analysis_failed` and move on. **A failed scene must never fail the
   * script.**"
   *
   * All three clauses are load-bearing and all three are implemented here:
   *
   *   ONE attempt. There is no loop. A second failure returns an `ok: false`
   *   outcome and the caller writes it beside the scenes that succeeded.
   *
   *   THE ERRORS GO WITH IT. `violations` reaches the prompt via
   *   `renderRepair`. Without them a temperature-0 retry of an identical prompt
   *   is a second charge for the first answer.
   *
   *   THE SCENE FAILS, NOT THE SCRIPT. Nothing here throws. The only throw in
   *   this file comes from `onBatchComplete` — the cost ceiling — which is a
   *   deliberate abort rather than a scene-level failure.
   *
   * ── FALLING THROUGH IS PART OF THE DESIGN ──
   *
   * An adapter with no higher tier maps `'escalated'` to its primary model and
   * reports that model back. The outcome then records `escalated: false`, which
   * is TRUE: no escalation happened. It does not record a failure to escalate,
   * because "this provider has one tier" and "escalation broke" are different
   * facts and only one of them is worth waking somebody for. `CLAUDE.md`: a
   * premise that does not hold must mean "this mechanism does not describe this
   * input", not "there is no answer".
   *
   * The adapter is asked what ran rather than being trusted to have obeyed:
   * `escalated` is computed by comparing the model that came back against the
   * model the first attempt used, so an adapter that ignores the tier is
   * reported accurately instead of being taken at its word.
   */
  async function repairOne(
    one: { ref: string; input: EvalSceneInput },
    index: number,
    violations: readonly string[],
  ): Promise<ExtractionOutcome> {
    const tier: CallTier = escalate ? 'escalated' : 'primary';
    const retry = await call([one], false, { tier, violations });
    accrue(retry);
    // MEASURED, NOT ASSUMED. An adapter that cannot escalate returns its
    // primary model here, and this comparison is what notices.
    const didEscalate = escalate && retry.model !== primaryModel;
    if (didEscalate) escalations += 1;
    const provenance = { model: retry.model, escalated: didEscalate };

    if (retry.providerError !== undefined) {
      providerErrors.set(index, retry.providerError);
      if (retry.limit !== undefined) serviceLimits.set(index, retry.limit);
      return { ok: false, errors: [retry.providerError], attempts: 2, text: '', ...provenance };
    }
    const parsed = parseExtraction(retry.json);
    if (!parsed.ok) {
      return {
        ok: false,
        errors: parsed.errors,
        attempts: 2,
        text: JSON.stringify(retry.json).slice(0, 400),
        ...provenance,
      };
    }
    // The gate applies to the repair too. A retry that comes back still naming
    // another scene has not been repaired, and writing it because it was the
    // second attempt would defeat the whole point.
    const content = checkContent(parsed.value);
    if (!content.ok) {
      return {
        ok: false,
        errors: content.violations.map((v) => `content: ${v.field} ${v.detail}`),
        attempts: 2,
        text: JSON.stringify(parsed.value).slice(0, 400),
        ...provenance,
      };
    }
    return { ok: true, value: parsed.value, attempts: 2, ...provenance };
  }
}
