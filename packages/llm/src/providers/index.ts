import { ProviderUnavailableError, type LlmProvider, type ProviderName } from '../provider.js';
import { anthropicProvider } from './anthropic.js';
import { openrouterProvider } from './openrouter.js';
import { makeFakeProvider } from './fake.js';

export { anthropicProvider, openrouterProvider, makeFakeProvider };

/** The only place a provider name becomes a provider. */
export function getProvider(name: ProviderName): LlmProvider {
  switch (name) {
    case 'anthropic':
      return anthropicProvider;
    case 'openrouter':
      return openrouterProvider;
    case 'fake':
      return makeFakeProvider();
    default:
      throw new ProviderUnavailableError(name, `unknown provider "${String(name)}"`);
  }
}
