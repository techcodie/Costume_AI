/**
 * The eval harness. NO MODEL BEHIND IT.
 *
 * Built before the extractor it measures, for the same reason the corpus
 * harness was built before the parser: a benchmark written after you have seen
 * the output is a benchmark written around the output. It runs today against a
 * stub that returns nothing, which is the only way to know the scoring is
 * measuring the extractor rather than itself.
 *
 *   pnpm --filter @costume/llm eval
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MOOD_TAGS,
  type CostumeExtraction,
  type EvalLabel,
  type EvalScene,
  type Extractor,
  type MoodTag,
} from '../../src/eval-types.js';
import {
  PRODUCTION_PROVIDER,
  ProviderUnavailableError,
  defaultProviderName,
  type ProviderName,
} from '../../src/provider.js';
import { getProvider } from '../../src/providers/index.js';
import { PROMPT_VERSION, PROMPT_VERSIONS, systemPrompt, renderBatch, type PromptVersion } from '../../src/prompt.js';
import { budgetReport } from '../../src/budget.js';
import { openAiStrictJsonSchema } from '../../src/schema.js';
import {
  CALIBRATION, CHARS_PER_TOKEN, MEASURED_OUTPUT_TOKENS_PER_SCENE, PRINTED_BAND_PCT,
  band, estimateTokensFromChars,
} from '../../src/estimate.js';
import {
  DEFAULT_MAX_COST_USD, appendLedger, assertUnderCeiling, currentUsage, resetUsage,
  totalSpent, CostCeilingExceeded,
} from '../../src/spend.js';
import { PRICES, PRICES_VERIFIED_AT, costOf, type OpenAiModel } from '../../src/providers/openai.js';

/**
 * A class needs this many labelled scenes before its accuracy means anything.
 *
 * Below it a single disagreement moves the number by tens of points, and a
 * swing that size reads as a regression when it is noise. Under-populated
 * classes are printed with their denominator and marked NOT MEASURABLE rather
 * than given a percentage nobody should act on.
 */
const MIN_CLASS_N = 5;

/**
 * Labels a human must have REVIEWED before the agreement rate is reportable.
 *
 * Same principle as {@link MIN_CLASS_N}, applied to the number this eval most
 * wants to quote. The rate ran at 0.988 off ONE correction — a ceiling estimate
 * built on a single observation, printed to three decimal places beside numbers
 * derived from eighty-two.
 *
 * IT COUNTS REVIEWS, NOT CORRECTIONS, and the difference is the whole point.
 * Corrections cannot distinguish "reviewed 82 and disagreed with 3" from
 * "reviewed 3" — the first implies a ceiling near 0.96, the second implies no
 * estimate at all, and they produce identical correction counts. `EvalLabel.
 * reviewed` records the denominator directly so the two are separable.
 */
export const MIN_REVIEWED_FOR_AGREEMENT = 20;

const HERE = path.dirname(fileURLToPath(import.meta.url));

/**
 * Load .env — HERE, IN THE ENTRY POINT, and nowhere else.
 *
 * Node 22 has process.loadEnvFile, so no dotenv dependency. It runs in the CLI
 * and never in library code: importing @costume/llm must not read the
 * filesystem, or a worker, a test or a serverless handler inherits behaviour it
 * did not ask for and cannot see. Absent .env is not an error — the eval also
 * runs from a real environment, and a missing key is reported by the adapter
 * with instructions rather than by a crash here.
 */
function loadDotEnv(): void {
  const root = path.join(HERE, '..', '..', '..', '..', '.env');
  try {
    process.loadEnvFile(root);
  } catch {
    // No .env, or unreadable. Adapters report a missing key themselves.
  }
}

/**
 * Character RECALL is weighted above precision, and not by a little.
 *
 * The two errors are not symmetric. A missed character is a person who gets no
 * costume — discovered on the day, by a costume director, in front of a crew.
 * An invented character is a line item somebody deletes in ten seconds while
 * reading the breakdown. Scoring them equally would let an extractor trade the
 * expensive mistake for the cheap one and call it an improvement.
 */
const RECALL_WEIGHT = 0.75;
const PRECISION_WEIGHT = 0.25;

export interface SceneScore {
  id: string;
  /** Delta-character counts. */
  tp: number;
  fp: number;
  fn: number;
  recall: number | null;
  precision: number | null;
  weighted: number | null;
  /** null = not scored: either unlabelled, or the scene cannot carry a mood. */
  moodMatch: boolean | null;
  /** True when the scene cannot carry a mood but the extractor returned one. */
  moodHallucinated: boolean;
  /** Of those, the ones asserted with confidence >= 0.5. */
  moodHallucinatedConfidently: boolean;
  /** For diagnosing WHAT kind of delta error this was. */
  expectedDelta: string[];
  predictedDelta: string[];
  moodApplicable: boolean;
  cohort: Cohort;
  expectedMood: MoodTag | null;
  predictedMood: MoodTag | null;
  schemaValid: boolean;
  schemaErrors: string[];
  inputTokens: number;
  outputTokens: number;
  /** Null when the model is not in a pricing table. See ProviderResult.costUsd. */
  costUsd: number | null;
  /**
   * The model's ENTIRE answer for this scene, persisted with the run.
   *
   * Not used in scoring. Kept because the question you will want to ask of a
   * run is the one you had not thought of when you wrote it out — and buying
   * twenty runs and keeping two arrays per scene is how a free diagnostic
   * becomes a paid one.
   */
  extraction: Partial<CostumeExtraction> | null;
}

/** Cue comparison is mechanical: case and punctuation only. No aliasing. */
function normalizeName(value: string): string {
  return value
    .toUpperCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Is the returned object shaped like a CostumeExtraction?
 *
 * Checked field by field with the reason recorded, because "schema validity
 * 0.82" is useless without knowing whether the failures are a missing array or
 * a mood tag outside the enum — and the mood enum is the one that fails
 * silently in the UI rather than loudly.
 */
/**
 * Characters of prompt this run will send, chunked exactly as it will send them.
 *
 * ONE function, used by the dry-run projection AND by the post-run estimator
 * error. Two copies of this arithmetic would drift, and the drift would land in
 * the error percentage that exists to tell us whether the estimator is any
 * good — an error figure computed differently from the projection measures
 * nothing.
 *
 * The system prompt is counted ONCE PER CALL because that is how it is billed:
 * every batch resends it. A projection that counted it once would understate
 * the largest repeated term in the run.
 *
 * ── THE SCHEMA IS PART OF THE PROMPT, AND WAS MISSING ──
 *
 * `response_format.json_schema` is 2,123 characters and is sent on EVERY call,
 * and this function counted none of it. The first live run made that visible:
 * the estimator under-predicted input by 26.3%, which is outside even the ±15%
 * band it prints.
 *
 * The diagnostic was the IMPLIED RATIO, not the error. Dividing counted
 * characters by real tokens gave 2.946 chars/token — impossibly dense for
 * English, which is around 4. A ratio that is not merely off but physically
 * implausible says a TERM IS MISSING, not that the constant needs nudging.
 * With the schema counted the implied ratio is 3.773, which is what structured
 * English should look like.
 *
 * Worth stating because the tempting fix was to lower CHARS_PER_TOKEN until the
 * error closed. That would have hidden a missing term inside a constant, made
 * the constant wrong for every other purpose it serves, and left the projection
 * wrong the moment the schema changed size.
 */
/**
 * Format a dollar ceiling without rounding a small one to zero.
 *
 * `--max-cost 0.0001` printed as "$0.00" in the abort message, which reads as
 * a ceiling of nothing and makes the abort look like a bug rather than the
 * guard working. Two decimals is right for a budget and wrong for a threshold.
 */
function formatCeiling(usd: number): string {
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`;
}

/**
 * SCORED AND ATTEMPTED MUST BE THE SAME NUMBER, AND THIS REFUSES RATHER THAN
 * WARNS.
 *
 * Three separate bugs in this project have been one bug: an honest numerator
 * over a wrong denominator (see docs/parser-design.md §4). The most recent —
 * `--limit` sending 8 scenes while the scorer walked 82 — printed "schema
 * valid, FIRST ATTEMPT 0.098 (8/82)" for a call in which 8 of 8 came back
 * perfect. Every individual figure was arithmetically correct.
 *
 * A warning is not enough. A warning above a table of plausible numbers is read
 * as a caveat and the numbers are quoted anyway; that is how the Gemini 429s
 * became "schema validity 0.125". So no score is printed AT ALL when the two
 * disagree.
 *
 * ── IT COVERS BOTH DIRECTIONS, AND ONLY ONE HAS EVER BEEN SEEN ──
 *
 * scored < attempted is the observed failure: the extractor ran for scenes the
 * scorer never asked about.
 *
 * scored > attempted has never occurred and is checked anyway, because the way
 * it would arrive is a scene being scored twice — and the harness already
 * treats duplicate identity as a provider failure at the `scene_ref` level
 * (exactly once, no strangers) precisely because a double-counted scene inflates
 * a numerator invisibly. That guard sits at the BATCH boundary; this one sits at
 * the REPORT boundary, and neither implies the other: refs can be perfect while
 * the scorer double-walks a scene, and vice versa.
 *
 * What this does NOT check: whether the scored scenes are the SAME scenes as
 * the attempted ones. Equal counts over different sets would pass. Ids would
 * catch that, and the extractor's cursor-based interface does not currently
 * expose them — stated rather than implied, because an unstated gap in a guard
 * is how the next instance arrives.
 */
export function assertScoredEqualsAttempted(scored: number, attempted: number): void {
  if (scored === attempted) return;
  const direction = scored < attempted
    ? 'The extractor ran for scenes the scorer never asked about — every rate below\n' +
      '  would be divided by the wrong denominator.'
    : 'The scorer walked MORE scenes than were attempted, which means a scene was\n' +
      '  counted twice or an unattempted scene was scored as a failure.';
  throw new Error(
    `\n  REFUSING TO PRINT SCORES: scored ${scored} != attempted ${attempted}.\n\n` +
      `  ${direction}\n\n` +
      '  This is a refusal rather than a warning on purpose. A caveat above a table\n' +
      '  of plausible numbers gets read as a caveat and the numbers get quoted; a\n' +
      '  report that does not exist cannot be misread.\n\n' +
      '  If --limit was used, the same limit must reach scoreExtractor().\n',
  );
}

export function promptCharsFor(
  scenes: EvalScene[],
  batchSize: number,
  promptVersion: PromptVersion,
): { chars: number; calls: number } {
  const batched = batchSize > 1;
  // Sent on every call, in the strict dialect the adapter actually uses.
  const schemaChars = JSON.stringify(openAiStrictJsonSchema(batched)).length;
  let chars = 0;
  let calls = 0;
  for (let start = 0; start < scenes.length; start += batchSize) {
    const slice = scenes.slice(start, start + batchSize);
    const tagged = slice.map((sc, i) => ({ ref: `s${start + i}`, input: sc.input }));
    chars += systemPrompt(promptVersion).length + renderBatch(tagged, batched).length + schemaChars;
    calls += 1;
  }
  return { chars, calls };
}

/**
 * Apply `--limit`, and say so.
 *
 * Truncation that is not announced is the same defect as a silent skip: the
 * report looks like a full run and is not. Printed to stderr so it appears
 * even when stdout is redirected into a results file.
 */
function applyLimit<T>(scenes: T[], limit: number | null): T[] {
  if (limit === null || limit >= scenes.length) return scenes;
  process.stderr.write(
    `\n⚠ --limit ${limit}: running ${limit} of ${scenes.length} scenes.\n` +
      '  Scores from a limited run are NOT comparable with a full one — the cohort\n' +
      '  mix is different, and mood classes may be absent entirely.\n\n',
  );
  return scenes.slice(0, limit);
}

export function validateSchema(value: Partial<CostumeExtraction>): string[] {
  const errors: string[] = [];
  const arrayOfStrings = (v: unknown, name: string): void => {
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
      errors.push(`${name} must be string[]`);
    }
  };
  arrayOfStrings(value.present_characters, 'present_characters');
  arrayOfStrings(value.continuity_notes, 'continuity_notes');
  if (typeof value.background_count !== 'number' || !Number.isInteger(value.background_count)) {
    errors.push('background_count must be an integer');
  }
  if (typeof value.setting_type !== 'string' || value.setting_type.trim() === '') {
    errors.push('setting_type must be a non-empty string');
  }
  if (typeof value.costume_brief !== 'string' || value.costume_brief.trim() === '') {
    errors.push('costume_brief must be a non-empty string');
  }
  if (value.weather !== null && typeof value.weather !== 'string') {
    errors.push('weather must be a string or null');
  }
  if (value.mood_tag !== null && value.mood_tag !== undefined) {
    if (!(MOOD_TAGS as readonly string[]).includes(value.mood_tag)) {
      errors.push(`mood_tag "${String(value.mood_tag)}" is outside the closed enum`);
    }
  }
  return errors;
}

/**
 * Load the eval set, including the REAL cohort when it exists.
 *
 * test/eval/real/ is gitignored and will not exist in CI. Its absence is
 * NORMAL and is reported loudly rather than silently reducing three cohorts to
 * two — a table that quietly drops a cohort looks the same as one that never
 * had it, and the whole point of the real cohort is the comparison.
 */
export async function loadEvalSet(): Promise<{
  scenes: EvalScene[];
  labels: Map<string, EvalLabel>;
  realPresent: boolean;
  realUnlabelled: number;
}> {
  const scenes: EvalScene[] = [];
  const labels = new Map<string, EvalLabel>();
  let unlabelled = 0;

  const load = async (sceneDir: string, labelDir: string, required: boolean): Promise<boolean> => {
    let files: string[];
    try {
      files = (await readdir(sceneDir)).filter((f) => f.endsWith('.json')).sort();
    } catch {
      if (required) throw new Error(`missing scene directory ${sceneDir}`);
      return false;
    }
    if (files.length === 0) return false;
    for (const file of files) {
      const scene = JSON.parse(await readFile(path.join(sceneDir, file), 'utf8')) as EvalScene;
      scenes.push(scene);
      const raw = await readFile(path.join(labelDir, file), 'utf8').catch(() => null);
      if (raw === null) {
        if (required) throw new Error(`scene ${scene.id} has no label file in ${labelDir}`);
        // A real scene with no label yet is UNLABELLED, not broken. It is
        // dropped from scoring and counted, because a cohort that is present
        // but unscoreable is a different fact from one that is absent.
        scenes.pop();
        unlabelled += 1;
        continue;
      }
      const parsed = JSON.parse(raw) as Partial<EvalLabel> & { id: string };
      // `reviewed` defaults FALSE when the file omits it — except on a
      // corrected label, where the correction is itself proof of review.
      // Defaulting to true would let an unreviewed set report a ceiling.
      labels.set(scene.id, {
        ...parsed,
        reviewed: parsed.reviewed ?? parsed.mood_source === 'human-corrected',
      } as EvalLabel);
    }
    return true;
  };

  await load(path.join(HERE, 'scenes'), path.join(HERE, 'labels'), true);
  const realPresent = await load(REAL_DIR, path.join(HERE, 'real-labels'), false);
  return { scenes, labels, realPresent, realUnlabelled: unlabelled };
}

export interface LabelProvenance {
  drafted: number;
  humanCorrected: number;
  /** Applicable labels in the set, reviewed or not. */
  applicable: number;
  /** Applicable labels a human has looked at — the rate's DENOMINATOR. */
  reviewed: number;
  /**
   * Share of drafts the owner LEFT ALONE in review — the human-model ceiling.
   *
   * Null whenever it should not be quoted, and {@link agreementSuppressed} says
   * which reason. Two distinct reasons, deliberately kept apart: nothing
   * reviewed at all is a different statement from reviewed but not enough.
   */
  agreementRate: number | null;
  agreementSuppressed: 'not-reviewed' | 'n-too-small' | null;
}

/**
 * How many drafts the owner changed, BY COHORT.
 *
 * A RESULT, not bookkeeping. If drafts need more correcting on real scenes than
 * on authored ones, label quality itself differs by cohort — and then part of
 * any authored-minus-real gap is measuring the LABELLING rather than the
 * extraction. Printing it beside the gap is the only way to tell the two apart,
 * and without it a gap caused by sloppy real labels reads as a gap caused by
 * hard real scenes.
 */
export function correctionRateByCohort(
  scenes: EvalScene[],
  labels: Map<string, EvalLabel>,
): Record<Cohort, { corrected: number; total: number; rate: number | null }> {
  const out = {
    fixture: { corrected: 0, total: 0, rate: null as number | null },
    authored: { corrected: 0, total: 0, rate: null as number | null },
    real: { corrected: 0, total: 0, rate: null as number | null },
  };
  for (const scene of scenes) {
    const label = labels.get(scene.id);
    if (label === undefined || !label.mood_applicable) continue;
    const cell = out[cohortOf(scene)];
    cell.total += 1;
    if (label.mood_source === 'human-corrected') cell.corrected += 1;
  }
  for (const cohort of ['fixture', 'authored', 'real'] as Cohort[]) {
    const cell = out[cohort];
    cell.rate = cell.total === 0 ? null : cell.corrected / cell.total;
  }
  return out;
}

export function labelProvenance(labels: Iterable<EvalLabel>): LabelProvenance {
  let drafted = 0;
  let humanCorrected = 0;
  let reviewed = 0;
  for (const label of labels) {
    if (!label.mood_applicable) continue;
    if (label.mood_source === 'human-corrected') humanCorrected += 1;
    else drafted += 1;
    // A correction is proof of review even if the file forgot to say so.
    if (label.reviewed || label.mood_source === 'human-corrected') reviewed += 1;
  }
  const applicable = drafted + humanCorrected;
  // Reporting 1.000 before review would claim perfect agreement with a review
  // that never happened — and a rate off one or two reviewed labels is the same
  // error wearing a decimal point. See MIN_REVIEWED_FOR_AGREEMENT.
  const agreementSuppressed =
    reviewed === 0
      ? ('not-reviewed' as const)
      : reviewed < MIN_REVIEWED_FOR_AGREEMENT
        ? ('n-too-small' as const)
        : null;
  // Share of REVIEWED labels the owner left alone. Denominator is the reviewed
  // count, not the whole set: an unreviewed draft is not evidence of agreement.
  // Every correction is reviewed by construction, so this cannot exceed 1.
  const keptOnReview = reviewed - humanCorrected;
  return {
    drafted,
    humanCorrected,
    applicable,
    reviewed,
    agreementRate:
      agreementSuppressed === null ? keptOnReview / Math.max(1, reviewed) : null,
    agreementSuppressed,
  };
}

/**
 * The agreement cell, which never prints a bare number it cannot support.
 *
 * A suppressed rate prints its COUNT and the count it needs. "n too small" with
 * no n is the same unfalsifiable claim as a rate with no n behind it.
 */
export function formatAgreement(p: LabelProvenance): string {
  const rate = p.agreementRate;
  if (rate !== null) return `${rate.toFixed(3)}  <- the human-model ceiling`;
  if (p.agreementSuppressed === 'not-reviewed') return 'NOT YET REVIEWED';
  return `n too small to report — ${p.reviewed} of ${MIN_REVIEWED_FOR_AGREEMENT} labels reviewed`;
}

/**
 * Cost as text. NEVER prints a number for an unknown.
 *
 * The whole point of the nullable type is that it cannot be formatted by
 * accident — `${cost}` on a null would print "null", and `.toFixed()` throws.
 * Both are better than $0.0000, and this is better than either.
 */
export function formatUsd(value: number | null): string {
  return value === null ? 'unknown — model not in pricing table' : `$${value.toFixed(4)}`;
}

/**
 * Sum costs, PROPAGATING unknown.
 *
 * One unknown component makes the total unknown. Treating it as zero would
 * understate the total, and understate it in the direction nobody audits.
 */
export function sumCost(values: (number | null)[]): number | null {
  if (values.some((v) => v === null)) return null;
  return values.reduce((n: number, v) => n + (v ?? 0), 0);
}

/**
 * Score an extractor over the eval set.
 *
 * `only` RESTRICTS THE SCORED SET, and it must be passed whenever `--limit`
 * restricted what was SENT. Without it the scorer walks all 82 scenes while the
 * extractor holds results for 8, and the 74 it never saw are recorded as schema
 * failures: the first live run reported "schema valid, FIRST ATTEMPT 0.098
 * (8/82)" for a call in which 8 of 8 scenes came back perfectly valid.
 *
 * That is precisely the failure --limit exists to prevent — a partial run
 * reading as a complete one — reintroduced one layer down. Limiting what you
 * send without limiting what you score does not produce a smaller measurement,
 * it produces a wrong one.
 */
export async function scoreExtractor(extractor: Extractor, only?: Set<string>): Promise<{
  scores: SceneScore[];
  moodLabelled: number;
  moodExcluded: string[];
  provenance: LabelProvenance;
  corrections: ReturnType<typeof correctionRateByCohort>;
  realPresent: boolean;
  realUnlabelled: number;
  total: number;
}> {
  const loaded = await loadEvalSet();
  const { labels, realPresent, realUnlabelled } = loaded;
  const scenes = only === undefined
    ? loaded.scenes
    : loaded.scenes.filter((sc) => only.has(sc.id));
  const scores: SceneScore[] = [];
  const moodExcluded: string[] = [];
  let moodLabelled = 0;

  for (const scene of scenes) {
    const label = labels.get(scene.id);
    if (!label) throw new Error(`no label for ${scene.id}`);
    if (!label.mood_applicable) moodExcluded.push(scene.id);
    else if (label.mood_tag !== null) moodLabelled += 1;

    const { extraction, usage } = await extractor(scene.input);
    const schemaErrors = validateSchema(extraction);

    const expected = new Set(label.present_characters.map(normalizeName));
    const got = new Set((extraction.present_characters ?? []).map(normalizeName));
    let tp = 0;
    for (const name of got) if (expected.has(name)) tp += 1;
    const fp = got.size - tp;
    const fn = expected.size - tp;

    // A scene with no delta characters is not evidence about recall either
    // way. Scoring it as 1.0 inflates every average with free marks; scoring
    // it as 0 punishes a correct empty answer. It is n/a, and it is excluded.
    const recall = expected.size === 0 ? null : tp / expected.size;
    const precision = got.size === 0 ? null : tp / got.size;
    // The composite is defined only where there was something to find. A scene
    // with no delta is excluded rather than scored 1.0, or two thirds of the
    // set would be free marks.
    //
    // An EMPTY prediction against a non-empty expectation contributes precision
    // 0, not n/a. Precision over an empty set is undefined in the abstract, but
    // treating it as n/a and substituting 1.0 scored the do-nothing stub at
    // 0.250 — the harness paying out for returning nothing is the exact
    // failure this stub run exists to catch.
    const weighted =
      recall === null ? null : RECALL_WEIGHT * recall + PRECISION_WEIGHT * (precision ?? 0);

    scores.push({
      id: scene.id,
      tp, fp, fn, recall, precision, weighted,
      // Null, not false: an unlabelled mood is unmeasured, and the difference
      // between "unmeasured" and "wrong" is the difference between an honest
      // report and a misleading one.
      // Three distinct states, and collapsing any two of them lies:
      //   applicable + labelled   -> scored
      //   applicable + unlabelled -> awaiting a human, not a miss
      //   NOT applicable          -> excluded from accuracy, checked for
      //                              hallucination instead
      moodMatch:
        !label.mood_applicable || label.mood_tag === null
          ? null
          : extraction.mood_tag === label.mood_tag,
      moodApplicable: label.mood_applicable,
      expectedDelta: label.present_characters,
      predictedDelta: extraction.present_characters ?? [],
      cohort: cohortOf(scene),
      expectedMood: label.mood_tag,
      predictedMood: (extraction.mood_tag ?? null) as MoodTag | null,
      moodHallucinated: !label.mood_applicable && extraction.mood_tag != null,
      moodHallucinatedConfidently:
        !label.mood_applicable &&
        extraction.mood_tag != null &&
        (extraction.mood_confidence ?? 1) >= 0.5,
      schemaValid: schemaErrors.length === 0,
      schemaErrors,
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
      // ?? null, never ?? 0 — an extractor that reported no usage has not
      // told us the run was free, it has told us nothing.
      costUsd: usage?.costUsd ?? null,
      // The whole answer, not just the fields we score. See the write-out.
      extraction,
    });
  }
  return {
    scores,
    moodLabelled,
    moodExcluded,
    provenance: labelProvenance(labels.values()),
    corrections: correctionRateByCohort(scenes, labels),
    realPresent,
    realUnlabelled,
    total: scenes.length,
  };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

function table(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) row.forEach((c, i) => { widths[i] = Math.max(widths[i] ?? 0, c.length); });
  return rows.map((r) => r.map((c, i) => c.padEnd(widths[i] ?? 0)).join('  ').trimEnd()).join('\n');
}

/**
 * A rate ALWAYS carries its denominator.
 *
 * THREE SEPARATE BUGS IN THIS PROJECT HAVE BEEN ONE BUG: an honest numerator
 * over a wrong denominator. A bare `1.000` cannot be checked by a reader; a
 * `1.000 (8/8)` can, and `0.098 (8/82)` announces the problem in the number
 * itself. See §4 of docs/parser-design.md.
 */
export const formatRate = (v: number | null, n?: number, d?: number): string => {
  if (v === null) return 'n/a';
  const base = v.toFixed(3);
  return n === undefined || d === undefined ? base : `${base}  (${n}/${d})`;
};
const pct = formatRate;

export interface RunMeta {
  provider: ProviderName;
  model: string;
  promptVersion: string;
  batchSize: number;
  costUsd: number | null;
  latencyMs: number;
  ranAt: string;
}

/** Per-class mood, with denominators, and honest about small classes. */
export function perClassMood(scores: SceneScore[]): {
  tag: MoodTag; hit: number; n: number; measurable: boolean;
}[] {
  return MOOD_TAGS.map((tag) => {
    const mine = scores.filter((s) => s.moodApplicable && s.expectedMood === tag);
    const hit = mine.filter((s) => s.predictedMood === tag).length;
    return { tag, hit, n: mine.length, measurable: mine.length >= MIN_CLASS_N };
  });
}

export function formatReport(
  scores: SceneScore[],
  moodLabelled: number,
  moodExcluded: string[],
  provenance: LabelProvenance,
  corrections: ReturnType<typeof correctionRateByCohort>,
  total: number,
  realPresent: boolean,
  realUnlabelled: number,
  meta?: RunMeta,
  baselines?: { stub: number | null; majority: number | null },
): string {
  const out0: string[] = [];

  // ── Permanent header ────────────────────────────────────────────────────
  if (meta) {
    out0.push(
      table([
        ['provider', meta.provider],
        ['model', meta.model],
        ['prompt version', meta.promptVersion],
        [
          'batch size',
          meta.batchSize === 1
            ? '1  (ISOLATION CONTROL — no cross-scene contamination)'
            : `${meta.batchSize}  (production shape)`,
        ],
        ['cost', formatUsd(meta.costUsd)],
        ['latency', `${(meta.latencyMs / 1000).toFixed(1)}s`],
        ['ran at', meta.ranAt],
      ]),
      '',
    );
    if (meta.provider === 'fake') {
      // THE DEV DEFAULT IS `fake`, so this banner is the thing standing
      // between a forgotten --provider and a number somebody quotes. It has to
      // be impossible to skim past: the numbers below are arithmetic over
      // canned responses and are evidence about the HARNESS, not about any
      // model. See defaultProviderName() for why the default is what it is.
      out0.push(
        '╔══════════════════════════════════════════════════════════════════════╗',
        '║  THIS RUN USED THE FAKE PROVIDER. NO MODEL WAS CALLED.               ║',
        '║                                                                      ║',
        '║  Every quality figure below is arithmetic over canned responses.     ║',
        '║  They measure the harness. They measure NOTHING about a model, and   ║',
        '║  must not be quoted, recorded as a result, or compared with a run    ║',
        '║  that hit an API. No spend was incurred and none is recorded.        ║',
        '║                                                                      ║',
        '║  `fake` is the default when LLM_PROVIDER is unset, so seeing this    ║',
        '║  probably means you meant to pass --provider.                        ║',
        '╚══════════════════════════════════════════════════════════════════════╝',
        '',
      );
    } else if (meta.provider !== PRODUCTION_PROVIDER) {
      out0.push(
        `⚠ THIS EVAL RAN ON "${meta.provider}" AND PRODUCTION SHIPS "${PRODUCTION_PROVIDER}".`,
        '  Tuning on a model we do not ship is the specific mistake the --provider',
        '  flag exists to prevent. Nothing here is evidence about production until',
        `  it has been run with --provider ${PRODUCTION_PROVIDER}.`,
        '',
      );
    }
  }

  // Label provenance and the ceiling it defines.
  out0.push(
    table([
      ['mood labels drafted', String(provenance.drafted)],
      ['mood labels human-corrected', String(provenance.humanCorrected)],
      ['mood labels reviewed', `${provenance.reviewed} of ${provenance.applicable}`],
      ['draft-vs-reviewed agreement', formatAgreement(provenance)],
    ]),
    '',
  );
  if (provenance.agreementSuppressed === 'not-reviewed') {
    out0.push(
      '⚠ MOOD SCORE IS A REGRESSION DETECTOR, NOT A QUALITY MEASURE.',
      '  Every mood label is drafted and none has been human-reviewed. The score',
      '  below measures agreement with a draft, so it tracks CHANGE between runs',
      '  and says nothing about whether the labels are right. Do not quote it as',
      '  accuracy. Once labels are reviewed, mood accuracy is reported against the',
      '  draft-vs-reviewed agreement rate above, never against 1.0.',
      '',
    );
  } else if (provenance.agreementSuppressed === 'n-too-small') {
    out0.push(
      '⚠ THE HUMAN-MODEL CEILING IS NOT YET ESTIMABLE.',
      `  Review has begun — ${provenance.reviewed} label(s) reviewed, ${provenance.humanCorrected} corrected —`,
      `  but a ceiling built on that many observations is not a ceiling. It needs`,
      `  ${MIN_REVIEWED_FOR_AGREEMENT}. Until then the mood`,
      '  score below is still a REGRESSION DETECTOR: quote it as change between',
      '  runs, never as accuracy, and never against 1.0.',
      '',
    );
  }

  // Baselines, permanently, so every real number is read against them.
  if (baselines) {
    out0.push(
      table([
        ['BASELINE do-nothing stub', baselines.stub === null ? 'n/a' : baselines.stub.toFixed(3)],
        [
          'BASELINE majority class (balanced acc.)',
          baselines.majority === null ? 'n/a' : baselines.majority.toFixed(3),
        ],
      ]),
      '',
      '─'.repeat(72),
      '',
    );
  }

  const rows = [['SCENE', 'TP', 'FP', 'FN', 'RECALL', 'PREC', 'WEIGHTED', 'MOOD', 'SCHEMA', 'TOK', 'USD']];
  for (const s of scores) {
    rows.push([
      s.id,
      String(s.tp), String(s.fp), String(s.fn),
      pct(s.recall), pct(s.precision), pct(s.weighted),
      s.moodHallucinated
        ? (s.moodHallucinatedConfidently ? 'HALLUC!' : 'halluc')
        : !s.moodApplicable
          ? 'n/a'
          : s.moodMatch === null
            ? '-'
            : s.moodMatch
              ? 'hit'
              : 'MISS',
      s.schemaValid ? 'ok' : 'INVALID',
      String(s.inputTokens + s.outputTokens),
      s.costUsd === null ? 'unknown' : s.costUsd.toFixed(4),
    ]);
  }

  const scored = scores.filter((s) => s.weighted !== null);
  const tp = scores.reduce((n, s) => n + s.tp, 0);
  const fp = scores.reduce((n, s) => n + s.fp, 0);
  const fn = scores.reduce((n, s) => n + s.fn, 0);
  const microRecall = tp + fn === 0 ? null : tp / (tp + fn);
  const microPrecision = tp + fp === 0 ? null : tp / (tp + fp);
  const valid = scores.filter((s) => s.schemaValid).length;
  const tokens = scores.reduce((n, s) => n + s.inputTokens + s.outputTokens, 0);
  const cost = sumCost(scores.map((s) => s.costUsd));

  const out = [
    ...out0,
    table(rows),
    '',
    '─'.repeat(72),
    table([
      ['scenes', String(total)],
      ['delta characters', `${tp} tp   ${fp} fp   ${fn} fn`],
      [
        'DELTA RECALL (micro)',
        `${pct(microRecall, tp, tp + fn)}   — a miss is a person with no costume`,
      ],
      [
        'DELTA PRECISION (micro)',
        `${pct(microPrecision, tp, tp + fp)}   — an invention is a costume, a fitting and a budget line`,
      ],
      [
        `weighted score (recall ${RECALL_WEIGHT}, precision ${PRECISION_WEIGHT})`,
        scored.length === 0
          ? 'n/a — no scene in the set has a delta character'
          : (scored.reduce((n, s) => n + (s.weighted ?? 0), 0) / scored.length).toFixed(3),
      ],
      ['scenes with a delta to find', `${scores.filter((s) => s.tp + s.fn > 0).length} of ${total}`],
      ['schema validity', `${(valid / Math.max(1, total)).toFixed(3)}  (${valid}/${total})`],
      ['tokens', `${tokens}  (${(tokens / Math.max(1, total)).toFixed(0)} per scene)`],
      [
        'cost',
        cost === null
          ? formatUsd(null)
          : `$${cost.toFixed(4)}  ($${(cost / Math.max(1, total)).toFixed(5)} per scene)`,
      ],
    ]),
  ];

  // Mood, reported LOUDLY rather than as a silent zero.
  const applicable = total - moodExcluded.length;
  out.push('', '─'.repeat(72));

  // Exclusions first: a denominator that changed silently is a number nobody
  // can compare across runs.
  if (moodExcluded.length > 0) {
    out.push(
      `MOOD EXCLUSIONS: ${moodExcluded.length} of ${total} scenes cannot carry a mood ` +
        `and are excluded from accuracy.`,
      `  ${moodExcluded.join(', ')}`,
      '  An OMITTED slot holds a locked scene number and no content. Counting these as',
      '  misses would penalise the only correct answer, which is to decline.',
      `  Mood accuracy is measured over the remaining ${applicable}.`,
      '',
    );
  }

  // Hallucination is scored on exactly the scenes accuracy excludes, so the
  // exclusion cannot become a blind spot an extractor learns to exploit.
  const hallucinated = scores.filter((s) => s.moodHallucinated);
  const confident = scores.filter((s) => s.moodHallucinatedConfidently);
  if (moodExcluded.length > 0) {
    out.push(
      `MOOD HALLUCINATION RATE: ${pct(hallucinated.length / moodExcluded.length, hallucinated.length, moodExcluded.length)}  ` +
        `(${hallucinated.length}/${moodExcluded.length})` +
        `${confident.length > 0 ? `   CONFIDENT: ${confident.length}` : ''}`,
      '  A mood returned for a scene with nothing in it is a FAILURE, not a neutral',
      '  result — it is the model inventing rather than declining, and it is the first',
      '  thing that will show up as a wrong answer on a real script.',
      ...(hallucinated.length > 0 ? [`  hallucinated on: ${hallucinated.map((s) => s.id).join(', ')}`] : []),
      '',
    );
  }

  if (moodLabelled === 0) {
    out.push(
      'MOOD SCORING SKIPPED — no mood labels have been written.',
      '',
      `  mood_tag and mood_label are null in all ${total} label files, by design. They are`,
      '  written by the repo owner, not drafted here: mood is subjective, and a score',
      '  against labels the scorer wrote itself measures self-consistency, not',
      '  agreement. Until a human fills them in, this number does not exist — which is',
      '  a different statement from "the model scored 0".',
      '',
      `  Labelled: 0 of ${applicable} moodable scenes.`,
    );
  } else {
    const measurable = scores.filter((s) => s.moodMatch !== null);
    const hits = measurable.filter((s) => s.moodMatch === true).length;
    out.push(
      `MOOD top-1 agreement: ${pct(hits / Math.max(1, measurable.length), hits, measurable.length)}  ` +
        `(${hits}/${measurable.length})`,
      moodLabelled < applicable
        ? `  PARTIAL: ${moodLabelled} of ${applicable} moodable scenes are labelled; ` +
          `${applicable - moodLabelled} unlabelled and excluded.`
        : `  All ${applicable} moodable scenes are labelled.`,
    );
  }

  // Per-class mood, with denominators. A class under MIN_CLASS_N is printed
  // with its count and NOT given a percentage.
  if (moodLabelled > 0) {
    const perClass = perClassMood(scores);
    out.push('', '─'.repeat(72), 'MOOD BY CLASS');
    out.push(
      table([
        ['CLASS', 'HIT', 'N', 'ACCURACY'],
        ...perClass.map((c) => [
          c.tag,
          String(c.hit),
          String(c.n),
          c.n === 0
            ? 'NO SCENES — CANNOT MEASURE'
            : c.measurable
              ? (c.hit / c.n).toFixed(3)
              : `n=${c.n} < ${MIN_CLASS_N}  NOT MEASURABLE`,
        ]),
      ]),
    );
    const empty = perClass.filter((c) => c.n === 0).map((c) => c.tag);
    const thin = perClass.filter((c) => c.n > 0 && !c.measurable).map((c) => `${c.tag} (n=${c.n})`);
    if (empty.length > 0) {
      out.push(
        '',
        `⚠ ${empty.length} CLASS(ES) HAVE NO SCENES AT ALL: ${empty.join(', ')}.`,
        '  The eval cannot measure a class it never tests. The UI renders these,',
        '  so the product can be wrong about them with a green board.',
      );
    }
    if (thin.length > 0) {
      out.push(
        `⚠ Under n=${MIN_CLASS_N} and not measurable: ${thin.join(', ')}.`,
        '  One disagreement moves these by tens of points; a swing that size will',
        '  read as a regression when it is noise.',
      );
    }
    const balanced = balancedAccuracy(scores);
    out.push('', `BALANCED ACCURACY (mean of per-class recall): ${balanced === null ? 'n/a' : balanced.toFixed(3)}`);
  }

  // ── THREE COHORTS, NEVER MERGED ─────────────────────────────────────────
  const cohorts: Cohort[] = ['fixture', 'authored', 'real'];
  const metrics = cohorts.map((c) => cohortMetrics(scores, c));
  const fmt = (v: number | null): string => (v === null ? 'n/a' : v.toFixed(3));
  out.push(
    '',
    '─'.repeat(72),
    'BY COHORT — reported separately on purpose. A single merged number hides',
    'the only comparison that matters.',
    table([
      ['COHORT', 'N', 'RECALL', 'PREC', 'WEIGHTED', 'MOOD BAL', 'MOOD TOP1', 'SCHEMA'],
      ...metrics.map((m) => [
        m.cohort,
        String(m.n),
        fmt(m.recall), fmt(m.precision), fmt(m.weighted),
        fmt(m.moodBalanced), fmt(m.moodTop1), m.n === 0 ? 'n/a' : m.schemaValidity.toFixed(3),
      ]),
    ]),
  );

  const authored = metrics.find((m) => m.cohort === 'authored');
  const real = metrics.find((m) => m.cohort === 'real');
  if (realUnlabelled > 0 && (real === undefined || real.n === 0)) {
    out.push(
      '',
      `⚠ REAL COHORT PRESENT BUT UNLABELLED — ${realUnlabelled} scene(s) built, 0 labelled.`,
      '  The scenes exist in test/eval/real/ and cannot be scored until labels are',
      '  drafted into test/eval/real-labels/. Present-but-unlabelled is a DIFFERENT',
      '  state from absent, and the AUTHORED-MINUS-REAL GAP is unavailable in both.',
    );
  } else if (!realPresent || real === undefined || real.n === 0) {
    out.push(
      '',
      '⚠ REAL COHORT ABSENT, SYNTHETIC ONLY.',
      '  test/eval/real/ is gitignored and is not present here — expected in CI,',
      '  and expected on any machine without the client script. Two cohorts are',
      '  being reported, not three, and the AUTHORED-MINUS-REAL GAP cannot be',
      '  computed. Nothing below is evidence about real screenplay material.',
    );
  } else if (authored !== undefined) {
    const gap = authoredMinusReal(authored, real);
    out.push(
      '',
      'AUTHORED MINUS REAL — how optimistic the synthetic eval is.',
      '  Positive means the model-written scenes flatter. This is the only number',
      '  here that measures the instrument rather than the extractor.',
      table([
        ['METRIC', 'AUTHORED', 'REAL', 'GAP'],
        ['weighted', fmt(authored.weighted), fmt(real.weighted), fmt(gap['weighted'] ?? null)],
        ['delta recall', fmt(authored.recall), fmt(real.recall), fmt(gap['recall'] ?? null)],
        ['delta precision', fmt(authored.precision), fmt(real.precision), fmt(gap['precision'] ?? null)],
        ['mood balanced', fmt(authored.moodBalanced), fmt(real.moodBalanced), fmt(gap['moodBalanced'] ?? null)],
        ['mood top-1', fmt(authored.moodTop1), fmt(real.moodTop1), fmt(gap['moodTop1'] ?? null)],
        ['schema validity', authored.schemaValidity.toFixed(3), real.schemaValidity.toFixed(3),
          fmt(gap['schemaValidity'] ?? null)],
      ]),
    );
  }

  // Correction rate, printed BESIDE the gap because it qualifies the gap.
  const anyReviewed = (['fixture', 'authored', 'real'] as Cohort[])
    .some((c) => corrections[c].corrected > 0);
  out.push(
    '',
    'LABEL CORRECTION RATE BY COHORT — how much of the gap is the labelling.',
    table([
      ['COHORT', 'CORRECTED', 'LABELLED', 'RATE'],
      ...(['fixture', 'authored', 'real'] as Cohort[]).map((c) => [
        c,
        String(corrections[c].corrected),
        String(corrections[c].total),
        corrections[c].rate === null ? 'n/a' : corrections[c].rate.toFixed(3),
      ]),
    ]),
    anyReviewed
      ? '  CAVEAT: if the real cohort needed more correcting than the authored one,\n' +
        '  part of the authored-minus-real gap above is measuring LABEL QUALITY\n' +
        '  rather than extraction difficulty. Read the two numbers together.'
      : '  Nothing reviewed yet, so every rate is 0.000 by construction — that is\n' +
        '  an ABSENCE of review, not agreement. It becomes meaningful only after a\n' +
        '  human has been through the labels.',
  );

  const invalid = scores.filter((s) => !s.schemaValid);
  if (invalid.length > 0) {
    out.push('', '─'.repeat(72), `SCHEMA FAILURES (${invalid.length})`);
    for (const s of invalid.slice(0, 10)) out.push(`  ${s.id}: ${s.schemaErrors.join('; ')}`);
    if (invalid.length > 10) out.push(`  ... and ${invalid.length - 10} more`);
  }
  return out.join('\n');
}

/** Every metric, for one cohort. */
export interface CohortMetrics {
  cohort: Cohort;
  n: number;
  recall: number | null;
  precision: number | null;
  weighted: number | null;
  moodBalanced: number | null;
  moodTop1: number | null;
  schemaValidity: number;
}

export function cohortMetrics(scores: SceneScore[], cohort: Cohort): CohortMetrics {
  const mine = scores.filter((s) => s.cohort === cohort);
  const tp = mine.reduce((n, s) => n + s.tp, 0);
  const fp = mine.reduce((n, s) => n + s.fp, 0);
  const fn = mine.reduce((n, s) => n + s.fn, 0);
  const scored = mine.filter((s) => s.weighted !== null);
  const moodable = mine.filter((s) => s.moodMatch !== null);
  return {
    cohort,
    n: mine.length,
    recall: tp + fn === 0 ? null : tp / (tp + fn),
    precision: tp + fp === 0 ? null : tp / (tp + fp),
    weighted: scored.length === 0 ? null
      : scored.reduce((n, s) => n + (s.weighted ?? 0), 0) / scored.length,
    moodBalanced: balancedAccuracy(mine),
    moodTop1: moodable.length === 0 ? null
      : moodable.filter((s) => s.moodMatch === true).length / moodable.length,
    schemaValidity: mine.length === 0 ? 0
      : mine.filter((s) => s.schemaValid).length / mine.length,
  };
}

/**
 * THE AUTHORED-MINUS-REAL GAP.
 *
 * A first-class result, and more useful than any single score in the table.
 * The authored scenes are model-written and share a model's habits; the real
 * ones do not. The distance between them IS the answer to "how optimistic is
 * our synthetic eval", and it is the only number here that measures the
 * instrument rather than the extractor.
 *
 * Positive means the synthetic set flatters. Large and positive means a score
 * on synthetic scenes should not be quoted for production at all.
 */
export function authoredMinusReal(
  authored: CohortMetrics,
  real: CohortMetrics,
): Record<string, number | null> {
  const diff = (a: number | null, b: number | null): number | null =>
    a === null || b === null ? null : a - b;
  return {
    weighted: diff(authored.weighted, real.weighted),
    recall: diff(authored.recall, real.recall),
    precision: diff(authored.precision, real.precision),
    moodBalanced: diff(authored.moodBalanced, real.moodBalanced),
    moodTop1: diff(authored.moodTop1, real.moodTop1),
    schemaValidity: authored.schemaValidity - real.schemaValidity,
  };
}

// ---------------------------------------------------------------------------
// Baselines — permanent header rows. Every real number is read against these.
// ---------------------------------------------------------------------------

/**
 * BALANCED accuracy, not plain accuracy.
 *
 * The label distribution is skewed — `tense` alone is 14 of 44 — so a
 * predictor that answers "tense" every time scores 0.318 on plain accuracy and
 * looks like it knows something. Balanced accuracy is the mean of the per-class
 * recalls, which scores that same predictor at 1/7 and makes the skew visible
 * instead of flattering.
 */
export function balancedAccuracy(scores: SceneScore[]): number | null {
  const byClass = new Map<MoodTag, { hit: number; total: number }>();
  for (const s of scores) {
    if (!s.moodApplicable || s.expectedMood === null) continue;
    const cell = byClass.get(s.expectedMood) ?? { hit: 0, total: 0 };
    cell.total += 1;
    if (s.predictedMood === s.expectedMood) cell.hit += 1;
    byClass.set(s.expectedMood, cell);
  }
  if (byClass.size === 0) return null;
  let sum = 0;
  for (const cell of byClass.values()) sum += cell.hit / cell.total;
  return sum / byClass.size;
}

/** The stub: returns nothing. Floor of the scale. */
export const stubExtractor: Extractor = async () => ({ extraction: {} });

/**
 * The majority-class predictor: always answers the commonest mood.
 *
 * The second permanent baseline, and the more useful of the two. A model that
 * cannot beat it has learned the prior and nothing else, and on a skewed set
 * that is easy to do by accident and hard to notice.
 */
export async function majorityClassExtractor(): Promise<Extractor> {
  const { labels } = await loadEvalSet();
  const counts = new Map<MoodTag, number>();
  for (const label of labels.values()) {
    if (!label.mood_applicable || label.mood_tag === null) continue;
    counts.set(label.mood_tag, (counts.get(label.mood_tag) ?? 0) + 1);
  }
  let majority: MoodTag = MOOD_TAGS[0];
  let best = -1;
  for (const [tag, n] of counts) if (n > best) { majority = tag; best = n; }
  return async () => ({
    extraction: {
      present_characters: [],
      background_count: 0,
      setting_type: 'Unknown',
      weather: null,
      continuity_notes: [],
      costume_brief: 'Majority-class baseline.',
      mood_tag: majority,
      mood_label: majority,
      mood_confidence: 1,
    },
  });
}

/**
 * The stub. Returns nothing, costs nothing, and is the point of this run.
 *
 * It proves the harness reports honestly on an extractor that does no work:
 * schema validity 0, recall 0, mood skipped rather than zeroed. Any of those
 * coming back healthy would mean the scoring is generous somewhere.
 */
// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const RESULTS_DIR = path.join(HERE, 'results');
const REAL_DIR = path.join(HERE, 'real');

export type Cohort = 'fixture' | 'authored' | 'real';

/** Which cohort a scene belongs to. Never merged into one number. */
export function cohortOf(scene: EvalScene): Cohort {
  return scene.source.kind;
}

interface StoredRun {
  meta: RunMeta;
  weighted: number | null;
  balanced: number | null;
  schemaValidity: number;
  refFailures: number;
  promptVersion: string;
  firstAttemptValidity: number;
  repairRate: number;
  costPerScene: number | null;
  tokensPerScene: number;
  deltaRecall: number | null;
  deltaPrecision: number | null;
}

interface Collected {
  costUsd: number | null;
  latencyMs: number;
  firstAttemptValid: number;
  repaired: number;
  attempted: number;
  /** Scene id -> why the PROVIDER failed, as opposed to bad model output. */
  providerErrors: Map<string, string>;
  refFailures: string[];
  cleanupRoster: number;
  cleanupDuplicates: number;
  degenerateBatches: number;
  batchSize: number;
  tokens: { input: number; output: number };
  /** Prompt characters this run sent, for the estimator-error figure. */
  promptChars: number;
}

/**
 * Run every scene through the provider ONCE, batched, then serve the results
 * back per scene.
 *
 * The scorer's interface is per-scene, but the shipping shape is batched — one
 * call per eight scenes with the prompt prefix amortised. Calling the adapter
 * once per scene would test a path we do not ship and burn 56 requests against
 * a 20/day quota to do it.
 */
async function batchedExtractor(
  name: ProviderName,
  model: string | undefined,
  batchSize: number,
  promptVersion: PromptVersion,
  scenes: EvalScene[],
  collected: Collected,
  maxCostUsd: number,
): Promise<{ extractor: Extractor; modelName: string }> {
  const provider = getProvider(name);
  const opts = {
    promptVersion,
    batchSize,
    ...(model === undefined ? {} : { model }),
    /**
     * THE HARD STOP. Reads REAL billed usage accumulated by the adapter, never
     * the --dry-run estimate. Throwing here unwinds out of the batch loop and
     * is caught at the top level, which records the spend and reports how far
     * the run got.
     */
    onBatchComplete: () => assertUnderCeiling(maxCostUsd),
  };
  const result = await provider.extract(scenes.map((s) => s.input), opts);
  collected.costUsd = result.costUsd;
  collected.latencyMs = result.latencyMs;
  collected.batchSize = batchSize;
  collected.tokens = { input: result.usage.inputTokens, output: result.usage.outputTokens };
  const extended = result as typeof result & {
    providerErrors?: Map<number, string>;
    refFailures?: string[];
    cleanup?: { rosterRepeats: number; duplicates: number };
    degenerateBatches?: number;
  };
  collected.refFailures = extended.refFailures ?? [];
  collected.cleanupRoster = extended.cleanup?.rosterRepeats ?? 0;
  collected.cleanupDuplicates = extended.cleanup?.duplicates ?? 0;
  collected.degenerateBatches = extended.degenerateBatches ?? 0;
  for (const [index, why] of extended.providerErrors ?? []) {
    collected.providerErrors.set(scenes[index]?.id ?? `#${index}`, why);
  }

  const byId = new Map<string, (typeof result.data)[number]>();
  scenes.forEach((scene, i) => byId.set(scene.id, result.data[i] ?? null));
  const bySlug = new Map<string, (typeof result.data)[number]>();
  scenes.forEach((scene, i) => bySlug.set(`${scene.input.slug}\u0000${i}`, result.data[i] ?? null));

  let cursor = 0;
  const extractor: Extractor = async () => {
    const outcome = result.data[cursor];
    const perScene = scenes.length === 0 ? 0 : 1 / scenes.length;
    cursor += 1;
    collected.attempted += 1;
    if (outcome && outcome.ok) {
      if (outcome.attempts === 1) collected.firstAttemptValid += 1;
      else collected.repaired += 1;
      return {
        extraction: outcome.value,
        usage: {
          inputTokens: Math.round(result.usage.inputTokens * perScene),
          outputTokens: Math.round(result.usage.outputTokens * perScene),
          costUsd: result.costUsd === null ? null : result.costUsd * perScene,
        },
      };
    }
    return {
      extraction: {},
      usage: {
        inputTokens: Math.round(result.usage.inputTokens * perScene),
        outputTokens: Math.round(result.usage.outputTokens * perScene),
        costUsd: result.costUsd === null ? null : result.costUsd * perScene,
      },
    };
  };
  void byId; void bySlug;
  return { extractor, modelName: provider.modelFor(opts) };
}

export async function runCli(argv: string[]): Promise<number> {
  loadDotEnv();
  let providerName: ProviderName | null = null;
  let model: string | undefined;
  let sideBySide = false;
  let dryRun = false;
  /**
   * Run only the first N scenes.
   *
   * A COST CONTROL, not a convenience. The first call against a new provider
   * should be small enough that being wrong about it is free — proving the
   * usage plumbing, the ledger and the ceiling on eight scenes costs a tenth of
   * a cent, and the same mistakes discovered on eighty-two cost the same tenth
   * of a cent plus the confidence that the numbers meant anything.
   *
   * Scores from a limited run are NOT comparable with a full one and the report
   * says so, because a partial eval that looks complete is the failure this
   * harness refuses everywhere else.
   */
  let limit: number | null = null;
  let maxCostUsd = DEFAULT_MAX_COST_USD;
  let batchSize = 8;
  let promptVersion: PromptVersion = PROMPT_VERSION;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--provider') {
      const value = argv[++i];
      if (
        value !== 'anthropic' && value !== 'openai' &&
        value !== 'fake' && value !== 'stub'
      ) {
        process.stderr.write('--provider must be anthropic | openai | fake | stub\n');
        return 1;
      }
      providerName = value === 'stub' ? null : value;
    } else if (arg === '--model') {
      model = argv[++i];
    } else if (arg === '--batch-size') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1) {
        process.stderr.write('--batch-size must be a positive integer\n');
        return 1;
      }
      batchSize = value;
    } else if (arg === '--prompt-version') {
      const value = argv[++i];
      if (!PROMPT_VERSIONS.includes(value as PromptVersion)) {
        process.stderr.write(`--prompt-version must be one of ${PROMPT_VERSIONS.join(' | ')}\n`);
        return 1;
      }
      promptVersion = value as PromptVersion;
    } else if (arg === '--compare') {
      sideBySide = true;
    } else if (arg === '--limit') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1) {
        process.stderr.write('--limit must be a positive integer\n');
        return 1;
      }
      limit = value;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--max-cost') {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value <= 0) {
        process.stderr.write('--max-cost must be a positive number of dollars\n');
        return 1;
      }
      maxCostUsd = value;
    }
  }

  // Baselines are computed every run, from the labels, with no network.
  const stubRun = await scoreExtractor(stubExtractor);
  const majority = await scoreExtractor(await majorityClassExtractor());
  const baselines = {
    stub: stubRun.scores.filter((s) => s.weighted !== null).length === 0
      ? null
      : stubRun.scores.reduce((n, s) => n + (s.weighted ?? 0), 0) /
        stubRun.scores.filter((s) => s.weighted !== null).length,
    majority: balancedAccuracy(majority.scores),
  };

  if (providerName === null) {
    const { scores, moodLabelled, moodExcluded, provenance, total } = stubRun;
    process.stdout.write(
      `${formatReport(scores, moodLabelled, moodExcluded, provenance, stubRun.corrections, total, stubRun.realPresent, stubRun.realUnlabelled, undefined, baselines)}\n`,
    );
    if (sideBySide) process.stdout.write(`\n${await renderComparison()}\n`);
    return 0;
  }

  if (dryRun) {
    /**
     * --dry-run IS ADVISORY. It makes ZERO api calls and projects from an
     * ESTIMATE. `--max-cost` is the actual guard and it reads real billed
     * usage. The estimate is allowed to be approximate PRECISELY BECAUSE the
     * hard stop is exact — do not promote this into a gate, and do not make the
     * stop read this number.
     */
    if (providerName !== 'openai') {
      process.stderr.write(
        `--dry-run needs a priced provider; "${providerName}" has no PRICES table.\n` +
          '  A projection with no prices behind it would print $0.0000, which is\n' +
          '  indistinguishable from free. Cost unknown is never cost zero.\n',
      );
      return 1;
    }
    const { scenes: allScenes } = await loadEvalSet();
    const scenes = applyLimit(allScenes, limit);
    const provider = getProvider(providerName);
    const chosen = provider.modelFor({ promptVersion, batchSize, ...(model ? { model } : {}) });
    const price = PRICES[chosen as OpenAiModel];

    // CHUNK EXACTLY AS THE REAL RUN DOES, so the projection counts the same
    // prompt text the same number of times. A projection built on one call and
    // multiplied would miss the per-batch system prompt entirely — which is the
    // largest repeated term there is.
    const { chars: inputChars, calls } = promptCharsFor(scenes, batchSize, promptVersion);
    const inputTokens = estimateTokensFromChars(inputChars);
    const outputTokens = MEASURED_OUTPUT_TOKENS_PER_SCENE * scenes.length;
    // Cached input is NOT projected. OpenAI caches automatically and we cannot
    // predict the hit rate offline; assuming a hit would UNDER-predict cost,
    // and this estimator is biased to over-predict on purpose.
    const usd = costOf(chosen as OpenAiModel, { inputTokens, outputTokens });
    const usdBand = band(usd);
    const spent = totalSpent();

    process.stdout.write([
      '',
      'DRY RUN — no API call was made.',
      '',
      table([
        ['provider', providerName],
        ['model', chosen],
        ['scenes', String(scenes.length)],
        ['batch size', `${batchSize}  (${calls} calls)`],
        ['prompt version', promptVersion],
      ]),
      '',
      table([
        ['input tokens', `~${inputTokens.toLocaleString()}  (ESTIMATED, ±${PRINTED_BAND_PCT}%)`],
        ['output tokens', `~${outputTokens.toLocaleString()}  (${MEASURED_OUTPUT_TOKENS_PER_SCENE}/scene, measured)`],
        ['input rate', `$${price.input}/1M`],
        ['output rate', `$${price.output}/1M`],
        [
          'PROJECTED COST',
          `$${usd.toFixed(4)}   band $${usdBand.low.toFixed(4)} – $${usdBand.high.toFixed(4)}`,
        ],
      ]),
      '',
      `  The input figure is ESTIMATED, not tokenised. ${CHARS_PER_TOKEN.toFixed(1)} chars/token,`,
      `  calibrated on ${CALIBRATION.source}`,
      `  (${CALIBRATION.ranAt}, ${CALIBRATION.scenes} scenes; implied ${CALIBRATION.impliedRatio}, rounded down).`,
      `  ⚠ ${CALIBRATION.note}.`,
      '  The ratio is biased to OVER-predict cost, because a guard that',
      '  under-predicts is worse than one that over-predicts.',
      '',
      `  prices verified ${PRICES_VERIFIED_AT}. Cached input is not projected: the hit`,
      '  rate cannot be known offline, and assuming one would under-predict.',
      '',
      table([
        ['spent to date', `$${spent.toFixed(4)}  (spend ledger)`],
        ['this run would add', `~$${usd.toFixed(4)}`],
      ]),
      '',
    ].join('\n'));
    return 0;
  }

  const collected: Collected = {
    costUsd: 0, latencyMs: 0, firstAttemptValid: 0, repaired: 0, attempted: 0,
    providerErrors: new Map<string, string>(), refFailures: [],
    cleanupRoster: 0, cleanupDuplicates: 0, degenerateBatches: 0, batchSize,
    tokens: { input: 0, output: 0 },
    promptChars: 0,
  };
  let run;
  /**
   * Resolved BEFORE the run, not after.
   *
   * It used to be assigned from the extractor's return value, which never
   * arrives when --max-cost aborts — so the two aborted runs in the ledger
   * recorded their model as "(unknown)" while billing real money. A spend
   * record that cannot say what it bought is most of the way to no record.
   *
   * modelFor() also THROWS on an unknown id, so resolving here moves that
   * refusal before the first request rather than after it.
   */
  let modelName = getProvider(providerName).modelFor({
    promptVersion, batchSize, ...(model === undefined ? {} : { model }),
  });
  let sceneCount = 0;
  // Module-scoped, so a previous run in the same process cannot leak into this
  // one's ceiling check. Same reasoning as the pacing clock.
  resetUsage();
  try {
    const { scenes: allScenes } = await loadEvalSet();
    const scenes = applyLimit(allScenes, limit);
    sceneCount = scenes.length;
    // Same helper the dry-run projects from, so the estimator error below
    // compares like with like.
    collected.promptChars = promptCharsFor(scenes, batchSize, promptVersion).chars;
    const built = await batchedExtractor(
      providerName, model, batchSize, promptVersion, scenes, collected, maxCostUsd,
    );
    modelName = built.modelName;
    run = await scoreExtractor(built.extractor, new Set(scenes.map((sc) => sc.id)));
  } catch (error) {
    if (error instanceof CostCeilingExceeded) {
      /**
       * THE HARD STOP FIRED. Report what was spent and how far it got, then
       * stop — a partial eval printed as a complete one is worse than no eval,
       * and the same rule applies whether the run died on a missing key or on a
       * budget. The spend is still recorded: the money left the account whether
       * or not the run finished.
       */
      const used = currentUsage();
      appendLedger({
        at: new Date().toISOString(),
        provider: providerName,
        model: modelName,
        scenes: Math.min(used.calls * collected.batchSize, sceneCount),
        inputTokens: used.inputTokens,
        cachedInputTokens: used.cachedInputTokens,
        outputTokens: used.outputTokens,
        reasoningTokens: used.reasoningTokens,
        usd: used.usd,
        abortedAtScene: Math.min(used.calls * collected.batchSize, sceneCount),
      });
      process.stderr.write(
        `\n⛔ COST CEILING REACHED — RUN ABORTED\n\n` +
          `  spent          $${used.usd.toFixed(4)}\n` +
          `  ceiling        ${formatCeiling(maxCostUsd)}   (--max-cost)\n` +
          `  scenes billed  ${Math.min(used.calls * collected.batchSize, sceneCount)} of ${sceneCount}` +
          '   (whole batches; a call in flight is already billed)\n' +
          `  calls made     ${used.calls}\n\n` +
          '  The ceiling reads REAL billed usage, not the --dry-run estimate, and is\n' +
          '  checked between batches — so it is crossed by at most one call, which is\n' +
          '  the tightest a client-side guard can honestly be.\n\n' +
          `  Cumulative spend to date: $${totalSpent().toFixed(4)}\n` +
          '  No scores are printed. A partial eval that looks complete is worse than\n' +
          '  no eval.\n',
      );
      return 1;
    }
    if (error instanceof ProviderUnavailableError) {
      process.stderr.write(
        `\nPROVIDER UNAVAILABLE: ${error.provider}\n  ${error.message}\n\n` +
          'Nothing was scored. No partial numbers are reported, because a partial\n' +
          'eval that looks like a complete one is worse than no eval.\n',
      );
      return 1;
    }
    throw error;
  }

  const meta: RunMeta = {
    provider: providerName,
    model: modelName,
    promptVersion,
    batchSize: collected.batchSize,
    costUsd: collected.costUsd,
    latencyMs: collected.latencyMs,
    ranAt: new Date().toISOString(),
  };
  /**
   * ACTUAL BESIDE PROJECTED, and the estimator's error as a percentage.
   *
   * This is what makes the estimator self-correcting rather than a constant
   * somebody adjusts by feel. If the printed error is consistently large and in
   * one direction, CHARS_PER_TOKEN needs re-deriving — and after the first real
   * OpenAI run it should be re-derived regardless, since the calibration source
   * is a different tokenizer. See src/estimate.ts.
   */
  const used = currentUsage();
  if (providerName === 'openai' && used.calls > 0) {
    const projectedInput = estimateTokensFromChars(collected.promptChars);
    const errPct = used.inputTokens === 0
      ? null
      : ((projectedInput - used.inputTokens) / used.inputTokens) * 100;
    appendLedger({
      at: meta.ranAt,
      provider: providerName,
      model: modelName,
      // Scenes actually SENT. With --limit this differs from the eval set size,
      // and a ledger that records 82 for a run of 8 misstates what was bought.
      scenes: sceneCount,
      inputTokens: used.inputTokens,
      cachedInputTokens: used.cachedInputTokens,
      outputTokens: used.outputTokens,
      reasoningTokens: used.reasoningTokens,
      usd: used.usd,
    });
    process.stdout.write(
      `\n${table([
        ['ACTUAL cost (from usage)', `$${used.usd.toFixed(4)}`],
        ['input tokens, actual', used.inputTokens.toLocaleString()],
        ['  of which cached', `${used.cachedInputTokens.toLocaleString()}  (billed at the cached rate)`],
        ['output tokens, actual', used.outputTokens.toLocaleString()],
        // Billed as output and ALREADY INCLUDED in the line above. Its own row
        // so a blowup driven by reasoning is visible WHILE it happens, rather
        // than only afterwards as "output got big".
        ['  of which reasoning', `${used.reasoningTokens.toLocaleString()}  (billed as output, included above)`],
        ['input tokens, estimated', `~${projectedInput.toLocaleString()}  (±${PRINTED_BAND_PCT}% band)`],
        [
          'ESTIMATOR ERROR',
          errPct === null
            ? 'n/a'
            : `${errPct >= 0 ? '+' : ''}${errPct.toFixed(1)}%  ` +
              `(${errPct >= 0 ? 'over' : 'UNDER'}-predicted; ${CHARS_PER_TOKEN} chars/token)`,
        ],
        ['cost ceiling', `${formatCeiling(maxCostUsd)}  (--max-cost)`],
        ['CUMULATIVE SPEND', `$${totalSpent().toFixed(4)}  (spend ledger)`],
      ])}\n`,
    );
  }

  // BEFORE any score reaches stdout. See the function's header.
  assertScoredEqualsAttempted(run.scores.length, collected.attempted);

  process.stdout.write(
    `${formatReport(run.scores, run.moodLabelled, run.moodExcluded, run.provenance, run.corrections, run.total, run.realPresent, run.realUnlabelled, meta, baselines)}\n`,
  );
  process.stdout.write(
    `\n${table([
      ['schema valid, FIRST ATTEMPT',
        `${(collected.firstAttemptValid / Math.max(1, collected.attempted)).toFixed(3)}  ` +
        `(${collected.firstAttemptValid}/${collected.attempted})`],
      ['repaired on retry',
        `${(collected.repaired / Math.max(1, collected.attempted)).toFixed(3)}  ` +
        `(${collected.repaired}/${collected.attempted})`],
      ['latency, total', `${(collected.latencyMs / 1000).toFixed(1)}s`],
      ['latency, per scene', `${(collected.latencyMs / Math.max(1, collected.attempted) / 1000).toFixed(2)}s`],
      ['batch size', String(collected.batchSize)],
      ['PROVIDER errors (not model output)', String(collected.providerErrors.size)],
      ['scene_ref integrity failures', String(collected.refFailures.length)],
      [
        'stripped in code: roster repeats',
        `${collected.cleanupRoster}   — a RISING count means the prompt is drifting`,
      ],
      ['stripped in code: duplicates', String(collected.cleanupDuplicates)],
      [
        'degenerate batches retried at size 1',
        `${collected.degenerateBatches}   — a whole batch answering as one unit`,
      ],
    ])}\n`,
  );
  const budget = budgetReport();
  if (budget !== '') process.stdout.write(`\n${budget}\n`);
  if (collected.refFailures.length > 0) {
    process.stdout.write(
      `\n⚠ ${collected.refFailures.length} BATCH(ES) RETURNED THE WRONG SET OF SCENES.\n` +
        '  A batch that drops or duplicates a scene is a PROVIDER failure, not a\n' +
        '  quality signal — position alone cannot detect it, which is why every\n' +
        '  scene carries a scene_ref it must echo back:\n' +
        collected.refFailures.map((f) => `    ${f}`).join('\n') + '\n',
    );
  }
  if (collected.providerErrors.size > 0) {
    const kinds = new Map<string, number>();
    for (const why of collected.providerErrors.values()) {
      kinds.set(why, (kinds.get(why) ?? 0) + 1);
    }
    process.stdout.write(
      `\n⚠ ${collected.providerErrors.size} SCENE(S) FAILED IN THE CLIENT OR THE SERVICE,\n` +
        '  not in the model. These are NOT evidence about extraction quality and the\n' +
        '  schema-validity number above is not comparable until they are zero:\n' +
        [...kinds.entries()].map(([why, n]) => `    ${n} x ${why}`).join('\n') +
        '\n',
    );
  }

  const scored = run.scores.filter((s) => s.weighted !== null);
  const stored: StoredRun = {
    meta,
    weighted: scored.length === 0 ? null
      : scored.reduce((n, s) => n + (s.weighted ?? 0), 0) / scored.length,
    balanced: balancedAccuracy(run.scores),
    schemaValidity: run.scores.filter((s) => s.schemaValid).length / Math.max(1, run.total),
    refFailures: collected.refFailures.length,
    promptVersion,
    firstAttemptValidity: collected.firstAttemptValid / Math.max(1, collected.attempted),
    repairRate: collected.repaired / Math.max(1, collected.attempted),
    costPerScene:
      collected.costUsd === null ? null : collected.costUsd / Math.max(1, run.total),
    tokensPerScene:
      run.scores.reduce((n, s) => n + s.inputTokens + s.outputTokens, 0) / Math.max(1, run.total),
    deltaRecall: (() => {
      const tp = run.scores.reduce((n, s) => n + s.tp, 0);
      const fn = run.scores.reduce((n, s) => n + s.fn, 0);
      return tp + fn === 0 ? null : tp / (tp + fn);
    })(),
    deltaPrecision: (() => {
      const tp = run.scores.reduce((n, s) => n + s.tp, 0);
      const fp = run.scores.reduce((n, s) => n + s.fp, 0);
      return tp + fp === 0 ? null : tp / (tp + fp);
    })(),
  };
  await mkdir(RESULTS_DIR, { recursive: true });
  await writeFile(
    path.join(RESULTS_DIR, `${providerName}-${promptVersion}.json`),
    `${JSON.stringify(stored, null, 2)}\n`,
  );
  /**
   * Per-scene deltas AND THE WHOLE EXTRACTION, for diagnosing WHAT KIND of
   * error this is. "Two of three are invented" is not actionable; "it promotes
   * people mentioned in passing" is a prompt change.
   *
   * ── WHY THE FULL EXTRACTION IS KEPT, NOT JUST THE DELTA ──
   *
   * Twenty paid runs were scored, reported and discarded down to two arrays
   * per scene. Then a single hand-inspected response showed the model
   * returning `present_characters: []` for a scene and writing "Edie is
   * dressed for outdoor activity…" in `costume_brief` — it had found the
   * character and filed her in the wrong field.
   *
   * That is the difference between "the model cannot do this" and "the model
   * can do this and we are reading the wrong slot", which are different
   * problems with different fixes. Answering it across every run should have
   * cost nothing, and instead cost a fresh set of API calls, because the
   * evidence had been thrown away at write time.
   *
   * Storage is a few hundred KB per run. Re-running is money and time, and the
   * question you need the data for is by definition one you had not thought of
   * when you wrote the run out.
   */
  await writeFile(
    path.join(RESULTS_DIR, `${providerName}-${promptVersion}-deltas.json`),
    `${JSON.stringify(
      run.scores.map((s) => ({
        id: s.id, cohort: s.cohort,
        expectedDelta: s.expectedDelta, predictedDelta: s.predictedDelta,
        expectedMood: s.expectedMood, predictedMood: s.predictedMood,
        // The model's whole answer for this scene, so a later question can be
        // asked of it without buying the run again.
        extraction: s.extraction ?? null,
      })),
      null, 2,
    )}\n`,
  );
  process.stdout.write(`\n${await renderComparison()}\n`);
  return 0;
}

/** Every provider's last run, side by side. */
export async function renderComparison(): Promise<string> {
  let files: string[] = [];
  try {
    // Only run records. The per-scene delta dumps live here too and are not
    // StoredRun shaped — globbing them in crashed the comparison table.
    files = (await readdir(RESULTS_DIR))
      .filter((f) => f.endsWith('.json') && !f.endsWith('-deltas.json'))
      .sort();
  } catch {
    return 'PROVIDER COMPARISON: no runs recorded yet.';
  }
  if (files.length === 0) return 'PROVIDER COMPARISON: no runs recorded yet.';
  const runs: StoredRun[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(RESULTS_DIR, file), 'utf8')) as StoredRun;
    // A file in results/ that is not a scored run has no `meta`, and reading
    // through it threw AFTER a completed 82-scene run had already been paid
    // for — the numbers were on screen and the process died rendering a table
    // underneath them. Skipped LOUDLY rather than silently: a results directory
    // quietly dropping a run is the denominator hazard in another costume.
    if (parsed?.meta?.provider === undefined) { skipped.push(file); continue; }
    runs.push(parsed);
  }
  if (skipped.length > 0) {
    process.stderr.write(
      `\n⚠ ${skipped.length} file(s) in results/ are not scored runs and were skipped: ` +
        `${skipped.join(', ')}\n`,
    );
  }
  const rows = [[
    'PROVIDER', 'MODEL', 'PROMPT', 'BATCH', 'WEIGHTED', 'D-RECALL', 'D-PREC', 'BAL.ACC',
    'VALID-1ST', '$/SCENE',
  ]];
  for (const r of runs) {
    rows.push([
      r.meta.provider,
      r.meta.model.length > 34 ? `${r.meta.model.slice(0, 33)}…` : r.meta.model,
      r.meta.promptVersion,
      String(r.meta.batchSize ?? '?'),
      r.weighted === null ? 'n/a' : r.weighted.toFixed(3),
      (r.deltaRecall ?? null) === null ? 'n/a' : (r.deltaRecall as number).toFixed(3),
      (r.deltaPrecision ?? null) === null ? 'n/a' : (r.deltaPrecision as number).toFixed(3),
      r.balanced === null ? 'n/a' : r.balanced.toFixed(3),
      (r.firstAttemptValidity ?? 0).toFixed(3),
      r.costPerScene === null ? 'unknown' : `$${r.costPerScene.toFixed(5)}`,
    ]);
  }
  const out = ['PROVIDER COMPARISON — last run per provider', table(rows)];
  if (!runs.some((r) => r.meta.provider === PRODUCTION_PROVIDER)) {
    out.push(
      '',
      `⚠ THE PRODUCTION PROVIDER "${PRODUCTION_PROVIDER}" HAS NEVER BEEN EVALUATED.`,
      '  Every number above is from a model we do not ship.',
    );
  }
  return out.join('\n');
}

export async function main(): Promise<number> {
  return runCli(process.argv.slice(2));
}

const invokedDirectly =
  process.argv[1] !== undefined && /run\.(ts|js|mts|mjs)$/.test(process.argv[1]);
if (invokedDirectly) process.exitCode = await main();
