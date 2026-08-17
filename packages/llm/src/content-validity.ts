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
  | 'multi_setting'
  /**
   * A model field contains money.
   *
   * THE RULE THIS ENFORCES: the model never produces a number with a currency
   * attached. It identifies garments and judges complexity; CODE multiplies by
   * the production's own rates. Every figure that reaches a budget panel has
   * to be arithmetic somebody can point at and check, and a number the model
   * invented is not — it is a guess wearing a decimal point.
   *
   * Built BEFORE the garments field existed, deliberately. The pattern that
   * produced this rule is in docs/parser-design.md §9: a prompt's examples get
   * copied verbatim, and we have twice discovered a contamination only after
   * paying for the run that revealed it. The first run that tries to sneak a
   * price in now fails loudly instead of surfacing months later on a panel
   * nobody can audit.
   */
  | 'currency_leak'
  /**
   * An outfit carrying more items than one outfit can have.
   *
   * DETERMINISTIC, and it would have caught the 18-garment span before a human
   * did. A costume is ONE LOOK; past ten named pieces the model is listing
   * several outfits or naming one garment repeatedly, and the cost that
   * follows is inflated by exactly the amount of the duplication.
   */
  | 'outfit_too_many_items'
  /** The same garment twice under different words, within one outfit. */
  | 'outfit_duplicate_item'
  /**
   * Two garments joined into one entry: "shirt over t-shirt".
   *
   * That is the DEFECT, not the validator noticing it. Layered pieces are worn
   * separately, made separately and costed separately, so one line carrying two
   * of them costs one where it should cost two — and it defeats the duplicate
   * check, because the joined string is not a repeat of either half.
   */
  | 'outfit_joined_items';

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

/**
 * MONEY, in any of the shapes a model reaches for.
 *
 *   ₹1,200   $45   45 USD   INR 900   Rs. 300   €12.50   approx 2000 rupees
 *
 * Two families, deliberately separate:
 *
 *   SYMBOL   a currency symbol or code anywhere near a number. Catches the
 *            obvious case and is nearly free of false positives.
 *   BARE     a bare figure with a money word next to it. "2000 rupees" carries
 *            no symbol and is exactly as much of a fabricated price.
 *
 * What is deliberately NOT here: a bare number on its own. "three buttons",
 * "1940s", "size 12" and "two coats" are all legitimate and none of them is a
 * price. Flagging every digit would make the guard so noisy it would be turned
 * off, which is the failure mode that matters — a guard nobody trusts is a
 * guard nobody keeps.
 */
const CURRENCY_SYMBOL = /(?:[₹$€£¥]\s*\d|\d\s*(?:USD|INR|EUR|GBP|JPY)\b|\b(?:USD|INR|EUR|GBP|JPY|Rs\.?)\s*\d)/i;
const CURRENCY_WORD =
  /\b\d[\d,.]*\s*(?:rupees?|dollars?|euros?|pounds?|lakh|lakhs|crore|crores|k\b)/i;
/** Words that mean "this is a price", even without a figure yet. */
const PRICE_WORD = /\b(?:price[ds]?|pricing|cost(?:s|ing)?|budget(?:ed)?|quote[ds]?|₹|\bUSD\b|\bINR\b)\b/i;

/** Does this text contain a price-shaped value? Returns what matched. */
export function findCurrency(text: string): string | null {
  return CURRENCY_SYMBOL.exec(text)?.[0]
    ?? CURRENCY_WORD.exec(text)?.[0]
    ?? null;
}

/**
 * A price WORD with a figure somewhere in the same field.
 *
 * Separate from the two above because "costs" alone is ordinary English in a
 * costume note — "the coat costs her the scene" — while "costs 400" is a
 * price. The figure is what turns it.
 */
function findPricedPhrase(text: string): string | null {
  if (!PRICE_WORD.test(text)) return null;
  const figure = /\d[\d,.]*/.exec(text);
  return figure === null ? null : `${PRICE_WORD.exec(text)?.[0]} … ${figure[0]}`;
}

interface Checkable {
  present_characters?: string[] | undefined;
  setting_type?: string | null | undefined;
  weather?: string | null | undefined;
  continuity_notes?: string[] | undefined;
  costume_brief?: string | null | undefined;
  mood_tag?: string | null | undefined;
  mood_label?: string | null | undefined;
  mood_confidence?: number | null | undefined;
  /** Stored form of the decline. On the wire it is `mood_tag: "none"`. */
  mood_declined?: boolean | undefined;
}

/**
 * Check ONE outfit — the per-span look, not the per-scene extraction.
 *
 * Separate entry point because the unit is different: `checkContent` validates
 * a scene's extraction, this validates a costume's. Both run the same currency
 * guard, because money must not appear anywhere a model wrote.
 */
export function checkLook(
  look: { items?: { item?: string }[]; notes?: string | null },
  options: { maxItems: number },
): ContentCheck {
  const violations: ContentCheck['violations'] = [];
  const items = look.items ?? [];

  if (items.length > options.maxItems) {
    violations.push({
      code: 'outfit_too_many_items',
      field: 'items',
      detail:
        `${items.length} items for one outfit, limit ${options.maxItems}. `
        + 'This is more than one look, or one garment named several ways — and the '
        + 'cost that follows is inflated by the duplication.',
    });
  }

  /*
   * TWO GARMENTS IN ONE STRING. Checked before duplicates, because a joined
   * entry hides one of its halves from the duplicate check.
   *
   * Anchored on the joining word with a garment-ish word either side, so
   * "shirt with a torn collar" and "coat with brass buttons" — a garment and
   * its own detail — do not trip it. What does trip it is a garment on both
   * sides: "shirt over t-shirt", "waistcoat under jacket".
   */
  const JOINED = /\b([a-z-]{3,})\s+(over|under|with|and)\s+(?:a |an |the )?([a-z-]{3,})\b/i;
  const GARMENTY =
    /(shirt|jacket|coat|trouser|pant|dress|skirt|suit|vest|waistcoat|sweater|jumper|cardigan|blouse|tie|scarf|hat|cap|boot|shoe|glove|belt|sock|tunic|robe|gown|apron|uniform|jean|short|top|blazer|overall|kurta|sari|saree|dhoti|hoodie|sweatshirt|tee|pyjama|pajama|sleepwear|nightgown|anorak|parka|poncho|shawl|cape|lungi|salwar|kameez|churidar)/i;
  for (const [i, entry] of items.entries()) {
    const raw = (entry.item ?? '').trim();
    const joined = JOINED.exec(raw);
    if (joined === null) continue;
    const [, left, word, right] = joined;
    if (GARMENTY.test(left ?? '') && GARMENTY.test(right ?? '')) {
      violations.push({
        code: 'outfit_joined_items',
        field: `items[${i}]`,
        detail:
          `"${raw}" is two garments in one entry ("${left} ${word} ${right}"). `
          + 'Layered pieces are separate lines — they are made and costed separately.',
      });
    }
  }

  /*
   * Duplicates by NORMALISED HEAD NOUN, not by exact string. "shirt",
   * "casual shirt" and "smart casual shirt" are the failure this exists for,
   * and none of them is an exact repeat of another.
   */
  const seen = new Map<string, string>();
  for (const [i, entry] of items.entries()) {
    const raw = (entry.item ?? '').trim().toLowerCase();
    if (raw === '') continue;
    /*
     * PARENTHETICAL QUALIFIERS ARE STRIPPED FIRST, and that is not a detail.
     *
     * The first version took the last word outright, so "pocket square (subtle
     * color)" and "dress shirt (light color)" both reduced to "color)" and the
     * rule refused a perfectly good outfit. A guard's false positives are as
     * expensive as its misses here: this one REJECTS a paid-for answer, and a
     * validator that throws away good runs is one somebody turns off.
     */
    const bare = raw.replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s'-]/g, ' ');
    const head = bare.split(/\s+/)
      .filter((w) => w !== '' && !['a', 'an', 'the', 'or', 'and', 'with'].includes(w))
      .pop();
    if (head === undefined) continue;
    const first = seen.get(head);
    if (first !== undefined) {
      violations.push({
        code: 'outfit_duplicate_item',
        field: `items[${i}]`,
        detail: `"${raw}" repeats "${first}" — the same garment described twice`,
      });
    } else {
      seen.set(head, raw);
    }
  }

  for (const [field, text] of [
    ['notes', look.notes ?? ''],
    ...items.map((g, i) => [`items[${i}]`, g.item ?? ''] as [string, string]),
  ] as [string, string][]) {
    if (text === '') continue;
    const money = findCurrency(text);
    if (money !== null) {
      violations.push({
        code: 'currency_leak',
        field,
        detail: `contains a price-shaped value (${money}) — the model must never produce money`,
      });
    }
  }

  return { ok: violations.length === 0, violations };
}

export function checkContent(
  value: Checkable,
  options: {
    moodApplicable?: boolean;
    /**
     * Kept for callers that check a RAW wire response, where the decline is
     * the `"none"` sentinel rather than a stored boolean. Both forms are
     * accepted; see {@link Checkable.mood_declined}.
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

    /*
     * MONEY IN A MODEL FIELD IS INVALID, wherever it appears.
     *
     * Checked on EVERY text field rather than only the garments list: a price
     * smuggled into a costume brief reaches a reader just as readily, and the
     * reader has no way to tell an invented figure from a computed one.
     */
    const money = findCurrency(text) ?? findPricedPhrase(text);
    if (money !== null) {
      violations.push({
        code: 'currency_leak',
        field,
        detail:
          `contains a price-shaped value (${money}) — the model must never `
          + 'produce money. Code multiplies garments by the production rate card.',
      });
    }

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
   * THAT GAP IS NOW CLOSED. `mood_declined` is stored alongside the tag
   * (migration 0008), so a stored row CAN say which null it holds and this
   * check applies to both. `wire` still exists because a raw response has no
   * such column — it has the sentinel itself.
   */
  const applicable = options.moodApplicable ?? true;
  const tag = value.mood_tag ?? '';
  // A DECLINE is an answer. Absence with no decline recorded is not.
  const declined = value.mood_declined === true || tag === 'none';
  if (applicable && !declined && (tag === '' || !MOOD_TAGS.includes(tag as never))) {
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
  if (applicable && !declined && (value.mood_confidence ?? 0) === 0 && tag !== '') {
    violations.push({
      code: 'zero_confidence',
      field: 'mood_confidence',
      detail: 'a tag was returned with confidence exactly 0',
    });
  }

  return { ok: violations.length === 0, violations };
}
