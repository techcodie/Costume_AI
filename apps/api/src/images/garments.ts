/**
 * READING GARMENTS OUT OF A LOOK, SO THE RAW ENTRY CANNOT BE GRABBED BY MISTAKE.
 *
 * ── THE DEFECT THIS CLOSES ──
 *
 * `costume_looks.items[].item` is the designer's phrasing, and 12.7% of those
 * entries are not one garment. Eight call sites read that string directly and
 * used it as though it were one — including the image prompt. For an entry
 * reading `purse or clutch` the request that reached the provider said:
 *
 *     "A single purse or clutch, photographed alone as a product shot…"
 *
 * One image, asked for two bags, while the grid cell beside it counted one
 * garment called `purse`. The cell and the picture disagreed about what was
 * ordered, on the only path that spends money.
 *
 * ── WHY A LOADER RATHER THAN A MIGRATION ──
 *
 * Units are DERIVED, never stored: one implementation, and the rule can change
 * without a migration. The cost of deriving is that forgetting to derive is
 * silent — so the fix is not to store them, it is to make the wrong field hard
 * to reach.
 *
 * Hence: what a consumer reaches for first is `unit`/`units`. The raw string
 * survives under `label`, whose name says what it is. Same move as
 * `sceneKeys` -> `sceneRowIds`: the surprising thing carries the label, so
 * nobody picks it up thinking it is the other.
 */
import { atomicEntry, type EntryKind } from '@costume/llm';

import { LEXICON } from './attributes.js';

/**
 * The attribute vocabulary, flattened once.
 *
 * This is the boundary the injection exists for: `packages/llm` cannot see
 * the API's lexicon, and the API is the layer that knows what an attribute
 * word is. Passing a predicate keeps the rule in one place and the
 * vocabulary in the other.
 */
const ATTRIBUTE_WORDS: ReadonlySet<string> = new Set(
  Object.values(LEXICON as Record<string, readonly string[]>)
    .flat()
    .map((w) => w.toLowerCase()),
);

const isAttributeWord = (word: string): boolean => ATTRIBUTE_WORDS.has(word);

/** The shape as stored. Only this module should ever see it. */
export interface StoredItem {
  item: string;
  layer?: string;
  note?: string | null;
  alternatives?: string[];
}

export interface Garment {
  /**
   * THE ONE THING TO DRAW, when there is exactly one.
   *
   * Null for a collective (several), a hedge or a non-garment (none). A caller
   * that needs a single string — a prompt, a lookup — wants this, and a null
   * means the entry genuinely cannot supply one rather than that it is empty.
   */
  unit: string | null;
  /** Everything drawable. 0, 1 or 2. */
  units: string[];
  /**
   * THE DESIGNER'S OWN PHRASING, as stored.
   *
   * Named `label` and not `item` on purpose. It is what a person reads and
   * what they search for; it is NOT a garment count and not a prompt. Reach
   * for it deliberately or not at all.
   */
  label: string;
  kind: EntryKind;
  layer?: string;
  note?: string | null;
  /** The alternatives, where the entry offered any. */
  alternatives: string[];
  /** On an attribute alternation, the modifiers nobody has chosen between. */
  undecided: string[];
}

/**
 * Derive the garments of a look.
 *
 * `categoryLabelled` marks entries the EXTRACTION itself said are not
 * clothing. Passed in because that judgement lives in `garment_choices`, and
 * it outranks anything inferred here.
 */
export function garmentsOf(
  items: readonly StoredItem[] | null | undefined,
  options: { categoryLabelled?: (item: string) => boolean } = {},
): Garment[] {
  return (items ?? []).map((raw) => {
    const a = atomicEntry(raw.item, {
      categoryLabelled: options.categoryLabelled?.(raw.item) ?? false,
      // The API knows what an attribute word is; the rule lives in the parser.
      isAttributeWord,
    });
    return {
      unit: a.units.length === 1 ? a.units[0] ?? null : null,
      units: a.units,
      label: a.label,
      kind: a.kind,
      ...(raw.layer === undefined ? {} : { layer: raw.layer }),
      ...(raw.note === undefined ? {} : { note: raw.note }),
      alternatives: a.alternatives.length > 0 ? a.alternatives : (raw.alternatives ?? []),
      undecided: a.undecided ?? [],
    };
  });
}

/**
 * The string to put in a prompt for one garment.
 *
 * ── WHY NOT THE LABEL ──
 *
 * A prompt is an ORDER. "A single purse or clutch" orders one object that is
 * two objects, and the picture that comes back is either two bags or an
 * incoherent one — and the grid, which counted one, then disagrees with it.
 *
 * Falls back to the label ONLY when there is no unit, which is a hedge or a
 * non-garment — and those should not be reaching a provider at all. The caller
 * checks `unit === null` and refuses; this returning something sane is a
 * second line, not the first.
 */
export function promptSubject(garment: Garment): string {
  return garment.unit ?? garment.label;
}

/** Match a garment by the label a person typed OR by any unit derived from it. */
export function findGarment(garments: readonly Garment[], wanted: string): Garment | null {
  return garments.find(
    (g) => g.label === wanted || g.units.includes(wanted),
  ) ?? null;
}
