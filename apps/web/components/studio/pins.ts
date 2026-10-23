/**
 * The studio's tools, over the EXISTING annotation type vocabulary (0081).
 * A tool presets a type; Shape and Note let the editor pick among theirs.
 * Nothing here adds a type the database would refuse.
 */
import type { AnnotationType, MoodboardImageAnnotation } from '../../lib/api';

export type ToolKey = 'color' | 'print' | 'fabric' | 'embroidery' | 'shape' | 'note' | 'comment';

export interface Tool {
  key: ToolKey;
  label: string;
  /** The types this tool may set; the first is the preset. */
  types: readonly AnnotationType[];
  /** A CSS custom property from :root (PIN in lib/tokens.ts). */
  colourVar: string;
}

export const TOOLS: readonly Tool[] = [
  { key: 'color', label: 'Colour', types: ['color'], colourVar: 'var(--pin-color)' },
  { key: 'print', label: 'Pattern', types: ['print'], colourVar: 'var(--pin-print)' },
  { key: 'fabric', label: 'Fabric', types: ['fabric'], colourVar: 'var(--pin-fabric)' },
  { key: 'embroidery', label: 'Embroidery', types: ['embroidery'], colourVar: 'var(--pin-embroidery)' },
  { key: 'shape', label: 'Shape', types: ['garment', 'silhouette', 'neckline', 'sleeve'], colourVar: 'var(--pin-shape)' },
  { key: 'note', label: 'Note', types: ['detail', 'other'], colourVar: 'var(--pin-note)' },
];

/** Not a pin type: arming it places a comment on a point of the picture. */
export const COMMENT_TOOL: Tool = { key: 'comment', label: 'Comment', types: [], colourVar: 'var(--pin-comment)' };

export const TYPE_LABEL: Record<AnnotationType, string> = {
  garment: 'Garment', silhouette: 'Silhouette', neckline: 'Neckline', sleeve: 'Sleeve', fabric: 'Fabric',
  print: 'Pattern', embroidery: 'Embroidery', color: 'Colour', detail: 'Detail', other: 'Other',
};

export function toolForType(type: AnnotationType): Tool {
  const found = TOOLS.find((t) => t.types.includes(type));
  // Every type is in exactly one tool above; the fallback keeps the type
  // system honest without inventing a colour.
  return found ?? (TOOLS[5] as Tool);
}

/** Creation time, then id — the same order the AI instruction numbers them in. */
export function ordered(pins: readonly MoodboardImageAnnotation[]): MoodboardImageAnnotation[] {
  return [...pins].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1
    : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const round6 = (v: number): number => Math.min(1, Math.max(0, Number(v.toFixed(6))));

export const PIN_INSTRUCTIONS =
  'Use the arrow keys to move this pin, Shift for bigger steps. Enter edits it, Delete removes it.';
