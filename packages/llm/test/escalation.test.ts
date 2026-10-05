/**
 * ESCALATION ON VALIDATION FAILURE — WATCHED FIRING, NOT ASSERTED TO EXIST.
 *
 * `CLAUDE.md`, on the cost ceiling that survived unwired: "a ceiling nobody has
 * watched stop anything is untested — that is exactly how this one survived."
 * The same is true of a recovery path. A test that asserts the code EXISTS —
 * that a constant is set, that a branch is present — passes against an
 * escalation that is never reached, which is the only way it can realistically
 * be broken.
 *
 * So every test below makes something go wrong on purpose and then asserts on
 * what actually ran. The stub is `makeFakeProvider({ invalidWhen })`, which
 * returns a payload of the right shape and the wrong type when told to. That is
 * a better instrument than a real model for this path, because the path only
 * executes once validation has already failed, and a real model that usually
 * succeeds would exercise it rarely and unrepeatably.
 *
 * ⚠ WHAT THESE TESTS DO NOT SHOW. They prove the MECHANISM: that a failure
 * escalates, that the errors travel with it, that a second failure is contained,
 * that the resolved model is recorded, and that the ceiling still fires. They
 * say NOTHING about whether Sonnet 5 can actually repair what Haiku 4.5 got
 * wrong. No key exists and no real call has been made. "Passes against the fake
 * provider" is a smaller claim than "passes".
 */
import { describe, expect, it } from 'vitest';

import { makeFakeProvider, FAKE_MODEL, type FakeCall } from '../src/providers/fake.js';
import { runBatched, type BatchRunResult } from '../src/providers/batch-runner.js';
import { renderRepair } from '../src/prompt.js';
import {
  CostCeilingExceeded,
  assertUnderCeiling,
  currentUsage,
  recordUsage,
  resetUsage,
} from '../src/spend.js';
import type { EvalSceneInput } from '../src/eval-types.js';

const ESCALATED_MODEL = 'fake-escalated';

function scene(n: number): EvalSceneInput {
  return {
    slug: `INT. LOCATION ${n} - DAY`,
    body: `Something happens in location ${n}.`,
    speakingCharacters: [],
    timeOfDay: 'DAY',
    pageCount: 1,
  };
}

/** A schema-valid wire body, for a stub that should succeed. */
const VALID = {
  present_characters: [], background_count: 0, setting_type: 'x', weather: '',
  continuity_notes: [], costume_brief: 'b', mood_tag: 'none', mood_label: '',
  mood_confidence: 0, garments: [],
};

/** Run the stub and hand back both the result and every call it made. */
async function run(
  scenes: EvalSceneInput[],
  stub: Parameters<typeof makeFakeProvider>[0],
  opts: Partial<Parameters<ReturnType<typeof makeFakeProvider>['extract']>[1]> = {},
): Promise<{ result: BatchRunResult; calls: FakeCall[] }> {
  const calls: FakeCall[] = [];
  const provider = makeFakeProvider({ ...stub, onCall: (c) => calls.push(c) });
  const result = await provider.extract(scenes, { promptVersion: 'test', ...opts });
  return { result: result as BatchRunResult, calls };
}

describe('escalation fires on validation failure', () => {
  it('retries a failed scene on the higher tier and RECOVERS it', async () => {
    const { result, calls } = await run([scene(1)], {
      escalationModel: ESCALATED_MODEL,
      // Fails on the primary model only, so the escalation is what rescues it.
      invalidWhen: ({ tier }) => tier === 'primary',
    }, { batchSize: 1 });

    // (1) THE STUB MUST HAVE BEEN CALLED TWICE, or everything below is vacuous.
    //     A non-vacuity guard, not boilerplate: with one call this test would be
    //     asserting about an escalation that never happened.
    expect(calls.map((c) => c.tier), 'the stub was not called twice').toEqual([
      'primary', 'escalated',
    ]);

    // (2) The escalated call went to the OTHER model.
    expect(calls[1]?.model).toBe(ESCALATED_MODEL);

    // (3) The scene came back good, on the second attempt, marked escalated.
    const outcome = result.data[0];
    expect(outcome?.ok).toBe(true);
    expect(outcome?.attempts).toBe(2);
    expect(outcome?.escalated).toBe(true);
  });

  it('carries the VALIDATION ERRORS into the repair call', async () => {
    /**
     * §4.3 asks for "one repair attempt that INCLUDES THE VALIDATION ERROR".
     * Without it the repair is the identical prompt at temperature 0 — a second
     * charge for the first answer rather than a correction.
     */
    const { calls } = await run([scene(1)], {
      escalationModel: ESCALATED_MODEL,
      invalidWhen: ({ tier }) => tier === 'primary',
    }, { batchSize: 1 });

    expect(calls[0]?.violations, 'a FIRST attempt must carry no violations').toEqual([]);
    const repair = calls[1]?.violations ?? [];
    expect(repair.length, 'the repair call was given no violations').toBeGreaterThan(0);
    // The real Zod message, naming the field that was wrong — not a generic
    // "invalid". A model cannot correct what it has not been told.
    expect(repair.join('\n')).toContain('present_characters');
  });

  it('puts those errors in the prompt the repair actually sends', async () => {
    // The violations reaching the CallContext is half the claim; reaching the
    // rendered body is the other half, and they are separate failures.
    const body = renderRepair(scene(1), ['present_characters: must be string[]']);
    expect(body).toContain('REJECTED');
    expect(body).toContain('present_characters: must be string[]');
    // Still the whole scene, so the model has what it needs to answer again.
    expect(body).toContain('INT. LOCATION 1 - DAY');

    // No violations is an ordinary retry and must not read as an empty
    // accusation.
    expect(renderRepair(scene(1), [])).not.toContain('REJECTED');
  });
});

describe('a failed scene fails the SCENE, never the script', () => {
  it('marks the scene, does not throw, and repairs exactly ONCE', async () => {
    /**
     * §4.3: "On second failure, mark that scene `analysis_failed` and move on.
     * A failed scene must never fail the script."
     *
     * The stub fails validation on BOTH tiers, so the escalation cannot save it.
     * The run must RESOLVE rather than reject, and the repair must happen once —
     * an escalation that retried until it worked would be an unbounded bill.
     */
    const calls: FakeCall[] = [];
    const provider = makeFakeProvider({
      escalationModel: ESCALATED_MODEL,
      invalidWhen: () => true,
      onCall: (c) => calls.push(c),
    });

    const result = await provider.extract([scene(0)], {
      promptVersion: 'test', batchSize: 1,
    }) as BatchRunResult;

    expect(calls.map((c) => c.tier)).toEqual(['primary', 'escalated']);
    expect(calls.filter((c) => c.tier === 'escalated'), 'more than one repair').toHaveLength(1);

    const outcome = result.data[0];
    expect(outcome?.ok).toBe(false);
    expect(outcome?.attempts).toBe(2);
    // Recorded as escalated even though it failed. The money was spent on the
    // dearer tier whether or not it helped, so the cost event happened.
    expect(outcome?.escalated).toBe(true);
  });

  it('a doomed batch does not take its scenes down with it', async () => {
    /**
     * The whole-batch case. The stub fails the BATCHED call, so every scene is
     * repaired individually — and on the escalated tier each one succeeds. Nine
     * scenes must come back, not one error.
     */
    const scenes = Array.from({ length: 9 }, (_, i) => scene(i));
    const { result, calls } = await run(scenes, {
      escalationModel: ESCALATED_MODEL,
      invalidWhen: ({ tier }) => tier === 'primary',
    });

    // 9 scenes at the default batch size of 8 = two batched calls, then one
    // escalated repair per scene.
    expect(calls.filter((c) => c.tier === 'primary' && c.batched)).toHaveLength(2);
    expect(calls.filter((c) => c.tier === 'escalated')).toHaveLength(9);

    expect(result.data).toHaveLength(9);
    expect(result.data.every((d) => d?.ok === true)).toBe(true);
    expect(result.escalations).toBe(9);
  });
});

describe('the RESOLVED model is what gets recorded', () => {
  it('records the model that answered, not the model that was asked for', async () => {
    /**
     * `architecture.md`, "Config is part of the surface": a result was once
     * attributed to the wrong model because the code logged what was REQUESTED.
     * "Log what actually ran, not what was asked for. The gap between the two is
     * where this class of error lives."
     *
     * Escalation opens that gap inside one run, so this is the assertion that
     * keeps it shut.
     */
    let first = true;
    const { result } = await run([scene(0), scene(1)], {
      escalationModel: ESCALATED_MODEL,
      // Fail the batched first attempt once so BOTH scenes get repaired, then
      // let the repairs through.
      invalidWhen: ({ tier }) => {
        if (tier === 'escalated') return false;
        const wasFirst = first;
        first = false;
        return wasFirst;
      },
    });

    expect(
      result.data.map((d) => d?.model),
      'an escalated scene must not be attributed to the primary model',
    ).toEqual([ESCALATED_MODEL, ESCALATED_MODEL]);
    // And the run says, on its own interface, that two models were involved. A
    // report naming only the requested model would describe half of it.
    expect(result.modelsUsed).toContain(FAKE_MODEL);
    expect(result.modelsUsed).toContain(ESCALATED_MODEL);
  });

  it('reports escalated:false — not a failure — when the provider has ONE tier', async () => {
    /**
     * THE FALL-THROUGH CASE, and the one most easily got wrong by trusting the
     * request instead of the answer.
     *
     * `escalationModel` is unset, so this stub has a single tier — the shape the
     * OpenAI adapter has. The engine ASKS for the escalated tier, the adapter
     * returns its primary model, and the honest record is "no escalation
     * happened". Reporting one anyway would put a permanent fictional escalation
     * rate on every eval run; reporting a FAILURE would wake somebody for a
     * provider behaving exactly as designed.
     */
    const { result, calls } = await run([scene(1)], {
      invalidWhen: ({ tier }) => tier === 'primary',
    }, { batchSize: 1 });

    // The repair WAS requested at the escalated tier...
    expect(calls[1]?.tier).toBe('escalated');
    // ...and answered by the primary model, because there is no other.
    expect(calls[1]?.model).toBe(FAKE_MODEL);

    expect(result.data[0]?.escalated).toBe(false);
    expect(result.escalations, 'a one-tier provider must report no escalations').toBe(0);
    expect(result.modelsUsed).toEqual([FAKE_MODEL]);
  });

  it('does not escalate when the caller switches it off', async () => {
    const { result, calls } = await run([scene(1)], {
      escalationModel: ESCALATED_MODEL,
      invalidWhen: ({ tier }) => tier === 'primary',
    }, { batchSize: 1, escalateOnValidationFailure: false });

    // The repair still happens — that behaviour is unchanged — on the primary
    // model, so the scene stays failed and nothing was billed at the higher
    // rate. This is the isolation control for a single-model comparison.
    expect(calls.every((c) => c.tier === 'primary')).toBe(true);
    expect(result.escalations).toBe(0);
    expect(result.data[0]?.ok).toBe(false);
    expect(result.data[0]?.escalated).toBe(false);
  });
});

describe('escalation is a COST EVENT and is counted as one', () => {
  it('puts the count and the rate on the interface, not in a log', async () => {
    /**
     * §4.3 on the cleanup counters: "a RISING count means the prompt is
     * drifting". An escalation is a validation failure that cost extra to
     * recover from, so the same logic applies and harder.
     *
     * The rate is carried WITH its count, because `test/eval/README.md` requires
     * a denominator in the output: "`0.125 (7/56)` invites the question `7/56 of
     * what?`; `0.125` does not."
     */
    const scenes = Array.from({ length: 4 }, (_, i) => scene(i));
    const { result } = await run(scenes, {
      escalationModel: ESCALATED_MODEL,
      invalidWhen: ({ tier }) => tier === 'primary',
    });

    expect(result.escalations).toBe(4);
    expect(result.escalationRate).toBe(1);
    // The denominator is recoverable from the same object, which is the point.
    expect(result.escalations / result.data.length).toBe(result.escalationRate);
  });

  it('a run with no failures reports a zero rate, not a NaN', async () => {
    const { result } = await run([scene(1)], { escalationModel: ESCALATED_MODEL });
    expect(result.escalations).toBe(0);
    expect(result.escalationRate).toBe(0);
    expect(Number.isNaN(result.escalationRate)).toBe(false);
  });

  it('an empty run reports a zero rate rather than dividing by zero', async () => {
    const { result } = await run([], { escalationModel: ESCALATED_MODEL });
    expect(result.escalationRate).toBe(0);
    expect(Number.isNaN(result.escalationRate)).toBe(false);
  });

  it('prices each call at the model that made it, not at the primary rate', async () => {
    /**
     * THE UNDER-REPORTING BUG THIS CLOSES. `runBatched` used to sum every call's
     * tokens and multiply the total by ONE price. With escalation that bills the
     * dearer tier's tokens at the cheaper tier's rate — understating spend,
     * which is the direction nobody audits because the number looks affordable.
     *
     * Driven through `runBatched` directly rather than through the fake, because
     * the fake flattens cost to a known zero and the arithmetic under test is the
     * engine's.
     */
    const tiers: string[] = [];
    const result = await runBatched(
      'fake',
      [scene(0)],
      { promptVersion: 'test', batchSize: 1 },
      async (_tagged, _batched, context) => {
        tiers.push(context.tier);
        const model = context.tier === 'escalated' ? ESCALATED_MODEL : FAKE_MODEL;
        return {
          json: context.tier === 'escalated' ? VALID : { present_characters: 'not-an-array' },
          payload: null,
          inputTokens: 1_000_000,
          outputTokens: 0,
          model,
        };
      },
      {
        primary: FAKE_MODEL,
        // Primary is genuinely free; the escalated tier costs $7 per MTok in.
        priceOf: (m) => (m === ESCALATED_MODEL ? { input: 7, output: 0 } : { input: 0, output: 0 }),
      },
    );

    expect(tiers, 'the escalated call never happened').toEqual(['primary', 'escalated']);
    // Two calls, 1 MTok each. Summing tokens and applying ONE price would give
    // either $0 (primary rate) or $14 (escalated rate). The right answer is $7.
    expect(result.usage.inputTokens).toBe(2_000_000);
    expect(result.costUsd).toBeCloseTo(7, 6);
  });

  it('one unpriced call makes the WHOLE run cost unknown, not the sum of the rest', async () => {
    /**
     * `sumCost` in the eval runner holds this line already — "0.5 + unknown is
     * not 0.5" — and it has to be true here too. Treating the unpriced call as
     * zero would understate; reporting the priced remainder would be a confident
     * number for a run nobody can cost.
     */
    const result = await runBatched(
      'fake',
      [scene(0)],
      { promptVersion: 'test', batchSize: 1 },
      async (_tagged, _batched, context) => ({
        json: context.tier === 'escalated' ? VALID : { present_characters: 'not-an-array' },
        payload: null,
        inputTokens: 1_000_000,
        outputTokens: 0,
        model: context.tier === 'escalated' ? 'model-with-no-price' : FAKE_MODEL,
      }),
      {
        primary: FAKE_MODEL,
        priceOf: (m) => (m === FAKE_MODEL ? { input: 1, output: 0 } : null),
      },
    );

    // The primary call alone would have been $1. It is not $1.
    expect(result.costUsd).toBeNull();
  });

  it('the cost ceiling still fires with escalation in the loop', async () => {
    /**
     * THE GUARD MUST NOT BE ROUTED AROUND. Escalation adds calls INSIDE the
     * batch body — between the hook's invocations — so the question is whether a
     * run that escalates can outspend the ceiling without it being consulted.
     *
     * It cannot: the hook runs after the batch body including every repair, and
     * its throw is collected and re-raised (see the two-catch block in
     * batch-runner.ts, and test/ceiling-aborts.test.ts for the ceiling itself).
     * Asserted here by making it fire with escalation switched on.
     */
    resetUsage();
    try {
      const before = currentUsage().usd;
      const CEILING = 0.01;
      const provider = makeFakeProvider({
        escalationModel: ESCALATED_MODEL,
        invalidWhen: ({ tier }) => tier === 'primary',
      });

      await expect(provider.extract(
        Array.from({ length: 4 }, (_, i) => scene(i)),
        {
          promptVersion: 'test',
          batchSize: 1,
          onBatchComplete: () => {
            // Stand in for a provider that bills: every batch spends a cent.
            recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.009 });
            assertUnderCeiling(before + CEILING);
          },
        },
      )).rejects.toBeInstanceOf(CostCeilingExceeded);
    } finally {
      // Module-scoped accumulator: leaving it dirty would corrupt any other test
      // that reads spend.
      resetUsage();
    }
  });
});

describe('escalation does not touch a quality metric', () => {
  it('an escalated success is NOT a first-attempt success', async () => {
    /**
     * §6.2: schema validity is measured on FIRST ATTEMPT, "because a provider
     * needing two goes costs twice as much and fails twice as often, and a
     * retried success hides both".
     *
     * The eval counts `attempts === 1` into `firstAttemptValid` and everything
     * else into `repaired` (run.ts). So an escalated success must report
     * `attempts: 2` — if escalation reset that to 1 it would launder a failure
     * into a clean validity figure, and the 0.125 incident is what that class of
     * mistake costs.
     */
    const { result } = await run([scene(1)], {
      escalationModel: ESCALATED_MODEL,
      invalidWhen: ({ tier }) => tier === 'primary',
    }, { batchSize: 1 });

    const outcome = result.data[0];
    expect(outcome?.ok).toBe(true);
    expect(outcome?.attempts, 'an escalated success must not count as first-attempt')
      .not.toBe(1);
    expect(outcome?.attempts).toBe(2);
  });

  it('is counted apart from provider failures', async () => {
    /**
     * The non-negotiable from §6.2. A 429 is a fact about our infrastructure and
     * must never land in a column describing the model; an escalation is a fact
     * about the model's output. Different columns, never merged.
     */
    const { result } = await run([scene(1)], {
      escalationModel: ESCALATED_MODEL,
      providerError: 'http 429: slow down',
    }, { batchSize: 1 });

    expect(result.providerErrors.size).toBe(1);
    // A provider failure is not a validation failure, so nothing escalated.
    expect(result.escalations).toBe(0);
    expect(result.data[0]?.escalated).toBe(false);
  });

  it('does not bypass ref integrity or the degeneracy guard', async () => {
    /**
     * Both are provider-failure detectors sitting between the batched response
     * and the repair. A dropped scene must still be NOTICED as dropped even
     * though the repair path now also escalates, or batching's one observable
     * failure mode goes quiet.
     */
    const { result } = await run([scene(0), scene(1), scene(2)], {
      escalationModel: ESCALATED_MODEL,
      dropIndex: 1,
    });

    expect(result.refFailures.length, 'a dropped scene_ref was not reported')
      .toBeGreaterThan(0);
    expect(result.refFailures.join(' ')).toContain('missing 1');
    // And the dropped scene was still recovered, on the higher tier.
    expect(result.data[1]?.ok).toBe(true);
    expect(result.data[1]?.escalated).toBe(true);
  });
});
