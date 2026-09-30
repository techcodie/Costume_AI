/**
 * ══ GARMENT ASSETS — THE SURFACE A DESIGN IS PREVIEWED ON ══
 *
 * ── THIS IS NOT A NEW GARMENT CATALOGUE, AND MUST NEVER BECOME ONE ──
 *
 * `garment.ts` already holds the vocabulary: `GARMENT_TYPES` and
 * `GARMENT_PATTERNS`, each entry carrying the cut a costume person would name
 * it by — neckline, sleeve, hem, legs, coverage. That list is enforced by a
 * CHECK on `measurement_specifications.garment_type` (0061) and restated in the
 * API, so a twelfth garment invented here would be a garment the rest of the
 * product cannot store. Everything below DERIVES from those patterns. There is
 * no label, no note and no cut in this file that is not already the product's.
 *
 * ── WHY ONLY THE UPPER-BODY TYPES ARE OFFERED ──
 *
 * `PLACEMENT_PRESETS` is left chest, right chest, centre chest, sleeve and
 * back. Every one of them names a place on a torso. Offering trousers or a
 * skirt as an embroidery surface would put "left chest" on a waistband, which
 * is not a production instruction anybody can act on — so the library offers
 * the garments the placement vocabulary can actually describe, and says so
 * rather than silently omitting the rest.
 *
 * ── ONE FRAME FOR EVERY GARMENT, WHICH IS WHAT KEEPS PLACEMENTS PORTABLE ──
 *
 * A placement is stored as fractions of the garment frame. Every asset here is
 * drawn into the SAME 800×900 box, so a left-chest design stays on the chest
 * when the surface changes from a t-shirt to a jacket. A per-garment frame
 * would silently move every saved placement the day somebody switched garment.
 *
 * ── THE T-SHIRT IS THE COMMITTED DRAWING; THE REST ARE DRAWN FROM THE CUT ──
 *
 * `garment-front.svg` / `garment-back.svg` are hand-drawn and stay exactly as
 * they are: they are the default surface, and the front/back guide test reads
 * pixels off them. The other surfaces are generated from their own
 * `GarmentPattern` in the same visual language — same palette, same gradients,
 * same fold structure — because the alternative is a dozen hand-drawn files
 * that drift from each other and from the cut they claim to show.
 *
 * THE SHADING IS LOAD-BEARING, for the reason `garment-front.svg` gives in its
 * own comment: the placement view draws the garment a SECOND time over the
 * stitches in multiply, so folds and the body shadow fall across the
 * embroidery and stop it reading as a sticker. A flat silhouette would make
 * that pass do nothing, so every generated surface carries the same gradients.
 */
import { GARMENT_PATTERNS, type GarmentPattern, type GarmentType } from './garment';
/* Type-only: the placement vocabulary lives with the studio's settings, and a
   value import here would couple the drawing to the renderer. */
import type { PlacementPreset } from './embroidery';

/** Which face of the garment is being drawn. */
export type GarmentSide = 'front' | 'back';

/**
 * The garments offered as an embroidery surface — a subset of `GarmentType`,
 * never a superset. Upper-body only; see the header.
 */
export const GARMENT_ASSET_KEYS = [
  'tshirt', 'top', 'blouse', 'jacket', 'dress', 'costume_top',
] as const satisfies readonly GarmentType[];

export type GarmentAssetKey = typeof GARMENT_ASSET_KEYS[number];

/** The surface every studio opens on, and what a costume with no stored
 * garment falls back to. The committed drawing. */
export const DEFAULT_GARMENT: GarmentAssetKey = 'tshirt';

export function isGarmentAssetKey(value: unknown): value is GarmentAssetKey {
  return typeof value === 'string'
    && (GARMENT_ASSET_KEYS as readonly string[]).includes(value);
}

/**
 * WHICH FACE A PLACEMENT IMPLIES.
 *
 * `back` is the only preset that names the other side of a garment; every
 * other one names a place on the front. The studio derives the guide from this
 * when it reopens a saved design, and the costume file has to reach the same
 * answer or the two show the same design on different faces.
 *
 * It lives here rather than in either caller because it was written twice the
 * moment there were two of them, and a rule spelled in two places is one that
 * can disagree with itself. `custom` counts as front: a nudged motif keeps the
 * face it was nudged on, which is what the studio does when a drag turns a
 * preset into `custom`.
 */
export function sideForPlacement(preset: PlacementPreset): GarmentSide {
  return preset === 'back' ? 'back' : 'front';
}

export interface GarmentAsset {
  key: GarmentAssetKey;
  /** The product's own type. The asset does not rename it. */
  type: GarmentType;
  label: string;
  note: string;
  pattern: GarmentPattern;
}

export const GARMENT_ASSETS: readonly GarmentAsset[] = GARMENT_ASSET_KEYS.map((key) => ({
  key,
  type: key,
  label: GARMENT_PATTERNS[key].label,
  note: GARMENT_PATTERNS[key].note,
  pattern: GARMENT_PATTERNS[key],
}));

export function garmentAsset(key: GarmentAssetKey): GarmentAsset {
  const found = GARMENT_ASSETS.find((g) => g.key === key);
  /* Total by construction — the key type admits nothing else — but a thrown
     error beats a silently wrong surface if that ever stops being true. */
  if (found === undefined) throw new Error(`no garment asset for ${key}`);
  return found;
}

/* ── The drawing ───────────────────────────────────────────────────────── */

const W = 800;
const H = 900;

/** The palette `garment-front.svg` established. Repeated here so a generated
 * surface and the committed one read as the same material. */
const CLOTH_EDGE = '#b9b0a0';
const RIB = '#ded7c8';
const TRIM = '#d9d2c3';
const FOLD = '#a89e8c';
const GROUND = '#f6f2ea';

/** Where a garment stops, in frame units. The committed t-shirt ends at 828;
 * a longer cut uses more of the same frame rather than a taller one. */
const HEM_Y: Record<GarmentPattern['hem'], number> = {
  waist: 700, hip: 828, lowHip: 858, midThigh: 872, knee: 884, calf: 892, ankle: 896,
};

/**
 * THE SLEEVE, AS TWO POINTS AND A CUFF BETWEEN THEM.
 *
 * The committed t-shirt traces armhole → outer tip → inner hem → armpit, and
 * every cut here is the same four moves with the two tip points moved. A long
 * sleeve therefore HANGS DOWN THE SIDE of the frame rather than reaching
 * further out — which is what a sleeve does on a garment laid flat, and what
 * the first version of this got wrong: moving only the outer tip produced a
 * wide triangular flap that read as a cape.
 */
interface Sleeve { outerX: number; outerY: number; innerX: number; innerY: number }

function sleeve(cut: GarmentPattern['sleeve']): Sleeve {
  /* No sleeve is still a shoulder: the armhole is finished at a cap rather
     than the body simply ending at the shoulder seam. */
  if (cut === 'none') return { outerX: 146, outerY: 232, innerX: 188, innerY: 258 };
  if (cut === 'long') return { outerX: 58, outerY: 540, innerX: 146, innerY: 582 };
  return { outerX: 64, outerY: 300, innerX: 150, innerY: 352 };
}

/** The cuff band, as a quad hanging off the sleeve's two tip points. */
function cuffPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  /* Perpendicular to the cuff line, so the band sits square on the sleeve
     whatever angle it ends at. */
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 34;
  const ny = (dx / len) * 34;
  return `M ${a.x} ${a.y} L ${b.x} ${b.y} L ${Math.round(b.x - nx)} ${Math.round(b.y - ny)}`
    + ` L ${Math.round(a.x - nx)} ${Math.round(a.y - ny)} Z`;
}

/**
 * THE NECKLINE, AND WHY THE BACK IS NOT THE FRONT MIRRORED.
 *
 * A back neck sits high and shallow on every garment there is; a front neck
 * scoops, points or opens. Mirroring the front would draw a jacket with its
 * lapel down its spine. The guide test reads exactly this difference — the
 * band across the neck holds MORE cloth on the back — so the two faces have to
 * be genuinely different drawings, not one drawing twice.
 */
function neckDepth(neckline: GarmentPattern['neckline'], side: GarmentSide): number {
  if (side === 'back') return 132;
  switch (neckline) {
    case 'v': return 236;
    case 'lapel': return 300;
    case 'band': return 150;
    case 'none': return 150;
    default: return 176;
  }
}

/** The garment's own outline, as one closed path. */
function bodyPath(p: GarmentPattern, side: GarmentSide): string {
  const s = sleeve(p.sleeve);
  const hem = HEM_Y[p.hem];
  /* A jacket goes over another layer, so it hangs wider. The number is the
     pattern's own ease scale rather than a second opinion about cut. */
  const half = Math.round(204 * Math.min(1.12, Math.max(0.96, p.easeScale)));
  const left = 400 - half;
  const right = 400 + half;
  /* A drape flares to the hem; everything else falls straight. */
  const flare = p.legs === 'drape' ? 78 : 0;
  const neck = neckDepth(p.neckline, side);
  const shoulderL = 300;
  const shoulderR = 500;

  /* The neckline, traced right shoulder → left shoulder across the front. */
  const neckCurve = side === 'back'
    ? `C ${shoulderR - 14} ${neck - 4} ${shoulderL + 14} ${neck - 4} ${shoulderL} 96`
    : p.neckline === 'v'
      ? `L 400 ${neck} L ${shoulderL} 96`
      : p.neckline === 'lapel'
        ? `L 452 ${neck - 70} L 400 ${neck} L 348 ${neck - 70} L ${shoulderL} 96`
        : `C ${shoulderR - 16} ${neck - 26} ${shoulderL + 16} ${neck - 26} ${shoulderL} 96`;

  /* Armhole → outer tip → cuff → inner hem → armpit → down the side → hem,
     then the same in reverse up the other side. The committed t-shirt's four
     moves, with only the two tip points moved by the cut. */
  return [
    `M ${shoulderL} 96 L 232 124 L 120 196`,
    `L ${s.outerX} ${s.outerY} L ${s.innerX} ${s.innerY} L ${left} 268`,
    `L ${left - flare} ${hem - 28}`,
    `C ${left - flare} ${hem - 8} ${left - flare + 8} ${hem} ${left - flare + 28} ${hem}`,
    `L ${right + flare - 28} ${hem}`,
    `C ${right + flare - 8} ${hem} ${right + flare} ${hem - 8} ${right + flare} ${hem - 28}`,
    `L ${right} 268`,
    `L ${W - s.innerX} ${s.innerY} L ${W - s.outerX} ${s.outerY}`,
    `L 680 196 L 568 124 L ${shoulderR} 96`,
    neckCurve,
    'Z',
  ].join(' ');
}

/** Folds, which are what the multiply pass has to bite on. */
function folds(p: GarmentPattern, side: GarmentSide): string {
  const hem = HEM_Y[p.hem];
  const lines = [
    `M 258 300 C 268 430 262 560 250 ${hem - 48}`,
    `M 542 300 C 532 430 538 560 550 ${hem - 48}`,
    `M 330 470 C 344 560 340 660 334 ${hem - 38}`,
    `M 470 470 C 456 560 460 660 466 ${hem - 38}`,
  ];
  /* A back has a yoke seam across the shoulders and no front opening, so it
     carries one line the front does not. */
  if (side === 'back') lines.push('M 232 236 C 320 206 480 206 568 236');
  /* A long sleeve creases along its own length. */
  if (p.sleeve === 'long') {
    lines.push('M 150 250 C 128 340 112 430 96 512');
    lines.push('M 650 250 C 672 340 688 430 704 512');
  }
  return lines.map((d) => `<path d="${d}" stroke-width="3"/>`).join('');
}

/**
 * A LAPEL IS AN OPENING, not a printed shape — it is the one cut where the
 * front of the garment is not a closed field of cloth, and a placement guide
 * that ignored it would offer a chest that is not there.
 */
function frontOpening(p: GarmentPattern, side: GarmentSide): string {
  if (side === 'back' || p.neckline !== 'lapel') return '';
  const hem = HEM_Y[p.hem];
  return [
    `<path d="M 400 ${neckDepth('lapel', 'front')} L 400 ${hem}" `
      + `stroke="${CLOTH_EDGE}" stroke-width="2" fill="none"/>`,
    `<path d="M 348 230 L 400 300 L 452 230 L 430 198 L 400 236 L 370 198 Z" `
      + `fill="${RIB}" stroke="${CLOTH_EDGE}" stroke-width="2"/>`,
  ].join('');
}

/** The neck rib — the band of ribbing or facing around the opening. */
function neckRib(p: GarmentPattern, side: GarmentSide): string {
  if (p.neckline === 'lapel' && side === 'front') return '';
  const neck = neckDepth(p.neckline, side);
  const inner = neck - 28;
  const d = side === 'back'
    ? `M 300 96 C 340 ${neck} 460 ${neck} 500 96 C 460 ${inner} 340 ${inner} 300 96 Z`
    : p.neckline === 'v'
      ? `M 300 96 L 400 ${neck} L 500 96 L 478 88 L 400 ${inner} L 322 88 Z`
      : `M 300 96 C 316 ${neck - 22} 366 ${neck} 400 ${neck} C 434 ${neck} 484 ${neck - 22} 500 96`
        + ` C 484 ${neck - 34} 452 ${inner} 400 ${inner} C 348 ${inner} 316 ${neck - 34} 300 96 Z`;
  return `<path d="${d}" fill="${RIB}" stroke="${CLOTH_EDGE}" stroke-width="2"/>`;
}

/**
 * ONE GARMENT SURFACE, AS AN SVG DOCUMENT.
 *
 * Deterministic: the same pattern and side always produce the same bytes, so
 * the guide cannot change under a saved placement between one render and the
 * next.
 */
export function garmentSvg(p: GarmentPattern, side: GarmentSide): string {
  const s = sleeve(p.sleeve);
  const hem = HEM_Y[p.hem];
  const path = bodyPath(p, side);
  const cuffL = cuffPath({ x: s.outerX, y: s.outerY }, { x: s.innerX, y: s.innerY });
  const cuffR = cuffPath({ x: W - s.innerX, y: s.innerY }, { x: W - s.outerX, y: s.outerY });
  const half = Math.round(204 * Math.min(1.12, Math.max(0.96, p.easeScale)));
  const flare = p.legs === 'drape' ? 78 : 0;
  const hemLeft = 400 - half - flare;
  const hemWidth = (half + flare) * 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"
  role="img" aria-label="${p.label}, ${side}, used as a placement guide for embroidery">
  <defs>
    <linearGradient id="body" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#cfc7b8"/><stop offset="0.18" stop-color="#e6e0d3"/>
      <stop offset="0.5" stop-color="#efe9dd"/><stop offset="0.82" stop-color="#e4ded1"/>
      <stop offset="1" stop-color="#cbc3b4"/>
    </linearGradient>
    <linearGradient id="hem" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.10"/>
    </linearGradient>
    <radialGradient id="chest" cx="0.5" cy="0.34" r="0.45">
      <stop offset="0" stop-color="#fff" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${GROUND}"/>
  <path d="${path}" fill="url(#body)" stroke="${CLOTH_EDGE}" stroke-width="2"/>
  <path d="${path}" fill="url(#chest)"/>
  ${neckRib(p, side)}
  ${frontOpening(p, side)}
  <g stroke="${FOLD}" fill="none" opacity="0.28">${folds(p, side)}</g>
  <path d="${cuffL}" fill="${TRIM}" stroke="${CLOTH_EDGE}" stroke-width="2"/>
  <path d="${cuffR}" fill="${TRIM}" stroke="${CLOTH_EDGE}" stroke-width="2"/>
  <rect x="${hemLeft}" y="${hem - 56}" width="${hemWidth}" height="56" fill="url(#hem)"/>
  <path d="M ${hemLeft} ${hem - 48} L ${hemLeft + hemWidth} ${hem - 48}"
        stroke="${CLOTH_EDGE}" stroke-width="2" fill="none"/>
</svg>`;
}

/** The committed drawing, which stays the default surface. */
const COMMITTED: Record<GarmentSide, string> = {
  front: '/embroidery/garment-front.svg',
  back: '/embroidery/garment-back.svg',
};

/**
 * WHERE TO LOAD ONE SURFACE FROM.
 *
 * A data URI rather than a file for the generated ones: they are derived from
 * `GARMENT_PATTERNS` and writing them to disk would create a second copy that
 * can fall out of step with the cut it claims to draw. Same-origin either way,
 * so neither taints the canvas the guide test reads pixels off.
 */
export function garmentSrc(key: GarmentAssetKey, side: GarmentSide): string {
  if (key === DEFAULT_GARMENT) return COMMITTED[side];
  const svg = garmentSvg(GARMENT_PATTERNS[key], side);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
