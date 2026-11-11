/**
 * THE INSTRUCTION AN AI EDIT SENDS — built from the pins, and from nothing else.
 *
 * Pure: no database, no clock. The studio's "AI request" tab shows exactly what
 * this returns (through `edit-preview`), and the edit route sends exactly the
 * same text, so what the designer reads is what the model receives.
 *
 * ── ONLY THE PINS SAY WHAT CHANGES ──
 *
 * The fixed text is craft: what kind of request this is, and what must stay
 * the same. It names no colour, fabric, pattern or motif — those words may
 * come only from a pin's Part and Change. `edit-prompt.test.ts` holds the
 * template to the app's attribute vocabularies the same way
 * `prompt-invents-nothing.test.ts` holds the garment templates.
 *
 * ── WHERE, FROM x AND y ALONE ──
 *
 * Thirds of the image: left, centre, right; upper, middle, lower. Left and
 * right are the VIEWER's, as seen in the photo, and the template says so —
 * on a front view the wearer's left is on the viewer's right, on a back view
 * it is not, and a model told "left sleeve" without that would guess.
 */

export type EditView = 'front' | 'back' | 'single';

export interface EditPin {
  id: string;
  type: string;
  label: string;
  comment: string;
  x: number;
  y: number;
  createdAt: string;
}

export class NothingToChange extends Error {
  constructor() {
    super('nothing_to_change: an edit needs at least one pin saying what should change');
    this.name = 'NothingToChange';
  }
}

/** The most pins one image may hold. The API refuses the next one. */
export const MAX_PINS_PER_IMAGE = 30;

export function where(x: number, y: number): string {
  const col = x < 1 / 3 ? 'left' : x < 2 / 3 ? 'centre' : 'right';
  const row = y < 1 / 3 ? 'upper' : y < 2 / 3 ? 'middle' : 'lower';
  if (row === 'middle' && col === 'centre') return 'centre';
  return `${row} ${col}`;
}

/** Creation time, then id — the same order the pin numbers on screen use. */
export function orderPins<T extends { createdAt: string; id: string }>(pins: readonly T[]): T[] {
  return [...pins].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1
    : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const VIEW_PHRASE: Record<EditView, string> = { front: ' (front view)', back: ' (back view)', single: '' };

export function buildEditPrompt(view: EditView, pins: readonly EditPin[]): { lines: string[]; prompt: string } {
  if (pins.length === 0) throw new NothingToChange();
  const lines = orderPins(pins).map((p, i) => `${i + 1}. ${p.label.trim()}: ${p.comment.trim()} (${where(p.x, p.y)})`);
  const prompt = `Edit this photo of a garment${VIEW_PHRASE[view]}. `
    + 'Make only these changes, each at the area described (left and right as seen in the photo):\n'
    + `${lines.join('\n')}\n`
    + "Keep everything else exactly as it is: the garment's shape, cut, fit and folds, the background, "
    + 'the lighting, the camera angle, and any person or mannequin. '
    + 'Do not add any text, numbers, labels or markers to the image.';
  return { lines, prompt };
}
