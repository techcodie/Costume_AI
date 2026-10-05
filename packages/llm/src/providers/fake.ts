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
import { runBatched, type CallTier, type RawCall } from './batch-runner.js';
import type { ExtractOptions, LlmProvider } from '../provider.js';

/** One call the fake made, recorded so a test can assert what actually ran. */
export interface FakeCall {
  /** The model id this call reported — the resolved one, not the requested. */
  model: string;
  tier: CallTier;
  /** Validation errors handed to this call. Empty on a first attempt. */
  violations: string[];
  refs: string[];
  batched: boolean;
}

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
  /** The model id a primary-tier call reports. Defaults to {@link FAKE_MODEL}. */
  model?: string;
  /**
   * The model id an ESCALATED call reports.
   *
   * Left undefined, this fake has one tier and never escalates — which is the
   * shape the OpenAI adapter has, and the case where a false escalation would
   * be most believable.
   */
  escalationModel?: string;
  /**
   * Return a payload that FAILS SCHEMA VALIDATION when this says so.
   *
   * A predicate on the tier rather than a flag, so one stub covers both cases
   * the design has to get right:
   *
   *   `() => t.tier === 'primary'`  — fails, then the escalation RECOVERS it
   *   `() => true`                  — fails twice, so the SCENE is marked and
   *                                   the script carries on
   *
   * The second is the one worth building a stub for. A real model that usually
   * succeeds cannot demonstrate it at all.
   */
  invalidWhen?: (context: { tier: CallTier }) => boolean;
  /** Called for every call made, in order. */
  onCall?: (call: FakeCall) => void;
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

/** The default model id a primary-tier fake call reports. */
export const FAKE_MODEL = 'fake-1';

/**
 * A payload of the right SHAPE and the wrong TYPE.
 *
 * `present_characters` is declared `string[]`, so a string there is a schema
 * violation Zod rejects with a readable message — which is the point, because
 * the escalation test asserts that message reaches the repair prompt.
 *
 * DELIBERATELY NOT a truncated or unparseable body. That would be a PROVIDER
 * failure and would take the provider-error road, which is a different path with
 * different accounting. This has to fail VALIDATION specifically.
 */
function invalidPayload(ref: string): Record<string, unknown> {
  return { ...EMPTY, scene_ref: ref, present_characters: 'not-an-array' };
}

export function makeFakeProvider(options: FakeOptions = {}): LlmProvider {
  const primaryModel = options.model ?? FAKE_MODEL;
  return {
    name: 'fake',
    modelFor: () => primaryModel,
    // Goes through the SAME batch runner as the real adapters, so ref
    // integrity, per-scene repair, escalation and provider-failure accounting
    // are all exercised by tests that need no network.
    async extract(scenes: EvalSceneInput[], opts: ExtractOptions) {
      const per = options.tokensPerScene ?? { input: 0, output: 0 };
      const call = async (
        tagged: { ref: string; input: EvalSceneInput }[],
        batched: boolean,
        context: { tier: CallTier; violations: readonly string[] },
      ): Promise<RawCall> => {
        /*
         * THE TIER MAPPING, AND WHY IT IS CONDITIONAL.
         *
         * With `escalationModel` set, this fake has two tiers and behaves like
         * the Anthropic adapter. Without it, both tiers resolve to the same
         * model — which is the OpenAI adapter's shape, and the case where
         * `runBatched` must report `escalated: false` rather than inventing an
         * escalation that did not happen.
         *
         * Both shapes need testing, so both are reachable from one stub.
         */
        const sent = context.tier === 'escalated' && options.escalationModel !== undefined
          ? options.escalationModel
          : primaryModel;
        options.onCall?.({
          model: sent,
          tier: context.tier,
          violations: [...context.violations],
          refs: tagged.map((t) => t.ref),
          batched,
        });
        if (options.providerError !== undefined) {
          return {
            json: null, payload: null, inputTokens: 0, outputTokens: 0, model: sent,
            providerError: options.providerError,
          };
        }
        const build = (t: { ref: string; input: EvalSceneInput }): Record<string, unknown> => {
          const canned = options.respond?.(t.input);
          return { ...EMPTY, ...(canned ?? {}), scene_ref: t.ref };
        };
        /*
         * FAIL VALIDATION ON COMMAND.
         *
         * A stub that fails when told is a better test of an escalation path
         * than a real model that usually succeeds: the path under test is the
         * one that only runs when something has gone wrong, so the only way to
         * see it run is to make something go wrong deliberately.
         */
        const invalid = options.invalidWhen?.({ tier: context.tier }) ?? false;
        const json = batched
          ? {
            scenes: tagged
              .filter((_t, i) => !(options.dropIndex === i))
              .map((t) => (invalid ? invalidPayload(t.ref) : build(t))),
          }
          : invalid
            ? invalidPayload((tagged[0] as { ref: string }).ref)
            : build(tagged[0] as { ref: string; input: EvalSceneInput });
        return {
          json,
          payload: json,
          inputTokens: per.input * tagged.length,
          outputTokens: per.output * tagged.length,
          model: sent,
        };
      };
      // A KNOWN zero: the fake makes no network call, so it genuinely costs
      // nothing. Distinct from the null an unpriced model returns — and the
      // lookup answers for the escalation model too, so an escalated fake run
      // still reports a known zero rather than an unknown.
      const result = await runBatched('fake', scenes, opts, call, {
        primary: primaryModel,
        priceOf: () => ({ input: 0, output: 0 }),
      });
      return { ...result, costUsd: (options.costPerScene ?? 0) * scenes.length };
    },
  };
}
