/**
 * WHERE A COSTUME IS WORN — and how much that says about the span itself.
 *
 * A set operation over data the parser already has. No model, no cost, and the
 * same premises the summary counts.
 *
 * ── IT IS A DIAGNOSTIC BEFORE IT IS A FACT ──
 *
 * A costume is one outfit worn continuously, and the span is DERIVED: the
 * default is continuity, and a change has to be asserted by a wardrobe line or
 * a day break. The dominant error is over-merging — absence of evidence reads
 * as "still wearing it" — so the spans that are wrong are long ones.
 *
 * Counting the places a span covers is the cheapest visible symptom of that.
 * Measured on the current script: one seventeen-scene span covers ELEVEN
 * premises, and the next two cover eight each. That is the shape the split
 * control exists for, and until now nothing on the page pointed at it.
 *
 * ── PREMISES, NOT SETUPS, AND THE PAGE SAYS SO ──
 *
 * A premises is what a production SECURES — the first segment of the slugline,
 * normalised. A setup is INT/EXT x location, so one house shot inside and out
 * is one premises and two setups. For "how scattered is this span" the premises
 * is the right unit: the wardrobe travels to a place, not to a camera position.
 * Reporting one under the other's name would be a different quantity wearing
 * the same label.
 *
 * ── AND NO THRESHOLD IS INVENTED ──
 *
 * There is no `needsReview` boolean here, deliberately. §9: thresholds are
 * derived, never chosen, and there is no derivable break in this distribution —
 * measured, it runs 38 costumes at one premises, then 7, 2, 3, 2, 1, 2, 1,
 * trailing to eleven. A cutoff anywhere in that tail would be a number
 * somebody picked, presented as a judgement the tool had made.
 *
 * So the count is reported and the table can order by it. A costume director
 * reading "11 places" against "one outfit" does not need a flag to tell them
 * to look.
 */
import { suspectedAliases } from '../summary/aliases.js';
import type { BreakdownScene } from '../breakdown/types.js';
import type { SceneDto } from '../scene-dto.js';
import type { Costume } from './costumes.js';

/**
 * One place a costume covers, with a number that means the same thing
 * everywhere.
 *
 * ── THE NUMBER IS PROJECT-WIDE, AND THAT IS THE WHOLE POINT ──
 *
 * Numbering within a row would make `#2` a different place on every line —
 * the positional-identity defect wearing a new costume. Assigned once across
 * the whole script, in document order of first appearance, so a reader
 * scanning the column can see that two rows share a location without reading
 * two strings.
 */
export interface PlaceRef {
  name: string;
  /** Stable for the whole script. `#2` is the same place on every row. */
  number: number;
  /**
   * The numbers of other places this MAY actually be.
   *
   * Empty when nothing is in dispute. Non-empty means two sluglines might name
   * one physical location and we do not know — so both are numbered, both are
   * shown, and the doubt is marked. Merging them would decide something
   * nobody decided; splitting them silently would hide that the question
   * exists.
   */
  mayBeSameAs: number[];
}

export interface CostumePremises {
  /** Distinct premises across the span, in document order of first appearance. */
  names: string[];
  /** The same places, numbered project-wide and carrying their doubt. */
  places: PlaceRef[];
  /**
   * The FLOOR of the count if every suspected alias inside this span is really
   * one place. Equal to `names.length` when nothing here is in dispute.
   *
   * The summary shows its premises figure as a range for exactly this reason,
   * and a flat number here would be the one place that doubt gets dropped —
   * this is the screen where somebody decides whether a span is wrong, which is
   * the worst place to overstate how scattered it is.
   *
   * Measured on the current script: of 56 costumes, ONE has a premises count in
   * dispute. The range appears where the doubt is and nowhere else.
   */
  couldCollapseTo: number;
}

/**
 * Premises per costume, keyed by costume id.
 *
 * The alias grouping is computed ONCE for the whole script and applied per
 * span, rather than per span from that span's own names. Rarity is a property
 * of the script — "how many premises use this token" — and recomputing it
 * inside a two-scene span would ask a different question and get a different
 * answer.
 */
export function premisesByCostume(
  costumes: readonly Costume[],
  scenes: readonly BreakdownScene<SceneDto>[],
): Map<string, CostumePremises> {
  const premisesOf = new Map<string, string | null>();
  const all = new Set<string>();
  for (const scene of scenes) {
    const first = scene.locationParts?.[0] ?? null;
    premisesOf.set(scene.id, first);
    if (first !== null && first !== '') all.add(first);
  }

  /*
   * Union-find over the suspected groups, so a chain A~B, B~C collapses to ONE
   * place rather than two merges. Counting groups would overstate the doubt
   * where they overlap — and on this script they do: five groups name six
   * premises and can collapse only four of them.
   */
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let cursor = x;
    const seen = new Set<string>();
    while (parent.get(cursor) !== undefined && parent.get(cursor) !== cursor) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      cursor = parent.get(cursor) ?? cursor;
    }
    return cursor;
  };
  for (const group of suspectedAliases([...all])) {
    for (const name of group.premises) if (!parent.has(name)) parent.set(name, name);
    const [first, ...rest] = group.premises;
    if (first === undefined) continue;
    for (const other of rest) {
      const a = find(first);
      const b = find(other);
      if (a !== b) parent.set(a, b);
    }
  }

  /*
   * ── PROJECT-WIDE NUMBERS, ASSIGNED ONCE ──
   *
   * Document order of first appearance across the SCRIPT, not within a span.
   * A number assigned per row would be a position, and a position means
   * something different on every line.
   */
  const numberOf = new Map<string, number>();
  for (const scene of scenes) {
    const name = premisesOf.get(scene.id);
    if (name === null || name === undefined || name === '') continue;
    if (!numberOf.has(name)) numberOf.set(name, numberOf.size + 1);
  }

  /*
   * WHICH places might be which. The union-find already knows; this turns its
   * roots into the pairs a reader can act on, so the column can say "this may
   * be the same as #3" rather than only "one of these may be a duplicate".
   */
  const byRoot = new Map<string, string[]>();
  for (const name of all) {
    const root = parent.has(name) ? find(name) : name;
    byRoot.set(root, [...(byRoot.get(root) ?? []), name]);
  }

  const out = new Map<string, CostumePremises>();
  for (const costume of costumes) {
    const names: string[] = [];
    for (const key of costume.sceneRowIds) {
      const name = premisesOf.get(key);
      if (name === null || name === undefined || name === '') continue;
      if (!names.includes(name)) names.push(name);
    }
    const roots = new Set(names.map((n) => (parent.has(n) ? find(n) : n)));
    const places: PlaceRef[] = names.map((name) => {
      const root = parent.has(name) ? find(name) : name;
      /*
       * Only siblings PRESENT IN THIS SPAN are marked. A place that might be
       * the same as one this costume never visits is a fact about the script,
       * not about this row, and putting it here would make every row carry
       * the whole script's ambiguity.
       */
      const siblings = (byRoot.get(root) ?? [])
        .filter((other) => other !== name && names.includes(other))
        .map((other) => numberOf.get(other) ?? 0)
        .filter((n) => n > 0)
        .sort((a, b) => a - b);
      return { name, number: numberOf.get(name) ?? 0, mayBeSameAs: siblings };
    });
    out.set(costume.id, { names, places, couldCollapseTo: roots.size });
  }
  return out;
}
