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
import { COMPAT_ENV, completeJsonCompat } from './providers/compat.js';
import { fakeCompleteJson } from './providers/fake-json.js';
import type { InputImage, ServiceLimit, StructuredCallResult, StructuredProvider } from './structured-types.js';

export type { InputImage, ServiceLimit, StructuredCallResult, StructuredProvider };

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

export async function completeStructured(input: {
  capability: Pick<Capability, 'model' | 'effort' | 'maxOutputTokens' | 'schemaName' | 'patienceMs'>;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  /** Pictures, each after its label. A service with no model that reads them throws VisionUnavailableError. */
  images?: readonly InputImage[];
  signal?: AbortSignal;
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
        maxOutputTokens: capability.maxOutputTokens,
        ...(capability.patienceMs === undefined ? {} : { patienceMs: capability.patienceMs }), ...extra,
      });
    case 'anthropic':
      return completeJsonAnthropic({
        model: capability.model, system: input.system, user: input.user, schemaName: capability.schemaName,
        schema: input.schema, maxOutputTokens: capability.maxOutputTokens, effort: capability.effort, ...extra,
      });
  }
}
