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
 * ── ONE MEASUREMENT STATE, NOT TWO ──
 *
 * The sliders write through `onSetValue` to the SAME POM the measurement table
 * edits, by the same live-edit-then-autosave path. There is no local copy of a
 * measurement anywhere in this file: the number under a slider, the number on a
 * callout and the number driving the deformation are all read from `poms` on
 * the same render. That is why they cannot disagree.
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
  buildWarp, rowShape, warpU, DEFAULT_BANDS, WARP_REGIONS,
  type WarpModel, type WarpRegion,
} from '../lib/body-warp';
import { REGION_LABELS, type SpecificationPom } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

type ViewMode = 'original' | 'simulation' | 'split';

/** Strips and columns the redraw is built from. Horizontal displacement only,
 * so rows carry the detail and columns only need to be fine enough to follow
 * the falloff — hence many more of the first than the second. */
const ROWS = 72;
const COLS = 22;
/** Destination rectangles overlap by this much, in device pixels, so the seam
 * between two strips is covered rather than left as a hairline of background. */
const OVERLAP = 0.7;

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
  /** Whether `imageUrl` is an ACTUAL uploaded photograph of this actor. False
   * means the stand-in figure, and the surface has to say so — a drawing
   * captioned "the photograph" is the placeholder-as-data failure. */
  isPhotograph?: boolean;
  /** LIVE poms — `spec.poms` with unconfirmed keystrokes already applied, the
   * same array the croquis and the table read. */
  poms: SpecificationPom[];
  sizeLabel: string;
  unit: MeasurementUnit;
  readOnly?: boolean;
  /** Writes a measurement the way the table does: live first, autosave after.
   * Absent means the surface is read-only. */
  onSetValue?: (pomId: string, valueCm: number) => void;
}

interface RegionState {
  region: WarpRegion;
  pomId: string;
  cm: number;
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
  imageUrl, isPhotograph, poms, sizeLabel, unit, readOnly, onSetValue,
}: BodySimulatorProps): React.ReactElement {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [mode, setMode] = useState<ViewMode>('simulation');
  const [split, setSplit] = useState(0.5);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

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
      const fallback = DEFAULT_BANDS[region];
      let y = fallback.y;
      let halfWidth = fallback.halfWidth;
      let placed = false;
      /* THE POINTS ON THE PHOTOGRAPH DECIDE WHERE THE BAND IS. That is what
         placing them is for: a tape marked across the chest of THIS person
         puts the chest band at that height and gives it that width. */
      if (pom !== undefined
        && pom.anchorAx !== null && pom.anchorAy !== null
        && pom.anchorBx !== null && pom.anchorBy !== null) {
        const span = Math.abs(pom.anchorBx - pom.anchorAx) / 2;
        if (span > 0.01) {
          y = (pom.anchorAy + pom.anchorBy) / 2;
          halfWidth = span;
          placed = true;
        }
      }
      out.push({ region, pomId: entry.firstPomId, cm: entry.cm, y, halfWidth, placed });
    }
    return out;
  }, [body, pomById]);

  /**
   * ── THE COMPARISON THIS PROJECTION IS AGAINST ──
   *
   * Captured once, from the measurements as they stood when the surface opened,
   * and moved only when somebody asks. It is held here rather than derived,
   * because "the original" has to survive a save: deriving it from the stored
   * value would make every autosave silently redefine what the before-picture
   * was, and the comparison would collapse to nothing a moment after it became
   * interesting.
   */
  const [reference, setReference] = useState<Partial<Record<WarpRegion, number>> | null>(null);
  useEffect(() => {
    if (reference !== null || regions.length === 0) return;
    const snapshot: Partial<Record<WarpRegion, number>> = {};
    for (const r of regions) snapshot[r.region] = r.cm;
    setReference(snapshot);
  }, [regions, reference]);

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
  useEffect(() => {
    if (imageUrl === null) { setImg(null); return undefined; }
    const next = new Image();
    next.crossOrigin = 'anonymous';
    let live = true;
    next.onload = () => { if (live) setImg(next); };
    next.onerror = () => { if (live) setImg(null); };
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

    /* THE REDRAW ITSELF. Every strip keeps its own vertical place — the model
       displaces `u` and never `v` — so this is a horizontal remap and nothing
       in the picture moves up or down. */
    const warped = (): void => {
      const iw = img.width;
      const ih = img.height;
      for (let r = 0; r < ROWS; r += 1) {
        const v0 = r / ROWS;
        const vc = (r + 0.5) / ROWS;
        const shape = rowShape(model, vc);
        const sy = v0 * ih;
        const sh = ih / ROWS;
        const dy = v0 * h;
        const dh = h / ROWS + OVERLAP;
        /* A row no band reaches is ONE drawImage, unscaled. The head and the
           floor take this path, which is why they are not approximately
           unchanged but the same pixels in the same places. */
        if (shape.weight === 0 || shape.scale === 1) {
          ctx.drawImage(img, 0, sy, iw, sh, 0, dy, w, dh);
          continue;
        }
        for (let c = 0; c < COLS; c += 1) {
          const u0 = c / COLS;
          const u1 = (c + 1) / COLS;
          const d0 = warpU(model, u0, vc);
          const d1 = warpU(model, u1, vc);
          const dw = (d1 - d0) * w;
          if (dw <= 0) continue;
          ctx.drawImage(img, u0 * iw, sy, iw / COLS, sh, d0 * w, dy, dw + OVERLAP, dh);
        }
      }
    };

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

    const accent = token('--accent', '#b03a26');
    const ink = token('--ink', '#241f1c');
    const surface = token('--surface', '#ffffff');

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
            [surface, 0.85, 4 * dpr], [ink, 0.7, 1.5 * dpr],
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
      ctx.save();
      ctx.lineCap = 'round';
      for (const [colour, alpha, width] of [
        [surface, 0.8, 4.5 * dpr], [accent, 1, 2 * dpr],
      ] as const) {
        ctx.strokeStyle = colour;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        for (const x of [left, right]) {
          ctx.beginPath();
          ctx.moveTo(Math.round(x) + 0.5, y - 6 * dpr);
          ctx.lineTo(Math.round(x) + 0.5, y + 6 * dpr);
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
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();

    ctx.font = `${Math.round(10 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'top';
    const pad = 6 * dpr;
    for (const [text, align, at] of [
      ['ORIGINAL', 'left', pad], ['SIMULATION', 'right', w - pad],
    ] as const) {
      const tw = ctx.measureText(text).width;
      const bx = align === 'left' ? at : at - tw;
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = surface;
      ctx.fillRect(bx - 3 * dpr, pad - 2 * dpr, tw + 6 * dpr, 14 * dpr);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.fillText(text, bx, pad);
    }
    ctx.restore();
  }, [img, model, mode, split]);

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

  const setRegionValue = useCallback((r: RegionState, cm: number) => {
    if (onSetValue === undefined) return;
    onSetValue(r.pomId, Math.round(cm * 10) / 10);
  }, [onSetValue]);

  const resetAll = useCallback(() => {
    if (reference === null) return;
    for (const r of regions) {
      const original = reference[r.region];
      if (original !== undefined && Math.abs(original - r.cm) > 1e-6) setRegionValue(r, original);
    }
  }, [regions, reference, setRegionValue]);

  const changed = regions.some((r) => {
    const original = reference?.[r.region];
    return original !== undefined && Math.abs(original - r.cm) > 0.05;
  });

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

  return (
    <div className="bodyphoto" data-testid="body-simulator">
      <div className="bodyphoto__grid">
        <div className="bodyphoto__side">
          <div
            className="bodyphoto__stage"
            ref={stageRef}
            data-testid="body-sim-stage"
          >
            {img === null ? (
              <p className="bodyphoto__empty" data-testid="body-sim-no-image">
                No reference image loaded.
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
                  data-warp={JSON.stringify(probe)}
                />
                <canvas
                  ref={guideRef}
                  className="bodyphoto__canvas bodyphoto__canvas--guides"
                  data-testid="body-sim-guides"
                  aria-hidden="true"
                />
                {/* The anatomical points, following the body they are attached
                    to — positioned in PERCENT for the same reason the reference
                    workspace does it, so a non-square frame cannot turn a
                    circle into an ellipse. */}
                {regions.map((r) => {
                  const at = warpU(model, model.cx + r.halfWidth, r.y);
                  const left = mode === 'original' ? model.cx + r.halfWidth : at;
                  return (
                    <div
                      key={r.region}
                      className={`bodyphoto__point${r.placed ? ' is-placed' : ''}`}
                      style={{ left: `${left * 100}%`, top: `${r.y * 100}%` }}
                      data-testid={`body-sim-point-${r.region}`}
                      data-placed={r.placed ? 'true' : 'false'}
                      data-x={left.toFixed(4)}
                    >
                      <span className="bodyphoto__point-dot" />
                      <span className="bodyphoto__point-label">
                        {REGION_LABELS[r.region]} {toDisplay(r.cm, unit, 'length')}{unit}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
                  {m === 'original' ? 'Original' : m === 'simulation' ? 'Simulation' : 'Split'}
                </button>
              ))}
            </div>
            {mode === 'split' ? (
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
            ) : null}
          </div>
        </div>

        <div className="bodyphoto__panel">
          <div className="bodyphoto__panel-head">
            <span className="bodyphoto__panel-title">Live measurements</span>
            <button
              type="button"
              className="bodyphoto__reset"
              data-testid="body-sim-reset"
              disabled={readOnly === true || onSetValue === undefined || !changed}
              onClick={resetAll}
            >
              Reset
            </button>
          </div>
          {regions.length === 0 ? (
            <p className="bodyphoto__empty" data-testid="body-sim-no-regions">
              No chest, waist, hip, thigh or shoulder measurement yet — tag one in the table
              and it appears here.
            </p>
          ) : (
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
                    className="bodyphoto__slider-row"
                    data-testid={`body-sim-row-${r.region}`}
                  >
                    <div className="bodyphoto__slider-head">
                      <span className="bodyphoto__slider-name">{REGION_LABELS[r.region]}</span>
                      <span
                        className="bodyphoto__slider-value"
                        data-testid={`body-sim-value-${r.region}`}
                        data-cm={r.cm.toFixed(2)}
                      >
                        {toDisplay(r.cm, unit, 'length')}{unit}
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
                      data-testid={`body-sim-slider-${r.region}`}
                      disabled={readOnly === true || onSetValue === undefined}
                      onChange={(e) => setRegionValue(r, Number(e.target.value))}
                    />
                    <span className="bodyphoto__slider-note">
                      {original === undefined ? null : (
                        <>
                          Started at {toDisplay(original, unit, 'length')}{unit}
                          {moved ? (
                            <span
                              className="bodyphoto__delta"
                              data-testid={`body-sim-delta-${r.region}`}
                            >
                              {delta > 0 ? '+' : '−'}
                              {toDisplay(Math.abs(delta), unit, 'length')}{unit}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="bodyphoto__caption">
            {stand ? (
              <>
                <strong>No actor photograph uploaded.</strong> This is a stand-in figure and the
                regions sit at default heights — upload a photograph on the Photo tab and mark the
                measurements on it, and the projection uses that person and those marks instead.{' '}
              </>
            ) : null}
            A projection at these measurements — not a photograph, and not a prediction of how this
            person would look. A circumference is shown as a width, which assumes the cross-section
            keeps its shape.
          </p>
        </div>
      </div>
    </div>
  );
}
