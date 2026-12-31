/**
 * OpenAI adapter — THE TESTING PROVIDER.
 *
 * Chat completions with `response_format: { type: 'json_schema', strict: true }`.
 * Unlike a router fronting many models, strict mode here is ENFORCED by the
 * provider: a schema that satisfies its conditions is honoured, and one that
 * does not is REJECTED OUTRIGHT rather than quietly downgraded to best-effort.
 * That is a better failure mode than it sounds — a loud 400 at the boundary
 * beats plausible output that silently dropped a field.
 *
 * Those conditions are not the same as Anthropic's, so they live in
 * {@link openAiStrictJsonSchema} as a DIALECT rather than as a loosening of the
 * canonical schema. See src/schema.ts.
 *
 * ── COST IS THE DESIGN CONSTRAINT HERE, NOT A FOOTNOTE ──
 *
 * The working budget is $5 total, sized for 20-30 full 82-scene runs, which is
 * a ceiling of roughly $0.16 per run. Everything below — the default model, the
 * reasoning-effort setting, the separate reasoning-token column, the cached
 * input accounting — exists to keep a run inside that number and to make it
 * VISIBLE when one does not.
 */
import type { ServiceLimit } from '../service-limits.js';
import { redactSecrets } from '../redact-secrets.js';
import { maxOutputTokens, observeBudget } from '../budget.js';
import { acquire, backoffFor, recordThrottle, release, sleep } from '../pacing.js';
import {
  runBatched, priceFor, type CallTier, type RawCall, type TokenPrice,
} from './batch-runner.js';
import { openAiStrictJsonSchema } from '../schema.js';
import { systemPrompt, renderBatch, type PromptVersion } from '../prompt.js';
import { recordUsage } from '../spend.js';
import type { EvalSceneInput } from '../eval-types.js';
import { breakdownProviderName } from '../provider.js';
import { fakeCompleteJson } from './fake-json.js';
import { compatCostUsd, completeJsonCompat, readCompatConfig, type Patience } from './compat.js';
import {
  ProviderUnavailableError,
  type ExtractOptions,
  type LlmProvider,
} from '../provider.js';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';

/**
 * The default, and the model the budget is computed on.
 *
 * Changing this changes what a run costs by a multiple, not a margin. See
 * PRICES below before touching it.
 */
export const DEFAULT_MODEL = 'gpt-6-luna';

/**
 * Every model this adapter will call, and nothing else.
 *
 * A CLOSED LIST rather than a free string. An unrecognised id is a hard error
 * (see {@link modelFor}) because the two things that follow from a model id —
 * what it costs, and whether `reasoning_effort` is a valid parameter — are both
 * wrong-by-default for a model we have not thought about. A typo'd id reaching
 * the API would either 400 or, worse, bill at a rate we have no entry for.
 */
export const SUPPORTED_MODELS = ['gpt-5-nano', 'gpt-4.1-nano', 'gpt-5-mini', 'gpt-6-luna'] as const;
export type OpenAiModel = (typeof SUPPORTED_MODELS)[number];

/**
 * USD per MILLION tokens.
 *
 * VERIFIED 2026-08-14 against OpenAI's live pricing page — read by the repo
 * owner, in a browser, not by this code. That distinction is recorded because
 * this file was written in an offline environment and somebody will eventually
 * wonder how a table authored without network access came to be verified.
 *
 * A cost figure with no date on it is a number nobody can audit. This repo has
 * already carried Opus 5 at Opus 4-era rates — a 3x over-report attached to no
 * date, where nothing about the output looked odd. {@link PRICES_VERIFIED_AT}
 * plus the staleness test in the harness is the fix: the table going stale is
 * now a red build rather than a quiet drift.
 *
 * A model ABSENT from this table yields a null price and therefore a null cost,
 * which the report prints as "cost unknown". Never zero. See
 * ProviderResult.costUsd.
 */
export interface OpenAiPrice extends TokenPrice {
  /**
   * Rate for input tokens served from OpenAI's automatic prompt cache.
   * `null` where the model publishes no cached rate, in which case cached
   * tokens are billed at the full input rate.
   */
  cachedInput: number | null;
}

export const PRICES: Record<OpenAiModel, OpenAiPrice> = {
  // The default until it was shut down on 2026-12-11.
  'gpt-5-nano': { input: 0.05, cachedInput: 0.005, output: 0.40 },
  // NOT ON OPENAI'S PRICING PAGE as of 2026-11-20 (developers.openai.com/api/docs/pricing):
  // these are the 2026-08-14 figures, unverified since. Treat its cost as an
  // estimate, and check before relying on it.
  'gpt-4.1-nano': { input: 0.10, cachedInput: null, output: 0.40 },
  // ⚠ ROUGHLY 5x THE COST PER RUN OF gpt-5-nano, driven by the 5x output rate
  // and the fact that output dominates our token mix. THIS DOES NOT FIT 30 RUNS
  // IN $5 — at these rates the same budget buys about 6. Selectable on purpose,
  // for a deliberate quality comparison, not as a casual default.
  'gpt-5-mini': { input: 0.25, cachedInput: 0.025, output: 2.00 },
  // THE DEFAULT. Standard tier, read 2026-12-23 at developers.openai.com/api/docs/pricing. The deprecations page
  // beside it lists the three models above as shut down.
  'gpt-6-luna': { input: 0.10, cachedInput: 0.01, output: 0.50 },
};

/**
 * ISO date the table above was checked. The staleness test reads this.
 * 2026-11-20: gpt-5-nano and gpt-5-mini checked against the Standard table at
 * developers.openai.com/api/docs/pricing (openai.com/api/pricing answered 403);
 * gpt-5-mini gained its published cached rate. gpt-4.1-nano is not listed.
 */
export const PRICES_VERIFIED_AT = '2026-11-20';

/** How long a price table may go unverified before the build fails. */
export const PRICE_STALE_AFTER_DAYS = 90;

/** Everything in this file is the breakdown's, so its own key wins; pictures and speech read OPENAI_API_KEY themselves. */
function apiKey(): string {
  const key = process.env['BREAKDOWN_OPENAI_API_KEY']?.trim() || process.env['OPENAI_API_KEY']?.trim();
  if (key === undefined || key === '') {
    throw new ProviderUnavailableError(
      'openai',
      'OPENAI_API_KEY is not set.\n' +
        '  Copy .env.example to .env at the repo root and fill in OPENAI_API_KEY.\n' +
        '  Get a key at https://platform.openai.com/api-keys\n' +
        '  NOTE: a real run SPENDS MONEY. Use --dry-run first, and --max-cost always.',
    );
  }
  return key;
}

/** gpt-5* and gpt-6* are reasoning models; gpt-4.1* are not. */
export function isReasoningModel(model: string): boolean {
  return model.startsWith('gpt-5') || model.startsWith('gpt-6');
}

type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high';

/** gpt-6* has no `minimal`: its lowest is `none`. */
const effortFor = (model: string, effort: ReasoningEffort): ReasoningEffort | 'none' =>
  (effort === 'minimal' && model.startsWith('gpt-6') ? 'none' : effort);

export const openaiProvider: LlmProvider = {
  name: 'openai',

  /**
   * Default {@link DEFAULT_MODEL}, also for an empty OPENAI_MODEL, which is what
   * docker-compose.prod.yml passes when it is not set; anything outside {@link SUPPORTED_MODELS} is
   * a HARD ERROR rather than a pass-through.
   *
   * Passing an unknown id through would reach the API, bill at a rate absent
   * from PRICES, and report "cost unknown" for a run that really did cost
   * money. Refusing before the first request is the only point at which that
   * is free.
   */
  modelFor(options: ExtractOptions): string {
    const model = options.model ?? (process.env['OPENAI_MODEL']?.trim() || DEFAULT_MODEL);
    if (!(SUPPORTED_MODELS as readonly string[]).includes(model)) {
      throw new ProviderUnavailableError(
        'openai',
        `"${model}" is not a model this adapter knows.\n` +
          `  Supported: ${SUPPORTED_MODELS.join(', ')}\n` +
          '  This is refused rather than passed through because an unknown id has no\n' +
          '  entry in PRICES, so the run would bill real money and report its cost as\n' +
          '  unknown. Add it to SUPPORTED_MODELS and PRICES together, or fix the id.',
      );
    }
    return model;
  },

  async extract(scenes, options) {
    const key = apiKey();
    const model = this.modelFor(options) as OpenAiModel;

    /**
     * ⚠ gpt-5* MODELS REJECT `temperature: 0`, AND THAT COSTS US DETERMINISM.
     *
     * Found on the first live call, which failed 8/8 with:
     *
     *   http 400: Unsupported value: 'temperature' does not support 0 with
     *   this model. Only the default (1) value is supported.
     *
     * So temperature is sent ONLY to non-reasoning models. On gpt-5* the
     * sampling temperature is 1 and cannot be lowered, which means TWO RUNS OF
     * THE SAME PROMPT ARE NOT GUARANTEED IDENTICAL. That is a real loss and it
     * is recorded here rather than absorbed quietly: eval numbers from this
     * model carry sampling noise that the Anthropic path does not, so a small
     * run-to-run difference is not automatically a regression. Prefer more
     * scenes over re-running the same eight when a number looks off.
     *
     * gpt-4.1-nano is not a reasoning model and still takes temperature 0, so
     * it remains the option when reproducibility matters more than cost.
     */

    /**
     * ONE TIER. The escalation parameter is accepted and does not change the
     * model, because this adapter is the TEST BENCH and has no higher tier to
     * route to — `SUPPORTED_MODELS` is a closed list chosen so the $5 budget
     * buys 30 runs, and silently promoting a run to gpt-5-mini would be ~5x per
     * run against a budget sized on gpt-5-nano.
     *
     * FALLING THROUGH IS THE CORRECT BEHAVIOUR, not a gap. `runBatched` compares
     * the returned model against the primary one and records `escalated: false`,
     * which is true. "This provider has one tier" and "escalation broke" are
     * different facts; conflating them would put a permanent fake escalation
     * rate on every eval run.
     */
    const call = async (
      tagged: { ref: string; input: EvalSceneInput }[],
      batched: boolean,
      context: { tier: CallTier; violations: readonly string[] },
    ): Promise<RawCall> => {
      const body: Record<string, unknown> = {
        model,
        max_completion_tokens: maxOutputTokens(tagged.length),
        messages: [
          { role: 'system', content: systemPrompt(options.promptVersion as PromptVersion) },
          { role: 'user', content: renderBatch(tagged, batched) },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'costume_breakdown',
            // ENFORCED here, unlike on a router. A schema that does not meet
            // strict mode's conditions is rejected with a 400 rather than
            // honoured loosely — see openAiStrictJsonSchema.
            strict: true,
            schema: openAiStrictJsonSchema(batched),
          },
        },
      };

      if (isReasoningModel(model)) {
        /**
         * MINIMAL REASONING, DELIBERATELY, AND IT IS A COST DECISION.
         *
         * Reasoning tokens are billed at the OUTPUT rate, and on gpt-5-nano
         * output is 8x input. This task is extraction against a fixed schema
         * from a short passage — there is no multi-step problem to think
         * through, so reasoning tokens here buy little and can easily exceed
         * the answer itself in volume. At a default effort a single run could
         * consume the whole per-run budget in tokens nobody reads.
         *
         * It is also what makes the projection meaningful: output volume must
         * be roughly predictable from scene count for --dry-run to project
         * anything, and unbounded reasoning is exactly the term that would make
         * it unpredictable.
         *
         * If quality turns out to need more, raise it DELIBERATELY and re-run
         * --dry-run first — the cost model changes with it.
         */
        body['reasoning_effort'] = effortFor(model, 'minimal');
      } else {
        // Deterministic, so two runs of the same prompt are comparable.
        body['temperature'] = 0;
      }

      for (let throttled = 0; throttled <= 4; throttled += 1) {
        /*
         * A SLOT, NOT AN INTERVAL. `pace()` enforced 1000ms between calls,
         * which capped the whole run at 60 requests/min regardless of how long
         * a call took — and the binding limit is 200k TOKENS/min, roughly 102
         * scenes. See `concurrencyFor`, which derives the number of in-flight
         * calls from those measured figures rather than naming one.
         *
         * Taken INSIDE the retry loop and released in the `finally` below, so a
         * call sleeping off a 429 is not holding a slot another scene could use.
         */
        await acquire('openai');
        let response: Response;
        try {
          response = await fetch(ENDPOINT, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${key}`,
            },
            body: JSON.stringify(body),
            ...(options.signal ? { signal: options.signal } : {}),
          });
        } catch (error) {
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0, model,
            providerError: redactSecrets(
              `network: ${error instanceof Error ? error.message : String(error)}`, [key],
            ),
          };
        } finally {
          /*
           * RELEASED THE MOMENT THE RESPONSE LANDS, not when this function
           * returns. Parsing, schema checking and the backoff sleep are not
           * calls to the provider and must not hold a slot — a worker sleeping
           * off a 429 while occupying one would shrink the ceiling exactly when
           * throughput matters. `finally` because the network throw above is a
           * real path and a slot leaked there is permanent.
           */
          release('openai');
        }
        // 429 and 5xx are PROVIDER failures and go through the shared backoff.
        // They must never reach the schema-validity column: a throttled call
        // returns no JSON, and counting that as bad JSON is how 49 rate limits
        // once rendered as "schema validity 0.125".
        if (response.status === 429 || response.status >= 500) {
          if (response.status === 429) recordThrottle('openai');
          await sleep(backoffFor(throttled, response.headers.get('retry-after')));
          continue;
        }
        if (!response.ok) {
          const text = await response.text().catch(() => '');
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0, model,
            providerError: redactSecrets(`http ${response.status}: ${text.slice(0, 200)}`, [key]),
          };
        }
        const payload = await response.json() as {
          choices?: { message?: { content?: string; refusal?: string | null }; finish_reason?: string }[];
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
            prompt_tokens_details?: { cached_tokens?: number };
          };
          error?: { message?: string };
        };
        if (payload.error !== undefined) {
          return {
            json: null, payload, inputTokens: 0, outputTokens: 0, model,
            providerError: redactSecrets(`api error: ${payload.error.message ?? 'unknown'}`, [key]),
          };
        }

        const inputTokens = payload.usage?.prompt_tokens ?? 0;
        const outputTokens = payload.usage?.completion_tokens ?? 0;
        /**
         * REASONING TOKENS ARE THEIR OWN COLUMN AND ARE NEVER FOLDED INTO
         * OUTPUT.
         *
         * They are BILLED as output and are already included in
         * completion_tokens, so folding them in would double-count the money.
         * Reporting them separately is not about the arithmetic — it is that a
         * cost blowup driven by reasoning looks identical, in a single output
         * number, to a blowup driven by longer briefs. Folded in, we can only
         * ever see that a run got expensive. Split out, we can see WHICH term
         * is growing, while it is growing.
         */
        const reasoningTokens = payload.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
        /**
         * OpenAI caches prompt prefixes automatically above ~1024 tokens. Our
         * system prompt plus schema repeats on every batch call, so this fires
         * constantly and is not a rounding error. Ignoring it would over-report
         * cost — the safe direction, but wrong, and it would make the token
         * estimator look worse than it is.
         */
        const cachedInputTokens = payload.usage?.prompt_tokens_details?.cached_tokens ?? 0;

        recordUsage({
          inputTokens, outputTokens, reasoningTokens, cachedInputTokens,
          usd: costOf(model, { inputTokens, outputTokens, cachedInputTokens }),
        });

        observeBudget({
          batchSize: tagged.length,
          budgeted: maxOutputTokens(tagged.length),
          used: outputTokens,
        });

        const choice = payload.choices?.[0];
        // A strict-mode refusal is a REFUSAL, not malformed JSON. Counting it
        // as a schema failure would blame the shape for a safety decision.
        if (choice?.message?.refusal != null && choice.message.refusal !== '') {
          return {
            json: null, payload, inputTokens, outputTokens, model,
            providerError: `model refused: ${String(choice.message.refusal).slice(0, 160)}`,
          };
        }
        if (choice?.finish_reason === 'length') {
          return {
            json: null, payload, inputTokens, outputTokens, model,
            providerError: 'finish_reason length',
          };
        }
        const text = choice?.message?.content ?? '';
        try {
          return { json: JSON.parse(text), payload, inputTokens, outputTokens, model };
        } catch {
          // NOT a provider failure. Strict mode is supposed to make this
          // impossible, so if it happens it is a real finding about the model
          // or about our schema, and it belongs in the schema-validity column
          // where it will be noticed.
          return { json: text, payload, inputTokens, outputTokens, model };
        }
      }
      return {
        json: null, payload: null, inputTokens: 0, outputTokens: 0, model,
        providerError: 'rate limited after 5 attempts',
      };
    };

    return runBatched('openai', scenes, options, call, {
      primary: model,
      priceOf: (m) => priceFor(PRICES, m),
    });
  },
};

/**
 * Cost of one call, with cached input priced at the cached rate.
 *
 * `runBatched` computes a cost from a flat {input, output} price and knows
 * nothing about caching; this is the adapter-side figure that does, and it is
 * what the spend ledger and `--max-cost` read. Exported so the dry-run
 * projection uses the same arithmetic as the real run rather than a second copy
 * of it that can drift.
 */
export function costOf(
  model: OpenAiModel,
  tokens: { inputTokens: number; outputTokens: number; cachedInputTokens?: number },
): number {
  const price = PRICES[model];
  const cached = Math.min(tokens.cachedInputTokens ?? 0, tokens.inputTokens);
  const uncached = tokens.inputTokens - cached;
  const cachedRate = price.cachedInput ?? price.input;
  return (
    (uncached / 1e6) * price.input +
    (cached / 1e6) * cachedRate +
    (tokens.outputTokens / 1e6) * price.output
  );
}

/**
 * ONE JSON CALL AGAINST AN ARBITRARY SCHEMA.
 *
 * Added for the per-costume look, whose unit is a SPAN rather than a scene and
 * therefore cannot go through `extract()`. It shares this module's key
 * handling, pacing, backoff, secret redaction and price table on purpose: a
 * second transport in apps/api would be a second place for a 429 to be
 * miscounted as a bad answer, which is exactly how 49 rate limits once
 * rendered as "schema validity 0.125".
 *
 * Provider failures are returned, never thrown as quality signals. `costUsd`
 * is null when the model has no price on file — UNKNOWN, never free.
 */
export async function completeJson(input: {
  model: string;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  /**
   * How hard the model may think. Defaults to `minimal`, which is a COST
   * decision and not a judgement about the task.
   *
   * Exposed so a caller whose task is judgement rather than extraction can ask
   * for more, and so the difference can be MEASURED rather than assumed.
   */
  reasoningEffort?: ReasoningEffort;
  signal?: AbortSignal;
  /** Under LLM_PROVIDER=compat, how long the service's per-minute limit may be waited out. Default: one short wait. */
  patience?: Patience;
}): Promise<{
  json: unknown | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  /** The model that answered: `input.model` on OpenAI, the compatible service's own id, `fake` for the fake. */
  model: string;
  /** Which service answered, for the row that records it. */
  provider: 'openai' | 'compat' | 'fake';
  providerError?: string;
  /** The compatible service refused for one of its limits; nothing billed. See service-limits.ts. */
  limit?: ServiceLimit;
}> {
  /*
   * ── THE FAKE, DISPATCHED BEFORE THE KEY IS READ ──
   *
   * `apiKey()` throws when unset, so this has to come first or the fake path
   * would need a credential to avoid using one.
   *
   * The condition is `breakdownProviderName() === 'fake'`, which is the SAME
   * switch every other provider path already obeys, and it defaults to `fake`
   * outside production for the money reason spelled out in `provider.ts`: a
   * forgotten `LLM_PROVIDER` must never bill anybody.
   *
   * This is the function that had no fake at all. Everything through it — the
   * look extraction, span splitting, change detection — was unreachable
   * without a key, so `runLooks` had no automated coverage and a database
   * CHECK was the only thing catching a bad write. A constraint catches the
   * row; it does not catch the code.
   */
  if (breakdownProviderName() === 'fake') {
    return { ...fakeCompleteJson({ schemaName: input.schemaName }), model: 'fake', provider: 'fake' };
  }
  /*
   * ── LLM_PROVIDER=compat SWITCHES THIS PATH TOO ──
   *
   * The looks, span splitting, change detection and garment choices all come
   * through here, so a studio trying the product on a free compatible key gets
   * every feature from that key rather than half of them failing for want of
   * an OpenAI one. The compatible adapter enforces the schema itself (it
   * cannot rely on strict mode), and its `model` is the service's own id —
   * which is what the caller records.
   */
  if (breakdownProviderName() === 'compat') {
    const r = await completeJsonCompat({
      system: input.system, user: input.user, schemaName: input.schemaName, schema: input.schema,
      maxOutputTokens: input.maxOutputTokens, ...(input.signal === undefined ? {} : { signal: input.signal }),
      ...(input.patience === undefined ? {} : { patience: input.patience }),
    });
    return {
      json: r.json, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd,
      model: r.model, provider: 'compat', ...(r.providerError === undefined ? {} : { providerError: r.providerError }),
      ...(r.limit === undefined ? {} : { limit: r.limit }),
    };
  }
  const key = apiKey();
  const body: Record<string, unknown> = {
    model: input.model,
    max_completion_tokens: input.maxOutputTokens,
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: input.user },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: input.schemaName, strict: true, schema: input.schema },
    },
  };
  if (isReasoningModel(input.model)) {
    body['reasoning_effort'] = effortFor(input.model, input.reasoningEffort ?? 'minimal');
  }
  else body['temperature'] = 0;

  for (let throttled = 0; throttled <= 4; throttled += 1) {
    await acquire('openai');
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        ...(input.signal ? { signal: input.signal } : {}),
      });
    } catch (error) {
      return {
        json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model: input.model, provider: 'openai',
        providerError: redactSecrets(
          `network: ${error instanceof Error ? error.message : String(error)}`, [key],
        ),
      };
    } finally {
      // Same rule as extract(): the slot covers the network call only.
      release('openai');
    }
    if (response.status === 429 || response.status >= 500) {
      if (response.status === 429) recordThrottle('openai');
      await sleep(backoffFor(throttled, response.headers.get('retry-after')));
      continue;
    }
    const text = await response.text();
    if (!response.ok) {
      return {
        json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model: input.model, provider: 'openai',
        providerError: redactSecrets(`${response.status}: ${text.slice(0, 400)}`, [key]),
      };
    }
    let parsed: {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number;
                prompt_tokens_details?: { cached_tokens?: number } };
    };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      return {
        json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model: input.model, provider: 'openai',
        providerError: 'response was not JSON',
      };
    }
    const content = parsed.choices?.[0]?.message?.content ?? '';
    const inputTokens = parsed.usage?.prompt_tokens ?? 0;
    const outputTokens = parsed.usage?.completion_tokens ?? 0;
    const cached = parsed.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    const costUsd = isOpenAiModelLocal(input.model)
      ? costOf(input.model, { inputTokens, outputTokens, cachedInputTokens: cached })
      : null;
    let json: unknown = null;
    try { json = JSON.parse(content); } catch { /* schema failure, not provider */ }
    return { json, inputTokens, outputTokens, costUsd, model: input.model, provider: 'openai' };
  }
  return {
    json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model: input.model, provider: 'openai',
    providerError: 'throttled: gave up after 5 attempts',
  };
}

/**
 * What a `completeJson` call of this size would cost on the path it will take:
 * the compatible service's declared price under LLM_PROVIDER=compat, the
 * OpenAI table otherwise. NULL is UNKNOWN — no price set, or a model with no
 * row — never zero. The look projection reads this, so the figure it shows
 * before a run is priced by the same rule as the run.
 */
export function completeJsonCostUsd(
  model: string,
  tokens: { inputTokens: number; outputTokens: number; cachedInputTokens?: number },
): number | null {
  if (breakdownProviderName() === 'compat') {
    try {
      return compatCostUsd(readCompatConfig().price, tokens.inputTokens, tokens.outputTokens);
    } catch {
      return null;
    }
  }
  return isOpenAiModelLocal(model) ? costOf(model, tokens) : null;
}

function isOpenAiModelLocal(model: string): model is OpenAiModel {
  return (SUPPORTED_MODELS as readonly string[]).includes(model);
}
