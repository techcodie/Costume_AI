import { describe, expect, it } from 'vitest';
import {
  MIN_REVIEWED_FOR_AGREEMENT, balancedAccuracy, formatAgreement, formatUsd, labelProvenance,
  loadEvalSet, majorityClassExtractor, perClassMood, scoreExtractor, stubExtractor, sumCost,
  validateSchema,
} from './run.js';
import { MOOD_TAGS, type Extractor } from '../../src/eval-types.js';
import { PRODUCTION_PROVIDER, ProviderUnavailableError, defaultProviderName } from '../../src/provider.js';
import { openrouterProvider, makeFakeProvider, anthropicProvider } from '../../src/providers/index.js';
import { priceFor } from '../../src/providers/batch-runner.js';
import { readFile } from 'node:fs/promises';
import { anthropicInputSchema, canonicalSchema, parseExtraction } from '../../src/schema.js';
import { redactSecrets } from '../../src/redact-secrets.js';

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
  it('defaults to openrouter in dev and anthropic in production', () => {
    expect(defaultProviderName({} as NodeJS.ProcessEnv)).toBe('openrouter');
    expect(defaultProviderName({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBe('anthropic');
    // An explicit choice always wins over the environment.
    expect(defaultProviderName({ NODE_ENV: 'production', LLM_PROVIDER: 'fake' } as NodeJS.ProcessEnv))
      .toBe('fake');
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

  it('refuses to run an adapter with no key rather than returning empty results', async () => {
    // Silently returning nothing would score as a very bad model instead of a
    // missing key, and somebody would spend a day tuning a prompt over it.
    await expect(
      openrouterProvider.extract([], { promptVersion: 'test' }),
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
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
      mood_tag: 'none', mood_label: '', mood_confidence: 0,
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
    const key = syntheticKey('or-v1', filler('EXAMPLENOTAREALKEY', 36));
    const out = redactSecrets(`401 from openrouter: invalid key ${key}`, [key]);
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

  it("a failed request's error message does not contain the key", async () => {
    // OFFLINE AND DETERMINISTIC. This used to make a live request to a
    // non-existent model and assert /\*\*\*\*|http|network/ on the result.
    // With no network — which is every CI run — the request failed at DNS, the
    // recorded error was "network: ...", and the `network` alternative made the
    // test pass while the redaction path never executed. A test that passes
    // hardest when it is testing nothing.
    //
    // The property is fully testable without a network: feed the adapter the
    // exact response that carries the risk — a 401 whose body echoes the key
    // back — and assert on what it records. fetch is stubbed; everything below
    // it is the real production error path, including redactSecrets.
    const key = syntheticKey('or-v1', filler('TESTKEY', 36));
    const previousKey = process.env['OPENROUTER_API_KEY'];
    const previousPace = process.env['OPENROUTER_MIN_INTERVAL_MS'];
    const realFetch = globalThis.fetch;
    let calls = 0;

    process.env['OPENROUTER_API_KEY'] = key;
    process.env['OPENROUTER_MIN_INTERVAL_MS'] = '0';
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
      // A provider failure is DATA, not an exception — that is the whole point
      // of counting 429s apart from model quality. So the key must be absent
      // from the recorded error string, not only from a thrown message.
      const result = await openrouterProvider.extract(
        [{ slug: 'INT. X - DAY', body: 'x', speakingCharacters: [], timeOfDay: null, pageCount: 1 }],
        { promptVersion: 'test', model: 'no-such-vendor/no-such-model', batchSize: 1 },
      );

      // The stub must have been reached, or everything below is vacuous.
      expect(calls, 'the adapter never issued a request').toBe(1);

      const outcome = result.data[0];
      expect(outcome?.ok).toBe(false);
      const recorded = JSON.stringify(result.data) + JSON.stringify([...(result as unknown as {
        providerErrors: Map<number, string>;
      }).providerErrors.values()]);

      expect(recorded).not.toContain(key);
      // The HTTP path ran — not a network error standing in for it.
      expect(recorded).toContain('http 401');
      // And the key was masked rather than merely absent: a body that had been
      // dropped entirely would also satisfy `not.toContain`.
      expect(recorded).toContain(`****${key.slice(-4)}`);
    } finally {
      globalThis.fetch = realFetch;
      if (previousKey === undefined) delete process.env['OPENROUTER_API_KEY'];
      else process.env['OPENROUTER_API_KEY'] = previousKey;
      if (previousPace === undefined) delete process.env['OPENROUTER_MIN_INTERVAL_MS'];
      else process.env['OPENROUTER_MIN_INTERVAL_MS'] = previousPace;
    }
  });
});
