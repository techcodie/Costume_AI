/**
 * ══ THE ACTOR, PROJECTED TO A DIFFERENT SET OF MEASUREMENTS ══
 *
 * ── WHAT THIS SURFACE IS ──
 *
 * The photograph redrawn under a stated horizontal displacement, so that
 * changing a chest measurement visibly changes the chest. `lib/body-warp.ts`
 * holds the model; this file is the canvas, the controls and the comparison.
 *
 * ── AND WHAT IT IS CAREFUL NOT TO BE ──
 *
 * `ActorReferenceWorkspace` refuses to reshape the photograph, and it is right
 * to: a photograph is evidence of one body on one day. Nothing here changes
 * that. This is a SEPARATE surface, labelled Simulation, which never replaces
 * the Photo tab and always offers the untouched original beside it. The
 * comparison control is not a convenience — it is what keeps a projection from
 * being mistaken for a photograph.
 *
 * ── A PROJECTION IS NOT A MEASUREMENT (Update 5, Prompt 14g) ──
 *
 * The sliders used to write through to the specification's measurements, so
 * dragging one to see a larger actor quietly changed the actor on the printed
 * sheet. They now move a PROJECTION, held by the caller, and nothing else: the
 * stored measurement under a slider is untouched until a person presses "Save
 * these as the measurements", and that write is recorded as a projection, which
 * the printed sheet says ("From a projection, not measured").
 *
 * The number under a slider, the number on a callout and the number driving the
 * deformation are still one value on one render — `projection[region]` where
 * the sliders have moved, the stored measurement where they have not.
 *
 * ── TWO CANVASES, AND THE SECOND ONE IS LOAD-BEARING ──
 *
 * `body-sim-canvas` carries the PICTURE and nothing else. The tape guides, the
 * marks showing where the body edge used to be, the split divider and its
 * labels are all drawn on `body-sim-guides`, which sits on top.
 *
 * That separation is not tidiness. The tests that matter here measure the
 * figure by reading PIXELS off the picture canvas and thresholding on
 * luminance, so a dark guide line drawn across the body would be measured AS
 * the body — and a mark left at the original edge would hold the measured span
 * open, making a projection that had correctly widened the chest report that it
 * had not. Drawing an annotation onto the surface an assertion measures is a
 * way of making that assertion measure the annotation.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { bodyByRegion } from '../lib/fit';
import {
  buildWarp, drawWarped, warpU, DEFAULT_BANDS, WARP_REGIONS,
  type WarpModel, type WarpRegion,
} from '../lib/body-warp';
import { type SketchView, REGION_LABELS, type SpecificationPom } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';
import { COLOR } from '../lib/tokens';

type ViewMode = 'original' | 'simulation' | 'split';

/**
 * What each comparison mode is CALLED, in one place.
 *
 * The split view's own badge used to read "SIMULATION" while the control
 * directly beneath it called the same state "Changed" — both on screen at
 * once, naming one thing twice. "Simulation" is the internal key, and it is
 * already spoken for elsewhere: the workspace mode called `simulation` is
 * labelled "Fitting". So the key never reaches a reader, and the two places
 * that name a mode read the same row.
 */
const VIEW_MODE_LABEL: Record<ViewMode, string> = {
  original: 'Original', simulation: 'Changed', split: 'Split',
};

/* The strip counts the redraw is built from live beside `drawWarped` in
   lib/body-warp.ts, which the Body tab's projection calls too. */

/** How far a slider may move a measurement, as a fraction of the reference.
 * A demo control with no bounds invites a 300cm chest; bounds tied to the
 * PERSON's own measurement never pretend to know what a body should be. */
const SLIDER_DOWN = 0.75;
const SLIDER_UP = 1.35;

/** A ratio inside this of 1 is a rounding artefact rather than an edit, and
 * must not put a "this is where it was" mark on the picture. */
const UNCHANGED = 0.001;

export interface BodySimulatorProps {
  /** The photograph, or the neutral reference figure when none is uploaded. */
  imageUrl: string | null;
  /** Called when the picture fails to load. An uploaded photograph is served
   * from a signed link that expires, so the caller can fetch a fresh one — the
   * photo should not vanish because a tab was opened a minute later. */
  onImageFailed?: () => void;
  /** Whether `imageUrl` is an ACTUAL uploaded photograph of this actor. False
   * means the stand-in figure, and the surface has to say so — a drawing
   * captioned "the photograph" is the placeholder-as-data failure. */
  isPhotograph?: boolean;
  /** Which side of the actor `imageUrl` shows. Marks place the bands only on
   * the photograph they were made on: a chest marked on the front says
   * nothing about where it sits on a back photograph framed differently, so
   * another view's marks fall back to the default bands. */
  view?: SketchView;
  /** LIVE poms — `spec.poms` with unconfirmed keystrokes already applied, the
   * same array the croquis and the table read. */
  poms: SpecificationPom[];
  sizeLabel: string;
  unit: MeasurementUnit;
  readOnly?: boolean;
  /**
   * WHAT THE SLIDERS SAY (14g), held by the caller so it survives this surface
   * unmounting on a tab switch. A region present here is drawn at this value
   * instead of its stored measurement; nothing in it is saved.
   */
  projection: Partial<Record<WarpRegion, number>>;
  onProjection: (next: Partial<Record<WarpRegion, number>>) => void;
  /** "Save these as the measurements": the projected values that differ from
   * the stored ones, written by the caller as a projection. Absent means the
   * projection can be looked at and not saved. */
  onSaveProjection?: (writes: { pomId: string; valueCm: number }[]) => void;
  /**
   * ── THE COMPARISON THIS PROJECTION IS AGAINST, OWNED BY THE CALLER ──
   *
   * It used to be state in this file, captured when the surface opened. That
   * is right about WHEN and wrong about WHERE: switching to the Photo tab
   * unmounts this component, so glancing at the marks and coming back silently
   * re-captured the reference from whatever the sliders were left at. Reset
   * then returned to the edited body rather than the measured one, "Reference
   * 90cm" started reading 100cm, and every delta collapsed to zero — a
   * comparison that quietly stops comparing, with nothing on screen saying so.
   *
   * The editor outlives the tab switch, so the reference lives there.
   */
  reference: Partial<Record<WarpRegion, number>> | null;
  onCaptureReference?: (snapshot: Partial<Record<WarpRegion, number>>) => void;
  /**
   * THE STAND-IN PHOTOGRAPH, when `imageUrl` is one (lib/stand-ins.ts): its
   * own bands, measured off the picture, stand where the mannequin's default
   * bands would — a curvy figure's waist is not where the mannequin's is — and
   * its name says which figure it is and that it is not the actor. Absent:
   * the mannequin.
   */
  standIn?: {
    name: string;
    bands: Partial<Record<WarpRegion, { y: number; halfWidth: number }>>;
    /** Why this figure, in lib/stand-ins.ts's words (STAND_IN_WHY). */
    why: string;
  };
  /** The caller's control for which stand-in to show, under the stand-in's
   * note — with or without a photograph stand-in. Never shown over the actor. */
  standInChooser?: React.ReactNode;
  /** The save indicator, RENDERED BY THE CALLER. The editor already owns a
   * `SaveDot` and the save state behind it; asking for the element rather than
   * the state means this file does not grow a second copy of either. */
  saveIndicator?: React.ReactNode;
}

/** How far a preset moves every measurement from the reference. Always applied
 * to the REFERENCE rather than to the current value, so pressing one twice is
 * the same as pressing it once — a compounding preset is a control that does
 * something different each time you use it. */
/** What a missing photograph is called, per side — the stand-in is never the
 * back of the actor, and the note must not suggest a front upload fixes it. */
const STAND_IN_TITLE: Record<SketchView, string> = {
  front: 'No actor photograph uploaded.',
  side: 'No side photograph uploaded.',
  back: 'No back photograph uploaded.',
};
const FACING: Record<SketchView, string> = { front: 'front-facing', side: 'side-on', back: 'back-view' };

const PRESETS: { key: string; label: string; factor: number | null }[] = [
  { key: 'reference', label: 'Reference', factor: 1 },
  { key: 'slimmer', label: 'Slimmer', factor: 0.94 },
  { key: 'larger', label: 'Larger', factor: 1.06 },
];

interface RegionState {
  region: WarpRegion;
  pomId: string;
  /** What is drawn: the projection where a slider has moved, else `storedCm`. */
  cm: number;
  /** The specification's own measurement, which the sliders never change. */
  storedCm: number;
  y: number;
  halfWidth: number;
  /** True when the position came from points the user placed on the photograph
   * rather than from the default frame. */
  placed: boolean;
}

/** A CSS custom property, resolved to something canvas can stroke with. The
 * palette lives in `globals.css` and is mirrored in `lib/tokens.ts`; reading it
 * here rather than repeating a hex is what keeps this drawing part of the same
 * design system as everything around it. */
function token(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === '' ? fallback : value;
}

export function ActorBodySimulator({
  imageUrl, onImageFailed, isPhotograph, view = 'front', poms, sizeLabel, unit, readOnly, saveIndicator,
  reference, onCaptureReference, projection, onProjection, onSaveProjection, standIn, standInChooser,
}: BodySimulatorProps): React.ReactElement {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  /** Loading is not the same as absent, and saying "no reference image" while
   * one is decoding is the surface telling the user something untrue for as
   * long as their connection takes. */
  const [status, setStatus] = useState<'empty' | 'loading' | 'ready' | 'failed'>('loading');
  const [mode, setMode] = useState<ViewMode>('simulation');
  const [split, setSplit] = useState(0.5);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  /** Which measurement the pointer or keyboard is on. PRESENTATION ONLY — it
   * never reaches the model, and with nothing focused every tape is drawn at
   * full strength, which is the resting state this surface is tested in. */
  const [active, setActive] = useState<WarpRegion | null>(null);

  /* ── WHAT THE BODY MEASURES NOW ──
     One call, the same aggregation the croquis and the measurement table use,
     so a region measured by two tapes is averaged identically everywhere. */
  const body = useMemo(() => bodyByRegion(poms, sizeLabel), [poms, sizeLabel]);
  const pomById = useMemo(() => new Map(poms.map((p) => [p.id, p])), [poms]);

  const regions: RegionState[] = useMemo(() => {
    const out: RegionState[] = [];
    for (const region of WARP_REGIONS) {
      const entry = body[region];
      if (entry === undefined) continue;
      const pom = pomById.get(entry.firstPomId);
      /* The stand-in photograph's own measured band, else the mannequin's. */
      const fallback = standIn?.bands[region] ?? DEFAULT_BANDS[region];
      let y = fallback.y;
      let halfWidth = fallback.halfWidth;
      let placed = false;
      /* THE POINTS ON THE PHOTOGRAPH DECIDE WHERE THE BAND IS. That is what
         placing them is for: a tape marked across the chest of THIS person
         puts the chest band at that height and gives it that width. */
      if (pom !== undefined && pom.view === view
        && pom.anchorAx !== null && pom.anchorAy !== null
        && pom.anchorBx !== null && pom.anchorBy !== null) {
        const span = Math.abs(pom.anchorBx - pom.anchorAx) / 2;
        if (span > 0.01) {
          y = (pom.anchorAy + pom.anchorBy) / 2;
          halfWidth = span;
          placed = true;
        }
      }
      out.push({
        region, pomId: entry.firstPomId, cm: projection[region] ?? entry.cm, storedCm: entry.cm,
        y, halfWidth, placed,
      });
    }
    return out;
  }, [body, pomById, view, projection, standIn]);

  /**
   * Captured ONCE, from the measurements as they stood the first time this
   * surface had any — and never derived, because "the original" has to survive
   * a save: deriving it from the stored value would make every autosave
   * silently redefine what the before-picture was, and the comparison would
   * collapse to nothing a moment after it became interesting. It is held by
   * the caller so it also survives this component unmounting; see the prop.
   */
  useEffect(() => {
    if (reference !== null || regions.length === 0 || onCaptureReference === undefined) return;
    const snapshot: Partial<Record<WarpRegion, number>> = {};
    for (const r of regions) snapshot[r.region] = r.storedCm;
    onCaptureReference(snapshot);
  }, [regions, reference, onCaptureReference]);

  const model: WarpModel = useMemo(() => {
    const geometry: Partial<Record<WarpRegion, { y: number; halfWidth: number }>> = {};
    const current: Partial<Record<WarpRegion, number>> = {};
    for (const r of regions) {
      geometry[r.region] = { y: r.y, halfWidth: r.halfWidth };
      current[r.region] = r.cm;
    }
    return buildWarp(0.5, geometry, reference ?? {}, current);
  }, [regions, reference]);

  /* ── THE IMAGE ──
     `crossOrigin` so the canvas is not tainted: an uploaded photograph is
     served from object storage, and without this the comparison could be drawn
     but never read back — which would make every pixel-level check untestable
     on exactly the path that matters. */
  const failedRef = useRef(onImageFailed);
  failedRef.current = onImageFailed;
  useEffect(() => {
    if (imageUrl === null) { setImg(null); setStatus('empty'); return undefined; }
    const next = new Image();
    next.crossOrigin = 'anonymous';
    let live = true;
    setStatus('loading');
    next.onload = () => { if (live) { setImg(next); setStatus('ready'); } };
    next.onerror = () => { if (live) { setImg(null); setStatus('failed'); failedRef.current?.(); } };
    next.src = imageUrl;
    return () => { live = false; };
  }, [imageUrl]);

  /**
   * ── HOW BIG THE FIGURE IS DRAWN ──
   *
   * Measured off the STAGE, which has a size of its own in CSS, and never off
   * the frame — the frame is exactly the canvas box, so asking it how wide it
   * is asks the canvas how wide it is. That circle is what pinned this surface
   * at the canvas element's DEFAULT 300px for its whole life: the frame shrank
   * to fit a 300px canvas, the canvas was then sized to its 300px parent, and
   * a stage 760px wide drew a figure a third of it. Nothing errored, and a
   * demonstration whose entire point is a visible change was showing it at
   * a third of the size it had room for.
   */
  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return undefined;
    const read = (): void => {
      setBox({ w: stage.clientWidth - 24, h: stage.clientHeight - 24 });
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(stage);
    return () => { ro.disconnect(); };
  }, []);

  /** The drawn box, in CSS pixels: the image fitted inside the stage, whole. */
  const fit = useMemo(() => {
    if (img === null || box === null || box.w <= 0 || box.h <= 0) return null;
    const scale = Math.min(box.w / img.width, box.h / img.height);
    return { w: Math.max(80, Math.round(img.width * scale)), h: Math.max(80, Math.round(img.height * scale)) };
  }, [img, box]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas === null || img === null) return;
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    ctx.clearRect(0, 0, w, h);

    const plain = (): void => { ctx.drawImage(img, 0, 0, img.width, img.height, 0, 0, w, h); };

    /* THE REDRAW ITSELF — the shared one, so this surface and the Body tab
       cannot project one photograph by two rules. */
    const warped = (): void => { drawWarped(ctx, img, img.width, img.height, model, w, h); };

    if (mode === 'original') { plain(); return; }
    if (mode === 'simulation') { warped(); return; }
    /* SPLIT: the projection everywhere, then the untouched original clipped to
       the left of the divider. The divider LINE and its two labels belong to
       the overlay — see the header. */
    warped();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w * split, h);
    ctx.clip();
    plain();
    ctx.restore();
  }, [img, model, mode, split]);

  /**
   * ── THE TAPES, AND THE MARKS SHOWING WHERE THE BODY WAS ──
   *
   * A projection that moves a chest by four percent is doing exactly what it
   * was asked and is nearly impossible to SEE, which for a surface whose whole
   * claim is "the picture changes" is a failure however correct the arithmetic
   * is. So each measured region gets a tape drawn across the body at its own
   * height, ending where the body now ends — and, once a measurement has been
   * moved, a mark at the edge the body USED to have. The tape visibly reaching
   * past the mark is the change, at a size a person can read from across a
   * room, and neither of them is a second opinion about the number: both ends
   * come from `warpU` and `rowShape`, the same two functions that place every
   * pixel of the picture.
   */
  const drawGuides = useCallback(() => {
    const canvas = guideRef.current;
    if (canvas === null || img === null) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = w / (canvas.clientWidth === 0 ? w : canvas.clientWidth);
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    ctx.clearRect(0, 0, w, h);

    /*
     * ── THE FALLBACKS DISAGREED WITH THE TOKENS THEY STOOD IN FOR ──
     *
     * They were written as literals and drifted: #b03a26 against --accent's
     * real #b93c26, #241f1c against --ink's #1c1814, and #ffffff against
     * --surface's #faf7f0. The last one is the one that matters — white is
     * specifically what this design refuses, and tokens.ts calls --ground
     * "warm paper, not white".
     *
     * Not a dead path, either: `token()` returns its fallback whenever
     * `window` is undefined, so a server render drew with all three.
     *
     * The comment above `token()` already says using the token "rather than
     * repeating a hex is what keeps this drawing part of the same design
     * system". Taking the fallback from COLOR is that sentence made true —
     * one source, and no second spelling to drift.
     */
    const accent = token('--accent', COLOR.accent);
    const ink = token('--ink', COLOR.ink);
    const surface = token('--surface', COLOR.surface);

    ctx.save();
    /* In split, the guides belong to the PROJECTION side only. Annotating the
       original with the projection's tape would make the two halves disagree
       about which picture they are describing. */
    if (mode === 'split') {
      ctx.beginPath();
      ctx.rect(w * split, 0, w * (1 - split), h);
      ctx.clip();
    }

    for (const band of model.bands) {
      const y = Math.round(band.y * h) + 0.5;
      const shifted = Math.abs(band.ratio - 1) > UNCHANGED;
      /* NOTHING FOCUSED MEANS EVERYTHING AT FULL STRENGTH. Emphasis is an
         answer to "which one am I holding", so with nobody holding one there
         is no question to answer and no reason to dim any of them. */
      const strength = active === null || active === band.region ? 1 : 0.55;
      /* Original mode is the untouched picture, so its tape has to describe the
         untouched body — reading the warped edge here would draw a tape that
         does not touch the figure under it. */
      const left = mode === 'original'
        ? (model.cx - band.halfWidth) * w
        : warpU(model, model.cx - band.halfWidth, band.y) * w;
      const right = mode === 'original'
        ? (model.cx + band.halfWidth) * w
        : warpU(model, model.cx + band.halfWidth, band.y) * w;

      /* WHERE THE BODY EDGE WAS. Drawn first, so the tape crosses it rather
         than the other way round: the reading is "the tape has come out past
         the mark", and that only reads if the tape is the thing on top. */
      if (shifted && mode !== 'original') {
        const wasL = (model.cx - band.halfWidth) * w;
        const wasR = (model.cx + band.halfWidth) * w;
        ctx.save();
        ctx.lineWidth = 1.5 * dpr;
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        for (const x of [wasL, wasR]) {
          for (const [colour, alpha, width] of [
            [surface, 0.85 * strength, 4 * dpr], [ink, 0.7 * strength, 1.5 * dpr],
          ] as const) {
            ctx.strokeStyle = colour;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, y - 11 * dpr);
            ctx.lineTo(Math.round(x) + 0.5, y + 11 * dpr);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      /* THE TAPE, twice: a pale casing then the line itself. It has to cross a
         dark garment and a light background in the same stroke, and a single
         accent line disappears into the first of those. */
      const lead = active === band.region;
      ctx.save();
      ctx.lineCap = 'butt';
      for (const [colour, alpha, width] of [
        [surface, 0.8 * strength, 4.5 * dpr],
        [accent, 1 * strength, (lead ? 2.6 : 2) * dpr],
      ] as const) {
        ctx.strokeStyle = colour;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        /* END BARS, the way a tape is drawn on a spec sheet — a full stroke
           across the measurement's end rather than a dot, so the reading is
           "from here to here" and the endpoint is unambiguous over skin and
           over a dark garment alike. */
        for (const x of [left, right]) {
          const cap = (lead ? 9 : 7) * dpr;
          ctx.beginPath();
          ctx.moveTo(Math.round(x) + 0.5, y - cap);
          ctx.lineTo(Math.round(x) + 0.5, y + cap);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();

    if (mode !== 'split') return;
    /* The divider, and a word at each side saying which picture it is. A wipe
       with nothing naming its halves is two pictures and a line. */
    const x = Math.round(w * split) + 0.5;
    ctx.save();
    /* A white hairline under the accent one, so the divider reads against a
       dark garment as well as against the studio wall — the same casing trick
       the tapes use, and the reason the line never disappears mid-body. */
    for (const [colour, width] of [[surface, 3 * dpr], [accent, 1.25 * dpr]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    /* THE HANDLE. It says the divider moves, and it sits at the very bottom
       rather than at mid-height, where it would sit on the body it exists to
       let you compare. */
    const hy = h - 22 * dpr;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x, hy, 7 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = surface;
    ctx.lineWidth = 1.5 * dpr;
    for (const dx of [-2.5, 2.5]) {
      ctx.beginPath();
      ctx.moveTo(x + dx * dpr, hy - 3 * dpr);
      ctx.lineTo(x + dx * dpr, hy + 3 * dpr);
      ctx.stroke();
    }

    ctx.font = `600 ${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'top';
    const pad = 9 * dpr;
    for (const [text, align, at] of [
      [VIEW_MODE_LABEL.original.toUpperCase(), 'left', pad],
      [VIEW_MODE_LABEL.simulation.toUpperCase(), 'right', w - pad],
    ] as const) {
      const tw = ctx.measureText(text).width;
      const bx = align === 'left' ? at : at - tw;
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = align === 'left' ? surface : accent;
      ctx.fillRect(bx - 6 * dpr, pad - 4 * dpr, tw + 12 * dpr, 18 * dpr);
      ctx.globalAlpha = 1;
      ctx.fillStyle = align === 'left' ? ink : token('--on-accent', '#fff');
      ctx.fillText(text, bx, pad);
    }
    ctx.restore();
  }, [img, model, mode, split, active]);

  /* The canvas backing store follows its FITTED size and the device pixel
     ratio, so the redraw happens at the resolution it is displayed at rather
     than being scaled afterwards. Sizing and drawing are one effect: setting
     `width` CLEARS the canvas, so any order that draws first would be drawing
     into a buffer about to be wiped. */
  useEffect(() => {
    const canvas = canvasRef.current;
    const guides = guideRef.current;
    if (canvas === null || img === null || fit === null) return;
    const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
    const width = Math.round(fit.w * dpr);
    const height = Math.round(fit.h * dpr);
    for (const c of [canvas, guides]) {
      if (c === null) continue;
      if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
    }
    draw();
    drawGuides();
  }, [img, fit, draw, drawGuides]);

  /**
   * THE ONE WAY A SLIDER OR A PRESET CHANGES ANYTHING: the projection, as a
   * whole new map. A region projected back onto its stored value leaves the
   * map, so "something is waiting to be saved" never counts a slider that was
   * moved and put back.
   */
  const project = useCallback((values: Partial<Record<WarpRegion, number>>) => {
    const next: Partial<Record<WarpRegion, number>> = { ...projection };
    for (const r of regions) {
      const value = values[r.region];
      if (value === undefined) continue;
      const rounded = Math.round(value * 10) / 10;
      if (Math.abs(rounded - r.storedCm) <= 0.05) delete next[r.region];
      else next[r.region] = rounded;
    }
    onProjection(next);
  }, [projection, regions, onProjection]);

  const setRegionValue = useCallback((r: RegionState, cm: number) => {
    project({ [r.region]: cm });
  }, [project]);

  /**
   * A PRESET IS THE SLIDERS MOVED TOGETHER, against the REFERENCE — so pressing
   * one twice lands where pressing it once did — and it moves the projection
   * only, as the sliders do.
   */
  const applyFactor = useCallback((factor: number) => {
    if (reference === null) return;
    const values: Partial<Record<WarpRegion, number>> = {};
    for (const r of regions) {
      const original = reference[r.region];
      if (original !== undefined) values[r.region] = original * factor;
    }
    project(values);
  }, [regions, reference, project]);

  /** Reset puts the stored measurements back on screen: the unsaved projection
   * is discarded, and nothing is written. */
  const resetAll = useCallback(() => { onProjection({}); }, [onProjection]);

  /** What "Save these as the measurements" would write: every region the
   * sliders have moved off its stored value, on this render. */
  const pending = regions.filter((r) => Math.abs(r.cm - r.storedCm) > 0.05);
  const saveProjection = (): void => {
    if (onSaveProjection === undefined || pending.length === 0) return;
    onSaveProjection(pending.map((r) => ({ pomId: r.pomId, valueCm: r.cm })));
    /* The written values are the stored ones from this render on, so the
       picture does not move when the projection is cleared. */
    onProjection({});
  };

  /** What has moved, and by how much — derived on the render that draws it, so
   * the summary cannot describe a state the picture is not in. */
  const changes = regions
    .map((r) => ({ region: r.region, from: reference?.[r.region], to: r.cm }))
    .filter((c): c is { region: WarpRegion; from: number; to: number } =>
      c.from !== undefined && Math.abs(c.to - c.from) > 0.05);
  const changed = changes.length > 0;
  const editable = readOnly !== true;
  const canSave = editable && onSaveProjection !== undefined;
  const projected = Object.keys(projection).length > 0;

  /** What a test — and a reader — can check the drawing against without
   * reading pixels: the model itself, plus the head and background samples
   * that are supposed to be standing still. */
  const probe = useMemo(() => ({
    cx: model.cx,
    bands: model.bands.map((b) => ({
      region: b.region,
      y: Number(b.y.toFixed(4)),
      halfWidth: Number(b.halfWidth.toFixed(4)),
      ratio: Number(b.ratio.toFixed(4)),
    })),
    head: Number(warpU(model, 0.5, 0.06).toFixed(5)),
    background: Number(warpU(model, 0.04, 0.3).toFixed(5)),
    edges: Object.fromEntries(model.bands.map((b) => [
      b.region, Number((warpU(model, model.cx + b.halfWidth, b.y) - model.cx).toFixed(5)),
    ])),
  }), [model]);

  const stand = isPhotograph !== true;
  const cm = (v: number): string => `${toDisplay(v, unit, 'length')}${unit}`;

  return (
    <div className="bodyphoto" data-testid="body-simulator" data-view={view}>
      <div className="bodyphoto__grid">
        <div className="bodyphoto__side">
          <div className="bodyphoto__section">
            <h4 className="bodyphoto__eyebrow">Actor photo</h4>
            {stand && standIn !== undefined ? (
              <div className="bodyphoto__note bodyphoto__note--photo" data-testid="body-sim-standin" data-stand-in="photo">
                <p>
                  <strong>{STAND_IN_TITLE[view]}</strong> Showing a stand-in photograph, the{' '}
                  <span data-testid="body-sim-standin-name">{standIn.name}</span>
                  {` — ${standIn.why},`} not
                  this person. Upload a full-body {FACING[view]} actor
                  reference on the Photo tab to fit the actor.
                </p>
              </div>
            ) : stand ? (
              <p className="bodyphoto__note" data-testid="body-sim-standin" data-stand-in="mannequin">
                <strong>{STAND_IN_TITLE[view]}</strong> Showing the stand-in mannequin — the
                engine&rsquo;s standard body, not this person — at default proportions. Upload a
                full-body {FACING[view]} actor reference on the Photo tab to begin.
              </p>
            ) : null}
            {stand ? standInChooser : null}
          </div>

          <div className="bodyphoto__stage" ref={stageRef} data-testid="body-sim-stage">
            {status === 'loading' ? (
              <p className="bodyphoto__empty" data-testid="body-sim-loading">Loading the reference…</p>
            ) : status !== 'ready' || img === null ? (
              <p className="bodyphoto__empty" data-testid="body-sim-no-image">
                {status === 'failed'
                  ? 'That reference could not be displayed. Replace it on the Photo tab.'
                  : `Upload a full-body ${FACING[view]} actor reference to begin.`}
              </p>
            ) : (
              <div
                className="bodyphoto__frame"
                style={fit === null ? undefined : { width: fit.w, height: fit.h }}
              >
                <canvas
                  ref={canvasRef}
                  className="bodyphoto__canvas"
                  data-testid="body-sim-canvas"
                  data-mode={mode}
                  data-image-src={imageUrl ?? ''}
                  data-warp={JSON.stringify(probe)}
                />
                <canvas
                  ref={guideRef}
                  className="bodyphoto__canvas bodyphoto__canvas--guides"
                  data-testid="body-sim-guides"
                  aria-hidden="true"
                />
                {/* The reading for each tape, at the end of the tape it belongs
                    to — positioned in PERCENT for the same reason the reference
                    workspace does it, so a non-square frame cannot turn a
                    circle into an ellipse. */}
                {regions.map((r) => {
                  const at = warpU(model, model.cx + r.halfWidth, r.y);
                  const left = mode === 'original' ? model.cx + r.halfWidth : at;
                  const dim = active !== null && active !== r.region;
                  return (
                    <div
                      key={r.region}
                      className={`bodyphoto__point${r.placed ? ' is-placed' : ''}`
                        + `${active === r.region ? ' is-active' : ''}${dim ? ' is-dim' : ''}`}
                      style={{ left: `${left * 100}%`, top: `${r.y * 100}%` }}
                      data-testid={`body-sim-point-${r.region}`}
                      data-placed={r.placed ? 'true' : 'false'}
                      data-x={left.toFixed(4)}
                    >
                      <span className="bodyphoto__point-label">
                        <span className="bodyphoto__point-name">{REGION_LABELS[r.region]}</span>
                        <span className="bodyphoto__point-cm">{cm(r.cm)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bodyphoto__section">
            <h4 className="bodyphoto__eyebrow">Comparison</h4>
            <div className="bodyphoto__bar">
              <div className="actorws__group" role="group" aria-label="Comparison">
                {(['original', 'simulation', 'split'] as ViewMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`actorws__seg${mode === m ? ' is-active' : ''}`}
                    aria-pressed={mode === m}
                    data-testid={`body-sim-mode-${m}`}
                    onClick={() => setMode(m)}
                  >
                    {VIEW_MODE_LABEL[m]}
                  </button>
                ))}
              </div>
              {mode === 'split' ? (
                <label className="bodyphoto__split-field">
                  <span className="bodyphoto__split-label">Divider</span>
                  <input
                    type="range"
                    className="bodyphoto__split"
                    min={0}
                    max={1}
                    step={0.01}
                    value={split}
                    aria-label="Split position"
                    data-testid="body-sim-split"
                    onChange={(e) => setSplit(Number(e.target.value))}
                  />
                </label>
              ) : (
                <p className="bodyphoto__bar-hint">
                  {mode === 'original'
                    ? 'The reference photograph, untouched.'
                    : 'Adjust a measurement to preview how the actor’s proportions change.'}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="bodyphoto__panel">
          <div className="bodyphoto__panel-head">
            <h4 className="bodyphoto__eyebrow">Measurements</h4>
            <span className="bodyphoto__panel-tools">
              {saveIndicator}
              <button
                type="button"
                className="bodyphoto__reset"
                data-testid="body-sim-reset"
                disabled={!editable || !projected}
                onClick={resetAll}
              >
                Reset
              </button>
            </span>
          </div>

          {regions.length === 0 ? (
            <p className="bodyphoto__empty" data-testid="body-sim-no-regions">
              No chest, waist, hip, thigh or shoulder measurement yet — tag one in the table
              and it appears here.
            </p>
          ) : (
            <>
              <div className="bodyphoto__presets" role="group" aria-label="Proportion presets">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    className="bodyphoto__preset"
                    data-testid={`body-sim-preset-${preset.key}`}
                    disabled={!editable || preset.factor === null}
                    onClick={() => { if (preset.factor !== null) applyFactor(preset.factor); }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <ul className="bodyphoto__sliders">
                {regions.map((r) => {
                  const original = reference?.[r.region];
                  const min = Math.max(10, Math.round((original ?? r.cm) * SLIDER_DOWN));
                  const max = Math.round((original ?? r.cm) * SLIDER_UP);
                  const delta = original === undefined ? 0 : r.cm - original;
                  const moved = Math.abs(delta) > 0.05;
                  return (
                    <li
                      key={r.region}
                      className={`bodyphoto__slider-row${moved ? ' is-changed' : ''}`
                        + `${active === r.region ? ' is-active' : ''}`}
                      data-testid={`body-sim-row-${r.region}`}
                      onMouseEnter={() => setActive(r.region)}
                      onMouseLeave={() => setActive((c) => (c === r.region ? null : c))}
                    >
                      <div className="bodyphoto__slider-head">
                        <span className="bodyphoto__slider-name">{REGION_LABELS[r.region]}</span>
                        <span
                          className="bodyphoto__slider-value"
                          data-testid={`body-sim-value-${r.region}`}
                          data-cm={r.cm.toFixed(2)}
                        >
                          {cm(r.cm)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={0.5}
                        value={Math.min(max, Math.max(min, r.cm))}
                        className="bodyphoto__range"
                        aria-label={`${REGION_LABELS[r.region]} measurement`}
                        /* Built from the SAME expression the value above
                           renders, so the spoken reading and the printed one
                           cannot come apart. */
                        aria-valuetext={cm(r.cm)}
                        data-testid={`body-sim-slider-${r.region}`}
                        disabled={!editable}
                        onFocus={() => setActive(r.region)}
                        onBlur={() => setActive((c) => (c === r.region ? null : c))}
                        onChange={(e) => setRegionValue(r, Number(e.target.value))}
                      />
                      <span className="bodyphoto__slider-note">
                        {original === undefined ? null : <>Reference {cm(original)}</>}
                        {moved ? (
                          <span
                            className="bodyphoto__delta"
                            data-testid={`body-sim-delta-${r.region}`}
                          >
                            {delta > 0 ? '+' : '−'}{cm(Math.abs(delta))}
                          </span>
                        ) : null}
                        {r.placed ? null : (
                          <span className="bodyphoto__slider-flag">not marked on the photo</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {/* ── WHAT HAS MOVED, IN ONE PLACE ──
                  Only the rows that changed. An always-present table of zeroes
                  is a panel a person learns to stop reading, and this one has
                  to be read at a glance from across a room. */}
              {changed ? (
                <div className="bodyphoto__changes" data-testid="body-sim-changes">
                  <h5 className="bodyphoto__eyebrow">Body changes</h5>
                  <table className="bodyphoto__changes-table">
                    <tbody>
                      {changes.map((c) => (
                        <tr key={c.region} data-testid={`body-sim-change-${c.region}`}>
                          <th scope="row">{REGION_LABELS[c.region]}</th>
                          <td>{cm(c.from)} <span aria-hidden="true">→</span> {cm(c.to)}</td>
                          <td className="bodyphoto__changes-delta">
                            {c.to > c.from ? '+' : '−'}{cm(Math.abs(c.to - c.from))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {/* ── THE ONLY WRITE ON THIS SURFACE (14g) ──
                  Enabled once a slider has moved a value off the stored one.
                  What it writes is recorded as a projection, and the printed
                  sheet says so on every row it wrote. */}
              <div className="bodyphoto__save" data-testid="body-sim-save-row">
                <button
                  type="button"
                  className="bodyphoto__save-button"
                  data-testid="body-sim-save"
                  disabled={!canSave || pending.length === 0}
                  onClick={saveProjection}
                >
                  Save these as the measurements
                </button>
                <p className="bodyphoto__save-note" data-testid="body-sim-save-note">
                  {pending.length === 0
                    ? 'Nothing here is saved until you save.'
                    : 'Not saved yet. Saving records these values as a projection, not measured.'}
                </p>
              </div>
            </>
          )}

          <p className="bodyphoto__caption">
            A projection at these measurements — not a photograph, and not a prediction of how this
            person would look. A circumference is shown as a width, which assumes the cross-section
            keeps its shape.
          </p>
        </div>
      </div>
    </div>
  );
}
