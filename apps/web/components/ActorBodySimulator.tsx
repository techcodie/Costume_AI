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

export interface BodySimulatorProps {
  /** The photograph, or the neutral reference figure when none is uploaded. */
  imageUrl: string | null;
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

export function ActorBodySimulator({
  imageUrl, poms, sizeLabel, unit, readOnly, onSetValue,
}: BodySimulatorProps): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [mode, setMode] = useState<ViewMode>('simulation');
  const [split, setSplit] = useState(0.5);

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
    warped();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w * split, h);
    ctx.clip();
    plain();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 60, 40, 0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * split, 0);
    ctx.lineTo(w * split, h);
    ctx.stroke();
    ctx.restore();
  }, [img, model, mode, split]);

  /* The canvas backing store follows its rendered size, so the redraw happens
     at the resolution it is displayed at rather than being scaled afterwards.
     Sizing and drawing are one effect: setting `width` CLEARS the canvas, so
     any order that draws first would be drawing into a buffer about to be
     wiped. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || img === null) return;
    const width = Math.max(200, Math.round(canvas.parentElement?.clientWidth ?? 320));
    const height = Math.round((width * img.height) / img.width);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    draw();
  }, [img, draw]);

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

  return (
    <div className="bodyphoto" data-testid="body-simulator">
      <div className="bodyphoto__bar">
        <div className="bodyphoto__modes" role="group" aria-label="Comparison">
          {(['original', 'simulation', 'split'] as ViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`bodyphoto__mode${mode === m ? ' is-active' : ''}`}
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

      <div className="bodyphoto__grid">
        <div className="bodyphoto__stage">
          {img === null ? (
            <p className="bodyphoto__empty" data-testid="body-sim-no-image">
              No reference photograph yet — upload one on the Photo tab.
            </p>
          ) : (
            <div className="bodyphoto__frame">
              <canvas
                ref={canvasRef}
                className="bodyphoto__canvas"
                data-testid="body-sim-canvas"
                data-mode={mode}
                data-warp={JSON.stringify(probe)}
              />
              {/* The anatomical points, following the body they are attached to
                  — positioned in PERCENT for the same reason the reference
                  workspace does it, so a non-square frame cannot turn a circle
                  into an ellipse. */}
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
                        <>was {toDisplay(original, unit, 'length')}{unit}</>
                      )}
                      {r.placed ? ' · from your points' : ' · default position'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="bodyphoto__caption">
            A projection of the photograph at these measurements — not a photograph, and not a
            prediction of how this person would look. A circumference is shown as a width, which
            assumes the cross-section keeps its shape.
          </p>
        </div>
      </div>
    </div>
  );
}
