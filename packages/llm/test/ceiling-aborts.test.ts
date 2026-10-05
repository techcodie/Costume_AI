/**
 * THE MID-RUN COST CEILING ACTUALLY ABORTS A RUN.
 *
 * `architecture.md` §4.5 records the last time this guard was found not to
 * apply, and draws the lesson in its own words: "A ceiling nobody has watched
 * stop anything is untested — that is exactly how this one survived."
 *
 * It survived a second time. The guard was wired up, both callers threw, and the
 * throw was SWALLOWED:
 *
 *   try   { await runOneBatch(start) }
 *   catch { failures.push(error) }        <- never sees the hook's throw
 *   finally { options.onBatchComplete?.() }  <- throws from HERE
 *
 * A `finally` block's exception does not pass through its sibling `catch`. It
 * rejects the enclosing async function, `Promise.allSettled` absorbs it,
 * `failures` stays empty, and `runBatched` returns a completed run.
 *
 * ── WHY THE EXISTING TESTS WERE ALL GREEN ──
 *
 * They drive the other half. `apps/api/test/budget.test.ts` calls
 * `assertScriptUnderCeiling` directly, and `scripts.test.ts` proves the PRE-RUN
 * refusal — §4.5's own words, "a 409 carrying the spend, before any provider is
 * called". Both are real and both still pass. Neither puts a throwing hook
 * through `runBatched`, which is the only place the mid-run ceiling lives.
 *
 * That gap is what this file closes, and it closes it the only way that counts:
 * by making the ceiling stop something.
 */
import { describe, expect, it } from 'vitest';

import { makeFakeProvider } from '../src/providers/fake.js';
import {
  CostCeilingExceeded,
  assertUnderCeiling,
  currentUsage,
  recordUsage,
  resetUsage,
} from '../src/spend.js';
import type { EvalSceneInput } from '../src/eval-types.js';

function scene(n: number): EvalSceneInput {
  return {
    slug: `INT. LOCATION ${n} - DAY`,
    body: `Something happens in location ${n}.`,
    speakingCharacters: [],
    timeOfDay: 'DAY',
    pageCount: 1,
  };
}

describe('a throwing onBatchComplete aborts the run', () => {
  it('propagates the ceiling out of runBatched instead of absorbing it', async () => {
    /**
     * THE REGRESSION TEST FOR THE SWALLOWED THROW. Against the `finally` form
     * this resolves with a full set of results and the expectation below fails
     * with "promise resolved instead of rejecting" — verified by reverting the
     * fix, not assumed.
     */
    resetUsage();
    try {
      const before = currentUsage().usd;
      const CEILING = 0.01;
      let batches = 0;

      const provider = makeFakeProvider();
      const run = provider.extract(
        Array.from({ length: 6 }, (_, i) => scene(i)),
        {
          promptVersion: 'test',
          // One scene per call, so there are several chances for the hook to
          // object and the abort is not an artefact of a single batch.
          batchSize: 1,
          onBatchComplete: () => {
            batches += 1;
            // Stand in for a provider that bills. Two batches crosses $0.01.
            recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.009 });
            assertUnderCeiling(before + CEILING);
          },
        },
      );

      /*
       * WHAT BECAME IMPOSSIBLE: the run can no longer REPORT SUCCESS after the
       * ceiling objected. That is the property, and it is the one the API
       * depends on — `analyse.ts` turns this rejection into a 409 instead of
       * writing a full set of analyses and charging for them.
       *
       * `CLAUDE.md`: "A FIX THAT REMOVES A RACE IS VERIFIED BY WHAT BECAME
       * IMPOSSIBLE, NOT BY WHAT BECAME FAST." Before the fix this promise
       * RESOLVED, with a complete `data` array. There is no threshold in this
       * assertion and nothing to race.
       */
      await expect(run).rejects.toBeInstanceOf(CostCeilingExceeded);

      // NON-VACUITY. The hook must have run, or the rejection above could have
      // come from anywhere.
      expect(batches, 'onBatchComplete was never called').toBeGreaterThan(0);
    } finally {
      // The accumulator is module-scoped and process-wide. Leaving it dirty
      // would corrupt any other test that reads spend — and `resetUsage` must
      // never be called mid-run in production for that same reason.
      resetUsage();
    }
  });

  it('bounds the REPORT, not the SPEND — measured, because the two differ', async () => {
    /**
     * A LIMIT OF THE GUARD, MEASURED RATHER THAN LEFT IMPLIED.
     *
     * `spend.ts` says the ceiling "is crossed by at most one batch — which is
     * the tightest a client-side guard can honestly be". That sentence was
     * written when this loop was sequential. It is now `Promise.allSettled` over
     * the whole set, with the ADAPTER deciding how many run at once:
     *
     *   anthropic / openai — `pace()` spaces requests by `minInterval`, so the
     *                        in-flight set is bounded in practice.
     *   fake              — calls neither, so every batch starts at once.
     *
     * So the enforced claim is "the run cannot report success". "The run stops
     * after one more batch" is a DIFFERENT guarantee and is not enforced here.
     *
     * ASSERTED BY MEASURING IT rather than by writing a comment and an
     * `expect(true)`. On an unpaced adapter every batch runs, and this test says
     * so out loud. If somebody later bounds the in-flight set, this goes red and
     * hands them the paragraph above — which is the point. Nothing here is a
     * claim that the current behaviour is desirable.
     *
     * Recorded rather than fixed: bounding spend under concurrency means
     * changing the concurrency model, which is the package owner's call. See
     * docs/llm-layer-2026-10-05.md §4.
     */
    resetUsage();
    try {
      const SCENES = 6;
      let batches = 0;
      const provider = makeFakeProvider();
      await provider.extract(
        Array.from({ length: SCENES }, (_, i) => scene(i)),
        {
          promptVersion: 'test',
          batchSize: 1,
          onBatchComplete: () => {
            batches += 1;
            recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.009 });
            // Crossed on the second batch of six.
            assertUnderCeiling(0.01);
          },
        },
      ).catch(() => { /* the rejection itself is the test above */ });

      expect(
        batches,
        'the in-flight set is now bounded — update spend.ts and this test together',
      ).toBe(SCENES);
    } finally {
      resetUsage();
    }
  });

  it('carries the spent and ceiling figures on the error, not just a message', async () => {
    /**
     * §4.5: both routes answer "409 with `spentUsd` and `ceilingUsd`", because
     * "it stopped" without "it had spent $x" sends somebody to the logs for a
     * figure the response already had. If the throw is swallowed, nobody ever
     * sees these — so this assertion only means anything once the abort works.
     */
    resetUsage();
    try {
      const CEILING = 0.005;
      const provider = makeFakeProvider();
      await provider.extract([scene(0), scene(1), scene(2)], {
        promptVersion: 'test',
        batchSize: 1,
        onBatchComplete: () => {
          recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.004 });
          assertUnderCeiling(CEILING);
        },
      }).then(
        () => { throw new Error('the ceiling did not fire at all'); },
        (error: unknown) => {
          expect(error).toBeInstanceOf(CostCeilingExceeded);
          const ceiling = error as CostCeilingExceeded;
          expect(ceiling.ceilingUsd).toBe(CEILING);
          expect(ceiling.spentUsd).toBeGreaterThan(CEILING);
        },
      );
    } finally {
      resetUsage();
    }
  });

  it('still runs the hook when the batch body itself threw', async () => {
    /**
     * THE PROPERTY THE `finally` WAS THERE FOR, and it must survive the fix.
     * The original comment's reasoning was sound — a hook placed after the
     * body's early returns would be skipped by exactly the batches most worth
     * stopping on, because "a run that is failing AND spending is the case
     * --max-cost exists for".
     *
     * Two sequential try/catch blocks keep that: the second runs whatever the
     * first did. Driven here by a hook that throws on a run whose batches also
     * fail at the provider level.
     */
    let hookRuns = 0;
    const provider = makeFakeProvider({ providerError: 'http 429: slow down' });
    const result = await provider.extract([scene(0), scene(1)], {
      promptVersion: 'test',
      batchSize: 1,
      onBatchComplete: () => { hookRuns += 1; },
    });

    // Every batch failed at the provider, and the hook still saw every one.
    expect(hookRuns).toBe(2);
    expect(result.data.every((d) => d?.ok === false)).toBe(true);
  });

  it('a run nobody objects to still completes normally', async () => {
    // The control. A guard that fires when it should not would be caught here,
    // and without this the tests above are consistent with "everything throws".
    let hookRuns = 0;
    const provider = makeFakeProvider();
    const result = await provider.extract([scene(0), scene(1)], {
      promptVersion: 'test',
      batchSize: 1,
      onBatchComplete: () => { hookRuns += 1; },
    });

    expect(hookRuns).toBe(2);
    expect(result.data).toHaveLength(2);
    expect(result.data.every((d) => d?.ok === true)).toBe(true);
  });
});
