import { type LlmProvider, type ProviderName } from '../provider.js';
import { anthropicProvider } from './anthropic.js';
import { openaiProvider, SUPPORTED_MODELS, type OpenAiModel } from './openai.js';
import { makeFakeProvider } from './fake.js';
import { compatProvider } from './compat.js';

export { anthropicProvider, openaiProvider, compatProvider, makeFakeProvider };
export {
  BATCH_PATIENCE, COMPAT_ENV, INTERACTIVE_PATIENCE, VisionUnavailableError, compatCostUsd, compatSummary, completeJsonCompat,
  readCompatConfig, reasoningEffortFor, sceneRequestTokens, type CompatConfig, type CompatSummary, type Patience,
} from './compat.js';
export { completeJson, completeJsonCostUsd, costOf, PRICES, SUPPORTED_MODELS, type OpenAiModel } from './openai.js';
export {
  setFakeJsonPlan, fakeJsonPlanInstalled, type FakeDraw, type FakeJsonPlan,
} from './fake-json.js';

/**
 * Is this model id one we hold a price for?
 *
 * The closed list is the point: an unrecognised id has no entry in PRICES, and
 * a projection for it must be NULL — unknown cost, never zero. The same rule
 * the ledger and --max-cost follow.
 */
export function isOpenAiModel(model: string): model is OpenAiModel {
  return (SUPPORTED_MODELS as readonly string[]).includes(model);
}

/**
 * The only place a provider name becomes a provider.
 *
 * NO `default:` CASE, DELIBERATELY. `ProviderName` is a closed union, so an
 * exhaustive switch makes adding a member a compile error here rather than a
 * runtime throw somewhere downstream. A `default` that threw would look like
 * defensive programming and would in fact be the thing that let a half-wired
 * provider reach a user.
 */
export function getProvider(name: ProviderName): LlmProvider {
  switch (name) {
    case 'anthropic':
      return anthropicProvider;
    case 'openai':
      return openaiProvider;
    case 'compat':
      return compatProvider;
    case 'fake':
      return makeFakeProvider();
  }
}
