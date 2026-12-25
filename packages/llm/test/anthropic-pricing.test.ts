/**
 * THE PRODUCTION PROVIDER'S PRICE TABLE, GUARDED.
 *
 * This file exists because the guard was on the wrong adapter. `openai.ts` has
 * carried `PRICES_VERIFIED_AT` plus a 90-day staleness test in the eval harness
 * since 2026-08-14. `anthropic.ts` — the adapter that actually bills, and the
 * one whose default model every cost figure in `architecture.md` §4.4 rests on
 * — carried its verification date in a COMMENT, and a comment enforces nothing.
 *
 * The cost of that asymmetry is measurable: the Sonnet 5 row sat at 3/15 for
 * seven weeks against a published rate of 2/10.
 *
 * ── WHAT A STALENESS TEST CAN AND CANNOT DO ──
 *
 * It bounds how long DRIFT can hide. It cannot catch a table that was WRONG ON
 * THE DAY IT WAS WRITTEN, and the Sonnet row was exactly that: the author
 * recorded a scheduled future price as though it were in force, and the increase
 * was later cancelled. Freshness is a PROXY for correctness and this is the case
 * where the two come apart. Stated here so nobody reads a green run as "the
 * prices are right" — it means "somebody claims to have looked recently".
 *
 * So the assertions below do more than read the date. They check the table
 * prices the model we actually send, that both Haiku ids agree, that no row is
 * silently zero, and — the one that matters most — that an unknown id is
 * REFUSED with null rather than defaulted to free.
 */
import { describe, expect, it } from 'vitest';

import {
  ANTHROPIC_LONG_PROMPT_PRICES,
  ANTHROPIC_PRICES,
  ANTHROPIC_PRICES_VERIFIED_AT,
  ANTHROPIC_PRICE_STALE_AFTER_DAYS,
  DEFAULT_MODEL,
  anthropicCostUsd,
  anthropicProvider,
} from '../src/providers/anthropic.js';
import { ASK_REPLY, ASSISTANT_ANSWER, RESEARCH_ANSWER } from '../src/capabilities.js';
import { priceFor } from '../src/providers/batch-runner.js';
import { PRICE_STALE_AFTER_DAYS } from '../src/providers/openai.js';

const PRICING_PAGE = 'https://platform.claude.com/docs/en/about-claude/pricing';

describe('the Anthropic price table', () => {
  it('has not gone stale', () => {
    /**
     * A RED BUILD, NOT A FOOTNOTE — matching the OpenAI guard's reasoning.
     *
     * A malformed date fails this too rather than passing: `new Date(junk)`
     * gives NaN, and `NaN < 90` is false. The explicit NaN assertion below is
     * only there to make the message say which of the two went wrong.
     */
    const verified = new Date(ANTHROPIC_PRICES_VERIFIED_AT);
    expect(
      Number.isNaN(verified.getTime()),
      `ANTHROPIC_PRICES_VERIFIED_AT is not a date: ${ANTHROPIC_PRICES_VERIFIED_AT}`,
    ).toBe(false);

    const ageDays = (Date.now() - verified.getTime()) / 86_400_000;
    expect(
      ageDays,
      `Anthropic prices were last verified ${Math.round(ageDays)} days ago ` +
        `(${ANTHROPIC_PRICES_VERIFIED_AT}), past the ` +
        `${ANTHROPIC_PRICE_STALE_AFTER_DAYS}-day limit.\n` +
        `  Re-read ${PRICING_PAGE} and update ANTHROPIC_PRICES + ` +
        'ANTHROPIC_PRICES_VERIFIED_AT together.\n' +
        '  DO NOT move the date without reading the numbers — that converts an ' +
        'auditable figure into an unauditable one.',
    ).toBeLessThan(ANTHROPIC_PRICE_STALE_AFTER_DAYS);
  });

  it('goes stale on the same cadence as the other price table', () => {
    /**
     * ONE CONVENTION, NOT TWO. The comment on
     * ANTHROPIC_PRICE_STALE_AFTER_DAYS says the number is deliberately the SAME
     * as the OpenAI adapter's rather than independently chosen; this asserts it
     * rather than trusting the comment.
     *
     * Safe to couple: it is an equality between two literals, not a count
     * anybody recomputes, so a merge cannot land on a third value that neither
     * side wrote — which is the failure `scripts/no-skips.mts` records.
     *
     * If per-vendor cadences are ever genuinely wanted, delete this test and
     * say why in the commit. Do not raise one constant to silence it.
     */
    expect(ANTHROPIC_PRICE_STALE_AFTER_DAYS).toBe(PRICE_STALE_AFTER_DAYS);
  });

  it('prices the model this adapter will actually send', () => {
    /**
     * Asserted through `priceFor`, which is the real lookup, rather than by
     * grepping the source for the id. A source grep passes against a table
     * whose key is commented out, mis-nested, or shadowed; this does not.
     *
     * The default is an ALIAS. The table once held only the dated id, and a
     * miss there would have reported every production run as costing nothing.
     */
    const model = anthropicProvider.modelFor({ promptVersion: 'test' });
    expect(model).toBe(DEFAULT_MODEL);
    expect(
      priceFor(ANTHROPIC_PRICES, model),
      `DEFAULT_MODEL ${model} has no row in ANTHROPIC_PRICES, so every ` +
        'production run would report cost UNKNOWN.',
    ).not.toBeNull();
  });

  it('bills the Haiku alias and its dated snapshot identically', () => {
    // Both ids are listed on purpose. They are the same model, so a difference
    // between them is a typo that would make cost depend on which spelling a
    // caller happened to use.
    expect(priceFor(ANTHROPIC_PRICES, 'claude-haiku-4-5'))
      .toEqual(priceFor(ANTHROPIC_PRICES, 'claude-haiku-4-5-20251001'));
  });

  it('holds no silently-zero row', () => {
    const rows = Object.entries(ANTHROPIC_PRICES);
    // NON-VACUITY FIRST. `[].every(...)` is true, so an empty table would
    // satisfy every assertion below having checked nothing.
    expect(rows.length, 'ANTHROPIC_PRICES is empty').toBeGreaterThan(0);
    for (const [model, price] of rows) {
      // A zero here is a KNOWN zero — "this model is free" — which is false for
      // every paid model and would under-report rather than read as unknown.
      expect(price.input, `${model} input rate`).toBeGreaterThan(0);
      expect(price.output, `${model} output rate`).toBeGreaterThan(0);
      expect(Number.isFinite(price.input), `${model} input rate is finite`).toBe(true);
      expect(Number.isFinite(price.output), `${model} output rate is finite`).toBe(true);
    }
  });

  it('REFUSES an unknown model id rather than pricing it at zero', () => {
    /**
     * THE ASSERTION THAT MATTERS, and it asserts a REFUSAL rather than an
     * existence. A test that merely read a row out of the table would pass
     * against the old `?? { input: 0, output: 0 }` fallback, because the rows
     * were always fine — the defect was in what happened on a MISS.
     *
     * `null` and `0` are different facts: null is "nobody knows what this
     * cost", 0 is "this cost nothing". A typo'd model id must produce the
     * first. See ProviderResult.costUsd.
     */
    expect(priceFor(ANTHROPIC_PRICES, 'claude-haiku-4-5-typo')).toBeNull();
    expect(priceFor(ANTHROPIC_PRICES, '')).toBeNull();
    expect(priceFor(ANTHROPIC_PRICES, 'claude-sonnet-5 ')).toBeNull();
  });

  it('holds Sonnet 5 at the published 2/10, not the cancelled 3/15', () => {
    /**
     * A REGRESSION GUARD ON ONE ROW, because this row has been wrong once and
     * the wrong value is the plausible-looking one.
     *
     * 3/15 was announced as a September 2026 increase and then cancelled; the
     * published page carries a footnote saying so. Anybody working from memory,
     * from a cached table, or from the previous generation's rate card will
     * reach for 3/15, and nothing about it looks odd.
     *
     * Sonnet 5 is the escalation target, so this is also the row whose error is
     * most expensive: it is multiplied by however often validation fails.
     */
    expect(priceFor(ANTHROPIC_PRICES, 'claude-sonnet-5')).toEqual({ input: 2, output: 10 });
  });

  it('prices the model each capability sends — a missing row would make every answer cost UNKNOWN', () => {
    for (const capability of [RESEARCH_ANSWER, ASSISTANT_ANSWER, ASK_REPLY]) {
      expect(priceFor(ANTHROPIC_PRICES, capability.model), `${capability.name} sends ${capability.model}`).not.toBeNull();
    }
  });

  it('holds the 5.5 rows at the prices read on 2026-11-22', () => {
    expect(priceFor(ANTHROPIC_PRICES, 'claude-sonnet-5-5')).toEqual({ input: 2, output: 10 });
    expect(priceFor(ANTHROPIC_PRICES, 'claude-haiku-5-5')).toEqual({ input: 0.10, output: 0.50 });
    expect(ANTHROPIC_LONG_PROMPT_PRICES['claude-haiku-5-5']).toEqual({ aboveInputTokens: 100_000, input: 0.50, output: 2.50 });
  });

  it('prices a Haiku 5.5 prompt over 100,000 tokens at the long-prompt rate, and one at the limit at the short', () => {
    expect(anthropicCostUsd('claude-haiku-5-5', 100_000, 0)).toBeCloseTo(100_000 * 0.10 / 1e6, 12);
    expect(anthropicCostUsd('claude-haiku-5-5', 100_001, 0)).toBeCloseTo(100_001 * 0.50 / 1e6, 12);
    expect(anthropicCostUsd('claude-haiku-5-5', 1_000, 2_000)).toBeCloseTo((1_000 * 0.10 + 2_000 * 0.50) / 1e6, 12);
    // Sonnet 5.5 has no long tier: the same rate at any length.
    expect(anthropicCostUsd('claude-sonnet-5-5', 200_000, 1_000)).toBeCloseTo((200_000 * 2 + 1_000 * 10) / 1e6, 12);
  });

  it('REFUSES to price an unknown model in the tiered function too', () => {
    expect(anthropicCostUsd('claude-haiku-5-5-typo', 10, 10)).toBeNull();
  });
});
