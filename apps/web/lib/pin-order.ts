/**
 * MADE TO MEASURE: THE ORDER OF A PERSON'S PINS, BY IDENTITY (preview36
 * 8441–8485, "drag to reorder"; 0135).
 *
 * Every function here takes and returns pin IDS. Nothing is addressed by its
 * index: a drag names the pin it dropped and the pin it landed on, a keyboard
 * move names the pin it moves, and what is saved is the ids in order. Index
 * arithmetic happens only inside these functions, on a list they just built,
 * and never leaves them.
 *
 * No React here, so it is testable on its own.
 */

/**
 * The pins in the order shown. Pins the saved order does not name — added
 * after the arranging — come first, in the order they were listed (newest
 * first, as an unarranged board reads); then the saved order. A saved id with
 * no pin (deleted since) is skipped, because that pin is gone.
 */
export function arrange<T extends { id: string }>(pins: readonly T[], order: readonly string[]): T[] {
  const byId = new Map(pins.map((p) => [p.id, p]));
  const placed = new Set<string>();
  const arranged: T[] = [];
  for (const id of order) {
    const pin = byId.get(id);
    if (pin === undefined || placed.has(id)) continue;
    placed.add(id);
    arranged.push(pin);
  }
  return [...pins.filter((p) => !placed.has(p.id)), ...arranged];
}

/** One step earlier (-1) or later (+1). A pin already at that end stays; an unknown id changes nothing. */
export function moveBy(ids: readonly string[], id: string, step: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * The dragged pin, dropped on another: it takes that pin's place, and the
 * pins between shift toward where it came from — so dragging forward lands it
 * after the target and dragging back lands it before. Unknown ids, or a pin
 * dropped on itself, change nothing.
 */
export function moveOnto(ids: readonly string[], id: string, onto: string): string[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(onto);
  if (from < 0 || to < 0 || from === to) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}
