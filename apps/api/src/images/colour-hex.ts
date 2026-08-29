/**
 * A HEX FOR A VOCABULARY WORD, SERVER-SIDE.
 *
 * ── WHY THIS EXISTS WHEN THE WEB ALREADY HAS THE TABLE ──
 *
 * The swatch is rendered by the SERVER, from a stored value, at request time —
 * that rule is what stops the bytes the model sees drifting from the record.
 * So the server needs to turn a colour word into a hex, and the table lives in
 * `apps/web/lib/colour-names.ts`, which the API cannot import: it is a
 * different app, and that module resolves CSS keywords through `document`.
 *
 * Two copies of a table is exactly the shape this codebase keeps getting
 * burned by. The mitigation is not cleverness, it is a TEST: `colour-hex.test`
 * reads the web module's literal and fails if the two disagree. A drift then
 * breaks a build rather than quietly changing what colour somebody's coat is
 * rendered in.
 *
 * ── WHAT A REPRESENTATIVE IS AND IS NOT ──
 *
 * One plausible point per word, not a definition. `burgundy` covers a range;
 * this is a middle of it. That is all a swatch needs to be, because the WORD
 * is still what the designer chose and what the record stores — the swatch is
 * an additional channel for the same fact.
 *
 * Crucially it is the SAME point the picker already showed them under that
 * word, so the image is rendered in the colour they were looking at when they
 * chose it.
 */

/**
 * Representative hexes for vocabulary terms.
 *
 * MUST match `REPRESENTATIVE` in apps/web/lib/colour-names.ts exactly. The
 * test enforces it; do not edit one without the other.
 */
const REPRESENTATIVE: Record<string, string> = {
  burgundy: '#800020', charcoal: '#36454f', mustard: '#d4a017', ochre: '#cc7722',
  rust: '#b7410e', sage: '#9caf88', chestnut: '#954535', chocolate: '#7b3f00',
  cream: '#fffdd0', ivory: '#fffff0', 'off-white': '#faf9f6', scarlet: '#ff2400',
  wine: '#722f37', copper: '#b87333', bronze: '#cd7f32', khaki: '#c3b091',
  taupe: '#b38b6d', mauve: '#e0b0ff', lilac: '#c8a2c8', emerald: '#50c878',
  mint: '#98ff98', rose: '#ff007f', plum: '#8e4585', indigo: '#4b0082',
  tan: '#d2b48c', beige: '#f5f5dc', gold: '#d4af37', golden: '#d4af37',
  silver: '#c0c0c0', navy: '#000080', grey: '#808080', gray: '#808080',
  dark: '#3a3a3a', light: '#e8e8e8', pale: '#e8e4dc', deep: '#2b2b3a',
  bright: '#f5f5f5', muted: '#9a958c', vivid: '#ff4d4d', neon: '#39ff14',
  monochrome: '#7a7a7a', colorful: '#8a8a8a', colourful: '#8a8a8a',
  multicolored: '#8a8a8a', multicoloured: '#8a8a8a',
};

/**
 * The CSS named colours a browser would resolve, which the server cannot ask
 * an engine for.
 *
 * ONLY the ones a costume vocabulary actually uses. The full CSS list is 148
 * entries of `lightgoldenrodyellow`, and carrying it would mean maintaining a
 * table nobody reads to serve words nobody chooses.
 */
const CSS_NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000',
  blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080',
  pink: '#ffc0cb', brown: '#a52a2a', teal: '#008080', olive: '#808000',
  maroon: '#800000', lime: '#00ff00', aqua: '#00ffff', cyan: '#00ffff',
  magenta: '#ff00ff', fuchsia: '#ff00ff', turquoise: '#40e0d0',
  salmon: '#fa8072', coral: '#ff7f50', crimson: '#dc143c', lavender: '#e6e6fa',
  violet: '#ee82ee', tomato: '#ff6347', chocolate2: '#d2691e',
};

/**
 * A hex for a colour word, or null when we do not have one.
 *
 * NULL rather than a fallback grey. A swatch rendered in grey for a colour we
 * cannot resolve would send the model a confident wrong answer, and the caller
 * can fall back to naming the colour in words honestly instead.
 */
export function hexForWord(word: string): string | null {
  const key = word.trim().toLowerCase();
  return REPRESENTATIVE[key] ?? CSS_NAMED[key] ?? null;
}

/** Exposed so the drift test can compare the whole table, not a sample. */
export const REPRESENTATIVE_FOR_TEST: Readonly<Record<string, string>> = REPRESENTATIVE;
