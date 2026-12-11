/**
 * Anthropic adapter — THE PRODUCTION PROVIDER, AND UNTESTED.
 *
 *   ⚠ NO KEY HAS EVER BEEN AVAILABLE TO THIS CODE. Not one line below has run
 *     against the real API. It is written from the documented interface and
 *     should be treated as a draft until somebody exports ANTHROPIC_API_KEY
 *     and runs `pnpm --filter @costume/llm eval --provider anthropic`.
 *
 * That is uncomfortable in exactly the right way: we ship on Anthropic and
 * measure elsewhere, so the adapter we depend on is the one with no evidence
 * behind it. The eval prints a warning whenever its last run was on a provider
 * other than this one, and that warning exists because of this file.
 *
 * Structured output here is FORCED TOOL USE rather than a response schema:
 * declare one tool, set tool_choice to it, and read the arguments back. The
 * input_schema is close to full JSON Schema, so this side is not the one that
 * constrains the design — see src/schema.ts.
 */
import { systemPrompt, renderBatch, renderRepair, type PromptVersion } from '../prompt.js';
import { anthropicInputSchema } from '../schema.js';
import { redactSecrets } from '../redact-secrets.js';
import { maxOutputTokens, observeBudget } from '../budget.js';
import { backoffFor, pace, recordThrottle, sleep } from '../pacing.js';
import { recordUsage } from '../spend.js';
import {
  runBatched, priceFor, type CallTier, type RawCall, type TokenPrice,
} from './batch-runner.js';
import { fakeCompleteJson } from './fake-json.js';
import type { EvalSceneInput } from '../eval-types.js';
import type { InputImage, StructuredCallResult } from '../structured-types.js';
import {
  defaultProviderName,
  ProviderUnavailableError,
  type ExtractOptions,
  type ExtractionOutcome,
  type LlmProvider,
  type ProviderResult,
} from '../provider.js';

/**
 * HAIKU-FIRST, per docs/architecture.md §4.1.
 *
 * Not an arbitrary default: §4.4's entire cost case — ~$0.15 per feature film,
 * ~$900/month at 3,000 users — is computed on Haiku rates. A default of Sonnet
 * bills a multiple of that for every scene of every script, and the discrepancy
 * would show up as a budget line long before anyone thought to check a constant.
 *
 * THE MULTIPLE IS NOT 3×, AND IT IS NOT 2× EITHER. This comment said 3×, from
 * the same stale Sonnet row the pricing table below used to carry. Two separate
 * corrections apply:
 *
 *   RATE. Sonnet 5 is 2/10 against Haiku 4.5's 1/5 — exactly 2× on both.
 *   TOKENS. They are not on the same tokeniser. The published pricing page:
 *     "Claude 4.7 and later models use a newer tokenizer … approximately 30%
 *      more tokens for the same text. Claude Sonnet 4.6 and earlier models use
 *      the previous tokenizer."
 *   Haiku 4.5 is on the old one and Sonnet 5 on the new one, so the SAME script
 *   text is ~1.3× the tokens before any rate applies.
 *
 * Net ≈ 2.6×, and the point generalises past the arithmetic: a cross-generation
 * cost ratio cannot be read off the rate card alone. See
 * docs/llm-layer-2026-10-05.md §3.
 */
export const DEFAULT_MODEL = 'claude-haiku-4-5';
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const TOOL_NAME = 'record_costume_breakdown';

/**
 * THE ESCALATION TIER, per docs/architecture.md §4.1 and §4.3.
 *
 * Haiku-first; a scene whose answer fails validation gets ONE repair attempt
 * here, carrying the validation errors. A second failure records that scene as
 * failed and the script continues. `runBatched` decides WHEN; this constant is
 * the only place that says WHAT.
 *
 * ── WHAT THIS COSTS, AND WHY IT IS NOT THE RATE RATIO ──
 *
 * Sonnet 5 is 2/10 against Haiku 4.5's 1/5 — 2x on both rates. But the two are
 * on different tokenisers and Sonnet 5 counts ~30% more tokens for the same
 * text, so the real multiple on an escalated call is ~2.6x. See the tokeniser
 * note on DEFAULT_MODEL.
 *
 * The run-level cost is bounded by something smaller than either figure:
 * escalation ADDS NO CALLS. The repair call already happened unconditionally on
 * every failed scene; escalation changes which model answers it. So the delta is
 * (scenes repaired) x (~1.6x one Haiku repair), and §6.2 targets ≥0.99
 * first-attempt validity — about one scene in a hundred.
 *
 * A run where that is visibly untrue is a run whose escalation rate is
 * screaming, which is why `BatchRunResult.escalationRate` is on the interface
 * rather than in a log.
 *
 * ⚠ THIS HAS NEVER RUN AGAINST THE REAL API. Nothing in this adapter has. The
 * escalation path is proved against a stub that fails validation on command —
 * see test/escalation.test.ts — which demonstrates the MECHANISM and says
 * nothing about whether Sonnet 5 actually repairs what Haiku 4.5 got wrong.
 * That second question needs a key and is open.
 */
const ESCALATION_MODEL = 'claude-sonnet-5';

/**
 * Which model a call at this tier goes to.
 *
 * An explicit exhaustive switch rather than a ternary, so adding a third tier
 * is a compile error here instead of a silent fall-through to the primary
 * model — the same reasoning as the `default`-less switch in providers/index.ts.
 */
function modelForTier(primary: string, tier: CallTier): string {
  switch (tier) {
    case 'primary':
      return primary;
    case 'escalated':
      return ESCALATION_MODEL;
  }
}

/**
 * USD per million tokens. Verified 2026-10-05 against Anthropic's published
 * pricing page, https://platform.claude.com/docs/en/about-claude/pricing,
 * cross-checked against the models overview page for the model ids.
 *
 * Hardcoded and dated on purpose — a cost figure with no date on it is a number
 * nobody can audit. When these drift the eval's cost column drifts silently
 * with them, and the date is the only thing that makes the error findable.
 *
 * ── WHAT THE 2026-10-05 RE-CHECK FOUND, AND WHY IT IS THE SAME BUG TWICE ──
 *
 * The table previously carried Opus 5 at 15/75, which is OPUS 4-era pricing. It
 * would have over-reported production cost by 3×, and — being a plausible
 * number attached to no date — nothing about the report would have looked odd.
 *
 * SONNET 5 WAS WRONG IN THE SAME WAY, one row down, and survived the fix to the
 * row above it. It carried 3/15; the published rate is 2/10. The published
 * page's own footnote says why:
 *
 *     "The $2/$10 per million input/output token pricing for Claude Sonnet 5,
 *      announced at launch as introductory pricing through August 31, 2026, is
 *      now the standard price. The previously scheduled increase to $3/$15 per
 *      million input/output tokens on September 1, 2026 will not occur."
 *
 * So 3/15 was never a rate anybody was charged. It was a SCHEDULED FUTURE price
 * recorded as if it were in force, and the increase was then cancelled. A 1.5×
 * over-report on both input and output, on the one model this adapter escalates
 * TO — which makes it the row whose error costs most.
 *
 * ── AND THIS IS WHY A DATE IS NOT ENOUGH ON ITS OWN ──
 *
 * {@link ANTHROPIC_PRICE_STALE_AFTER_DAYS} catches a table that has gone STALE.
 * It cannot catch a table that was WRONG WHEN IT WAS WRITTEN, which is what the
 * Sonnet row was: dated 2026-08-14 and incorrect on 2026-08-14. Freshness is a
 * proxy for correctness and they come apart exactly here. The guard is still
 * worth having — it bounds how long drift can hide — but re-verification means
 * reading the published number, not reading the date.
 *
 * Opus 5 (5/25) and Haiku 4.5 (1/5, both ids) were re-checked against the same
 * page on 2026-10-05 and are unchanged.
 *
 * Both the aliased and dated Haiku ids are listed, because DEFAULT_MODEL uses
 * the alias and a table miss is not a harmless miss. The models overview page
 * confirms `claude-haiku-4-5-20251001` is the pinned snapshot id and
 * `claude-haiku-4-5` the alias, and both bill identically.
 *
 * ── THE 5.5 ROWS (2026-11-22) ──
 *
 * Added for Update 5's capabilities (D13): research answers on Sonnet 5.5 and
 * the helper on Haiku 5.5, read off the same page on 2026-11-22, when every
 * older row above was re-read and found unchanged. Haiku 5.5 is the first
 * model here PRICED BY PROMPT LENGTH: "a request whose prompt is over 100,000
 * tokens pays higher prices", counting all of its input tokens. Its short
 * prompt rate is the row below; the long one is
 * {@link ANTHROPIC_LONG_PROMPT_PRICES}, and {@link anthropicCostUsd} is the
 * function that chooses. `extract()` still prices through this flat table,
 * which is exact for it: its batches are a few thousand tokens.
 *
 * A model id ABSENT from this table yields a null price and therefore a null
 * cost, which the report prints as "cost unknown". It used to fall back to
 * `{ input: 0, output: 0 }` and report $0.0000 — a typo'd model id producing a
 * number indistinguishable at a glance from a free-tier run. Known-zero and
 * unknown must stay distinguishable; see ProviderResult.costUsd.
 */
export const ANTHROPIC_PRICES: Record<string, TokenPrice> = {
  // 2/10, not 3/15. See the footnote quoted above before "correcting" this.
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  // Prompts of up to 100,000 tokens. Longer ones: ANTHROPIC_LONG_PROMPT_PRICES.
  'claude-haiku-5-5': { input: 0.10, output: 0.50 },
};

/**
 * Prices that apply when a request's prompt is LONGER than `aboveInputTokens`.
 * Only Haiku 5.5 has such a tier on the published page (2026-11-22).
 */
export const ANTHROPIC_LONG_PROMPT_PRICES: Record<string, TokenPrice & { aboveInputTokens: number }> = {
  'claude-haiku-5-5': { aboveInputTokens: 100_000, input: 0.50, output: 2.50 },
};

/**
 * What one call cost, in USD, or NULL when the model has no price on file.
 *
 * Chooses the long-prompt tier by the request's own input tokens, which is how
 * the page says each request is priced ("on its own").
 */
export function anthropicCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const long = ANTHROPIC_LONG_PROMPT_PRICES[model];
  const price = long !== undefined && inputTokens > long.aboveInputTokens ? long : priceFor(ANTHROPIC_PRICES, model);
  if (price === null) return null;
  return (inputTokens / 1e6) * price.input + (outputTokens / 1e6) * price.output;
}

/**
 * ISO date {@link ANTHROPIC_PRICES} was last checked against the published
 * page. The staleness test reads this.
 *
 * MOVE THIS ONLY AFTER READING THE PUBLISHED NUMBERS. Refreshing the date
 * without re-reading the prices converts an auditable figure into an
 * unauditable one, which is strictly worse than leaving it stale: a stale date
 * announces itself, and a freshened date on an unchecked table announces the
 * opposite of the truth.
 */
export const ANTHROPIC_PRICES_VERIFIED_AT = '2026-11-22';

/**
 * How long this table may go unverified before the build fails.
 *
 * NINETY DAYS, matching `PRICE_STALE_AFTER_DAYS` in the OpenAI adapter. The
 * number is chosen to be the SAME number rather than a better one: two price
 * tables on two different cadences is a convention nobody can hold in their
 * head, and the existing one is already load-bearing and already proven.
 *
 * Why this table needs the guard at all, given the OpenAI one has had it since
 * 2026-08-14: the guard existed on the adapter we TEST with and was absent from
 * the adapter that actually BILLS. `anthropic.ts` carried its date in a comment,
 * and a comment enforces nothing. That is backwards from where the money risk
 * is, and it is how the Sonnet row sat wrong for seven weeks.
 */
export const ANTHROPIC_PRICE_STALE_AFTER_DAYS = 90;

function apiKey(): string {
  const key = process.env['ANTHROPIC_API_KEY'];
  if (key === undefined || key.trim() === '') {
    throw new ProviderUnavailableError(
      'anthropic',
      'ANTHROPIC_API_KEY is not set.\n' +
        '  Copy .env.example to .env at the repo root and fill in ANTHROPIC_API_KEY.\n' +
        '  .env.example names every variable and where to get its value.\n' +
        '  NOTE: this adapter has never been run against the real API — see the\n' +
        '  header of src/providers/anthropic.ts before trusting a number from it.',
    );
  }
  return key;
}

export const anthropicProvider: LlmProvider = {
  name: 'anthropic',

  modelFor(options: ExtractOptions): string {
    return options.model ?? process.env['ANTHROPIC_MODEL'] ?? DEFAULT_MODEL;
  },

  async extract(scenes, options) {
    const key = apiKey();
    const model = this.modelFor(options);

    const call = async (
      tagged: { ref: string; input: EvalSceneInput }[],
      batched: boolean,
      context: { tier: CallTier; violations: readonly string[] },
    ): Promise<RawCall> => {
      // RESOLVED HERE, REPORTED BACK. Everything below returns this string, so
      // no outcome can be attributed to a model that did not answer it.
      const sent = modelForTier(model, context.tier);
      const body = {
        model: sent,
        max_tokens: maxOutputTokens(tagged.length),
        temperature: 0,
        system: systemPrompt(options.promptVersion as PromptVersion),
        messages: [{
          role: 'user',
          content: context.violations.length > 0 && tagged[0] !== undefined
            // A repair, so §4.3's "includes the validation error" applies. Only
            // ever reached at batch size 1, which renderRepair assumes.
            ? renderRepair(tagged[0].input, context.violations)
            : renderBatch(tagged, batched),
        }],
        tools: [
          {
            name: TOOL_NAME,
            description: 'Record the costume breakdown.',
            input_schema: anthropicInputSchema(batched),
          },
        ],
        tool_choice: { type: 'tool', name: TOOL_NAME },
      };
      for (let throttled = 0; throttled <= 4; throttled += 1) {
        await pace('anthropic');
        let response: Response;
        try {
          response = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-api-key': key,
              'anthropic-version': API_VERSION,
            },
            body: JSON.stringify(body),
            ...(options.signal ? { signal: options.signal } : {}),
          });
        } catch (error) {
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0, model: sent,
            providerError: redactSecrets(
              `network: ${error instanceof Error ? error.message : String(error)}`, [key],
            ),
          };
        }
        if (response.status === 429 || response.status >= 500) {
          await sleep(backoffFor(throttled, response.headers.get('retry-after')));
          continue;
        }
        if (!response.ok) {
          const text = await response.text().catch(() => '');
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0, model: sent,
            providerError: redactSecrets(`http ${response.status}: ${text.slice(0, 200)}`, [key]),
          };
        }
        const payload = await response.json() as {
          content?: { type: string; name?: string; input?: unknown }[];
          usage?: { input_tokens?: number; output_tokens?: number };
          stop_reason?: string;
        };
        const inputTokens = payload.usage?.input_tokens ?? 0;
        const outputTokens = payload.usage?.output_tokens ?? 0;
        /**
         * FEEDS `--max-cost` AND THE SPEND LEDGER.
         *
         * Added after a deliberate search for guards exercised through only one
         * adapter found this one: the cost ceiling reads a module-scoped total
         * that only the OpenAI adapter was filling in, so `--max-cost` against
         * Anthropic would have read $0.00 forever and never fired. A ceiling
         * that silently does not apply is worse than no ceiling — it is a guard
         * somebody trusts.
         *
         * Anthropic reports no cached-token split, so cachedInputTokens is 0
         * and everything bills at the full input rate. A model absent from
         * ANTHROPIC_PRICES contributes 0 to the ceiling rather than a wrong
         * number; that is recorded here because it is a real limitation of this path, and
         * the run header already prints cost as UNKNOWN in that case.
         */
        const price = priceFor(ANTHROPIC_PRICES, sent);
        recordUsage({
          inputTokens,
          outputTokens,
          cachedInputTokens: 0,
          usd: price === null
            ? 0
            : (inputTokens / 1e6) * price.input + (outputTokens / 1e6) * price.output,
        });
        observeBudget({
          batchSize: tagged.length,
          budgeted: maxOutputTokens(tagged.length),
          used: outputTokens,
        });
        if (payload.stop_reason === 'max_tokens') {
          return {
            json: null, payload, inputTokens, outputTokens, model: sent,
            providerError: 'stop_reason max_tokens',
          };
        }
        const block = payload.content?.find((c) => c.type === 'tool_use' && c.name === TOOL_NAME);
        if (block === undefined) {
          return {
            json: null, payload, inputTokens, outputTokens, model: sent,
            providerError: 'no tool_use block',
          };
        }
        return { json: block.input, payload, inputTokens, outputTokens, model: sent };
      }
      return {
        json: null, payload: null, inputTokens: 0, outputTokens: 0, model: sent,
        providerError: 'rate limited after 5 attempts',
      };
    };

    // priceFor returns null on an unknown id. Anthropic does not report cost
    // in its response, so unknown here is genuinely unknown and stays null all
    // the way to the report — for the escalation model as much as the primary.
    return runBatched('anthropic', scenes, options, call, {
      primary: model,
      priceOf: (m) => priceFor(ANTHROPIC_PRICES, m),
    });
  },
};

/* ── ONE STRUCTURED CALL, FOR THE CAPABILITIES (Update 5, Prompt 10) ───── */

/**
 * The API version the structured-output documentation sends (read 2026-11-22,
 * https://platform.claude.com/docs/en/build-with-claude/structured-outputs).
 *
 * A SECOND VERSION ON PURPOSE. `extract()` above keeps `API_VERSION` and its
 * forced tool use: it has never run against the real API, and moving it is a
 * change to the breakdown path that this prompt has no reason to make. These
 * calls are new, so they are written against today's documentation.
 */
export const STRUCTURED_API_VERSION = '2026-10-21';

/** `output_config.effort`. The levels this code uses; the API has more. */
export type Effort = 'low' | 'medium' | 'high';

export type { StructuredCallResult };

/**
 * One request with a JSON schema the answer must follow
 * (`output_config.format`), at a stated effort.
 *
 * ── NOT PACED, AND THAT IS DELIBERATE ──
 *
 * `pace('anthropic')` spaces calls a second apart across the whole process,
 * which is right for the eval's loop and wrong for a person waiting on a
 * reply: one research answer would hold every helper reply in the studio
 * behind it. A 429 or a 5xx backs off on the shared ladder instead, and is
 * counted (`recordThrottle`).
 *
 * ── THE FAKE, DISPATCHED BEFORE THE KEY IS READ ──
 *
 * The same switch as `completeJson`: `defaultProviderName() === 'fake'`, which
 * is the default outside production, so a forgotten LLM_PROVIDER never bills.
 * The fake answers as `model: 'fake'`, so a label built from this result says
 * no model ran.
 *
 * A refusal (`stop_reason: "refusal"`) and a cut-off (`max_tokens`) are billed
 * answers with nothing usable in them: both return their cost and a
 * `providerError`, so the caller records the spend and shows the remedy.
 */
export async function completeJsonAnthropic(input: {
  model: string;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  effort: Effort;
  /**
   * Pictures for the model to read, each after its label. Every current Anthropic
   * model reads pictures, so there is no "cannot see" branch here; the
   * compatible adapter has one (providers/compat.ts).
   */
  images?: readonly InputImage[];
  signal?: AbortSignal;
}): Promise<StructuredCallResult> {
  if (defaultProviderName() === 'fake') {
    const fake = fakeCompleteJson({ schemaName: input.schemaName, system: input.system, user: input.user });
    return { ...fake, model: 'fake', provider: 'fake' };
  }
  const key = apiKey();
  const images = input.images ?? [];
  const content = images.length === 0
    ? input.user
    : [
      ...images.flatMap((img) => [
        { type: 'text', text: `Picture ${img.label}:` },
        { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } },
      ]),
      { type: 'text', text: input.user },
    ];
  const body = {
    model: input.model,
    max_tokens: input.maxOutputTokens,
    system: input.system,
    messages: [{ role: 'user', content }],
    output_config: { format: { type: 'json_schema', schema: input.schema }, effort: input.effort },
  };
  const failed = (providerError: string): StructuredCallResult => ({
    json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model: input.model, provider: 'anthropic', providerError,
  });
  for (let throttled = 0; throttled <= 4; throttled += 1) {
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': STRUCTURED_API_VERSION,
        },
        body: JSON.stringify(body),
        ...(input.signal ? { signal: input.signal } : {}),
      });
    } catch (error) {
      return failed(redactSecrets(`network: ${error instanceof Error ? error.message : String(error)}`, [key]));
    }
    if (response.status === 429 || response.status >= 500) {
      if (response.status === 429) recordThrottle('anthropic');
      await sleep(backoffFor(throttled, response.headers.get('retry-after')));
      continue;
    }
    const text = await response.text();
    if (!response.ok) return failed(redactSecrets(`${response.status}: ${text.slice(0, 400)}`, [key]));
    let payload: {
      model?: string;
      content?: { type: string; text?: string }[];
      usage?: {
        input_tokens?: number; output_tokens?: number;
        cache_creation_input_tokens?: number; cache_read_input_tokens?: number;
      };
      stop_reason?: string;
    };
    try {
      payload = JSON.parse(text) as typeof payload;
    } catch {
      return failed('response was not JSON');
    }
    /*
     * Nothing here asks for prompt caching, so the cache counts should be zero.
     * If either ever is not, it is billed as full-rate input: an over-count is
     * visible and safe, an under-count is the error this file keeps catching.
     */
    const inputTokens = (payload.usage?.input_tokens ?? 0)
      + (payload.usage?.cache_creation_input_tokens ?? 0) + (payload.usage?.cache_read_input_tokens ?? 0);
    const outputTokens = payload.usage?.output_tokens ?? 0;
    const model = typeof payload.model === 'string' && payload.model !== '' ? payload.model : input.model;
    const billed = {
      inputTokens, outputTokens, costUsd: anthropicCostUsd(input.model, inputTokens, outputTokens),
      model, provider: 'anthropic' as const,
    };
    if (payload.stop_reason === 'refusal') return { json: null, ...billed, providerError: 'refusal' };
    if (payload.stop_reason === 'max_tokens') return { json: null, ...billed, providerError: 'max_tokens' };
    const answer = payload.content?.find((c) => c.type === 'text')?.text ?? '';
    let json: unknown = null;
    try { json = JSON.parse(answer); } catch { /* an unreadable answer is the caller's to refuse */ }
    return { json, ...billed };
  }
  return failed('throttled: gave up after 5 attempts');
}
