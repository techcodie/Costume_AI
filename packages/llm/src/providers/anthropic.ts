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
import { systemPrompt, renderBatch, type PromptVersion } from '../prompt.js';
import { anthropicInputSchema } from '../schema.js';
import { redactSecrets } from '../redact-secrets.js';
import { maxOutputTokens, observeBudget } from '../budget.js';
import { backoffFor, pace, sleep } from '../pacing.js';
import { recordUsage } from '../spend.js';
import { runBatched, priceFor, type RawCall, type TokenPrice } from './batch-runner.js';
import type { EvalSceneInput } from '../eval-types.js';
import {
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
 * bills 3× that for every scene of every script, and the discrepancy would show
 * up as a budget line long before anyone thought to check a constant.
 */
const DEFAULT_MODEL = 'claude-haiku-4-5';
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const TOOL_NAME = 'record_costume_breakdown';

/**
 * ESCALATION TO SONNET ON VALIDATION FAILURE IS NOT BUILT.
 *
 * architecture.md §4.1 and §4.3 describe routing Haiku-first and retrying a
 * schema failure on Sonnet 5. This adapter does neither — `maxRetries` retries
 * on the SAME model, and a second failure records the scene as failed. Said
 * here because a doc describing a path the code does not have is worse than a
 * doc that describes nothing: it gets implemented against.
 */

/**
 * USD per million tokens. Verified 2026-08-14 against Anthropic's published
 * pricing.
 *
 * Hardcoded and dated on purpose — a cost figure with no date on it is a number
 * nobody can audit. When these drift the eval's cost column drifts silently
 * with them, and the date is the only thing that makes the error findable.
 *
 * The table previously carried Opus 5 at 15/75, which is OPUS 4-era pricing. It
 * would have over-reported production cost by 3×, and — being a plausible
 * number attached to no date — nothing about the report would have looked odd.
 * That is why the date, not the price, is the part that matters here.
 *
 * Both the aliased and dated Haiku ids are listed, because DEFAULT_MODEL uses
 * the alias and a table miss is not a harmless miss.
 *
 * A model id ABSENT from this table yields a null price and therefore a null
 * cost, which the report prints as "cost unknown". It used to fall back to
 * `{ input: 0, output: 0 }` and report $0.0000 — a typo'd model id producing a
 * number indistinguishable at a glance from a free-tier run. Known-zero and
 * unknown must stay distinguishable; see ProviderResult.costUsd.
 */
const PRICING: Record<string, TokenPrice> = {
  'claude-sonnet-5': { input: 3, output: 15 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
};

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

    const call = async (tagged: { ref: string; input: EvalSceneInput }[], batched: boolean): Promise<RawCall> => {
      const body = {
        model,
        max_tokens: maxOutputTokens(tagged.length),
        temperature: 0,
        system: systemPrompt(options.promptVersion as PromptVersion),
        messages: [{ role: 'user', content: renderBatch(tagged, batched) }],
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
            json: null, payload: null, inputTokens: 0, outputTokens: 0,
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
            json: null, payload: null, inputTokens: 0, outputTokens: 0,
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
         * PRICING contributes 0 to the ceiling rather than a wrong number; that
         * is recorded here because it is a real limitation of this path, and
         * the run header already prints cost as UNKNOWN in that case.
         */
        const price = priceFor(PRICING, model);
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
          return { json: null, payload, inputTokens, outputTokens, providerError: 'stop_reason max_tokens' };
        }
        const block = payload.content?.find((c) => c.type === 'tool_use' && c.name === TOOL_NAME);
        if (block === undefined) {
          return {
            json: null, payload, inputTokens, outputTokens,
            providerError: 'no tool_use block',
          };
        }
        return { json: block.input, payload, inputTokens, outputTokens };
      }
      return {
        json: null, payload: null, inputTokens: 0, outputTokens: 0,
        providerError: 'rate limited after 5 attempts',
      };
    };

    // priceFor returns null on an unknown id. Anthropic does not report cost
    // in its response, so unknown here is genuinely unknown and stays null all
    // the way to the report.
    return runBatched('anthropic', scenes, options, call, priceFor(PRICING, model));
  },
};
