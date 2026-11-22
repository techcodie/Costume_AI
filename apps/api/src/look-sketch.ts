/**
 * WHAT A LOOK'S SKETCH IS DRAWN FROM (D43; Update 5, Prompt 13h).
 *
 * Where a look has no picture, the screen draws preview36's look sketch
 * (`lookSVG`), coloured from the look's own palette and shaped by its kind,
 * which the HTML's `lookKind` reads from the look's name and garments. This
 * hands the page exactly those facts from the costume's stored config
 * (routes/costumes.ts `CostumeConfig`): the three chosen colours — each null
 * where none was chosen, never a colour made up — and the garments the look's
 * own list names. The drawing itself is the page's (components/LookSketch.tsx).
 */

export interface LookSketchFacts {
  colors: { primary: string | null; secondary: string | null; accent: string | null };
  /** The look's own garment list: its filled component slots, then its accessories. */
  items: string[];
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const SLOTS = ['top', 'bottom', 'outerwear', 'footwear'] as const;

export function sketchOf(config: unknown): LookSketchFacts {
  const c = (typeof config === 'object' && config !== null ? config : {}) as {
    colors?: Record<string, unknown>; components?: Record<string, unknown>; accessories?: unknown;
  };
  const colour = (k: string): string | null => {
    const v = c.colors?.[k];
    return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null;
  };
  const items = [
    ...SLOTS.map((k) => c.components?.[k]).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim()),
    ...(Array.isArray(c.accessories) ? c.accessories.filter((a): a is string => typeof a === 'string' && a.trim() !== '').map((a) => a.trim()) : []),
  ];
  return { colors: { primary: colour('primary'), secondary: colour('secondary'), accent: colour('accent') }, items };
}
