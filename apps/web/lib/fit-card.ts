/**
 * THE FIT CARD'S DATA (Update 5, Prompt 14f) — one shape for the printed card,
 * the team's "Measurements sent" and the workshop desk, so the three cannot
 * describe one person three ways. Body-simulation work requested by techcodie
 * (Update 5, Prompt 14).
 *
 * The snapshot shapes mirror `apps/api/src/body/snapshots.ts`: what a workshop
 * was SENT, which never changes, and — for the team only — the card now and
 * every field that differs.
 */
import type { BodyNumbers, FigureBuild } from './body-figure';
import { BODY_ROWS, numbersOf } from './body-view';

/** A card's numbers as sent: every 14b number in cm (weight in kg), the sizes and the notes. */
export type SnapshotNumbers = Record<string, number | string | null>;

export interface CardBody {
  characterName: string;
  numbers: SnapshotNumbers;
  build: FigureBuild | null;
  measuredOn: string | null;
  measuredBy: string | null;
}

export interface Snapshot extends CardBody {
  id: string;
  characterId: string | null;
  supersedesId: string | null;
  capturedAt: string;
  capturedBy: string;
}

export interface Change { field: string; label: string; from: number | string | null; to: number | string | null; text: string }

export interface SnapshotChain {
  key: string;
  characterId: string | null;
  characterName: string;
  removed: boolean;
  newest: Snapshot;
  previous: Snapshot[];
}

export interface TeamChain extends SnapshotChain {
  current: CardBody | null;
  changes: Change[];
}

/** The body numbers a card holds, for the figure and the list. */
export function cardNumbers(numbers: SnapshotNumbers): BodyNumbers {
  const out: Partial<Record<string, number | null>> = {};
  for (const [k, v] of Object.entries(numbers)) if (typeof v === 'number') out[k] = v;
  return numbersOf(out as Parameters<typeof numbersOf>[0]);
}

const textOf = (v: number | string | null | undefined): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** The three sizes and the notes, as written. */
export function cardSizes(numbers: SnapshotNumbers): { shirt: string | null; trouser: string | null; shoe: string | null; notes: string | null } {
  return {
    shirt: textOf(numbers['shirtSize']), trouser: textOf(numbers['trouserSize']),
    shoe: textOf(numbers['shoeSize']), notes: textOf(numbers['notes']),
  };
}

/** "Changed since sent: chest 102 → 104 cm, waist 86 → 88 cm". */
export function changedLine(changes: readonly Change[]): string {
  return `Changed since sent: ${changes.map((c) => c.text).join(', ')}`;
}

const HISTORY_FIELDS: readonly { field: string; label: string; unit: string | null }[] = [
  ...BODY_ROWS.map((r) => ({ field: r.field, label: r.label.toLowerCase(), unit: r.kind === 'weight' ? 'kg' : 'cm' })),
  { field: 'shirtSize', label: 'shirt size', unit: null },
  { field: 'trouserSize', label: 'trouser size', unit: null },
  { field: 'shoeSize', label: 'shoe size', unit: null },
];

/**
 * WHAT AN OLDER CARD SAID WHERE THE NEWER ONE DIFFERS — the desk's "previous
 * values", listed under "Updated <date>". History only: the team's "Changed
 * since sent" is the API's own comparison, never this one.
 */
export function previousValues(older: SnapshotNumbers, newer: SnapshotNumbers): string[] {
  const out: string[] = [];
  for (const { field, label, unit } of HISTORY_FIELDS) {
    const a = older[field] ?? null;
    const b = newer[field] ?? null;
    if (a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.05)) continue;
    if (a === null) out.push(`${label} not ${unit === null ? 'recorded' : 'measured'}`);
    else out.push(typeof a === 'number' ? `${label} ${String(Number(a.toFixed(1)))} ${unit ?? ''}`.trim() : `${label} ${a}`);
  }
  return out;
}
