/**
 * WHICH GARMENT, WHEN THE SCRIPT OFFERS A CHOICE.
 *
 * ── THE PROBLEM ──
 *
 * Extraction returns `alternatives`: "ankle boots or flats" is ONE costume slot
 * with two candidates. It is not two garments.
 *
 * Splitting it into two entries is the cheaper fix and it is wrong — it
 * double-counts the wardrobe by exactly the tier rate, which is the
 * phantom-character failure with a price attached. Silently picking the first
 * is a choice made invisibly, which is the thing this codebase refuses
 * everywhere else, and it is what the image spike caught the model doing.
 *
 * So the slot stays undecided until a PERSON decides, and an undecided costume
 * is not costed. CANNOT ESTIMATE with the remedy named is the honest answer,
 * and it is a worse-looking total.
 *
 * ── THE CHOICE IS AN OPERATION ──
 *
 * Not a column. Every other user decision in this product is an entry in the
 * append-only log — it replays onto a re-parse, it undoes, and it carries who
 * made it and when. A garment choice is a user decision and gets the same
 * treatment for the same reasons.
 */
import type { Operation } from '../breakdown/types.js';

export interface GarmentChoice {
  costumeKey: string;
  /** The `item` text of the slot being decided. */
  item: string;
  /** The garment picked — either `item` itself or one of its `alternatives`. */
  chosen: string;
  seq: number;
}

/** `costumeKey` -> `item` -> the garment chosen. Last decision wins. */
export function garmentChoices(log: readonly Operation[]): Map<string, Map<string, string>> {
  const undone = new Set(
    log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])),
  );
  const out = new Map<string, Map<string, string>>();
  for (const op of log) {
    if (undone.has(op.seq)) continue;
    if (op.body.kind !== 'choose_garment') continue;
    const { costumeKey, item, chosen } = op.body;
    const slots = out.get(costumeKey) ?? new Map<string, string>();
    // LAST WINS rather than first: a person changing their mind is the normal
    // case, and an undo already covers "take it back entirely".
    slots.set(item, chosen);
    out.set(costumeKey, slots);
  }
  return out;
}

export interface UndecidedSlot {
  item: string;
  alternatives: string[];
}

/**
 * Slots in this costume that still offer a choice nobody has made.
 *
 * A garment with no `alternatives` is never undecided. A garment whose entry
 * predates the split has no `alternatives` field at all, which reads the same
 * way — correctly: it was never ASKED for alternatives, so it has none to
 * resolve, and treating "not asked" as "undecided" would take every old look
 * out of the budget for a question that was never put.
 */
/**
 * DEGENERATE ALTERNATIVES, REMOVED DETERMINISTICALLY.
 *
 * The extraction cannot reliably tell "the script offered a choice" from "I can
 * think of substitutes". Measured on look-v3: 18% of garments came back with
 * alternatives, and the sample contained the literal string "none", the item
 * repeated as its own alternative (`earrings` → ["earrings"]), and invented
 * substitutes the script never mentioned (`jacket` → ["denim jacket",
 * "leather jacket"]).
 *
 * The first two are decidable without judgement and are removed here. The third
 * is NOT — telling an invented substitute from a real one requires reading the
 * screenplay, which is the thing we are not going to do in a filter.
 *
 * So this narrows the noise; it does not eliminate it. That limit is the reason
 * the budget does not yet gate on alternatives — see §9.
 */
function realAlternatives(item: string, alternatives: readonly string[]): string[] {
  const self = item.trim().toLowerCase();
  const seen = new Set<string>([self]);
  const out: string[] = [];
  for (const raw of alternatives) {
    const value = raw.trim();
    const key = value.toLowerCase();
    // "none" is the model filling a required array, not naming a garment.
    if (value === '' || key === 'none' || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export function undecidedSlots(
  items: readonly { item: string; alternatives?: string[] }[],
  chosen: Map<string, string> | undefined,
): UndecidedSlot[] {
  const out: UndecidedSlot[] = [];
  for (const entry of items) {
    const alternatives = realAlternatives(entry.item, entry.alternatives ?? []);
    if (alternatives.length === 0) continue;
    if (chosen?.get(entry.item) !== undefined) continue;
    out.push({ item: entry.item, alternatives });
  }
  return out;
}
