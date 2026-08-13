/**
 * What does the runner resolve to from CONFIG ALONE, with no CLI flags?
 *
 * Printed before every run because a stale config value once routed a whole
 * evaluation to a provider that had been DELETED FROM THE CODE — the result was
 * real, attributed to the wrong model, and nearly quoted as the replacement's
 * first number. Config is part of the surface, and a run that cannot say which
 * model it is about to use should not start.
 *
 * Provider-neutral on purpose: it asserts resolution is COMPLETE, not that any
 * particular provider is selected. Pinning a provider here would make it
 * another stale config value.
 *
 *   pnpm --filter @costume/llm exec tsx resolve-check.mts
 */
import path from 'node:path';
try { process.loadEnvFile(path.join(process.cwd(), '..', '..', '.env')); } catch { /* real env */ }
import { defaultProviderName, PRODUCTION_PROVIDER } from './src/provider.js';
import { getProvider } from './src/providers/index.js';
import { PROMPT_VERSION } from './src/prompt.js';
import { minInterval, pacingDerivation } from './src/pacing.js';

const name = defaultProviderName();
const provider = getProvider(name);
const model = provider.modelFor({ promptVersion: PROMPT_VERSION });
console.log('resolved provider :', name);
console.log('resolved model    :', model);
console.log('prompt default    :', PROMPT_VERSION);
console.log('pacing            :', minInterval(name), 'ms');
console.log('  derivation      :', pacingDerivation(name));
console.log('production        :', PRODUCTION_PROVIDER, '(UNEVALUATED — no key)');
// PROVIDER-NEUTRAL. It does not assert a particular provider — it asserts that
// config resolves to a COMPLETE one. A run that cannot say which model it is
// about to use should not start.
const problems: string[] = [];
if (model.trim() === '') problems.push('model did not resolve');
if (name === PRODUCTION_PROVIDER) {
  console.log('\nNOTE: config resolves to the PRODUCTION provider.');
}
if (problems.length > 0) {
  console.log(`\nRESOLUTION INCOMPLETE — ${problems.join('; ')} — STOP`);
  process.exitCode = 1;
} else {
  console.log(`\nRESOLUTION OK — ${name} / ${model}`);
  process.exitCode = 0;
}
