/**
 * STYLE PAIRING, BY ARITHMETIC (preview36 `cp-costars`, its "AI Style Pairing"
 * panel; preview36 completion). DECIDED: no model.
 *
 * The design has a model recommend complementary palettes for two characters
 * who share screen time. A model's jobs here are mood, costume briefs and alias
 * resolution, and this is not one of them — so the pairing is what the two
 * characters' saved palettes already say, computed, and never called AI:
 *
 *   - the colours both use: the same #rrggbb in both, exactly. No "close
 *     enough" threshold is guessed;
 *   - whether their MAIN colours separate on screen: the contrast ratio of the
 *     two colours' relative luminance (WCAG 2.x), read against 3 : 1 — the
 *     ratio WCAG 2.2 (success criterion 1.4.11) asks for a shape to be told
 *     apart from what is beside it. Lightness is what keeps two silhouettes
 *     apart on a monitor and in a greyscale print; hue alone does not, for a
 *     colour-blind viewer or a desaturated grade.
 *
 * A character's main colour is the first swatch of its earliest film palette
 * (the palette kept for the whole film), else of its earliest palette of any
 * kind. With no swatch anywhere there is no main colour, and no figure.
 *
 * No React here, so a spec can test the arithmetic directly.
 */

export interface PairPalette {
  id: string;
  name: string;
  kind: string;
  createdAt: string;
  swatches: { id: string; hex: string }[];
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Relative luminance of an sRGB colour, WCAG 2.x: 0 for black, 1 for white. */
export function relativeLuminance(hex: string): number {
  if (!HEX.test(hex)) throw new Error(`not a #rrggbb colour: ${hex}`);
  const channel = (at: number): number => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** (lighter + 0.05) / (darker + 0.05): 1 for two equal colours, 21 for black on white. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** WCAG 2.2, 1.4.11 Non-text Contrast: what a shape needs to be told apart from its neighbour. */
export const SEPARATES_AT = 3;

/** The ratio as a person reads it, rounded down so a 2.96 never reads as a passing 3.0. */
export function ratioText(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)} : 1`;
}

/** Palettes in the order they were made, by time and then id, whatever order they arrived in. */
function byMaking(palettes: readonly PairPalette[]): PairPalette[] {
  return [...palettes].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function mainColour(palettes: readonly PairPalette[]): { hex: string; palette: string } | null {
  const made = byMaking(palettes);
  for (const p of [...made.filter((x) => x.kind === 'film'), ...made.filter((x) => x.kind !== 'film')]) {
    const first = p.swatches[0];
    if (first !== undefined && HEX.test(first.hex)) return { hex: first.hex.toLowerCase(), palette: p.name };
  }
  return null;
}

/** Every colour both characters use, each once, in the first character's order. */
export function sharedColours(a: readonly PairPalette[], b: readonly PairPalette[]): string[] {
  const inB = new Set(b.flatMap((p) => p.swatches.map((s) => s.hex.toLowerCase())));
  return [...new Set(byMaking(a).flatMap((p) => p.swatches.map((s) => s.hex.toLowerCase())))].filter((h) => inB.has(h));
}
