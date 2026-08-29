/**
 * ONE ENTRY, ONE LABEL, AND ZERO OR MORE THINGS A GRID CAN COUNT.
 *
 * ── WHY THIS BECAME URGENT ──
 *
 * 133 of 1045 garment entries (12.7%) are not one garment: 106 disjunctions
 * ("purse or clutch"), 35 collectives ("sweat clothes"), 11 hedges, 5
 * conjunctions, and a class that is not clothing at all ("furnace manual or
 * tools?").
 *
 * They were untidy while the wardrobe was a list. The composed grid made
 * completeness STRUCTURAL — sixteen listed means sixteen cells means sixteen
 * images — and a cell headed "purse or clutch" either draws two bags or draws
 * an incoherent one. The guarantee quietly stops meaning what it says.
 *
 * ── THE DESIGN: LABEL STAYS, UNIT GOES ATOMIC UNDERNEATH ──
 *
 * The designer's phrasing is what a costume director wrote and what they will
 * look for on the page, so it is never rewritten. What changes is that a
 * renderable UNIT is derived from it, and the unit is what a cell counts. One
 * line can read "sweat clothes" and still resolve to two things a grid can
 * draw.
 *
 * ── AND IT IS DETERMINISTIC ──
 *
 * No model. This is a parsing problem — "or", "and", a plural collective — and
 * the parser is the product. A classifier here would put a model between a
 * costume director and their own words.
 *
 * ── WHAT IT DELIBERATELY DOES NOT DO ──
 *
 * It does not guess a garment out of a hedge. "furnace manual or tools?" gets
 * ZERO units and is marked, because the honest answer to "which garment is
 * this" is that nobody knows — and a grid that invented a cell for it would be
 * asserting one.
 */

import { alternationOf } from './look.js';

/** What kind of thing an entry turned out to be. */
export type EntryKind =
  /** One garment. The overwhelming majority. */
  | 'single'
  /** "purse or clutch" — alternatives. ONE garment, not yet decided which. */
  | 'disjunction'
  /**
   * "leather or denim jacket" — ONE garment whose MATERIAL is undecided.
   *
   * Looks identical to a disjunction and is not: the first alternative is a
   * modifier, so taking it gives `leather`, which nothing can draw.
   */
  | 'attribute-disjunction'
  /**
   * Reserved. NOT produced today — see the note in `atomicEntry`. An `and`
   * split scored 0 correct on 2 matches against the real data, so the kind
   * stays declared and unused rather than the rule staying in and being wrong.
   */
  | 'conjunction'
  /** "sweat clothes" — a plural standing for several garments. */
  | 'collective'
  /** "a coat?" — the extraction was unsure it is anything. */
  | 'hedge'
  /** "furnace manual" — present in the record, not clothing. */
  | 'not-clothing';

export interface AtomicEntry {
  /** The designer's own phrasing, never rewritten. */
  label: string;
  kind: EntryKind;
  /**
   * The things a grid can draw. Empty for a hedge or a non-garment.
   *
   * A disjunction yields ONE unit — the first alternative — because "purse or
   * clutch" is one bag whose identity is undecided, not two bags. Drawing both
   * would inflate the wardrobe with a garment nobody said exists.
   */
  units: string[];
  /**
   * The alternatives, when there were any. Kept so a screen can offer the
   * choice rather than silently taking the first — the unit is a default, not
   * a decision.
   */
  alternatives: string[];
  /**
   * On an attribute alternation, the modifiers still to be chosen between.
   *
   * Kept rather than discarded: "leather or denim" is a choice the designer
   * has not made, which is exactly what `chosen` is for. Empty on every other
   * kind.
   */
  undecided?: string[];
}

/**
 * Words that make an entry a question rather than a garment.
 *
 * A trailing `?` is the strongest signal and the one the extraction actually
 * writes. The words are the hedges seen in the data.
 */
const HEDGE = /\?|\b(?:maybe|perhaps|possibly|unclear|unknown|probably|some kind of)\b/i;

/**
 * Things the record holds that are not worn.
 *
 * Deliberately SHORT and literal. A long list would start classifying, and the
 * moment this guesses it is doing the job the extraction's own category label
 * already does better — see `categoryLabelled`, which is authoritative when
 * present. This catches what that missed, and only what is unambiguous.
 */
const NOT_CLOTHING = new Set([
  'blanket', 'blankets', 'bedding', 'sheet', 'sheets', 'towel', 'towels',
  'manual', 'manuals', 'tool', 'tools', 'newspaper', 'magazine', 'book',
  'books', 'furniture', 'curtain', 'curtains', 'rug', 'rugs',
]);

/**
 * Plurals that stand for an outfit rather than one item.
 *
 * `clothes` and `things` are the collectives in the data. Each expands to a
 * pair of placeholder units rather than a guess at WHICH garments, because we
 * do not know — two cells saying "sweat clothes (1 of 2)" is honest, and
 * "sweatshirt + sweatpants" is an invention.
 */
const COLLECTIVE =
  /\b(?:clothes|clothing|things|garments|undergarments|gear|kit|outfit|attire)\b/i;

/** Splits an entry on the alternation markers the data uses. */
function alternativesOf(label: string): string[] {
  return label
    .split(/\s+or\s+|\s*\/\s*/i)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** Strips a hedge's punctuation so the remainder can be inspected. */
function bare(label: string): string {
  return label.replace(/\?/g, ' ').replace(/\([^)]*\)/g, ' ').trim();
}

/**
 * Classify one entry and derive what a grid can draw from it.
 *
 * `categoryLabelled` is the extraction's OWN judgement that this is not
 * clothing. It is authoritative when present: a label the breakdown wrote
 * outranks anything inferred here, and nothing in this file second-guesses it.
 */
export function atomicEntry(
  label: string,
  options: {
    categoryLabelled?: boolean;
    /**
     * Passed straight through to `alternationOf`. Without it the noun proxy
     * applies, which misreads a garment alternation whose first word is not in
     * the list — measured, 6 of 11.
     */
    isAttributeWord?: (word: string) => boolean;
  } = {},
): AtomicEntry {
  const trimmed = label.trim();
  const none = (kind: EntryKind, alternatives: string[] = []): AtomicEntry =>
    ({ label: trimmed, kind, units: [], alternatives });

  if (trimmed === '') return none('not-clothing');
  if (options.categoryLabelled === true) return none('not-clothing');

  /*
   * HEDGE FIRST. "furnace manual or tools?" is a question, and reading it as a
   * disjunction would produce a confident unit from an uncertain entry — which
   * is the failure this whole file exists to avoid.
   */
  if (HEDGE.test(trimmed)) {
    return none('hedge', alternativesOf(bare(trimmed)));
  }

  /*
   * ── WHICH KIND OF ALTERNATION, DECIDED BY THE SHARED FUNCTION ──
   *
   * This used to take the first alternative unconditionally, which is right
   * for "purse or clutch" and wrong for "leather or denim jacket" — the unit
   * came out as `leather`, which is not a thing a cell can draw. The key
   * already knew better, and the two disagreed. `alternationOf` is now the one
   * implementation both call.
   */
  const alt = alternationOf(trimmed, options.isAttributeWord === undefined
    ? {}
    : { isAttributeWord: options.isAttributeWord });
  if (alt.kind !== 'none') {
    if (NOT_CLOTHING.has(alt.head.toLowerCase().split(/\s+/).at(-1) ?? '')) {
      return none('not-clothing', alt.parts);
    }
    if (alt.kind === 'attribute') {
      /*
       * ONE GARMENT, WITH A MODIFIER NOBODY HAS CHOSEN YET. The unit is the
       * garment alone — "denim jacket" would assert a material the entry
       * explicitly leaves open. The undecided values are carried rather than
       * dropped: an unmade choice is a fact, and it is what `chosen` is for.
       */
      return {
        label: trimmed,
        kind: 'attribute-disjunction',
        units: [alt.head],
        alternatives: alt.parts,
        undecided: alt.undecided,
      };
    }
    /*
     * ONE UNIT, THE FIRST. "purse or clutch" is one bag whose identity is
     * undecided. Two cells would put a garment in the wardrobe that nobody
     * said exists — and the completeness guarantee would then be counting an
     * invention.
     */
    return { label: trimmed, kind: 'disjunction', units: [alt.head], alternatives: alt.parts };
  }

  const words = trimmed.toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);
  const last = words.at(-1) ?? '';
  if (NOT_CLOTHING.has(last)) return none('not-clothing');

  /*
   * ── CONJUNCTION IS DELIBERATELY NOT SPLIT, AND THAT IS A MEASURED CHOICE ──
   *
   * "shirt and tie" would be two garments, so an `and` split looks obviously
   * right. Run against the real data it produced TWO entries and ZERO correct
   * units:
   *
   *     "coat of dust and snow crust"        -> "coat of dust" | "snow crust"
   *     "outerwear that might be worn to     -> "outerwear that might be worn
   *      and from the loft"                     to" | "from the loft"
   *
   * Both are prose containing the word "and", not two garments. The rule was
   * a net harm: it turned 2 entries into 4 cells a grid would draw as
   * garments, which is precisely the invention the composed grid removes.
   *
   * So it stays unsplit and reads as one unit. This corpus contains no true
   * garment conjunction; when one appears, the rule can be written against it
   * rather than against a guess about it.
   */

  /*
   * COLLECTIVE. "sweat clothes" is several garments we cannot name, so it
   * yields two PLACEHOLDER units carrying the label. Naming them would be an
   * invention; leaving it as one cell would draw an outfit as a garment.
   */
  if (COLLECTIVE.test(trimmed)) {
    return {
      label: trimmed,
      kind: 'collective',
      units: [`${trimmed} (1 of 2)`, `${trimmed} (2 of 2)`],
      alternatives: [],
    };
  }

  return { label: trimmed, kind: 'single', units: [trimmed], alternatives: [] };
}

/** True when an entry cannot be drawn as one garment. */
export function isAtomic(label: string): boolean {
  return atomicEntry(label).kind === 'single';
}
