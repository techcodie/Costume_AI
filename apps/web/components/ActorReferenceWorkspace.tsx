'use client';

/**
 * THE ACTOR FITTING & MEASUREMENT WORKSPACE — one surface, two renderings.
 *
 * ── WHAT THIS REPLACED, AND WHY IT HAD TO ──
 *
 * There were two actor surfaces. This one, holding persistent anchors on a
 * photograph; and a second one inside `BodySimulationPanel` with its own
 * photo layer, its own Select/Measure tools, its own upload button and its own
 * points — points which lived in React state and were gone on reload. Two
 * tools for one job, and the one that looked more finished was the one that
 * remembered nothing.
 *
 * The croquis was worth keeping and the duplicate surface around it was not.
 * So `BodySimulationPanel` is now the figure and only the figure, and this
 * workspace owns everything a person operates: which way the body faces, which
 * measurement is selected, what the tools do, zoom, pan, and the photograph.
 * `Photo` and `Simulation` are two renderings of ONE state — switching modes
 * cannot lose a selection, because there is nothing to lose it to.
 *
 * ── THE ONE INVARIANT THIS COMPONENT EXISTS TO HOLD ──
 *
 * A mark is stored in ACTOR SPACE: normalised to the reference image, (0,0) at
 * its top-left and (1,1) at its bottom-right. No pixel, no zoom level, no pan
 * offset and no container size is ever persisted. Screen position is DERIVED
 * on every render:
 *
 *     actor space  ->  the frame's own box  ->  the viewport transform
 *
 * and never the other way round. That is what makes the guarantee structural
 * rather than something to remember: zoom, pan, a resized window and a
 * different layout all act on `.actorws__frame`, which is a common ANCESTOR of
 * the image and of every marker. A transform on an ancestor cannot change a
 * child's position relative to its siblings, so a point cannot drift off the
 * shoulder it was placed on. There is no code that could get this wrong,
 * because there is no code that computes it.
 *
 * The corollary matters for reading a click back: `getBoundingClientRect()`
 * returns the POST-transform box, and the pointer is in the same post-transform
 * space, so `(clientX - rect.left) / rect.width` recovers the untransformed
 * normalised coordinate exactly. True for scale and translate, which is all
 * this uses; it would stop being true under rotation or skew, which is why
 * neither is offered.
 *
 * A DRAG IS THE SAME ARITHMETIC, REPEATED. `toActorSpace` is the only place a
 * pixel becomes a stored number, for a click and for every frame of a drag
 * alike — which is why dragging under zoom needs no separate reasoning and no
 * separate test of the maths. The one thing a drag adds is that the pointer
 * may leave the marker, so it captures the pointer and reads coordinates from
 * the FRAME rather than from the element under the cursor.
 *
 * ── WHY MARKERS ARE HTML AND THE GEOMETRY IS SVG ──
 *
 * The frame is whatever aspect ratio the photograph is, so an SVG stretched to
 * fill it would scale non-uniformly and turn every marker circle into an
 * ellipse. Markers are therefore absolutely positioned in PERCENT, which is
 * exactly linear in both axes and immune to that. Lines and girth arcs are SVG
 * with `preserveAspectRatio="none"` — they are meant to follow the photograph's
 * proportions — plus `vector-effect="non-scaling-stroke"` so strokes do not
 * thicken as the frame grows.
 *
 * ── WHAT THIS COMPONENT DOES NOT DO ──
 *
 * It never reshapes the photograph. Not by width, not by height, not by
 * transform, and not in response to a measurement changing. A photograph is
 * evidence of one body on one day; stretching it to 110cm would produce a
 * picture of nobody, presented with all the authority of a picture of someone.
 * The croquis is the surface that responds to a number, and it is drawn, which
 * is what makes it honest about being a drawing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  BODY_REGIONS_HEAD_TO_TOE, MEASUREMENT_TYPE_LABELS, REGION_LABELS, proposedTypeFor,
  type BodyRegion, type MeasurementSpecificationDetail, type MeasurementType,
  type SketchView, type SpecificationPom, type ValueSource,
} from '../lib/api';
import {
  MEASUREMENT_SECTIONS, cmToIn, toDisplay, type MeasurementSection, type MeasurementUnit,
} from '../lib/units';
import { BodyPointCanvas, SHAPE_MAX, SHAPE_MIN, type PointTool } from './BodyPointCanvas';
import {
  CURVE_IDS, NO_BENDS, curveBendsFrom, curveName, curvesIn, isBent,
  type CurveBends, type CurveId,
} from '../lib/body-curves';
import { useAutosave } from '../lib/use-autosave';
import { json } from '../lib/http';
import {
  DEFAULT_FRAME, frameDisplay, frameFromInput, toReal, type ModelFrame,
} from '../lib/body-grid';
import {
  BINDING_NOTE, BODY_MEASUREMENTS, BODY_MEASUREMENT_SECTION, KIND_LABEL, KIND_NOTE, VALIDITY_NOTE,
  bindMeasurements, halfGirthCm, hasHalfGirth, measurementDef, measurementLabel, readMeasurement,
  showMeasurement, type BodyMeasurementDef, type BodyMeasurementId, type BodyMeasurements,
  type MeasurementKind, type Validity,
} from '../lib/body-measurements';
import { bodyFromMeasurements, projectedFrontWidthCm } from '../lib/body-engine';
import {
  DEFORM_REGIONS, NO_DEFORMATION, REGION_TITLE, isDeformed,
  type DeformAmounts,
} from '../lib/body-deform';
import {
  BODY_POINT_IDS, DEFAULT_POSITIONS, centreLineX, isDefaultPosition, landmarksFrom,
  type BodyPointId, type BodyPointPositions,
} from '../lib/body-points';
import { referenceFromMeasurements, type WarpReference } from '../lib/body-photo';
import {
  CUSTOM_SYMMETRIES, LABEL_NOTE, MEASUREMENT_KINDS, SYMMETRY_LABEL, attachmentFor, baseFrame,
  customPointsFrom, deleteCustomPoint, describeAttachment, labelProblem, markerSides,
  normaliseLabel, readCustomMeasurement, renameCustomPoint, resolve, sameCustomPoint, sectionOf,
  setCustomMeasurement, withSymmetry,
  type CustomPoint, type CustomPointDraft, type CustomPointId, type CustomSection,
  type CustomSymmetry,
} from '../lib/body-custom-points';
import {
  BODY_TYPES, BODY_TYPE_IDS, bodyTypePreset, differs, planPreset, presetDifferences, replacesSaved,
  type BodyTypeId, type BodyTypePreset,
} from '../lib/body-types';
import { BODY_VIEWS, VIEW_TITLE, landmarkName, type BodyView } from '../lib/body-views';
import {
  DEFAULT_REFERENCE_MARKS, NOT_FROM_A_PICTURE, PROPOSABLE, READS, REFERENCE_SOURCES, SOURCE_LABEL,
  REFERENCE_MARKS, changedReferenceMarks, markName, planReference, proposeFromReference,
  referenceMarksFrom, referenceProportions, storedReferenceMark,
  type ProposableId, type Proposal, type ReferenceMark, type ReferenceMarks, type ReferenceSource,
} from '../lib/body-reference';
import { defaultFaceRegion, type FaceRegion } from '../lib/reference-face';
import { ReferencePersonCanvas, type ReferenceTool } from './ReferencePersonCanvas';
import type { SpecificationReference } from '../lib/api';
import type { PresetWrite } from '../lib/body-types';
import { bodyByRegion } from '../lib/fit';
import type { BodyNumbers, FigureBuild } from '../lib/body-figure';
import { BodyMini } from './body/BodyMini';
import { StandInPhoto } from './body/StandInPhoto';
import type { StandIn, StandInBasis, StandInKind } from '../lib/stand-ins';

/** Every view a photograph is stored for. Back is the same actor from behind:
 * uploaded, marked and shown as the front is, and the photograph the body
 * model's Back view sits on. */
const ACTOR_VIEWS = ['front', 'side', 'back'] as const;
type ActorView = (typeof ACTOR_VIEWS)[number];
/** The fitting croquis is drawn front and in profile only, so Fitting offers
 * those two, and shows the front while Back is chosen elsewhere. */
const FIT_VIEWS = ['front', 'side'] as const;
type FitView = (typeof FIT_VIEWS)[number];
const VIEW_LABEL: Record<string, string> = { front: 'Front', side: 'Side', back: 'Back' };

type ActorTool = 'select' | 'measure' | 'calibrate';

/** One side's reference person: the picture and everything placed on it. */
interface ReferenceSlot {
  /** The stored row this picture is — or null while it is only on screen:
   * chosen and not yet stored, or a store that failed. The marks and the
   * face are written against this id, never against the view. */
  id: string | null;
  image: { url: string; name: string } | null;
  /** The image's natural width over height — null until it has loaded. */
  aspect: number | null;
  /** What the person says the picture is. */
  source: ReferenceSource;
  marks: ReferenceMarks;
  /** Null means "where the marks put it"; set once a person moves it. */
  face: FaceRegion | null;
}
const EMPTY_REFERENCE: ReferenceSlot = {
  id: null, image: null, aspect: null, source: 'person', marks: DEFAULT_REFERENCE_MARKS, face: null,
};

/** A slot from what the specification stores for a view: nothing, or a
 * picture with its label, its marks and its face. The URL is presigned and
 * short-lived; the aspect is learned when the picture loads, as always. */
function slotFromStored(stored: SpecificationReference | null): ReferenceSlot {
  if (stored === null) return EMPTY_REFERENCE;
  return {
    id: stored.id,
    image: { url: stored.imageUrl, name: 'Stored reference' },
    aspect: null,
    source: REFERENCE_SOURCES.find((candidate) => candidate === stored.source) ?? 'person',
    marks: referenceMarksFrom(stored.marks),
    face: stored.face,
  };
}

/**
 * FOUR SURFACES, AND THE DIFFERENCE BETWEEN THEM IS THE POINT.
 *
 *   photo       the photograph, marked up and NEVER reshaped
 *   simulation  the drawn croquis, which responds to a number and is honest
 *               about being a drawing
 *   body        the photograph PROJECTED to different measurements — a
 *               redrawing, labelled as one, always offered beside the original
 *   points      the named anatomical landmarks, the centre axis, and the
 *               symmetry between the paired ones
 *
 * The third does not weaken the first: `photo` still refuses to stretch
 * anything, which is what keeps a photograph usable as evidence.
 *
 * ── AND THE FOURTH IS UNDERNEATH THE OTHER THREE RATHER THAN BESIDE THEM ──
 *
 * `points` is not a fourth rendering of the body. It is the body STATE the
 * later phases deform FROM — the landmarks, their relationships and their
 * symmetry — shown on the same reference the marks are made on.
 *
 * It changes nothing about the first three. None of them reads a landmark yet,
 * and this one writes nothing they read. Phase 1 is a foundation, and saying so
 * is more useful than wiring it into a deformation it is not ready to drive.
 *
 * ── A FIFTH: A REFERENCE PERSON (PHASE 9) ──
 *
 *   reference   somebody else's picture, marked by hand, BESIDE the body — never
 *               under it. Its marks yield proportions; proportions times this
 *               body's height yield estimates; an estimate reaches the body only
 *               when a person applies it, as a measurement, through the same
 *               write every other measurement takes. See `lib/body-reference.ts`.
 */
type ActorMode = 'photo' | 'simulation' | 'body' | 'points' | 'reference';

/** Spelled once. A `Record` over the union means a mode added to the type
 * cannot reach the toolbar unnamed. */
const MODE_LABEL: Record<ActorMode, string> = {
  photo: 'Photo', points: 'Body', body: 'Live Body', reference: 'Reference',
  simulation: 'Fitting',
};

/**
 * WHAT EACH TAB IS FOR, in one calm line under the tabs (Update 5, Prompt
 * 14d). Nothing on the bar said so, which is half of why the workspace was
 * found and then left. A `Record`, so a tab added to the type cannot appear
 * without its line.
 */
const MODE_LINE: Record<ActorMode, string> = {
  photo: 'Mark measurements on the actor’s photograph.',
  points: 'Place the body’s landmarks.',
  body: 'Preview other numbers; nothing is saved until you save.',
  reference: 'Read proportions from any picture.',
  simulation: 'The croquis, garments and ease.',
};

/** A specification's region, as the person's number it is in the Body view. */
const REGION_NUMBER: Partial<Record<string, keyof BodyNumbers>> = {
  height: 'heightCm', neck: 'neckCm', shoulder: 'shoulderWidthCm', chest: 'chestCm',
  'upper-bust': 'upperBustCm', 'under-bust': 'underBustCm', waist: 'waistCm', hip: 'hipsCm',
  sleeve: 'sleeveLengthCm', inseam: 'inseamCm', thigh: 'thighCm', knee: 'kneeCm', ankle: 'ankleCm',
};

/** The croquis calls a child's build `kid`. */
const KIND_BUILD: Record<string, FigureBuild> = { man: 'man', woman: 'woman', kid: 'child' };

/* WHERE A MEASUREMENT LIVES, in a word or two. The full sentence
   (`BINDING_NOTE`) stays on the element — as its title and as what a screen
   reader hears — so the short label is the same claim, only shorter. */
const BINDING_SHORT: Record<keyof typeof BINDING_NOTE, string> = {
  bound: 'Saved',
  several: 'In the table',
  unstored: 'This session only',
  unmeasured: 'This session only',
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;

/** One arrow-key press, in actor space. Half a percent of the reference — fine
 * enough to correct a mark, coarse enough that reaching the other side of a
 * photograph by keyboard is not the intended route. */
const NUDGE = 0.005;

interface Point { x: number; y: number }

/** A measurement that has been marked on THIS view's photograph. */
interface Placed {
  pom: SpecificationPom;
  a: Point;
  b: Point;
}

/** Which end of which measurement the pointer is currently carrying. */
interface Drag {
  pomId: string;
  end: 'a' | 'b';
  at: Point;
}

function placedOn(poms: SpecificationPom[], view: SketchView): Placed[] {
  const out: Placed[] = [];
  for (const pom of poms) {
    if (pom.view !== view) continue;
    const { anchorAx, anchorAy, anchorBx, anchorBy } = pom;
    // All four or none — the API and a CHECK both enforce it, so a partial
    // pair here would mean something upstream broke rather than a normal state.
    if (anchorAx === null || anchorAy === null || anchorBx === null || anchorBy === null) continue;
    out.push({ pom, a: { x: anchorAx, y: anchorAy }, b: { x: anchorBx, y: anchorBy } });
  }
  return out;
}

function pomKey(pom: SpecificationPom): string {
  return pom.startLabel !== null && pom.endLabel !== null
    ? `${pom.startLabel}${pom.endLabel}` : pom.id.slice(0, 8);
}

/**
 * A GIRTH IS NOT THE DISTANCE BETWEEN ITS TWO MARKS, so it must not be drawn
 * as one.
 *
 * The two marks say where a tape crosses the visible silhouette; the
 * measurement is the loop that goes round the body between them, and most of
 * that loop is behind the actor. So a circumference is drawn as the band it
 * is: an ellipse through both marks, with the half that faces the camera solid
 * and the half behind the body dashed. That is a claim about visibility, which
 * is true, rather than about depth, which this product has no way of knowing.
 *
 * Both halves are arcs of ONE ellipse — same radii, same rotation, opposite
 * sweep — so they meet exactly at the marks however the frame is proportioned.
 * `ry` is a fixed fraction of the span rather than anything measured: nothing
 * here knows how deep a body is, and a drawing that varied with the numbers
 * would be inventing one.
 */
function girthArcs(a: Point, b: Point): { front: string; back: string } | null {
  const ax = a.x * 100; const ay = a.y * 100;
  const bx = b.x * 100; const by = b.y * 100;
  const dx = bx - ax; const dy = by - ay;
  const span = Math.hypot(dx, dy);
  // Two marks in the same spot span nothing and there is no ellipse through
  // one point. It cannot be created (the API rejects it) but it can be dragged
  // into, mid-gesture, and a NaN path would take the whole overlay down.
  if (span < 0.01) return null;
  const rx = span / 2;
  const ry = Math.max(1.2, span * 0.34);
  const rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  const arc = (sweep: 0 | 1): string =>
    `M ${ax.toFixed(3)} ${ay.toFixed(3)} A ${rx.toFixed(3)} ${ry.toFixed(3)} ${rot.toFixed(3)} 0 ${sweep} ${bx.toFixed(3)} ${by.toFixed(3)}`;
  return { front: arc(1), back: arc(0) };
}

/** The new-point form, as typed. The value is kept as text so a half-typed
 * number is not judged until it is one. */
interface CustomForm {
  label: string;
  symmetry: CustomSymmetry;
  kind: MeasurementKind | 'none';
  raw: string;
}
const EMPTY_FORM: CustomForm = { label: '', symmetry: 'symmetric', kind: 'none', raw: '' };
const SECTION_LABEL: Record<CustomSection, string> = {
  head: 'Head', torso: 'Torso', arm: 'Arm', leg: 'Leg',
};

export function ActorReferenceWorkspace({
  spec, unit, locked, selectedPomId, uploadBusy,
  onSpecChanged, onSelectPom, onUploadPhoto, onRemovePhoto, onUploadReference, simulation, bodySimulator,
  standInImageUrl, standIn, bodyPoms, onSetBodyValue, photoReference = null, onPhotoReference,
  standInFigure = null, onChooseBodyKind,
}: {
  spec: MeasurementSpecificationDetail;
  unit: MeasurementUnit;
  locked: boolean;
  selectedPomId: string | null;
  /** Which view's photo is mid-upload, so the button can say so. */
  uploadBusy: SketchView | null;
  onSpecChanged: (spec: MeasurementSpecificationDetail) => void;
  onSelectPom: (id: string | null) => void;
  /** The editor already owns the presigned-upload path scripts use; this
   * workspace borrows it rather than growing a second storage client. */
  onUploadPhoto: (view: SketchView, file: File) => Promise<void> | void;
  onRemovePhoto: (view: SketchView) => void;
  /** A reference picture, by the same presigned path — and then a PUT to the
   * view's reference row (0069). Rejects on failure; this workspace reports
   * it beside the picture and keeps the picture on screen. */
  onUploadReference: (view: BodyView, file: File, source: ReferenceSource) => Promise<void>;
  /**
   * The croquis, as a function of the view this workspace has chosen.
   *
   * A render prop rather than a node, because the figure must face the same
   * way as the photograph and this component is where Front/Side is decided.
   * Passing the view down beats lifting it up: the buttons are here, so the
   * state belongs here, and the editor gains nothing to keep in step.
   */
  simulation: (view: FitView) => React.ReactNode;
  /** The photograph projected to the current measurements. Optional: without
   * it the third tab simply does not appear, which is what a surface that is
   * not wired up should do rather than render an empty frame. */
  bodySimulator?: (imageUrl: string | null, view: ActorView) => React.ReactNode;
  /**
   * The stand-in figure, for the surface that needs SOMETHING under the
   * landmarks before anybody has uploaded a photograph.
   *
   * Optional, and the Body Points tab does not appear without it — the same
   * rule `bodySimulator` follows. A tab that opens on an empty frame is the
   * stub this workspace already refuses once.
   */
  standInImageUrl?: string;
  /** When `standInImageUrl` is a stand-in PHOTOGRAPH, its name and why it was
   * chosen, for the label and the picture's accessible name. Absent: the mannequin. */
  standIn?: { name: string; why: string };
  /**
   * The specification's LIVE measurements — the same array the croquis and the
   * projection read, with unconfirmed keystrokes already applied. The numeric
   * body panel reads its values from here rather than keeping its own, so the
   * two cannot disagree.
   */
  bodyPoms?: readonly SpecificationPom[];
  /** Writes a measurement the way the table does: live first, autosave after,
   * saying where the number came from (0131) — typed into the panel, a
   * body-type preset, or a reference's estimate read off marked points.
   * Absent means the numeric panel is read-only. */
  onSetBodyValue?: (pomId: string, valueCm: number, source: ValueSource) => void;
  /** What each region measured on the body the photograph shows — the same
   * before-picture Live Body compares against, owned by the editor. The
   * photograph under the body model is projected against it. */
  photoReference?: WarpReference | null;
  /** Offers regions the reference has not seen yet; the owner keeps the first
   * value for each and ignores the rest. */
  onPhotoReference?: (found: WarpReference) => void;
  /**
   * The stand-in photograph the fitting stands on while the actor has none —
   * the same figure Live Body and Body show, and why it is that one — or null
   * when no woman's or man's body is chosen. The empty Photo tab makes it the
   * subject of the screen until a photograph is uploaded.
   */
  standInFigure?: { figure: StandIn; basis: StandInBasis } | null;
  /** Chooses the specification's body — the same setting Live Body's "Show a woman" writes. Absent: read-only. */
  onChooseBodyKind?: (kind: StandInKind) => void;
}): React.ReactElement {
  /**
   * ── PHOTO OPENS, EVEN WITH NO PHOTOGRAPH IN IT ──
   *
   * Deriving this from whether a reference exists was tried and is wrong.
   * Opening a specification with no upload onto the croquis says this screen
   * is a body drawing, which is precisely the misconception the consolidation
   * removes: it is a screen for measuring an ACTOR, and the drawing is a
   * fitting aid beside that.
   *
   * The cost is landing on an empty frame, and the empty state pays it — it
   * says what is missing and carries the upload, so the first screen is also
   * the instruction. Simulation is one labelled click away and needs no
   * reference at all.
   */
  const [modeChoice, setModeChoice] = useState<ActorMode | null>(null);
  const [view, setView] = useState<ActorView>('front');
  const [tool, setTool] = useState<ActorTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });

  const [pendingA, setPendingA] = useState<Point | null>(null);
  const [calibA, setCalibA] = useState<Point | null>(null);
  const [calibB, setCalibB] = useState<Point | null>(null);
  const [knownCmText, setKnownCmText] = useState('');

  const [region, setRegion] = useState<BodyRegion | null>(null);
  const [type, setType] = useState<MeasurementType>('point_to_point');

  /**
   * ── THE LANDMARKS LIVE HERE, NOT IN THE CANVAS THAT DRAWS THEM ──
   *
   * Switching modes unmounts the canvas. State inside it would therefore be
   * silently discarded by a glance at the Photo tab and back — which is
   * precisely the bug `ActorBodySimulator` documents about its own comparison
   * reference, found the hard way. The workspace outlives the tab, so the
   * points do too.
   *
   * SAVED, since 0067. Seeded from the specification and written back one
   * landmark at a time. A landmark nobody moved has NO ROW, so this starts
   * from the stored overrides laid over `DEFAULT_POSITIONS` rather than from a
   * full map — which is what lets an untouched landmark follow the model when
   * the standard positions are revised, while a placed one stays put.
   */
  const [points, setPoints] = useState<BodyPointPositions>(
    () => landmarksFrom(spec.landmarks),
  );
  const [selectedPoint, setSelectedPoint] = useState<BodyPointId | null>(null);
  /**
   * ── THE SHAPE, HELD BESIDE THE LANDMARKS AND NOT MIXED INTO THEM ──
   *
   * Phase 1 says WHERE the body is; this says what SHAPE it is. Keeping them
   * apart is what makes both reversible: resetting the shape cannot lose a
   * landmark somebody carefully placed on a photograph, and re-placing a
   * landmark does not silently undo a girth.
   */
  const [shape, setShape] = useState<DeformAmounts>(NO_DEFORMATION);
  const [pointTool, setPointTool] = useState<PointTool>('place');
  /**
   * ── WHAT THE PICTURE MEASURES, IN THE REAL WORLD ──
   *
   * Stored in centimetres and shown in whichever unit is selected, which is the
   * rule `lib/units.ts` states for every other length in this product. The
   * default is the brief's own 40 × 78 inches.
   *
   * The grid's own unit is kept SEPARATE from the measurement table's `unit`
   * on purpose: reading a ruler in inches while a spec is graded in
   * centimetres is a normal thing to want, and tying them would make one
   * choice silently change the other screen.
   */
  const [frame, setFrame] = useState<ModelFrame>(DEFAULT_FRAME);
  const [gridUnit, setGridUnit] = useState<MeasurementUnit>(unit);
  /* The specification says cm or in once, in its header; the body panels used
     to start in inches regardless, so the same number changed unit between two
     parts of one page. It follows the header now, and can still be switched. */
  useEffect(() => { setGridUnit(unit); }, [unit]);
  const [showGrid, setShowGrid] = useState(true);
  /**
   * ── TWO PIECES OF MEASUREMENT STATE, AND THEY ARE NOT THE SAME THING ──
   *
   * `localBody` holds the measurements that have NO stored home — since 0068
   * only leg length, the outer leg from hip to ankle, which is not the inseam
   * and has no region of its own yet. Height and the bust bands moved into the
   * region vocabulary and are read from the specification like bust is. The
   * ones that do have a home are not copied here at all: they are read from
   * the specification's own measurements every render, which is what stops the
   * body engine and the measurement table from holding two bodies.
   *
   * `typing` holds the raw text of the field currently being edited, so a
   * half-typed "3" on the way to "36" is not read as a measurement and
   * rejected as too small while somebody is still typing it.
   */
  const [localBody, setLocalBody] = useState<BodyMeasurements>({});
  const [typing, setTyping] = useState<{ id: BodyMeasurementId; raw: string } | null>(null);
  /* Only the states that are actually a problem. `ok` and `empty` are not
     errors — an empty field is a measurement nobody has taken, which is a real
     value — so narrowing here means the message table cannot be asked for a
     message that does not exist. */
  const [invalid, setInvalid] = useState<
    { id: BodyMeasurementId; why: Exclude<Validity, 'ok' | 'empty'> } | null
  >(null);

  /**
   * ── THE PERSON'S OWN POINTS, BESIDE THE LANDMARKS ──
   *
   * Held here for the reason the landmarks are: the canvas unmounts on a tab
   * switch and the workspace does not. What each holds is its ATTACHMENT to
   * the body, never a screen position — see `lib/body-custom-points.ts`.
   *
   * SAVED, since 0066. Seeded from the specification and written back one
   * point at a time. This note used to say nothing persisted them and that the
   * column was a blocker; the column exists, so the note is a save state now.
   */
  const [customPoints, setCustomPoints] = useState<CustomPoint[]>(
    () => customPointsFrom(spec.customPoints).points,
  );
  /**
   * WHAT THE SPECIFICATION HELD THAT COULD NOT BE READ BACK.
   *
   * `customPointsFrom` REFUSES a malformed point rather than repairing it, and
   * a point that quietly fails to appear is the exact shape of "my work
   * vanished". So the count is kept and said on the surface. The rows are left
   * alone: they are not in the list, so nothing marks them dirty, so nothing
   * deletes them — a stored point nobody can draw is still recoverable, and
   * loading is not the moment to decide otherwise.
   */
  const [unreadablePoints, setUnreadablePoints] = useState(
    () => customPointsFrom(spec.customPoints).rejected.length,
  );
  const [selectedCustom, setSelectedCustom] = useState<CustomPointId | null>(null);
  const [customForm, setCustomForm] = useState<CustomForm>(EMPTY_FORM);
  const [placing, setPlacing] = useState<CustomPointDraft | null>(null);
  /** Raw text of a name or a value being edited in the list, so a name that is
   * briefly a duplicate on the way to a unique one is not refused mid-word. */
  const [renaming, setRenaming] = useState<{ id: CustomPointId; raw: string } | null>(null);
  const [customTyping, setCustomTyping] = useState<{ id: CustomPointId; raw: string } | null>(null);
  const [customInvalid, setCustomInvalid] = useState<
    { id: CustomPointId; why: Exclude<Validity, 'ok' | 'empty'> } | null
  >(null);

  /**
   * ── THE BODY TYPE: WHICH PRESET THE MEASUREMENTS STARTED FROM ──
   *
   * Only that. The measurements are the state; this names where they came
   * from, and "Customized" is DERIVED from comparing the two, so no code path
   * can re-apply a preset over an edit. Held for the session: the
   * specification has no field for it, and it is not worth one — the numbers
   * it wrote are what matter, and those are saved wherever the specification
   * has a place for them.
   */
  const [bodyType, setBodyType] = useState<BodyTypeId | null>(null);
  /** A preset waiting for "yes, replace the saved values". */
  const [pendingType, setPendingType] = useState<BodyTypeId | null>(null);

  /**
   * ── WHICH WAY THE BODY MODEL FACES: FRONT OR BACK ──
   *
   * Kept IN STEP with the photograph's view: Back here shows the back
   * photograph on Photo and Live Body too, and Front or Back chosen there
   * turns the body with it — one Front/Back however it is reached. Side has no
   * body view, so choosing it leaves this where it was. It only chooses how
   * the ONE body is seen — measurements, body type, custom
   * points, the frame and the axis all live beside it and none of them is
   * touched by a switch.
   */
  const [bodyView, setBodyView] = useState<BodyView>('front');
  /**
   * The outline's curve bends, one per curve and shared by both sides — and by
   * both views where the curve is the body's own edge.
   *
   * SAVED, since 0065. Seeded from the specification and written back one
   * curve at a time; an absent key is a curve at its natural shape, which is
   * why this starts from `spec.bodyCurves` rather than merging over defaults.
   */
  const [curveBends, setCurveBends] = useState<CurveBends>(
    () => curveBendsFrom(spec.bodyCurves),
  );
  const [selectedCurve, setSelectedCurve] = useState<CurveId | null>(null);
  /**
   * WHICH CURVES ARE WAITING TO BE WRITTEN.
   *
   * A set rather than a value, because `trigger` REPLACES a pending save
   * outright — bending the waist and then the hip inside one debounce window
   * would otherwise send the hip and silently drop the waist. The task always
   * writes whatever is dirty at the moment it runs, so a replaced timer loses
   * nothing: the set accumulates across every replacement.
   */
  const dirtyCurves = useRef<Set<CurveId>>(new Set());
  const curveSave = useAutosave<MeasurementSpecificationDetail | null>();
  /** The latest bends, readable from inside a save task without making the
   * task depend on them and re-arm the debounce on every keystroke. */
  const curveBendsRef = useRef<CurveBends>(curveBends);
  useEffect(() => { curveBendsRef.current = curveBends; }, [curveBends]);

  /* A different specification is a different body: take its shaping, not the
     one on screen. Keyed on the id so re-rendering with the same spec — which
     happens on every save — cannot stamp on an edit in progress. */
  const specId = spec.id;
  useEffect(() => {
    setCurveBends(curveBendsFrom(spec.bodyCurves));
    dirtyCurves.current = new Set();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- by id, see above */
  }, [specId]);

  /**
   * Write every curve that is waiting, one PUT each.
   *
   * Per curve because that is how the row is addressed: a save that touches
   * the waist cannot erase the hip, and the server returns the whole
   * specification so the editor's copy stays canonical.
   */
  const flushCurves = useCallback(async (): Promise<MeasurementSpecificationDetail | null> => {
    const keys = [...dirtyCurves.current];
    dirtyCurves.current = new Set();
    let latest: MeasurementSpecificationDetail | null = null;
    for (const key of keys) {
      const bend = curveBendsRef.current[key] ?? 0;
      latest = await json<MeasurementSpecificationDetail>(
        `/api/measurement-specs/${specId}/curves/${encodeURIComponent(key)}`,
        { method: 'PUT', body: JSON.stringify({ bend: bend === 0 ? null : bend }) },
      );
    }
    return latest;
  }, [specId]);

  /**
   * ── WHICH LANDMARKS ARE WAITING TO BE WRITTEN ──
   *
   * A set, and here it is not merely prudent — it is unavoidable. `movePoint`
   * is not a one-landmark operation: dragging a paired point moves its partner,
   * and dragging the AXIS moves all twenty-two. So the dirty set is filled by
   * DIFFING the whole map rather than by recording which handle the pointer was
   * on, because the handle is not the answer.
   *
   * It is also what makes `trigger`'s task-replacement safe: the task writes
   * whatever is dirty at the moment it runs, so a replaced timer loses nothing.
   */
  const dirtyLandmarks = useRef<Set<BodyPointId>>(new Set());
  const landmarkSave = useAutosave<MeasurementSpecificationDetail | null>();
  const pointsRef = useRef<BodyPointPositions>(points);
  useEffect(() => { pointsRef.current = points; }, [points]);

  useEffect(() => {
    setPoints(landmarksFrom(spec.landmarks));
    setSelectedPoint(null);
    dirtyLandmarks.current = new Set();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- by id, see above */
  }, [specId]);

  /**
   * Write every landmark that is waiting: a PUT for one that has been moved,
   * a DELETE for one that is back where the model puts it.
   *
   * THE DELETE IS THE RESET, and it is decided here rather than by a separate
   * control, so that dragging a landmark home and pressing Reset landmarks
   * produce the same stored state — which they should, because they are the
   * same act.
   */
  const flushLandmarks = useCallback(async (): Promise<MeasurementSpecificationDetail | null> => {
    const keys = [...dirtyLandmarks.current];
    dirtyLandmarks.current = new Set();
    let latest: MeasurementSpecificationDetail | null = null;
    let refused = 0;
    for (const key of keys) {
      const at = pointsRef.current[key];
      const url = `/api/measurement-specs/${specId}/landmarks/${encodeURIComponent(key)}`;
      try {
        latest = isDefaultPosition(key, at)
          ? await json<MeasurementSpecificationDetail>(url, { method: 'DELETE' })
          : await json<MeasurementSpecificationDetail>(url, {
            method: 'PUT', body: JSON.stringify({ x: at.x, y: at.y }),
          });
      } catch {
        /* Back in the queue so the next edit carries it, rather than dropping
           every landmark behind this one in a queue already emptied. */
        dirtyLandmarks.current.add(key);
        refused += 1;
      }
    }
    if (refused > 0) {
      throw new Error(`${String(refused)} of ${String(keys.length)} landmarks did not store`);
    }
    return latest;
  }, [specId]);

  /**
   * THE ONE WAY THE LANDMARKS CHANGE. Every control writes through here, so no
   * edit can happen without being recorded — the failure that would look like
   * saving working everywhere except the one handle somebody forgot.
   */
  /** How many landmarks are away from standard — which is exactly how many
   * rows this specification holds, because absence IS the standard position. */
  const movedLandmarks = BODY_POINT_IDS
    .filter((id) => !isDefaultPosition(id, points[id])).length;

  const editLandmarks = useCallback((next: BodyPointPositions) => {
    setPoints((current) => {
      for (const id of BODY_POINT_IDS) {
        const was = current[id];
        const now = next[id];
        if (was.x !== now.x || was.y !== now.y) dirtyLandmarks.current.add(id);
      }
      pointsRef.current = next;
      return next;
    });
    landmarkSave.trigger(flushLandmarks, (fresh) => { if (fresh !== null) onSpecChanged(fresh); });
  }, [landmarkSave, flushLandmarks, onSpecChanged]);

  const editCurves = useCallback((next: CurveBends) => {
    setCurveBends((current) => {
      for (const id of CURVE_IDS) {
        if ((current[id] ?? 0) !== (next[id] ?? 0)) dirtyCurves.current.add(id);
      }
      curveBendsRef.current = next;
      return next;
    });
    curveSave.trigger(flushCurves, (fresh) => { if (fresh !== null) onSpecChanged(fresh); });
  }, [curveSave, flushCurves, onSpecChanged]);

  /**
   * WHICH POINTS ARE WAITING TO BE WRITTEN — the same set the curves keep, for
   * the same reason: `trigger` REPLACES a pending save outright, so dragging
   * marker A, then marker B, then A again inside one debounce window would
   * otherwise send whichever task was installed last and silently drop the
   * rest. The task writes whatever is dirty AT THE MOMENT IT RUNS, so a
   * replaced timer loses nothing — the set accumulates across every
   * replacement, and an id in it is resolved against the current list, not
   * against whatever it held when the edit happened.
   */
  const dirtyPoints = useRef<Set<CustomPointId>>(new Set());
  const pointSave = useAutosave<MeasurementSpecificationDetail | null>();
  const customPointsRef = useRef<readonly CustomPoint[]>(customPoints);
  useEffect(() => { customPointsRef.current = customPoints; }, [customPoints]);

  /* A different specification is a different body. Keyed on the id, so
     re-rendering with the same spec — which happens after every save — cannot
     stamp on an edit in progress. */
  useEffect(() => {
    const read = customPointsFrom(spec.customPoints);
    setCustomPoints(read.points);
    setUnreadablePoints(read.rejected.length);
    setSelectedCustom(null);
    dirtyPoints.current = new Set();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- by id, see above */
  }, [specId]);

  /**
   * Write every point that is waiting: one PUT each, or a DELETE for one that
   * is no longer in the list.
   *
   * Per point because that is how the row is addressed. A save that moves one
   * marker cannot erase another, and removing one cannot remove its
   * neighbours — structurally, not by the client being careful. The server
   * returns the whole specification so the editor's copy stays canonical.
   *
   * ── ONE POINT'S FAILURE IS NOT ITS NEIGHBOURS' ──
   *
   * Each write is attempted on its own. A loop that let the first rejection
   * throw would abandon every point after it in the queue, having already
   * emptied the dirty set — so an unrelated point's move would be gone on the
   * next reload while the surface reported a single failure. A refused key
   * goes BACK in the set instead, so the next edit carries it with it, and the
   * throw at the end is what puts the bar into its failed state: some of this
   * did not store, and the person is told rather than reassured.
   */
  const flushPoints = useCallback(async (): Promise<MeasurementSpecificationDetail | null> => {
    const keys = [...dirtyPoints.current];
    dirtyPoints.current = new Set();
    let latest: MeasurementSpecificationDetail | null = null;
    let refused = 0;
    for (const key of keys) {
      const point = customPointsRef.current.find((p) => p.id === key);
      const url = `/api/measurement-specs/${specId}/custom-points/${encodeURIComponent(key)}`;
      try {
        latest = point === undefined
          ? await json<MeasurementSpecificationDetail>(url, { method: 'DELETE' })
          : await json<MeasurementSpecificationDetail>(url, {
            method: 'PUT',
            body: JSON.stringify({
              label: point.label,
              view: point.view,
              symmetry: point.symmetry,
              attachment: point.attachment,
              measurement: point.measurement,
            }),
          });
      } catch {
        dirtyPoints.current.add(key);
        refused += 1;
      }
    }
    if (refused > 0) throw new Error(`${String(refused)} of ${String(keys.length)} points did not store`);
    return latest;
  }, [specId]);

  /**
   * THE ONE WAY THE LIST CHANGES. Every control writes through here so that
   * nothing can edit a point without the edit being recorded as dirty — the
   * failure that would look like a save working everywhere except the one
   * control somebody forgot.
   *
   * A failed write leaves the point on screen and the state 'error'. The
   * dirty set has already been taken by the task, so the edit is not retried
   * on its own; moving the point again marks it dirty and tries afresh, which
   * is what the surface tells the person to do.
   */
  const editCustomPoints = useCallback((
    update: CustomPoint[] | ((current: CustomPoint[]) => CustomPoint[]),
  ) => {
    setCustomPoints((current) => {
      const next = typeof update === 'function' ? update(current) : update;
      const before = new Map(current.map((p) => [p.id, p]));
      for (const p of next) {
        const was = before.get(p.id);
        if (was === undefined || !sameCustomPoint(was, p)) dirtyPoints.current.add(p.id);
      }
      const after = new Set(next.map((p) => p.id));
      for (const id of before.keys()) if (!after.has(id)) dirtyPoints.current.add(id);
      customPointsRef.current = next;
      return next;
    });
    pointSave.trigger(flushPoints, (fresh) => { if (fresh !== null) onSpecChanged(fresh); });
  }, [pointSave, flushPoints, onSpecChanged]);

  /**
   * ── A REFERENCE PERSON (PHASE 9) — HELD HERE, AND STORED (0069) ──
   *
   * Here for the reason the landmarks are: the canvas unmounts on a tab switch
   * and the workspace does not.
   *
   * THIS USED TO SAY NOTHING PERSISTED ANY OF IT, and it was true. Now the
   * picture goes to object storage by the editor's presigned path — only its
   * digest leaves this browser; the key is derived server-side — and comes
   * back as a short-lived URL minted on every read. The marks and the face
   * region are rows on the picture's OWN row, written against its id, so a
   * write already on the wire when the picture changed finds nothing rather
   * than the new picture. What a person applies still persists as
   * measurements, exactly as if they had typed them.
   */
  /* ONE REFERENCE PER SIDE. A front reference and a back reference are two
     pictures, each with its own marks, aspect, label and face region — marks
     placed on one picture mean nothing on the other. The Front/Back choice
     picks the one on screen; the other is kept, not cleared. */
  const [refSlots, setRefSlots] = useState<Record<BodyView, ReferenceSlot>>(() => ({
    front: slotFromStored(spec.references.front), back: slotFromStored(spec.references.back),
  }));
  const refSlotsRef = useRef<Record<BodyView, ReferenceSlot>>(refSlots);
  useEffect(() => { refSlotsRef.current = refSlots; }, [refSlots]);
  /** Change one side — on the ref at once, because a flush may run before
   * React re-renders, and in state. */
  const patchReference = useCallback((side: BodyView, patch: Partial<ReferenceSlot>): void => {
    refSlotsRef.current = { ...refSlotsRef.current, [side]: { ...refSlotsRef.current[side], ...patch } };
    setRefSlots((current) => ({ ...current, [side]: { ...current[side], ...patch } }));
  }, []);
  /* Bound to the side on screen AT THIS RENDER, so a picture that finishes
     loading after a switch still reports to the side it belongs to. */
  const refSide = bodyView;
  const {
    id: refId, image: refImage, aspect: refAspect, source: refSource, marks: refMarks, face: refFace,
  } = refSlots[refSide];
  const setRefAspect = (aspect: number): void => { patchReference(refSide, { aspect }); };
  const [refTool, setRefTool] = useState<ReferenceTool>('mark');
  const [refSelected, setRefSelected] = useState<ReferenceMark | null>(null);
  /** Which estimates an Apply would write. All by default; each can be left
   * out, because a person may trust the leg and not the arm. */
  const [refChosen, setRefChosen] = useState<readonly ProposableId[]>(PROPOSABLE);
  /** An Apply waiting for "yes, replace the saved values". */
  const [refPending, setRefPending] = useState(false);
  /** What the last Apply wrote — said once, in words, and cleared when the
   * picture it came from is. */
  const [refApplied, setRefApplied] = useState<readonly PresetWrite[] | null>(null);
  const refFileRef = useRef<HTMLInputElement | null>(null);

  /*
   * ── WRITING THE REFERENCE ──
   *
   * Three autosave instances, one per kind of work, so a face that fails to
   * store cannot clear a mark that is waiting, and the reverse. Each side has
   * its own dirty set; a flush drains whatever is dirty for a side that HAS a
   * row and leaves the rest for when it does — a mark placed while the
   * picture is still being stored is written the moment its row arrives.
   */
  const dirtyRefMarks = useRef<Record<BodyView, Set<ReferenceMark>>>({ front: new Set(), back: new Set() });
  const dirtyRefFace = useRef<Record<BodyView, boolean>>({ front: false, back: false });
  const refMarkSave = useAutosave<MeasurementSpecificationDetail | null>();
  const refFaceSave = useAutosave<MeasurementSpecificationDetail | null>();
  const refImageSave = useAutosave<MeasurementSpecificationDetail | null>();
  /** What the picture's own store was last asked to do, so a failure can say
   * which act it was. */
  const refImageAct = useRef<'label' | 'remove'>('label');
  /** The picture's upload: on its way, failed, or neither. Per side. */
  const [refUpload, setRefUpload] = useState<
    Record<BodyView, { state: 'idle' | 'storing' | 'error'; message: string | null }>
  >({ front: { state: 'idle', message: null }, back: { state: 'idle', message: null } });
  /**
   * A picture chosen on screen is waiting for its row. `previousId` is the
   * row the store had when it was chosen — the one being replaced, or none —
   * so the arrival of a DIFFERENT row is recognised as this picture's, and
   * the old row, still in the store until the replacement lands, is not.
   */
  const awaitingRow = useRef<Record<BodyView, { previousId: string | null } | null>>({ front: null, back: null });
  const onSpecFresh = useCallback((fresh: MeasurementSpecificationDetail | null): void => {
    if (fresh !== null) onSpecChanged(fresh);
  }, [onSpecChanged]);

  const flushRefMarks = useCallback(async (): Promise<MeasurementSpecificationDetail | null> => {
    let latest: MeasurementSpecificationDetail | null = null;
    let refused = 0;
    let attempted = 0;
    for (const side of BODY_VIEWS) {
      const slot = refSlotsRef.current[side];
      const keys = [...dirtyRefMarks.current[side]];
      /* No row yet — the picture is still being stored, or was not. The marks
         stay dirty and are written when the row arrives. */
      if (keys.length === 0 || slot.id === null) continue;
      dirtyRefMarks.current[side] = new Set();
      for (const key of keys) {
        const stored = storedReferenceMark(slot.marks, key);
        const url = `/api/measurement-specs/${specId}/references/${slot.id}/marks/${encodeURIComponent(key)}`;
        attempted += 1;
        try {
          latest = stored === null
            ? await json<MeasurementSpecificationDetail>(url, { method: 'DELETE' })
            : await json<MeasurementSpecificationDetail>(url, { method: 'PUT', body: JSON.stringify(stored) });
        } catch {
          /* Back in the queue so the next edit carries it, rather than dropping
             every mark behind this one in a queue already emptied. */
          dirtyRefMarks.current[side].add(key);
          refused += 1;
        }
      }
    }
    if (refused > 0) throw new Error(`${String(refused)} of ${String(attempted)} marks did not store`);
    return latest;
  }, [specId]);
  const flushRefFace = useCallback(async (): Promise<MeasurementSpecificationDetail | null> => {
    let latest: MeasurementSpecificationDetail | null = null;
    let refused = 0;
    for (const side of BODY_VIEWS) {
      const slot = refSlotsRef.current[side];
      if (!dirtyRefFace.current[side] || slot.id === null) continue;
      dirtyRefFace.current[side] = false;
      const url = `/api/measurement-specs/${specId}/references/${slot.id}/face`;
      try {
        latest = slot.face === null
          ? await json<MeasurementSpecificationDetail>(url, { method: 'DELETE' })
          : await json<MeasurementSpecificationDetail>(url, { method: 'PUT', body: JSON.stringify(slot.face) });
      } catch {
        dirtyRefFace.current[side] = true;
        refused += 1;
      }
    }
    if (refused > 0) throw new Error('the face region did not store');
    return latest;
  }, [specId]);
  const triggerMarkSave = refMarkSave.trigger;
  const triggerFaceSave = refFaceSave.trigger;
  const triggerImageNow = refImageSave.triggerNow;
  /** THE ONE WAY THE MARKS CHANGE: every control writes through here, so no
   * edit can happen without being recorded — the same rule the landmarks
   * keep. What changed is decided in STORED form, so a pair moved together
   * is two marks and a mark dragged home is a delete. */
  const setRefMarks = useCallback((next: ReferenceMarks): void => {
    const side = refSide;
    for (const key of changedReferenceMarks(refSlotsRef.current[side].marks, next)) {
      dirtyRefMarks.current[side].add(key);
    }
    patchReference(side, { marks: next });
    triggerMarkSave(flushRefMarks, onSpecFresh);
  }, [refSide, patchReference, triggerMarkSave, flushRefMarks, onSpecFresh]);
  /** Null puts the face back where the marks put it — a discrete act, sent
   * at once; a drag is debounced like every other drag. */
  const setRefFace = useCallback((next: FaceRegion | null): void => {
    const side = refSide;
    dirtyRefFace.current[side] = true;
    patchReference(side, { face: next });
    if (next === null) refFaceSave.triggerNow(flushRefFace, onSpecFresh);
    else triggerFaceSave(flushRefFace, onSpecFresh);
  }, [refSide, patchReference, refFaceSave, triggerFaceSave, flushRefFace, onSpecFresh]);
  /** The label is a fact about the picture and is stored with it — at once,
   * since a select is a discrete act. A picture with no row yet carries its
   * label up with the upload instead. */
  const setRefSource = useCallback((next: ReferenceSource): void => {
    const side = refSide;
    const slot = refSlotsRef.current[side];
    patchReference(side, { source: next });
    if (slot.id === null) return;
    refImageAct.current = 'label';
    triggerImageNow(
      () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${specId}/references/${side}`, {
        method: 'PATCH', body: JSON.stringify({ source: next }),
      }),
      onSpecFresh,
    );
  }, [refSide, patchReference, triggerImageNow, specId, onSpecFresh]);
  /**
   * FOLLOW THE STORE BY IDENTITY, NOT BY URL. The presigned URL changes on
   * every read of the specification, and reloading the picture each time a
   * landmark stores would flash it. So a slot is re-read from the store only
   * when its ROW changes: the row a chosen picture was waiting for is adopted
   * (the picture on screen stays; its marks and face are written now); any
   * other change — another specification, a picture replaced or removed
   * elsewhere, a removal confirmed — replaces the slot with what is stored.
   */
  const storedFront = spec.references.front;
  const storedBack = spec.references.back;
  useEffect(() => {
    let next = refSlotsRef.current;
    const adopted: BodyView[] = [];
    for (const [side, stored] of [['front', storedFront], ['back', storedBack]] as const) {
      const slot = next[side];
      const waiting = awaitingRow.current[side];
      if (waiting !== null) {
        if (stored === null || stored.id === waiting.previousId) continue;
        awaitingRow.current[side] = null;
        next = { ...next, [side]: { ...slot, id: stored.id } };
        adopted.push(side);
        continue;
      }
      if ((stored?.id ?? null) === slot.id) continue;
      next = { ...next, [side]: slotFromStored(stored) };
    }
    if (next !== refSlotsRef.current) {
      refSlotsRef.current = next;
      setRefSlots(next);
    }
    for (const side of adopted) {
      const stored = side === 'front' ? storedFront : storedBack;
      const label = next[side].source;
      if (stored !== null && stored.source !== label) {
        refImageAct.current = 'label';
        triggerImageNow(
          () => json<MeasurementSpecificationDetail>(`/api/measurement-specs/${specId}/references/${side}`, {
            method: 'PATCH', body: JSON.stringify({ source: label }),
          }),
          onSpecFresh,
        );
      }
      if (dirtyRefMarks.current[side].size > 0) triggerMarkSave(flushRefMarks, onSpecFresh);
      if (dirtyRefFace.current[side]) triggerFaceSave(flushRefFace, onSpecFresh);
    }
  }, [
    storedFront, storedBack, specId, triggerImageNow, triggerMarkSave, triggerFaceSave,
    flushRefMarks, flushRefFace, onSpecFresh,
  ]);
  /** A stored picture whose URL expired while the tab sat elsewhere: mint a
   * fresh one by re-reading the specification — once per row, so a picture
   * that is genuinely gone cannot loop. */
  const refreshedRow = useRef<Record<BodyView, string | null>>({ front: null, back: null });
  const refreshReferenceImage = useCallback((side: BodyView): void => {
    const slot = refSlotsRef.current[side];
    if (slot.id === null || refreshedRow.current[side] === slot.id) return;
    refreshedRow.current[side] = slot.id;
    void json<MeasurementSpecificationDetail>(`/api/measurement-specs/${specId}`).then((fresh) => {
      const stored = fresh.references[side];
      if (stored !== null && stored.id === slot.id) {
        patchReference(side, { image: { url: stored.imageUrl, name: 'Stored reference' } });
      }
      onSpecChanged(fresh);
    }).catch(() => { /* the picture stays broken on screen, and its line says so */ });
  }, [specId, patchReference, onSpecChanged]);
  /** Send the chosen file up and, on failure, say so beside the picture —
   * which stays on screen for the session, marks and all. */
  const storeReferenceImage = useCallback((side: BodyView, file: File): void => {
    setRefUpload((u) => ({ ...u, [side]: { state: 'storing', message: null } }));
    onUploadReference(side, file, refSlotsRef.current[side].source).then(
      () => { setRefUpload((u) => ({ ...u, [side]: { state: 'idle', message: null } })); },
      (cause: unknown) => {
        setRefUpload((u) => ({
          ...u, [side]: { state: 'error', message: cause instanceof Error ? cause.message : String(cause) },
        }));
      },
    );
  }, [onUploadReference]);
  /* An object URL holds the file's bytes until it is revoked. Revoked when it
     is replaced and when the workspace goes, so a reference cleared from the
     screen is also cleared from memory. A stored picture's URL is not an
     object URL and there is nothing to revoke. */
  const frontRefUrl = refSlots.front.image?.url ?? null;
  const backRefUrl = refSlots.back.image?.url ?? null;
  useEffect(() => () => {
    if (frontRefUrl !== null && frontRefUrl.startsWith('blob:')) URL.revokeObjectURL(frontRefUrl);
  }, [frontRefUrl]);
  useEffect(() => () => {
    if (backRefUrl !== null && backRefUrl.startsWith('blob:')) URL.revokeObjectURL(backRefUrl);
  }, [backRefUrl]);

  const [drag, setDrag] = useState<Drag | null>(null);
  /** What "Replace photo" is waiting for an answer about. Null when nothing is
   * being replaced; a decision once one has been made and the file picker is
   * about to open. */
  const [replace, setReplace] = useState<'asking' | 'keep' | 'clear' | null>(null);
  /**
   * THE SAME DECISION, IN A REF, BECAUSE STATE IS TOO LATE HERE.
   *
   * Choosing "clear" sets the state and opens the file picker in the same
   * click. `setInputFiles` — and a real person picking a file quickly — can
   * fire `onChange` before React has re-rendered, so the upload handler's
   * closure still holds the PREVIOUS decision. That is not a slow path being
   * unlucky: it is a value being written and read inside one turn, which state
   * cannot do and a ref can.
   *
   * Both exist on purpose. The state drives what is on screen; the ref carries
   * the answer to the handler. Keeping only the ref would make the dialog
   * unable to render itself.
   */
  const replaceRef = useRef<'keep' | 'clear'>('keep');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const imageUrl = view === 'front' ? spec.frontImageUrl
    : view === 'side' ? spec.sideImageUrl : spec.backImageUrl;
  /** What Fitting draws: its croquis has no back, so Back shows the front. */
  const fittingView: FitView = view === 'back' ? 'front' : view;
  const mode: ActorMode = modeChoice ?? 'photo';
  const calibration = useMemo(
    () => spec.calibrations.find((c) => c.view === view) ?? null,
    [spec.calibrations, view],
  );
  const placed = useMemo(() => placedOn(spec.poms, view), [spec.poms, view]);
  const selected = useMemo(
    () => placed.find((p) => p.pom.id === selectedPomId) ?? null,
    [placed, selectedPomId],
  );
  /** The selection is shared with the table and the croquis, so it can point at
   * a measurement that is not marked on THIS view — or not marked at all. That
   * is a normal state and worth saying, rather than showing an empty panel. */
  const selectedPom = useMemo(
    () => spec.poms.find((p) => p.id === selectedPomId) ?? null,
    [spec.poms, selectedPomId],
  );

  const refresh = useCallback(async () => {
    const fresh = await fetch(`/api/measurement-specs/${spec.id}`).then((r) => {
      if (!r.ok) throw new Error('Could not reload the specification.');
      return r.json() as Promise<MeasurementSpecificationDetail>;
    });
    onSpecChanged(fresh);
    return fresh;
  }, [spec.id, onSpecChanged]);

  const resetTool = useCallback(() => {
    setPendingA(null); setCalibA(null); setCalibB(null); setKnownCmText(''); setError(null);
  }, []);

  const chooseTool = useCallback((next: ActorTool) => { resetTool(); setTool(next); }, [resetTool]);

  /**
   * Screen -> actor space. The ONLY place a pixel becomes a stored number, and
   * it divides by the frame's own box so the result is independent of that
   * box's size and of the transform applied to it.
   */
  const toActorSpace = useCallback((clientX: number, clientY: number): Point | null => {
    const frame = frameRef.current;
    if (frame === null) return null;
    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const clamp = (n: number): number => Math.min(1, Math.max(0, n));
    return {
      x: Number(clamp((clientX - rect.left) / rect.width).toFixed(6)),
      y: Number(clamp((clientY - rect.top) / rect.height).toFixed(6)),
    };
  }, []);

  const createMeasurement = useCallback(async (a: Point, b: Point) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/measurement-specs/${spec.id}/poms`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          view,
          anchorAx: a.x, anchorAy: a.y, anchorBx: b.x, anchorBy: b.y,
          bodyRegion: region,
          measurementType: type,
        }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(typeof problem.error === 'string' ? problem.error : 'Could not save the measurement.');
      }
      const created = await response.json() as SpecificationPom;
      await refresh();
      onSelectPom(created.id);
      setTool('select');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
      setPendingA(null);
    }
  }, [spec.id, view, region, type, refresh, onSelectPom]);

  /**
   * Move ONE end of an existing measurement. The whole pair is sent because
   * `readAnchors` takes all four or none — a half-anchored row is refused by a
   * CHECK, so a partial write is not a shape the API is willing to accept, and
   * that is the constraint doing its job rather than an inconvenience.
   *
   * The value re-derives server-side from the calibration, which is why this
   * sends coordinates and not a length: a client that computed centimetres
   * would be a second measuring rule to keep in step with the first.
   */
  const moveAnchor = useCallback(async (target: Placed, end: 'a' | 'b', to: Point) => {
    const a = end === 'a' ? to : target.a;
    const b = end === 'b' ? to : target.b;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/measurement-specs/${spec.id}/poms/${target.pom.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          anchorAx: a.x, anchorAy: a.y, anchorBx: b.x, anchorBy: b.y,
        }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(typeof problem.error === 'string' ? problem.error : 'Could not move the point.');
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [spec.id, refresh]);

  const applyCalibration = useCallback(async () => {
    if (calibA === null || calibB === null) return;
    const knownCm = Number(knownCmText.trim());
    if (!Number.isFinite(knownCm) || knownCm <= 0) {
      setError('Enter the real distance between the two points, in centimetres.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/measurement-specs/${spec.id}/calibrations/${view}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ax: calibA.x, ay: calibA.y, bx: calibB.x, by: calibB.y, knownCm }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(typeof problem.error === 'string' ? problem.error : 'Could not save the calibration.');
      }
      await refresh();
      resetTool();
      setTool('select');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [spec.id, view, calibA, calibB, knownCmText, refresh, resetTool]);

  /**
   * ── REPLACING THE REFERENCE, WHICH IS NOT A NEUTRAL ACT ──
   *
   * Anchors are normalised to the image, so they survive a replacement
   * PERFECTLY when the new photograph is framed like the old one — a re-export,
   * a better scan, the same shot at a higher resolution — and are NONSENSE when
   * it is not. A shoulder mark at (0.37, 0.28) lands on a shoulder or in the
   * air, and both look equally settled on screen.
   *
   * Nothing available here can tell those apart. The previous behaviour was to
   * keep them silently, which is the answer that is right about half the time
   * and never says which half you got. So the person who can see both
   * photographs is asked, and both answers are offered as actions rather than
   * one being the default with the other left as cleanup.
   *
   * Clearing takes the CALIBRATION with the anchors, deliberately. A scale is
   * "this many centimetres per unit of THIS image"; if the marks no longer mean
   * anything on the new photograph, neither does the ruler that measured them,
   * and leaving it would let the next mark be measured with the old picture's
   * ruler.
   */
  const clearViewGeometry = useCallback(async (marks: Placed[]) => {
    for (const target of marks) {
      const response = await fetch(`/api/measurement-specs/${spec.id}/poms/${target.pom.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          anchorAx: null, anchorAy: null, anchorBx: null, anchorBy: null,
        }),
      });
      if (!response.ok) throw new Error('Could not clear the old measurement points.');
    }
    const dropped = await fetch(`/api/measurement-specs/${spec.id}/calibrations/${view}`, { method: 'DELETE' });
    // 404 means there was no calibration on this view, which is a fine state to
    // arrive at "cleared" from.
    if (!dropped.ok && dropped.status !== 404) throw new Error('Could not clear the old calibration.');
  }, [spec.id, view]);

  const handleFile = useCallback(async (file: File) => {
    const decision = replaceRef.current;
    const marks = placed;
    setReplace(null);
    setBusy(true);
    setError(null);
    try {
      await onUploadPhoto(view, file);
      if (decision === 'clear') await clearViewGeometry(marks);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [placed, onUploadPhoto, view, clearViewGeometry, refresh]);

  const handleFrameClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (locked || busy || tool === 'select' || imageUrl === null) return;
    const point = toActorSpace(e.clientX, e.clientY);
    if (point === null) return;

    if (tool === 'calibrate') {
      if (calibA === null) { setCalibA(point); return; }
      if (calibB === null) { setCalibB(point); return; }
      // A third click restarts rather than silently doing nothing.
      setCalibA(point); setCalibB(null);
      return;
    }
    if (pendingA === null) { setPendingA(point); return; }
    void createMeasurement(pendingA, point);
  }, [locked, busy, tool, imageUrl, toActorSpace, calibA, calibB, pendingA, createMeasurement]);

  const fitView = useCallback(() => { setZoom(1); setPan({ x: 0, y: 0 }); }, []);

  const nudge = useCallback((dx: number, dy: number) => {
    setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
  }, []);

  const chooseView = useCallback((next: ActorView) => {
    resetTool(); setTool('select'); setReplace(null); setView(next); fitView();
    if (next !== 'side') { setBodyView(next); setPlacing(null); }
  }, [resetTool, fitView]);

  const chooseMode = useCallback((next: ActorMode) => {
    // The photo tools do not apply to a drawing, so switching to Simulation
    // puts them down. The SELECTION is untouched on purpose — it is the one
    // thing both renderings share, and carrying it across is the point.
    resetTool(); setTool('select'); setReplace(null); setModeChoice(next);
  }, [resetTool]);

  /* ── Dragging one end of a measurement ── */

  const startDrag = useCallback((e: React.PointerEvent<HTMLElement>, p: Placed, end: 'a' | 'b') => {
    if (locked || busy) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectPom(p.pom.id);
    setDrag({ pomId: p.pom.id, end, at: end === 'a' ? p.a : p.b });
  }, [locked, busy, onSelectPom]);

  const moveDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (drag === null) return;
    const point = toActorSpace(e.clientX, e.clientY);
    if (point === null) return;
    setDrag({ ...drag, at: point });
  }, [drag, toActorSpace]);

  const endDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (drag === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const target = placed.find((p) => p.pom.id === drag.pomId);
    const at = drag.at;
    const end = drag.end;
    setDrag(null);
    if (target === undefined) return;
    const from = end === 'a' ? target.a : target.b;
    // A click that never moved is a selection, not an edit. Writing anyway
    // would put a PATCH and a re-grade behind every click on a marker.
    if (Math.abs(from.x - at.x) < 1e-6 && Math.abs(from.y - at.y) < 1e-6) return;
    void moveAnchor(target, end, at);
  }, [drag, placed, moveAnchor]);

  /** Keyboard equivalent of the drag, so a mark is reachable without a pointer.
   * One press, one write — chatty by design, because the alternative is an
   * uncommitted offset that a person can walk away from mid-edit. */
  const nudgeAnchor = useCallback((e: React.KeyboardEvent, p: Placed, end: 'a' | 'b') => {
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -NUDGE, y: 0 }, ArrowRight: { x: NUDGE, y: 0 },
      ArrowUp: { x: 0, y: -NUDGE }, ArrowDown: { x: 0, y: NUDGE },
    };
    const step = delta[e.key];
    if (step === undefined) return;
    e.preventDefault();
    if (locked || busy) return;
    const from = end === 'a' ? p.a : p.b;
    void moveAnchor(p, end, {
      x: Number(Math.min(1, Math.max(0, from.x + step.x)).toFixed(6)),
      y: Number(Math.min(1, Math.max(0, from.y + step.y)).toFixed(6)),
    });
  }, [locked, busy, moveAnchor]);

  /** A drag in flight when the photo, the view or the lock changes has nothing
   * left to land on. Dropping it is the honest end; keeping it would write a
   * point read from one photograph onto another. */
  useEffect(() => { setDrag(null); }, [view, imageUrl, locked]);

  const valueOf = (pom: SpecificationPom): string =>
    `${toDisplay(pom.values[spec.baseSizeLabel]?.valueCm ?? pom.baseValueCm, unit, 'length')}${unit}`;

  const markerStyle = (p: Point): React.CSSProperties => ({
    left: `${p.x * 100}%`, top: `${p.y * 100}%`,
  });

  /** Where an end is RIGHT NOW — the dragged position while a drag is in
   * flight, the stored one otherwise. One function, so the marker, the line,
   * the girth arc and the label cannot disagree about it mid-gesture. */
  const liveEnd = (p: Placed, end: 'a' | 'b'): Point => (
    drag !== null && drag.pomId === p.pom.id && drag.end === end ? drag.at : (end === 'a' ? p.a : p.b)
  );

  /* Which tabs exist at all. Each optional surface appears only when the thing
     it renders was handed in, so a tab can never lead to an empty frame. */
  const modes: readonly ActorMode[] = [
    'photo',
    ...(standInImageUrl !== undefined ? (['points'] as const) : []),
    ...(bodySimulator !== undefined ? (['body'] as const) : []),
    /* The reference tab draws the body beside the reference, so it needs what
       Body Points needs and appears on the same condition. */
    ...(standInImageUrl !== undefined ? (['reference'] as const) : []),
    'simulation',
  ];

  /* Resolved every render from the specification's live measurements, so a
     value typed in the table and a value shown here are one number. */
  const bound = bindMeasurements(bodyPoms ?? [], spec.baseSizeLabel, localBody);
  /* The small figure on the empty Photo box: this specification's own numbers
     at its base size — the same per-region aggregate the croquis draws — on
     the build chosen for it, or none. `length` is a garment's, not a person's,
     and is left out. */
  const specBodyNumbers = useMemo((): BodyNumbers => {
    const out: BodyNumbers = {};
    for (const [region, body] of Object.entries(bodyByRegion(bodyPoms ?? spec.poms, spec.baseSizeLabel))) {
      const field = REGION_NUMBER[region];
      if (field !== undefined && body !== undefined && body.cm > 0) out[field] = body.cm;
    }
    return out;
  }, [bodyPoms, spec.poms, spec.baseSizeLabel]);
  const specBuild: FigureBuild | null = spec.simulationBodyKind === null ? null : KIND_BUILD[spec.simulationBodyKind] ?? null;
  /* WHAT THE BODY IS DRIVEN BY: every measurement that has a value, from
     wherever it lives. A region carried by several measurements contributes
     their mean — the same number the croquis and the photo already draw. */
  const measured: BodyMeasurements = {};
  for (const def of BODY_MEASUREMENTS) {
    const v = bound[def.id].valueCm;
    if (v !== null) measured[def.id] = v;
  }
  /*
   * ── THE PHOTOGRAPH'S BEFORE-PICTURE, WHEN THE PAGE OPENED WITH NONE ──
   *
   * The editor takes it from the saved specification on load. When that had no
   * girths, it is taken here, the first time a surface that redraws the
   * photograph is open — from the body as it then stands.
   *
   * After that, only measurements held for this SESSION join, at their first
   * value: they have no saved value to be taken from, and a person typed them.
   * A stored measurement never joins later — it is created with the length of
   * a line drawn on the sketch before it is given a body value.
   */
  const redrawsPhoto = mode === 'points' || mode === 'reference' || mode === 'body';
  const photoSnapshot = JSON.stringify(referenceFromMeasurements(measured));
  const sessionSnapshot = JSON.stringify(referenceFromMeasurements(localBody));
  const hasPhotoReference = photoReference !== null;
  useEffect(() => {
    if (onPhotoReference === undefined) return;
    if (!hasPhotoReference) {
      if (redrawsPhoto) onPhotoReference(JSON.parse(photoSnapshot) as WarpReference);
      return;
    }
    onPhotoReference(JSON.parse(sessionSnapshot) as WarpReference);
  }, [redrawsPhoto, hasPhotoReference, photoSnapshot, sessionSnapshot, onPhotoReference]);
  /* Only the vertical summary is read here, for the derived torso reading.
     The canvas runs the same pure function on the same inputs — one rule
     called twice, not two rules. */
  const vertical = bodyFromMeasurements(points, measured, shape).vertical;

  /* A landmark and a custom point are never both selected: the readout and
     the highlight each describe ONE point. */
  const selectLandmark = (id: BodyPointId | null): void => {
    setSelectedPoint(id);
    if (id !== null) setSelectedCustom(null);
  };
  const selectCustom = (id: CustomPointId | null): void => {
    setSelectedCustom(id);
    if (id !== null) setSelectedPoint(null);
  };
  const visibleCustom = customPoints.filter((p) => p.view === bodyView);
  const selectedCustomPoint = visibleCustom.find((p) => p.id === selectedCustom) ?? null;
  /* What the grid readout describes: the selected landmark, or the selected
     custom point — its first marker, where it is PLACED, as a landmark's
     readout is. */
  const readoutTarget: { name: string; at: Point } | null = selectedPoint !== null
    ? { name: landmarkName(selectedPoint, bodyView), at: points[selectedPoint] }
    : selectedCustomPoint === null
      ? null
      : {
        name: selectedCustomPoint.label,
        at: resolve(
          baseFrame(points),
          attachmentFor(selectedCustomPoint, markerSides(selectedCustomPoint.symmetry)[0] ?? 'left'),
        ),
      };
  const formProblem = labelProblem(customForm.label, customPoints, bodyView, null);
  const formValue = customForm.kind === 'none' ? null : readCustomMeasurement(customForm.raw, gridUnit);
  const formValueBad = formValue !== null && formValue.validity !== 'ok' && formValue.validity !== 'empty';
  const canAddCustom = !locked && formProblem === null && !formValueBad;

  const currentValues: Partial<Record<BodyMeasurementId, number | null>> = {};
  for (const def of BODY_MEASUREMENTS) currentValues[def.id] = bound[def.id].valueCm;
  const selectedPreset = bodyType === null ? null : bodyTypePreset(bodyType);
  const customized = selectedPreset === null ? [] : presetDifferences(selectedPreset, currentValues);
  const blockedWrites = selectedPreset === null
    ? []
    : planPreset(selectedPreset, bound, onSetBodyValue !== undefined).filter((w) => w.via === 'blocked');
  const pendingPreset = pendingType === null ? null : bodyTypePreset(pendingType);
  const pendingSaved = pendingPreset === null
    ? []
    : replacesSaved(planPreset(pendingPreset, bound, onSetBodyValue !== undefined));

  /**
   * APPLY A PRESET: its measurements, written the way typing them would write
   * them, and nothing else. Landmarks, custom points, the shape, the frame and
   * the grid are not touched — the engine redraws the body from the new
   * numbers, and everything attached to the body goes with it.
   */
  /**
   * WRITE A PLAN, one measurement at a time, down the path each one already
   * uses: a stored value to its specification measurement, autosaved; a value
   * with no stored home into the session. Shared by a body type and by a
   * reference person's estimates, so neither has a route to the body the other
   * lacks — or that a typed value lacks.
   */
  const writePlan = (plan: readonly PresetWrite[], source: ValueSource): void => {
    const session: BodyMeasurements = {};
    for (const w of plan) {
      if (!differs(w.from, w.to)) continue;
      if (w.via === 'stored') onSetBodyValue?.(w.pomId, w.to, source);
      else if (w.via === 'session') session[w.id] = w.to;
    }
    setLocalBody((c) => ({ ...c, ...session }));
    setTyping(null);
    setInvalid(null);
  };
  const applyPreset = (preset: BodyTypePreset): void => {
    writePlan(planPreset(preset, bound, onSetBodyValue !== undefined), 'preset');
    setBodyType(preset.id);
    setPendingType(null);
  };

  /* ── The reference person, read every render ──
     Proportions from the marks, estimates from the proportions and this body's
     OWN height — the height the Measure panel holds, not a second one — and the
     plan an Apply would write. All derived; none of it is held, so none of it
     can disagree with the marks or the measurements it came from. */
  const refProportions = referenceProportions(refMarks, refAspect ?? 0);
  const refProposals: Proposal[] = refImage === null
    ? []
    : proposeFromReference(refProportions, bound.height.valueCm);
  const refPlan = planReference(refProposals, refChosen, bound, onSetBodyValue !== undefined);
  const refWrites = refPlan.filter((w) => w.via !== 'blocked' && differs(w.from, w.to));
  const refBlocked = refPlan.filter((w) => w.via === 'blocked');
  const refSaved = replacesSaved(refPlan);
  /* The face as the marks place it, until somebody moves it. Derived FROM the
     body marks and never the other way: nothing below reads it. */
  const refFaceShown: FaceRegion | null = refFace
    ?? (refAspect === null ? null : defaultFaceRegion(refMarks.crownY, refMarks.points['neck'], refAspect));

  const applyReference = (): void => {
    /* Proportions read off points marked on a picture: a sketch, by 0131's
       vocabulary — two points placed on a photo, times this body's height. */
    writePlan(refPlan, 'sketch');
    setRefApplied(refPlan);
    setRefPending(false);
  };
  const askApplyReference = (): void => {
    if (refSaved.length > 0) setRefPending(true); else applyReference();
  };
  /** A new picture, or none. Marks placed on one picture mean nothing on
   * another, so they go with it — as does the face, and the note about what
   * the last Apply wrote. The MEASUREMENTS stay: they are the body's now. */
  const setReferenceImage = (next: { url: string; name: string } | null): void => {
    const side = refSide;
    const current = refSlotsRef.current[side];
    /* Whatever was waiting to be written was about the OLD picture. */
    dirtyRefMarks.current[side] = new Set();
    dirtyRefFace.current[side] = false;
    if (next === null) {
      /* The id is KEPT on the emptied slot until the store confirms: the
         store's read of this specification names the old row until the
         DELETE lands, and a slot without the id would be refilled from it. */
      awaitingRow.current[side] = null;
      patchReference(side, { ...EMPTY_REFERENCE, id: current.id, source: current.source });
      setRefUpload((u) => ({ ...u, [side]: { state: 'idle', message: null } }));
      if (current.id !== null) {
        refImageAct.current = 'remove';
        triggerImageNow(
          () => json<MeasurementSpecificationDetail>(
            `/api/measurement-specs/${specId}/references/${side}`, { method: 'DELETE' },
          ),
          onSpecFresh,
        );
      }
    } else {
      awaitingRow.current[side] = { previousId: current.id };
      patchReference(side, { id: null, image: next, aspect: null, marks: DEFAULT_REFERENCE_MARKS, face: null });
    }
    setRefSelected(null);
    setRefPending(false);
    setRefApplied(null);
  };
  /** What the bar reports about the reference: how many marks would be
   * stored, and what the excluded region is called on this side. */
  const refStoredMarks = REFERENCE_MARKS.filter((m) => storedReferenceMark(refMarks, m) !== null).length;
  const refUploadState = refUpload[refSide];
  const refFaceWord = refSide === 'back' ? 'Head region' : 'Face region';
  /* Overwriting a value saved on the specification is asked about first; a
     value held only for the session is not worth a question. */
  const chooseBodyType = (id: BodyTypeId): void => {
    const preset = bodyTypePreset(id);
    if (replacesSaved(planPreset(preset, bound, onSetBodyValue !== undefined)).length > 0) {
      setPendingType(id);
    } else {
      applyPreset(preset);
    }
  };

  /**
   * ONE MEASUREMENT'S FIELD — the Measure panel's, and the Reference panel's.
   *
   * A function rather than JSX inline in one panel so the Reference tab can
   * show the SAME control for the measurements it estimates, rather than a
   * second field for the same number. Two fields for one fact is the drift
   * this workspace refuses elsewhere; here it would be a reference-only
   * measurement set by another name. Only one tab is mounted at a time, so its
   * test ids stay unique on the page.
   */
  const measureField = (def: BodyMeasurementDef): React.ReactElement => {
    const binding = bound[def.id];
    const editable = binding.state !== 'several' && !locked
      && (binding.state !== 'bound' || onSetBodyValue !== undefined);
    const shown = typing !== null && typing.id === def.id
      ? typing.raw
      : showMeasurement(binding.valueCm, gridUnit);
    const bad = invalid !== null && invalid.id === def.id ? invalid.why : null;
    return (
      <label className="bodypt__measure-field" key={def.id} data-testid={`body-measure-${def.id}`}>
        <span className="actorws__field-label">{def.displayName}</span>
        {/* The semantic, on the control rather than in a legend — it is
            what the number MEANS, and a reader should not have to look
            it up somewhere else. */}
        <span
          className="bodypt__kind"
          data-testid={`body-measure-kind-${def.id}`}
          title={KIND_NOTE[def.kind]}
        >
          {KIND_LABEL[def.kind]}
        </span>
        <span className="bodypt__measure-entry">
          <input
            className="actorws__input"
            data-testid={`body-measure-input-${def.id}`}
            inputMode="decimal"
            disabled={!editable}
            aria-label={`${def.displayName}, ${KIND_LABEL[def.kind].toLowerCase()}, in ${gridUnit === 'cm' ? 'centimetres' : 'inches'}`}
            aria-invalid={bad !== null}
            value={shown}
            onChange={(e) => {
              const raw = e.target.value;
              setTyping({ id: def.id, raw });
              const read = readMeasurement(raw, gridUnit, def);
              if (read.validity === 'ok' && read.value !== null) {
                setInvalid(null);
                if (binding.state === 'bound') onSetBodyValue?.(binding.pomId, read.value, 'typed');
                else setLocalBody((c) => ({ ...c, [def.id]: read.value }));
              } else if (read.validity === 'empty' || read.validity === 'ok') {
                setInvalid(null);
              } else {
                /* REFUSED, NOT CLAMPED. A typed 920 where 92 was meant
                   is a plausible keystroke, and quietly storing the
                   bound would put a measurement on a fitting sheet that
                   nobody took. */
                setInvalid({ id: def.id, why: read.validity });
              }
            }}
            /*
             * A REFUSED VALUE STAYS ON SCREEN UNTIL THE NEXT EDIT. This used
             * to clear both the typed text and the refusal on blur, so a
             * person who typed 920, read nothing, and tabbed away saw the
             * field snap back to the stored value with no trace that
             * anything had been refused — a typo silently reverted is better
             * than one silently stored, and worse than one explained. A valid
             * or empty field still clears its draft on blur, as before.
             */
            onBlur={() => {
              if (invalid !== null && invalid.id === def.id) return;
              setTyping(null);
              setInvalid(null);
            }}
          />
          <span className="bodypt__unit" data-testid={`body-measure-unit-${def.id}`}>
            {gridUnit}
          </span>
        </span>
        {bad !== null ? (
          <span className="actorws__warn" data-testid={`body-measure-error-${def.id}`}>
            {VALIDITY_NOTE[bad]}
          </span>
        ) : (
          <span className="bodypt__measure-note" data-testid={`body-measure-note-${def.id}`}>
            {/* Two readings of a girth, each named for what it is: the
                HALF of the loop, and the front width it PROJECTS to
                through the engine's stated section. Neither is
                presented as the circumference, and the width is labelled
                a projection because it is one. */}
            {(() => {
              const v = binding.valueCm;
              const parts: string[] = [];
              if (hasHalfGirth(def) && v !== null) {
                parts.push(`half ${measurementLabel(halfGirthCm(v), gridUnit)}`);
              }
              const front = v === null ? null : projectedFrontWidthCm(def.id, v);
              if (front !== null) parts.push(`front ≈ ${measurementLabel(front, gridUnit)} (projected)`);
              return parts.length === 0 ? null : <span className="bodypt__projection">{parts.join(' · ')}</span>;
            })()}
            <span className={`bodypt__status is-${binding.state}`} title={BINDING_NOTE[binding.state]}>
              <span aria-hidden="true">{BINDING_SHORT[binding.state]}</span>
              <span className="visually-hidden">{BINDING_NOTE[binding.state]}</span>
            </span>
          </span>
        )}
      </label>
    );
  };

  /* One headed group of measurement fields. The heading is the only thing a
     section adds — no card of its own, because each field already is one. */
  const measureSection = (
    id: MeasurementSection, lead?: React.ReactNode,
  ): React.ReactElement => {
    const title = MEASUREMENT_SECTIONS.find((sec) => sec.id === id)?.title ?? id;
    return (
      <div
        className={`bodypt__measure-section is-${id}`}
        role="group"
        aria-label={`${title} measurements`}
        data-testid={`body-measure-section-${id}`}
      >
        <span className="bodypt__measure-heading" aria-hidden="true">{title}</span>
        <div className="bodypt__measure-row">
          {lead}
          {BODY_MEASUREMENTS.filter((def) => BODY_MEASUREMENT_SECTION[def.id] === id).map(measureField)}
        </div>
      </div>
    );
  };

  const canMark = !locked && imageUrl !== null;
  const uncalibrated = calibration === null;

  return (
    <div
      className={`actorws${busy ? ' is-busy' : ''}`}
      data-testid="actor-workspace"
      data-mode={mode}
      data-view={view}
      data-tool={tool}
      /*
       * A CLICK DURING A SAVE IS DROPPED, SO THE SAVE IS VISIBLE.
       *
       * `handleFrameClick` returns early while a write is in flight —
       * otherwise a second mark could be placed against a specification the
       * browser is about to replace. That is correct, and silently ignoring a
       * click is not: the surface says it is busy, so a dropped click looks
       * like a busy control rather than like nothing happening.
       */
      data-busy={busy ? 'true' : 'false'}
    >
      <div className="actorws__bar">
        <div className="actorws__group" role="group" aria-label="Reference">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              className={`actorws__seg${mode === m ? ' is-active' : ''}`}
              aria-pressed={mode === m}
              data-testid={`actor-mode-${m}`}
              onClick={() => chooseMode(m)}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>

        {/*
          ONE SLOT, TWO MEANINGS, NEVER A NEW ROW. The photograph's Front/Side
          everywhere else; on Body Points, the body model's Front/Back — the
          same place on the bar, so adding the back view does not push the body
          down the page.
        */}
        {/* The Reference tab shows the same body, so the same Front/Back
            choice — and the reference follows it: the front reference on
            Front, the back reference on Back. */}
        {mode === 'points' || mode === 'reference' ? (
          <div className="actorws__group" role="group" aria-label="Body view">
            {BODY_VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                className={`actorws__seg${bodyView === v ? ' is-active' : ''}`}
                aria-pressed={bodyView === v}
                data-testid={`body-view-${v}`}
                onClick={() => {
                  setBodyView(v); setPlacing(null); setView(v);
                  /* What was selected, asked or applied belongs to the other side's reference. */
                  setRefSelected(null); setRefPending(false); setRefApplied(null);
                }}
              >
                {VIEW_TITLE[v]}
              </button>
            ))}
          </div>
        ) : (
          <div className="actorws__group" role="group" aria-label="Actor view">
            {(mode === 'simulation' ? FIT_VIEWS : ACTOR_VIEWS).map((v) => (
              <button
                key={v}
                type="button"
                className={`actorws__seg${(mode === 'simulation' ? fittingView : view) === v ? ' is-active' : ''}`}
                aria-pressed={(mode === 'simulation' ? fittingView : view) === v}
                data-testid={`actor-view-${v}`}
                onClick={() => chooseView(v)}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
        )}

        {/* Select · Measure · Calibrate, and the zoom, work on a photograph: with none uploaded they are not
            shown at all, rather than shown and inert (22 Dec). They appear with the first upload. */}
        {mode === 'photo' && imageUrl !== null ? (
          <div className="actorws__group" role="group" aria-label="Actor tool">
            {(['select', 'measure', 'calibrate'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`actorws__seg${tool === t ? ' is-active' : ''}`}
                aria-pressed={tool === t}
                data-testid={`actor-tool-${t}`}
                disabled={locked || (t !== 'select' && imageUrl === null)}
                onClick={() => chooseTool(t)}
              >
                {t === 'select' ? 'Select' : t === 'measure' ? 'Measure' : 'Calibrate'}
              </button>
            ))}
          </div>
        ) : null}

        {/* Not on the Reference tab: nothing there is zoomed — the reference
            and the body are shown at one size so they can be compared — and a
            control that changes a percentage and nothing else is a control
            that lies about what it did. */}
        {mode !== 'reference' && !(mode === 'photo' && imageUrl === null) ? (
          <div className="actorws__group actorws__group--end" role="group" aria-label="Zoom">
            <button
              type="button" className="actorws__seg" data-testid="actor-zoom-out"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100))}
            >
              −
            </button>
            <span className="actorws__zoom" data-testid="actor-zoom-label">{Math.round(zoom * 100)}%</span>
            <button
              type="button" className="actorws__seg" data-testid="actor-zoom-in"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100))}
            >
              +
            </button>
            <button type="button" className="actorws__seg" data-testid="actor-pan-left"
              aria-label="Pan left" onClick={() => nudge(-4, 0)}>←</button>
            <button type="button" className="actorws__seg" data-testid="actor-pan-right"
              aria-label="Pan right" onClick={() => nudge(4, 0)}>→</button>
            <button type="button" className="actorws__seg" data-testid="actor-fit"
              onClick={fitView}>Fit</button>
          </div>
        ) : null}
      </div>
      <p className="actorws__tabline" data-testid="actor-tab-line" data-mode={mode}>{MODE_LINE[mode]}</p>

      {/*
        The MEASURE bar carries the Phase 1 semantics — a mark made here is
        created with its type and region already set, exactly as one drawn on
        the sketch grid is. Nothing about the actor workspace reintroduces
        name inference.
      */}
      {mode === 'photo' && tool === 'measure' ? (
        <div className="actorws__prompt" data-testid="actor-measure-bar">
          <label className="actorws__field">
            <span className="actorws__field-label">Landmark</span>
            <select
              className="actorws__select"
              data-testid="actor-region"
              value={region ?? ''}
              onChange={(e) => {
                const next = e.target.value === '' ? null : e.target.value as BodyRegion;
                setRegion(next);
                setType(proposedTypeFor(next));
              }}
            >
              <option value="">Untagged</option>
              {BODY_REGIONS_HEAD_TO_TOE.map((r) => <option key={r} value={r}>{REGION_LABELS[r]}</option>)}
            </select>
          </label>
          <label className="actorws__field">
            <span className="actorws__field-label">Type</span>
            <select
              className="actorws__select"
              data-testid="actor-type"
              value={type}
              onChange={(e) => setType(e.target.value as MeasurementType)}
            >
              {(Object.keys(MEASUREMENT_TYPE_LABELS) as MeasurementType[]).map((t) => (
                <option key={t} value={t}>{MEASUREMENT_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </label>
          <span className="actorws__hint" data-testid="actor-measure-hint">
            {pendingA === null ? 'Click point A on the actor' : 'Click point B'}
          </span>
          {/*
            SAY WHAT IS MISSING, AT THE MOMENT IT MATTERS. The mark itself is
            fine without a scale — where a shoulder is does not depend on
            knowing how big the actor is — but the centimetres are not, and a
            table of zeros discovered afterwards is a worse way to learn this.
          */}
          {uncalibrated ? (
            <span className="actorws__warn" data-testid="actor-uncalibrated-warning">
              {VIEW_LABEL[view]} has no scale yet — this mark will be saved and will measure 0{unit}.
              Calibrate to give it a real length.
            </span>
          ) : null}
        </div>
      ) : null}

      {mode === 'photo' && tool === 'calibrate' ? (
        <div className="actorws__prompt" data-testid="actor-calibrate-bar">
          {calibA === null || calibB === null ? (
            <span className="actorws__hint" data-testid="actor-calibrate-hint">
              {calibA === null
                ? 'Click the first point of something you know the size of'
                : 'Click the second point'}
            </span>
          ) : (
            <>
              <label className="actorws__field">
                <span className="actorws__field-label">Known distance</span>
                <input
                  className="actorws__input"
                  data-testid="actor-known-cm"
                  inputMode="decimal"
                  value={knownCmText}
                  placeholder="cm"
                  onChange={(e) => setKnownCmText(e.target.value)}
                />
              </label>
              <button
                type="button" className="actorws__seg is-primary"
                data-testid="actor-apply-calibration"
                disabled={busy}
                onClick={() => void applyCalibration()}
              >
                Apply calibration
              </button>
              <button type="button" className="actorws__seg" data-testid="actor-cancel-calibration"
                onClick={resetTool}>Start over</button>
            </>
          )}
        </div>
      ) : null}

      {mode === 'points' ? (
        <div className="actorws__prompt" data-testid="body-point-bar">
          {/* A FIXED WIDTH, whatever it says. "Waist selected" is a fifth the
              length of the prompt it replaces; at 1120px that let the tool
              buttons climb a row the moment a drag selected a landmark, and
              the body moved 38px under the pointer. */}
          <div className="actorws__group" role="group" aria-label="Landmark tool">
            {(['place', 'shape', 'curve', 'measure', 'custom'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`actorws__seg${pointTool === t ? ' is-active' : ''}`}
                aria-pressed={pointTool === t}
                data-testid={`body-point-tool-${t}`}
                onClick={() => { setPointTool(t); setPlacing(null); }}
              >
                {t === 'place' ? 'Place' : t === 'shape' ? 'Shape' : t === 'curve' ? 'Curves'
                  : t === 'measure' ? 'Measure' : 'Custom points'}
              </button>
            ))}
          </div>
          <span className="actorws__hint bodypt__selected-hint" data-testid="body-point-selected">
            {selectedPoint === null
              ? 'Select or drag a landmark — its pair follows.'
              : `${landmarkName(selectedPoint, bodyView)} selected`}
          </span>
          <button
            type="button" className="actorws__seg" data-testid="body-point-reset"
            disabled={locked}
            onClick={() => { editLandmarks(DEFAULT_POSITIONS); setSelectedPoint(null); }}
          >
            Reset landmarks
          </button>
          {/*
            SAY WHICH LEFT. On a front-facing reference the left of the picture
            is the subject's RIGHT, and both conventions are in use in this
            trade. Leaving it to be inferred from a drawing is how two people
            read one screen differently and neither finds out.
          */}
          {/* Its OWN ROW, always: the note's length changes with the view, and
              sharing a row with the tool buttons made the bar gain or lose a
              line on a view switch — the body jumped 32px at 1120px. */}
          <span className="actorws__hint bodypt__readout-line" data-testid="body-point-handedness">
            {bodyView === 'front'
              ? "Left and right are the picture's — the subject's own right is on the left of the frame."
              /* NO LONGER THAN THE FRONT'S NOTE: a longer one wrapped onto a
                 second line at 1120px and moved the body 16px on every switch
                 of view. That landmarks are placed on the front is said on each
                 landmark's own accessible name. */
              : "Left and right are the picture's — from behind, the subject's right is on the right."}
          </span>
          {/*
            AND SAY THAT NOTHING IS STORED. Phase 1 builds the point state; no
            column holds it and no request saves it. A surface that looks
            settled and forgets on reload is the failure this product names
            elsewhere, and a note costs nothing.
          */}
          {/*
            WAS A WARNING, IS NOW A STATE. This said landmarks were not saved
            and that a reload returned them to standard. Both were true and
            neither is any longer. What replaces it reports rather than
            reassures: a person needs to know their placements are safe BEFORE
            they close the tab, and needs to know when they are not.

            NO STATE'S WORDING MAY CONTAIN ANOTHER'S — "Unsaved" holds the word
            "saved", and that once let an assertion pass while a write was
            still in flight. The stored state says "stored" and no other state
            spells it the same way round.
          */}
          <span className="actorws__hint" data-testid="body-point-save">
            {landmarkSave.state === 'saving' ? 'Storing the landmarks…'
              : landmarkSave.state === 'error'
                ? 'The landmarks did not store. They are still on screen — move one to try again.'
                : landmarkSave.state === 'dirty' ? 'Landmarks not yet stored.'
                  : movedLandmarks > 0
                    ? `${String(movedLandmarks)} landmark${movedLandmarks === 1 ? '' : 's'} stored with this specification.`
                    : 'Every landmark is at its standard position.'}
          </span>
        </div>
      ) : null}

      {/*
        ── FIVE REGIONS, AND WHAT EACH ONE REACHES ──

        A slider per region rather than per landmark, because a region is what a
        body actually changes by: nobody grows a left knee. The reading beside
        each says what it will do to the rest of the body, which is the
        relationship this phase adds made visible rather than left implied.
      */}
      {mode === 'points' && pointTool === 'shape' ? (
        <div className="actorws__prompt bodypt__shape" data-testid="body-shape-bar">
          {DEFORM_REGIONS.map((region) => {
            const ratio = shape[region] ?? 1;
            return (
              <label className="bodypt__dial" key={region}>
                <span className="actorws__field-label">{REGION_TITLE[region]}</span>
                <input
                  className="bodypt__slider"
                  data-testid={`body-shape-${region}`}
                  type="range"
                  min={SHAPE_MIN}
                  max={SHAPE_MAX}
                  step={0.01}
                  value={ratio}
                  disabled={locked}
                  onChange={(e) => setShape((c) => ({ ...c, [region]: Number(e.target.value) }))}
                />
                <span className="bodypt__readout" data-testid={`body-shape-value-${region}`}>
                  {Math.round(ratio * 100)}%
                </span>
              </label>
            );
          })}
          <button
            type="button" className="actorws__seg" data-testid="body-shape-reset"
            disabled={locked || !isDeformed(shape)}
            onClick={() => setShape(NO_DEFORMATION)}
          >
            Reset shape
          </button>
          {/* A DEFORMATION IS NOT A MEASUREMENT. These are ratios against this
              figure's own reference, and nothing here knows a centimetre —
              saying so is what keeps the surface from reading as a size chart. */}
          <span className="actorws__hint" data-testid="body-shape-note">
            A percentage of this reference body, not a measurement. Each region
            carries the parts related to it and leaves the rest alone.
          </span>
        </div>
      ) : null}

      {/*
        ── CURVES: THE SHAPE OF AN EDGE, NOT ITS SIZE ──

        One line of guidance and one button. The handles are on the body, where
        the curves are; listing six curve names here as well would be a second
        way to do one thing, on a bar that is already busy.
      */}
      {mode === 'points' && pointTool === 'curve' ? (
        <div className="actorws__prompt bodypt__curves" data-testid="body-curve-bar">
          <span className="actorws__hint bodypt__selected-hint" data-testid="body-curve-selected">
            {/* Short enough for the hint's fixed slot, so choosing a curve
                cannot repack this bar and move the body under the pointer. */}
            {selectedCurve !== null && curvesIn(bodyView).some((c) => c.id === selectedCurve)
              ? `${curveName(selectedCurve, bodyView)} — both sides bend together.`
              : 'Drag a handle on the outline to bend it.'}
          </span>
          <button
            type="button" className="actorws__seg" data-testid="body-curve-reset"
            disabled={locked || !isBent(curveBends)}
            onClick={() => { editCurves(NO_BENDS); }}
          >
            Reset curves
          </button>
          <span className="actorws__hint" data-testid="body-curve-note">
            A curve shapes the outline between two landmarks — drag a handle or
            use the arrow keys. The measurements still set where the body is and
            how wide.
          </span>
          {/*
            WAS A WARNING, IS NOW A STATE. The sentence here used to say curves
            were not saved, which was true and is no longer. What replaces it
            is not a reassurance but a report: a person needs to know their
            shaping is safe BEFORE they close the tab, and needs to know when
            it is not.
          */}
          <span className="actorws__hint" data-testid="body-curve-save">
            {/*
              NO STATE'S WORDING MAY CONTAIN ANOTHER'S. "Unsaved changes" holds
              the word "saved", and a test looking for it passed while a save
              was still pending — which is the same way a person skims a
              status line. The stored state says "stored".
            */}
            {curveSave.state === 'saving' ? 'Storing the shaping…'
              : curveSave.state === 'error'
                ? 'The shaping did not store. It is still on screen — move a handle to try again.'
                : curveSave.state === 'dirty' ? 'Shaping not yet stored.'
                  : isBent(curveBends) ? 'Shaping stored with this specification.'
                    : 'Every edge is at its natural shape.'}
          </span>
        </div>
      ) : null}

      {/*
        ── THE BODY AS NUMBERS ──

        A field per measurement, each saying what KIND of quantity it is,
        because the mistake this panel exists to prevent is reading every one
        of them as a horizontal distance across the picture. A bust is a loop;
        a shoulder width is a span; a stature is a vertical. They are not
        interconvertible and nothing here derives one from another.
      */}
      {mode === 'points' && pointTool === 'measure' ? (
        <div className="actorws__prompt bodypt__measure" data-testid="body-measure-bar">
          {/*
            ── BASIC · UPPER BODY · LOWER BODY ──

            The same three sections as the character measurement form, so a
            fitter finds a number in the same place on both. Presentation
            only: every field keeps its id, its binding and its write path.
          */}
          {/*
            ── BODY TYPE: A STARTING POINT FOR THE FIELDS BESIDE IT ──

            One field among the others rather than a row of its own, so the
            body does not move down the page to make room for it. It writes
            the measurements; the measurements draw the body.
          */}
          {measureSection('basic', (
            <div
              className="bodypt__type"
              data-testid="body-type"
              data-body-type={bodyType ?? ''}
              data-customized={customized.length > 0}
              data-changed={customized.join(',')}
            >
              <span className="actorws__field-label">Body type</span>
              <select
                className="actorws__input"
                data-testid="body-type-select"
                aria-label="Body type — a starting set of measurements"
                value={bodyType ?? ''}
                disabled={locked}
                onChange={(e) => {
                  const id = BODY_TYPE_IDS.find((t) => t === e.target.value);
                  if (id !== undefined) chooseBodyType(id);
                }}
              >
                <option value="" disabled>Choose a starting point</option>
                {BODY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.displayName}</option>)}
              </select>
              <span className="bodypt__measure-note" data-testid="body-type-status">
                {selectedPreset === null
                  ? 'Starting measurements, not a description of anyone’s body. Every field stays editable.'
                  : customized.length === 0
                    ? `${selectedPreset.displayName} starting measurements. ${selectedPreset.description}`
                    : `${selectedPreset.displayName} · Customized (${String(customized.length)} changed)`}
              </span>
              {selectedPreset !== null ? (
                <button
                  type="button"
                  className="actorws__seg"
                  data-testid="body-type-reset"
                  disabled={locked || customized.length === 0}
                  onClick={() => chooseBodyType(selectedPreset.id)}
                >
                  Reset to {selectedPreset.displayName}
                </button>
              ) : null}
              {blockedWrites.length > 0 ? (
                <span className="actorws__warn" data-testid="body-type-blocked">
                  {blockedWrites.map((w) => w.displayName).join(', ')}{' '}
                  {blockedWrites.some((w) => w.why === 'several')
                    ? 'could not be set here — several measurements carry it; set them in the table.'
                    : 'could not be set — this specification is read-only.'}
                </span>
              ) : null}
            </div>
          ))}
          {pendingPreset !== null ? (
            <div className="bodypt__type-confirm" data-testid="body-type-confirm">
              <span className="actorws__warn">
                {pendingPreset.displayName} replaces{' '}
                {pendingSaved.length === 1 ? 'a measurement' : `${String(pendingSaved.length)} measurements`}{' '}
                saved on this specification:{' '}
                {pendingSaved
                  .map((w) => `${w.displayName} ${measurementLabel(w.from, gridUnit)} → ${measurementLabel(w.to, gridUnit)}`)
                  .join(', ')}.
              </span>
              <button
                type="button" className="actorws__seg" data-testid="body-type-apply"
                onClick={() => applyPreset(pendingPreset)}
              >
                Apply {pendingPreset.displayName}
              </button>
              <button
                type="button" className="actorws__seg" data-testid="body-type-cancel"
                onClick={() => setPendingType(null)}
              >
                Cancel
              </button>
            </div>
          ) : null}
          {measureSection('upper')}
          {measureSection('lower')}
          <span className="actorws__hint" data-testid="body-measure-note">
            A circumference goes round the body. The front width beside it is a
            projection through an elliptical cross-section — not a measurement,
            and never the circumference itself.
          </span>
          {/* DERIVED, and said to be. With the feet on the floor, the torso is
              whatever the stature leaves once the legs are placed — so it is a
              reading, not a field, and two bodies of one height can be seen to
              differ in it. */}
          <span className="actorws__hint" data-testid="body-measure-torso">
            Torso length {measurementLabel(vertical.torsoCm, gridUnit)} — derived from
            height and leg length.
          </span>
          {vertical.constrained ? (
            <span className="actorws__warn" data-testid="body-measure-constrained">
              Leg length is longer than this height allows — the torso is held at
              its shortest.
            </span>
          ) : null}
        </div>
      ) : null}

      {/*
        ── THE PERSON'S OWN POINTS ──

        Created in ONE gesture — name it, choose how it mirrors and what it
        measures, then click the body — so there is never a point on screen
        with no name, or a name waiting for a point that was never placed.
        Everything after that happens in the list: rename, re-mirror,
        re-measure, delete. Moving is done on the body, by dragging.
      */}
      {mode === 'points' && pointTool === 'custom' ? (
        <div className="actorws__prompt bodypt__custom" data-testid="custom-point-bar">
          <div className="bodypt__custom-form">
            <label className="actorws__field">
              <span className="actorws__field-label">Name</span>
              <input
                className="actorws__input"
                data-testid="custom-point-name"
                placeholder="e.g. Pocket opening"
                value={customForm.label}
                disabled={locked || placing !== null}
                aria-invalid={customForm.label !== '' && formProblem !== null}
                onChange={(e) => setCustomForm((f) => ({ ...f, label: e.target.value }))}
              />
            </label>
            <label className="actorws__field">
              <span className="actorws__field-label">Symmetry</span>
              <select
                className="actorws__input"
                data-testid="custom-point-symmetry"
                value={customForm.symmetry}
                disabled={locked || placing !== null}
                onChange={(e) => {
                  const next = CUSTOM_SYMMETRIES.find((s) => s === e.target.value);
                  if (next !== undefined) setCustomForm((f) => ({ ...f, symmetry: next }));
                }}
              >
                {CUSTOM_SYMMETRIES.map((s) => <option key={s} value={s}>{SYMMETRY_LABEL[s]}</option>)}
              </select>
            </label>
            <label className="actorws__field">
              <span className="actorws__field-label">Measurement</span>
              <select
                className="actorws__input"
                data-testid="custom-point-kind"
                value={customForm.kind}
                disabled={locked || placing !== null}
                onChange={(e) => {
                  const kind = MEASUREMENT_KINDS.find((k) => k === e.target.value);
                  setCustomForm((f) => ({ ...f, kind: kind ?? 'none' }));
                }}
              >
                <option value="none">None — a point only</option>
                {MEASUREMENT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="actorws__field">
              <span className="actorws__field-label">Value</span>
              <span className="bodypt__measure-entry">
                <input
                  className="actorws__input"
                  data-testid="custom-point-value"
                  inputMode="decimal"
                  value={customForm.raw}
                  disabled={locked || placing !== null || customForm.kind === 'none'}
                  aria-invalid={formValueBad}
                  aria-label={`Value, in ${gridUnit === 'cm' ? 'centimetres' : 'inches'}`}
                  onChange={(e) => setCustomForm((f) => ({ ...f, raw: e.target.value }))}
                />
                <span className="bodypt__unit">{gridUnit}</span>
              </span>
            </label>
            {placing === null ? (
              <button
                type="button"
                className="actorws__seg"
                data-testid="custom-point-add"
                disabled={!canAddCustom}
                onClick={() => {
                  setPlacing({
                    label: normaliseLabel(customForm.label),
                    view: bodyView,
                    symmetry: customForm.symmetry,
                    measurement: customForm.kind === 'none'
                      ? null
                      : { kind: customForm.kind, valueCm: formValue?.value ?? null },
                  });
                  selectLandmark(null);
                }}
              >
                Add custom point
              </button>
            ) : (
              <>
                <span className="actorws__hint" data-testid="custom-point-placing">
                  Click the body where “{placing.label}” goes.
                </span>
                <button
                  type="button" className="actorws__seg" data-testid="custom-point-cancel"
                  onClick={() => setPlacing(null)}
                >
                  Cancel
                </button>
              </>
            )}
          </div>
          {customForm.label !== '' && formProblem !== null ? (
            <span className="actorws__warn" data-testid="custom-point-name-error">
              {LABEL_NOTE[formProblem]}
            </span>
          ) : null}
          {formValue !== null && formValue.validity !== 'ok' && formValue.validity !== 'empty' ? (
            <span className="actorws__warn" data-testid="custom-point-value-error">
              {VALIDITY_NOTE[formValue.validity]}
            </span>
          ) : null}
          <span className="actorws__hint" data-testid="custom-point-measure-note">
            A custom point&apos;s measurement is recorded with it and does not reshape the
            body — only the measurements under Measure do.
          </span>
          {/*
            WAS A WARNING, IS NOW A STATE. This said custom points were not
            saved and that the specification had nowhere to put them. Both were
            true and neither is any longer. What replaces it is not a
            reassurance but a report: a person needs to know their points are
            safe BEFORE they close the tab, and needs to know when they are not.

            NO STATE'S WORDING MAY CONTAIN ANOTHER'S — "Unsaved changes" holds
            the word "saved", and a test looking for it once passed while a
            save was still in flight, which is also how a person skims a status
            line. The stored state says "stored" and no other state spells that
            word the same way round.
          */}
          <span className="actorws__hint" data-testid="custom-point-save">
            {pointSave.state === 'saving' ? 'Storing the points…'
              : pointSave.state === 'error'
                ? 'The points did not store. They are still on screen — move one to try again.'
                : pointSave.state === 'dirty' ? 'Points not yet stored.'
                  : visibleCustom.length > 0 ? 'Points stored with this specification.'
                    : customPoints.length > 0
                      /* THE LIST BELOW IS ONE VIEW'S; THIS BAR IS THE WHOLE
                         SPECIFICATION'S. Deleting the last point on the Front
                         used to leave "Points stored" over an empty list,
                         which is true of the specification and reads as a
                         deletion that did not take. Say which. */
                      ? 'Points stored with this specification — none on this view.'
                      : 'No points on this body yet.'}
          </span>
          {/*
            A POINT THAT WAS STORED AND CANNOT BE READ BACK IS NOT AN ABSENCE.
            The reader refuses a malformed point rather than repairing it — a
            coordinate moved to 0 is a point in the corner of the frame, and
            nobody can tell that from one somebody put there. So the count is
            said rather than swallowed, and the rows are left where they are.
          */}
          {unreadablePoints > 0 ? (
            <span className="actorws__warn" data-testid="custom-point-unreadable">
              {unreadablePoints === 1
                ? 'One stored point could not be read back and is not on screen. It has not been removed.'
                : `${String(unreadablePoints)} stored points could not be read back and are not on screen. They have not been removed.`}
            </span>
          ) : null}
          <ul className="bodypt__custom-list" data-testid="custom-point-list">
            {visibleCustom.map((p) => {
              const nameProblem = renaming !== null && renaming.id === p.id
                ? labelProblem(renaming.raw, customPoints, p.view, p.id)
                : null;
              const valueBad = customInvalid !== null && customInvalid.id === p.id ? customInvalid.why : null;
              const m = p.measurement;
              return (
                /* KEYED ON THE MINTED ID, never on the name being typed into
                   it — a name-derived key unmounts the row on every keystroke. */
                <li
                  key={p.id}
                  className={`bodypt__custom-row${p.id === selectedCustom ? ' is-selected' : ''}`}
                  data-testid={`custom-point-row-${p.id}`}
                >
                  <label className="actorws__field">
                    <span className="actorws__field-label">Name</span>
                    <input
                      className="actorws__input"
                      data-testid={`custom-point-label-${p.id}`}
                      value={renaming !== null && renaming.id === p.id ? renaming.raw : p.label}
                      disabled={locked}
                      aria-invalid={nameProblem !== null}
                      onFocus={() => selectCustom(p.id)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setRenaming({ id: p.id, raw });
                        const renamed = renameCustomPoint(customPoints, p.id, raw);
                        if (renamed.problem === null) editCustomPoints(renamed.points);
                      }}
                      onBlur={() => setRenaming(null)}
                    />
                  </label>
                  <label className="actorws__field">
                    <span className="actorws__field-label">Symmetry</span>
                    <select
                      className="actorws__input"
                      data-testid={`custom-point-symmetry-${p.id}`}
                      value={p.symmetry}
                      disabled={locked}
                      onChange={(e) => {
                        const next = CUSTOM_SYMMETRIES.find((s) => s === e.target.value);
                        if (next === undefined) return;
                        const placed = baseFrame(points);
                        editCustomPoints((cs) => cs.map((q) => (q.id === p.id ? withSymmetry(q, placed, next) : q)));
                      }}
                    >
                      {CUSTOM_SYMMETRIES.map((s) => <option key={s} value={s}>{SYMMETRY_LABEL[s]}</option>)}
                    </select>
                  </label>
                  <label className="actorws__field">
                    <span className="actorws__field-label">Measurement</span>
                    <select
                      className="actorws__input"
                      data-testid={`custom-point-kind-${p.id}`}
                      value={m === null ? 'none' : m.kind}
                      disabled={locked}
                      onChange={(e) => {
                        const kind = MEASUREMENT_KINDS.find((k) => k === e.target.value);
                        editCustomPoints((cs) => setCustomMeasurement(
                          cs, p.id, kind === undefined ? null : { kind, valueCm: m?.valueCm ?? null },
                        ));
                      }}
                    >
                      <option value="none">None — a point only</option>
                      {MEASUREMENT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </select>
                  </label>
                  <label className="actorws__field">
                    <span className="actorws__field-label">Value</span>
                    <span className="bodypt__measure-entry">
                      <input
                        className="actorws__input"
                        data-testid={`custom-point-value-${p.id}`}
                        inputMode="decimal"
                        disabled={locked || m === null}
                        aria-invalid={valueBad !== null}
                        aria-label={`${p.label} value, in ${gridUnit === 'cm' ? 'centimetres' : 'inches'}`}
                        value={customTyping !== null && customTyping.id === p.id
                          ? customTyping.raw
                          : showMeasurement(m?.valueCm ?? null, gridUnit)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setCustomTyping({ id: p.id, raw });
                          if (m === null) return;
                          const read = readCustomMeasurement(raw, gridUnit);
                          if (read.validity === 'ok' || read.validity === 'empty') {
                            setCustomInvalid(null);
                            editCustomPoints((cs) => setCustomMeasurement(cs, p.id, { kind: m.kind, valueCm: read.value }));
                          } else {
                            setCustomInvalid({ id: p.id, why: read.validity });
                          }
                        }}
                        onBlur={() => { setCustomTyping(null); setCustomInvalid(null); }}
                      />
                      <span className="bodypt__unit">{gridUnit}</span>
                    </span>
                  </label>
                  <span className="bodypt__measure-note" data-testid={`custom-point-where-${p.id}`}>
                    {SECTION_LABEL[sectionOf(p.attachment)]} · {describeAttachment(p.attachment)}
                  </span>
                  <button
                    type="button"
                    className="actorws__seg"
                    data-testid={`custom-point-delete-${p.id}`}
                    aria-label={`Delete ${p.label}`}
                    disabled={locked}
                    onClick={() => {
                      editCustomPoints((cs) => deleteCustomPoint(cs, p.id));
                      if (selectedCustom === p.id) setSelectedCustom(null);
                    }}
                  >
                    Delete
                  </button>
                  {nameProblem !== null ? (
                    <span className="actorws__warn" data-testid={`custom-point-label-error-${p.id}`}>
                      {LABEL_NOTE[nameProblem]}
                    </span>
                  ) : null}
                  {valueBad !== null ? (
                    <span className="actorws__warn" data-testid={`custom-point-value-error-${p.id}`}>
                      {VALIDITY_NOTE[valueBad]}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {/*
        ── A REFERENCE PERSON (PHASE 9) ──

        Choosing the picture, saying what it is, and the two tools. What the
        page does NOT do is said on the bar itself, beside the controls — it is
        the thing most likely to be assumed otherwise.
      */}
      {mode === 'reference' ? (
        <div className="actorws__prompt bodyref__bar" data-testid="reference-bar">
          <input
            ref={refFileRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="reference-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file === undefined) return;
              const side = refSide;
              setReferenceImage({ url: URL.createObjectURL(file), name: file.name });
              storeReferenceImage(side, file);
            }}
          />
          <button
            type="button" className="actorws__seg" data-testid="reference-upload"
            onClick={() => refFileRef.current?.click()}
          >
            {refImage === null ? 'Choose a reference image' : 'Replace reference'}
          </button>
          {refImage !== null ? (
            <button
              type="button" className="actorws__seg" data-testid="reference-clear"
              onClick={() => setReferenceImage(null)}
            >
              Remove reference
            </button>
          ) : null}
          <label className="actorws__field">
            <span className="actorws__field-label">This image is</span>
            <select
              className="actorws__select"
              data-testid="reference-source"
              value={refSource}
              onChange={(e) => {
                const next = REFERENCE_SOURCES.find((s) => s === e.target.value);
                if (next !== undefined) setRefSource(next);
              }}
            >
              {REFERENCE_SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </select>
          </label>
          <div className="actorws__group" role="group" aria-label="Reference tool">
            {(['mark', 'face'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`actorws__seg${refTool === t ? ' is-active' : ''}`}
                aria-pressed={refTool === t}
                data-testid={`reference-tool-${t}`}
                disabled={refImage === null}
                onClick={() => setRefTool(t)}
              >
                {t === 'mark' ? 'Mark body' : refSide === 'back' ? 'Head region' : 'Face region'}
              </button>
            ))}
          </div>
          <button
            type="button" className="actorws__seg" data-testid="reference-reset-marks"
            disabled={refImage === null || refStoredMarks === 0}
            onClick={() => { setRefMarks(DEFAULT_REFERENCE_MARKS); setRefSelected(null); }}
          >
            Reset marks
          </button>
          <button
            type="button" className="actorws__seg" data-testid="reference-reset-face"
            disabled={refImage === null || refFace === null}
            onClick={() => { setRefFace(null); }}
          >
            Reset {refSide === 'back' ? 'head' : 'face'}
          </button>
          <span className="actorws__hint bodypt__readout-line" data-testid="reference-honesty">
            Nothing on this page analyses the image. You move each mark onto the reference, and
            proportions are read only from marks you have moved.
          </span>
          {/*
            WAS A WARNING, IS NOW THREE STATES. This said the reference, its
            marks and its face region were not saved and that a reload cleared
            them. All true, none any longer. What replaces it reports rather
            than reassures — one line per kind of work, because the picture,
            the marks and the face are stored separately and can fail
            separately, and a person needs to know WHICH is safe before they
            close the tab.

            NO STATE'S WORDING MAY CONTAIN ANOTHER'S: the stored state says
            "stored with this specification" and no other state spells it so.
          */}
          {refImage !== null || refImageSave.state === 'error' ? (
            <span className="actorws__hint" data-testid="reference-image-save">
              {refUploadState.state === 'storing' ? 'Storing the reference picture…'
                : refUploadState.state === 'error'
                  ? `The reference picture did not store${refUploadState.message === null ? '' : ` — ${refUploadState.message}`}. `
                    + 'It is still on screen — choose it again to try again.'
                  : refImageSave.state === 'error'
                    ? (refImageAct.current === 'remove'
                      ? 'The reference picture could not be removed — it is still kept. Reload to see it.'
                      : 'The picture’s label did not store. Choose the label again to try again.')
                    : refId !== null ? 'Reference picture stored with this specification.'
                      : 'Reference picture not yet stored.'}
            </span>
          ) : null}
          {refImage !== null ? (
            <span className="actorws__hint" data-testid="reference-mark-save">
              {refId === null && (refStoredMarks > 0 || refMarkSave.state === 'dirty')
                ? 'Marks wait for the picture.'
                : refMarkSave.state === 'saving' ? 'Storing the marks…'
                  : refMarkSave.state === 'error'
                    ? 'The marks did not store. They are still on screen — move one to try again.'
                    : refMarkSave.state === 'dirty' ? 'Marks not yet stored.'
                      : refStoredMarks > 0
                        ? `${String(refStoredMarks)} mark${refStoredMarks === 1 ? '' : 's'} stored with this specification.`
                        : 'Every mark is at its starting place.'}
            </span>
          ) : null}
          {refImage !== null ? (
            <span className="actorws__hint" data-testid="reference-face-save">
              {refId === null && refFace !== null ? `${refFaceWord} waits for the picture.`
                : refFaceSave.state === 'saving' ? `Storing the ${refFaceWord.toLowerCase()}…`
                  : refFaceSave.state === 'error'
                    ? `The ${refFaceWord.toLowerCase()} did not store. It is still on screen — move it to try again.`
                    : refFaceSave.state === 'dirty' ? `${refFaceWord} not yet stored.`
                      : refFace !== null ? `${refFaceWord} stored with this specification.`
                        : `${refFaceWord} follows the marks.`}
            </span>
          ) : null}
        </div>
      ) : null}

      {/*
        ── THE RULER THE BODY IS MEASURED AGAINST ──

        What the PICTURE measures, not what the person in it does. Every grid
        line is placed from these two numbers, so changing one changes the grid
        and changing the window does not.
      */}
      {mode === 'points' ? (
        <div className="actorws__prompt bodypt__grid-bar" data-testid="body-grid-bar">
          <label className="actorws__field actorws__field--row">
            <input
              type="checkbox"
              data-testid="body-grid-toggle"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
            />
            <span className="actorws__field-label">Measurement grid</span>
          </label>

          <label className="actorws__field">
            <span className="actorws__field-label">Frame width</span>
            <input
              className="actorws__input"
              data-testid="body-grid-width"
              inputMode="decimal"
              value={String(frameDisplay(frame.widthCm, gridUnit))}
              onChange={(e) => {
                const cm = frameFromInput(e.target.value, gridUnit);
                if (cm !== null) setFrame((f) => ({ ...f, widthCm: cm }));
              }}
            />
          </label>
          <label className="actorws__field">
            <span className="actorws__field-label">Frame height</span>
            <input
              className="actorws__input"
              data-testid="body-grid-height"
              inputMode="decimal"
              value={String(frameDisplay(frame.heightCm, gridUnit))}
              onChange={(e) => {
                const cm = frameFromInput(e.target.value, gridUnit);
                if (cm !== null) setFrame((f) => ({ ...f, heightCm: cm }));
              }}
            />
          </label>

          <div className="actorws__group" role="group" aria-label="Grid unit">
            {(['in', 'cm'] as const).map((u) => (
              <button
                key={u}
                type="button"
                className={`actorws__seg${gridUnit === u ? ' is-active' : ''}`}
                aria-pressed={gridUnit === u}
                data-testid={`body-grid-unit-${u}`}
                onClick={() => setGridUnit(u)}
              >
                {u === 'in' ? 'Inches' : 'Centimetres'}
              </button>
            ))}
          </div>

          {/*
            THE POINT-TO-GRID READING, for the landmark in hand. This is the
            conversion made visible: the same normalised pair the model holds,
            read off the ruler the grid draws.
          */}
          {/*
            ITS OWN ROW, ALWAYS. Its text changes length when a point is
            selected; sharing a row, it wrapped onto a second line on the
            selecting pointer-down and pushed the body 32px down the page
            MID-DRAG, so every drag landed short by that much.
          */}
          <span className="actorws__hint bodypt__readout-line" data-testid="body-grid-readout">
            {readoutTarget === null
              ? 'Select a landmark to read its position off the grid.'
              : (() => {
                const real = toReal(frame, readoutTarget.at, centreLineX(points));
                const out = (cm: number): string => (gridUnit === 'cm'
                  ? `${(Math.round(cm * 10) / 10).toFixed(1)}cm`
                  : `${(Math.round(cmToIn(cm) * 10) / 10).toFixed(1)}in`);
                const side = real.offsetCm < 0 ? 'left of centre'
                  : real.offsetCm > 0 ? 'right of centre' : 'on the centre line';
                return `${readoutTarget.name}: `
                  + `${out(Math.abs(real.offsetCm))} ${side}, `
                  + `${out(real.heightCm)} up from the bottom of the frame.`;
              })()}
          </span>
        </div>
      ) : null}

      <div className="actorws__stage" data-testid="actor-stage">
        {mode === 'points' && standInImageUrl !== undefined ? (
          /* The SAME frame construction as the photo surface — one relative
             box carrying one transform, with the image and every marker inside
             it — so zoom and pan cannot separate a landmark from the body. */
          <BodyPointCanvas
            /* The FRONT reference in both body views: the back hides it and
               keeps only its size, so the two views share one frame — and
               lays the actor's back photograph, when there is one, over it. */
            imageUrl={spec.frontImageUrl ?? standInImageUrl}
            isPhotograph={spec.frontImageUrl !== null}
            {...(standIn === undefined ? {} : { standIn })}
            backImageUrl={spec.backImageUrl}
            viewLabel={VIEW_TITLE[bodyView]}
            positions={points}
            onChange={editLandmarks}
            selectedId={selectedPoint}
            onSelect={selectLandmark}
            readOnly={locked}
            zoom={zoom}
            pan={pan}
            tool={pointTool}
            amounts={shape}
            onAmounts={setShape}
            frame={frame}
            gridUnit={gridUnit}
            showGrid={showGrid}
            measured={measured}
            photoReference={photoReference}
            view={bodyView}
            customPoints={customPoints}
            onCustomPoints={editCustomPoints}
            selectedCustomId={selectedCustom}
            onSelectCustom={selectCustom}
            placing={placing}
            onPlaced={(id) => {
              setPlacing(null);
              selectCustom(id);
              setCustomForm(EMPTY_FORM);
            }}
            curveBends={curveBends}
            onCurveBends={editCurves}
            selectedCurve={selectedCurve}
            onSelectCurve={setSelectedCurve}
          />
        ) : mode === 'reference' && standInImageUrl !== undefined ? (
          /*
           * ── THE REFERENCE AND THE BODY, SIDE BY SIDE — NEVER ONE ON THE OTHER ──
           *
           * The body column is the SAME canvas Body Points draws, given the
           * same landmarks, measurements, shape, view and custom points — and
           * the same picture underneath it, the actor's photograph or the
           * stand-in. Never the reference: drawing the body over a reference
           * person would read as that person's body, which is the one thing
           * this tab must not say. Read-only here; the body is edited through
           * its measurements, in the panel below or under Body Points.
           */
          <div
            className="bodyref"
            data-testid="reference-workspace"
            data-loaded={refImage !== null}
            data-aspect={refAspect ?? ''}
            data-reference-id={refId ?? ''}
          >
            <section className="bodyref__col" aria-label="Reference">
              <h4 className="bodyref__eyebrow" data-testid="reference-side" data-side={refSide}>
                {VIEW_TITLE[refSide]} reference · {SOURCE_LABEL[refSource]}
              </h4>
              {refImage === null ? (
                <div className="actorws__empty" data-testid="reference-empty">
                  <strong>No {VIEW_TITLE[refSide].toLowerCase()} reference image</strong>
                  <p>
                    Choose a picture of a person whose proportions you want to start from. It
                    stays in this browser, beside the body — it is never drawn into it.
                  </p>
                  <button
                    type="button" className="actorws__seg is-primary"
                    data-testid="reference-empty-choose"
                    onClick={() => refFileRef.current?.click()}
                  >
                    Choose a reference image
                  </button>
                </div>
              ) : (
                <ReferencePersonCanvas
                  /* One canvas per side: switching remounts it, so nothing
                     placed on one picture is carried onto the other. */
                  key={refSide}
                  imageUrl={refImage.url}
                  alt={`${SOURCE_LABEL[refSource]} — used for proportions, not the body model`}
                  marks={refMarks}
                  onMarks={setRefMarks}
                  face={refFaceShown}
                  onFace={setRefFace}
                  tool={refTool}
                  selected={refSelected}
                  onSelect={setRefSelected}
                  readOnly={false}
                  onAspect={setRefAspect}
                  faceLabel={refSide === 'back' ? 'Head' : 'Face'}
                  onImageError={() => { refreshReferenceImage(refSide); }}
                />
              )}
              <p className="bodyref__caption" data-testid="reference-caption">
                {refSource === 'ai-image'
                  ? 'You said this is an AI-generated image — that is your label for it, and nothing here analyses it. '
                  : ''}
                Not the actor and not the body: a picture to read proportions from. The dashed oval
                is the {refSide === 'back' ? 'back of the head' : 'face'}, which no measurement uses.
              </p>
            </section>
            <section className="bodyref__col" aria-label="Digital body">
              <h4 className="bodyref__eyebrow">Digital body · drawn from the measurements</h4>
              <BodyPointCanvas
                imageUrl={spec.frontImageUrl ?? standInImageUrl}
                isPhotograph={spec.frontImageUrl !== null}
                {...(standIn === undefined ? {} : { standIn })}
                backImageUrl={spec.backImageUrl}
                viewLabel={VIEW_TITLE[bodyView]}
                positions={points}
                onChange={editLandmarks}
                selectedId={null}
                onSelect={() => {}}
                readOnly
                zoom={1}
                pan={{ x: 0, y: 0 }}
                tool="place"
                amounts={shape}
                onAmounts={setShape}
                frame={frame}
                gridUnit={gridUnit}
                showGrid={showGrid}
                measured={measured}
                photoReference={photoReference}
                view={bodyView}
                customPoints={customPoints}
                onCustomPoints={editCustomPoints}
                selectedCustomId={null}
                onSelectCustom={() => {}}
                placing={null}
                onPlaced={() => {}}
                curveBends={curveBends}
              />
              <p className="bodyref__caption" data-testid="reference-body-caption">
                The body you are editing. The reference reaches it only through measurements you
                apply below.
              </p>
            </section>
          </div>
        ) : mode === 'body' && bodySimulator !== undefined ? (
          /* No zoom transform here: this surface owns a canvas that redraws at
             its own displayed resolution, and scaling it afterwards would blur
             exactly the edges somebody is looking at to judge a fit. */
          <div className="actorws__frame actorws__frame--body" data-testid="actor-body-frame">
            {bodySimulator(imageUrl, view)}
          </div>
        ) : mode === 'simulation' ? (
          /*
           * ── THE TRANSFORM GOES ON WHAT YOU LOOK AT, NOT ON THE CONTROLS ──
           *
           * The first version scaled this whole element, which contains the
           * croquis AND the panel's own Men/Women/Kids and size buttons. At
           * 150% the panel outgrew the stage and those buttons were clipped
           * out of reach: visible, enabled, and impossible to click, because
           * the scrolling stage covered them. Found by driving it, not by
           * reading it.
           *
           * So the zoom is handed down as custom properties and the panel's
           * stylesheet applies it to `.bodysim__stage-content` — still ONE
           * transform on ONE common ancestor of the figure and its callouts,
           * which is what keeps a leader line attached to the edge it points
           * at. The controls stay where the person's hand is.
           */
          <div
            className="actorws__frame actorws__frame--sim"
            data-testid="actor-simulation-frame"
            style={{
              '--actor-zoom': zoom,
              '--actor-pan-x': `${pan.x}%`,
              '--actor-pan-y': `${pan.y}%`,
            } as React.CSSProperties}
          >
            {simulation(fittingView)}
          </div>
        ) : imageUrl === null ? (
          /*
           * ── NO PHOTOGRAPH YET: THE STAND-IN IS THE SUBJECT (22 Dec) ──
           *
           * This used to be a sentence, a button and a 60px figure in a box
           * built for a full-length photograph. Now the box holds a body: the
           * stand-in photograph these measurements stand on — the same figure
           * Live Body projects — with a tape at every measured girth, labelled
           * a stand-in and not this person. The upload stays the primary
           * action beside it: this is a screen for measuring an ACTOR, and the
           * stand-in is what it shows until there is one. With no woman's or
           * man's body chosen, nothing is guessed: the choice is the first
           * action, and the upload the second.
           */
          <div className="actorws__empty actorws__empty--hero" data-testid="actor-empty"
            data-body={standInFigure === null ? (specBuild === 'child' ? 'child' : 'none') : 'stand-in'}>
            <div className="actorws__empty-body" data-testid="actor-empty-body">
              {standInFigure !== null ? (
                <StandInPhoto kind={standInFigure.figure.kind} numbers={specBodyNumbers} unit={unit}
                  view={view as ActorView} pick={standInFigure} />
              ) : (
                <BodyMini numbers={specBodyNumbers} storedBuild={specBuild} gender={null} unit={unit} />
              )}
            </div>
            <div className="actorws__empty-side">
              <strong>No {VIEW_LABEL[view]?.toLowerCase()} photo yet — upload one to mark measurements on it.</strong>
              {standInFigure !== null ? (
                <p className="actorws__empty-say">Until then these measurements stand on a stand-in, who is not the actor.</p>
              ) : specBuild === null && onChooseBodyKind !== undefined && !locked ? (
                <>
                  <p className="actorws__empty-say">Or see them on a stand-in first. No body is guessed — choose one:</p>
                  <div className="actorws__empty-kinds" role="group" aria-label="Stand-in to show" data-testid="actor-empty-kinds">
                    {(['woman', 'man'] as const).map((k) => (
                      <button key={k} type="button" className="actorws__choice" data-testid={`actor-empty-kind-${k}`}
                        onClick={() => onChooseBodyKind(k)}>
                        Show a {k}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <button
                type="button" className="actorws__seg is-primary actorws__empty-upload"
                data-testid="actor-empty-upload"
                disabled={locked || uploadBusy !== null || busy}
                onClick={() => { replaceRef.current = 'keep'; fileRef.current?.click(); }}
              >
                {uploadBusy === view ? 'Uploading…' : `Upload ${VIEW_LABEL[view]?.toLowerCase()} photo`}
              </button>
              <p className="actorws__empty-alt">
                The body these measurements describe — open{' '}
                <button type="button" className="actorws__link" data-testid="actor-empty-open-fitting" onClick={() => chooseMode('simulation')}>
                  Fitting
                </button>
                {' '}to work on it.
              </p>
            </div>
          </div>
        ) : (
          <div
            className={`actorws__frame${tool !== 'select' ? ' is-marking' : ''}${drag !== null ? ' is-dragging' : ''}`}
            data-testid="actor-frame"
            ref={frameRef}
            style={{
              // ONE transform, on the ancestor of both the image and every
              // marker — which is what makes zoom and pan structurally unable
              // to separate them.
              transform: `scale(${zoom}) translate(${pan.x}%, ${pan.y}%)`,
            }}
            onClick={handleFrameClick}
          >
            <img
              className="actorws__image"
              data-testid="actor-image"
              src={imageUrl}
              alt={`Actor reference, ${VIEW_LABEL[view]?.toLowerCase()} view`}
              draggable={false}
            />

            <svg
              className="actorws__lines"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {placed.map((p) => {
                const a = liveEnd(p, 'a');
                const b = liveEnd(p, 'b');
                const isSelected = p.pom.id === selectedPomId;
                const cls = `actorws__line${isSelected ? ' is-selected' : ''}`;
                if (p.pom.measurementType === 'circumference') {
                  const arcs = girthArcs(a, b);
                  if (arcs === null) return null;
                  return (
                    <g key={p.pom.id} data-testid={`actor-girth-${pomKey(p.pom)}`}>
                      <path className={`${cls} actorws__girth-back`} d={arcs.back}
                        fill="none" vectorEffect="non-scaling-stroke" />
                      <path className={`${cls} actorws__girth-front`} d={arcs.front}
                        fill="none" vectorEffect="non-scaling-stroke" />
                    </g>
                  );
                }
                return (
                  <line
                    key={p.pom.id}
                    className={cls}
                    data-testid={`actor-span-${pomKey(p.pom)}`}
                    x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {calibA !== null && calibB !== null ? (
                <line
                  className="actorws__line is-calibration"
                  x1={calibA.x * 100} y1={calibA.y * 100} x2={calibB.x * 100} y2={calibB.y * 100}
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>

            {placed.map((p) => {
              const key = pomKey(p.pom);
              const isSelected = p.pom.id === selectedPomId;
              const a = liveEnd(p, 'a');
              const b = liveEnd(p, 'b');
              const girth = p.pom.measurementType === 'circumference';
              const handle = (end: 'a' | 'b', at: Point, letter: string): React.ReactElement => (
                <button
                  type="button"
                  className={`actorws__marker${isSelected ? ' is-selected' : ''}${
                    drag !== null && drag.pomId === p.pom.id && drag.end === end ? ' is-dragging' : ''}`}
                  style={markerStyle(at)}
                  data-testid={`actor-point-${key}-${end}`}
                  data-actor-x={at.x}
                  data-actor-y={at.y}
                  /* Selection is announced, not only coloured — §19. */
                  aria-pressed={isSelected}
                  aria-label={`${p.pom.pomName ?? key} point ${letter}. Arrow keys move it.`}
                  onPointerDown={(e) => startDrag(e, p, end)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onKeyDown={(e) => nudgeAnchor(e, p, end)}
                  onClick={(e) => { e.stopPropagation(); onSelectPom(p.pom.id); }}
                >
                  <span aria-hidden="true">{letter}</span>
                </button>
              );
              return (
                <div key={p.pom.id} className="actorws__measurement">
                  {handle('a', a, p.pom.startLabel ?? 'A')}
                  {handle('b', b, p.pom.endLabel ?? 'B')}
                  <span
                    className={`actorws__label${isSelected ? ' is-selected' : ''}${girth ? ' is-girth' : ''}`}
                    style={markerStyle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })}
                    data-testid={`actor-label-${key}`}
                  >
                    <span className="actorws__label-name">{p.pom.pomName ?? key}</span>
                    <span className="actorws__label-value">{valueOf(p.pom)}</span>
                    {/* A girth is not the distance between its two marks, so
                        the label says which it is rather than letting the
                        drawing carry the whole claim. */}
                    {girth ? <span className="actorws__label-tag">girth</span> : null}
                  </span>
                </div>
              );
            })}

            {pendingA !== null ? (
              <span className="actorws__marker is-pending" style={markerStyle(pendingA)}
                data-testid="actor-pending-a"><span aria-hidden="true">A</span></span>
            ) : null}
            {calibA !== null ? (
              <span className="actorws__marker is-calibration" style={markerStyle(calibA)}
                data-testid="actor-calib-a"><span aria-hidden="true">1</span></span>
            ) : null}
            {calibB !== null ? (
              <span className="actorws__marker is-calibration" style={markerStyle(calibB)}
                data-testid="actor-calib-b"><span aria-hidden="true">2</span></span>
            ) : null}
          </div>
        )}
      </div>

      {/*
        ── FROM PROPORTIONS TO MEASUREMENTS (PHASE 9) ──

        One row per measurement a picture can give: the estimate, what it was
        read from, whether to use it — and, beside it, the measurement's OWN
        field, the one the Measure panel shows. That field is the body; the
        estimate is a suggestion for it. Applying writes the one into the other
        and nothing else, and the field stays editable afterwards because it
        was never anything but a measurement.
      */}
      {mode === 'reference' && refImage !== null ? (
        <div
          className="actorws__prompt bodyref__panel"
          data-testid="reference-panel"
          data-proposals={JSON.stringify(refProposals)}
          data-plan={JSON.stringify(refPlan)}
        >
          <div className="bodyref__actions">
            {measureField(measurementDef('height'))}
            <div className="actorws__group" role="group" aria-label="Unit">
              {(['in', 'cm'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  className={`actorws__seg${gridUnit === u ? ' is-active' : ''}`}
                  aria-pressed={gridUnit === u}
                  data-testid={`reference-unit-${u}`}
                  onClick={() => setGridUnit(u)}
                >
                  {u === 'in' ? 'Inches' : 'Centimetres'}
                </button>
              ))}
            </div>
            <span className="actorws__hint" data-testid="reference-scale-note">
              The height is this body&apos;s own measurement — the same field as under Body
              Points → Measure. Every estimate is scaled by it; without it there are none.
            </span>
          </div>

          <ul className="bodyref__rows">
            {refProposals.map((p) => {
              const def = measurementDef(p.id);
              const current = bound[p.id].valueCm;
              return (
                <li
                  key={p.id}
                  className="bodyref__row"
                  data-testid={`reference-proposal-${p.id}`}
                  data-state={p.state}
                  data-value-cm={p.state === 'estimate' ? p.valueCm : ''}
                  data-applied={p.state === 'estimate' && current !== null && !differs(current, p.valueCm)}
                >
                  <div className="bodyref__estimate">
                    <span className="actorws__field-label">{def.displayName} · from the reference</span>
                    <span data-testid={`reference-estimate-${p.id}`}>
                      {p.state === 'estimate' ? (
                        <>
                          <span className="bodyref__estimate-value">
                            ≈ {measurementLabel(p.valueCm, gridUnit)} estimate
                          </span>
                          <span className="bodyref__estimate-note">
                            {' '}{p.ratio.toFixed(3)} × height, read from{' '}
                            {READS[p.id].map(markName).join(', ')}.
                          </span>
                        </>
                      ) : p.state === 'refused' ? (
                        <span className="actorws__warn">
                          The marks give {measurementLabel(Math.round(p.rawCm * 10) / 10, gridUnit)} —{' '}
                          {p.why === 'too-large' ? 'larger' : 'smaller'} than any body this could
                          describe. Check the marks.
                        </span>
                      ) : (
                        <span className="bodyref__estimate-note">
                          {p.why === 'marks'
                            ? `Move ${p.missing.map(markName).join(', ')} onto the reference.`
                            : p.why === 'aspect'
                              ? 'Waiting for the image to load.'
                              : 'Give this body’s height above to scale it.'}
                        </span>
                      )}
                    </span>
                    <label className="bodyref__use">
                      <input
                        type="checkbox"
                        data-testid={`reference-use-${p.id}`}
                        checked={refChosen.includes(p.id)}
                        disabled={locked || p.state !== 'estimate'}
                        /* The provenance marker the value carries on screen —
                           "≈ … estimate" — carried by the accessible name too. */
                        aria-label={p.state === 'estimate'
                          ? `Apply the ${def.displayName} estimate, ≈ ${measurementLabel(p.valueCm, gridUnit)}`
                          : `Apply the ${def.displayName} estimate — there is none yet`}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setRefChosen((c) => PROPOSABLE.filter((id) => (id === p.id ? on : c.includes(id))));
                        }}
                      />
                      <span aria-hidden="true">Use this estimate</span>
                    </label>
                  </div>
                  {measureField(def)}
                </li>
              );
            })}
          </ul>

          <span className="actorws__hint" data-testid="reference-estimate-note">
            Each estimate is a proportion of the reference multiplied by this body&apos;s height. It
            assumes this body shares the reference&apos;s proportions, that the reference stands
            square to the camera, and that each mark is where its name says. Applied, it becomes an
            ordinary measurement — change it in the field beside it.
          </span>
          <span className="actorws__hint" data-testid="reference-girths">
            {NOT_FROM_A_PICTURE.map((id) => measurementDef(id).displayName).join(', ')} are not read
            from a picture: a front image shows a width, and a girth goes round the back. Take them
            with a tape, or start from a body type under Body Points → Measure.
          </span>

          <div className="bodyref__actions">
            <button
              type="button"
              className="actorws__seg is-primary"
              data-testid="reference-apply"
              disabled={locked || refWrites.length === 0 || refPending}
              onClick={askApplyReference}
            >
              {refWrites.length === 0
                ? 'Nothing to apply'
                : `Apply ${refWrites.length === 1 ? '1 estimate' : `${String(refWrites.length)} estimates`} to the measurements`}
            </button>
          </div>
          {refPending ? (
            <div className="bodypt__type-confirm" data-testid="reference-confirm">
              <span className="actorws__warn">
                These estimates replace{' '}
                {refSaved.length === 1 ? 'a measurement' : `${String(refSaved.length)} measurements`}{' '}
                saved on this specification:{' '}
                {refSaved
                  .map((w) => `${w.displayName} ${measurementLabel(w.from, gridUnit)} → ${measurementLabel(w.to, gridUnit)}`)
                  .join(', ')}.
              </span>
              <button
                type="button" className="actorws__seg" data-testid="reference-confirm-apply"
                onClick={applyReference}
              >
                Replace with the estimates
              </button>
              <button
                type="button" className="actorws__seg" data-testid="reference-confirm-cancel"
                onClick={() => setRefPending(false)}
              >
                Cancel
              </button>
            </div>
          ) : null}
          {refBlocked.length > 0 ? (
            <span className="actorws__warn" data-testid="reference-blocked">
              {refBlocked.map((w) => w.displayName).join(', ')}{' '}
              {refBlocked.some((w) => w.via === 'blocked' && w.why === 'several')
                ? 'cannot be set here — several measurements carry it; set them in the table.'
                : 'cannot be set — this specification is read-only.'}
            </span>
          ) : null}
          {refApplied !== null ? (
            <span className="actorws__hint" data-testid="reference-applied">
              Applied from the reference:{' '}
              {refApplied
                .filter((w) => w.via !== 'blocked')
                .map((w) => `${w.displayName} ${measurementLabel(w.to, gridUnit)}`)
                .join(', ')}. They are ordinary measurements now — change any of them in its field.
              Where a value came from is not stored.
            </span>
          ) : null}
        </div>
      ) : null}

      {/* §8 of the Phase 2 brief, kept: what IS this, when something is chosen. */}
      {selectedPom !== null ? (
        <div className="actorws__selected" data-testid="actor-selected">
          <strong className="actorws__selected-name">{selectedPom.pomName ?? pomKey(selectedPom)}</strong>
          <span className="actorws__selected-meta">{MEASUREMENT_TYPE_LABELS[selectedPom.measurementType]}</span>
          <span className="actorws__selected-meta">
            {selectedPom.bodyRegion === null
              ? 'No landmark'
              : `${REGION_LABELS[selectedPom.bodyRegion]} region`}
          </span>
          <span className="actorws__selected-value">{valueOf(selectedPom)}</span>
          <span className="actorws__selected-where" data-testid="actor-selected-where">
            {selected !== null
              ? locked
                // A finalized spec refuses the drag, so it must not be offered.
                ? `Marked on ${VIEW_LABEL[view]?.toLowerCase()}`
                : `Marked on ${VIEW_LABEL[view]?.toLowerCase()} — drag either point to adjust`
              : selectedPom.view !== view
                ? `Marked on the ${VIEW_LABEL[selectedPom.view]?.toLowerCase()} reference`
                : 'Not marked on the actor yet'}
          </span>
        </div>
      ) : null}

      {mode === 'photo' ? (
        <div className="actorws__foot">
          <div className="actorws__photo-actions">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              data-testid={`actor-photo-input-${view}`}
              // Its Upload button is the control: hidden, the input was a second, unnamed stop for the keyboard and a screen reader.
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file !== undefined) void handleFile(file);
              }}
            />
            {/* With no photograph the empty frame above holds the upload: a second one here said the same twice. */}
            {imageUrl === null ? null : <button
              type="button" className="actorws__seg"
              data-testid="actor-upload"
              disabled={locked || uploadBusy !== null || busy}
              onClick={() => {
                if (imageUrl === null) { replaceRef.current = 'keep'; fileRef.current?.click(); return; }
                setReplace('asking');
              }}
            >
              {uploadBusy === view
                ? 'Uploading…'
                : 'Replace photo'}
            </button>}
            {imageUrl !== null ? (
              <button
                type="button" className="actorws__seg"
                data-testid="actor-remove-photo"
                disabled={locked || busy}
                onClick={() => onRemovePhoto(view)}
              >
                Remove photo
              </button>
            ) : null}
          </div>

          {/*
            CALIBRATION STATE, SAID PLAINLY. An uncalibrated view still accepts
            marks — where a shoulder is does not depend on knowing the scale —
            but every value on it reads 0cm, and that needs saying rather than
            leaving a table of zeros to be discovered.
          */}
          {/* Only once there is a photograph to calibrate: before that it described marks nobody can make. */}
          {imageUrl === null ? null : <p className="actorws__calibration" data-testid="actor-calibration-state">
            {calibration === null
              ? `${VIEW_LABEL[view]} is not calibrated — marks are stored, but measure 0cm until it is.`
              : `${VIEW_LABEL[view]} calibrated: ${calibration.knownCm}cm reference.`}
          </p>}
        </div>
      ) : null}

      {replace === 'asking' ? (
        /*
          `role="group"`, NOT `alertdialog`. An alertdialog promises modality —
          a focus trap, and the rest of the page inert — and this panel
          implements none of that. Claiming the role would tell a screen
          reader something untrue about how the page now behaves. It is an
          inline choice, so it is announced as one, and focus moves to Cancel
          so a keyboard user lands on the answer that changes nothing.
        */
        <div className="actorws__confirm" role="group" aria-label="Replace reference photo"
          data-testid="actor-replace-confirm">
          <p className="actorws__confirm-body">
            Replacing this reference may invalidate existing measurement points.
            {' '}
            {placed.length === 1 ? '1 point pair is' : `${placed.length} point pairs are`} marked on the
            {' '}{VIEW_LABEL[view]?.toLowerCase()} view
            {calibration !== null ? ', along with its calibration' : ''}.
            {' '}
            Points are stored relative to the image, so they stay correct only if the new
            photograph is framed the same way.
          </p>
          <div className="actorws__confirm-actions">
            <button type="button" className="actorws__seg" data-testid="actor-replace-cancel"
              autoFocus onClick={() => setReplace(null)}>Cancel</button>
            <button
              type="button" className="actorws__seg" data-testid="actor-replace-keep"
              onClick={() => { replaceRef.current = 'keep'; setReplace(null); fileRef.current?.click(); }}
            >
              Replace &amp; keep points
            </button>
            <button
              type="button" className="actorws__seg is-danger" data-testid="actor-replace-clear"
              onClick={() => { replaceRef.current = 'clear'; setReplace(null); fileRef.current?.click(); }}
            >
              Replace &amp; clear points
            </button>
          </div>
        </div>
      ) : null}

      {error !== null ? (
        <p className="actorws__error" role="alert" data-testid="actor-error">{error}</p>
      ) : null}
    </div>
  );
}
