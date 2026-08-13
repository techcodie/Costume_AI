/**
 * OpenRouter adapter — THE DEVELOPMENT PROVIDER.
 *
 * OpenAI-compatible chat completions. Structured output is requested through
 * `response_format: { type: 'json_schema', json_schema: { strict: true, ... } }`
 * and THAT IS WHERE THE UNCERTAINTY IS.
 *
 * Anthropic's forced tool use is ENFORCED by the provider: the model cannot
 * return the wrong shape. OpenRouter is a router — it fronts many models, and
 * support for strict json_schema varies by model and by the upstream the router
 * happens to pick. Some honour it; some treat it as a strong suggestion; the
 * router may fall back to best-effort without saying so.
 *
 * PRIVACY. OpenRouter free models can route to providers that TRAIN ON
 * SUBMITTED DATA unless restricted in account privacy settings, and the free
 * and paid toggles are separate. Pseudonymised eval scenes are fine here; a
 * real client script is not. The restriction must be set before any
 * non-pseudonymised material goes near this path.
 *
 * So this adapter does not assume enforcement, and the eval reports the two
 * numbers that decide whether it is usable:
 *
 *   FIRST-ATTEMPT SCHEMA VALIDITY — does the shape come back right unaided?
 *   REPAIR RATE                   — how often does it take a second call?
 *
 * High validity means usable. A spiking repair rate means it costs more in
 * retries than it saves on price, and the cheaper token rate is a mirage.
 */
import { redactSecrets } from '../redact-secrets.js';
import { maxOutputTokens, observeBudget } from '../budget.js';
import { backoffFor, pace, sleep } from '../pacing.js';
import { runBatched, type RawCall } from './batch-runner.js';
import { openAiJsonSchema } from '../schema.js';
import { systemPrompt, renderBatch, type PromptVersion } from '../prompt.js';
import type { EvalSceneInput } from '../eval-types.js';
import {
  ProviderUnavailableError,
  type ExtractOptions,
  type LlmProvider,
} from '../provider.js';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * USD per million tokens. Checked 2026-08-13.
 *
 * OpenRouter prices per model and the list moves constantly, so this table is
 * a fallback: the API returns actual cost in `usage`, and that is preferred
 * whenever present. A stale table quietly understating cost is exactly the kind
 * of number nobody audits.
 */
const PRICING: Record<string, { input: number; output: number }> = {
  'nvidia/nemotron-3-ultra-550b-a55b': { input: 0.6, output: 3.6 },
  'nvidia/nemotron-3-ultra-550b-a55b:batch': { input: 0.3, output: 1.8 },
  'nvidia/nemotron-3-ultra-550b-a55b:free': { input: 0, output: 0 },
  'nvidia/nemotron-3-super-120b-a12b': { input: 0.085, output: 0.4 },
  'openai/gpt-4o-mini': { input: 0.15, output: 0.6 },
  'meta-llama/llama-3.3-70b-instruct': { input: 0.12, output: 0.3 },
};

function apiKey(): string {
  const key = process.env['OPENROUTER_API_KEY'];
  if (key === undefined || key.trim() === '') {
    throw new ProviderUnavailableError(
      'openrouter',
      'OPENROUTER_API_KEY is not set.\n' +
        '  Copy .env.example to .env at the repo root and fill in OPENROUTER_API_KEY.\n' +
        '  Get a key at https://openrouter.ai/keys',
    );
  }
  return key;
}

export const openrouterProvider: LlmProvider = {
  name: 'openrouter',

  /**
   * NO DEFAULT MODEL. OpenRouter fronts hundreds of models with wildly
   * different structured-output behaviour, so a hardcoded id would silently
   * decide the most consequential variable in the eval. It is named explicitly
   * or the run does not happen.
   */
  modelFor(options: ExtractOptions): string {
    const model = options.model ?? process.env['OPENROUTER_MODEL'];
    if (model === undefined || model.trim() === '') {
      throw new ProviderUnavailableError(
        'openrouter',
        'OPENROUTER_MODEL is not set and no --model was given.\n' +
          '  There is no default: the model decides whether structured output is\n' +
          '  enforced at all, and picking one silently would decide the eval.\n' +
          '  Set OPENROUTER_MODEL in .env, e.g. openai/gpt-4o-mini',
      );
    }
    return model;
  },

  async extract(scenes, options) {
    const key = apiKey();
    const model = this.modelFor(options);
    let reportedCost = 0;

    const call = async (
      tagged: { ref: string; input: EvalSceneInput }[],
      batched: boolean,
    ): Promise<RawCall> => {
      const body = {
        model,
        temperature: 0,
        max_tokens: maxOutputTokens(tagged.length),
        messages: [
          { role: 'system', content: systemPrompt(options.promptVersion as PromptVersion) },
          { role: 'user', content: renderBatch(tagged, batched) },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'costume_breakdown',
            // Requested, NOT assumed. See the header.
            strict: true,
            schema: openAiJsonSchema(batched),
          },
        },
        usage: { include: true },
      };
      for (let throttled = 0; throttled <= 4; throttled += 1) {
        await pace('openrouter');
        let response: Response;
        try {
          response = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${key}`,
              'HTTP-Referer': 'https://github.com/techcodie/Costume_AI',
              'X-Title': 'Costume AI eval',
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
          choices?: { message?: { content?: string }; finish_reason?: string }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
          error?: { message?: string };
        };
        // The router returns 200 with an error body when an upstream fails.
        if (payload.error !== undefined) {
          return {
            json: null, payload, inputTokens: 0, outputTokens: 0,
            providerError: redactSecrets(`router error: ${payload.error.message ?? 'unknown'}`, [key]),
          };
        }
        const inputTokens = payload.usage?.prompt_tokens ?? 0;
        const outputTokens = payload.usage?.completion_tokens ?? 0;
        if (typeof payload.usage?.cost === 'number') reportedCost += payload.usage.cost;
        observeBudget({
          batchSize: tagged.length,
          budgeted: maxOutputTokens(tagged.length),
          used: outputTokens,
        });
        const finish = payload.choices?.[0]?.finish_reason;
        if (finish === 'length') {
          return { json: null, payload, inputTokens, outputTokens, providerError: 'finish_reason length' };
        }
        const text = payload.choices?.[0]?.message?.content ?? '';
        try {
          return { json: JSON.parse(text), payload, inputTokens, outputTokens };
        } catch {
          // NOT a provider failure: an unenforced schema returning prose is
          // exactly the model-quality signal this adapter exists to measure.
          return { json: text, payload, inputTokens, outputTokens };
        }
      }
      return {
        json: null, payload: null, inputTokens: 0, outputTokens: 0,
        providerError: 'rate limited after 5 attempts',
      };
    };

    const result = await runBatched(
      'openrouter', scenes, options, call, PRICING[model] ?? { input: 0, output: 0 },
    );
    // Prefer the cost the router actually reports over our table.
    return reportedCost > 0 ? { ...result, costUsd: reportedCost } : result;
  },
};
