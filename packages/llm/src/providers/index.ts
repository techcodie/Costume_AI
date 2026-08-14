import { type LlmProvider, type ProviderName } from '../provider.js';
import { anthropicProvider } from './anthropic.js';
import { openaiProvider } from './openai.js';
import { makeFakeProvider } from './fake.js';

export { anthropicProvider, openaiProvider, makeFakeProvider };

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
