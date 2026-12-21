/**
 * OPENAI-COMPATIBLE ADAPTER — `LLM_PROVIDER=compat`.
 *
 * One adapter for every service that speaks OpenAI's chat completions at an
 * address of its own: Groq (`https://api.groq.com/openai/v1`), Google Gemini's
 * OpenAI endpoint (`https://generativelanguage.googleapis.com/v1beta/openai`),
 * OpenRouter (`https://openrouter.ai/api/v1`), xAI (`https://api.x.ai/v1`).
 * It exists so every AI feature can be tried on a free or cheap key before a
 * paid one is bought. Configured WHOLLY by the environment:
 *
 *   LLM_BASE_URL               the service's OpenAI-compatible base address
 *   LLM_MODEL                  the model id, exactly as the service names it
 *   LLM_API_KEY                its key — read by name, never printed
 *   LLM_VISION_MODEL           optional: a model that reads pictures (frames)
 *   LLM_PRICE_INPUT_PER_MTOK   optional, USD per million input tokens
 *   LLM_PRICE_OUTPUT_PER_MTOK  optional, USD per million output tokens
 *
 * ── COST: UNKNOWN UNLESS SOMEBODY SAYS OTHERWISE ──
 *
 * There is no price table here, because one base URL can be any of a dozen
 * services and any of their models. With no price set, every cost is NULL —
 * printed "cost unknown" — never 0. A free tier is DECLARED by setting both
 * prices to 0, which is a statement somebody made, not a default this file
 * assumed. Half a price (one variable set) is a configuration error.
 *
 * ── STRUCTURED OUTPUT IS ASKED FOR, THEN CHECKED HERE ──
 *
 * The request carries `response_format: json_schema` with `strict: false`,
 * which the services above accept without OpenAI's strict-mode conditions. A
 * service that refuses it (a 400 that names `response_format` or
 * `json_schema`) is asked ONCE more with `json_object` and the schema written
 * into the system prompt. Neither mode is trusted: the parsed answer is
 * checked against the schema (json-schema-check.ts), and an answer that is not
 * JSON or misses the schema is a `providerError` — billed, recorded, refused.
 *
 * ── PICTURES ──
 *
 * Only `LLM_VISION_MODEL` is sent pictures. A text model given one would 400 or,
 * worse, answer about pictures it never saw; so with no vision model set, a
 * call with pictures throws {@link VisionUnavailableError} before anything is
 * sent, and the caller says so in words.
 *
 * Every error is passed through `redactSecrets` with the key, so a service
 * that echoes it back cannot put it in a log.
 */
import { redactSecrets } from '../redact-secrets.js';
import { maxOutputTokens, observeBudget } from '../budget.js';
import { acquire, backoffFor, pace, recordThrottle, release, sleep } from '../pacing.js';
import {
  classifyServiceLimit, estimateRequestTokens, noteDailyLimit, observeAllowance, REQUEST_FRAME_TOKENS, requestTokenBudgetFor,
  serviceLimitMessage, standingDailyLimit, type ServiceLimit,
} from '../service-limits.js';

/** Read here and in service-limits.ts; exported from this adapter, where the helper's tests first asked for it. */
export { retryAfterSeconds } from '../service-limits.js';
import { recordUsage } from '../spend.js';
import { runBatched, type CallTier, type RawCall, type TokenPrice } from './batch-runner.js';
import { openAiStrictJsonSchema } from '../schema.js';
import { systemPrompt, renderBatch, renderRepair, type PromptVersion } from '../prompt.js';
import { checkJsonSchema } from '../json-schema-check.js';
import type { EvalSceneInput } from '../eval-types.js';
import type { InputImage, StructuredCallResult } from '../structured-types.js';
import { ProviderUnavailableError, type LlmProvider } from '../provider.js';

/** The environment names this adapter reads. Names only: no value is ever printed. */
export const COMPAT_ENV = {
  baseUrl: 'LLM_BASE_URL',
  model: 'LLM_MODEL',
  key: 'LLM_API_KEY',
  visionModel: 'LLM_VISION_MODEL',
  priceInput: 'LLM_PRICE_INPUT_PER_MTOK',
  priceOutput: 'LLM_PRICE_OUTPUT_PER_MTOK',
} as const;

export interface CompatConfig {
  /** No trailing slash; `/chat/completions` and `/models` are appended. */
  baseUrl: string;
  model: string;
  /** The model pictures go to, or null when none is set: then nothing is sent pictures. */
  visionModel: string | null;
  key: string;
  /** USD per million tokens, or NULL: cost unknown. `{0, 0}` is a declared free tier. */
  price: TokenPrice | null;
}

/** The text model reads no pictures and no vision model is set: said before anything is sent. */
export class VisionUnavailableError extends ProviderUnavailableError {
  constructor(message: string) {
    super('compat', message);
    this.name = 'VisionUnavailableError';
  }
}

const blank = (env: NodeJS.ProcessEnv, name: string): boolean => (env[name] ?? '').trim() === '';

/** Both prices or neither; each a number of zero or more. */
function readPrice(env: NodeJS.ProcessEnv): TokenPrice | null {
  const inName = COMPAT_ENV.priceInput;
  const outName = COMPAT_ENV.priceOutput;
  if (blank(env, inName) && blank(env, outName)) return null;
  if (blank(env, inName) || blank(env, outName)) {
    const [missing, present] = blank(env, inName) ? [inName, outName] : [outName, inName];
    throw new ProviderUnavailableError(
      'compat',
      `${missing} is not set, but ${present} is. Set both (0 and 0 declares a free tier) or neither (every cost is then "unknown").`,
    );
  }
  const read = (name: string): number => {
    const n = Number((env[name] ?? '').trim());
    if (!Number.isFinite(n) || n < 0) {
      throw new ProviderUnavailableError('compat', `${name} is not a number of US dollars per million tokens (0 or more).`);
    }
    return n;
  };
  return { input: read(inName), output: read(outName) };
}

/**
 * The adapter's configuration, or a LOUD error naming what is missing — by
 * name, never by value.
 */
export function readCompatConfig(env: NodeJS.ProcessEnv = process.env): CompatConfig {
  const missing = [COMPAT_ENV.baseUrl, COMPAT_ENV.model, COMPAT_ENV.key].filter((n) => blank(env, n));
  if (missing.length > 0) {
    throw new ProviderUnavailableError(
      'compat',
      `LLM_PROVIDER=compat needs ${missing.join(', ')}, which ${missing.length === 1 ? 'is' : 'are'} not set.\n`
        + '  LLM_BASE_URL is the service\'s OpenAI-compatible address (for example https://api.groq.com/openai/v1),\n'
        + '  LLM_MODEL its model id, and LLM_API_KEY its key. .env.example lists each, with a free-testing block.',
    );
  }
  const rawBase = (env[COMPAT_ENV.baseUrl] ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch {
    throw new ProviderUnavailableError('compat', `${COMPAT_ENV.baseUrl} is not an http(s) address.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ProviderUnavailableError('compat', `${COMPAT_ENV.baseUrl} is not an http(s) address.`);
  }
  const vision = (env[COMPAT_ENV.visionModel] ?? '').trim();
  return {
    baseUrl: rawBase.replace(/\/+$/, ''),
    model: (env[COMPAT_ENV.model] ?? '').trim(),
    visionModel: vision === '' ? null : vision,
    key: (env[COMPAT_ENV.key] ?? '').trim(),
    price: readPrice(env),
  };
}

/**
 * What the settings and health screens may show: names, the model ids and the
 * service's host. Never the key, never the whole address (it could carry a
 * query string somebody put a secret in).
 */
export interface CompatSummary {
  configured: boolean;
  /** The variables that are not set, by name. */
  missing: string[];
  model: string | null;
  visionModel: string | null;
  host: string | null;
  /** True when a price is set; false means every cost is "unknown". */
  priced: boolean;
}

export function compatSummary(env: NodeJS.ProcessEnv = process.env): CompatSummary {
  const missing = [COMPAT_ENV.baseUrl, COMPAT_ENV.model, COMPAT_ENV.key].filter((n) => blank(env, n));
  let host: string | null = null;
  try { host = blank(env, COMPAT_ENV.baseUrl) ? null : new URL((env[COMPAT_ENV.baseUrl] ?? '').trim()).host; } catch { host = null; }
  const model = (env[COMPAT_ENV.model] ?? '').trim();
  const vision = (env[COMPAT_ENV.visionModel] ?? '').trim();
  return {
    configured: missing.length === 0 && host !== null,
    missing,
    model: model === '' ? null : model,
    visionModel: vision === '' ? null : vision,
    host,
    priced: !blank(env, COMPAT_ENV.priceInput) && !blank(env, COMPAT_ENV.priceOutput),
  };
}

/** USD for one call, or NULL when no price is set. Never a zero standing in for "unknown". */
export function compatCostUsd(price: TokenPrice | null, inputTokens: number, outputTokens: number): number | null {
  if (price === null) return null;
  return (inputTokens / 1e6) * price.input + (outputTokens / 1e6) * price.output;
}

/* ── the wire ────────────────────────────────────────────────────────────── */

type Sent =
  | { kind: 'answered'; status: number; text: string }
  | { kind: 'failed'; providerError: string; limit?: ServiceLimit };

/**
 * HOW LONG A CALL WAITS FOR THE SERVICE'S MINUTE TO COME ROUND.
 *
 * A person waiting on an answer is given ONE short wait, up to 30 seconds: the
 * services this adapter exists for (a free plan, 8,000 tokens a minute measured
 * on 22 Dec) say "try again in 25s" or "in 52s". Half a minute is waited out
 * for them — the answer then comes, inside a proxy's minute — and anything
 * longer is said at once, since holding a page for a minute to then perhaps be
 * refused again is worse than saying so. A run over a whole script waits
 * as long as the service asks, a few times: it is already a long job, and a
 * refusal there costs nothing (a 429 used no request, measured).
 */
export interface Patience {
  /** How many times the service's minute may be waited out. */
  waits: number;
  /** The longest one wait may be: a "try again in" past this is said at once. */
  maxWaitSeconds: number;
  /** All the waiting together, at most. */
  totalWaitSeconds: number;
}
export const INTERACTIVE_PATIENCE: Patience = { waits: 3, maxWaitSeconds: 30, totalWaitSeconds: 30 };
export const BATCH_PATIENCE: Patience = { waits: 8, maxWaitSeconds: 90, totalWaitSeconds: 8 * 90 };

/** The shortest wait after a 429, whatever the service says: a "0s" retry still backs off. */
const BACKOFF_FLOOR_MS = 1_000;

/** Both prices declared 0: the plan is a free one, and the words for a limit may say so. */
const declaredFree = (config: CompatConfig): boolean => config.price !== null && config.price.input === 0 && config.price.output === 0;

/**
 * POST one chat completion. A 5xx backs off on the shared ladder; a 413 or 429
 * is read for WHICH limit it is (service-limits.ts):
 *
 *   too large      returned at once: the same request is refused however long anybody waits
 *   per day        returned at once, and remembered for this model until the time the
 *                  service gave, so the rest of a run is not sent to be refused one by one
 *   per minute     waited out within the caller's {@link Patience}, then returned
 *
 * A throttle is a PROVIDER failure and never reaches a schema check: a
 * throttled call has no answer, and counting it as a bad one is how 49 rate
 * limits once rendered as "schema validity 0.125" (pacing.ts).
 *
 * The caller's {@link Patience} caps the total waited, for a 5xx as for a
 * 429. A wait that would pass it is not taken: the call gives up at once, so
 * a person is told when to try again instead of watching a reply that never
 * comes. The last attempt is never followed by a wait: nothing is asked
 * after it. A 5xx that gives up is a service error, never called a limit.
 */
async function send(
  config: CompatConfig, body: Record<string, unknown>, signal: AbortSignal | undefined, patience: Patience,
): Promise<Sent> {
  const model = typeof body['model'] === 'string' ? body['model'] : config.model;
  const free = declaredFree(config);
  let waits = 0;
  let waitedMs = 0;
  for (let serverErrors = 0; ;) {
    const standing = standingDailyLimit(model, free);
    if (standing !== null) return { kind: 'failed', providerError: serviceLimitMessage(standing), limit: standing };
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.key}` },
        body: JSON.stringify(body),
        ...(signal === undefined ? {} : { signal }),
      });
    } catch (error) {
      return {
        kind: 'failed',
        providerError: redactSecrets(`network: ${error instanceof Error ? error.message : String(error)}`, [config.key]),
      };
    }
    observeAllowance(model, response.headers);
    if (response.status === 413 || response.status === 429) {
      const text = await response.text().catch(() => '');
      const retryAfter = response.headers.get('retry-after');
      const limit = classifyServiceLimit(response.status, text, retryAfter, free);
      if (limit === null) return { kind: 'answered', status: response.status, text };
      if (limit.kind === 'per_day') noteDailyLimit(model, limit.retryAfterSeconds);
      /*
       * The service's own "try again in", plus up to a second so a request
       * does not land in the very millisecond the minute turns — not the
       * shared ladder's +50% jitter, which turned a 25-second wait into 37
       * (measured 22 Dec: a person's request then waited past its patience
       * and was refused for a figure of 1 second). With no figure, the ladder.
       */
      const ms = limit.retryAfterSeconds === null
        ? backoffFor(waits, retryAfter)
        : Math.ceil(Math.max(limit.retryAfterSeconds * 1000, BACKOFF_FLOOR_MS) + Math.random() * 1000);
      const waitable = limit.kind === 'per_minute' && waits < patience.waits
        && (limit.retryAfterSeconds ?? 0) <= patience.maxWaitSeconds
        && waitedMs + ms <= patience.totalWaitSeconds * 1000 + 1000;
      if (!waitable) return { kind: 'failed', providerError: serviceLimitMessage(limit), limit };
      recordThrottle('compat');
      await sleep(ms);
      waitedMs += ms;
      waits += 1;
      continue;
    }
    if (response.status >= 500) {
      const text = await response.text().catch(() => '');
      const ms = backoffFor(serverErrors, response.headers.get('retry-after'));
      if (serverErrors >= 4 || waitedMs + ms > patience.totalWaitSeconds * 1000) {
        const attempts = serverErrors + 1;
        return {
          kind: 'failed',
          providerError: redactSecrets(
            `service error, gave up after ${attempts} attempt${attempts === 1 ? '' : 's'}: ${response.status}: ${text.slice(0, 400)}`, [config.key],
          ),
        };
      }
      await sleep(ms);
      waitedMs += ms;
      serverErrors += 1;
      continue;
    }
    return { kind: 'answered', status: response.status, text: await response.text().catch(() => '') };
  }
}

/**
 * HOW HARD A REASONING MODEL THINKS, for the one family measured to need it.
 *
 * `gpt-oss` counts its reasoning against `max_tokens`. Measured on 22 Dec on
 * the service's free plan: a mood/brief request at the default effort spent
 * its whole 887-token allowance reasoning, wrote no JSON, and was refused
 * (`json_validate_failed`) — every scene, every time. At `low` the same request
 * reasoned in 203 tokens and answered in 369. So `low`, unless
 * LLM_REASONING_EFFORT says `medium` or `high`. Any other model is sent no
 * such field: a model that does not take it would refuse the request.
 */
export function reasoningEffortFor(model: string, env: NodeJS.ProcessEnv = process.env): 'low' | 'medium' | 'high' | null {
  if (!/(?:^|\/)gpt-oss/i.test(model)) return null;
  const set = (env['LLM_REASONING_EFFORT'] ?? '').trim().toLowerCase();
  return set === 'medium' || set === 'high' ? set : 'low';
}

const withReasoning = (base: Record<string, unknown>, model: string): Record<string, unknown> => {
  const effort = reasoningEffortFor(model);
  return effort === null ? base : { ...base, reasoning_effort: effort };
};

/**
 * A 400 that refuses the structured-output request itself, rather than the
 * question. Only this earns the `json_object` retry: any other 400 is a real
 * error, and asking again in a looser mode would hide it.
 */
const STRUCTURED_REFUSED = /response_format|json_schema/i;

/** The schema, stated in words, for a service that only promises JSON. */
export function jsonObjectSystem(system: string, schema: Record<string, unknown>): string {
  return [
    system,
    '',
    'Answer with ONE JSON object and nothing else: no prose before or after it, and no markdown fences.',
    'The object must follow this JSON Schema exactly, with every required property present:',
    JSON.stringify(schema),
  ].join('\n');
}

const jsonSchemaFormat = (name: string, schema: Record<string, unknown>): Record<string, unknown> => ({
  type: 'json_schema',
  json_schema: { name, schema, strict: false },
});

/**
 * Ask in `json_schema` mode, and once in `json_object` mode if the service
 * refuses the first. The two bodies differ ONLY in the format and the system
 * prompt, so the fallback is the same question.
 */
async function askStructured(
  config: CompatConfig,
  base: Record<string, unknown>,
  system: string,
  user: unknown,
  schemaName: string,
  schema: Record<string, unknown>,
  signal: AbortSignal | undefined,
  patience: Patience = INTERACTIVE_PATIENCE,
): Promise<Sent> {
  const first = await send(config, {
    ...base,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    response_format: jsonSchemaFormat(schemaName, schema),
  }, signal, patience);
  if (first.kind === 'failed' || first.status !== 400 || !STRUCTURED_REFUSED.test(first.text)) return first;
  return send(config, {
    ...base,
    messages: [{ role: 'system', content: jsonObjectSystem(system, schema) }, { role: 'user', content: user }],
    response_format: { type: 'json_object' },
  }, signal, patience);
}

interface ChatPayload {
  model?: string;
  choices?: { message?: { content?: unknown; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string } | string;
}

/** The message text: a string, or the text parts of a list some services send. */
function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (p !== null && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : ''))
      .join('');
  }
  return '';
}

/**
 * Parse the answer. A ```json fence around the object is removed — that is
 * layout, not content — and nothing else is forgiven.
 */
function parseAnswer(text: string): { ok: true; json: unknown } | { ok: false } {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/i.exec(trimmed);
  try {
    return { ok: true, json: JSON.parse(fenced?.[1] ?? trimmed) };
  } catch {
    return { ok: false };
  }
}

/** The user message: words alone, or each picture after its label and the words last. */
function userContent(user: string, images: readonly InputImage[]): unknown {
  if (images.length === 0) return user;
  return [
    ...images.flatMap((img) => [
      { type: 'text', text: `Picture ${img.label}:` },
      { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.base64}` } },
    ]),
    { type: 'text', text: user },
  ];
}

/* ── one structured call ─────────────────────────────────────────────────── */

/**
 * ONE STRUCTURED CALL on the compatible service: the counterpart of
 * `completeJsonAnthropic`, returning the same shape with `provider: 'compat'`
 * and the model id the RESPONSE names (falling back to the one sent), so a
 * label built from it says what actually answered.
 *
 * Provider failures, refusals, cut-offs, unreadable JSON and schema misses all
 * come back as `providerError`, with whatever was billed. Throws only
 * `ProviderUnavailableError` (configuration) and {@link VisionUnavailableError}.
 */
export async function completeJsonCompat(input: {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  images?: readonly InputImage[];
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  /** How long, in all, to wait on the service before giving up (see `send`). Unset: {@link INTERACTIVE_PATIENCE}. */
  patience?: Patience;
}): Promise<StructuredCallResult> {
  const config = readCompatConfig(input.env ?? process.env);
  const images = input.images ?? [];
  let model = config.model;
  if (images.length > 0) {
    if (config.visionModel === null) {
      throw new VisionUnavailableError(
        `${COMPAT_ENV.visionModel} is not set, so no model here reads pictures: ${config.model} is sent words only. `
          + `Set ${COMPAT_ENV.visionModel} to a model of the same service that reads images.`,
      );
    }
    model = config.visionModel;
  }
  const failed = (providerError: string): StructuredCallResult => ({
    json: null, inputTokens: 0, outputTokens: 0, costUsd: null, model, provider: 'compat', providerError,
  });

  const sent = await askStructured(
    config,
    withReasoning({ model, max_tokens: input.maxOutputTokens, temperature: 0 }, model),
    input.system,
    userContent(input.user, images),
    input.schemaName,
    input.schema,
    input.signal,
    input.patience ?? INTERACTIVE_PATIENCE,
  );
  // A refusal for a limit was not billed: its cost is a known 0, not unknown.
  if (sent.kind === 'failed') return { ...failed(sent.providerError), ...(sent.limit === undefined ? {} : { limit: sent.limit, costUsd: 0 }) };
  // A 413 never reaches here: `send` reads it as a `too_large` limit (service-limits.ts).
  if (sent.status < 200 || sent.status >= 300) {
    return failed(redactSecrets(`${sent.status}: ${sent.text.slice(0, 400)}`, [config.key]));
  }
  let payload: ChatPayload;
  try {
    payload = JSON.parse(sent.text) as ChatPayload;
  } catch {
    return failed('response was not JSON');
  }
  const inputTokens = payload.usage?.prompt_tokens ?? 0;
  const outputTokens = payload.usage?.completion_tokens ?? 0;
  const billed = {
    inputTokens,
    outputTokens,
    costUsd: compatCostUsd(config.price, inputTokens, outputTokens),
    model: typeof payload.model === 'string' && payload.model.trim() !== '' ? payload.model.trim() : model,
    provider: 'compat' as const,
  };
  if (payload.error !== undefined) {
    const said = typeof payload.error === 'string' ? payload.error : payload.error.message ?? 'unknown';
    return { json: null, ...billed, providerError: redactSecrets(`api error: ${said.slice(0, 300)}`, [config.key]) };
  }
  const choice = payload.choices?.[0];
  if (choice?.message?.refusal != null && choice.message.refusal !== '') return { json: null, ...billed, providerError: 'refusal' };
  if (choice?.finish_reason === 'length') return { json: null, ...billed, providerError: 'max_tokens' };
  const answer = parseAnswer(contentText(choice?.message?.content));
  if (!answer.ok) return { json: null, ...billed, providerError: 'the answer was not JSON' };
  const problems = checkJsonSchema(answer.json, input.schema);
  if (problems.length > 0) {
    return {
      json: null,
      ...billed,
      providerError: `the answer does not follow the ${input.schemaName} schema: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (and ${problems.length - 5} more)` : ''}`,
    };
  }
  return { json: answer.json, ...billed };
}

/* ── the breakdown (Scene Studio's moods and briefs) ─────────────────────── */

/**
 * What one scene's mood-and-brief request comes to, estimated high: the
 * prompt, the schema, the scene and the output it reserves. The adapter sends
 * a scene only when this fits the request budget, and the estimate a person
 * is shown before a run counts with the same function, so the two cannot
 * disagree about which scenes are too long.
 */
export function sceneRequestTokens(input: EvalSceneInput, promptVersion: string): number {
  return estimateRequestTokens(
    systemPrompt(promptVersion as PromptVersion), JSON.stringify(openAiStrictJsonSchema(false)), renderBatch([{ ref: 's0', input }], false),
  ) + REQUEST_FRAME_TOKENS + maxOutputTokens(1);
}

export const compatProvider: LlmProvider = {
  name: 'compat',

  /**
   * `LLM_MODEL`, or the caller's explicit model. Unset is a HARD ERROR, as an
   * unknown OpenAI id is: an empty model name would reach the service and fail
   * there, after the run had been reported as started.
   */
  modelFor(options): string {
    if (options.model !== undefined) return options.model;
    const model = (process.env[COMPAT_ENV.model] ?? '').trim();
    if (model === '') {
      throw new ProviderUnavailableError('compat', `LLM_PROVIDER=compat needs ${COMPAT_ENV.model}, which is not set.`);
    }
    return model;
  },

  async extract(scenes, options) {
    const config = readCompatConfig();
    const model = options.model ?? config.model;

    /**
     * ONE TIER, like the OpenAI adapter: a repair goes to the same model, and
     * `runBatched` records `escalated: false`, which is true.
     *
     * The model reported back is the one SENT, not the id the response echoes:
     * some services answer with a longer or aliased id, and `runBatched` reads a
     * different id as an escalation that never happened. The structured calls
     * report the echoed id, because there it labels what a person reads.
     */
    const call = async (
      tagged: { ref: string; input: EvalSceneInput }[],
      batched: boolean,
      context: { tier: CallTier; violations: readonly string[] },
    ): Promise<RawCall> => {
      const user = context.violations.length > 0 && tagged[0] !== undefined
        ? renderRepair(tagged[0].input, context.violations)
        : renderBatch(tagged, batched);
      const budgeted = maxOutputTokens(tagged.length);
      const system = systemPrompt(options.promptVersion as PromptVersion);
      const schema = openAiStrictJsonSchema(batched) as unknown as Record<string, unknown>;
      /*
       * A SCENE TOO LONG FOR ONE REQUEST IS NOT SENT, AND IS COUNTED.
       *
       * Under a request budget (a free plan, service-limits.ts) a scene whose
       * text alone fills it would be refused by the service — or, near the
       * line, read and then leave no minute for the next. Cutting the scene to
       * fit was not done: a mood and a brief written from the first half of a
       * scene read as the scene's, and are not. So it comes back as a
       * `too_large` limit, unsent and unbilled, and the run counts it.
       */
      const budget = requestTokenBudgetFor('compat');
      const wanted = estimateRequestTokens(system, JSON.stringify(schema), user) + REQUEST_FRAME_TOKENS + budgeted;
      if (budget !== null && wanted > budget) {
        const limit: ServiceLimit = {
          kind: 'too_large', retryAfterSeconds: null, limitTokens: budget, requestedTokens: wanted, notSent: true, free: declaredFree(config),
        };
        return { json: null, payload: null, inputTokens: 0, outputTokens: 0, model, providerError: serviceLimitMessage(limit), limit };
      }
      /*
       * ONE AT A TIME. `runBatched` starts every scene at once, and `pace`
       * alone spaced nothing: callers arriving together all read the same
       * last-request time and all went. On a plan of 8,000 tokens a minute a
       * script's scenes then hit the service together, and all but two or
       * three came back throttled. The slot makes them queue; the service's
       * own "try again in" (BATCH_PATIENCE) sets the pace from there.
       */
      await acquire('compat');
      let sent: Sent;
      try {
        await pace('compat');
        sent = await askStructured(
          config,
          withReasoning({ model, max_tokens: budgeted, temperature: 0 }, model),
          system,
          user,
          'costume_breakdown',
          schema,
          options.signal,
          BATCH_PATIENCE,
        );
      } finally {
        release('compat');
      }
      if (sent.kind === 'failed') {
        return {
          json: null, payload: null, inputTokens: 0, outputTokens: 0, model, providerError: sent.providerError,
          ...(sent.limit === undefined ? {} : { limit: sent.limit }),
        };
      }
      if (sent.status < 200 || sent.status >= 300) {
        return {
          json: null, payload: null, inputTokens: 0, outputTokens: 0, model,
          providerError: redactSecrets(`http ${sent.status}: ${sent.text.slice(0, 200)}`, [config.key]),
        };
      }
      let payload: ChatPayload;
      try {
        payload = JSON.parse(sent.text) as ChatPayload;
      } catch {
        return { json: null, payload: null, inputTokens: 0, outputTokens: 0, model, providerError: 'response was not JSON' };
      }
      const inputTokens = payload.usage?.prompt_tokens ?? 0;
      const outputTokens = payload.usage?.completion_tokens ?? 0;
      /*
       * FEEDS `--max-cost` AND THE SPEND LEDGER. With no price set the ledger's
       * running total cannot hold "unknown", so it adds 0 here — the same
       * limitation the Anthropic adapter records for an unpriced model — while
       * the run's own cost stays NULL through `priceOf` below.
       */
      recordUsage({
        inputTokens, outputTokens, cachedInputTokens: 0,
        usd: compatCostUsd(config.price, inputTokens, outputTokens) ?? 0,
      });
      observeBudget({ batchSize: tagged.length, budgeted, used: outputTokens });
      if (payload.error !== undefined) {
        const said = typeof payload.error === 'string' ? payload.error : payload.error.message ?? 'unknown';
        return { json: null, payload, inputTokens, outputTokens, model, providerError: redactSecrets(`api error: ${said.slice(0, 200)}`, [config.key]) };
      }
      const choice = payload.choices?.[0];
      if (choice?.message?.refusal != null && choice.message.refusal !== '') {
        return { json: null, payload, inputTokens, outputTokens, model, providerError: `model refused: ${String(choice.message.refusal).slice(0, 160)}` };
      }
      if (choice?.finish_reason === 'length') {
        return { json: null, payload, inputTokens, outputTokens, model, providerError: 'finish_reason length' };
      }
      const text = contentText(choice?.message?.content);
      const answer = parseAnswer(text);
      // An unreadable answer is the MODEL's, not the call's: it belongs in the
      // schema-validity column, where `runBatched` puts anything that fails
      // its own schema check.
      return { json: answer.ok ? answer.json : text, payload, inputTokens, outputTokens, model };
    };

    return runBatched('compat', scenes, options, call, {
      primary: model,
      priceOf: () => config.price,
    });
  },
};
