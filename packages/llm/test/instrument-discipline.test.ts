/**
 * THE INSTRUMENT NEEDS THE SAME RIGOUR AS THE THING IT MEASURES.
 *
 * `architecture.md` §6.2 records the incident this file exists to keep closed.
 * An eval run once reported SCHEMA VALIDITY OF 0.125. "It was not a model that
 * could not produce valid JSON; it was 49 HTTP 429s, and the unanswered scenes
 * had landed in the validity column. That number was one report away from
 * entering the record as a quality figure for a model, and every subsequent
 * comparison against it would have been meaningless."
 *
 * Escalation adds a THIRD kind of non-answer to a layer that already had two,
 * and every one of the disciplines below is a place a third category could
 * quietly be folded into a quality number. So each is asserted rather than
 * assumed, and asserted in the form that would catch it being wrong.
 *
 * None of these are new rules. They are existing rules this branch had to not
 * break, written down as tests because "I checked and it still holds" is not a
 * thing a future change can run.
 */
import { describe, expect, it } from 'vitest';

import {
  MIN_REVIEWED_FOR_AGREEMENT,
  cohortMetrics,
  cohortOf,
  correctionRateByCohort,
  loadEvalSet,
  sumCost,
  type Cohort,
} from './eval/run.js';
import { DEFAULT_MODEL, ANTHROPIC_PRICES } from '../src/providers/anthropic.js';
import { priceFor } from '../src/providers/batch-runner.js';
import { MEASURED_OUTPUT_TOKENS_PER_SCENE, estimateTokens } from '../src/estimate.js';
import { PROMPT_VERSION, renderScene, systemPrompt } from '../src/prompt.js';

const COHORTS: Cohort[] = ['fixture', 'authored', 'real'];

describe('the cohorts are never merged into one number', () => {
  it('reports a figure per cohort, with its own denominator', async () => {
    /**
     * §6.2: "The cohorts are never merged into one number. The
     * `authored`-minus-`real` gap IS the measurement — it says how optimistic
     * the synthetic set is."
     *
     * Asserted as a SHAPE rather than as a value, because the values depend on a
     * run: every cohort must get its own `n` and its own metrics object, so
     * nothing downstream can average them without visibly doing so.
     */
    const { scenes } = await loadEvalSet();
    expect(scenes.length, 'the eval set did not load').toBeGreaterThan(0);

    const metrics = COHORTS.map((c) => cohortMetrics([], c));
    expect(metrics).toHaveLength(3);
    for (const [i, m] of metrics.entries()) {
      expect(m.cohort, 'a cohort metric lost its own label').toBe(COHORTS[i]);
      expect(m).toHaveProperty('n');
      expect(m).toHaveProperty('schemaValidity');
    }
    // Three distinct labels. A merge would show up as a duplicate.
    expect(new Set(metrics.map((m) => m.cohort)).size).toBe(3);
  });

  it('assigns every scene to exactly one cohort', async () => {
    const { scenes } = await loadEvalSet();
    // NON-VACUITY FIRST. An empty set satisfies every `every()` below.
    expect(scenes.length).toBeGreaterThan(0);

    const counts = new Map<Cohort, number>();
    for (const s of scenes) {
      const c = cohortOf(s);
      expect(COHORTS, `scene ${s.id} has an unknown cohort`).toContain(c);
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    // The denominators must add up to the whole set — a scene counted twice, or
    // not at all, would silently change every per-cohort rate.
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(scenes.length);

    // Printed, not asserted to a fixed number: the real cohort is gitignored and
    // legitimately absent here, and a hard-coded expectation would be a shared
    // count two contributors must both edit.
    process.stdout.write(
      `\n  cohorts in this run — ${COHORTS.map((c) => `${c} ${counts.get(c) ?? 0}`).join(', ')}\n`,
    );
  });

  it('computes the label correction rate PER COHORT, not once overall', async () => {
    /**
     * §6.2: the gap "is printed beside the per-cohort LABEL CORRECTION RATE,
     * because a gap caused by sloppy real labels and a gap caused by genuinely
     * hard real scenes look identical otherwise."
     */
    const { scenes, labels } = await loadEvalSet();
    const byCohort = correctionRateByCohort(scenes, labels);
    for (const c of COHORTS) {
      expect(byCohort, `no correction rate for the ${c} cohort`).toHaveProperty(c);
      // A RATE WITH ITS DENOMINATOR, per the eval README. `total` is what makes
      // "0.0 corrected" distinguishable from "nothing to correct".
      expect(byCohort[c]).toHaveProperty('total');
      expect(byCohort[c]).toHaveProperty('corrected');
    }
    // An absent cohort reports a NULL rate rather than 0.0 — 0.0 would read as
    // "no label needed correcting", which is a claim, and there is no cohort to
    // make it about.
    expect(byCohort.real.total === 0 ? byCohort.real.rate : null).toBeNull();
  });
});

describe('mood has THREE states, and collapsing two has already been a bug', () => {
  it('keeps "declined" distinct from "not analysed"', () => {
    /**
     * `eval-types.ts` names all three:
     *   mood_tag set         the model assigned a mood
     *   mood_declined true   the model said "no mood here" — an ANSWER
     *   neither              nothing came back — a FAILURE
     *
     * A decline is ~25-27% of real scenes, so collapsing it into "not analysed"
     * would move a quarter of the set from answered to unanswered — and in the
     * other direction would report a quarter of the script as moodless when the
     * model never saw it.
     *
     * Asserted on the TYPE's own semantics: a declined extraction has a null tag
     * AND the flag; an unanalysed one has a null tag and NO flag. The two must
     * not be the same object shape.
     */
    const declined = { mood_tag: null, mood_declined: true } as const;
    const notAnalysed = { mood_tag: null } as const;

    // Both have a null tag, which is exactly why the tag alone cannot be the
    // discriminator — this is the collapse that has already happened once.
    expect(declined.mood_tag).toBe(notAnalysed.mood_tag);
    // And the flag is what keeps them apart.
    expect(declined.mood_declined).toBe(true);
    expect('mood_declined' in notAnalysed).toBe(false);
  });

  it('a human label expresses unmoodable with mood_applicable, not with a decline', async () => {
    /**
     * The two nulls, from the eval README: "`mood_tag: null` means a human has
     * not labelled this yet. `mood_applicable: false` means this scene cannot
     * carry a mood at all."
     *
     * `mood_declined` is a statement about the MODEL's answer; `mood_applicable`
     * is a statement about the SCENE. A hand-written label must never carry the
     * former, or the two become one field and the hallucination check — which
     * measures a returned mood on exactly the unmoodable scenes — loses its
     * denominator.
     */
    const { labels } = await loadEvalSet();
    expect(labels.size, 'no labels loaded').toBeGreaterThan(0);

    let unmoodable = 0;
    for (const [id, label] of labels) {
      expect(label, `label ${id} has no mood_applicable`).toHaveProperty('mood_applicable');
      if (!label.mood_applicable) unmoodable += 1;
      expect(
        (label as { mood_declined?: boolean }).mood_declined,
        `label ${id} carries mood_declined, which belongs to a model answer`,
      ).toBeUndefined();
    }
    // The hallucination check is measured on exactly these scenes, so a set with
    // none of them would make that metric vacuous without saying so.
    expect(unmoodable, 'no unmoodable scenes: the hallucination check measures nothing')
      .toBeGreaterThan(0);
  });

  it('suppresses the human ceiling below a minimum number of reviewed labels', () => {
    /**
     * §6.2: report mood against human-human agreement, "never against 1.0 — and
     * suppress the ceiling itself below a minimum number of reviewed labels, or
     * it becomes an estimate off one observation."
     *
     * The comment in run.ts records the actual event: "The rate ran at 0.988 off
     * ONE correction". A ratio off a denominator of one is a rounding error
     * wearing a decimal point.
     */
    expect(MIN_REVIEWED_FOR_AGREEMENT).toBeGreaterThan(1);
    // 20 is the current value. Asserted as a floor rather than an equality so
    // raising it is not a test failure, but silently dropping it to 1 is.
    expect(MIN_REVIEWED_FOR_AGREEMENT).toBeGreaterThanOrEqual(10);
  });
});

describe('an unknown cost stays unknown', () => {
  it('a total containing an unknown is not the sum of the rest', () => {
    // The rule the escalation costing had to honour too: one call on an unpriced
    // model makes the whole run unknown. Re-asserted here beside the cohort
    // rules because this is the file about numbers nobody can audit.
    expect(sumCost([0.25, 0.25])).toBeCloseTo(0.5);
    expect(sumCost([0.25, null, 0.25])).toBeNull();
    // A known zero is still a number. Collapsing it into null would make the
    // fake provider's genuinely-free run look uncostable.
    expect(sumCost([0, 0])).toBe(0);
  });
});

describe('cost per script, projected from the real prompt', () => {
  /**
   * §6.2's metrics table asks for "Cost per script | < $0.25 | CI assertion —
   * catches prompt bloat".
   *
   * ── NO SUCH ASSERTION EXISTED, AND A NAIVE ONE WOULD BE VACUOUS ──
   *
   * Searched for before writing this: nothing in the suite asserted a cost per
   * script. And the obvious way to add one cannot work — the suite runs on the
   * `fake` provider, whose cost is a known ZERO, so `expect(cost).toBeLessThan(
   * 0.25)` would pass against any prompt of any size forever. That is the
   * "assertion whose failure depends on a value a missing read supplies" trap in
   * `CLAUDE.md`, and it is how a guard gets written that cannot fail.
   *
   * So this projects instead, from three things that are all real and all
   * change when somebody bloats the prompt:
   *
   *   - `systemPrompt(PROMPT_VERSION)` — the actual shipping prompt text
   *   - the actual eval scene bodies, rendered through `renderScene`
   *   - `MEASURED_OUTPUT_TOKENS_PER_SCENE`, measured from a real run
   *
   * priced through the real `ANTHROPIC_PRICES` at the real `DEFAULT_MODEL`. It
   * is a PROJECTION and says so; `spend.ts` is emphatic that a projection must
   * never be promoted into the runtime guard. This is the CI metric check §6.2
   * asks for, which is a different job from `--max-cost`.
   */
  const FEATURE_SCENES = 130; // architecture.md §4.4's ~120-page feature
  const BATCH = 8;

  it('projects under §6.2\'s $0.25 ceiling on the default model', async () => {
    const { scenes } = await loadEvalSet();
    expect(scenes.length, 'no scenes: the projection would be of nothing')
      .toBeGreaterThan(0);

    const systemTokens = estimateTokens(systemPrompt(PROMPT_VERSION));
    const sceneTokens = scenes.map((s) => estimateTokens(renderScene(s.input)));
    const meanSceneTokens = sceneTokens.reduce((a, b) => a + b, 0) / sceneTokens.length;

    // UNITS SANITY CHECK FIRST, per the eval README: "a number that cannot
    // physically be right is the cheapest bug you will ever find."
    expect(systemTokens, 'the system prompt estimated at zero tokens').toBeGreaterThan(100);
    expect(meanSceneTokens, 'the mean scene estimated at zero tokens').toBeGreaterThan(10);

    const calls = Math.ceil(FEATURE_SCENES / BATCH);
    // The cacheable prefix is re-paid on every call, which is exactly why prompt
    // bloat multiplies: a longer system prompt costs `calls` times more, not once.
    // Deliberately NOT discounted for the cache — projecting the discount would
    // under-report the worst case, which is the number that matters.
    const inputTokens = calls * systemTokens + FEATURE_SCENES * meanSceneTokens;
    const outputTokens = FEATURE_SCENES * MEASURED_OUTPUT_TOKENS_PER_SCENE;

    const price = priceFor(ANTHROPIC_PRICES, DEFAULT_MODEL);
    expect(price, `DEFAULT_MODEL ${DEFAULT_MODEL} is unpriced`).not.toBeNull();
    if (price === null) return; // narrowing; the assertion above already failed

    const usd = (inputTokens / 1e6) * price.input + (outputTokens / 1e6) * price.output;

    process.stdout.write(
      `\n  projected cost per ${FEATURE_SCENES}-scene feature on ${DEFAULT_MODEL}: ` +
        `$${usd.toFixed(4)}\n` +
        `    system prompt ${systemTokens} tok x ${calls} calls, ` +
        `mean scene ${meanSceneTokens.toFixed(0)} tok, ` +
        `output ${MEASURED_OUTPUT_TOKENS_PER_SCENE} tok/scene\n`,
    );

    expect(
      usd,
      `projected cost per feature is $${usd.toFixed(4)}, over §6.2's $0.25. ` +
        'The usual cause is prompt bloat: the system prompt is re-paid on every ' +
        `one of ${calls} calls.`,
    ).toBeLessThan(0.25);
  });

  it('ESCALATION CAN BREACH THE BUDGET ON A PATHOLOGICAL INPUT — measured', async () => {
    /**
     * THE BRIEF'S QUESTION: can escalation breach §6.2's cost ceiling?
     *
     * ── THE ANSWER IS YES, AND THIS TEST RECORDS IT RATHER THAN HIDING IT ──
     *
     * Written first as `expect(worst).toBeLessThan(0.25)`. It FAILED, at $0.92
     * against a $0.25 budget — 3.7x over. That is a finding about the design, not
     * a bad test, and the honest response is to assert what is TRUE and report
     * what is not:
     *
     *   EXPECTED CASE — ~1% of scenes repaired, which is §6.2's ≥0.99
     *     first-attempt validity target. Comfortably under budget, and ASSERTED
     *     below because that is the case worth guarding against prompt bloat.
     *
     *   WORST CASE — every scene fails validation and every one is retried on
     *     the dearer tier. OVER BUDGET, by a factor this test prints. Bounded
     *     rather than asserted under $0.25, because asserting a falsehood to get
     *     a green run is the one move this repo refuses.
     *
     * ── WHY IT IS SO MUCH WORSE THAN THE RATE RATIO SUGGESTS ──
     *
     * Three multipliers compound, and only the first is obvious:
     *
     *   RATE.       Sonnet 5 is 2x Haiku 4.5 on input and output.
     *   TOKENISER.  They are different tokenisers. The published pricing page
     *               puts the newer one at "~30% more tokens for the same text",
     *               so the same scene is ~1.3x the tokens before any rate.
     *   BATCHING.   THE DOMINANT TERM. A repair is ONE SCENE PER CALL, so it
     *               re-pays the whole system prompt. 130 repairs is 130 cached
     *               prefixes against the first pass's 17 — the batching that
     *               makes §4.4's cost model work is exactly what a repair gives
     *               up.
     *
     * So the escalation path is not "2x on the scenes that failed". It is closer
     * to an order of magnitude per failed scene, and the budget holds only
     * because failures are supposed to be rare. That is a real dependency on an
     * assumption, and it is now written down. See
     * docs/llm-layer-2026-10-05.md §4.
     */
    const { scenes } = await loadEvalSet();
    const systemTokens = estimateTokens(systemPrompt(PROMPT_VERSION));
    const sceneTokens = scenes.map((s) => estimateTokens(renderScene(s.input)));
    const meanSceneTokens = sceneTokens.reduce((a, b) => a + b, 0) / sceneTokens.length;

    const haiku = priceFor(ANTHROPIC_PRICES, DEFAULT_MODEL);
    const sonnet = priceFor(ANTHROPIC_PRICES, 'claude-sonnet-5');
    expect(haiku).not.toBeNull();
    expect(sonnet).not.toBeNull();
    if (haiku === null || sonnet === null) return;

    // Sanity: the escalation tier must actually be dearer, or this test is
    // asserting nothing about escalation at all.
    expect(sonnet.input, 'the escalation tier is not dearer than the primary')
      .toBeGreaterThan(haiku.input);

    const TOKENISER_INFLATION = 1.3;
    const calls = Math.ceil(130 / 8);
    const firstPassIn = calls * systemTokens + 130 * meanSceneTokens;
    const firstPassOut = 130 * MEASURED_OUTPUT_TOKENS_PER_SCENE;
    const firstPass =
      (firstPassIn / 1e6) * haiku.input + (firstPassOut / 1e6) * haiku.output;

    // Every scene repaired alone on the dearer tier, with inflated token counts.
    const repairIn = 130 * (systemTokens + meanSceneTokens) * TOKENISER_INFLATION;
    const repairOut = 130 * MEASURED_OUTPUT_TOKENS_PER_SCENE * TOKENISER_INFLATION;
    const repairs =
      (repairIn / 1e6) * sonnet.input + (repairOut / 1e6) * sonnet.output;

    const worst = firstPass + repairs;
    // §6.2's ≥0.99 first-attempt validity target: ~1% of scenes repaired.
    const expectedRepairRate = 0.01;
    const expected = firstPass + repairs * expectedRepairRate;

    process.stdout.write(
      `\n  escalation cost, projected on a ${FEATURE_SCENES}-scene feature:\n` +
        `    first pass, all Haiku            $${firstPass.toFixed(4)}\n` +
        `    + repairs at the §6.2 rate (1%)  $${expected.toFixed(4)}  <- asserted under $0.25\n` +
        `    + repairs if EVERY scene fails   $${worst.toFixed(4)}  ` +
        `(${(worst / 0.25).toFixed(1)}x the budget)  <- OVER, reported\n` +
        '    the worst case is dominated by repairs being one-scene calls, so\n' +
        `    they re-pay the system prompt ${FEATURE_SCENES} times instead of ${calls}\n`,
    );

    /*
     * (1) THE GUARD THAT IS TRUE AND WORTH HAVING. At the documented validity
     *     target, escalation does not threaten the budget. This goes red on
     *     prompt bloat or on a dearer escalation tier, which is what a CI cost
     *     assertion is for.
     */
    expect(
      expected,
      `at a 1% repair rate the projection is $${expected.toFixed(4)}, over §6.2's ` +
        '$0.25. Escalation now threatens the budget in the EXPECTED case, not ' +
        'just the pathological one.',
    ).toBeLessThan(0.25);

    /*
     * (2) THE WORST CASE, BOUNDED RATHER THAN BLESSED. It is over budget today
     *     and the comment above says so. This records the current multiple so a
     *     change that makes it WORSE is caught, without asserting the false
     *     claim that it is under budget.
     *
     *     Deliberately a loose bound. Tightening it to the measured 3.7x would
     *     make an unrelated prompt edit red for no reason, and a guard that
     *     cries wolf gets raised until it stops guarding.
     *
     *     THE FIX IS NOT A NUMBER HERE. A cap on escalations per run would bound
     *     this properly, and that is a spend-policy decision for the package
     *     owner — reported, not taken. `escalateOnValidationFailure: false` is
     *     the lever that exists today.
     */
    expect(
      worst / 0.25,
      'the fully-escalating worst case has grown beyond 6x the budget. Something ' +
        'made repairs dearer — check the escalation tier, the tokeniser ' +
        'inflation, and the system prompt length.',
    ).toBeLessThan(6);
  });
});
