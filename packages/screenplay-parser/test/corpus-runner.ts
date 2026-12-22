/**
 * Corpus harness.
 *
 * Parses every fixture in test/corpus/scripts/, diffs the result against the
 * hand-written expectation in test/corpus/expected/, and scores it.
 *
 * Two consumers share the logic in this file: the CLI at the bottom
 * (`pnpm corpus`) and the vitest wrapper in corpus.test.ts. They must never
 * drift, so all scoring lives here and the test file only asserts on it.
 *
 * The expected/ directory is the source of truth. Nothing in this file may
 * write to it — see assertNotExpectedDir().
 */

import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { parseScreenplay } from '../src/parse.js';
import { ParseError } from '../src/index.js';
import { decodeXmlEntities } from '../src/text-utils.js';
import type {
  HeaderStyle,
  ParseErrorCode,
  ParseResult,
  ParseWarningCode,
  Scene,
  SceneKind,
  SourceFormat,
} from '../src/index.js';

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CORPUS_DIR = path.join(HERE, 'corpus');
export const SCRIPTS_DIR = path.join(CORPUS_DIR, 'scripts');
export const EXPECTED_DIR = path.join(CORPUS_DIR, 'expected');
export const THRESHOLDS_FILE = path.join(CORPUS_DIR, 'thresholds.json');
export const OUT_DIR = path.join(HERE, 'corpus-out');

/**
 * Hard guard. Making a test pass by rewriting its expectation is the one
 * unforgivable move in this repo, so --update-snapshot is structurally
 * incapable of doing it rather than merely discouraged from it.
 */
export function assertNotExpectedDir(target: string): void {
  const rel = path.relative(EXPECTED_DIR, path.resolve(target));
  const inside = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  if (inside) {
    throw new Error(
      `REFUSING TO WRITE: ${target} is inside test/corpus/expected/. ` +
        'Expectations are hand-verified and may only be changed by a human. ' +
        'Snapshots go to test/corpus-out/.',
    );
  }
}

// ---------------------------------------------------------------------------
// Expectation shape
// ---------------------------------------------------------------------------

/**
 * A character expectation. A bare string is shorthand for a speaking,
 * physically present character — the overwhelmingly common case. The object
 * form exists for everything else, principally V.O.-only appearances, which
 * the string form cannot express at all.
 */
export type ExpectedCharacter =
  | string
  | { name: string; speaking?: boolean; physicallyPresent?: boolean };

export interface ResolvedCharacter {
  name: string;
  speaking: boolean;
  physicallyPresent: boolean;
}

export function resolveCharacter(entry: ExpectedCharacter): ResolvedCharacter {
  if (typeof entry === 'string') {
    return { name: normalizeCharacter(entry), speaking: true, physicallyPresent: true };
  }
  return {
    name: normalizeCharacter(entry.name),
    speaking: entry.speaking ?? true,
    physicallyPresent: entry.physicallyPresent ?? true,
  };
}

/** Composite key. A right name with wrong flags is not a match. */
export function characterKey(c: ResolvedCharacter): string {
  return `${c.name}|speaking=${c.speaking}|present=${c.physicallyPresent}`;
}

export interface ExpectedScene {
  displayNumber: string | null;
  slug: string;
  intExt: string | null;
  location: string | null;
  subLocation?: string | null;
  timeOfDay: string | null;
  /** What was printed in the time slot, before normalization/inheritance. */
  timeOfDayRaw?: string | null;
  /** True when timeOfDay was copied from the previous scene. */
  timeOfDayInherited?: boolean;
  /** Ordered location segments. Checked only when present. */
  locationParts?: string[];
  /** Other location(s) an intercut cuts to. Checked only when present. */
  intercutWith?: string[];
  /** Absent means 'standard'. */
  sceneKind?: SceneKind;
  /**
   * A revision mark was printed against some line of this scene. Checked only
   * when present, because most fixtures are not revised drafts — but where a
   * fixture's notes claim which scenes are marked, assert it on EVERY scene,
   * including the false ones. "Marked on 12A, 12B and 48 and on nothing else"
   * is two claims and only one of them is tested by listing the true ones.
   */
  revisionMarked?: boolean;
  omitted: boolean;
  characters: ExpectedCharacter[];
  /** Physical page index, 1-based. Checked only when present. */
  pageStart?: number;
  pageEnd?: number;
  /** Page number as printed. Checked only when present. */
  printedPageStart?: string | null;
  printedPageEnd?: string | null;
  /**
   * Scene length in eighths, checked with a tolerance of +/- 1.
   *
   * Populate ONLY where pagination is genuinely determinable from the
   * fixture. A hand-guessed eighths value is worse than no coverage: it
   * certifies arithmetic nobody actually verified. Absent means skip.
   */
  eighths?: number;
}

export interface ExpectedDoc {
  notes: string;
  sourceFormat: SourceFormat;
  expectedStyle: HeaderStyle;
  pageCount: number;
  scenes: ExpectedScene[];
  /**
   * Margin ROLES the document must produce, in points.
   *
   * Declared only where the column assignment is the thing under test. It was
   * added because a fixture cannot otherwise observe role assignment at all:
   * the runner compares SCENES, so a mechanism that only changes which column
   * is called what is invisible to it — and `corpus:mutate` correctly reported
   * the heading-column role as unguarded while the fixture built for it sat
   * there passing.
   *
   * Compared with the same 10.8pt tolerance the histogram buckets with.
   */
  expectedMargins?: Partial<Record<'heading' | 'action' | 'dialogue' | 'character' | 'parenthetical', number>>;
  mustNotSplitOn?: string[];
  mustWarn?: ParseWarningCode[];
  /** Writing systems the document should report, compared as a SET. */
  expectedLanguageHints?: string[];
  /**
   * Strings that must appear in NO scene body.
   *
   * Scene body is what a costume director reads and what later goes to the
   * model, so page furniture leaking into it is a product defect, not a
   * cosmetic one. This is also the only assertable consequence of the
   * (MORE)/(CONT'D) merge: the merge does not change the character roster —
   * names are deduplicated either way — it keeps the marker out of the body.
   */
  mustNotAppearInBody?: string[];
  /**
   * Every line the parser must classify as `super` — on-screen text that is
   * not spoken — compared as an exact SET, in no particular order.
   *
   * Asserted separately from the roster because the roster alone is too weak a
   * guard. A change that merely stopped calling these lines characters would
   * satisfy the cast list while destroying the distinction; they would land in
   * action prose, and the scene panel would print a superimposed date as
   * narration. The type is the thing being claimed, so the type is what is
   * asserted.
   */
  expectedSupers?: string[];
  /**
   * This fixture must FAIL to parse with this ParseError code. Used for
   * inputs where no useful result exists — an empty document, a scanned PDF.
   */
  expectError?: ParseErrorCode;

  /**
   * Assert this fixture parses to the SAME ParseResult as another fixture.
   *
   * The PDF adversarial fixtures each render text-standard.txt through a
   * different pathology — fragmented runs, irregular leading, NDA watermarks,
   * encryption. Their correct output is, by construction, exactly what the
   * text twin produces.
   *
   * Four hand-written copies of one expectation would drift apart silently,
   * and the drift would be invisible because each copy still passes on its
   * own. One identity assertion cannot drift. It is also STRONGER than four
   * copies: it compares every field of every scene and the whole character
   * roster, not the handful of fields an expectation lists.
   *
   * `except` names the fields that legitimately differ — the format, the
   * pagination a PDF has and a text file does not, and the warnings a
   * pathology raises.
   */
  identicalTo?: { fixture: string; except?: string[] };

  /** Options passed to the main parse. For an encrypted fixture, the password. */
  parseOptions?: { password?: string; maxPages?: number };

  /**
   * Additional parses that must THROW. Each runs separately with its own
   * options — "we need a password" and "that password was wrong" are different
   * messages to a user and must be distinguishable.
   */
  expectedErrors?: { options: { password?: string }; code: ParseErrorCode }[];
}

export interface Fixture {
  name: string;
  scriptPath: string;
  expectedPath: string;
  expected: ExpectedDoc;
  /** Source text, or null for binary formats (pdf). */
  sourceText: string | null;
  /**
   * mustNotSplitOn entries that match NO line in the source file.
   *
   * Collected at load time and reported as hard failures. An assertion that
   * cannot fire is worse than no assertion: it occupies a slot in the table
   * and reads as coverage while guarding nothing.
   */
  unresolvedMustNotSplit: string[];
}

/**
 * The set of trimmed source lines a mustNotSplitOn entry may resolve against.
 *
 * For text and fountain that is simply the trimmed lines. For fdx the printed
 * line is wrapped in markup — the raw line is `<Text>CUT TO:</Text>` — and the
 * assertion is about what is printed, so the inner text of every Text element
 * is added too.
 */
export function sourceAssertionLines(scriptPath: string, source: string): Set<string> {
  const out = new Set<string>();
  for (const raw of source.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed) out.add(trimmed);
  }
  if (scriptPath.endsWith('.fdx')) {
    for (const match of source.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/g)) {
      const trimmed = decodeXmlEntities(match[1] ?? '').trim();
      if (trimmed) out.add(trimmed);
    }
  }
  return out;
}

export interface Thresholds {
  fdx: number;
  fountain: number;
  text: number;
  pdf: number;
  overall: number;
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

/**
 * Fold a slug to a comparison key: uppercase, unicode dashes to ASCII hyphen,
 * whitespace collapsed, trailing punctuation dropped.
 *
 * Deliberately conservative. This exists to absorb typography, not to paper
 * over parsing differences — anything more aggressive would let a wrong slug
 * score as correct.
 */
export function normalizeSlug(slug: string): string {
  return slug
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
    .trim();
}

/** Collapse runs of whitespace to single spaces and trim. Nothing else. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Uppercase, strip punctuation, collapse whitespace. Mirrors
 * SceneCharacter.normalized.
 *
 * Punctuation is stripped by Unicode letter/number class, NOT by `[^A-Z0-9]`.
 * An ASCII-only class erases every Devanagari cue in text-scene-keyword.txt to
 * the empty string, silently scoring a whole fixture's characters as matching
 * each other.
 *
 * Combining marks are KEPT and the name is NFC, as in the parser's
 * `normalizeCharacterName`. Written out here rather than imported: with the
 * parser's function as the oracle, mutating it out would blind the scoring in
 * the same stroke, and two Indic names differing only in a vowel sign would
 * still score as one.
 */
export function normalizeCharacter(cue: string): string {
  return cue
    .normalize('NFC')
    // ZWNJ and ZWJ choose a glyph, not a letter: one name typed with and
    // without one is one person (the parser's dropJoiners).
    .replace(/[\u200C\u200D]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Key a list of slugs by (normalized slug, ordinal among identical slugs).
 *
 * Slug alone is not a key: fdx-standard.fdx contains four scenes reading
 * "INT. WAR ROOM - NIGHT". Without the ordinal, a parser that found one of
 * the four would score four true positives.
 */
export function sceneKeys(slugs: string[]): string[] {
  const seen = new Map<string, number>();
  return slugs.map((slug) => {
    const norm = normalizeSlug(slug);
    const ordinal = seen.get(norm) ?? 0;
    seen.set(norm, ordinal + 1);
    return `${norm}#${ordinal}`;
  });
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface Prf {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

export function prf(tp: number, fp: number, fn: number): Prf {
  if (tp + fp + fn === 0) {
    // Nothing expected and nothing predicted. Vacuously perfect.
    return { tp, fp, fn, precision: 1, recall: 1, f1: 1 };
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

export function sumPrf(parts: Prf[]): Prf {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const p of parts) {
    tp += p.tp;
    fp += p.fp;
    fn += p.fn;
  }
  return prf(tp, fp, fn);
}

export type HardFailureKind =
  | 'parse_error'
  | 'must_not_split'
  | 'must_warn'
  | 'display_number'
  | 'slug_verbatim'
  | 'page_break_evidence'
  | 'unresolvable_assertion'
  | 'body_contamination'
  | 'super_classification'
  | 'not_identical'
  | 'expected_error_case'
  | 'expected_error';

export interface HardFailure {
  kind: HardFailureKind;
  detail: string;
  /** boundaryRuleId of the scene that caused a must_not_split violation. */
  ruleId?: string;
  /** The offending line as printed in the source. */
  line?: string;
}

export interface Mismatch {
  kind: 'missing_scene' | 'extra_scene' | 'field' | 'character';
  key: string;
  detail: string;
  ruleId?: string;
  line?: string;
}

export interface FixtureReport {
  name: string;
  format: SourceFormat;
  expectedSceneCount: number;
  predictedSceneCount: number;
  boundary: Prf;
  character: Prf;
  hardFailures: HardFailure[];
  mismatches: Mismatch[];
  parseError: string | null;
  passed: boolean;
}

/**
 * Score one already-parsed document against its expectation.
 *
 * Character scoring is micro-averaged over the whole document, and unmatched
 * scenes are NOT skipped: an expected scene the parser missed contributes all
 * of its characters as false negatives, and a scene the parser invented
 * contributes all of its characters as false positives. Scoring only matched
 * scenes would let a parser that found 1 of 20 scenes report a perfect
 * character F1.
 */
export function scoreResult(
  expected: ExpectedDoc,
  result: ParseResult,
  source = '',
): {
  boundary: Prf;
  character: Prf;
  hardFailures: HardFailure[];
  mismatches: Mismatch[];
} {
  const hardFailures: HardFailure[] = [];
  const mismatches: Mismatch[] = [];

  if (expected.pageCount !== result.pageCount) {
    mismatches.push({
      kind: 'field',
      key: '<document>',
      detail: `pageCount: expected ${expected.pageCount}, got ${result.pageCount}`,
    });
  }
  if (expected.expectedStyle !== result.profile.style) {
    mismatches.push({
      kind: 'field',
      key: '<document>',
      detail: `style: expected "${expected.expectedStyle}", got "${result.profile.style}"`,
    });
  }

  if (expected.expectedMargins !== undefined) {
    for (const [role, want] of Object.entries(expected.expectedMargins)) {
      const got = result.profile.margins?.[role as 'action'] ?? null;
      const ok = got !== null && Math.abs(got - (want as number)) <= 10.8;
      if (!ok) {
        mismatches.push({
          kind: 'field',
          key: '<margins>',
          detail: `${role}: expected ${String(want)}pt, got ${got === null ? 'null' : `${got}pt`}`,
        });
      }
    }
  }

  // --- hard assertion: text page breaks need evidence ----------------------
  // Page boundaries in text mode come only from a form feed or from page
  // furniture. A lines-per-page guess silently corrupts every page range and
  // every eighths figure downstream, so it is a hard failure, not a warning.
  if (expected.sourceFormat === 'text' && result.pageCount > 1) {
    const hasFormFeed = source.includes('\f');
    const hasFurniture = result.lines.some((l) => l.type === 'page_furniture');
    if (!hasFormFeed && !hasFurniture) {
      hardFailures.push({
        kind: 'page_break_evidence',
        detail:
          `pageCount ${result.pageCount} > 1 but the source contains no form feed ` +
          'and no line was classified page_furniture. Text-mode page breaks may only ' +
          'derive from \\f or from page furniture, never from a lines-per-page count.',
      });
    }
  }

  const expectedKeys = sceneKeys(expected.scenes.map((s) => s.slug));
  const predictedKeys = sceneKeys(result.scenes.map((s) => s.slug));

  const expectedByKey = new Map<string, ExpectedScene>();
  expectedKeys.forEach((k, i) => {
    const scene = expected.scenes[i];
    if (scene) expectedByKey.set(k, scene);
  });

  const predictedByKey = new Map<string, Scene>();
  predictedKeys.forEach((k, i) => {
    const scene = result.scenes[i];
    if (scene) predictedByKey.set(k, scene);
  });

  // --- boundaries -----------------------------------------------------------
  let bTp = 0;
  let bFn = 0;
  for (const key of expectedByKey.keys()) {
    if (predictedByKey.has(key)) bTp += 1;
    else {
      bFn += 1;
      mismatches.push({ kind: 'missing_scene', key, detail: 'expected scene not produced' });
    }
  }
  let bFp = 0;
  for (const [key, scene] of predictedByKey) {
    if (!expectedByKey.has(key)) {
      bFp += 1;
      mismatches.push({
        kind: 'extra_scene',
        key,
        detail: 'scene produced but not expected',
        ruleId: scene.boundaryRuleId,
        line: result.lines[scene.lineStart]?.text,
      });
    }
  }
  const boundary = prf(bTp, bFp, bFn);

  // --- hard assertion: displayNumber ---------------------------------------
  // A scene number is a locked production identifier. Every department's
  // paperwork references it, so a wrong one propagates silently instead of
  // showing up as a missing scene. Hard failure whenever one is expected.
  for (const [key, exp] of expectedByKey) {
    if (exp.displayNumber === null) continue;
    const got = predictedByKey.get(key);
    if (!got) continue; // already counted as a missing scene
    if (got.displayNumber !== exp.displayNumber) {
      hardFailures.push({
        kind: 'display_number',
        detail: `${key}: expected displayNumber ${JSON.stringify(exp.displayNumber)}, got ${JSON.stringify(got.displayNumber)}`,
        ruleId: got.boundaryRuleId,
      });
    }
  }

  // --- hard assertion: slug is verbatim ------------------------------------
  // Scenes are PAIRED on the normalized slug, but the stored slug must be the
  // verbatim record of what is printed in the client's script — whitespace
  // collapse and nothing else. Normalization belongs in slugFingerprint and
  // in pairing, not in the value we hand back. Without this check a parser
  // could uppercase every heading in a title-case draft and still score 1.000.
  for (const [key, exp] of expectedByKey) {
    const got = predictedByKey.get(key);
    if (!got) continue;
    const want = collapseWhitespace(exp.slug);
    const have = collapseWhitespace(got.slug);
    if (want !== have) {
      hardFailures.push({
        kind: 'slug_verbatim',
        detail: `${key}: slug must be verbatim. Expected ${JSON.stringify(want)}, got ${JSON.stringify(have)}`,
        ruleId: got.boundaryRuleId,
      });
    }
  }

  // --- other field detail (reported, not scored) ---------------------------
  for (const [key, exp] of expectedByKey) {
    const got = predictedByKey.get(key);
    if (!got) continue;
    const checks: [string, unknown, unknown][] = [
      ['intExt', exp.intExt, got.intExt],
      ['location', exp.location, got.location],
      ['timeOfDay', exp.timeOfDay, got.timeOfDay],
      ['sceneKind', exp.sceneKind ?? ('standard' satisfies SceneKind), got.sceneKind],
      ['omitted', exp.omitted, got.omitted],
    ];
    if (exp.subLocation !== undefined) checks.push(['subLocation', exp.subLocation, got.subLocation]);
    if (exp.revisionMarked !== undefined) {
      checks.push(['revisionMarked', exp.revisionMarked, got.revisionMarked]);
    }
    if (exp.timeOfDayRaw !== undefined) checks.push(['timeOfDayRaw', exp.timeOfDayRaw, got.timeOfDayRaw]);
    if (exp.timeOfDayInherited !== undefined) {
      checks.push(['timeOfDayInherited', exp.timeOfDayInherited, got.timeOfDayInherited]);
    }
    if (exp.pageStart !== undefined) checks.push(['pageStart', exp.pageStart, got.pageStart]);
    if (exp.pageEnd !== undefined) checks.push(['pageEnd', exp.pageEnd, got.pageEnd]);
    if (exp.printedPageStart !== undefined) {
      checks.push(['printedPageStart', exp.printedPageStart, got.printedPageStart]);
    }
    if (exp.printedPageEnd !== undefined) {
      checks.push(['printedPageEnd', exp.printedPageEnd, got.printedPageEnd]);
    }
    // Array fields compare by content, so they go through JSON rather than
    // the identity comparison the strict list uses.
    if (exp.locationParts !== undefined) {
      checks.push([
        'locationParts',
        JSON.stringify(exp.locationParts),
        JSON.stringify(got.locationParts),
      ]);
    }
    if (exp.intercutWith !== undefined) {
      checks.push([
        'intercutWith',
        JSON.stringify(exp.intercutWith),
        JSON.stringify(got.intercutWith),
      ]);
    }
    // eighths is compared with a tolerance, so it cannot go through the
    // strict list above.
    if (exp.eighths !== undefined && Math.abs(got.eighths - exp.eighths) > 1) {
      mismatches.push({
        kind: 'field',
        key,
        detail: `eighths: expected ${exp.eighths} +/- 1, got ${got.eighths}`,
      });
    }
    for (const [field, want, have] of checks) {
      if (want !== have) {
        mismatches.push({
          kind: 'field',
          key,
          detail: `${field}: expected ${JSON.stringify(want)}, got ${JSON.stringify(have)}`,
        });
      }
    }
  }

  // --- characters -----------------------------------------------------------
  // Matching is on the COMPOSITE key (name, speaking, physicallyPresent), not
  // on the name alone. A character found under the right name but marked
  // physically present when they were V.O.-only is not a hit — that error
  // puts a costume on someone who is never on screen, so it has to cost both
  // a false positive and a false negative.
  const charParts: Prf[] = [];
  for (const [key, exp] of expectedByKey) {
    const want = new Set(exp.characters.map((c) => characterKey(resolveCharacter(c))));
    const got = predictedByKey.get(key);
    if (!got) {
      charParts.push(prf(0, 0, want.size));
      continue;
    }
    const have = new Set(
      got.characters.map((c) =>
        characterKey({
          name: normalizeCharacter(c.cue),
          speaking: c.speaking,
          physicallyPresent: c.physicallyPresent,
        }),
      ),
    );
    let tp = 0;
    for (const c of want) if (have.has(c)) tp += 1;
    const fn = want.size - tp;
    // One person the parser split in two inside this scene folds back into ONE
    // name in `have`, and would score as a hit. Each fold is a cast entry the
    // scene does not have: a false positive.
    const folded = got.characters.length - have.size;
    const fp = have.size - tp + folded;
    charParts.push(prf(tp, fp, fn));
    if (fn > 0 || fp > 0) {
      const missing = [...want].filter((c) => !have.has(c));
      const extra = [...have].filter((c) => !want.has(c));
      mismatches.push({
        kind: 'character',
        key,
        detail:
          `missing [${missing.join(', ')}] extra [${extra.join(', ')}]`
          + (folded > 0 ? ` split: ${folded} cast entr${folded === 1 ? 'y folds' : 'ies fold'} onto a name already counted` : ''),
      });
    }
  }
  for (const [key, scene] of predictedByKey) {
    if (expectedByKey.has(key)) continue;
    charParts.push(
      prf(
        0,
        new Set(
          scene.characters.map((c) =>
            characterKey({
              name: normalizeCharacter(c.cue),
              speaking: c.speaking,
              physicallyPresent: c.physicallyPresent,
            }),
          ),
        ).size,
        0,
      ),
    );
  }
  const character = sumPrf(charParts);

  // --- hard assertion: mustNotSplitOn --------------------------------------
  // Compared against the TRIMMED RAW SOURCE LINE at each boundary, not against
  // the reconstructed slug. The slug has already had forcing characters,
  // scene numbers and whitespace processed out of it, so an assertion written
  // against the printed line silently stops matching once the parser starts
  // doing its job — and a silent non-match reads as coverage.
  //
  // Every matching boundary is reported, not just the first.
  for (const forbidden of expected.mustNotSplitOn ?? []) {
    for (const scene of result.scenes) {
      const rawLine = result.lines[scene.lineStart]?.rawText?.trim() ?? '';
      if (rawLine === forbidden) {
        hardFailures.push({
          kind: 'must_not_split',
          detail: `scene ${scene.index} starts on forbidden line "${forbidden}"`,
          ruleId: scene.boundaryRuleId,
          line: rawLine,
        });
      }
    }
  }

  // --- hard assertion: furniture must not leak into scene bodies -----------
  for (const forbidden of expected.mustNotAppearInBody ?? []) {
    for (const scene of result.scenes) {
      if (!scene.body.includes(forbidden)) continue;
      hardFailures.push({
        kind: 'body_contamination',
        detail: `scene ${scene.index} (${JSON.stringify(scene.slug)}) has ${JSON.stringify(forbidden)} in its body`,
        ruleId: scene.boundaryRuleId,
      });
    }
  }

  // --- on-screen text that is not spoken -----------------------------------
  if (expected.expectedSupers !== undefined) {
    const want = [...new Set(expected.expectedSupers)].sort();
    const have = [...new Set(
      result.lines.filter((l) => l.type === 'super').map((l) => l.text),
    )].sort();
    if (want.join(' ') !== have.join(' ')) {
      const missing = want.filter((t) => !have.includes(t));
      const extra = have.filter((t) => !want.includes(t));
      hardFailures.push({
        kind: 'super_classification',
        detail:
          `super lines differ — ` +
          `${missing.length > 0 ? `not classified as super: ${JSON.stringify(missing)}; ` : ''}` +
          `${extra.length > 0 ? `wrongly classified as super: ${JSON.stringify(extra)}` : ''}`.trim(),
      });
    }
  }

  // --- language hints (reported, not scored) -------------------------------
  if (expected.expectedLanguageHints !== undefined) {
    const want = [...new Set(expected.expectedLanguageHints)].sort();
    const have = [...new Set(result.profile.detectedLanguageHints)].sort();
    if (want.join(',') !== have.join(',')) {
      mismatches.push({
        kind: 'field',
        key: '<document>',
        detail: `detectedLanguageHints: expected {${want.join(', ')}}, got {${have.join(', ')}}`,
      });
    }
  }

  // --- hard assertion: mustWarn --------------------------------------------
  const gotCodes = new Set(result.warnings.map((w) => w.code));
  for (const code of expected.mustWarn ?? []) {
    if (!gotCodes.has(code)) {
      hardFailures.push({ kind: 'must_warn', detail: `expected warning "${code}" was not raised` });
    }
  }

  return { boundary, character, hardFailures, mismatches };
}

/** Parse one fixture and score it. Never throws — a parse failure is a report. */
export async function runFixture(fixture: Fixture): Promise<{
  report: FixtureReport;
  result: ParseResult | null;
}> {
  const { expected } = fixture;
  const input =
    fixture.sourceText === null
      ? new Uint8Array(await readFile(fixture.scriptPath))
      : fixture.sourceText;

  const loadFailures: HardFailure[] = fixture.unresolvedMustNotSplit.map((entry) => ({
    kind: 'unresolvable_assertion' as const,
    detail:
      `mustNotSplitOn entry ${JSON.stringify(entry)} matches no line in ` +
      `${path.basename(fixture.scriptPath)}. It can never fire, so it guards nothing. ` +
      'Fix the entry to a trimmed line that exists in the source.',
  }));

  let result: ParseResult | null = null;
  let parseError: string | null = null;
  let parseErrorCode: string | null = null;
  try {
    result = await parseScreenplay(input, {
      format: expected.sourceFormat,
      ...(expected.parseOptions ?? {}),
    });
  } catch (error) {
    parseError = error instanceof Error ? error.message : String(error);
    if (error instanceof ParseError) parseErrorCode = error.code;
  }

  // Fixtures that are supposed to be unparseable. The failure IS the
  // expectation, so scoring 0 scenes against 0 expected scenes is correct.
  if (expected.expectError !== undefined) {
    const ok = parseErrorCode === expected.expectError;
    const detail = result
      ? `expected ParseError ${expected.expectError}, but the parse succeeded with ${result.scenes.length} scene(s)`
      : `expected ParseError ${expected.expectError}, got ${parseErrorCode ?? `a non-ParseError: ${parseError}`}`;
    return {
      result,
      report: {
        name: fixture.name,
        format: expected.sourceFormat,
        expectedSceneCount: 0,
        predictedSceneCount: result?.scenes.length ?? 0,
        boundary: prf(0, 0, 0),
        character: prf(0, 0, 0),
        hardFailures: ok ? loadFailures : [...loadFailures, { kind: 'expected_error', detail }],
        mismatches: [],
        parseError: ok ? null : parseError,
        passed: ok && loadFailures.length === 0,
      },
    };
  }

  if (!result) {
    const boundary = prf(0, 0, expected.scenes.length);
    const character = prf(
      0,
      0,
      expected.scenes.reduce(
        (n, s) => n + new Set(s.characters.map((c) => characterKey(resolveCharacter(c)))).size,
        0,
      ),
    );
    return {
      result: null,
      report: {
        name: fixture.name,
        format: expected.sourceFormat,
        expectedSceneCount: expected.scenes.length,
        predictedSceneCount: 0,
        boundary,
        character,
        hardFailures: [
          ...loadFailures,
          { kind: 'parse_error', detail: parseError ?? 'unknown parse failure' },
        ],
        mismatches: [],
        parseError,
        passed: false,
      },
    };
  }

  const scored = scoreResult(expected, result, typeof input === 'string' ? input : '');

  // Each expectedErrors entry is its own parse, asserted to throw exactly that
  // code.
  for (const expectation of expected.expectedErrors ?? []) {
    let thrown: string | null = null;
    try {
      await parseScreenplay(input, { format: expected.sourceFormat, ...expectation.options });
    } catch (error) {
      thrown = error instanceof ParseError ? error.code : `non-ParseError: ${String(error)}`;
    }
    if (thrown !== expectation.code) {
      scored.hardFailures.push({
        kind: 'expected_error_case',
        detail:
          `parsing with ${JSON.stringify(expectation.options)} should throw ` +
          `${expectation.code}, got ${thrown ?? 'no error'}`,
      });
    }
  }

  if (expected.identicalTo !== undefined) {
    const diffs = await compareToTwin(expected.identicalTo, result);
    for (const detail of diffs) scored.hardFailures.push({ kind: 'not_identical', detail });
  }
  return {
    result,
    report: {
      name: fixture.name,
      format: expected.sourceFormat,
      expectedSceneCount: expected.scenes.length,
      predictedSceneCount: result.scenes.length,
      boundary: scored.boundary,
      character: scored.character,
      hardFailures: [...loadFailures, ...scored.hardFailures],
      mismatches: scored.mismatches,
      parseError: null,
      passed:
        loadFailures.length === 0 &&
        scored.hardFailures.length === 0 &&
        scored.mismatches.length === 0 &&
        scored.boundary.f1 === 1 &&
        scored.character.f1 === 1,
    },
  };
}

/**
 * Deep-compare a result against another fixture's, ignoring excepted fields.
 *
 * Compares the WHOLE ParseResult, not a summary: every scene, every field,
 * every character with its flags. That is the point — a summary comparison
 * would miss exactly the regressions this is here to catch.
 */
export async function compareToTwin(
  spec: { fixture: string; except?: string[] },
  actual: ParseResult,
): Promise<string[]> {
  const except = new Set([
    ...(spec.except ?? []),
    // Never meaningful across a format boundary.
    'parserVersion',
    'sourceHash',
    'sourceName',
    'parseMs',
    'lines',
    'stats',
    'profile',
    'normalizedText',
    'truncated',
    'revision',
  ]);

  const entries = (await readdir(SCRIPTS_DIR)).filter((f) => !f.startsWith('.'));
  const twinFile = entries.find((f) => f.replace(/\.[^.]+$/, '') === spec.fixture);
  if (twinFile === undefined) return [`identicalTo names unknown fixture "${spec.fixture}"`];
  const twinPath = path.join(SCRIPTS_DIR, twinFile);
  const twinInput: string | Uint8Array = twinFile.endsWith('.pdf')
    ? new Uint8Array(await readFile(twinPath))
    : await readFile(twinPath, 'utf8');

  let twin: ParseResult;
  try {
    twin = await parseScreenplay(twinInput);
  } catch (error) {
    return [`identicalTo twin "${spec.fixture}" failed to parse: ${String(error)}`];
  }

  const diffs: string[] = [];
  if (twin.scenes.length !== actual.scenes.length) {
    diffs.push(`scene count: twin ${twin.scenes.length}, this ${actual.scenes.length}`);
  }
  const count = Math.min(twin.scenes.length, actual.scenes.length);
  for (let i = 0; i < count; i += 1) {
    const a = twin.scenes[i] as unknown as Record<string, unknown>;
    const b = actual.scenes[i] as unknown as Record<string, unknown>;
    for (const key of Object.keys(a)) {
      if (except.has(key)) continue;
      const left = JSON.stringify(a[key]);
      const right = JSON.stringify(b[key]);
      if (left !== right) {
        diffs.push(`scene ${i} field "${key}": twin ${left}, this ${right}`);
      }
    }
  }
  const roster = (r: ParseResult): string =>
    JSON.stringify(
      r.characters
        .map((c) => ({ ...c, cues: [...c.cues].sort() }))
        .sort((x, y) => x.normalized.localeCompare(y.normalized)),
    );
  if (!except.has('characters') && roster(twin) !== roster(actual)) {
    diffs.push('document character roster differs from twin');
  }
  return diffs.slice(0, 12);
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** Turn a shell-style glob into a RegExp. Supports * and ? only. */
export function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
}

export async function loadThresholds(): Promise<Thresholds> {
  return JSON.parse(await readFile(THRESHOLDS_FILE, 'utf8')) as Thresholds;
}

export async function loadFixtures(only?: string): Promise<Fixture[]> {
  const match = only ? globToRegExp(only) : null;
  const entries = (await readdir(SCRIPTS_DIR)).filter((f) => !f.startsWith('.')).sort();

  const fixtures: Fixture[] = [];
  for (const entry of entries) {
    const name = entry.replace(/\.[^.]+$/, '');
    if (match && !match.test(name)) continue;
    const expectedPath = path.join(EXPECTED_DIR, `${name}.json`);
    let expected: ExpectedDoc;
    try {
      expected = JSON.parse(await readFile(expectedPath, 'utf8')) as ExpectedDoc;
    } catch {
      throw new Error(
        `Fixture "${entry}" has no expectation at ${path.relative(CORPUS_DIR, expectedPath)}. ` +
          'Every script in the corpus must have a hand-written expected/*.json.',
      );
    }
    const scriptPath = path.join(SCRIPTS_DIR, entry);
    const isBinary = scriptPath.endsWith('.pdf');
    const sourceText = isBinary ? null : await readFile(scriptPath, 'utf8');

    // Resolve every mustNotSplitOn entry against the source NOW, so an
    // assertion that cannot fire is caught at load rather than passing
    // vacuously for the life of the fixture.
    const unresolvedMustNotSplit: string[] = [];
    if (sourceText !== null) {
      const candidates = sourceAssertionLines(scriptPath, sourceText);
      for (const forbidden of expected.mustNotSplitOn ?? []) {
        if (!candidates.has(forbidden)) unresolvedMustNotSplit.push(forbidden);
      }
    }

    fixtures.push({
      name,
      scriptPath,
      expectedPath,
      expected,
      sourceText,
      unresolvedMustNotSplit,
    });
  }
  return fixtures;
}

// ---------------------------------------------------------------------------
// Threshold evaluation
// ---------------------------------------------------------------------------

export interface ThresholdRow {
  bucket: string;
  f1: number;
  threshold: number;
  fixtures: number;
  ok: boolean;
}

/**
 * fdx and fountain are semantic formats: they tell us what every element is,
 * so anything short of a perfect score on an individual file is a bug in our
 * reader, not an inference failure. Those two are held to 1.0 per FILE, not
 * just in aggregate.
 */
const EXACT_FORMATS: SourceFormat[] = ['fdx', 'fountain'];

export function evaluateThresholds(
  reports: FixtureReport[],
  thresholds: Thresholds,
): { rows: ThresholdRow[]; exactFailures: FixtureReport[]; hardFailures: FixtureReport[] } {
  const rows: ThresholdRow[] = [];
  for (const format of ['fdx', 'fountain', 'text', 'pdf'] as const) {
    const inBucket = reports.filter((r) => r.format === format);
    if (inBucket.length === 0) continue;
    const agg = sumPrf(inBucket.map((r) => r.boundary));
    rows.push({
      bucket: format,
      f1: agg.f1,
      threshold: thresholds[format],
      fixtures: inBucket.length,
      ok: agg.f1 >= thresholds[format],
    });
  }
  const overall = sumPrf(reports.map((r) => r.boundary));
  rows.push({
    bucket: 'overall',
    f1: overall.f1,
    threshold: thresholds.overall,
    fixtures: reports.length,
    ok: overall.f1 >= thresholds.overall,
  });

  const exactFailures = reports.filter(
    (r) => EXACT_FORMATS.includes(r.format) && r.boundary.f1 < 1,
  );
  const hardFailures = reports.filter((r) => r.hardFailures.length > 0);
  return { rows, exactFailures, hardFailures };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

const pct = (n: number): string => n.toFixed(3);

/** True when nothing was expected and nothing predicted — the score is empty. */
const isVacuous = (p: Prf): boolean => p.tp + p.fp + p.fn === 0;

/**
 * Render one component of a score, or "n/a" when there was nothing to score.
 *
 * prf(0,0,0) is 1.0 by definition, but printing "1.000" on a row that also
 * says FAIL reads as a contradiction and will eventually be believed by
 * someone skimming. Vacuous is not perfect; it is empty.
 */
const cell = (p: Prf, pick: (p: Prf) => number): string => (isVacuous(p) ? 'n/a' : pct(pick(p)));

function table(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length);
    });
  }
  return rows
    .map((row) => row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd())
    .join('\n');
}

export function formatReport(
  reports: FixtureReport[],
  rows: ThresholdRow[],
  verbose: boolean,
): string {
  const out: string[] = [];

  const header = ['FIXTURE', 'FORMAT', 'SCENES', 'B-P', 'B-R', 'B-F1', 'C-F1', 'HARD', 'STATUS'];
  const body = reports.map((r) => [
    r.name,
    r.format,
    `${r.predictedSceneCount}/${r.expectedSceneCount}`,
    cell(r.boundary, (p) => p.precision),
    cell(r.boundary, (p) => p.recall),
    cell(r.boundary, (p) => p.f1),
    cell(r.character, (p) => p.f1),
    r.hardFailures.length === 0 ? '-' : String(r.hardFailures.length),
    r.passed ? 'PASS' : 'FAIL',
  ]);
  const rendered = table([header, ...body]).split('\n');
  const rule = '-'.repeat(Math.max(...rendered.map((l) => l.length)));
  out.push(rendered[0] ?? '', rule, ...rendered.slice(1), '');

  const boundaryTotal = sumPrf(reports.map((r) => r.boundary));
  const characterTotal = sumPrf(reports.map((r) => r.character));
  out.push('TOTALS');
  out.push(
    `  boundary   P ${cell(boundaryTotal, (p) => p.precision)}  R ${cell(boundaryTotal, (p) => p.recall)}  ` +
      `F1 ${cell(boundaryTotal, (p) => p.f1)}   (tp ${boundaryTotal.tp}  fp ${boundaryTotal.fp}  fn ${boundaryTotal.fn})`,
  );
  out.push(
    `  character  P ${cell(characterTotal, (p) => p.precision)}  R ${cell(characterTotal, (p) => p.recall)}  ` +
      `F1 ${cell(characterTotal, (p) => p.f1)}   (tp ${characterTotal.tp}  fp ${characterTotal.fp}  fn ${characterTotal.fn})`,
  );
  out.push('');

  out.push('THRESHOLDS (boundary F1)');
  out.push(
    table(
      rows.map((r) => [
        `  ${r.bucket}`,
        `${pct(r.f1)}`,
        `min ${r.threshold.toFixed(2)}`,
        `${r.fixtures} file${r.fixtures === 1 ? '' : 's'}`,
        r.ok ? 'ok' : 'FAIL',
      ]),
    ),
  );
  out.push('');

  const hard = reports.filter((r) => r.hardFailures.length > 0);
  if (hard.length > 0) {
    out.push('HARD FAILURES');
    for (const r of hard) {
      for (const f of r.hardFailures) {
        const bits = [`  ${r.name}`, `[${f.kind}]`, f.detail];
        if (f.ruleId) bits.push(`rule=${f.ruleId}`);
        if (f.line) bits.push(`line="${f.line}"`);
        out.push(bits.join(' '));
      }
    }
    out.push('');
  }

  if (verbose) {
    out.push('MISMATCHES');
    for (const r of reports) {
      if (r.mismatches.length === 0) continue;
      out.push(`  ${r.name}`);
      for (const m of r.mismatches) {
        const bits = [`    [${m.kind}]`, m.key, '-', m.detail];
        if (m.ruleId) bits.push(`rule=${m.ruleId}`);
        if (m.line) bits.push(`line="${m.line}"`);
        out.push(bits.join(' '));
      }
    }
    out.push('');
  }

  return out.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export interface CliOptions {
  verbose: boolean;
  only?: string;
  updateSnapshot: boolean;
  /** Debug: dump per-line classification for one file and exit. */
  classify?: string;
  /** Debug: dump reconstructed PDF lines with raw geometry and exit. */
  dumpLines?: string;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { verbose: false, updateSnapshot: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--verbose' || arg === '-v') options.verbose = true;
    else if (arg === '--update-snapshot' || arg === '-u') options.updateSnapshot = true;
    else if (arg === '--classify') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error('--classify requires a file path');
      options.classify = value;
      i += 1;
    } else if (arg !== undefined && arg.startsWith('--classify=')) {
      options.classify = arg.slice('--classify='.length);
    } else if (arg === '--dump-lines') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error('--dump-lines requires a file path');
      options.dumpLines = value;
      i += 1;
    } else if (arg !== undefined && arg.startsWith('--dump-lines=')) {
      options.dumpLines = arg.slice('--dump-lines='.length);
    }
    else if (arg === '--only') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error('--only requires a glob argument');
      options.only = value;
      i += 1;
    } else if (arg !== undefined && arg.startsWith('--only=')) {
      options.only = arg.slice('--only='.length);
    } else if (arg !== undefined) {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

async function writeSnapshot(name: string, payload: unknown): Promise<void> {
  const target = path.join(OUT_DIR, `${name}.actual.json`);
  assertNotExpectedDir(target);
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(target, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

/**
 * Dump every line of one file with its geometry and its classification.
 *
 * The point of this is the `reason` column: it names every signal that fired,
 * so a misclassification can be traced to a rule instead of argued about.
 */
export async function classifyDump(target: string): Promise<number> {
  const resolved = target.includes('/') ? target : path.join(SCRIPTS_DIR, target);
  // A PDF must reach the parser as bytes; decoding it to a string first
  // destroys the very thing being inspected.
  const input: string | Uint8Array = resolved.endsWith('.pdf')
    ? new Uint8Array(await readFile(resolved))
    : await readFile(resolved, 'utf8');
  const result = await parseScreenplay(input);

  const margins = result.profile.margins;
  process.stdout.write(`FILE   ${path.relative(process.cwd(), resolved)}\n`);
  process.stdout.write(
    `FORMAT ${result.sourceFormat}   pages ${result.pageCount}   lines ${result.stats.lineCount}` +
      `   hints [${result.profile.detectedLanguageHints.join(', ')}]\n`,
  );
  if (margins) {
    const col = (v: number | null): string => (v === null ? '   -' : String(Math.round(v / 7.2)).padStart(4));
    process.stdout.write(
      `MARGINS confidence ${margins.confidence.toFixed(2)}   ` +
        `action${col(margins.action)}  dialogue${col(margins.dialogue)}  ` +
        `paren${col(margins.parenthetical)}  character${col(margins.character)}  ` +
        `transitionRight${col(margins.transitionRight)}   dual=${margins.isDualDialoguePresent}\n`,
    );
    process.stdout.write('PEAKS  ');
    process.stdout.write(
      margins.buckets
        .map((b) => `col ${String(Math.round(b.x / 7.2)).padStart(2)} x${String(b.count).padStart(3)} ${b.label}`)
        .join('  |  '),
    );
    process.stdout.write('\n');
  }
  if (result.warnings.length > 0) {
    for (const w of result.warnings) process.stdout.write(`WARN   [${w.code}] ${w.message}\n`);
  }
  process.stdout.write('\n');

  const header = ['#', 'PG', 'COL', 'X', 'TYPE', 'CONF', 'REASON', 'TEXT'];
  const rows = result.lines.map((l) => [
    String(l.index),
    String(l.page),
    l.x === null ? '-' : String(Math.round(l.x / 7.2)),
    l.x === null ? '-' : l.x.toFixed(1),
    l.type,
    l.confidence.toFixed(2),
    l.reason,
    l.text.length > 44 ? `${l.text.slice(0, 41)}...` : l.text,
  ]);
  process.stdout.write(`${table([header, ...rows])}\n`);
  return 0;
}

/**
 * Dump the lines the PDF extractor reconstructed, with raw geometry.
 *
 * Stage-1 verification for the PDF path and nothing else: it shows whether
 * items clustered into the right lines and whether words joined correctly.
 * Classification is deliberately not run — a bad line here is invisible three
 * stages downstream, so it gets looked at on its own.
 */
export async function dumpLines(target: string): Promise<number> {
  const resolved = target.includes('/') ? target : path.join(SCRIPTS_DIR, target);
  const bytes = new Uint8Array(await readFile(resolved));
  const { extractPdf } = await import('../src/extract/pdf.js');
  const { lines, pageCount, pageWidth } = await extractPdf(bytes);

  process.stdout.write(`FILE   ${path.relative(process.cwd(), resolved)}\n`);
  process.stdout.write(`PAGES  ${pageCount}   width ${pageWidth}pt   lines ${lines.length}\n\n`);
  const header = ['#', 'PG', 'Y', 'X', 'XEND', 'COL', 'SIZE', 'BB', 'TEXT'];
  const rows = lines.map((l) => [
    String(l.index),
    String(l.page),
    (l.y ?? 0).toFixed(1),
    (l.x ?? 0).toFixed(1),
    (l.xEnd ?? 0).toFixed(1),
    // Column relative to the 1.5in left margin, which is where column 0 of a
    // text fixture lands. This is the number to compare against a text twin.
    String(Math.round(((l.x ?? 0) - 108) / 7.2)),
    (l.fontSize ?? 0).toFixed(1),
    String(l.blankBefore),
    l.text,
  ]);
  process.stdout.write(`${table([header, ...rows])}\n`);
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const options = parseArgs(argv);
  assertNotExpectedDir(OUT_DIR);

  if (options.classify !== undefined) return classifyDump(options.classify);
  if (options.dumpLines !== undefined) return dumpLines(options.dumpLines);

  const [fixtures, thresholds] = await Promise.all([loadFixtures(options.only), loadThresholds()]);
  if (fixtures.length === 0) {
    console.error(`No fixtures matched${options.only ? ` --only ${options.only}` : ''}.`);
    return 1;
  }

  const reports: FixtureReport[] = [];
  for (const fixture of fixtures) {
    const { report, result } = await runFixture(fixture);
    reports.push(report);
    if (options.updateSnapshot) {
      await writeSnapshot(fixture.name, result ?? { error: report.parseError });
    }
  }

  const { rows, exactFailures, hardFailures } = evaluateThresholds(reports, thresholds);
  process.stdout.write(`${formatReport(reports, rows, options.verbose)}\n`);

  const reasons: string[] = [];
  for (const row of rows) {
    if (!row.ok) reasons.push(`${row.bucket} boundary F1 ${pct(row.f1)} < ${row.threshold.toFixed(2)}`);
  }
  for (const r of exactFailures) {
    reasons.push(`${r.name} (${r.format}) scored ${pct(r.boundary.f1)}; ${r.format} must be 1.000`);
  }
  for (const r of hardFailures) {
    reasons.push(`${r.name} violated ${r.hardFailures.length} hard assertion(s)`);
  }
  /*
   * PER-SCENE MISMATCHES NOW GATE. They were computed, printed as a FAIL row,
   * and left out of this list — so the exit code said 0 while a row said FAIL.
   * `passed` already meant "no hard failures and no mismatches"; nothing read
   * it.
   */
  for (const r of reports) {
    if (r.mismatches.length === 0) continue;
    const first = r.mismatches[0];
    reasons.push(
      `${r.name} has ${r.mismatches.length} scene mismatch(es), first: `
      + `${first?.kind} ${first?.key}: ${first?.detail}`,
    );
  }

  if (reasons.length === 0) {
    /*
     * THE HEADLINE IS SCOPED TO WHAT IT COVERS.
     *
     * "CORPUS GREEN" was printed one line under a row reading FAIL, and it was
     * true — of boundary F1 and hard assertions, which is what it was
     * measuring. It was read as a statement about the corpus, because nothing
     * on the page said otherwise, and it appeared in reports for weeks meaning
     * less than it looked like.
     *
     * Naming the scope costs one line and removes the gap between what the
     * word means and what a reader takes from it. It now covers mismatches
     * too, and it says so — so the day something else is added and not
     * asserted, this line is wrong in a way somebody notices.
     */
    process.stdout.write(
      'CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields\n',
    );
    return 0;
  }
  process.stdout.write(`CORPUS RED\n${reasons.map((r) => `  - ${r}`).join('\n')}\n`);
  if (options.updateSnapshot) {
    process.stdout.write(`\nSnapshots written to ${path.relative(process.cwd(), OUT_DIR)}\n`);
  }
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  process.exitCode = await main(process.argv.slice(2));
}
