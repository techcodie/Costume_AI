/**
 * ══ THE MEASUREMENT GRID — REAL DIMENSIONS, NOT DECORATIVE LINES ══
 *
 * ── WHAT MAKES A GRID MEAN SOMETHING ──
 *
 * Lines every twenty pixels are wallpaper. They move when the window moves,
 * they say nothing about the body behind them, and reading a measurement off
 * them is reading a measurement off the display.
 *
 * Every line here is placed at a REAL-WORLD DISTANCE, converted into the
 * model's normalised coordinates and rendered from those. Nothing in this file
 * knows what a pixel is. A line at 60cm is at `1 - 60/heightCm` on every
 * display there has ever been, which is the entire claim: the grid and the body
 * share one coordinate system, so a landmark's position against the grid is a
 * fact about the body rather than about the canvas.
 *
 * ── THE ORIGIN IS THE FLOOR AND THE CENTRE LINE, NOT THE TOP-LEFT CORNER ──
 *
 * A pixel grid starts at the top left because that is where a bitmap starts. A
 * BODY grid starts where a body is measured from: heights run up from the
 * ground, and widths run out from the centre line in both directions. So a
 * horizontal line is "how far off the floor" and a vertical one is "how far
 * from the axis", which are the two questions anybody actually asks of a
 * figure. It also makes the Phase 1 centre line the grid's own zero rather than
 * a decoration drawn on top of it.
 *
 * ── CENTIMETRES ARE CANONICAL, INCHES ARE A DISPLAY ──
 *
 * `lib/units.ts` states the rule and the reason: one stored unit, converted
 * only on the way to a person's eye, because a value stored alongside a unit
 * flag is two values for one fact. The frame below is cm; the inch readings and
 * the feet-and-inches labels are produced here and stored nowhere.
 */
import { cmToIn, inToCm, type MeasurementUnit } from './units';

/**
 * THE REAL-WORLD EXTENT OF THE PICTURE — not of the body in it.
 *
 * This is what the frame's left edge to its right edge actually measures, and
 * what its top edge to its bottom edge measures. The distinction matters: a
 * figure does not fill its photograph, so the frame's height is not the
 * person's height, and reading one as the other is how a grid starts lying.
 */
export interface ModelFrame {
  widthCm: number;
  heightCm: number;
}

/** The brief's own example — 40 inches across, 78 inches tall, which is
 * 6 feet 6 inches. Held in cm because cm is what this codebase stores. */
export const DEFAULT_FRAME: ModelFrame = {
  widthCm: inToCm(40),
  heightCm: inToCm(78),
};

/** What a frame dimension may be set to. Below the first a grid line is wider
 * than the frame; above the second the lines are too dense to read, and a
 * ten-metre photograph is a typo rather than a studio. */
export const FRAME_MIN_CM = 20;
export const FRAME_MAX_CM = 400;

export function clampFrameCm(cm: number): number {
  if (!Number.isFinite(cm)) return FRAME_MIN_CM;
  return Math.min(FRAME_MAX_CM, Math.max(FRAME_MIN_CM, cm));
}

/**
 * ── SPACING IS CHOSEN IN THE UNIT BEING READ, NEVER CONVERTED FROM THE OTHER ──
 *
 * A 2-inch grid shown in centimetres would be lines every 5.08cm, labelled
 * 5.08, 10.16, 15.24 — arithmetically correct and useless to read. Each unit
 * gets its own round interval, so whichever is on screen has whole numbers on
 * it.
 *
 * The major interval is a foot in inches, because that is how the brief states
 * a stature (78 inches is 6.5 × 12) and how anybody says a person's height out
 * loud; and 25cm in centimetres, which divides a two-metre frame into eight
 * readable bands.
 */
interface Spacing { minorCm: number; majorCm: number }

const SPACING: Record<MeasurementUnit, Spacing> = {
  in: { minorCm: inToCm(2), majorCm: inToCm(12) },
  cm: { minorCm: 5, majorCm: 25 },
};

export function spacingFor(unit: MeasurementUnit): Spacing {
  return SPACING[unit];
}

/** Where a landmark is in the real world. All three are derived from the same
 * normalised pair, so they cannot disagree. */
export interface RealPosition {
  /** Distance from the centre line. Negative is toward the left of the frame. */
  offsetCm: number;
  /** Height above the BOTTOM EDGE of the frame. */
  heightCm: number;
  /** Distance from the frame's left edge, for anything that wants the raw
   * horizontal rather than an offset from the axis. */
  fromLeftCm: number;
}

/**
 * NORMALISED -> REAL. The one conversion, used by every reading on the surface.
 *
 * `centre` is passed rather than assumed to be 0.5 because the Phase 1 axis is
 * movable: a figure standing off-centre in a photograph has its centre line put
 * where the body is, and every offset must be measured from THAT.
 */
export function toReal(
  frame: ModelFrame, point: { x: number; y: number }, centre: number,
): RealPosition {
  return {
    offsetCm: (point.x - centre) * frame.widthCm,
    heightCm: (1 - point.y) * frame.heightCm,
    fromLeftCm: point.x * frame.widthCm,
  };
}

/** REAL -> NORMALISED. The exact inverse, so a round trip is the identity and
 * a test can say so rather than trusting it. */
export function toNormalised(
  frame: ModelFrame, real: { offsetCm: number; heightCm: number }, centre: number,
): { x: number; y: number } {
  return {
    x: centre + real.offsetCm / frame.widthCm,
    y: 1 - real.heightCm / frame.heightCm,
  };
}

export interface GridLine {
  /** Normalised position on the frame — the only coordinate this module emits. */
  at: number;
  /** What the line means, in centimetres. */
  valueCm: number;
  /** Majors are labelled and drawn more strongly; minors are the ruler between
   * them. */
  major: boolean;
  /** The label a major carries, already in the unit being displayed. Empty on a
   * minor, which is not labelled. */
  label: string;
}

/**
 * A height, as a person says it.
 *
 * Feet and inches for the inch scale, because a major IS a foot there and
 * "5'6"" is the form a costume department writes a stature in. Plain
 * centimetres otherwise.
 */
export function heightLabel(cm: number, unit: MeasurementUnit): string {
  if (unit === 'cm') return `${Math.round(cm)}cm`;
  const inches = Math.round(cmToIn(cm));
  const feet = Math.floor(inches / 12);
  const rest = inches % 12;
  if (feet === 0) return `${rest}"`;
  return `${feet}'${rest}"`;
}

/** A distance out from the axis, unsigned — the grid is symmetric about the
 * centre line, and a label reading "-12in" on the left half would be stating a
 * sign nobody needs to read off a ruler. */
export function offsetLabel(cm: number, unit: MeasurementUnit): string {
  const magnitude = Math.abs(cm);
  if (unit === 'cm') return `${Math.round(magnitude)}cm`;
  return `${Math.round(cmToIn(magnitude))}"`;
}

/**
 * HORIZONTAL LINES — heights above the floor, running up from the bottom edge.
 *
 * Built by stepping in real centimetres and dividing by the frame, which is
 * what makes the count change when the frame's stated height changes and NOT
 * when the window does. A pixel-spaced grid gets that exactly backwards.
 */
export function horizontalLines(frame: ModelFrame, unit: MeasurementUnit): GridLine[] {
  const { minorCm, majorCm } = SPACING[unit];
  const out: GridLine[] = [];
  /* `<= height + epsilon` so a frame that is an exact multiple of the interval
     gets its topmost line rather than losing it to floating-point drift. */
  for (let cm = 0; cm <= frame.heightCm + 1e-9; cm += minorCm) {
    const major = Math.abs(cm / majorCm - Math.round(cm / majorCm)) < 1e-6;
    out.push({
      at: 1 - cm / frame.heightCm,
      valueCm: cm,
      major,
      label: major ? heightLabel(cm, unit) : '',
    });
  }
  return out;
}

/**
 * VERTICAL LINES — distances out from the centre line, both ways.
 *
 * Stepped outward from the axis rather than across from the left edge, so the
 * centre line is the grid's zero and the two halves are mirror images. A grid
 * that started at the left edge would put its zero wherever the photographer
 * happened to stand.
 */
export function verticalLines(
  frame: ModelFrame, unit: MeasurementUnit, centre: number,
): GridLine[] {
  const { minorCm, majorCm } = SPACING[unit];
  const out: GridLine[] = [];
  const leftCm = centre * frame.widthCm;
  const rightCm = (1 - centre) * frame.widthCm;
  const limit = Math.max(leftCm, rightCm);
  for (let cm = 0; cm <= limit + 1e-9; cm += minorCm) {
    const major = Math.abs(cm / majorCm - Math.round(cm / majorCm)) < 1e-6;
    const label = major ? offsetLabel(cm, unit) : '';
    for (const sign of cm === 0 ? [1] : [-1, 1]) {
      const offset = sign * cm;
      /* A line the frame does not contain is not drawn. The axis can sit
         anywhere, so the two halves legitimately hold different numbers of
         lines, and inventing the missing ones would draw a ruler past the edge
         of the picture. */
      if (offset < -leftCm - 1e-9 || offset > rightCm + 1e-9) continue;
      out.push({ at: centre + offset / frame.widthCm, valueCm: offset, major, label });
    }
  }
  return out;
}

/**
 * ── WHEN THE STATED FRAME DOES NOT MATCH THE PICTURE ──
 *
 * The grid is square in the REAL WORLD: two inches across is two inches up. It
 * only LOOKS square when the frame's stated proportions match the reference
 * image's own. They often will not — the default 40 × 78in frame is far taller
 * relative to its width than a 3:4 photograph — and the cells come out as
 * rectangles.
 *
 * That is not a rendering fault to be hidden by stretching one axis: it is the
 * stated dimensions disagreeing with the picture, which is a real thing to know
 * about and the kind of thing that is only ever noticed if something says it.
 * So it is reported rather than corrected.
 */
export function aspectDisagreement(frame: ModelFrame, imageAspect: number): number {
  const stated = frame.widthCm / frame.heightCm;
  if (!Number.isFinite(imageAspect) || imageAspect <= 0 || stated <= 0) return 0;
  return Math.abs(stated - imageAspect) / imageAspect;
}

/** Above this the cells are visibly not square and the surface says so. Below
 * it the difference is not worth a sentence. */
export const ASPECT_TOLERANCE = 0.05;

/** A frame's dimensions as the controls should show them. */
export function frameDisplay(cm: number, unit: MeasurementUnit): number {
  return unit === 'cm' ? Math.round(cm * 10) / 10 : Math.round(cmToIn(cm) * 10) / 10;
}

/** What a person typed in a frame control, back to canonical cm. */
export function frameFromInput(raw: string, unit: MeasurementUnit): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return clampFrameCm(unit === 'cm' ? parsed : inToCm(parsed));
}
