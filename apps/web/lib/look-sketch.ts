/**
 * THE LOOK SKETCH (preview36 `lookSVG`, `lookKind`; D43) — the facts it is
 * drawn from, and the HTML's rules for its kind. No React here.
 *
 * Where a look has no picture, the screen draws the HTML's look sketch: one
 * of four figures — coat, gown, suit, kurta — in the look's own three colours.
 * It is a drawing, never a photograph or a render, and it always carries the
 * label "Sketch from the look's colours".
 *
 * ── THE KIND: THE HTML'S RULES, IN ITS ORDER ──
 *
 * `lookKind` matched words in a look's name, first rule first; here it reads
 * the name and then the garments the look's own list names. A look nothing
 * matches is drawn as the coat, which is the drawing the HTML's `lookSVG`
 * falls back to.
 *
 * ── THE COLOURS: THE LOOK'S, OR NONE ──
 *
 * The three colours are the look's chosen primary, secondary and accent. A
 * colour nobody chose is drawn in a neutral stone, never a colour made up; a
 * look with no colour at all is labelled as having none, since "from the
 * look's colours" would not be true of it.
 */

export interface LookSketchFacts {
  colors: { primary: string | null; secondary: string | null; accent: string | null };
  /** The look's own garment list (apps/api/src/look-sketch.ts). */
  items: string[];
}

export type LookKind = 'coat' | 'gown' | 'suit' | 'kurta';

/** preview36 `lookKind`, rule for rule, on the look's name and then its garments. */
export function lookKind(name: string, items: readonly string[] = []): LookKind {
  const n = [name, ...items].join(' ').toLowerCase();
  if (/gown|cape|saree|corset/.test(n)) return 'gown';
  if (/coat|uniform|jacket|layers|sash|medal|frock/.test(n)) return 'coat';
  if (/dress/.test(n)) return 'gown';
  if (/suit|knit|trench|tie/.test(n)) return 'suit';
  if (/kurta|linen|co-ord|sherwani/.test(n)) return 'kurta';
  return 'coat';
}

/**
 * THE DRAWING'S OWN COLOURS — the HTML's, not the design system's. They are
 * the sketch's paper, skin, hair and shadow, as `lookSVG` paints them; no
 * screen uses them for anything else, which is why they are not tokens.
 */
export const SKETCH_INK = {
  paperTop: '#f6f0e2',
  paperBottom: '#e6dcc6',
  shadow: 'rgba(0,0,0,.08)',
  skin: '#d6b08c',
  hair: '#3a2a20',
  shoe: '#2a2a2a',
  boot: '#2a2420',
  /** A colour nobody chose: stone, light to dark for the three roles. */
  unchosen: ['#cfc6b4', '#e4ddcf', '#a69c88'] as const,
} as const;

/** The three colours to draw with, each the look's own or stone where none was chosen. */
export function sketchPalette(colors: LookSketchFacts['colors']): [string, string, string] {
  return [
    colors.primary ?? SKETCH_INK.unchosen[0],
    colors.secondary ?? SKETCH_INK.unchosen[1],
    colors.accent ?? SKETCH_INK.unchosen[2],
  ];
}

/** Whether the look chose any colour at all: the label must not claim colours a look does not have. */
export const hasColours = (colors: LookSketchFacts['colors']): boolean =>
  colors.primary !== null || colors.secondary !== null || colors.accent !== null;

export const SKETCH_LABEL = 'Sketch from the look’s colours';
export const SKETCH_LABEL_NO_COLOURS = 'Sketch — this look has no colours chosen yet';
