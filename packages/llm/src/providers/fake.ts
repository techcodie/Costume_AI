/**
 * The fake provider. NO NETWORK, NO KEY, DETERMINISTIC.
 *
 * Everything above the adapter layer is tested through this, which is the only
 * way the test suite stays runnable on a machine with no credentials and the
 * only way its results mean the same thing twice. A test that needs a key is a
 * test that gets skipped, and a skipped test is not a test.
 */
import type { EvalSceneInput } from '../eval-types.js';
import type { WireExtraction } from '../schema.js';
import { runBatched, type RawCall } from './batch-runner.js';
import type { ExtractOptions, LlmProvider } from '../provider.js';

export interface FakeOptions {
  /** Canned response per scene slug, or a function of the input. */
  respond?: (input: EvalSceneInput) => Partial<WireExtraction> | null;
  /** Simulated per-scene usage, so cost arithmetic is exercised. */
  tokensPerScene?: { input: number; output: number };
  costPerScene?: number;
  /** Force a provider-level failure, to exercise the accounting path. */
  providerError?: string;
  /** Drop this index from a batch, to exercise ref-integrity detection. */
  dropIndex?: number;
}

const EMPTY: WireExtraction = {
  present_characters: [],
  background_count: 0,
  setting_type: 'Unknown',
  weather: '',
  continuity_notes: [],
  costume_brief: 'No brief.',
  mood_tag: 'none',
  mood_label: '',
  mood_confidence: 0,
  // Empty, like every other field here. A fake that invented garments would
  // let the derivation downstream look like it worked.
  garments: [],
};

export function makeFakeProvider(options: FakeOptions = {}): LlmProvider {
  return {
    name: 'fake',
    modelFor: () => 'fake-1',
    // Goes through the SAME batch runner as the real adapters, so ref
    // integrity, per-scene repair and provider-failure accounting are all
    // exercised by tests that need no network.
    async extract(scenes: EvalSceneInput[], opts: ExtractOptions) {
      const per = options.tokensPerScene ?? { input: 0, output: 0 };
      const call = async (
        tagged: { ref: string; input: EvalSceneInput }[],
        batched: boolean,
      ): Promise<RawCall> => {
        if (options.providerError !== undefined) {
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0,
            providerError: options.providerError,
          };
        }
        const build = (t: { ref: string; input: EvalSceneInput }): Record<string, unknown> => {
          const canned = options.respond?.(t.input);
          return { ...EMPTY, ...(canned ?? {}), scene_ref: t.ref };
        };
        const json = batched
          ? { scenes: tagged.filter((_t, i) => !(options.dropIndex === i)).map(build) }
          : build(tagged[0] as { ref: string; input: EvalSceneInput });
        return {
          json,
          payload: json,
          inputTokens: per.input * tagged.length,
          outputTokens: per.output * tagged.length,
        };
      };
      // A KNOWN zero: the fake makes no network call, so it genuinely costs
      // nothing. Distinct from the null an unpriced model returns.
      const result = await runBatched('fake', scenes, opts, call, { input: 0, output: 0 });
      return { ...result, costUsd: (options.costPerScene ?? 0) * scenes.length };
    },
  };
}
