/**
 * A COLOUR HAS A HEX FOR THE EYE AND A WORD FOR THE PROMPT.
 *
 * ── THE RULE THAT DOES NOT BEND ──
 *
 * **The WORD is what gets stored and sent.** A prompt takes words, not hex —
 * the renderer cannot be told `#B8860B` and it can be told `mustard`. The hex
 * exists so a person can see what they are choosing, and the spec already
 * settled that it is display-only: if the word and the hex ever disagree, the
 * word wins and the hex is a stale swatch.
 *
 * So a picker does not store a colour. It RESOLVES to a word, and the
 * resolution is shown.
 *
 * ── ONE MATCHER, TWO CALLERS ──
 *
 * The image extraction needs to turn a swatch into a word, and the escape
 * hatch on the picker needs the same thing. Two implementations would drift,
 * and they would drift in the direction that matters: a designer picking the
 * same colour by two routes and getting two different words.
 */

/**
 * Representative hexes for vocabulary terms CSS does not know.
 *
 * ── WHY A TABLE AND NOT A GUESS ──
 *
 * The browser resolves `teal` and `olive` because they are CSS keywords. It
 * does not resolve `burgundy`, `charcoal` or `mustard`, and a swatch that
 * silently fell back to grey would tell a designer those colours do not exist.
 *
 * These are ONE representative point each, not a definition. `burgundy` covers
 * a range and this is a plausible middle of it — which is all a swatch needs to
 * be, because the WORD is the thing being chosen.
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

/** sRGB 0-255 for a hex. */
function toRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (m === null) return null;
  const n = Number.parseInt(m[1] ?? '', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * CIELAB, because RGB distance is not perceptual.
 *
 * Nearest-in-RGB puts a mid navy closer to a mid brown than to a light blue,
 * so the nearest name comes out wrong in a way that looks arbitrary rather
 * than debatable — and a designer who cannot predict the answer stops using
 * the control.
 */
function toLab(rgb: [number, number, number]): [number, number, number] {
  const lin = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  // sRGB D65 -> XYZ
  const x = (0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047;
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const z = (0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Straight ΔE*ab. Good enough to pick a name out of sixty. */
function deltaE(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * A hex to show for a vocabulary word, or null when there is none.
 *
 * Tries the table first, then the browser's own CSS keyword resolution. Null
 * rather than a fallback grey: a swatch that shows grey for a colour it does
 * not know is a swatch that lies, and a word with no swatch is a true state
 * the UI can render as itself.
 */
export function hexForWord(word: string): string | null {
  const known = REPRESENTATIVE[word.toLowerCase()];
  if (known !== undefined) return known;
  if (typeof document === 'undefined') return null;
  if (!CSS.supports('color', word)) return null;
  // Resolve the keyword through the engine rather than keeping a second copy
  // of the CSS colour list.
  const probe = document.createElement('span');
  probe.style.color = word;
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(computed);
  if (m === null) return null;
  return `#${[m[1], m[2], m[3]]
    .map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
}

export interface Resolution {
  /** The vocabulary word this hex resolves to. */
  word: string;
  /** How far off it is, in ΔE. Small is a close match; large is a compromise. */
  distance: number;
  /** The representative hex of the WORD, so the two can be shown side by side. */
  wordHex: string | null;
}

/**
 * The nearest vocabulary word to a hex.
 *
 * `permitted` is passed in rather than read from a constant, because the
 * vocabulary is a table that grows — resolving against a hardcoded list would
 * mean a designer could add `oxblood` and the picker would still refuse to
 * find it.
 *
 * Returns null when nothing can be resolved, which is a real state: a
 * vocabulary with no colours in it has no nearest word, and inventing one
 * would be the picker choosing rather than the designer.
 */
export function nearestWord(hex: string, permitted: readonly string[]): Resolution | null {
  const rgb = toRgb(hex);
  if (rgb === null || permitted.length === 0) return null;
  const target = toLab(rgb);
  let best: Resolution | null = null;
  for (const word of permitted) {
    const wordHex = hexForWord(word);
    if (wordHex === null) continue;
    const candidate = toRgb(wordHex);
    if (candidate === null) continue;
    const d = deltaE(target, toLab(candidate));
    if (best === null || d < best.distance) best = { word, distance: d, wordHex };
  }
  return best;
}

/**
 * WHETHER A RESOLUTION IS CLOSE ENOUGH TO PASS WITHOUT COMMENT.
 *
 * ΔE around 10 is "clearly a different colour to a careful eye". Above it the
 * UI says so rather than presenting the word as though it were what the
 * designer picked — silently renaming somebody's choice is the thing this
 * whole feature exists to avoid.
 */
export const RESOLUTION_IS_LOOSE = 10;
