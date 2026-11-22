/**
 * The body simulation panel — a measurement-driven fashion croquis.
 *
 * ── THE FIGURE, AND NOTHING ELSE ──
 *
 * This file used to carry a SECOND actor surface as well: a photo layer, a
 * Select/Measure tool pair, an upload button, a named default actor profile,
 * and measurement points held in React state. All of it duplicated
 * ActorReferenceWorkspace, and this copy kept nothing across a reload — so the
 * more finished-looking of the two surfaces was the one that forgot.
 *
 * It is gone. What is left is the one thing only this file can do: redraw a
 * body from the specification's own measurements.
 *
 * ── AND THE DRAWING ITSELF NOW LIVES IN TWO FILES BESIDE THIS ONE ──
 *
 * Update 5, Prompt 14a moved the figure maths described below — the baselines,
 * the girth split, the leg falloff, `computeScales`, `buildFigure` — into
 * `lib/body-figure.ts`, and `Silhouette` into `components/body/Silhouette.tsx`,
 * unchanged, so the Body view draws a person with the same model this croquis
 * draws a specification with. What stays here is the panel: the controls, the
 * callouts, the garment list, the allowances and the legend. It is now rendered INSIDE
 * that workspace, as its Simulation mode, and takes `view` and `selectedPomId`
 * from it — so the photograph and the drawing cannot disagree about which way
 * the body faces or what is selected. The deformation mathematics below is
 * untouched by that move.
 *
 * This repository ships no Three.js, no WebGL, no body mesh, and no approved
 * Man/Woman/Kid art. Building a fake one would satisfy the letter of "there
 * is a body simulation panel" while failing the actual requirement: a NUMBER
 * changing is not simulation, a picture that never moves is not simulation.
 * So this draws honest, deterministic geometry instead — every curve below
 * is computed from the spec's own measurement values on every render, and
 * the panel says so on its own face.
 *
 * ── HOW A MEASUREMENT BECOMES A VISIBLE CHANGE (UNCHANGED FROM BEFORE) ──
 *
 * Each body region (chest, waist, hip, shoulder, sleeve, inseam, neck,
 * thigh, knee, ankle, garment length) has a BASELINE centimetre value per body
 * kind (`BASELINES` below — ordinary sizing-chart figures, not measured from
 * anyone real). Which region a POM drives is decided by `regionFor` in strict
 * order of authority — see its own comment. That answer used to be NARROWED
 * afterwards, because a knee and an ankle were real, stored, reported
 * measurements that moved nothing here — which is what "not built yet" should
 * look like. Both are drawn now, so the narrowing is gone rather than widened,
 * and an unmeasured knee or ankle follows its thigh only part of the way down
 * (`LEG_FALLOFF`) instead of scaling with it.
 *
 * Length/span measurements drive length/span directly. Circumference
 * measurements do not: a girth is a PERIMETER, so it is split across the
 * section's width and its depth by `axisScales` before anything is drawn. The
 * displayed number remains the real centimetre value; only the drawing is
 * approximated, and only within stated clamps.
 *
 * The live-edit architecture is unchanged: the editor passes POMs that
 * already include unsaved keystrokes, and this component recomputes geometry
 * from those values on every render.
 *
 * ── WHAT'S NEW: A REAL SILHOUETTE, ON-FIGURE CALLOUTS, FRONT/SIDE ──
 *
 * The old figure was a circle head, a straight-edged polygon torso, two
 * stroked polylines for arms, and two plain rects for legs — mathematically
 * correct but visually a wireframe. This version builds the torso as one
 * continuous curve through shoulder→chest→waist→hip (via `bulgeCurve`, a
 * cubic Bezier per segment whose control points push outward for a chest
 * or hip and inward for a waist taper — no external curve library), and
 * each limb as two tapering rounded capsules (upper-arm/forearm,
 * thigh/calf) rotated to their real joint angle, so an elbow and a knee
 * actually read as joints instead of a bend in a stroked line. Feet exist
 * now; they never did before.
 *
 * On-figure callouts: for every DRIVEN region, a dashed leader line runs
 * from a fixed-position label to that region's true (scale-dependent)
 * anchor point on the body — the label's ROW is fixed (so nine possible
 * callouts can never visually collide), but the line's endpoint genuinely
 * moves with the measurement, the same technical-flat convention a real
 * spec sheet uses. Both `Silhouette` and `RegionAnnotations` consume the
 * SAME `buildFigure()` output, so the callout line and the body edge it
 * points at can never drift out of sync with each other.
 *
 * Side view is a REAL, different silhouette — not the front view redrawn
 * narrower, and since the axis split (below) not even the front view's
 * PROPORTIONS. A measured circumference is a perimeter, so it is distributed
 * across the section's width and its depth by different amounts: a waist that
 * grows pushes the abdomen forward far more than it broadens the body, and
 * that difference is only visible in profile. The profile path then gives
 * chest, abdomen, pelvis, spine, face and foot their own side-view anatomy,
 * built from those depths rather than from fractions of the front widths.
 *
 * ── HOW A MEASUREMENT REACHES THE DRAWING, END TO END ──
 *
 *     measured cm  ->  ratio against the build's baseline  ->  axisScales
 *                  ->  { width, depth }  ->  buildFigure  ->  Figure
 *                  ->  silhouette, garment, rings, callouts, metrics
 *
 * Everything downstream of `Figure` reads the SAME object, which is what
 * keeps a chest ring the width of the chest it is drawn on. Nothing consults
 * a measurement twice, and nothing describes a shape a second time.
 *
 * ── WHAT'S NEW THIS PASS: A WHOLE LEG, AND LIMBS THAT ARE NOT CONES ──
 *
 * Every limb in this drawing used to run straight from one joint to the next,
 * which makes a cone: an arm narrowed evenly from deltoid to wrist and a leg
 * from hip to ankle, so the only place either outline changed direction was
 * the joint itself — the seam between two shapes rather than a body. Real
 * limbs are the other way round. The widest points are the BELLIES between the
 * joints (biceps, forearm, mid-thigh, calf) and the joint is the pinch, which
 * is why an elbow or a knee reads as a narrowing and needs no shape of its
 * own. Each limb now runs through five points instead of three, and the calf
 * is deliberately WIDER than the knee above it.
 *
 * Below the hip that needed the two landmarks 0060 had already named. `knee`
 * and `ankle` are ordinary regions now — own baselines, own aspects, own
 * girth splits, own rings and callouts — and the art constants are chosen so
 * that an average body draws exactly the leg it drew before. The head, neck,
 * hand and foot were rebuilt on the same principle: three widths down a skull
 * rather than an oval, a neck that flares only in its bottom third, a palm
 * wider than the wrist it hangs from, and a foot that is a different shape
 * from the front than it is in profile rather than the same spur flipped.
 *
 * ── OPTIONAL SECTION CONTEXT, STABLE TEST HOOKS ──
 *
 * `section` (the spec's existing Upper Body / Bottom toggle, reused as-is —
 * see `UPPER_REGIONS`/`BOTTOM_REGIONS`) only ever DIMS the other group's
 * callout and legend row (`.is-dimmed`); it never hides, disables, or
 * excludes a measurement that exists, per the brief's own "do not delete or
 * disable unrelated measurements" instruction. Each driven callout now also
 * carries `data-region`, `data-driven`, and `data-region-value` — plain
 * semantic attributes a test can read directly, instead of only the
 * `data-metrics` JSON blob or a CSS class's text content.
 */
'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';

import type {
  BodyRegion, FitProfile, GarmentIdentity, GarmentIdentityUsage, GarmentType, SimulationBodyKind,
  SketchView, SpecificationPom, SpecificationSection,
} from '../lib/api';
import {
  easeFor, garmentFit, patternFor, FIT_LABELS, FIT_PROFILES, GARMENT_PATTERNS, GARMENT_TYPES,
  type GarmentConfig, type RegionEase,
} from '../lib/garment';
import { fitForPom, type FitStatus } from '../lib/fit';
import { toDisplay, type MeasurementUnit } from '../lib/units';
import { REGION_LABELS } from '../lib/api';
/* The figure maths and the silhouette moved out of this file unchanged
   (Update 5, Prompt 14a): `lib/body-figure.ts` and `body/Silhouette.tsx`. */
import {
  BASELINES, BODY_KINDS, BODY_KIND_READING, CALLOUT_SIDE, NOT_DRAWN, REGIONS_TOP_TO_BOTTOM,
  buildFigure, computeScales, followedFrom, garmentScalesFor, regionRatio, simulationRegionFor,
  type AxisScale, type SimulationRegion,
} from '../lib/body-figure';
import { Silhouette } from './body/Silhouette';

/** Which regions belong to each optional Upper Body / Bottom section — used
 * only to DIM the other group's callouts and legend rows when a section is
 * active (never to hide or disable them; see the panel's own comment).
 * `length` is deliberately in neither set: a garment's "length" measurement
 * is genuinely ambiguous between a jacket's body length and a trouser's
 * length, and guessing one convention over the other would be exactly the
 * kind of unverified industry-convention guess CLAUDE.md says not to make. */
const UPPER_REGIONS: ReadonlySet<SimulationRegion> = new Set(['neck', 'shoulder', 'chest', 'waist', 'sleeve']);
const BOTTOM_REGIONS: ReadonlySet<SimulationRegion> = new Set(['hip', 'inseam', 'thigh', 'knee', 'ankle']);


const REGION_LABEL: Record<SimulationRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', waist: 'Waist', hip: 'Hip',
  sleeve: 'Sleeve', inseam: 'Inseam', thigh: 'Thigh', knee: 'Knee', ankle: 'Ankle',
  length: 'Length',
};

/**
 * A fit row names a BodyRegion — any region a garment pattern lists — while
 * this file's labels cover only the regions it draws. The two agree for
 * everything drawn EXCEPT that this file says "Sleeve" where the shared table
 * says "Sleeve / Arm", so the panel's own words are kept for the eleven, and
 * the shared table is consulted only for a region the panel does not draw.
 * No pattern lists one of those today, so that branch is unreachable in
 * practice; it exists so the type is honest rather than cast around.
 */
function fitRegionLabel(region: BodyRegion): string {
  return NOT_DRAWN.has(region) ? REGION_LABELS[region] : REGION_LABEL[region as SimulationRegion];
}

/**
 * On-figure callouts — one dashed leader line and label per DRIVEN region,
 * reading `buildFigure()`'s own anchor points so a label can never point
 * somewhere the body edge actually isn't. Each side's rows stack from a
 * fixed top position in `CALLOUT_SIDE` order, so however many (or few)
 * regions are driven, nothing ever overlaps.
 */
function RegionAnnotations({
  view, scales, ratios, driven, actualCm, clamped, unit, selectedRegion, onSelectRegion, section, kind,
}: {
  view: 'front' | 'side';
  scales: Record<SimulationRegion, AxisScale>;
  ratios: Record<SimulationRegion, number>;
  driven: Set<SimulationRegion>;
  actualCm: Partial<Record<SimulationRegion, number>>;
  clamped: Set<SimulationRegion>;
  unit: MeasurementUnit;
  selectedRegion: SimulationRegion | null;
  onSelectRegion: ((region: SimulationRegion) => void) | undefined;
  /** Which optional section is active, if any — only ever DIMS the other
   * group's callouts, never hides or disables a measurement that exists. */
  section: SpecificationSection | null;
  /** Same layout inputs the silhouette uses, so a leader line can only ever
   * end where the body edge actually is. */
  kind: SimulationBodyKind;
}): React.ReactElement {
  const f = buildFigure(scales, ratios, view, kind);
  const rowH = 24;
  const leftLabelX = 6;
  const rightLabelX = 194;
  const leftLeaderStartX = 52;
  const rightLeaderStartX = 148;

  const leftRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'left' && driven.has(r));
  const rightRegions = REGIONS_TOP_TO_BOTTOM.filter((r) => CALLOUT_SIDE[r] === 'right' && driven.has(r));

  /**
   * EACH LABEL SITS BESIDE ITS OWN ANCHOR, then moves only as far as it must
   * to stop touching its neighbour.
   *
   * Rows used to stack from a fixed top position in region order, so a label
   * near the bottom of the body was drawn near the top of the panel and its
   * leader crossed the whole figure to reach back down. With nine of them the
   * lines fanned across the body and each other, which is what a spec sheet's
   * callouts specifically must not do.
   *
   * This is the standard one-pass leader layout: take each label's ideal Y
   * from the anchor it points at, sort, then push down anything closer than
   * `rowH` to the one above; if that runs past the bottom, shift the whole
   * column up by the overflow. The result is short, shallow leaders, and it
   * re-solves itself whenever the geometry moves — which it does on every
   * keystroke.
   */
  const TOP = 22;
  const BOTTOM = 236;
  const layout = (regions: SimulationRegion[]): Map<SimulationRegion, number> => {
    const rows = regions
      .map((region) => ({ region, y: f.anchor[region].y }))
      .sort((a, b) => a.y - b.y);
    let previous = -Infinity;
    for (const row of rows) {
      row.y = Math.max(row.y, previous + rowH, TOP);
      previous = row.y;
    }
    const overflow = (rows[rows.length - 1]?.y ?? 0) - BOTTOM;
    if (overflow > 0) for (const row of rows) row.y -= overflow;
    return new Map(rows.map((row) => [row.region, row.y]));
  };
  const leftRows = layout(leftRegions);
  const rightRows = layout(rightRegions);

  const callout = (region: SimulationRegion, side: 'left' | 'right'): React.ReactElement => {
    const value = actualCm[region];
    const labelY = (side === 'left' ? leftRows : rightRows).get(region) ?? TOP;
    const labelX = side === 'left' ? leftLabelX : rightLabelX;
    const leaderStartX = side === 'left' ? leftLeaderStartX : rightLeaderStartX;
    const anchorPoint = f.anchor[region];
    const mirroredAnchorX = side === 'left' ? f.cx - (anchorPoint.x - f.cx) : anchorPoint.x;
    const isSelected = selectedRegion === region;
    const textAnchor = side === 'left' ? 'start' : 'end';
    // Dimmed only when a section IS active AND this region belongs to the
    // OPPOSITE group — never merely "not in the current group", which used
    // to dim `length` under BOTH Upper Body and Bottom despite the stated
    // intent below: `length` sits in neither set and stays neutral either
    // way. Every measurement stays fully visible and selectable regardless;
    // this is a visual emphasis cue only, never a disable.
    const isDimmed = section === 'upper' ? BOTTOM_REGIONS.has(region)
      : section === 'bottom' ? UPPER_REGIONS.has(region) : false;
    const displayValue = value !== undefined ? `${toDisplay(value, unit, 'length')}${unit}` : '';
    const cardX = side === 'right' ? labelX - 60 : labelX - 4;
    const interactive = onSelectRegion !== undefined;
    const selectThis = (): void => onSelectRegion?.(region);
    return (
      <g
        key={region}
        className={`bodysim__callout${isSelected ? ' is-selected' : ''}${isDimmed ? ' is-dimmed' : ''}`}
        onClick={interactive ? selectThis : undefined}
        onKeyDown={interactive ? (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectThis(); }
        } : undefined}
        style={interactive ? { cursor: 'pointer' } : undefined}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? `${REGION_LABEL[region]}, ${displayValue}${isSelected ? ', selected' : ''} — select this measurement` : undefined}
        aria-pressed={interactive ? isSelected : undefined}
        data-testid={`bodysim-callout-${region}`}
        data-region={region}
        data-driven="true"
        data-selected={isSelected ? 'true' : 'false'}
        data-region-value={value !== undefined ? String(value) : undefined}
      >
        {/* A dashed line and small text are mostly UNPAINTED pixels — SVG
            hit-testing (`pointer-events: auto` == `visiblePainted`) only
            catches a click where something is actually painted, so without
            this the click falls through to the figure sitting underneath.
            The card background (below) already gives a real, generous click
            target, so this only needs to cover it — never `fill="none"`,
            which would opt back OUT of hit-testing entirely. */}
        <rect
          x={cardX} y={labelY - 9} width={58} height={20} rx="3"
          className="bodysim__callout-card"
        />
        {/* Out of the card horizontally, then straight to the anchor — an
            elbow, not a diagonal from the card's corner. With the label
            already beside its anchor this is a short, nearly flat run. */}
        <path
          d={`M ${leaderStartX} ${labelY - 3} L ${leaderStartX + (side === 'left' ? 6 : -6)} ${labelY - 3} L ${mirroredAnchorX} ${anchorPoint.y}`}
          className="bodysim__leader"
          fill="none"
        />
        {/* The precise "this body region responded" cue — a focus ring at
            the region's own true anchor point, drawn identically for all 9
            regions regardless of whether that region owns a dedicated path
            (chest/neck do; shoulder/waist/hip share the torso path and
            sleeve/thigh/inseam/length have no path of their own at all).
            Chest and Neck ALSO get the torso/neck path's own stroke change
            (see Silhouette) — this ring is the one mechanism guaranteed to
            work for every region without ever touching a shared path, which
            is what keeps "only the relevant region responds" true even for
            the four that share one torso outline. */}
        <circle cx={mirroredAnchorX} cy={anchorPoint.y} r="6" className="bodysim__region-ring" />
        <circle cx={mirroredAnchorX} cy={anchorPoint.y} r="2.4" className="bodysim__leader-dot" />
        <text x={labelX} y={labelY} textAnchor={textAnchor} className="bodysim__callout-label">
          {REGION_LABEL[region]}
        </text>
        <text x={labelX} y={labelY + 12} textAnchor={textAnchor} className="bodysim__callout-value">
          {displayValue}
          {clamped.has(region) ? ' ✧' : ''}
        </text>
      </g>
    );
  };

  return (
    <svg viewBox="0 0 200 250" className="bodysim__annotations">
      {leftRegions.map((r) => callout(r, 'left'))}
      {rightRegions.map((r) => callout(r, 'right'))}
    </svg>
  );
}

const KIND_LABEL: Record<SimulationBodyKind, string> = { man: 'Men', woman: 'Women', kid: 'Kids' };

/**
 * ONE REGION'S ALLOWANCE, EDITABLE — and an override that says it is one.
 *
 * `Auto` and `Override` are two states of one field rather than two fields.
 * Clearing sends `null`, which DELETES the stored row and returns the region
 * to the profile's own answer — deliberately different from typing `0`, which
 * stores a real "no allowance here". Both are legal and they must not look the
 * same, which is why the profile's value is still shown beside an override
 * rather than replaced by it.
 *
 * Local state while typing, committed on blur or Enter. The panel's own value
 * is the source of truth and re-syncs whenever it changes underneath — the
 * same shape every other numeric field in this editor uses.
 */
/**
 * WHY A MEASUREMENT HAS NO GARMENT FIGURE, in the words a costume person would
 * use. One sentence per `FitStatus`, spelled once and read by both the panel's
 * summary and the measurement table's cell titles — the four reasons are
 * genuinely different and rendering them all as a bare dash would be the
 * single-marker mistake this repository has already paid for.
 */
const FIT_STATUS_NOTE: Record<FitStatus, string> = {
  applied: 'Covered by this costume.',
  uncovered: 'This costume does not cover this region, so it carries no allowance.',
  unregioned: 'No body region set, so there is no allowance to look up.',
  axis: 'This allowance is a girth, and this measurement is not — or the other way round.',
  no_body: 'No measurement recorded.',
};

/**
 * A garment's NAME, edited in place.
 *
 * Committed on BLUR rather than per keystroke, for the same reason the POM name
 * field is: a debounced save would write a row for every paused-mid-word state
 * ("Leathe", then "Leather"), and unlike a numeric field there is no sense in
 * which a partial name is a valid value.
 *
 * The draft is local until it commits, so a save landing from anywhere else
 * cannot overwrite what is being typed — and the key on the surrounding list
 * item is the garment's ID, never its name, so a keystroke does not remount the
 * row and take the caret with it. That is the palette-editor defect this
 * repository has already paid for once.
 */
function GarmentName({
  id, name, active, readOnly, onSelect, onRename,
}: {
  id: string;
  name: string;
  active: boolean;
  readOnly: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? name;

  const commit = (): void => {
    setDraft(null);
    if (draft === null) return;
    const trimmed = draft.trim();
    // An emptied field is a slip, not an instruction: a garment with no name
    // cannot be stored and could not be referred to if it could.
    if (trimmed === '' || trimmed === name) return;
    onRename(trimmed);
  };

  if (readOnly) {
    return <span className={`bodysim__costume-name${active ? ' is-active' : ''}`}>{name}</span>;
  }
  return (
    <input
      type="text"
      className={`bodysim__costume-name-input${active ? ' is-active' : ''}`}
      data-testid={`bodysim-garment-name-${id}`}
      aria-label={`Name of ${name}`}
      value={shown}
      onFocus={onSelect}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

/**
 * WHERE A GARMENT COMES FROM WHEN SOMEBODY ADDS ONE.
 *
 * Three answers, and they are genuinely three different acts:
 *
 *   USE ONE THE PRODUCTION ALREADY OWNS — the leather jacket from scene 12,
 *     worn again. Nothing is created but this scene's fitting, so there is
 *     still ONE jacket and the sheets for all three scenes name it identically.
 *   ADD A NEW ONE TO THE WARDROBE — a piece that will recur, named now so the
 *     next scene can reach for it.
 *   ONLY THIS SCENE — a garment nobody expects to see again. Phase 8's
 *     behaviour, unchanged, and still the right answer for most of them.
 *
 * The first is listed FIRST and needs no typing, because minting a second
 * "Leather Jacket" is the mistake this whole phase exists to stop and the
 * cheapest path has to be the correct one.
 */
export type AddGarmentRequest =
  | { identityId: string }
  | { name: string; garmentType: GarmentType | null; reusable: boolean };

function usageLabel(identity: GarmentIdentity): string {
  const n = identity.usage.length;
  if (n === 0) return 'Not used yet';
  /* A specification need not have a scene, so "used in 3 scenes" is only true
     when all three are scene-linked. Where one is not, the honest noun is the
     costume — this product never renders a claim it cannot support, and a
     costume supervisor reading "3 scenes" would go looking for a third. */
  const allScenes = identity.usage.every((u) => u.sceneId !== null);
  const noun = allScenes ? (n === 1 ? 'scene' : 'scenes') : (n === 1 ? 'costume' : 'costumes');
  return `Used in ${n} ${noun}`;
}

/** How to name one place a garment is worn. The scene's PRINTED number when
 * the script has one, then its slug, then the costume's own name — and never a
 * position, because a spec script has no scene numbers and `#3` on a costume
 * sheet is a number the production has never used. */
function usageName(usage: GarmentIdentityUsage): string {
  if (usage.sceneDisplayNumber !== null && usage.sceneSlug !== null) {
    return `Scene ${usage.sceneDisplayNumber} — ${usage.sceneSlug}`;
  }
  if (usage.sceneDisplayNumber !== null) return `Scene ${usage.sceneDisplayNumber}`;
  if (usage.sceneSlug !== null) return usage.sceneSlug;
  return usage.specificationName;
}

function AddGarment({
  identities, onAdd, onClose,
}: {
  identities: readonly GarmentIdentity[];
  onAdd: (request: AddGarmentRequest) => void;
  onClose: () => void;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<GarmentType | ''>('');

  const needle = query.trim().toLowerCase();
  const matches = identities.filter((identity) => {
    if (needle === '') return true;
    const typeLabel = identity.garmentType === null ? '' : GARMENT_PATTERNS[identity.garmentType].label;
    return identity.name.toLowerCase().includes(needle) || typeLabel.toLowerCase().includes(needle);
  });

  const create = (reusable: boolean): void => {
    const trimmed = name.trim();
    if (trimmed === '') return;
    onAdd({ name: trimmed, garmentType: type === '' ? null : type, reusable });
    onClose();
  };

  return (
    <div className="bodysim__add" data-testid="bodysim-add-panel">
      <div className="bodysim__add-section">
        <span className="bodysim__add-title">Garments in this production</span>
        {identities.length === 0 ? (
          <p className="bodysim__add-empty" data-testid="bodysim-wardrobe-empty">
            No saved garments yet.
          </p>
        ) : (
          <>
            <input
              type="search"
              className="bodysim__add-search"
              data-testid="bodysim-garment-search"
              placeholder="Search by name or type"
              aria-label="Search garments in this production"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="bodysim__add-list">
              {matches.map((identity) => (
                <li key={identity.id}>
                  <button
                    type="button"
                    className="bodysim__add-existing"
                    data-testid={`bodysim-use-garment-${identity.id}`}
                    onClick={() => { onAdd({ identityId: identity.id }); onClose(); }}
                  >
                    <span className="bodysim__add-existing-name">{identity.name}</span>
                    <span className="bodysim__add-existing-meta">
                      {identity.garmentType === null
                        ? 'No type' : GARMENT_PATTERNS[identity.garmentType].label}
                      {' · '}
                      {usageLabel(identity)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="bodysim__add-section">
        <span className="bodysim__add-title">Something new</span>
        <input
          type="text"
          className="bodysim__add-name"
          data-testid="bodysim-new-garment-name"
          /* Not an example of a real garment name: the list directly above may
             contain a garment called exactly that, and a placeholder matching
             one of its rows reads as a filled field. */
          placeholder="Name this garment"
          aria-label="Name of the new garment"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          className="bodysim__add-type"
          data-testid="bodysim-new-garment-type"
          aria-label="Type of the new garment"
          value={type}
          onChange={(e) => setType(e.target.value === '' ? '' : e.target.value as GarmentType)}
        >
          <option value="">Not set</option>
          {GARMENT_TYPES.map((t) => (
            <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
          ))}
        </select>
        <div className="bodysim__add-actions">
          <button
            type="button"
            className="bodysim__add-go"
            data-testid="bodysim-add-reusable"
            disabled={name.trim() === ''}
            onClick={() => create(true)}
          >
            Add to the production
          </button>
          <button
            type="button"
            className="bodysim__add-go bodysim__add-go--quiet"
            data-testid="bodysim-add-once"
            disabled={name.trim() === ''}
            onClick={() => create(false)}
          >
            Only this scene
          </button>
        </div>
      </div>
      <button
        type="button"
        className="bodysim__add-cancel"
        data-testid="bodysim-add-cancel"
        onClick={onClose}
      >
        Cancel
      </button>
    </div>
  );
}

/**
 * THE PIECE ITSELF — what is true of it wherever it goes, and everywhere it
 * goes.
 *
 * Deliberately separate from the fit controls above it, because everything in
 * here changes EVERY SCENE that uses this garment and everything up there
 * changes only this one. A single panel mixing the two would make "which scenes
 * did I just alter" a question somebody has to reason about rather than read.
 */
function GarmentPiece({
  identity, currentSpecificationId, readOnly, onSave, onUnlink,
}: {
  identity: GarmentIdentity;
  currentSpecificationId: string | null;
  readOnly: boolean;
  onSave: (patch: {
    name?: string; garmentType?: GarmentType | null;
    defaultFitProfile?: FitProfile; notes?: string | null;
  }) => void;
  onUnlink: (() => void) | undefined;
}): React.ReactElement {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  return (
    <div className="bodysim__piece" data-testid="bodysim-piece" data-identity={identity.id}>
      <div className="bodysim__piece-head">
        <span className="bodysim__piece-title">This garment</span>
        <span className="bodysim__piece-usage-count" data-testid="bodysim-piece-usage-count">
          {usageLabel(identity)}
        </span>
      </div>

      <div className="bodysim__fit-row">
        <label className="bodysim__fit-label" htmlFor={`piece-name-${identity.id}`}>Name</label>
        <input
          id={`piece-name-${identity.id}`}
          type="text"
          className="bodysim__piece-name"
          data-testid="bodysim-piece-name"
          value={nameDraft ?? identity.name}
          disabled={readOnly}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => {
            const draft = nameDraft;
            setNameDraft(null);
            if (draft === null) return;
            const trimmed = draft.trim();
            if (trimmed === '' || trimmed === identity.name) return;
            /* One row holds this name, so there is nothing to propagate: every
               scene using the piece reads the new one on its next load. */
            onSave({ name: trimmed });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
            if (e.key === 'Escape') setNameDraft(null);
          }}
        />
      </div>

      <div className="bodysim__fit-row">
        <label className="bodysim__fit-label" htmlFor={`piece-type-${identity.id}`}>Type</label>
        <select
          id={`piece-type-${identity.id}`}
          className="bodysim__fit-select"
          data-testid="bodysim-piece-type"
          value={identity.garmentType ?? ''}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.value === '' ? null : e.target.value as GarmentType;
            /*
             * Type decides WHICH REGIONS CARRY AN ALLOWANCE — a jacket has
             * chest ease and a skirt does not — so this changes what every
             * scene using the piece covers. Confirmed rather than refused: a
             * piece genuinely misclassified has to be correctable, and the
             * count is what makes the size of the change legible before it
             * happens rather than after.
             */
            if (identity.usage.length > 1
              && !window.confirm(
                `${identity.name} is used in ${identity.usage.length} costumes. `
                + 'Changing its type changes what it covers in all of them.',
              )) {
              return;
            }
            onSave({ garmentType: next });
          }}
        >
          <option value="">Not set</option>
          {GARMENT_TYPES.map((t) => (
            <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
          ))}
        </select>
      </div>

      <div className="bodysim__fit-row">
        <span className="bodysim__fit-label" id={`piece-fit-${identity.id}`}>Default fit</span>
        <div className="bodysim__fit-seg" role="group" aria-labelledby={`piece-fit-${identity.id}`}>
          {FIT_PROFILES.map((profile) => (
            <button
              key={profile}
              type="button"
              className={`bodysim__fit-step${identity.defaultFitProfile === profile ? ' is-active' : ''}`}
              aria-pressed={identity.defaultFitProfile === profile}
              disabled={readOnly}
              data-testid={`bodysim-piece-fit-${profile}`}
              onClick={() => onSave({ defaultFitProfile: profile })}
            >
              {FIT_LABELS[profile]}
            </button>
          ))}
        </div>
      </div>

      <label className="bodysim__piece-notes-label" htmlFor={`piece-notes-${identity.id}`}>
        Notes about the garment
      </label>
      <textarea
        id={`piece-notes-${identity.id}`}
        className="bodysim__piece-notes"
        data-testid="bodysim-piece-notes"
        rows={2}
        placeholder="True of this garment in every scene"
        value={notesDraft ?? identity.notes ?? ''}
        disabled={readOnly}
        onChange={(e) => setNotesDraft(e.target.value)}
        onBlur={() => {
          const draft = notesDraft;
          setNotesDraft(null);
          if (draft === null) return;
          const trimmed = draft.trim();
          if (trimmed === (identity.notes ?? '')) return;
          onSave({ notes: trimmed === '' ? null : trimmed });
        }}
      />

      <span className="bodysim__piece-title">Used in</span>
      {identity.usage.length === 0 ? (
        <p className="bodysim__add-empty" data-testid="bodysim-piece-usage-empty">
          No costume uses this garment yet.
        </p>
      ) : (
        <ul className="bodysim__piece-usage" data-testid="bodysim-piece-usage">
          {identity.usage.map((usage) => (
            <li
              key={usage.specificationId}
              data-testid={`bodysim-piece-usage-${usage.specificationId}`}
              className={usage.specificationId === currentSpecificationId ? 'is-current' : ''}
            >
              {usageName(usage)}
              {usage.specificationId === currentSpecificationId ? (
                <span className="bodysim__piece-here"> — this costume</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {onUnlink !== undefined && !readOnly ? (
        <button
          type="button"
          className="bodysim__piece-unlink"
          data-testid="bodysim-unlink-garment"
          title="Keep this costume's garment, but stop it being the same piece as the others"
          onClick={onUnlink}
        >
          Make this a garment of this scene only
        </button>
      ) : null}
    </div>
  );
}

function EaseField({
  region, row, unit, onSetEase,
}: {
  region: SimulationRegion;
  row: RegionEase;
  unit: MeasurementUnit;
  onSetEase: (region: BodyRegion, cm: number | null) => void;
}): React.ReactElement {
  const committed = toDisplay(row.cm, unit, 'length');
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(committed);

  const commit = (): void => {
    setDraft(null);
    if (draft === null) return;
    const trimmed = draft.trim();
    // An emptied field is "let the profile decide", not "zero". A user who
    // wants zero types zero, and gets a stored zero.
    if (trimmed === '') { onSetEase(region, null); return; }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const cm = unit === 'in' ? parsed * 2.54 : parsed;
    if (Math.abs(cm - row.cm) < 1e-6) return;
    onSetEase(region, cm);
  };

  return (
    <span className="bodysim__ease-field">
      <input
        type="text"
        inputMode="decimal"
        className={`bodysim__ease-input${row.source === 'override' ? ' is-override' : ''}`}
        data-testid={`ease-input-${region}`}
        aria-label={`${REGION_LABEL[region]} ease in ${unit}`}
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Escape') setDraft(null);
        }}
      />
      <span className="bodysim__ease-unit">{unit}</span>
      {row.source === 'override' ? (
        <button
          type="button"
          className="bodysim__ease-reset"
          data-testid={`ease-reset-${region}`}
          title={`Override — without it this is ${toDisplay(row.inheritedCm, unit, 'length')}${unit}. Reset.`}
          onClick={() => { setDraft(null); onSetEase(region, null); }}
        >
          set
        </button>
      ) : null}
    </span>
  );
}

export function BodySimulationPanel({
  bodyKind, onSelectBodyKind, poms, baseSizeLabel, sizeLabels, unit, selectedPomId, onSelectPom, section,
  view, garments, activeGarmentId, onSelectGarment, onAddGarment, onRemoveGarment,
  onSetGarmentType, onSetFitProfile, onSetVisible, onRenameGarment, onSetEase,
  identities, specificationId, onSaveIdentity, onSetIdentityEase, onLinkGarment,
  readOnly,
}: {
  bodyKind: SimulationBodyKind | null;
  onSelectBodyKind: (kind: SimulationBodyKind) => void;
  /**
   * ── THE COSTUME: EVERY GARMENT, IN LAYER ORDER ──
   *
   * Resolved by `resolveGarments` one level up, so this panel never learns
   * whether a garment came from a row or from the specification's own columns.
   * That is the point of resolving at all — a `legacy ? … : …` in here would be
   * the first of a dozen scattered through the drawing, the table, the print
   * route and their tests.
   *
   * All of it belongs to the SPECIFICATION, which is what makes fit
   * scene-specific for free: one character in two scenes is two
   * specifications, and neither can see the other's garments or allowances.
   * There is no per-character fit state anywhere for them to share (§41).
   *
   * Never empty. A specification nobody has classified resolves to one garment
   * with a null type — "nobody has said", not "no clothes" — and the figure
   * draws the same neutral base layer it drew before any of this existed.
   */
  garments: GarmentConfig[];
  /** Which garment the table, the summary and the metrics are ABOUT. UI state,
   * owned above; it never reaches a stored measurement. */
  activeGarmentId: string;
  onSelectGarment?: (id: string) => void;
  onAddGarment?: (request: AddGarmentRequest) => void;
  onRemoveGarment?: (id: string) => void;
  onSetGarmentType?: (id: string, type: GarmentType | null) => void;
  /** `null` returns this scene to the recurring garment's own default fit,
   * which is a different state from choosing the same value by hand: one
   * follows a later change to the garment and the other does not. */
  onSetFitProfile?: (id: string, fit: FitProfile | null) => void;
  onSetVisible?: (id: string, visible: boolean) => void;
  onRenameGarment?: (id: string, name: string) => void;
  /**
   * ── THE PRODUCTION'S WARDROBE (0063) ──
   *
   * Every recurring costume piece this production owns, for the picker. It is
   * NOT what gets drawn: only the garments of THIS costume are rendered, and a
   * piece nobody has added to this scene has no layer, no allowance and no
   * effect on any number here. A wardrobe is a place to choose from.
   */
  identities?: readonly GarmentIdentity[];
  /** Which costume is open, so the usage list can mark one entry "this
   * costume" rather than listing the current scene as though it were
   * elsewhere. */
  specificationId?: string | null;
  onSaveIdentity?: (identityId: string, patch: {
    name?: string; garmentType?: GarmentType | null;
    defaultFitProfile?: FitProfile; notes?: string | null;
  }) => void;
  onSetIdentityEase?: (identityId: string, region: BodyRegion, cm: number | null) => void;
  /** Link this costume's garment to a recurring piece, or `null` to cut it
   * loose and keep it as a garment of this scene only. */
  onLinkGarment?: (garmentId: string, identityId: string | null) => void;
  /** `null` clears one region's override back to the profile's own answer,
   * which is why this is not a plain number. Scoped to a garment: a shirt's
   * chest allowance and a jacket's are two numbers about one chest. */
  onSetEase?: (id: string, region: BodyRegion, cm: number | null) => void;
  /** A finalized specification is read-only everywhere else; the fit controls
   * follow the same lock rather than being the one editable thing left. */
  readOnly?: boolean;
  poms: SpecificationPom[];
  baseSizeLabel: string;
  /**
   * Every size the specification currently grades to. Drives the preview-size
   * control below; a single-label range (Character mode) renders no control at
   * all, because there is nothing to choose between.
   */
  sizeLabels: string[];
  unit: MeasurementUnit;
  /** Both optional and purely additive — the panel works exactly as before
   * if a caller never passes them. When present, they tie the SAME shared
   * selection state the canvas and table already use into the body figure
   * too: select a POM anywhere, its region highlights everywhere. */
  selectedPomId?: string | null;
  onSelectPom?: (id: string | null) => void;
  /**
   * WHICH SIDE OF THE BODY, OWNED BY THE WORKSPACE ABOVE — not by this panel.
   *
   * This used to be local state with its own Front/Side buttons, which is what
   * made the croquis feel like a separate tool: switching to Side on the
   * photograph left the figure facing front, and there were two controls for
   * one question. The workspace owns the answer now and both renderings read
   * it, so Photo and Simulation cannot disagree about which way the body is
   * turned. Same reasoning as `selectedPomId`, one level up.
   */
  view: 'front' | 'side';
  /** The spec's own optional Upper Body / Bottom toggle — reused as-is, no
   * new field. Purely a visual emphasis cue (see `RegionAnnotations`'s doc
   * comment): every measurement stays visible whether or not this is set. */
  section?: SpecificationSection | null;
}): React.ReactElement {
  /**
   * ── WHICH SIZE THE FIGURE IS SHOWING, WHICH IS NOT THE BASE SIZE ──
   *
   * The base size is a GRADING ANCHOR — the size the pattern is cut at — and
   * changing it re-grades the whole range around the new anchor
   * (`recalculateAllPomsForSpecification`). The value at the base size is
   * therefore always `baseValueCm`, so re-basing can never move this figure;
   * it re-labels which column holds the number rather than changing it.
   *
   * "Show me what size L looks like" is a different question, and this is it.
   * It reads each size's own stored, already-graded value — no interpolation,
   * no second grading rule, and nothing written back. Null means "follow the
   * base size", which is also what a label dropped from the range falls back
   * to, so this can never point at a size the spec no longer has.
   */
  const fitId = useId();
  const [previewSize, setPreviewSize] = useState<string | null>(null);
  const activeSize = previewSize !== null && sizeLabels.includes(previewSize)
    ? previewSize : baseSizeLabel;
  const kind = bodyKind ?? 'man';
  const baseline = BASELINES[kind];
  const ratios = useMemo(() => {
    const result = {} as Record<SimulationRegion, number>;
    for (const region of Object.keys(baseline) as SimulationRegion[]) result[region] = regionRatio(baseline, region);
    return result;
  }, [baseline]);
  const { scales, driven, actualCm, firstPomId, clamped, effectiveCm, regionCounts } = useMemo(
    () => computeScales(poms, activeSize, baseline),
    [poms, activeSize, baseline],
  );

  /**
   * ── BODY → EASE → GARMENT, COMPUTED ONCE AND READ EVERYWHERE ──
   *
   * The drawing, the ease table below it and the printed sheet all read these
   * same three values. That is the point: a garment number a user sees on the
   * table and a garment outline they see on the figure must not be two
   * calculations that agree by coincidence.
   */
  /**
   * EVERY GARMENT'S ALLOWANCES, AND THE SHAPE THEY PRODUCE.
   *
   * One `garmentFit` per garment, each pairing a configuration with the ease it
   * gives — so the shirt's allowances travel with the shirt and cannot be
   * handed to the jacket by a caller that reached for the wrong variable.
   *
   * `garmentScalesFor` is the same function it always was, called once per
   * garment against the SAME `effectiveCm`. That single shared body is what
   * makes independence free rather than enforced: three garments read one set
   * of measurements, so a change of fit has nowhere to reach.
   */
  const fits = useMemo(
    () => garments.map((config) => garmentFit(config, REGIONS_TOP_TO_BOTTOM)),
    [garments],
  );
  const active = useMemo(
    () => fits.find((fit) => fit.config.id === activeGarmentId) ?? fits[0],
    [fits, activeGarmentId],
  );
  const pattern = active?.pattern ?? patternFor(null);
  const ease = useMemo(
    () => active?.ease ?? easeFor(null, 'regular', {}, REGIONS_TOP_TO_BOTTOM),
    [active],
  );
  /** Only the VISIBLE garments become layers, innermost first. Hiding one
   * removes a drawing, never a garment: its configuration, its allowances and
   * its place in the order are all untouched, which is what makes the checkbox
   * safe to use while working. */
  const layers = useMemo(
    () => fits.filter((fit) => fit.config.visible).map((fit) => {
      const easeCm: Partial<Record<SimulationRegion, number>> = {};
      for (const region of REGIONS_TOP_TO_BOTTOM) easeCm[region] = fit.ease[region].cm;
      return {
        id: fit.config.id,
        name: fit.config.name,
        scales: garmentScalesFor(baseline, effectiveCm, easeCm),
        pattern: fit.pattern,
        garmentType: fit.config.type,
        fitProfile: fit.config.fit,
      };
    }),
    [fits, baseline, effectiveCm],
  );
  const figure = useMemo(() => buildFigure(scales, ratios, view, kind), [scales, ratios, view, kind]);

  const selectedPom = useMemo(() => {
    if (selectedPomId === null || selectedPomId === undefined) return null;
    return poms.find((p) => p.id === selectedPomId) ?? null;
  }, [poms, selectedPomId]);
  const selectedRegion = selectedPom === null ? null : simulationRegionFor(selectedPom);
  /** The selected measurement's own three numbers — the SAME call the
   * measurement table makes for that row, so the summary under the figure and
   * the row above it cannot be two answers. */
  const selectedFit = useMemo(
    () => (selectedPom === null || active === undefined
      ? null : fitForPom(selectedPom, activeSize, active, regionCounts)),
    [selectedPom, activeSize, active, regionCounts],
  );

  const handleSelectRegion = onSelectPom === undefined ? undefined : (region: SimulationRegion): void => {
    const id = firstPomId[region];
    if (id !== undefined) onSelectPom(id);
  };

  /**
   * §67, §68 — WHEN THE LIST IS WORTH SHOWING.
   *
   * A specification nobody has classified resolves to a single garment with no
   * type: a default, not a decision. Listing it would put a row saying "No
   * type · Regular" above an empty costume and make the simplest case look like
   * the most complicated one. Anything else — a chosen costume, or more than
   * one garment — is a real list.
   */
  const showGarmentList = garments.length > 1
    || (garments[0] !== undefined && !(garments[0].fromSpecification && garments[0].type === null));

  /** The add panel, open or not. Local because it is a menu: nothing outside
   * this component has any reason to know whether somebody is mid-choice. */
  const [adding, setAdding] = useState(false);
  /**
   * WHOSE ALLOWANCES THE TABLE BELOW IS EDITING — this scene's, or the
   * recurring garment's.
   *
   * One table with an explicit subject rather than two tables, because two
   * would be two places computing `body + ease` and this repository has paid
   * for that once already. The switch appears only for a garment that HAS a
   * piece; there is nothing to choose between otherwise.
   */
  const [easeScope, setEaseScope] = useState<'scene' | 'garment'>('scene');
  const identity = active?.config.identity ?? null;
  /* Cutting the piece loose must not leave the table editing a garment that is
     no longer there. */
  const scope = identity === null ? 'scene' : easeScope;

  /**
   * THE PIECE'S OWN ALLOWANCES, through the SAME function that produces the
   * scene's. Its default fit and its own overrides, with no scene layered on
   * top — which is exactly what "the garment's default" means.
   */
  const pieceEase = useMemo(
    () => (identity === null
      ? null
      : easeFor(active?.config.type ?? null, identity.defaultFitProfile,
        identity.easeDefaults, REGIONS_TOP_TO_BOTTOM)),
    [identity, active],
  );
  const shownEase = scope === 'garment' && pieceEase !== null ? pieceEase : ease;
  /** The regions the garment encloses, head to toe — the only rows the
   * allowance table shows, because an allowance on a region a garment does not
   * cover is a number about nothing. */
  const shownEaseRows = useMemo(
    () => REGIONS_TOP_TO_BOTTOM.filter((r) => shownEase[r].source !== 'none'),
    [shownEase],
  );

  const drivenCount = driven.size;
  const totalRegions = REGIONS_TOP_TO_BOTTOM.length;
  const hasClamped = clamped.size > 0;
  const activeSection = section ?? null;
  // Same rule as RegionAnnotations's own isDimmed — dimmed only when the
  // region is in the OPPOSITE group, so `length` (in neither) stays neutral
  // under both Upper Body and Bottom, matching the comment on UPPER_REGIONS
  // / BOTTOM_REGIONS above rather than contradicting it.
  const isRegionDimmed = (region: SimulationRegion): boolean => (
    activeSection === 'upper' ? BOTTOM_REGIONS.has(region)
      : activeSection === 'bottom' ? UPPER_REGIONS.has(region) : false
  );

  const measuredCount = drivenCount;
  const defaultCount = totalRegions - drivenCount;

  return (
    <div className="bodysim" data-testid="body-simulation-panel">
      <div className="bodysim__head">
        {/* Not "Actor Model" any more: this is a drawing, and the workspace
            around it is where the actor is. Saying so is the difference
            between a fitting aid and a claim about a person. */}
        <h3 className="bodysim__title">Fitting croquis · drawn from the measurements</h3>
        <p className="bodysim__status" data-testid="bodysim-status">
          {drivenCount} of {totalRegions} regions measured
          {sizeLabels.length > 1 ? (
            <span className="bodysim__status-note" data-testid="bodysim-size-note">
              {' '}· at size {activeSize}{activeSize === baseSizeLabel ? ' (base)' : ''}
            </span>
          ) : null}
          {hasClamped ? <span className="bodysim__status-note"> · ✧ shown at display limit, value unaffected</span> : null}
          {activeSection !== null ? (
            <span className="bodysim__status-note" data-testid="bodysim-section-note">
              {' '}· showing {activeSection === 'upper' ? 'Upper Body' : 'Bottom'} measurements
            </span>
          ) : null}
        </p>
      </div>

      <div className="bodysim__controls">
        <div className="bodysim__kind-row" role="group" aria-label="Body kind">
          {BODY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={`bodysim__kind${kind === k ? ' is-active' : ''}`}
              aria-pressed={kind === k}
              data-testid={`bodysim-kind-${k}`}
              onClick={() => onSelectBodyKind(k)}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      {/*
        ── GARMENT FIT (§17) ──

        Two discrete controls and a table, in the order a costume person asks
        the questions in: what is it, how much room does it have, and then —
        region by region — where did each of those numbers come from.

        The table is the answer to §16: nothing here is a bare figure. Every
        row shows the body it started from, the allowance added, and the
        garment measurement that produces, so a user can check the arithmetic
        rather than trust it.
      */}
      <div className="bodysim__fit" data-testid="bodysim-fit">
        {/*
          ── THE COSTUME: ONE ACTOR, SEVERAL PIECES ──

          The list is the layer order, top of the list nearest the skin. A
          costume of one garment shows one row and reads almost exactly as it
          did before there could be more — which is the requirement: nobody
          measuring a single shirt should have to think about layers.

          `showList` hides the whole block for the one case where it would be
          noise: a specification nobody has classified, which resolves to a
          single unnamed base layer. The Add control still shows, because that
          is how the first garment gets made.
        */}
        <div className="bodysim__costume" data-testid="bodysim-costume">
          <div className="bodysim__costume-head">
            <span className="bodysim__costume-title">Costume</span>
            {onAddGarment !== undefined && readOnly !== true ? (
              <button
                type="button"
                className="bodysim__costume-add"
                data-testid="bodysim-add-garment"
                aria-expanded={adding}
                onClick={() => setAdding((open) => !open)}
              >
                + Add garment
              </button>
            ) : null}
          </div>
          {adding && onAddGarment !== undefined && readOnly !== true ? (
            <AddGarment
              identities={identities ?? []}
              onAdd={onAddGarment}
              onClose={() => setAdding(false)}
            />
          ) : null}
          {showGarmentList ? (
            <ul className="bodysim__costume-list">
              {garments.map((garment, index) => (
                /* Keyed on the garment, never on its position — a list the user
                   can reorder and hide rows in is exactly the list whose
                   indices move under React. */
                <li
                  key={garment.id}
                  className={`bodysim__costume-item${garment.id === activeGarmentId ? ' is-active' : ''}`}
                  data-testid={`bodysim-garment-${garment.id}`}
                  data-garment-name={garment.name}
                  data-identity={garment.identity?.id ?? ''}
                  data-visible={garment.visible ? 'true' : 'false'}
                  data-order={String(index)}
                >
                  <input
                    type="checkbox"
                    className="bodysim__costume-eye"
                    data-testid={`bodysim-garment-visible-${garment.id}`}
                    aria-label={`Show ${garment.name}`}
                    checked={garment.visible}
                    disabled={readOnly === true || onSetVisible === undefined}
                    onChange={(e) => onSetVisible?.(garment.id, e.target.checked)}
                  />
                  {/* A garment that IS a recurring piece is named by the
                      piece, in the one panel that edits the piece — so the name
                      has one spelling and a rename cannot reach three scenes
                      and miss a fourth. A garment of this scene only is named
                      right here, as it always was. */}
                  <GarmentName
                    id={garment.id}
                    name={garment.name}
                    active={garment.id === activeGarmentId}
                    readOnly={readOnly === true || onRenameGarment === undefined
                      || garment.identity !== null}
                    onSelect={() => onSelectGarment?.(garment.id)}
                    onRename={(next) => onRenameGarment?.(garment.id, next)}
                  />
                  <button
                    type="button"
                    className="bodysim__costume-pick"
                    data-testid={`bodysim-garment-select-${garment.id}`}
                    aria-pressed={garment.id === activeGarmentId}
                    onClick={() => onSelectGarment?.(garment.id)}
                  >
                    {/* Selecting and RENAMING are two acts, so they are two
                        controls. A name is what gets said in a fitting room —
                        "the leather one" — and a garment nobody can name is a
                        row in a database editor. */}
                    <span className="bodysim__costume-meta">
                      {garment.type === null ? 'No type' : GARMENT_PATTERNS[garment.type].label}
                      {' · '}
                      {FIT_LABELS[garment.fit]}
                      {/* A recurring piece says so on its own row, because
                          "which of these is the jacket from scene 12" is the
                          question the list exists to answer. */}
                      {garment.identity !== null ? (
                        <>
                          {' · '}
                          <span data-testid={`bodysim-garment-usage-${garment.id}`}>
                            {usageLabel(garment.identity)}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </button>
                  {onRemoveGarment !== undefined && readOnly !== true && !garment.fromSpecification ? (
                    <button
                      type="button"
                      className="bodysim__costume-remove"
                      data-testid={`bodysim-garment-remove-${garment.id}`}
                      aria-label={`Remove ${garment.name}`}
                      title={`Remove ${garment.name} — its allowances go with it, the measurements stay`}
                      onClick={() => onRemoveGarment(garment.id)}
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="bodysim__costume-empty" data-testid="bodysim-costume-empty">
              No garments yet — the figure is wearing a neutral base layer.
            </p>
          )}
        </div>

        {/* Everything below is about the ACTIVE garment, and says so, because
            "Fit: Relaxed" with three garments on screen is a sentence with no
            subject. */}
        <p
          className="bodysim__fit-subject"
          data-testid="bodysim-active-garment"
          data-garment={activeGarmentId}
          data-identity={identity?.id ?? ''}
          data-fit-source={active?.config.fitSource ?? 'own'}
        >
          Editing <strong>{active?.config.name ?? 'the costume'}</strong>
          {identity !== null ? (
            <span className="bodysim__fit-subject-note">
              {' — in this costume. '}
              {usageLabel(identity)}
              {'.'}
            </span>
          ) : null}
        </p>
        <div className="bodysim__fit-row">
          <label className="bodysim__fit-label" htmlFor={`${fitId}-garment`}>Type</label>
          {/* A jacket is a jacket in every scene it appears in, so a garment
              with a recurring piece takes its type from the piece and this
              control shows it without being able to change it. The piece's own
              panel below is where that decision is made, next to the count of
              scenes it would move. */}
          <select
            id={`${fitId}-garment`}
            className="bodysim__fit-select"
            data-testid="bodysim-garment-type"
            title={identity === null ? undefined
              : `${identity.name} is a ${identity.garmentType === null ? 'garment with no type set' : GARMENT_PATTERNS[identity.garmentType].label} in every scene. Change it under This garment.`}
            value={active?.config.type ?? ''}
            disabled={readOnly === true || onSetGarmentType === undefined || active === undefined
              || identity !== null}
            onChange={(e) => {
              if (active === undefined) return;
              onSetGarmentType?.(active.config.id, e.target.value === '' ? null : e.target.value as GarmentType);
            }}
          >
            {/* "Not set" is a real state and the FIRST one: it is what every
                specification written before there was a garment type holds,
                and it draws the neutral base layer rather than nothing. */}
            <option value="">Not set</option>
            {GARMENT_TYPES.map((t) => (
              <option key={t} value={t}>{GARMENT_PATTERNS[t].label}</option>
            ))}
          </select>
        </div>
        <div className="bodysim__fit-row">
          <span className="bodysim__fit-label" id={`${fitId}-fit`}>Fit</span>
          <div className="bodysim__fit-seg" role="group" aria-labelledby={`${fitId}-fit`}>
            {FIT_PROFILES.map((p) => (
              <button
                key={p}
                type="button"
                className={`bodysim__fit-step${active?.config.fit === p ? ' is-active' : ''}`}
                aria-pressed={active?.config.fit === p}
                disabled={readOnly === true || onSetFitProfile === undefined || active === undefined}
                data-testid={`bodysim-fit-${p}`}
                onClick={() => { if (active !== undefined) onSetFitProfile?.(active.config.id, p); }}
              >
                {FIT_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
        {/*
          ── WHERE THIS SCENE'S FIT CAME FROM, AND HOW TO GIVE IT BACK ──

          Following the garment and happening to have chosen the same value are
          NOT the same state, and the difference is invisible until somebody
          changes the garment's default: one scene moves and the other does not.
          So the source is stated, and returning to it is a control rather than
          a matter of picking the right button and hoping.
        */}
        {identity !== null && active !== undefined ? (
          <p className="bodysim__fit-source" data-testid="bodysim-fit-source">
            {active.config.fitSource === 'garment' ? (
              <>Following <strong>{identity.name}</strong> — its default is {FIT_LABELS[identity.defaultFitProfile]}.</>
            ) : (
              <>
                <strong>This scene only.</strong>
                {` ${identity.name}`}&rsquo;s default is {FIT_LABELS[identity.defaultFitProfile]}.
                {' '}
                <button
                  type="button"
                  className="bodysim__fit-inherit"
                  data-testid="bodysim-fit-inherit"
                  disabled={readOnly === true || onSetFitProfile === undefined}
                  onClick={() => onSetFitProfile?.(active.config.id, null)}
                >
                  Follow the garment
                </button>
              </>
            )}
          </p>
        ) : null}
        <p className="bodysim__fit-note" data-testid="bodysim-fit-note">{pattern.note}</p>

        {identity !== null && active !== undefined ? (
          <GarmentPiece
            identity={identity}
            currentSpecificationId={specificationId ?? null}
            readOnly={readOnly === true || onSaveIdentity === undefined}
            onSave={(patch) => onSaveIdentity?.(identity.id, patch)}
            onUnlink={onLinkGarment === undefined
              ? undefined
              : () => onLinkGarment(active.config.id, null)}
          />
        ) : null}

        {/*
          ── THE COMPACT SUMMARY (§19), AND WHY THE COLUMNS BELOW IT SHRANK ──

          This table used to carry Body and Garment columns of its own, per
          REGION. The measurement table now carries them per MEASUREMENT, which
          is where a costume person actually reads a number — and two tables
          computing `body + ease` was two chances to disagree about one fact.

          So the detail moved and this became what it always was underneath: the
          place a costume's ALLOWANCES are set. The three numbers still appear
          here for the ONE measurement currently selected, which is the row a
          reader is looking at anyway.
        */}
        {selectedFit !== null && selectedFit.region !== null ? (
          <p className="bodysim__fit-summary" data-testid="bodysim-fit-summary"
            data-region={selectedFit.region}
            data-body-cm={selectedFit.bodyCm === null ? '' : selectedFit.bodyCm.toFixed(2)}
            data-ease-cm={selectedFit.easeCm === null ? '' : selectedFit.easeCm.toFixed(2)}
            data-garment-cm={selectedFit.garmentCm === null ? '' : selectedFit.garmentCm.toFixed(2)}
            data-fit-status={selectedFit.status}
          >
            <strong>{fitRegionLabel(selectedFit.region)}</strong>
            {selectedFit.status === 'applied' && selectedFit.bodyCm !== null && selectedFit.garmentCm !== null ? (
              <>
                {' '}{toDisplay(selectedFit.bodyCm, unit, 'length')}{unit} body
                {' + '}{toDisplay(selectedFit.easeCm ?? 0, unit, 'length')}{unit} ease
                {' = '}<strong>{toDisplay(selectedFit.garmentCm, unit, 'length')}{unit}</strong> garment
              </>
            ) : (
              <> — {FIT_STATUS_NOTE[selectedFit.status]}</>
            )}
          </p>
        ) : null}

        {identity !== null ? (
          <div
            className="bodysim__ease-scope"
            role="group"
            aria-label="Whose allowances to edit"
            data-testid="bodysim-ease-scope"
            data-scope={scope}
          >
            <button
              type="button"
              className={`bodysim__fit-step${scope === 'scene' ? ' is-active' : ''}`}
              aria-pressed={scope === 'scene'}
              data-testid="bodysim-ease-scope-scene"
              onClick={() => setEaseScope('scene')}
            >
              This costume
            </button>
            <button
              type="button"
              className={`bodysim__fit-step${scope === 'garment' ? ' is-active' : ''}`}
              aria-pressed={scope === 'garment'}
              data-testid="bodysim-ease-scope-garment"
              onClick={() => setEaseScope('garment')}
            >
              {identity.name} everywhere
            </button>
          </div>
        ) : null}

        <table className="bodysim__ease" data-testid="bodysim-ease-table" data-ease-scope={scope}>
          <caption className="bodysim__ease-caption">
            {/* Said on the face of the feature, not only in a source comment.
                These are product defaults a department is expected to adjust,
                and calling them anything else would be a claim this project
                has no source for. */}
            Allowances for this garment and fit — configured defaults, and every
            one of them overridable. Each measurement&rsquo;s own body, ease and
            garment figures are in the measurement table.
          </caption>
          <thead>
            <tr>
              <th scope="col">Region</th>
              <th scope="col">Ease</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {shownEaseRows.map((region) => {
              const row = shownEase[region];
              return (
                <tr
                  key={region}
                  data-testid={`ease-row-${region}`}
                  data-ease-source={row.source}
                  /* The allowance in centimetres, whatever the display unit is.
                     The cell holds an <input>, so its value is not in the row's
                     text and a reader — a test, or anything else — needs it
                     stated rather than parsed back out of a rendered string. */
                  data-ease-cm={row.cm.toFixed(2)}
                  data-profile-cm={row.profileCm.toFixed(2)}
                  data-inherited-cm={row.inheritedCm.toFixed(2)}
                >
                  <th scope="row">{REGION_LABEL[region]}</th>
                  <td data-testid={`ease-value-${region}`}>
                    {readOnly === true || onSetEase === undefined ? (
                      <span>{toDisplay(row.cm, unit, 'length')}{unit}</span>
                    ) : (
                      <EaseField
                        /* Keyed on the SCOPE as well as the region: the field
                           holds a local draft, and switching subject has to
                           reset it rather than carry one garment's half-typed
                           number onto another's row. */
                        key={`${scope}-${region}`}
                        region={region}
                        row={row}
                        unit={unit}
                        onSetEase={(r, cm) => {
                          if (active === undefined) return;
                          /* THE ONLY BRANCH: which of the two subjects this
                             writes to. Everything above computes identically
                             for both, through one `easeFor`. */
                          if (scope === 'garment' && identity !== null) {
                            onSetIdentityEase?.(identity.id, r, cm);
                            return;
                          }
                          onSetEase(active.config.id, r, cm);
                        }}
                      />
                    )}
                  </td>
                  {/*
                    ── FOUR SOURCES, FOUR SENTENCES ──

                    "Inherited" and "overridden" is not enough once a value can
                    be inherited from two places: changing the garment moves one
                    of them and not the other, and somebody deciding whether to
                    edit this scene or the garment has to be able to tell which
                    they are looking at. So the piece's default says the piece's
                    name, and the product default says it is a default.
                  */}
                  <td className="bodysim__ease-source" data-testid={`ease-source-${region}`}>
                    {scope === 'garment'
                      ? (row.source === 'override'
                        ? `Set on this garment (configured default ${toDisplay(row.profileCm, unit, 'length')}${unit})`
                        : 'Configured default')
                      : (row.source === 'override'
                        ? `This costume only (otherwise ${toDisplay(row.inheritedCm, unit, 'length')}${unit})`
                        : row.source === 'garment'
                          ? `From ${identity?.name ?? 'the garment'}`
                          : 'Configured default')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sizeLabels.length > 1 ? (
        <div className="bodysim__size-row" role="group" aria-label="Size shown" data-testid="bodysim-size-row">
          <span className="bodysim__size-caption">Showing</span>
          {sizeLabels.map((label) => (
            <button
              key={label}
              type="button"
              className={`bodysim__size${activeSize === label ? ' is-active' : ''}`}
              aria-pressed={activeSize === label}
              data-testid={`bodysim-size-${label}`}
              title={label === baseSizeLabel ? `${label} — the base size` : `Show size ${label}`}
              onClick={() => setPreviewSize(label)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {/*
        THE CROQUIS, AND NOTHING ELSE ON TOP OF IT.

        This stage used to carry a photograph, an ephemeral point overlay and
        its own zoom, all of which the actor workspace above now owns for both
        modes at once. What is left is the one thing only this file can do:
        redraw a body from the specification's own measurements.

        There is no transform here on purpose. The workspace's zoom and pan act
        on an ANCESTOR of this element, which is the same reason a mark cannot
        drift off the photograph — one transform, applied above everything it
        has to keep together.
      */}
      <div className="bodysim__stage" data-testid="bodysim-stage">
        <div className="bodysim__stage-content">
          <Silhouette
            view={view} scales={scales} layers={layers} activeLayerId={activeGarmentId}
            ratios={ratios} driven={driven}
            selectedRegion={selectedRegion} kind={kind}
          />
          <RegionAnnotations
            view={view} scales={scales} ratios={ratios} driven={driven} actualCm={actualCm} clamped={clamped}
            unit={unit} selectedRegion={selectedRegion} onSelectRegion={handleSelectRegion}
            section={activeSection} kind={kind}
          />
        </div>
      </div>

      <div className="bodysim__summary" data-testid="bodysim-summary">
        <span className="bodysim__stat bodysim__stat--measured">
          <strong data-testid="bodysim-measured-count">{measuredCount}</strong> Measured
        </span>
        <span className="bodysim__stat bodysim__stat--default">
          <strong data-testid="bodysim-default-count">{defaultCount}</strong> Default
        </span>
      </div>

      <p className="bodysim__disclaimer">
        Measurement-driven fashion croquis, redrawn from this spec&rsquo;s own measurements.
        {view === 'side' ? ' Side depth is an approximate proportion, not a measured dimension.' : ''}
      </p>
      {/* WHICH BODY THE "DEFAULT" ROWS ARE (§8.5 of the 2026-10-07 handover):
          the croquis's average build for the chosen kind, not anybody's
          measurements, and not the measurement engine's standard body — so a
          reader comparing this screen with the table knows why an unmeasured
          figure can differ between them. */}
      <p className="bodysim__disclaimer" data-testid="bodysim-default-source">
        Default rows are an average {BODY_KIND_READING[kind]} build from ordinary sizing charts — no
        one&rsquo;s measurements, and not the measurement table&rsquo;s standard body.
      </p>

      <ul className="bodysim__legend" data-testid="bodysim-legend">
        {REGIONS_TOP_TO_BOTTOM.map((region) => {
          /* An unmeasured row prints the figure the DRAWING used, which is the
             build's own figure except for a knee or ankle following a measured
             thigh (`LEG_FALLOFF`). That row says what it follows: "Default"
             there would put the build's name on a number that is not the
             build's. */
          const follows = followedFrom(region, driven);
          const drawn = `${toDisplay(effectiveCm[region], unit, 'length')}${unit}`;
          return (
            <li
              key={region}
              className={`${driven.has(region) ? 'is-driven' : 'is-default'}${isRegionDimmed(region) ? ' is-dimmed' : ''}${selectedRegion === region ? ' is-selected' : ''}`}
              data-region={region}
              data-selected={selectedRegion === region ? 'true' : 'false'}
              data-drawn-cm={String(effectiveCm[region])}
            >
              <span className="bodysim__legend-dot" aria-hidden="true" />
              <span className="bodysim__legend-label">{REGION_LABEL[region]}</span>
              <span className="bodysim__legend-value">
                {driven.has(region) && actualCm[region] !== undefined
                  ? `${toDisplay(actualCm[region], unit, 'length')}${unit}`
                  : follows !== null
                    ? `Follows ${REGION_LABEL[follows].toLowerCase()} · ${drawn}`
                    : `Default · ${drawn}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
