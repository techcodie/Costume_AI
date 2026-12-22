/**
 * ONE DISPATCH FOR THE STRUCTURED CALLS — the helper's replies (`ask.reply`),
 * research answers, and every part of Video Analysis.
 *
 * Those used to call `completeJsonAnthropic` by name, so LLM_PROVIDER could
 * switch the breakdown and not them. Now each goes through
 * {@link completeStructured}, which reads the SAME `defaultProviderName()` the
 * breakdown, the settings screen and the health checks read, so one variable
 * moves every AI feature at once and no screen can report one service while
 * another answers:
 *
 *   fake       the deterministic fake (the default outside production)
 *   compat     the OpenAI-compatible service (providers/compat.ts)
 *   anthropic  Anthropic, at the capability's own model and effort
 *   openai     ALSO Anthropic. The OpenAI adapter is the breakdown's test bench;
 *              these capabilities were built on Anthropic (D13) and have no
 *              OpenAI path, so LLM_PROVIDER=openai leaves them where they were.
 *
 * The capability's checks (capabilities.ts, video-analysis.ts) run on the
 * answer whichever service gave it — a citation outside the sources is
 * refused from Groq exactly as from Anthropic.
 */
import { defaultProviderName, type ProviderName } from './provider.js';
import type { Capability } from './capabilities.js';
import { completeJsonAnthropic } from './providers/anthropic.js';
import { COMPAT_ENV, completeJsonCompat, type Patience } from './providers/compat.js';
import { fakeCompleteJson } from './providers/fake-json.js';
import type { InputImage, StructuredCallResult, StructuredProvider } from './structured-types.js';
import { imagesPerRequestFor, requestTokenBudgetFor } from './service-limits.js';

export type { InputImage, StructuredCallResult, StructuredProvider };

/** Which service answers a structured call under this provider setting. */
export function structuredProviderFor(name: ProviderName): StructuredProvider {
  switch (name) {
    case 'fake':
      return 'fake';
    case 'compat':
      return 'compat';
    case 'anthropic':
    case 'openai':
      return 'anthropic';
  }
}

/**
 * The model a capability will be ASKED for, by name, for a screen that says
 * what is switched on. What actually answered is the result's `model`, which
 * is what a label on an answer is built from; this is only the intention.
 * Null when the compatible service has no model set.
 */
export function structuredModelFor(capability: Pick<Capability, 'model'>, env: NodeJS.ProcessEnv = process.env): string | null {
  switch (structuredProviderFor(defaultProviderName(env))) {
    case 'fake':
      return 'fake';
    case 'compat': {
      const model = (env[COMPAT_ENV.model] ?? '').trim();
      return model === '' ? null : model;
    }
    case 'anthropic':
      return capability.model;
  }
}

/**
 * The most one structured call may ask for under the active provider, in
 * tokens (input estimated high plus the output it reserves), or null for no
 * limit. Each capability sizes what it sends to this; see service-limits.ts.
 */
export function requestTokenBudget(env: NodeJS.ProcessEnv = process.env): number | null {
  return requestTokenBudgetFor(structuredProviderFor(defaultProviderName(env)), env);
}

/** The most pictures one structured call may carry under the active provider, or null for no limit; see service-limits.ts. */
export function imagesPerRequest(env: NodeJS.ProcessEnv = process.env): number | null {
  return imagesPerRequestFor(structuredProviderFor(defaultProviderName(env)), env);
}

export async function completeStructured(input: {
  capability: Pick<Capability, 'model' | 'effort' | 'maxOutputTokens' | 'schemaName' | 'patience'>;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  /** Pictures, each after its label. A service with no model that reads them throws VisionUnavailableError. */
  images?: readonly InputImage[];
  signal?: AbortSignal;
  /** How long the compatible service's per-minute limit may be waited out (compat.ts). Default: one short wait. */
  patience?: Patience;
}): Promise<StructuredCallResult> {
  const { capability } = input;
  const images = input.images ?? [];
  const extra = {
    ...(images.length === 0 ? {} : { images }),
    ...(input.signal === undefined ? {} : { signal: input.signal }),
  };
  switch (structuredProviderFor(defaultProviderName())) {
    case 'fake': {
      const fake = fakeCompleteJson({ schemaName: capability.schemaName, system: input.system, user: input.user });
      return { ...fake, model: 'fake', provider: 'fake' };
    }
    case 'compat':
      return completeJsonCompat({
        system: input.system, user: input.user, schemaName: capability.schemaName, schema: input.schema,
        maxOutputTokens: capability.maxOutputTokens, ...extra,
        // The call's own patience, else the capability's (Ask: ten seconds), else one short wait.
        ...((input.patience ?? capability.patience) === undefined ? {} : { patience: input.patience ?? capability.patience }),
      });
    case 'anthropic':
      return completeJsonAnthropic({
        model: capability.model, system: input.system, user: input.user, schemaName: capability.schemaName,
        schema: input.schema, maxOutputTokens: capability.maxOutputTokens, effort: capability.effort, ...extra,
      });
  }
}
