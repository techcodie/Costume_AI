import { type LlmProvider, type ProviderName } from '../provider.js';
import { anthropicProvider } from './anthropic.js';
import { openaiProvider, SUPPORTED_MODELS, type OpenAiModel } from './openai.js';
import { makeFakeProvider } from './fake.js';

export { anthropicProvider, openaiProvider, makeFakeProvider };
export { completeJson, costOf, PRICES, SUPPORTED_MODELS, type OpenAiModel } from './openai.js';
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
    case 'fake':
      return makeFakeProvider();
  }
}
