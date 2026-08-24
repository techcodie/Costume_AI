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

export interface CostumePremises {
  /** Distinct premises across the span, in document order of first appearance. */
  names: string[];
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

  const out = new Map<string, CostumePremises>();
  for (const costume of costumes) {
    const names: string[] = [];
    for (const key of costume.sceneRowIds) {
      const name = premisesOf.get(key);
      if (name === null || name === undefined || name === '') continue;
      if (!names.includes(name)) names.push(name);
    }
    const roots = new Set(names.map((n) => (parent.has(n) ? find(n) : n)));
    out.set(costume.id, { names, couldCollapseTo: roots.size });
  }
  return out;
}
