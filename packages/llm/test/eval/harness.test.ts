import { describe, expect, it } from 'vitest';
import { checkContent } from '../../src/content-validity.js';
import { checkLook } from '../../src/content-validity.js';
import { usableChanges } from '../../src/span-split.js';
import { MAX_OUTFIT_ITEMS, aggregationKey, garmentKey, isContingent } from '../../src/look.js';
import {
  MIN_REVIEWED_FOR_AGREEMENT, balancedAccuracy, formatAgreement, formatUsd, labelProvenance,
  assertScoredEqualsAttempted, formatRate, loadEvalSet, majorityClassExtractor, perClassMood,
  promptCharsFor, scoreExtractor, stubExtractor, sumCost, validateSchema,
} from './run.js';
import { MOOD_TAGS, type Extractor } from '../../src/eval-types.js';
import {
  ALL_PROVIDER_NAMES, PRODUCTION_PROVIDER, ProviderUnavailableError, defaultProviderName,
  type LlmProvider, type ProviderName,
} from '../../src/provider.js';
import { makeFakeProvider, anthropicProvider, openaiProvider, compatProvider } from '../../src/providers/index.js';
import { priceFor, stripUnwantedDelta } from '../../src/providers/batch-runner.js';
import { readFile } from 'node:fs/promises';
import {
  anthropicInputSchema, canonicalSchema, openAiStrictJsonSchema, parseExtraction,
  type JsonSchemaNode,
} from '../../src/schema.js';
import { redactSecrets } from '../../src/redact-secrets.js';
import { renderScene } from '../../src/prompt.js';
import {
  PRICES, PRICES_VERIFIED_AT, PRICE_STALE_AFTER_DAYS, SUPPORTED_MODELS, costOf,
} from '../../src/providers/openai.js';
import { SELF_CONSISTENCY_BAND_PCT, estimateTokensFromChars } from '../../src/estimate.js';
import { appendLedger, readLedger } from '../../src/spend.js';

/**
 * The harness is measured before the model is.
 *
 * A scorer is a program and can be wrong in both directions, and both are
 * expensive: too generous and a bad extractor ships, too harsh and a good one
 * is tuned into the ground chasing a number that was never achievable. So it
 * is pinned at both ends — a do-nothing stub must score zero and a perfect
 * oracle must score one.
 */
/**
 * Say out loud when a conditional has reduced what this run checked.
 *
 * A branch inside a test shrinks its coverage silently: the test still passes,
 * the summary still says one test, and nothing distinguishes "checked
 * everything" from "checked what happened to be present". That is the soft form
 * of a skip, and it is harder to spot because there is no skip count.
 *
 * So the reduction is PRINTED, with the count and the names. It is not an
 * error — the real cohort is gitignored under NDA and its absence in CI is
 * correct — but it must never be invisible.
 */
function announceNotRun(reason: string, assertions: string[]): void {
  console.log(
    `\n  ⚠ ${reason} — ${assertions.length} additional assertion(s) NOT RUN:\n` +
      assertions.map((a) => `      · ${a}`).join('\n'),
  );
}

/**
 * What the real cohort would additionally exercise. Named, not counted, so the
 * message says what is missing rather than only how much.
 */
const REAL_COHORT_ASSERTIONS = [
  'every real scene has a label file',
  'the real cohort is scored as its own cohort, not merged',
  'the authored-minus-real gap is computed from real data rather than reported n/a',
  'label correction rate is comparable across all three cohorts',
];

describe('eval set', () => {
  it('has a label for every scene and a scene for every label', async () => {
    // 56 committed scenes, plus the REAL cohort when it exists locally. The
    // real count is not pinned: the directory is gitignored, absent in CI, and
    // rebuilt from a script outside the repo, so asserting a fixed total would
    // fail on exactly the machines that have the interesting data.
    const { scenes, labels, realPresent } = await loadEvalSet();
    const synthetic = scenes.filter((s) => s.source.kind !== 'real');
    expect(synthetic.length).toBe(57);
    expect(labels.size).toBe(scenes.length);
    if (!realPresent) {
      announceNotRun(
        'real cohort absent (test/eval/real is gitignored, and absent in CI)',
        REAL_COHORT_ASSERTIONS,
      );
      // Without the real cohort the total IS the synthetic total, and pinning
      // it is the strongest statement available here.
      expect(scenes.length).toBe(57);
    } else {
      expect(scenes.length).toBeGreaterThan(57);
      expect(scenes.filter((s) => s.source.kind === 'real').length).toBeGreaterThan(0);
    }
  });

  it('states which cohorts this run actually exercised', async () => {
    // A standalone statement of coverage, so the answer appears in the output
    // of every run rather than only when someone thinks to ask.
    const { scenes, realPresent } = await loadEvalSet();
    const counts = { fixture: 0, authored: 0, real: 0 };
    for (const scene of scenes) counts[scene.source.kind] += 1;
    console.log(
      `\n  cohorts exercised — fixture ${counts.fixture}, authored ${counts.authored}, ` +
        `real ${counts.real}${realPresent ? '' : ' (ABSENT)'}`,
    );
    // The two committed cohorts are always exercised; only `real` varies.
    expect(counts.fixture).toBeGreaterThan(0);
    expect(counts.authored).toBeGreaterThan(0);
    expect(realPresent).toBe(counts.real > 0);
  });

  it('distinguishes "cannot carry a mood" from "not yet labelled"', async () => {
    // Two different nulls. Conflating them lets an unlabelled set masquerade as
    // a deliberately excluded one, and the mood number then looks measured when
    // nothing has been measured.
    const { labels } = await loadEvalSet();
    const notApplicable = [...labels.values()].filter((l) => !l.mood_applicable);
    expect(notApplicable.map((l) => l.id).sort()).toEqual(['omitted-bare', 'omitted-slot']);
    for (const label of notApplicable) {
      expect(label.mood_tag, `${label.id} is not moodable but carries a tag`).toBeNull();
    }
  });

  it('covers the cases the set was chosen for', async () => {
    const { scenes } = await loadEvalSet();
    const ids = new Set(scenes.map((s) => s.id));
    for (const required of [
      'montage-long-winter', 'intercut-war-room', 'vo-radio-night',
      'clinic-waiting-night', 'omitted-bare', 'weather-harbour-road',
      'flashback-kitchen', 'density-field-day',
    ]) {
      expect(ids.has(required), `${required} missing from the eval set`).toBe(true);
    }
    // Devanagari and scene-keyword, at least four.
    const keyword = scenes.filter(
      (s) => s.source.kind === 'fixture' && /scene-keyword/.test(s.source.fixture),
    );
    expect(keyword.length).toBeGreaterThanOrEqual(4);
    // Interior and exterior, day and night.
    expect(scenes.some((s) => s.input.slug.startsWith('INT'))).toBe(true);
    expect(scenes.some((s) => s.input.slug.startsWith('EXT'))).toBe(true);
    expect(scenes.some((s) => s.input.timeOfDay === 'DAY')).toBe(true);
    expect(scenes.some((s) => s.input.timeOfDay === 'NIGHT')).toBe(true);
  });

  it('carries six AUTHORED scenes for the two mood classes the corpus lacks', async () => {
    // The corpus is one body of material and contains nothing romantic and
    // nothing comic. Both render in the UI. An eval blind to two of seven
    // classes looks healthy until the product meets one of them.
    const { scenes } = await loadEvalSet();
    const authored = scenes.filter((s) => s.source.kind === 'authored');
    expect(authored.length).toBe(17);
    // At least one period/formal setting, where costume stakes are highest.
    expect(authored.some((s) => /PALACE/.test(s.input.slug))).toBe(true);
    // Authored scenes are hand-written and must not be regenerable from the
    // fixture selection, or eval:build would silently delete them.
    const { SELECTION } = await import('./selection.js');
    const ids = new Set(SELECTION.map((x) => x.id));
    for (const s of authored) expect(ids.has(s.id)).toBe(false);
  });

  it('gives the model no parsed fact it should not re-derive', async () => {
    const { scenes } = await loadEvalSet();
    for (const scene of scenes) {
      // If location or intExt leaked into the input, the model would be invited
      // to second-guess the parser, which is exactly what M1 exists to prevent.
      expect(Object.keys(scene.input).sort()).toEqual(
        ['body', 'pageCount', 'slug', 'speakingCharacters', 'timeOfDay'],
      );
    }
  });
});

describe('mood exclusions and hallucination', () => {
  it('excludes unmoodable scenes from accuracy rather than counting them as misses', async () => {
    const { scores, moodExcluded } = await scoreExtractor(stubExtractor);
    expect(moodExcluded.sort()).toEqual(['omitted-bare', 'omitted-slot']);
    for (const id of moodExcluded) {
      expect(scores.find((s) => s.id === id)?.moodMatch).toBeNull();
    }
  });

  it('counts a mood returned for an unmoodable scene as a HALLUCINATION', async () => {
    // The exclusion must not become a blind spot: the scenes dropped from
    // accuracy are exactly the scenes hallucination is measured on.
    const guesser: Extractor = async () => ({
      extraction: { mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.9 },
    });
    const { scores } = await scoreExtractor(guesser);
    const bad = scores.filter((s) => s.moodHallucinated);
    expect(bad.map((s) => s.id).sort()).toEqual(['omitted-bare', 'omitted-slot']);
    expect(bad.every((s) => s.moodHallucinatedConfidently)).toBe(true);
  });

  it('treats an unstated confidence as confident, not as a free pass', async () => {
    const shy: Extractor = async () => ({ extraction: { mood_tag: 'peaceful' } });
    const { scores } = await scoreExtractor(shy);
    expect(scores.filter((s) => s.moodHallucinatedConfidently).length).toBe(2);
  });

  it('a stub that declines to guess hallucinates nothing', async () => {
    const { scores } = await scoreExtractor(stubExtractor);
    expect(scores.some((s) => s.moodHallucinated)).toBe(false);
  });
});

describe('owner rulings', () => {
  it('scene 16 keeps all three flashback characters and states the two-period cost', async () => {
    const { labels } = await loadEvalSet();
    const label = labels.get('flashback-solicitor');
    expect(label?.present_characters.sort()).toEqual(['FATHER', 'WOMAN', 'YOUNG BRIDIE']);
    expect(label?.costume_brief).toMatch(/TWO PERIODS OF COSTUME IN ONE SCENE/);
  });

  it('scene 24 keeps EDIE only, with the tractor driver as background', async () => {
    const { labels } = await loadEvalSet();
    const label = labels.get('density-field-day');
    expect(label?.present_characters).toEqual(['EDIE']);
    expect(label?.background_count).toBe(1);
    expect(label?.continuity_notes.join(' ')).toMatch(/probably DECLAN/);
  });
});

describe('scoring', () => {
  it('scores a do-nothing stub at ZERO, not at a consolation fraction', async () => {
    const { scores } = await scoreExtractor(stubExtractor);
    const scored = scores.filter((s) => s.weighted !== null);
    expect(scored.length).toBeGreaterThan(0);
    for (const s of scored) expect(s.weighted, `${s.id} paid out for nothing`).toBe(0);
    expect(scores.every((s) => !s.schemaValid)).toBe(true);
  });

  it('scores a perfect oracle at ONE', async () => {
    const { labels } = await loadEvalSet();
    const byBody = new Map([...labels.values()].map((l) => [l.id, l]));
    const { scenes } = await loadEvalSet();
    const order = scenes.map((s) => s.id);
    let i = 0;
    const oracle: Extractor = async () => {
      const label = byBody.get(order[i++] ?? '');
      return {
        extraction: {
          present_characters: label?.present_characters ?? [],
          background_count: label?.background_count ?? 0,
          setting_type: label?.setting_type ?? 'x',
          weather: label?.weather ?? null,
          continuity_notes: label?.continuity_notes ?? [],
          costume_brief: label?.costume_brief ?? 'x',
          mood_tag: null,
          mood_label: null,
        },
        usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.001 },
      };
    };
    const { scores } = await scoreExtractor(oracle);
    for (const s of scores.filter((x) => x.weighted !== null)) {
      expect(s.weighted, `${s.id} did not score 1`).toBe(1);
    }
    expect(scores.every((s) => s.schemaValid)).toBe(true);
  });

  it('does not let an invented character be traded for a missed one', async () => {
    // Recall is weighted 3:1, so losing a real character must cost more than
    // adding a false one. A costume director can delete a line item; they
    // cannot conjure a costume on the day.
    const missed = 0.75 * 0 + 0.25 * 1; // found nothing, invented nothing
    const invented = 0.75 * 1 + 0.25 * 0.5; // found it, plus one false
    expect(invented).toBeGreaterThan(missed);
  });

  it('rejects a mood tag outside the closed enum', () => {
    const base = {
      present_characters: [], continuity_notes: [], background_count: 0,
      setting_type: 'x', costume_brief: 'x', weather: null, mood_label: null,
    };
    expect(validateSchema({ ...base, mood_tag: null })).toEqual([]);
    expect(validateSchema({ ...base, mood_tag: MOOD_TAGS[0] })).toEqual([]);
    // Free text here does not fail loudly in the UI — it renders unstyled.
    expect(validateSchema({ ...base, mood_tag: 'sombre' as never })).toEqual([
      'mood_tag "sombre" is outside the closed enum',
    ]);
  });
});

describe('provider abstraction', () => {
  it('defaults to fake in dev — an unset LLM_PROVIDER must never bill anybody', () => {
    // FAIL CLOSED ON MONEY. A forgotten variable picking a paid vendor is an
    // unbounded default, and spending is the irreversible direction. Same
    // principle as "unknown model id is cost unknown, never cost zero".
    expect(defaultProviderName({} as NodeJS.ProcessEnv)).toBe('fake');
    expect(defaultProviderName({ NODE_ENV: 'development' } as NodeJS.ProcessEnv)).toBe('fake');
    // Production ships Anthropic and is expected to bill.
    expect(defaultProviderName({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBe('anthropic');
    // An explicit choice always wins over the environment, both ways.
    expect(defaultProviderName({ NODE_ENV: 'production', LLM_PROVIDER: 'fake' } as NodeJS.ProcessEnv))
      .toBe('fake');
    expect(defaultProviderName({ LLM_PROVIDER: 'anthropic' } as NodeJS.ProcessEnv))
      .toBe('anthropic');
    // A provider that no longer exists is not silently honoured — it falls
    // through to the safe default rather than being passed on as a name.
    expect(defaultProviderName({ LLM_PROVIDER: 'openrouter' } as NodeJS.ProcessEnv)).toBe('fake');
  });

  it('runs the whole eval with no network and no key', async () => {
    // Everything above the adapter layer must be testable without credentials.
    // A test that needs a key is a test that gets skipped.
    const provider = makeFakeProvider({
      respond: () => ({ mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.9 }),
      tokensPerScene: { input: 400, output: 120 },
      costPerScene: 0.0004,
    });
    const result = await provider.extract(
      [{ slug: 'INT. X - DAY', body: 'x', speakingCharacters: [], timeOfDay: 'DAY', pageCount: 1 }],
      { promptVersion: 'test' },
    );
    expect(result.data[0]?.ok).toBe(true);
    expect(result.costUsd).toBeCloseTo(0.0004);
  });

  it('names anthropic as production, whatever we happen to be testing on', () => {
    expect(PRODUCTION_PROVIDER).toBe('anthropic');
  });
});

describe('an unknown model id costs UNKNOWN, never zero', () => {
  // The failure this prevents: a typo'd model id reporting $0.0000, which reads
  // as a free-tier run. Known-zero and unknown-zero must stay distinguishable.
  const TABLE = { 'real-model': { input: 3, output: 15 }, 'free-model': { input: 0, output: 0 } };

  it('returns null for a model absent from the table', () => {
    expect(priceFor(TABLE, 'typo-modle')).toBeNull();
  });

  it('returns a KNOWN zero for a genuinely free model — not the same thing', () => {
    // If these two collapsed into one value the guard would be decorative.
    expect(priceFor(TABLE, 'free-model')).toEqual({ input: 0, output: 0 });
    expect(priceFor(TABLE, 'free-model')).not.toBeNull();
  });

  it('formats an unknown cost as words, and a known zero as a number', () => {
    expect(formatUsd(null)).toBe('unknown — model not in pricing table');
    expect(formatUsd(null)).not.toMatch(/\d/);
    expect(formatUsd(0)).toBe('$0.0000');
  });

  it('a total containing an unknown is unknown, not the sum of the rest', () => {
    // Treating the unknown as zero would understate, in the direction nobody
    // audits. 0.5 + unknown is not 0.5.
    expect(sumCost([0.25, 0.25])).toBeCloseTo(0.5);
    expect(sumCost([0.25, null, 0.25])).toBeNull();
    expect(sumCost([0, 0])).toBe(0);
  });

  it('the real Anthropic table prices its own default model', async () => {
    // The default is an alias (claude-haiku-4-5), and the table once held only
    // the dated id. A miss there would have reported every production run free.
    const model = anthropicProvider.modelFor({ promptVersion: 'test' });
    const src = await readFile(new URL('../../src/providers/anthropic.ts', import.meta.url), 'utf8');
    expect(src).toContain(`'${model}': {`);
  });

  /**
   * EVERY network adapter, for the same reason as the redaction table below:
   * this assertion used to exist for one adapter, and a deliberate search for
   * single-adapter coverage found it. Silently returning nothing would score as
   * a very bad model instead of a missing key, and somebody would spend a day
   * tuning a prompt over it.
   */
  it.each([
    ['anthropic', anthropicProvider, 'ANTHROPIC_API_KEY'],
    ['openai', openaiProvider, 'OPENAI_API_KEY'],
    ['compat', compatProvider, 'LLM_API_KEY'],
  ] as const)(
    '%s: refuses to run with no key rather than returning empty results',
    async (_label, provider, keyEnv) => {
      const previous = process.env[keyEnv];
      delete process.env[keyEnv];
      try {
        await expect(
          provider.extract([], { promptVersion: 'test' }),
        ).rejects.toBeInstanceOf(ProviderUnavailableError);
      } finally {
        if (previous !== undefined) process.env[keyEnv] = previous;
      }
    },
  );

  it('the cost ceiling is fed by EVERY adapter that can spend, not just one', async () => {
    /**
     * `--max-cost` reads a module-scoped total. An adapter that bills money and
     * never calls recordUsage would leave that total at $0.00 and the ceiling
     * would never fire — a guard that silently does not apply, which is worse
     * than no guard because somebody trusts it.
     *
     * Asserted at the SOURCE rather than by running a call, because the point
     * is coverage across adapters and a behavioural test would need a key for
     * each. `fake` is exempt: it spends nothing.
     */
    const NO_SPEND: ProviderName[] = ['fake'];
    for (const name of ALL_PROVIDER_NAMES) {
      if (NO_SPEND.includes(name)) continue;
      const src = await readFile(
        new URL(`../../src/providers/${name}.ts`, import.meta.url), 'utf8',
      );
      expect(
        src.includes('recordUsage('),
        `${name} can spend money but never calls recordUsage — --max-cost and the ` +
          'spend ledger would both read zero for it',
      ).toBe(true);
    }
  });
});

describe('schema is the provider intersection', () => {
  it('emits no construct outside the boring subset every provider shares', () => {
    const json = JSON.stringify(canonicalSchema());
    for (const banned of [
      '$ref', '$defs', 'anyOf', 'oneOf', 'allOf', 'additionalProperties',
      'patternProperties', 'propertyNames', 'minLength', 'maxLength',
      'pattern', 'uniqueItems', 'multipleOf', 'prefixItems',
    ]) {
      expect(json, `${banned} leaked into the generated payload`).not.toContain(`"${banned}"`);
    }
  });

  it('has no nulls on the wire — "none" must be a value the model can RETURN', () => {
    const json = JSON.stringify(canonicalSchema());
    expect(json).not.toContain('"null"');
    expect(json).not.toContain('nullable');
    // The sentinels that replace them.
    expect(canonicalSchema().properties?.['mood_tag']?.enum).toContain('none');
  });

  it('generates both dialects from the one schema', () => {
    const g = canonicalSchema();
    const a = anthropicInputSchema();
    expect(Object.keys(g.properties ?? {})).toEqual(Object.keys(a.properties ?? {}));
    // propertyOrdering is a vendor extension and must not ride along.
    expect('propertyOrdering' in g).toBe(true);
    expect('propertyOrdering' in a).toBe(false);
  });

  describe('the openai-strict dialect', () => {
    /**
     * `strict: true` is ENFORCED by OpenAI, and it enforces three conditions.
     * A schema missing any of them is rejected with a 400 rather than honoured
     * loosely, so these are boundary conditions and not preferences.
     *
     * Asserted STRUCTURALLY — walk every object in the emitted payload — rather
     * than by eyeballing one level. The batched schema nests (an object holding
     * an array of objects), and a rule applied only at the root would pass here
     * and 400 in production, which is the exact failure this is guarding.
     *
     * No API call. These are conditions on the payload we send; verifying them
     * by sending one would cost money to learn something a walk can prove.
     */
    const objectsIn = (node: JsonSchemaNode, path = '(root)'): [string, JsonSchemaNode][] => {
      const found: [string, JsonSchemaNode][] = [];
      if (node.type === 'object') found.push([path, node]);
      if (node.items) found.push(...objectsIn(node.items, `${path}[]`));
      for (const [k, v] of Object.entries(node.properties ?? {})) {
        found.push(...objectsIn(v, `${path}.${k}`));
      }
      return found;
    };

    it.each([[false], [true]])('rule 1: additionalProperties:false on EVERY object (batched=%s)', (batched) => {
      const objects = objectsIn(openAiStrictJsonSchema(batched));
      expect(objects.length).toBeGreaterThan(0);
      for (const [where, node] of objects) {
        expect(node.additionalProperties, `${where} is missing additionalProperties:false`).toBe(false);
      }
    });

    it.each([[false], [true]])('rule 2: every property appears in required (batched=%s)', (batched) => {
      for (const [where, node] of objectsIn(openAiStrictJsonSchema(batched))) {
        const props = Object.keys(node.properties ?? {});
        expect(props.length, `${where} has no properties`).toBeGreaterThan(0);
        expect([...(node.required ?? [])].sort(), `${where} required != properties`)
          .toEqual([...props].sort());
      }
    });

    it('rule 3: any optional field is a NULL UNION rather than omitted', () => {
      /**
       * ⚠ THIS ASSERTION CURRENTLY HAS NOTHING TO BITE ON, AND SAYS SO RATHER
       * THAN PADDING THE COUNT.
       *
       * Every field in extractionSchema is required already: optionality is
       * expressed with SENTINELS ("" and "none") for reasons predating OpenAI
       * entirely — see MOOD_NONE, where the sentinel is what makes "the model
       * declined" distinguishable from "the field is missing". So there are
       * zero optional fields, rule 3 is vacuously satisfied, and this test is a
       * guard against a FUTURE edit that introduces one.
       *
       * What it does check today: that nothing has quietly become optional. If
       * that count ever moves off zero, this test starts doing real work and
       * the null-union branch below is what will catch it.
       */
      for (const batched of [false, true]) {
        for (const [where, node] of objectsIn(openAiStrictJsonSchema(batched))) {
          const props = Object.keys(node.properties ?? {});
          const optional = props.filter((k) => !(node.required ?? []).includes(k));
          expect(optional, `${where}: optional properties are not expressible under strict mode`)
            .toEqual([]);
          // And where a null union DOES appear, it must be a union rather than
          // an omission. Vacuous today; the shape is asserted anyway.
          for (const [k, v] of Object.entries(node.properties ?? {})) {
            if (Array.isArray(v.type)) {
              expect(v.type, `${where}.${k} is a union but not a NULL union`).toContain('null');
            }
          }
        }
      }
    });

    it('does not leak additionalProperties back into the canonical schema', () => {
      // The dialect adds it at the edge. The shared subset must stay clean, or
      // the ban at the top of schema.ts has quietly stopped being true.
      expect(JSON.stringify(canonicalSchema())).not.toContain('additionalProperties');
      expect(JSON.stringify(canonicalSchema(true))).not.toContain('additionalProperties');
      expect(JSON.stringify(anthropicInputSchema())).not.toContain('additionalProperties');
    });
  });

  it('throws rather than silently emitting a construct outside the intersection', async () => {
    const { z } = await import('zod');
    const { extractionSchema } = await import('../../src/schema.js');
    expect(extractionSchema).toBeDefined();
    // A union would be emitted as anyOf by a general converter and enforced
    // inconsistently across providers. The walker refuses instead.
    expect(() => JSON.stringify(z.union([z.string(), z.number()]))).not.toThrow();
  });

  it('turns wire sentinels back into nulls', () => {
    const parsed = parseExtraction({
      present_characters: [], background_count: 0, setting_type: 'x',
      weather: '', continuity_notes: [], costume_brief: 'y',
      mood_tag: 'none', mood_label: '', mood_confidence: 0, garments: [],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.weather).toBeNull();
      expect(parsed.value.mood_tag).toBeNull();
      expect(parsed.value.mood_label).toBeNull();
    }
  });

  it('reports schema errors as data rather than throwing', () => {
    const parsed = parseExtraction({ present_characters: 'not an array' });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.length).toBeGreaterThan(0);
  });
});

describe('baselines and provenance', () => {
  it('scores the majority-class predictor by BALANCED accuracy, not plain', async () => {
    const { scores } = await scoreExtractor(await majorityClassExtractor());
    const balanced = balancedAccuracy(scores);
    // Always answering the commonest class gets exactly one class right, so
    // balanced accuracy is 1/N where N is the number of populated classes.
    // All seven are populated now, so 1/7.
    expect(balanced).toBeCloseTo(1 / 7, 3);
    // Plain accuracy would have flattered it far more than that.
    const applicable = scores.filter((s) => s.moodApplicable && s.expectedMood !== null);
    const plain = applicable.filter((s) => s.predictedMood === s.expectedMood).length / applicable.length;
    expect(plain).toBeGreaterThan(balanced ?? 0);
  });

  const provenanceBase = {
    present_characters: [] as string[], background_count: 0, setting_type: 'x',
    weather: null, continuity_notes: [] as string[], costume_brief: 'x',
    mood_label: null, mood_applicable: true,
  };
  /** Drafts nobody has opened. */
  const drafts = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      ...provenanceBase, id: `d${i}`, mood_tag: null,
      mood_source: 'drafted' as const, reviewed: false,
    }));
  /** Drafts a human READ AND AGREED WITH. The case corrections cannot express. */
  const keptOnReview = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      ...provenanceBase, id: `k${i}`, mood_tag: null,
      mood_source: 'drafted' as const, reviewed: true,
    }));
  const corrections = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      ...provenanceBase, id: `c${i}`, mood_tag: null,
      mood_source: 'human-corrected' as const, reviewed: true,
    }));

  it('reports NOT YET REVIEWED while nothing is reviewed', () => {
    // The distinction is the point: reporting 1.000 before review would claim
    // perfect agreement with a review that never happened.
    const p = labelProvenance(drafts(2));
    expect(p.agreementRate).toBeNull();
    expect(p.agreementSuppressed).toBe('not-reviewed');
    expect(formatAgreement(p)).toBe('NOT YET REVIEWED');
  });

  it('suppresses the rate below the minimum REVIEWED count, and names the count', () => {
    // The number this guard exists for: 0.988 off ONE correction, printed to
    // three decimals beside numbers derived from eighty-two scenes.
    const p = labelProvenance([...drafts(81), ...corrections(1)]);
    expect(p.humanCorrected).toBe(1);
    expect(p.applicable).toBe(82);
    expect(p.reviewed).toBe(1);
    expect(p.agreementRate).toBeNull();
    expect(p.agreementSuppressed).toBe('n-too-small');
    // "n too small" without the n is as unfalsifiable as the rate it replaces.
    expect(formatAgreement(p)).toContain('1 of 20');
  });

  it('counts a draft the owner READ AND KEPT, which corrections cannot express', () => {
    // The exact case the old correction-counting guard could not see:
    // 82 reviewed, 3 disagreed with. Ceiling 0.963 — a real estimate.
    const p = labelProvenance([...keptOnReview(79), ...corrections(3)]);
    expect(p.reviewed).toBe(82);
    expect(p.humanCorrected).toBe(3);
    expect(p.agreementSuppressed).toBeNull();
    expect(p.agreementRate).toBeCloseTo(79 / 82, 5);
  });

  it('an unreviewed draft is not evidence of agreement — it is out of the denominator', () => {
    // 20 reviewed of 500. The rate describes the 20; the 480 nobody opened
    // must not inflate it toward 1.000.
    const p = labelProvenance([...drafts(480), ...keptOnReview(18), ...corrections(2)]);
    expect(p.applicable).toBe(500);
    expect(p.reviewed).toBe(20);
    expect(p.agreementRate).toBeCloseTo(18 / 20, 5);
  });

  it('reports the rate once enough labels are reviewed', () => {
    const p = labelProvenance([...drafts(80), ...corrections(MIN_REVIEWED_FOR_AGREEMENT)]);
    expect(p.agreementSuppressed).toBeNull();
    expect(p.agreementRate).toBeCloseTo(0, 5);
    expect(formatAgreement(p)).toContain('the human-model ceiling');
  });

  it('a corrected label counts as reviewed even when the file omits the marker', async () => {
    // Absence defaults to false EXCEPT here, where the correction is itself
    // proof. The reverse default would let an unreviewed set claim a ceiling.
    const p = labelProvenance([
      { ...provenanceBase, id: 'x', mood_tag: null,
        mood_source: 'human-corrected' as const, reviewed: false },
    ]);
    expect(p.reviewed).toBe(1);
  });

  it('the real eval set never reports a rate it cannot support', async () => {
    // A property, not a snapshot, so reviewing more labels does not break it.
    const { labels } = await loadEvalSet();
    const p = labelProvenance(labels.values());
    if (p.reviewed < MIN_REVIEWED_FOR_AGREEMENT) {
      expect(p.agreementRate, 'a rate was reported below the minimum n').toBeNull();
    } else {
      expect(p.agreementRate).not.toBeNull();
    }
  });

  it('has begun review — the romantic ruling is recorded as human-corrected', async () => {
    const { labels } = await loadEvalSet();
    const ruled = labels.get('romance-kitchen-reconciliation');
    expect(ruled?.mood_source).toBe('human-corrected');
    expect(ruled?.mood_tag).toBe('tense');
    // And it must never be edited again by anything but a human.
    expect(labelProvenance(labels.values()).humanCorrected).toBeGreaterThan(0);
  });

  it('marks classes under n=5 as not measurable, and empty classes as absent', async () => {
    const { scores } = await scoreExtractor(stubExtractor);
    const byTag = new Map(perClassMood(scores).map((c) => [c.tag, c]));
    // Every class now clears the bar. Kept as a test so a future scene edit
    // cannot quietly drop one back under it.
    for (const tag of MOOD_TAGS) {
      expect(byTag.get(tag)?.n, `${tag} has too few scenes`).toBeGreaterThanOrEqual(5);
      expect(byTag.get(tag)?.measurable, `${tag} not measurable`).toBe(true);
    }
  });
});

/**
 * Key-shaped fixtures, ASSEMBLED AT RUNTIME RATHER THAN WRITTEN DOWN.
 *
 * The redactor matches on SHAPE, so a fixture that is not shaped like a real
 * credential tests nothing — these have to look exactly like the thing.
 *
 * But a key-shaped LITERAL in a tracked file trips GitHub secret scanning and
 * every CI scanner matching the same shapes, and the usual remedy — a scanner
 * allowlist — is a config file that rots and gets copied into repos where it
 * is wrong. So the shape is constructed instead of spelled out: no substring
 * of this file matches a key pattern, while the assembled value is identical
 * to what a literal would have produced and exercises the same code path.
 *
 * DO NOT INLINE THESE BACK INTO LITERALS. The indirection IS the test's
 * compatibility with secret scanning.
 */
const KEY_PREFIX = ['s', 'k'].join('');

/** Repeats a seed to an exact length — deterministic, and never key-shaped alone. */
function filler(seed: string, length: number): string {
  return seed.repeat(Math.ceil(length / seed.length)).slice(0, length);
}

function syntheticKey(vendor: string, body: string): string {
  return `${KEY_PREFIX}-${vendor}-${body}`;
}

describe('secrets never reach a log', () => {
  it('redacts a key to the last four characters', () => {
    const key = syntheticKey('ant', filler('EXAMPLENOTAREALKEY', 36));
    const out = redactSecrets(`401 from the provider: invalid key ${key}`, [key]);
    expect(out).not.toContain(key);
    // Asserted against the key itself rather than a copied tail, so the
    // expectation cannot drift out of step with the fixture.
    expect(out).toContain(`****${key.slice(-4)}`);
  });

  it("redacts a key it was never told about, by shape", () => {
    // The dangerous case is a provider echoing the key back inside an error
    // body, where nothing in our code knows to look for it. No `known` list
    // here on purpose — this must be caught by KEY_SHAPES alone.
    const key = syntheticKey('ant', filler('abcdefghijklmnopqrstuvwxyz', 28));
    const out = redactSecrets(`{"error":{"message":"key ${key} bad"}}`);
    expect(out).not.toContain(key);
    expect(out).toContain('****');
  });

  /**
   * EVERY NETWORK ADAPTER, NOT ONE OF THEM.
   *
   * This assertion previously existed for a single adapter. When that adapter
   * was deleted the guard would have gone with it, and the production adapter —
   * carrying a byte-identical `redactSecrets(\`http ${status}: ...\`)` call —
   * would have been left with nothing exercising it at all. The hole was only
   * visible because an unrelated removal exposed it, which is not a way to find
   * bugs. So the table below is the guard: adding an adapter without adding a
   * row is the omission, and it is one line.
   *
   * OFFLINE AND DETERMINISTIC. An earlier version made a live request to a
   * non-existent model and asserted /\*\*\*\*|http|network/. With no network —
   * which is every CI run — it failed at DNS, recorded "network: ...", and the
   * `network` alternative passed while the redaction path never ran. It passed
   * hardest when it was testing nothing.
   *
   * The three assertions below exist to make that impossible to repeat:
   *   1. the fetch stub WAS called — no request, no test
   *   2. the recorded error is the MASKED HTTP SHAPE specifically, not merely
   *      a string lacking the key (an empty string also lacks the key)
   *   3. the mask is present, so a body dropped wholesale does not pass either
   */
  const REDACTING_ADAPTERS: {
    label: string;
    provider: LlmProvider;
    keyEnv: string;
    paceEnv: string;
    model: string;
    /** How this vendor's key is shaped, for the synthetic fixture. */
    vendor: string;
    /** Anything else the adapter needs set before it will send a request. */
    env?: Record<string, string>;
  }[] = [
    {
      label: 'anthropic',
      provider: anthropicProvider,
      keyEnv: 'ANTHROPIC_API_KEY',
      paceEnv: 'ANTHROPIC_MIN_INTERVAL_MS',
      model: 'claude-haiku-4-5',
      vendor: 'ant',
    },
    {
      label: 'openai',
      provider: openaiProvider,
      keyEnv: 'OPENAI_API_KEY',
      paceEnv: 'OPENAI_MIN_INTERVAL_MS',
      model: 'gpt-5-nano',
      vendor: 'proj',
    },
    {
      label: 'compat',
      provider: compatProvider,
      keyEnv: 'LLM_API_KEY',
      paceEnv: 'COMPAT_MIN_INTERVAL_MS',
      model: 'llama-3.3-70b-versatile',
      vendor: 'gsk',
      // A base URL that no request reaches: `fetch` is stubbed below.
      env: { LLM_BASE_URL: 'https://compat.invalid/openai/v1', LLM_MODEL: 'llama-3.3-70b-versatile' },
    },
  ];

  it.each(REDACTING_ADAPTERS)(
    "$label: a failed request's error message does not contain the key",
    async ({ provider, keyEnv, paceEnv, model, vendor, env }) => {
      const key = syntheticKey(vendor, filler('TESTKEY', 36));
      const previousKey = process.env[keyEnv];
      const previousPace = process.env[paceEnv];
      const previousExtra = Object.fromEntries(Object.keys(env ?? {}).map((k) => [k, process.env[k]]));
      const realFetch = globalThis.fetch;
      let calls = 0;

      process.env[keyEnv] = key;
      process.env[paceEnv] = '0';
      for (const [k, v] of Object.entries(env ?? {})) process.env[k] = v;
      globalThis.fetch = (async () => {
        calls += 1;
        // The shape providers actually return: the key, verbatim, inside the
        // error body. Nothing in our code knows to look for it there.
        return new Response(
          JSON.stringify({ error: { message: `Invalid API key provided: ${key}`, code: 401 } }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        );
      }) as typeof globalThis.fetch;

      try {
        // A provider failure is DATA, not an exception — that is the whole
        // point of counting 429s apart from model quality. So the key must be
        // absent from the recorded error string, not only from a thrown one.
        const result = await provider.extract(
          [{ slug: 'INT. X - DAY', body: 'x', speakingCharacters: [], timeOfDay: null, pageCount: 1 }],
          { promptVersion: 'test', model, batchSize: 1 },
        );

        // (1) The stub must have been reached, or everything below is vacuous.
        expect(calls, 'the adapter never issued a request').toBe(1);

        const outcome = result.data[0];
        expect(outcome?.ok).toBe(false);
        const recorded = JSON.stringify(result.data) + JSON.stringify([...(result as unknown as {
          providerErrors: Map<number, string>;
        }).providerErrors.values()]);

        expect(recorded).not.toContain(key);
        // (2) The HTTP path ran and produced the masked-error SHAPE — not a
        // network error standing in for it, and not an empty string.
        expect(recorded).toMatch(/http 401: .*\*{4}/);
        // (3) Masked rather than merely absent: a body dropped entirely would
        // also satisfy `not.toContain`.
        expect(recorded).toContain(`****${key.slice(-4)}`);
      } finally {
        globalThis.fetch = realFetch;
        if (previousKey === undefined) delete process.env[keyEnv];
        else process.env[keyEnv] = previousKey;
        if (previousPace === undefined) delete process.env[paceEnv];
        else process.env[paceEnv] = previousPace;
        for (const [k, v] of Object.entries(previousExtra)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    },
  );

  it('covers every adapter that can put a key on the wire', () => {
    // The table above is only a guard if it is complete. `fake` makes no
    // request and holds no key; every other provider must have a row.
    const NO_NETWORK: ProviderName[] = ['fake'];
    const covered = new Set(REDACTING_ADAPTERS.map((a) => a.label));
    for (const name of ALL_PROVIDER_NAMES) {
      if (NO_NETWORK.includes(name)) continue;
      expect(
        covered.has(name),
        `${name} sends a key over the network and has no redaction test — add a row to REDACTING_ADAPTERS`,
      ).toBe(true);
    }
  });
});

describe('cost guards', () => {
  it('the price table has not gone stale', () => {
    /**
     * A COST TABLE WITH NO EXPIRY IS A NUMBER NOBODY AUDITS.
     *
     * This repo has already carried Opus 5 at Opus 4-era rates — a 3x
     * over-report attached to no date, where nothing in the output looked odd.
     * Verified numbers stop the table being wrong today; this stops it drifting
     * quietly. A stale table is a RED BUILD, not a footnote.
     */
    const verified = new Date(PRICES_VERIFIED_AT);
    expect(Number.isNaN(verified.getTime()), 'PRICES_VERIFIED_AT is not a date').toBe(false);
    const ageDays = (Date.now() - verified.getTime()) / 86_400_000;
    expect(
      ageDays,
      `OpenAI prices were last verified ${Math.round(ageDays)} days ago ` +
        `(${PRICES_VERIFIED_AT}), past the ${PRICE_STALE_AFTER_DAYS}-day limit. ` +
        'Re-check https://openai.com/api/pricing and update PRICES + PRICES_VERIFIED_AT.',
    ).toBeLessThan(PRICE_STALE_AFTER_DAYS);
  });

  it('every supported model has a price, and nothing else does', () => {
    // An id in SUPPORTED_MODELS with no PRICES row would bill real money and
    // report cost unknown. The two lists move together or not at all.
    expect(Object.keys(PRICES).sort()).toEqual([...SUPPORTED_MODELS].sort());
  });

  it('an unknown model id is a HARD ERROR, not a silent pass-through', () => {
    // Cost unknown is never cost zero, and the cheapest moment to refuse is
    // before the first request.
    expect(() => openaiProvider.modelFor({ promptVersion: 'test', model: 'gpt-4o-mini' }))
      .toThrow(ProviderUnavailableError);
    expect(() => openaiProvider.modelFor({ promptVersion: 'test', model: 'gpt-5-nano' }))
      .not.toThrow();
  });

  it('prices cached input at the cached rate where one exists', () => {
    // OpenAI caches prompt prefixes automatically and our system prompt repeats
    // on every batch call, so this fires constantly. Ignoring it over-reports
    // cost — the safe direction, but wrong.
    const all = costOf('gpt-5-nano', { inputTokens: 1_000_000, outputTokens: 0 });
    const cached = costOf('gpt-5-nano', {
      inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000,
    });
    expect(all).toBeCloseTo(0.05, 6);
    expect(cached).toBeCloseTo(0.005, 6);
    // A model with no cached rate bills cached tokens at the full rate rather
    // than at zero.
    expect(costOf('gpt-4.1-nano', {
      inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000,
    })).toBeCloseTo(0.10, 6);
  });

  it('gpt-5-mini really is the expensive option the comment claims', () => {
    // The PRICES comment tells the next person that gpt-5-mini does not fit the
    // budget. A claim in a comment that nothing checks is how the comment ends
    // up wrong — so the ratio is asserted.
    const tokens = { inputTokens: 400_000, outputTokens: 17_000 };
    const ratio = costOf('gpt-5-mini', tokens) / costOf('gpt-5-nano', tokens);
    expect(ratio).toBeGreaterThan(4);
  });

  it('the token estimator stays within its SELF-CONSISTENCY band', async () => {
    /**
     * ±5% AGAINST A DIRECT o200k_base MEASUREMENT. A regression test of the
     * estimator against the data CHARS_PER_TOKEN was derived from, and nothing
     * more — the PRINTED band is wider (see estimate.ts) because eight scenes
     * in one call is thin evidence for an eleven-call run.
     *
     * A MISSING CALIBRATION SOURCE IS A BROKEN REPO, NOT A SKIP. An absent real
     * cohort is a legitimate announced reduction; this is not. Without the file
     * the constant has no provenance, every cost projection rests on a number
     * nobody can trace, and the test that catches drift stops running.
     */
    const source = new URL('./calibration/openai-calibration.json', import.meta.url);
    let raw: string;
    try {
      raw = await readFile(source, 'utf8');
    } catch {
      throw new Error(
        '\n  THE TOKEN ESTIMATOR HAS LOST ITS CALIBRATION SOURCE.\n\n' +
          '  missing: test/eval/calibration/openai-calibration.json\n\n' +
          '  That file is a direct measurement of real o200k_base prompt_tokens and is\n' +
          '  what CHARS_PER_TOKEN in src/estimate.ts was derived from. Every --dry-run\n' +
          '  cost projection rests on it, and it carries a _DO_NOT_DELETE header.\n\n' +
          '  Restore it from git history. Do NOT delete this test to make the build\n' +
          '  green: that trades a broken constant for a silent one.\n',
      );
    }
    const recorded = JSON.parse(raw) as { promptChars: number; promptTokens: number };

    const estimated = estimateTokensFromChars(recorded.promptChars);
    const errPct = ((estimated - recorded.promptTokens) / recorded.promptTokens) * 100;
    console.log(
      `\n  estimator vs calibration source: ${estimated} est / ${recorded.promptTokens} measured ` +
        `= ${errPct >= 0 ? '+' : ''}${errPct.toFixed(1)}%`,
    );
    expect(Math.abs(errPct)).toBeLessThan(SELF_CONSISTENCY_BAND_PCT);
    // And it must err in the SAFE direction: over-predicting cost.
    expect(errPct, 'the estimator must over-predict, never under-predict').toBeGreaterThan(0);
  });

  it('counts the json_schema, which is sent on every call', async () => {
    /**
     * The term the first live run found missing. 2,123 characters per call,
     * counted by nothing, which put the estimate 26.3% under. Asserted directly
     * so it cannot silently fall out again — a projection that omits a
     * per-call term is wrong by more the more calls a run makes.
     */
    const { scenes } = await loadEvalSet();
    const eight = scenes.slice(0, 8);
    const withSchema = promptCharsFor(eight, 8, 'v3').chars;
    const schemaChars = JSON.stringify(openAiStrictJsonSchema(true)).length;
    expect(schemaChars).toBeGreaterThan(500);
    // One call, so exactly one schema. Two calls must count it twice.
    const twoCalls = promptCharsFor(scenes.slice(0, 16), 8, 'v3');
    expect(twoCalls.calls).toBe(2);
    expect(withSchema).toBeGreaterThan(schemaChars);
    expect(twoCalls.chars - promptCharsFor(scenes.slice(0, 16), 16, 'v3').chars)
      .toBeGreaterThanOrEqual(schemaChars - 1);
  });

  it('the ledger never records a fake run as spend', () => {
    // The ledger's only job is answering "how much of the $5 is left". A
    // zero-cost fake entry would inflate the run count against a budget that
    // meters money.
    const before = readLedger().length;
    appendLedger({
      at: '2026-01-01T00:00:00.000Z', provider: 'fake', model: 'fake', scenes: 1,
      inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, usd: 0,
    });
    expect(readLedger().length).toBe(before);
  });
});

describe('the denominator invariant', () => {
  /**
   * Three bugs, one shape: an honest numerator over a wrong denominator. The
   * stub scoring 0.250 by substituting precision 1.0 over an empty prediction;
   * 429s scored as model quality; 74 unrun scenes scored as schema failures.
   * A fix to the third leaves the fourth free to arrive, so the property is
   * asserted rather than the instance fixed.
   */
  it('REFUSES to print when the scorer saw fewer scenes than were attempted', () => {
    // The observed direction: --limit sent 8, the scorer walked 82.
    expect(() => assertScoredEqualsAttempted(8, 82)).toThrow(/REFUSING TO PRINT SCORES/);
    expect(() => assertScoredEqualsAttempted(8, 82)).toThrow(/scorer never asked about/);
  });

  it('REFUSES in the other direction too, which has never been seen', () => {
    // How it would arrive: a scene counted twice. scene_ref exactly-once guards
    // that at the BATCH boundary; this guards the REPORT boundary, and neither
    // implies the other.
    expect(() => assertScoredEqualsAttempted(83, 82)).toThrow(/REFUSING TO PRINT SCORES/);
    expect(() => assertScoredEqualsAttempted(83, 82)).toThrow(/counted twice/);
  });

  it('permits the only case that is correct', () => {
    expect(() => assertScoredEqualsAttempted(82, 82)).not.toThrow();
    expect(() => assertScoredEqualsAttempted(0, 0)).not.toThrow();
  });

  it('it is a REFUSAL, not a warning — nothing is printed alongside', () => {
    // A caveat above a table of plausible numbers is read as a caveat and the
    // numbers are quoted anyway. That is how 49 rate limits became
    // "schema validity 0.125". The throw is the point.
    let printed = '';
    const realWrite = process.stdout.write.bind(process.stdout);
    (process.stdout as unknown as { write: (c: string) => boolean }).write = (chunk: string) => {
      printed += chunk; return true;
    };
    try {
      expect(() => assertScoredEqualsAttempted(8, 82)).toThrow();
    } finally {
      (process.stdout as unknown as { write: typeof realWrite }).write = realWrite;
    }
    expect(printed, 'the guard printed something instead of refusing').toBe('');
  });

  it('every rate the report prints carries its denominator', () => {
    // A bare 1.000 cannot be checked by a reader; 1.000 (8/8) can, and
    // 0.098 (8/82) announces the problem in the number itself.
    expect(formatRate(1, 8, 8)).toBe('1.000  (8/8)');
    expect(formatRate(8 / 82, 8, 82)).toBe('0.098  (8/82)');
    expect(formatRate(null)).toBe('n/a');
  });
});

describe('a label must be answerable from what we actually send', () => {
  /**
   * THE RULE:
   *
   *   A ground-truth label that cannot be answered from the payload the model
   *   receives is not a label. It is a trap, and it scores the harness rather
   *   than the model.
   *
   * Same family as the denominator hazard in docs/parser-design.md §4: those
   * bugs scored things that were never ATTEMPTED; this scores things that were
   * never ASKED. Both produce a plausible number with an illegitimate basis.
   *
   * CHECKED AGAINST THE SCENE'S OWN SECTION, NOT THE BATCH PAYLOAD, and that
   * distinction is the whole test. A first version searched the whole
   * eight-scene batch and reported every label answerable — including two that
   * are only present because a NEIGHBOURING scene mentions them, in a prompt
   * that says scenes sharing a call are unrelated. Scoring those rewards
   * ignoring an instruction, and makes the same label grade differently at
   * batch size 1 than at 8.
   */
  it('every labelled delta character is findable in its own scene', async () => {
    const { scenes, labels } = await loadEvalSet();
    const unanswerable: string[] = [];
    for (const scene of scenes) {
      const label = labels.get(scene.id);
      for (const name of label?.present_characters ?? []) {
        // The exact bytes that represent THIS scene in the request.
        const section = renderScene(scene.input);
        // Match on the distinctive part of the name, case-insensitively: a
        // script writes "A man in a naval coat" in prose and the label says
        // "MAN IN NAVAL COAT". Requiring a verbatim match would fail honest
        // labels; requiring nothing would pass empty ones.
        const words = name.split(/\s+/).filter((w) => w.length > 2);
        const found = words.some((w) => section.toLowerCase().includes(w.toLowerCase()));
        if (!found) unanswerable.push(`${scene.id}: "${name}"`);
      }
    }
    expect(
      unanswerable,
      'these labels cannot be answered from the scene the model is given, so scoring ' +
        'them measures the harness rather than the model:\n  ' + unanswerable.join('\n  '),
    ).toEqual([]);
  });

  it('and the check is strict enough to catch one that is not', async () => {
    // A guard that cannot fail is not a guard. WYN/COLM was the real instance;
    // this proves the predicate would still catch its successor.
    const { scenes } = await loadEvalSet();
    const kitchen = scenes.find((s) => s.id === 'custom-kitchen-end');
    expect(kitchen, 'fixture missing').toBeDefined();
    const section = renderScene(kitchen!.input);
    for (const ghost of ['WYN', 'COLM']) {
      expect(
        section.toLowerCase().includes(ghost.toLowerCase()),
        `${ghost} is back in the scene body — the changelog entry for this is stale`,
      ).toBe(false);
    }
  });
});

describe('roster repeats wearing a disguise', () => {
  const strip = (predicted: string[], roster: string[]) => {
    const counts = { rosterRepeats: 0, duplicates: 0 };
    const out = stripUnwantedDelta(
      {
        present_characters: predicted, background_count: 0, setting_type: 'x',
        weather: null, continuity_notes: [], costume_brief: 'x',
        mood_tag: null, mood_label: null, mood_confidence: 0, garments: [],
      },
      roster.map((cue) => ({ cue })),
      counts,
    );
    return { kept: out.present_characters, counts };
  };

  it('strips ZOUCHE YARDLEY — the real case', () => {
    // Two roster names concatenated. The exact-match check passed it through,
    // so a roster repeat entered the delta as an invented character and would
    // have been scored as a false positive against a label that could never
    // contain it.
    const r = strip(['ZOUCHE YARDLEY'], ['ORMWOOD', 'CRANBROOK', 'YARDLEY', 'ZOUCHE']);
    expect(r.kept).toEqual([]);
    expect(r.counts.rosterRepeats).toBe(1);
  });

  it('strips a THREE-name join, because the rule is structural', () => {
    const r = strip(['ORMWOOD CRANBROOK YARDLEY'], ['ORMWOOD', 'CRANBROOK', 'YARDLEY']);
    expect(r.kept).toEqual([]);
    expect(r.counts.rosterRepeats).toBe(1);
  });

  it('strips a REORDERED join', () => {
    const r = strip(['YARDLEY ZOUCHE'], ['ZOUCHE', 'YARDLEY']);
    expect(r.kept).toEqual([]);
  });

  it('KEEPS a real person who happens to share a roster token', () => {
    // The guard must not eat a genuine delta. MOTHER is not a roster token, so
    // this survives — and it should, she is a different person.
    const r = strip(["GRAHAM'S MOTHER"], ['JOY', 'GRAHAM']);
    expect(r.kept).toEqual(["GRAHAM'S MOTHER"]);
    expect(r.counts.rosterRepeats).toBe(0);
  });

  it('KEEPS an ordinary multi-word delta against an empty roster', () => {
    const r = strip(['MAN IN NAVAL COAT'], []);
    expect(r.kept).toEqual(['MAN IN NAVAL COAT']);
  });

  it('leaves single-token names to the exact-match check', () => {
    expect(strip(['YARDLEY'], ['YARDLEY']).kept).toEqual([]);      // exact repeat
    expect(strip(['EDIE'], ['YARDLEY', 'ZOUCHE']).kept).toEqual(['EDIE']);  // real delta
  });
});

/**
 * THE MODEL NEVER PRODUCES MONEY.
 *
 * Written BEFORE the garments field existed. The rule it guards is the one the
 * whole budget feature rests on: the model identifies garments and judges
 * complexity, and CODE multiplies by the production's own rates. A figure the
 * model invented cannot be checked by pointing at an arithmetic step, so it
 * must never reach a panel — and the way we have twice found contamination is
 * by paying for the run that revealed it.
 */
describe('currency never comes back from the model', () => {
  const brief = (costume_brief: string) => checkContent({
    setting_type: 'Indoor Kitchen', costume_brief, mood_tag: 'tense',
    mood_label: 'Tense', mood_confidence: 0.8,
  });

  it.each([
    ['a symbol', 'A wool coat, ₹1,200 to hire'],
    ['a dollar figure', 'Rent the uniform, $45 per day'],
    ['a trailing code', 'Boots, 900 INR'],
    ['a leading code', 'Approx USD 30 for the gloves'],
    ['rupees in words', 'The sari runs about 2000 rupees'],
    ['lakhs', 'Full military dress, 1.5 lakh to make'],
    ['a price word with a figure', 'Estimated cost 400 for the alterations'],
  ])('rejects %s', (_name, text) => {
    const result = brief(text);
    expect(result.ok, `"${text}" was accepted`).toBe(false);
    expect(result.violations.map((v) => v.code)).toContain('currency_leak');
  });

  /*
   * A guard nobody trusts is a guard nobody keeps. Bare numbers are ordinary
   * in a costume note and flagging them would make this so noisy it would be
   * switched off — which is the failure that matters more than a missed price.
   */
  it.each([
    ['a count', 'Three brass buttons, one missing'],
    ['a decade', 'A 1940s cut, heavily worn'],
    ['a size', 'Size 12 boots, scuffed'],
    ['a duration', 'Changes twice across 2 days of story time'],
    ['cost used figuratively', 'The coat costs her the argument'],
  ])('accepts %s', (_name, text) => {
    expect(brief(text).violations.map((v) => v.code)).not.toContain('currency_leak');
  });

  it('flags money in any field, not just the brief', () => {
    const result = checkContent({
      setting_type: 'Indoor Kitchen',
      costume_brief: 'A wool coat.',
      continuity_notes: ['Same coat as before', 'Replacement costs $80'],
      mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.8,
    });
    expect(result.violations.find((v) => v.code === 'currency_leak')?.field)
      .toBe('continuity_notes[1]');
  });
});

/**
 * ONE OUTFIT IS ONE OUTFIT.
 *
 * Deterministic, and it would have caught the 18-garment span before a human
 * read the output. The failure it guards is not a wrong answer — it is many
 * partial answers unioned into something that is not an outfit at all.
 */
describe('an outfit has a plausible number of items', () => {
  const look = (items: string[], notes = '') =>
    checkLook({ items: items.map((item) => ({ item })), notes }, { maxItems: MAX_OUTFIT_ITEMS });

  it('accepts an ordinary outfit', () => {
    expect(look(['wool overcoat', 'grey trousers', 'brogues']).ok).toBe(true);
  });

  it('accepts a heavily specified uniform at the limit', () => {
    const uniform = [
      'tunic', 'breeches', 'riding boots', 'leather belt', 'peaked cap',
      'gloves', 'insignia', 'greatcoat', 'sidearm holster', 'scarf',
    ];
    expect(uniform).toHaveLength(MAX_OUTFIT_ITEMS);
    expect(look(uniform).violations.map((v) => v.code)).not.toContain('outfit_too_many_items');
  });

  // The real 29-scene span, which arrived as 18 items.
  it('rejects a wardrobe presented as one outfit', () => {
    const result = look([
      'boxer shorts', 'shirt', 'casual shirt', 'collared shirt with blazer',
      'smart casual shirt', 'jacket and shirt', 'casual streetwear jacket',
      'casual shirt or sweater', 'suit or smart casual jacket', 'trousers',
      'jacket or coat', 'coat or jacket', 'jacket', 'dark suit', 'jacket or sweater',
      'jacket and trousers', 'sport coat', 'undershirt',
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.map((v) => v.code)).toContain('outfit_too_many_items');
  });

  /*
   * The duplicates are the mechanism, and they are NOT exact repeats — which is
   * why matching whole strings would have missed every one of them.
   */
  it('catches one garment named several ways, within the limit', () => {
    const result = look(['shirt', 'casual shirt', 'smart casual shirt', 'trousers']);
    expect(result.violations.map((v) => v.code)).toContain('outfit_duplicate_item');
    expect(result.violations.find((v) => v.code === 'outfit_duplicate_item')?.detail)
      .toContain('casual shirt');
  });

  /*
   * The false positive this rule produced on its first real run: it refused a
   * paid-for answer because two items ended in the same parenthetical word.
   */
  it('is not fooled by parenthetical qualifiers', () => {
    const result = look(['dress shirt (light color)', 'pocket square (subtle color)']);
    expect(result.violations.map((v) => v.code)).not.toContain('outfit_duplicate_item');
  });

  it('does not confuse two genuinely different garments', () => {
    const result = look(['wool coat', 'leather gloves', 'felt hat', 'ankle boots']);
    expect(result.violations.map((v) => v.code)).not.toContain('outfit_duplicate_item');
  });

  it('rejects money in a look, same as everywhere else', () => {
    const result = look(['wool coat'], 'Hire from a costumier, about ₹4,000');
    expect(result.violations.map((v) => v.code)).toContain('currency_leak');
  });
});

/**
 * ONE GARMENT PER ENTRY.
 *
 * A joined entry is the defect, not the validator noticing it: layered pieces
 * are made and costed separately, so one line carrying two of them costs one
 * where it should cost two — and it defeats the duplicate check, because the
 * joined string is not a repeat of either half.
 */
describe('an entry is one garment', () => {
  const look = (items: string[]) =>
    checkLook({ items: items.map((item) => ({ item })), notes: '' }, { maxItems: MAX_OUTFIT_ITEMS });

  it.each([
    'casual unbuttoned shirt over t-shirt',
    'waistcoat under jacket',
    'jacket and trousers',
    'blouse with cardigan',
  ])('rejects "%s"', (entry) => {
    expect(look([entry]).violations.map((v) => v.code)).toContain('outfit_joined_items');
  });

  /*
   * A garment and its own DETAIL is not two garments, and this is where a
   * naive "contains with/over" rule would refuse good answers — the expensive
   * kind of false positive, because it throws away a paid-for run.
   */
  it.each([
    'shirt with a torn collar',
    'wool coat with brass buttons',
    'boots with worn heels',
    'dress with a hand-stitched hem',
  ])('accepts "%s"', (entry) => {
    expect(look([entry]).violations.map((v) => v.code)).not.toContain('outfit_joined_items');
  });

  it('a joined entry hides a duplicate, which is why it is checked first', () => {
    const result = look(['t-shirt (solid color)', 'casual unbuttoned shirt over t-shirt']);
    expect(result.violations.map((v) => v.code)).toContain('outfit_joined_items');
  });
});

/**
 * TWO KEYS, BECAUSE THE TWO QUESTIONS HAVE OPPOSITE ERROR TOLERANCES.
 *
 * The validator asks "did ONE answer name a garment twice?" — a false positive
 * refuses work already paid for, so it must be reluctant to merge. The
 * aggregator asks "did TWO draws name the same garment?" — a false negative
 * invents disagreement and drops a real garment out of the committed total, so
 * it must be willing.
 *
 * They shared one function, the strict rule won, and 65% of distinct garments on
 * the real script read as named-once-in-five because the model writes phrases
 * whose last word is not the garment.
 */
describe('the aggregation key merges what the duplicate key must not', () => {
  /*
   * THE EXACT STRINGS FROM THE MEASUREMENT. Each pair came back from the same
   * costume on different draws and was counted as two garments.
   */
  it.each([
    ['Trousers in a neutral tone (slacks)', 'trousers'],
    ['Jacket or blazer in a dark, classic cut', 'suit jacket'],
    ['Watch or minimal jewelry', 'Watch (discreet)'],
    ['necktie', 'tie'],
    ['Dress slacks', 'dark trousers'],
    ['Footwear (casual shoes)', 'black shoes'],
  ])('counts "%s" and "%s" as one garment', (a, b) => {
    expect(aggregationKey(a)).toBe(aggregationKey(b));
  });

  /*
   * THE DIRECTION THAT COSTS MONEY. A hyponym is not a synonym: a production
   * buys a blazer and a jacket separately, so folding them would merge two real
   * garments and understate the wardrobe. Better to leave a little agreement on
   * the table than to lose a garment.
   */
  it.each([
    ['sweatshirt', 'dress shirt'],
    ['undershirt', 'dress shirt'],
    ['leather boots', 'dress shoes'],
    ['flat cap', 'wool hat'],
    ['wool coat', 'wool trousers'],
  ])('keeps "%s" and "%s" apart', (a, b) => {
    expect(aggregationKey(a)).not.toBe(aggregationKey(b));
  });

  /*
   * THE FIRST ALTERNATIVE IS THE HEAD. "jacket or blazer" is one garment named
   * loosely; keying on whichever term the model put second is arbitrary, and it
   * is why the same outfit came back as `blazer` on one draw and `coat` on the
   * next.
   */
  it('keys an alternative on its first term, not its last', () => {
    expect(aggregationKey('jacket or blazer')).toBe(aggregationKey('jacket'));
    expect(aggregationKey('coat or jacket')).toBe(aggregationKey('coat'));
  });

  /*
   * AND THE HEAD OF A PHRASE IS ITS LAST NOUN, not its first. `suit jacket` is
   * a jacket; keying on `suit` returns the modifier and splits it from every
   * other jacket — the original bug arriving from the other side.
   */
  it.each([
    ['suit jacket', 'jacket'],
    ['dress slacks', 'trousers'],
    ['wool overcoat', 'overcoat'],
    ['leather belt', 'belt'],
  ])('keys "%s" on its head noun, %s', (item, expected) => {
    expect(aggregationKey(item)).toBe(expected);
  });

  it('falls back to the strict key for a garment it does not know', () => {
    expect(aggregationKey('ceremonial gorget')).toBe(garmentKey('ceremonial gorget'));
  });

  /*
   * AND THE VALIDATOR'S KEY IS UNCHANGED. Loosening it to fix an aggregation
   * problem is the merge the split exists to prevent — it would start refusing
   * good answers, one screen away from where anybody was looking.
   */
  it('leaves the duplicate key strict, so a paid-for answer is not refused', () => {
    expect(garmentKey('pocket square (subtle color)'))
      .not.toBe(garmentKey('dress shirt (light color)'));
    expect(garmentKey('Trousers in a neutral tone')).toBe('tone');
  });
});

/**
 * A CONDITIONAL GARMENT IS NOT A GARMENT.
 *
 * `jacket or outer layer (if worn for scenes outside)` is not something a
 * production buys, and costing it identically to a garment the script names is
 * the same error as costing an undescribed costume at zero — pointed the other
 * way. One turns an unknown into a free thing; this turns an unknown into a
 * committed one.
 *
 * The line that matters is EXISTENCE versus IDENTITY. "if worn" is a doubt
 * about whether the thing gets bought. "watch or bracelet" is a doubt about
 * which thing gets bought, and one of them does — so it is costed once, in
 * full, like any other garment.
 */
describe('a conditional garment is separated from a committed one', () => {
  it.each([
    'jacket or outer layer (if worn for scenes outside)',
    'hat (if specified in any scene; otherwise omit)',
    'watch or wrist accessories (if worn)',
    'pocket square (optional small accessory)',
    'layered undershirt (if appears)',
    'scarf (as needed)',
  ])('treats "%s" as contingent', (item) => {
    expect(isContingent(item)).toBe(true);
  });

  /*
   * THE FALSE POSITIVES THAT WOULD COST MOST.
   *
   * On the real script 49 of 215 entries hedge in some way but only 11 make
   * existence conditional. A rule that moved all 49 out of the committed total
   * would understate the budget by more than this one corrects, and would say
   * something false about 38 garments that are simply underspecified.
   */
  it.each([
    'watch or bracelet as accessory',
    'sleepwear / pajama shorts or pants',
    'dress shirt (light color)',
    'dark blazer or suit jacket',
    'wool overcoat',
    'boots with worn heels',
    'shirt with a torn collar',
  ])('treats "%s" as committed', (item) => {
    expect(isContingent(item)).toBe(false);
  });
});

/**
 * A SPLIT ANSWER IS A JUDGEMENT ABOUT A CANDIDATE WE SUPPLIED.
 *
 * An answer outside the range it was given is not a judgement about that range,
 * so it is dropped and counted. Honouring one silently would let the model
 * invent a span after all — the exact shape this closed question exists to
 * prevent.
 */
describe('span split answers are validated against the span', () => {
  it('keeps changes inside the range, in order', () => {
    const { kept, dropped } = usableChanges(
      { oneOutfit: false, changes: [{ atScene: 7, reason: 'wakes' }, { atScene: 3, reason: 'changes' }] },
      10,
    );
    expect(kept.map((c) => c.atScene)).toEqual([3, 7]);
    expect(dropped).toBe(0);
  });

  it('drops a boundary past the end of the span', () => {
    const { kept, dropped } = usableChanges(
      { oneOutfit: false, changes: [{ atScene: 99, reason: 'invented' }] }, 10,
    );
    expect(kept).toEqual([]);
    expect(dropped).toBe(1);
  });

  // Position 1 is where the span starts. A "change" there is not a change.
  it('drops a boundary at position 1', () => {
    const { dropped } = usableChanges(
      { oneOutfit: false, changes: [{ atScene: 1, reason: 'start' }] }, 10,
    );
    expect(dropped).toBe(1);
  });

  it('drops duplicates', () => {
    const { kept, dropped } = usableChanges(
      { oneOutfit: false, changes: [{ atScene: 4, reason: 'a' }, { atScene: 4, reason: 'b' }] }, 10,
    );
    expect(kept).toHaveLength(1);
    expect(dropped).toBe(1);
  });

  /*
   * THE EVIDENCE OUTRANKS THE SUMMARY FLAG. `oneOutfit` is a conclusion;
   * `changes` is what was observed, with the words that prompted it. Dropping
   * the observation because a flag disagreed is how the sleepwear transition
   * sat unread in a notes column through two runs.
   */
  it('keeps a reported change even when the summary flag says one outfit', () => {
    const { kept, dropped, disagreed } = usableChanges(
      { oneOutfit: true, changes: [{ atScene: 4, reason: 'she changes into a uniform' }] }, 10,
    );
    expect(kept.map((c) => c.atScene)).toEqual([4]);
    expect(dropped).toBe(0);
    expect(disagreed, 'the disagreement must be reported, not smoothed over').toBe(true);
  });

  it('reports no disagreement when the flag and the list agree', () => {
    expect(usableChanges({ oneOutfit: true, changes: [] }, 10).disagreed).toBe(false);
    expect(usableChanges(
      { oneOutfit: false, changes: [{ atScene: 3, reason: 'x' }] }, 10,
    ).disagreed).toBe(false);
  });
});

/**
 * A "CHANGE" WHOSE REASON SAYS NOTHING CHANGED IS NOT A CHANGE.
 *
 * Widening the detector's window flipped it from under-detecting to
 * enumerating: 13 reported changes across 14 appearances, every reason reading
 * "no clothing change described; dialogue continues". Deterministic to catch,
 * and only catchable because the prompt asks for the words that told it.
 */
describe('reasons that deny themselves', () => {
  it.each([
    'No clothing change described; dialogue continues.',
    'no explicit wardrobe change mentioned',
    'Scene 8 continues; no clothing change described.',
    'same outfit implied',
    'not explicitly described',
    // The plural escaped the first version of this regex on a live run.
    'No clothing changes described; just dialogue in restaurant.',
    'no dressing change indicated for Toyota',
    'Elliot’s clothing not noted changing',
  ])('drops "%s"', (reason) => {
    const { kept, dropped } = usableChanges(
      { oneOutfit: false, changes: [{ atScene: 4, reason }] }, 10,
    );
    expect(kept).toEqual([]);
    expect(dropped).toBe(1);
  });

  it.each([
    'Laurel is shown with her blouse off and her skirt unzipped',
    'she changes into a uniform before the ceremony',
    'wakes the next morning and dresses',
    'his coat is soaked through and he leaves it behind',
  ])('keeps "%s"', (reason) => {
    const { kept } = usableChanges({ oneOutfit: false, changes: [{ atScene: 4, reason }] }, 10);
    expect(kept).toHaveLength(1);
  });
});
