/**
 * TRY THE HEADING-HINT CALL ON ONE FILE, against the AI service in .env.
 *
 *   LLM_PROVIDER=anthropic pnpm exec tsx scripts/try-heading-hints.mts <file>
 *
 * THIS SPENDS MONEY (well under a cent) and sends some lines of the file to the
 * service. It writes nothing. It prints counts, the hinted words, cost and time:
 * never a line of the script, and never a key. It asks even where an upload
 * would not, and says which.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env: the environment as it is */ }

const file = process.argv[2];
if (file === undefined) {
  console.error('usage: pnpm exec tsx scripts/try-heading-hints.mts <file.pdf|file.txt|file.docx>');
  process.exit(1);
}

const { needsHeadingHints, tryHeadingHints } = await import('../apps/api/src/heading-hints.js');
const { parseSourceWithinCeiling } = await import('../apps/api/src/persist.js');
const { scriptSource } = await import('../apps/api/src/script-source.js');

const provider = process.env['LLM_PROVIDER'] ?? 'fake';
if (provider === 'fake') {
  console.error('LLM_PROVIDER is fake, so no model would run. Set it to openai or anthropic, or to compat with its own variables.');
  process.exit(1);
}

const source = scriptSource(new Uint8Array(await readFile(file)));
const parseStarted = performance.now();
const first = await parseSourceWithinCeiling(source, {});
console.log(`parser alone: ${first.scenes.length} scenes, confidence ${first.profile.confidence.toFixed(2)}, ${Math.round(performance.now() - parseStarted)} ms`);
console.log(`an upload ${needsHeadingHints(first) ? 'WOULD' : 'would NOT'} ask about this file`);
if (first.sourceFormat === 'fdx' || first.sourceFormat === 'fountain') process.exit(0);

const started = performance.now();
const { outcome, accepted } = await tryHeadingHints({
  source,
  first,
  recordUsage: async (u) => {
    console.log(`tokens: ${u.inputTokens ?? 'unknown'} in, ${u.outputTokens ?? 'unknown'} out; cost: ${u.costUsd === null ? 'unknown' : `$${u.costUsd.toFixed(6)}`}`);
  },
});
console.log(`service: ${provider}; outcome: ${outcome}; time: ${Math.round(performance.now() - started)} ms`);
if (accepted !== null) {
  console.log(`with hints: ${accepted.result.scenes.length} scenes`);
  console.log(JSON.stringify(accepted.hints, null, 2));
}
