/**
 * ══ A REFERENCE PERSON — PROPORTIONS, NOT A BODY — PHASE 9 ══
 *
 *     reference image -> marks placed BY HAND on it
 *                     -> proportions, read off the marks (dimensionless)
 *                     -> × this body's own MEASURED height -> estimates
 *                     -> the SAME write a typed measurement makes
 *                     -> measurements -> the SAME engine -> the body
 *
 * ── THE REFERENCE IS NOT THE BODY ──
 *
 * Nothing in this file produces geometry the body is drawn from. The engine is
 * `bodyFromMeasurements(landmarks, measurements, shape)`, and a reference
 * reaches it only as MEASUREMENTS, and only once somebody applies them.
 *
 * Its marks are never the engine's `base`, and that is a decision rather than
 * an omission. Phase 5 scales the base by measurement ÷ standard, so a
 * reference person's own widths used as the base would then be multiplied by
 * this body's ratios — a drawing that is half of each person and a picture of
 * neither.
 *
 * ── NOTHING HERE LOOKS AT THE PICTURE ──
 *
 * No pixel of the reference is read. The marks are placed by a person, and the
 * one fact taken from the image itself is its aspect ratio, which is needed to
 * put a horizontal span and a vertical one into the same units. There is no
 * detector and no model, and a surface that implied otherwise would be claiming
 * an analysis that never happened.
 *
 * ── ONE POINT SYSTEM ──
 *
 * The marks ARE the Phase 1 landmarks — the same ids, the same `movePoint`, the
 * same symmetry — placed on a different picture. The only additions are the two
 * ends of the stature, crown and floor. The engine DERIVES both from the neck
 * and the ankle, which is right for the stand-in and wrong for a person whose
 * head is their own size. Both sit on the centre line, so each is a height and
 * nothing else — a level, not a second kind of point.
 *
 * ── WHAT A FRONT PICTURE CAN HONESTLY GIVE ──
 *
 *   leg length      a vertical: hip level to the floor
 *   shoulder width  a width: what a front view actually shows
 *   arm length      a span, shoulder to wrist — shown whole only while the arm
 *                   hangs straight and square to the camera
 *
 * Every girth is refused, as `body-measurements.ts` refuses them everywhere: a
 * picture shows a width, a circumference goes round the back, and nothing in a
 * photograph knows how deep a body is. Height is never proposed either: it is
 * the one number a proportion needs from OUTSIDE the picture to become a length.
 *
 * ── EVERY RESULT IS AN ESTIMATE ──
 *
 * A proportion times a height assumes the body shares the reference's
 * proportions, that the reference stands square to the camera with no
 * perspective, and that each mark is where its name says. Those are
 * assumptions, so the output is called an estimate wherever it is shown, and it
 * becomes a measurement only when a person applies it — after which it is as
 * editable as one they typed, because it is one.
 */
import { bodyFromMeasurements } from './body-engine';
import {
  BODY_MEASUREMENTS, measurementDef, readMeasurement, type Binding, type BodyMeasurementId,
} from './body-measurements';
import {
  BODY_POINT_IDS, DEFAULT_POSITIONS, bodyPoint, movePoint, partnerOf,
  type BodyPointId, type BodyPointPositions, type Vec2,
} from './body-points';
import type { StoredReferenceMark } from './api';
import { planMeasurement, type PresetWrite } from './body-types';

/* ── What the person says the image is ─────────────────────────────────── */

/**
 * A LABEL THE PERSON CHOOSES, and nothing is inferred from it. "AI-generated"
 * here records where the picture came from; it does not mean anything in this
 * product looked at it, and the surface says so beside the choice.
 */
export type ReferenceSource = 'person' | 'ai-image' | 'other';

export const REFERENCE_SOURCES: readonly ReferenceSource[] = ['person', 'ai-image', 'other'];

export const SOURCE_LABEL: Record<ReferenceSource, string> = {
  person: 'A reference person',
  'ai-image': 'An AI-generated image',
  other: 'Another image',
};

/* ── The marks ─────────────────────────────────────────────────────────── */

export type ReferenceLevel = 'crown' | 'floor';
export type ReferenceMark = BodyPointId | ReferenceLevel;

/** Every mark, in one stable order — so `placed` reads the same however the
 * marks were reached, and a test comparing two of them compares sets. */
export const REFERENCE_MARKS: readonly ReferenceMark[] = [...BODY_POINT_IDS, 'crown', 'floor'];

export interface ReferenceMarks {
  /** The Phase 1 landmarks, ON THE REFERENCE IMAGE: normalised to it, (0,0)
   * its top-left. The same model the body's own landmarks use, on a different
   * picture. */
  points: BodyPointPositions;
  /** The top of the head and the floor under the feet, normalised heights. */
  crownY: number;
  floorY: number;
  /**
   * WHICH MARKS A PERSON HAS MOVED ONTO THE REFERENCE.
   *
   * A mark still at its starting place says where the STAND-IN'S landmark is,
   * not where anything on this picture is. Reading one would put the stand-in's
   * proportions on screen labelled as the reference's — an invented number
   * with a plausible face — so an unplaced mark is never read.
   */
  placed: readonly ReferenceMark[];
}

/* The stature's two ends on the stand-in, as the ENGINE derives them — read
   from it rather than re-typed, so the starting crown and floor are exactly
   where the body model's own are. */
const STAND_IN = bodyFromMeasurements(DEFAULT_POSITIONS, {}, {}).vertical;

function round(n: number): number {
  return Number(n.toFixed(6));
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export const DEFAULT_REFERENCE_MARKS: ReferenceMarks = {
  points: DEFAULT_POSITIONS,
  crownY: round(STAND_IN.crownY),
  floorY: round(STAND_IN.floorY),
  placed: [],
};

/**
 * THE SHORTEST STATURE THE MARKS MAY DESCRIBE: a fifth of the frame.
 *
 * Below it the figure is too small to put twenty-two landmarks on, and a crown
 * dragged down onto the floor would make every proportion a division by
 * nothing. The crown and floor are kept this far apart rather than refusing
 * the drag, the way `movePoint` clamps rather than refusing.
 */
export const MIN_STATURE = 0.2;

function withPlaced(placed: readonly ReferenceMark[], added: readonly ReferenceMark[]): ReferenceMark[] {
  const set = new Set<ReferenceMark>([...placed, ...added]);
  return REFERENCE_MARKS.filter((m) => set.has(m));
}

/**
 * MOVE A LANDMARK ON THE REFERENCE — with `movePoint`, so the symmetry is the
 * Phase 1 symmetry exactly: a paired mark takes its partner with it, a centre
 * mark stays on the axis, and the axis carries the whole figure.
 *
 * A pair is placed together because it moved together. The axis handle marks
 * only itself: dragging the whole stand-in sideways has placed nothing, it has
 * moved an unplaced figure.
 */
export function moveReferencePoint(marks: ReferenceMarks, id: BodyPointId, to: Vec2): ReferenceMarks {
  const points = movePoint(marks.points, id, to);
  if (points === marks.points) return marks;
  const partner = partnerOf(id);
  return {
    ...marks,
    points,
    placed: withPlaced(marks.placed, partner === null ? [id] : [id, partner]),
  };
}

/** MOVE THE CROWN OR THE FLOOR — vertically only, and never closer to the
 * other than `MIN_STATURE`. */
export function moveReferenceLevel(marks: ReferenceMarks, level: ReferenceLevel, y: number): ReferenceMarks {
  if (!Number.isFinite(y)) return marks;
  const at = clamp01(y);
  if (level === 'crown') {
    const crownY = round(Math.min(at, marks.floorY - MIN_STATURE));
    return { ...marks, crownY: Math.max(0, crownY), placed: withPlaced(marks.placed, ['crown']) };
  }
  const floorY = round(Math.max(at, marks.crownY + MIN_STATURE));
  return { ...marks, floorY: Math.min(1, floorY), placed: withPlaced(marks.placed, ['floor']) };
}

/** What a mark is called on screen. A landmark's own name, the one Body Points
 * shows — one vocabulary for one body model. */
export function markName(mark: ReferenceMark): string {
  if (mark === 'crown') return 'Top of head';
  if (mark === 'floor') return 'Floor';
  return bodyPoint(mark).displayName;
}

/* ── The stored form ───────────────────────────────────────────────────── */

/**
 * THE MARKS, FROM WHAT IS STORED. Only marks somebody moved or placed have a
 * row; everything else is at its starting place, unplaced — the same rule
 * `landmarksFrom` applies to the body's own landmarks. A level's row has no
 * x, because a level is a height and nothing else.
 */
export function referenceMarksFrom(stored: Readonly<Record<string, StoredReferenceMark>>): ReferenceMarks {
  const points: Record<BodyPointId, Vec2> = { ...DEFAULT_POSITIONS };
  let { crownY, floorY } = DEFAULT_REFERENCE_MARKS;
  const placed = new Set<ReferenceMark>();
  for (const mark of REFERENCE_MARKS) {
    const row = stored[mark];
    if (row === undefined) continue;
    if (mark === 'crown') crownY = row.y;
    else if (mark === 'floor') floorY = row.y;
    else if (row.x !== null) points[mark] = { x: row.x, y: row.y };
    if (row.placed) placed.add(mark);
  }
  return { points, crownY, floorY, placed: REFERENCE_MARKS.filter((m) => placed.has(m)) };
}

/**
 * THE ROW A MARK WOULD BE STORED AS — or null when there is nothing to store:
 * at its starting place and unplaced. Null is the DELETE, which is how a
 * reset and a drag back home produce the same stored state.
 *
 * `placed` is carried, not inferred: the axis drag moves a mark without
 * placing it, and a moved-but-unplaced mark is still never read.
 */
export function storedReferenceMark(marks: ReferenceMarks, mark: ReferenceMark): StoredReferenceMark | null {
  const placed = marks.placed.includes(mark);
  if (mark === 'crown' || mark === 'floor') {
    const y = mark === 'crown' ? marks.crownY : marks.floorY;
    const start = mark === 'crown' ? DEFAULT_REFERENCE_MARKS.crownY : DEFAULT_REFERENCE_MARKS.floorY;
    return y === start && !placed ? null : { x: null, y, placed };
  }
  const at = marks.points[mark];
  const start = DEFAULT_POSITIONS[mark];
  return at.x === start.x && at.y === start.y && !placed ? null : { x: at.x, y: at.y, placed };
}

function sameStored(a: StoredReferenceMark | null, b: StoredReferenceMark | null): boolean {
  if (a === null || b === null) return a === b;
  return a.x === b.x && a.y === b.y && a.placed === b.placed;
}

/** Which marks read differently in stored form between two states — what a
 * write has to carry. A pair moved together is two of them. */
export function changedReferenceMarks(before: ReferenceMarks, after: ReferenceMarks): ReferenceMark[] {
  if (before === after) return [];
  return REFERENCE_MARKS.filter((m) => !sameStored(storedReferenceMark(before, m), storedReferenceMark(after, m)));
}

/* ── Proportions ───────────────────────────────────────────────────────── */

/**
 * THE MEASUREMENTS A FRONT PICTURE CAN GIVE A PROPORTION FOR. Closed, and
 * checked below against the measurement model's own kinds, so a girth or a
 * stature cannot be added here without the module refusing to load.
 */
export type ProposableId = Extract<BodyMeasurementId, 'shoulder-width' | 'arm' | 'leg-length'>;

export const PROPOSABLE: readonly ProposableId[] = ['shoulder-width', 'arm', 'leg-length'];

/* THROW, AT LOAD. A proposal for a circumference is the one output this module
   exists to make impossible — a girth read off a picture that shows a width —
   and a proposal for the height would be the scale proposing itself. Either
   would be a confident falsehood on a fitting sheet, so a table that allowed
   one must not run at all. */
for (const id of PROPOSABLE) {
  const kind = measurementDef(id).kind;
  if (kind === 'circumference' || kind === 'height') {
    throw new Error(`impossible: ${id} is a ${kind}, which no front picture can give`);
  }
}

/** The girths: named on screen as what a picture cannot give, rather than left
 * to be noticed missing. */
export const NOT_FROM_A_PICTURE: readonly BodyMeasurementId[] = BODY_MEASUREMENTS
  .filter((d) => d.kind === 'circumference')
  .map((d) => d.id);

/**
 * THE MARKS EACH PROPORTION IS READ FROM. A pair moves as one, so its left
 * mark stands for both.
 *
 * Leg length reads the FLOOR and not the ankle, though the measurement lists
 * the ankle among its landmarks: its definition is hip level to the floor, and
 * the engine's leg runs to the floor too. Reading the ankle would give a leg
 * short by the height of a foot.
 */
export const READS: Record<ProposableId, readonly ReferenceMark[]> = {
  'shoulder-width': ['left-shoulder', 'crown', 'floor'],
  arm: ['left-shoulder', 'left-wrist', 'crown', 'floor'],
  'leg-length': ['left-hip', 'crown', 'floor'],
};

/** Whether the span has a horizontal part — and so needs the image's shape to
 * be put in the same units as the stature. */
const NEEDS_ASPECT: Record<ProposableId, boolean> = {
  'shoulder-width': true, arm: true, 'leg-length': false,
};

/**
 * EACH SPAN, IN UNITS OF THE IMAGE'S HEIGHT.
 *
 * A normalised y is already a fraction of the image's height. A normalised x
 * is a fraction of its WIDTH, so it is multiplied by width ÷ height before it
 * can be compared with anything vertical — without that, the same person in a
 * wider crop of the same photograph would have broader shoulders.
 */
const SPAN: Record<ProposableId, (m: ReferenceMarks, aspect: number) => number> = {
  /* Shoulder width: straight across, shoulder point to shoulder point. */
  'shoulder-width': (m, aspect) => (m.points['right-shoulder'].x - m.points['left-shoulder'].x) * aspect,
  /* Arm length: point to point, shoulder to wrist — the measurement's own
     landmarks, and the line the engine slides the arm along. */
  arm: (m, aspect) => Math.hypot(
    (m.points['left-wrist'].x - m.points['left-shoulder'].x) * aspect,
    m.points['left-wrist'].y - m.points['left-shoulder'].y,
  ),
  /* Leg length: straight down, hip level to the floor. */
  'leg-length': (m) => m.floorY - m.points['left-hip'].y,
};

export interface Proportion {
  id: ProposableId;
  /** The span as a fraction of the stature, or null while it cannot be read. */
  ratio: number | null;
  /** Why there is no ratio: marks nobody has placed, or an image whose shape
   * is not known yet. Null when there is one. */
  blockedBy: 'marks' | 'aspect' | null;
  /** The marks still to place, in `REFERENCE_MARKS` order. */
  missing: readonly ReferenceMark[];
}

/**
 * THE PROPORTIONS THE PLACED MARKS DESCRIBE.
 *
 * Takes the marks and the image's aspect — and nothing else. There is no
 * parameter a face region could arrive through, which is how "the face is not
 * body geometry" is kept by the signature rather than by care.
 */
export function referenceProportions(marks: ReferenceMarks, imageAspect: number): Proportion[] {
  const aspectKnown = Number.isFinite(imageAspect) && imageAspect > 0;
  const stature = marks.floorY - marks.crownY;
  const placed = new Set(marks.placed);
  return PROPOSABLE.map((id): Proportion => {
    const missing = REFERENCE_MARKS.filter((m) => READS[id].includes(m) && !placed.has(m));
    if (missing.length > 0) return { id, ratio: null, blockedBy: 'marks', missing };
    if (NEEDS_ASPECT[id] && !aspectKnown) return { id, ratio: null, blockedBy: 'aspect', missing };
    /* `moveReferenceLevel` keeps the stature at MIN_STATURE or more, so this
       cannot divide by nothing — but a hand-built marks object could, and a
       non-finite ratio must not reach a number field. */
    if (!(stature > 0)) return { id, ratio: null, blockedBy: 'marks', missing: ['crown', 'floor'] };
    return { id, ratio: SPAN[id](marks, aspectKnown ? imageAspect : 0) / stature, blockedBy: null, missing };
  });
}

/* ── Proportions -> estimated measurements ────────────────────────────── */

export type Proposal =
  /** A number, in cm, at the product's one decimal — and an ESTIMATE. */
  | { id: ProposableId; state: 'estimate'; ratio: number; valueCm: number }
  /** A ratio that times the height gives no body — refused, never clamped,
   * for the reason a typed 920 is refused rather than stored as 200. */
  | { id: ProposableId; state: 'refused'; ratio: number; rawCm: number; why: 'too-small' | 'too-large' | 'not-a-number' }
  /** Nothing to say yet, and why. */
  | { id: ProposableId; state: 'unavailable'; why: 'marks' | 'aspect' | 'height'; missing: readonly ReferenceMark[] };

/**
 * PROPORTIONS × A MEASURED HEIGHT.
 *
 * `heightCm` is this body's own height measurement, or null when nobody has
 * given one. Null proposes NOTHING. Falling back to the standard 168cm would
 * produce three plausible numbers scaled to a person who does not exist, and
 * nothing on screen could tell them from real ones.
 *
 * Each result passes the same check a typed value passes — `readMeasurement`,
 * its bounds and its one decimal — so a reference can never put a number in the
 * model that the Measure panel would have refused.
 */
export function proposeFromReference(
  proportions: readonly Proportion[], heightCm: number | null,
): Proposal[] {
  return proportions.map((p): Proposal => {
    if (p.ratio === null) return { id: p.id, state: 'unavailable', why: p.blockedBy ?? 'marks', missing: p.missing };
    if (heightCm === null || !Number.isFinite(heightCm) || heightCm <= 0) {
      return { id: p.id, state: 'unavailable', why: 'height', missing: [] };
    }
    const rawCm = p.ratio * heightCm;
    const read = readMeasurement(String(rawCm), 'cm', measurementDef(p.id));
    if (read.validity === 'ok' && read.value !== null) {
      return { id: p.id, state: 'estimate', ratio: p.ratio, valueCm: read.value };
    }
    const why = read.validity === 'too-small' || read.validity === 'too-large' ? read.validity : 'not-a-number';
    return { id: p.id, state: 'refused', ratio: p.ratio, rawCm, why };
  });
}

/**
 * THE WRITES AN APPLY WOULD MAKE — through `planMeasurement`, the one rule a
 * body type's writes go through too. Stored where the specification has a
 * home for the value, held for the session where it has none, and blocked —
 * reported, never skipped quietly — where several measurements share it or the
 * specification is read-only.
 *
 * Only estimates, and only the ones the person chose.
 */
export function planReference(
  proposals: readonly Proposal[],
  chosen: readonly ProposableId[],
  bound: Readonly<Record<BodyMeasurementId, Binding>>,
  canStore: boolean,
): PresetWrite[] {
  const out: PresetWrite[] = [];
  for (const p of proposals) {
    if (p.state !== 'estimate' || !chosen.includes(p.id)) continue;
    out.push(planMeasurement(measurementDef(p.id), p.valueCm, bound[p.id], canStore));
  }
  return out;
}
