/**
 * CONTENT validity, as distinct from SCHEMA validity.
 *
 * The 112-scene run reported schema validity 112/112 on output that was
 * visibly wrong: briefs describing OTHER scenes by ref, the prompt's own
 * example emitted verbatim as an answer, seventeen scenes with no mood, and a
 * setting_type that described a batch rather than a place.
 *
 * Every one of those is detectable with deterministic string rules, and every
 * one of them passed a validator that only checks SHAPE. A `costume_brief` of
 * the right type containing the wrong scene is exactly the plausible-but-wrong
 * output this project exists to refuse.
 *
 * THESE ARE RULES, NOT A JUDGE. No model checks another model here. Each
 * predicate below is a string test with a stated reason, and each one was
 * derived from output that actually shipped to a database.
 */

import { MOOD_TAGS } from './eval-types.js';

export type ContentViolation =
  | 'scene_ref_leak'
  | 'prompt_example_echo'
  | 'missing_mood'
  | 'zero_confidence'
  | 'multi_setting';

export interface ContentCheck {
  ok: boolean;
  violations: { code: ContentViolation; field: string; detail: string }[];
}

/**
 * Literal strings we ship INSIDE the prompt as illustrations.
 *
 * Emitted verbatim as an answer, an example is not a template the model
 * generalised from — it is a string it copied. `Indoor War Room` appeared as
 * the setting for a city loft apartment.
 *
 * ⚠ ADD TO THIS LIST WHENEVER AN EXAMPLE IS ADDED TO A PROMPT. The rule that
 * produced it: before putting an example in a prompt, add a validator entry
 * that detects it being echoed. We have now discovered this pattern twice
 * after paying for a run — see docs/parser-design.md §9.
 */
export const PROMPT_EXAMPLE_STRINGS: readonly string[] = [
  'Indoor War Room',
  'Outdoor Market Lane',
  'forty people on twelve chairs',
  // v4b's worked examples. Kept even though v4b is rejected: a rejected
  // prompt can be re-run for comparison, and its echoes must still be caught.
  'MERCER', 'PORTER', 'NOOR', 'DECLAN', 'ELEANOR',
];

/**
 * A scene_ref as the batch renderer writes it: `s0`, `s17`, and the ranges a
 * model invents from them (`s1-s7`, `s9-s15`).
 *
 * Anchored on a word boundary and requiring the digit, so ordinary prose —
 * "s" as a possessive, a word ending in s — cannot trip it.
 */
const SCENE_REF = /\bs\d+\b/;

/** A setting that describes a batch rather than a place. */
const MULTI_SETTING = /\b(transition|various|multiple|scenes)\b/i;

interface Checkable {
  present_characters?: string[] | undefined;
  setting_type?: string | null | undefined;
  weather?: string | null | undefined;
  continuity_notes?: string[] | undefined;
  costume_brief?: string | null | undefined;
  mood_tag?: string | null | undefined;
  mood_label?: string | null | undefined;
  mood_confidence?: number | null | undefined;
}

export function checkContent(
  value: Checkable,
  options: {
    moodApplicable?: boolean;
    /**
     * True when checking the model's RAW response, false (default) for a row
     * read back from the database. Storage normalises the mood sentinel to
     * null, so some checks are only decidable on the wire — see below.
     */
    wire?: boolean;
  } = {},
): ContentCheck {
  const violations: ContentCheck['violations'] = [];
  const textFields: [string, string][] = [
    ['setting_type', value.setting_type ?? ''],
    ['weather', value.weather ?? ''],
    ['costume_brief', value.costume_brief ?? ''],
    ['mood_label', value.mood_label ?? ''],
    ...(value.continuity_notes ?? []).map((n, i) => [`continuity_notes[${i}]`, n] as [string, string]),
    ...(value.present_characters ?? []).map((n, i) => [`present_characters[${i}]`, n] as [string, string]),
  ];

  for (const [field, text] of textFields) {
    if (text === '') continue;

    // A brief that names another scene is describing that scene. It is
    // specific, plausible and about the wrong thing — worse than empty.
    if (SCENE_REF.test(text)) {
      violations.push({
        code: 'scene_ref_leak',
        field,
        detail: `contains a scene_ref (${SCENE_REF.exec(text)?.[0]}) — this text describes another scene`,
      });
    }

    for (const example of PROMPT_EXAMPLE_STRINGS) {
      if (text.includes(example)) {
        violations.push({
          code: 'prompt_example_echo',
          field,
          detail: `echoes the prompt's own example "${example}" verbatim`,
        });
      }
    }
  }

  // A setting_type naming several environments is a description of the batch.
  const setting = value.setting_type ?? '';
  if (setting !== '' && MULTI_SETTING.test(setting)) {
    violations.push({
      code: 'multi_setting',
      field: 'setting_type',
      detail: `"${setting}" describes several places, which is a batch and not a setting`,
    });
  }

  /**
   * MISSING MOOD IS INVALID — ON THE WIRE.
   *
   * The wire schema has a `"none"` sentinel precisely so DECLINING is an
   * answer the model STATES rather than an emptiness we infer. An empty
   * mood_tag is a malformed response and must reach the repair path.
   *
   * ⚠ THIS CANNOT BE CHECKED ON A STORED ROW, AND THAT IS A REAL DEFECT
   * ELSEWHERE. `normaliseExtraction` maps the `"none"` sentinel to `null`
   * before storage, and the database column is also `null` when nothing was
   * returned. The two collapse. The sentinel exists to keep "declined" and
   * "broken" apart — see MOOD_NONE — and the storage layer then merges them,
   * which is the sentinel's entire purpose defeated one layer down.
   *
   * So `wire: false` (the default for a stored row) SKIPS this check rather
   * than reporting a violation it cannot substantiate. 17 of 112 stored rows
   * have a null mood; on this evidence they are indistinguishable from
   * legitimate declines and are NOT counted as invalid.
   */
  const applicable = options.moodApplicable ?? true;
  const wire = options.wire ?? false;
  const tag = value.mood_tag ?? '';
  if (wire && applicable && (tag === '' || (!MOOD_TAGS.includes(tag as never) && tag !== 'none'))) {
    violations.push({
      code: 'missing_mood',
      field: 'mood_tag',
      detail: tag === ''
        ? 'empty — "none" is the way to decline, and an empty field is malformed'
        : `"${tag}" is outside the closed set`,
    });
  }
  // Confidence exactly 0 alongside a real tag is the model filling a required
  // number rather than answering, and it travelled with every empty mood.
  if (applicable && (value.mood_confidence ?? 0) === 0 && tag !== '' && tag !== 'none') {
    violations.push({
      code: 'zero_confidence',
      field: 'mood_confidence',
      detail: 'a tag was returned with confidence exactly 0',
    });
  }

  return { ok: violations.length === 0, violations };
}
