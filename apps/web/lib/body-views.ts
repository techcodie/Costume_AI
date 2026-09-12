/**
 * ══ FRONT AND BACK — ONE BODY, TWO VIEWS — PHASE 8 ══
 *
 *     measurements -> parameters -> landmarks -> FRONT / BACK -> deformation
 *
 * The back is the same person's body seen from behind, not a second body. So
 * it is drawn from the SAME engine output as the front: the same landmarks, the
 * same half-widths, the same vertical map. There is no back measurement set,
 * no back deformation and no back scale to fall out of step with the front.
 *
 * ── WHY THE BACK OUTLINE HAS THE FRONT'S WIDTHS ──
 *
 * In a flat view — front or back, looking straight on — the outline at every
 * height is the body's widest extent at that height, and that extent is the
 * same whichever side it is seen from. So the back's widths are the engine's
 * widths, exactly. Drawing them narrower or wider "because it is the back"
 * would be a second body wearing the first one's measurements.
 *
 * ── WHAT THE BACK ADDS ──
 *
 * What differs from behind is the anatomy you can see and the role each
 * landmark plays:
 *
 *   the neck   taken at the NAPE, which sits above the front neck point —
 *              the front/back neck drop every bodice block has
 *   the roles  the upper-bust level is the upper back, the waist the back
 *              waist, the hip the seat — same identity, a view-specific name
 *   derived    the shoulder blades, placed from the shoulder width and the
 *              torso's own levels
 *   drawn      the spine, the blades, the seat and the head from behind, all
 *              computed from the landmarks so they follow every measurement
 *
 * ── LEFT AND RIGHT ARE STILL THE PICTURE'S ──
 *
 * Phase 1 committed to the picture's convention and says so on screen. It
 * holds in the back view too: the landmark on the left of the frame is the
 * left one. From behind that is the subject's own left, and the surface says
 * so. The body is symmetric by construction, so no measurement distinguishes
 * which physical shoulder an id names, and mirroring every coordinate would
 * be a transform with nothing to show for it but a second convention.
 *
 * ── WHAT IS NOT MEASURED ──
 *
 * The measurement model has no across-back width, no nape-to-waist length and
 * no back neck measurement. None is invented here. The nape's height is a
 * stated drafting convention and the blades are placed, not measured; both are
 * labelled as derived, and neither is offered as a measurement.
 */
import type { DeformedBody } from './body-deform';
import { CROWN_ABOVE_NECK } from './body-engine';
import {
  bodyPoint, centreLineX, type BodyPointId, type BodyView, type SymmetryGroup, type Vec2,
} from './body-points';

export type { BodyView } from './body-points';

export const BODY_VIEWS: readonly BodyView[] = ['front', 'back'];

export const VIEW_TITLE: Record<BodyView, string> = { front: 'Front', back: 'Back' };

/**
 * HOW FAR ABOVE THE FRONT NECK POINT THE NAPE SITS.
 *
 * A NEW value, stated as a convention: a fifth of the head's rigid span, which
 * is about 5cm on the 168cm reference figure — the order of the front neck drop
 * on an ordinary bodice block. Rigid, like the head it sits under: a longer leg
 * or a larger bust does not move the nape relative to the neck.
 */
export const NAPE_RISE = 0.2 * CROWN_ABOVE_NECK;

/** How far out a shoulder blade sits, as a fraction of the shoulder's
 * half-width. A NEW value: roughly where the blade's inner edge is seen on an
 * ordinary standing back. */
export const BLADE_SPREAD = 0.5;

/** The head from behind, width over height, in real proportion. Exported so a
 * reference's face region (Phase 9) starts at the same proportion rather than
 * at a second spelling of it. */
export const HEAD_ASPECT = 0.8;

/**
 * THE BODY AS SEEN FROM A VIEW.
 *
 * The front is the engine's body, unchanged — the same object, so every Phase
 * 1–7 behaviour is the baseline by construction. The back is that body with
 * its neck taken at the nape; every other landmark, width and scale is
 * shared, because it is the same body.
 */
export function viewBody(body: DeformedBody, view: BodyView): DeformedBody {
  if (view === 'front') return body;
  const neck = body.positions['neck'];
  return {
    ...body,
    positions: { ...body.positions, neck: { x: neck.x, y: neck.y - NAPE_RISE } },
  };
}

/* ── Roles ─────────────────────────────────────────────────────────────── */

const BACK_CENTRE_NAME: Partial<Record<BodyPointId, string>> = {
  neck: 'Back neck',
  'upper-bust': 'Upper back',
  bust: 'Back at bust level',
  'under-bust': 'Back at under-bust level',
  waist: 'Back waist',
};

const BACK_SIDED_NAME: Record<SymmetryGroup, string> = {
  shoulder: 'shoulder',
  'upper-arm': 'back of upper arm',
  elbow: 'elbow',
  wrist: 'wrist',
  hip: 'seat',
  thigh: 'back thigh',
  knee: 'back of knee',
  ankle: 'ankle',
};

/**
 * WHAT A LANDMARK IS CALLED IN A VIEW. The id does not change — a waist is
 * one waist — but from behind its role does, and a person reading "Bust" on a
 * back is being told something untrue about what they are looking at.
 */
export function landmarkName(id: BodyPointId, view: BodyView): string {
  const point = bodyPoint(id);
  if (view === 'front') return point.displayName;
  if (point.side === 'centre') return BACK_CENTRE_NAME[id] ?? point.displayName;
  if (point.symmetryGroup === null) return point.displayName;
  return `${point.side === 'left' ? 'Left' : 'Right'} ${BACK_SIDED_NAME[point.symmetryGroup]}`;
}

/* ── Points only the back has ──────────────────────────────────────────── */

export type BackPointId = 'left-shoulder-blade' | 'right-shoulder-blade';

export interface BackPoint {
  id: BackPointId;
  displayName: string;
  side: 'left' | 'right';
  view: 'back';
  /** Placed from other landmarks, never dragged: there is no back reference
   * to place it against, and nothing measures it. */
  origin: 'derived';
  movable: false;
  derivedFrom: readonly BodyPointId[];
}

export const BACK_POINTS: readonly BackPoint[] = (['left', 'right'] as const).map((side) => ({
  id: `${side}-shoulder-blade` as BackPointId,
  displayName: `${side === 'left' ? 'Left' : 'Right'} shoulder blade`,
  side,
  view: 'back' as const,
  origin: 'derived' as const,
  movable: false as const,
  derivedFrom: [`${side}-shoulder` as BodyPointId, 'upper-bust', 'bust'],
}));

export interface BackGeometry {
  /** The nape's height, normalised. */
  napeY: number;
  /** The derived back points, normalised. */
  points: Record<BackPointId, Vec2>;
  /** Paths on the 0–100 viewBox the outline uses. */
  spine: string;
  blades: Record<'left' | 'right', string>;
  seat: Record<'left' | 'right', string>;
  /** How far out each seat curve reaches from the axis, normalised — what the
   * hip measurement moves. */
  seatReach: number;
  /** The head from behind, on the same 0–100 viewBox. */
  head: { cx: number; cy: number; rx: number; ry: number };
}

function f(n: number): string {
  return (n * 100).toFixed(4);
}

/**
 * THE BACK'S OWN GEOMETRY, from the engine's body and nothing else.
 *
 * `body` is the FRONT body the engine produced (the nape is derived here, as
 * `viewBody` derives it); `crownY` is its crown; `frameAspect` is the frame's
 * width over its height, needed only so the head is round rather than
 * stretched by the viewBox.
 */
export function backGeometry(body: DeformedBody, crownY: number, frameAspect: number): BackGeometry {
  const c = centreLineX(body.positions);
  const p = body.positions;
  const napeY = p['neck'].y - NAPE_RISE;

  /* The blades: out by a fraction of the shoulder, at the across-back level
     between the upper back and the bust. Both follow the torso's vertical
     map, and the shoulder measurement moves them out. */
  const bladeY = (p['upper-bust'].y + p['bust'].y) / 2;
  const bladeOut = BLADE_SPREAD * body.halfWidth['left-shoulder'];
  const points: Record<BackPointId, Vec2> = {
    'left-shoulder-blade': { x: c - bladeOut, y: bladeY },
    'right-shoulder-blade': { x: c + bladeOut, y: bladeY },
  };

  const bladeH = 0.28 * (p['bust'].y - p['left-shoulder'].y);
  const bladeW = 0.3 * bladeOut;
  const blade = (side: -1 | 1): string => {
    const bx = c + side * bladeOut;
    return `M ${f(bx)} ${f(bladeY - bladeH)} Q ${f(bx + side * bladeW)} ${f(bladeY)} ${f(bx)} ${f(bladeY + bladeH)}`;
  };

  /* The seat: a fold under each side of it, from near the axis out to the
     side of the hip, between the hip and thigh levels. Its reach is the hip's
     own half-width, so a hip measurement widens it. */
  const hipY = p['left-hip'].y;
  const gap = p['left-thigh'].y - hipY;
  const seatReach = 0.92 * body.halfWidth['left-hip'];
  const seat = (side: -1 | 1): string => {
    const hw = body.halfWidth['left-hip'];
    return `M ${f(c + side * 0.08 * hw)} ${f(hipY + 0.55 * gap)}`
      + ` Q ${f(c + side * 0.5 * hw)} ${f(hipY + 0.95 * gap)} ${f(c + side * seatReach)} ${f(hipY + 0.45 * gap)}`;
  };

  /* The head from behind: crown to nape, carried rigidly on the neck as the
     engine carries it, so it is the same size on every body. */
  const ry = (napeY - crownY) / 2;
  const aspect = frameAspect > 0 ? frameAspect : 0.75;
  const head = { cx: c * 100, cy: (crownY + ry) * 100, rx: (HEAD_ASPECT * ry / aspect) * 100, ry: ry * 100 };

  return {
    napeY,
    points,
    spine: `M ${f(c)} ${f(napeY)} L ${f(c)} ${f(p['waist'].y)}`,
    blades: { left: blade(-1), right: blade(1) },
    seat: { left: seat(-1), right: seat(1) },
    seatReach,
    head,
  };
}
