/**
 * ══ THE STAND-IN PHOTOGRAPHS ══
 *
 * Actor Fitting & Measurement used to show one drawn mannequin whenever the
 * actor had no photograph. The sizing read as a diagram, and a costume
 * department reads bodies, not diagrams. These are photographs of stand-in
 * figures: eight bodies, four women and four men, each from the front, the
 * side and the back. The figure closest to the specification's measurements
 * is shown, and the projection redraws it as the measurements change.
 *
 * ── WHAT A STAND-IN IS, AND IS NOT ──
 *
 * A stand-in is nobody. The pictures were made with an image model for this
 * product, of people who do not exist, and every surface that shows one says
 * it is a stand-in and not the actor. The same rule that keeps a stock
 * photograph off a character card applies: a picture of somebody would be
 * read as this actor, so a stand-in always carries the word.
 *
 * Only a specification marked woman or man gets one. With no body kind
 * chosen, the neutral mannequin stays: a stand-in of a guessed sex is the
 * failure the mannequin was drawn to end, when a male lead stood on a woman's
 * figure. A child's body has no photograph either, on purpose; the mannequin
 * stands in for it.
 *
 * ── ONE FRAME FOR ALL OF THEM ──
 *
 * Every picture is 900 x 1200 with the crown at y 58, the soles at y 1138 and
 * the centre line at x 450: the mannequin's own frame. So the landmarks, the
 * body outline and the projection's bands mean the same thing on a stand-in
 * as on the mannequin. Each picture's own bands — where its shoulder, chest,
 * waist, hip and thigh are and how wide — were measured off the picture
 * (`stand-in-geometry.ts`), and a test holds every one against its picture.
 */
import type { SimulationBodyKind, SketchView } from './api';
import type { BodyNumbers, FigureBuild } from './body-figure';
import type { WarpRegion } from './body-warp';
import { STAND_IN_GEOMETRY } from './stand-in-geometry';

export type StandInKind = 'woman' | 'man';
export type StandInBuild = 'slim' | 'regular' | 'curvy' | 'athletic' | 'plus-size';
/** `cx` on a profile only: the band's own centre, as a fraction of the frame's width. */
export type StandInBands = Partial<Record<WarpRegion, { y: number; halfWidth: number; cx?: number }>>;

export interface StandIn {
  /** Stable: the file names are built from it. */
  id: string;
  kind: StandInKind;
  build: StandInBuild;
  /**
   * Rough girths, in cm, of the body the picture shows. USED ONLY TO CHOOSE
   * the closest stand-in, never shown and never a reference for the
   * projection — the projection is always against the specification's own
   * measurements. Women's from the body-type presets (`body-types.ts`), men's
   * from ordinary men's size charts.
   */
  roughCm: Readonly<Record<WarpRegion, number>>;
}

export const BUILD_LABEL: Record<StandInBuild, string> = {
  slim: 'Slim', regular: 'Regular', curvy: 'Curvy', athletic: 'Athletic', 'plus-size': 'Plus size',
};
export const KIND_LABEL: Record<StandInKind, string> = { woman: 'Woman', man: 'Man' };

export const STAND_INS: readonly StandIn[] = [
  { id: 'woman-slim', kind: 'woman', build: 'slim', roughCm: { shoulder: 37.5, chest: 84, waist: 64, hip: 89, thigh: 50 } },
  { id: 'woman-regular', kind: 'woman', build: 'regular', roughCm: { shoulder: 39.5, chest: 91.5, waist: 74, hip: 97, thigh: 56 } },
  { id: 'woman-curvy', kind: 'woman', build: 'curvy', roughCm: { shoulder: 38.5, chest: 99, waist: 71, hip: 106, thigh: 61 } },
  { id: 'woman-plus', kind: 'woman', build: 'plus-size', roughCm: { shoulder: 42, chest: 112, waist: 100, hip: 120, thigh: 70 } },
  { id: 'man-slim', kind: 'man', build: 'slim', roughCm: { shoulder: 42, chest: 88, waist: 74, hip: 90, thigh: 50 } },
  { id: 'man-regular', kind: 'man', build: 'regular', roughCm: { shoulder: 45, chest: 98, waist: 84, hip: 98, thigh: 56 } },
  { id: 'man-athletic', kind: 'man', build: 'athletic', roughCm: { shoulder: 48, chest: 106, waist: 80, hip: 98, thigh: 58 } },
  { id: 'man-plus', kind: 'man', build: 'plus-size', roughCm: { shoulder: 47, chest: 118, waist: 110, hip: 114, thigh: 68 } },
];

/** The stand-ins of one kind, slimmest first — the order the chooser lists them. */
export function standInsOf(kind: StandInKind): StandIn[] {
  return STAND_INS.filter((s) => s.kind === kind);
}

/** The body kind a stand-in can be shown for: a woman or a man, else none. */
export function standInKind(kind: SimulationBodyKind | null): StandInKind | null {
  return kind === 'woman' || kind === 'man' ? kind : null;
}

/**
 * The stand-in closest to these measurements: the smallest sum of squared
 * RELATIVE differences over the regions both have. Relative, so a 4 cm gap at
 * the shoulder counts for more than a 4 cm gap at the hip. With no
 * measurement at all, the regular figure — the one nearest the standard body
 * the mannequin draws.
 */
export function closestStandIn(kind: StandInKind, bodyCm: Partial<Record<WarpRegion, number>>): StandIn {
  const pool = standInsOf(kind);
  let best: StandIn | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const s of pool) {
    let score = 0;
    let used = 0;
    for (const [region, cm] of Object.entries(bodyCm) as [WarpRegion, number | undefined][]) {
      if (cm === undefined || !Number.isFinite(cm) || cm <= 0) continue;
      const d = (cm - s.roughCm[region]) / s.roughCm[region];
      score += d * d;
      used += 1;
    }
    if (used === 0) score = s.build === 'regular' ? 0 : 1;
    if (score < bestScore) { best = s; bestScore = score; }
  }
  if (best === null) throw new Error(`impossible: no stand-in of kind ${kind}`);
  return best;
}

/** Whether any measurement a stand-in is matched on is present. */
export function standInMeasured(bodyCm: Partial<Record<WarpRegion, number>>): boolean {
  return Object.values(bodyCm).some((cm) => cm !== undefined && Number.isFinite(cm) && cm > 0);
}

/**
 * Why the stand-in on screen is that one: the closest to the measurements,
 * picked by a person, or the regular figure because nothing it is matched on
 * is measured yet — "closest to these measurements" would then be a claim
 * about numbers that do not exist.
 */
export type StandInBasis = 'closest' | 'chosen' | 'unmeasured';

/** The words every surface uses for each basis: one spelling, so the label, the note and the caption cannot disagree. */
export const STAND_IN_WHY: Record<StandInBasis, string> = {
  closest: 'the figure closest to these measurements',
  chosen: 'as chosen',
  unmeasured: 'the regular figure until a shoulder, chest, waist, hip or thigh is measured',
};

export function standInById(id: string): StandIn | null {
  return STAND_INS.find((s) => s.id === id) ?? null;
}

/** Where a stand-in's picture of one side is served. */
export function standInSrc(standIn: StandIn, view: SketchView): string {
  return `/stand-ins/${standIn.id}-${view}.webp`;
}

/** The picture's own bands for one side, measured off it. */
export function standInBands(standIn: StandIn, view: SketchView): StandInBands {
  const g = STAND_IN_GEOMETRY[standIn.id];
  if (g === undefined) throw new Error(`impossible: stand-in ${standIn.id} has no measured geometry`);
  return g[view];
}

/**
 * The bands as the projection reads them. The projection widens a band about
 * the frame's centre line, so a profile's band — centred on its own `cx` —
 * reaches out to its FARTHER edge from that line; otherwise the near edge
 * would be moved and the far one left standing.
 */
export function standInWarpBands(bands: StandInBands): Partial<Record<WarpRegion, { y: number; halfWidth: number }>> {
  const out: Partial<Record<WarpRegion, { y: number; halfWidth: number }>> = {};
  for (const [region, b] of Object.entries(bands) as [WarpRegion, { y: number; halfWidth: number; cx?: number } | undefined][]) {
    if (b === undefined) continue;
    out[region] = { y: b.y, halfWidth: b.halfWidth + Math.abs((b.cx ?? 0.5) - 0.5) };
  }
  return out;
}

/** What a stand-in is called on screen — always with the word that says it is not the actor. */
export function standInName(standIn: StandIn): string {
  return `${KIND_LABEL[standIn.kind]} · ${BUILD_LABEL[standIn.build]} stand-in`;
}

/**
 * The five girths a stand-in is matched on, off a person's own numbers — the
 * same five the tapes on the photograph carry. A number that is missing, not
 * finite or not positive is not a girth.
 */
export const STAND_IN_GIRTHS: readonly { region: WarpRegion; field: keyof BodyNumbers }[] = [
  { region: 'shoulder', field: 'shoulderWidthCm' },
  { region: 'chest', field: 'chestCm' },
  { region: 'waist', field: 'waistCm' },
  { region: 'hip', field: 'hipsCm' },
  { region: 'thigh', field: 'thighCm' },
];

export function standInGirths(numbers: BodyNumbers): Partial<Record<WarpRegion, number>> {
  const out: Partial<Record<WarpRegion, number>> = {};
  for (const { region, field } of STAND_IN_GIRTHS) {
    const v = numbers[field];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[region] = v;
  }
  return out;
}

/**
 * The stand-in for one person, and why that one: the figure closest to their
 * girths, or the regular figure while none is measured. One answer for the
 * Body view, the character's Body card and the roster's thumbnail, so the
 * three cannot show different people for the same numbers.
 */
export function pickStandIn(kind: StandInKind, numbers: BodyNumbers): { figure: StandIn; basis: 'closest' | 'unmeasured' } {
  const girths = standInGirths(numbers);
  return { figure: closestStandIn(kind, girths), basis: standInMeasured(girths) ? 'closest' : 'unmeasured' };
}

/**
 * The stand-in kind for a person's build: a woman's or a man's adult build has
 * a photograph, a child's has none (on purpose) and no build has none (a sex
 * we guessed is never shown).
 */
export function standInKindOfBuild(build: FigureBuild | null): StandInKind | null {
  return build === 'woman' || build === 'man' ? build : null;
}
