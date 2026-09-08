'use client';

/**
 * THE ACTOR REFERENCE WORKSPACE — marking measurements on a photograph.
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
 * ── WHY MARKERS ARE HTML AND THE LINE IS SVG ──
 *
 * The frame is whatever aspect ratio the photograph is, so an SVG stretched to
 * fill it would scale non-uniformly and turn every marker circle into an
 * ellipse. Markers are therefore absolutely positioned in PERCENT, which is
 * exactly linear in both axes and immune to that. The connecting line is SVG
 * with `preserveAspectRatio="none"` — a line survives non-uniform scaling
 * unchanged — plus `vector-effect="non-scaling-stroke"` so it does not thicken
 * as the frame grows.
 *
 * ── WHAT THIS COMPONENT DOES NOT DO ──
 *
 * No deformation, no warping, no pose estimation. The photograph is a
 * reference and is never reshaped; the deformable croquis remains its own
 * surface. See docs and the phase brief — this establishes the coordinate
 * foundation those would need, and deliberately stops there.
 */
import { useCallback, useMemo, useRef, useState } from 'react';

import {
  CIRCUMFERENCE_BY_CONVENTION,
  type BodyRegion, type MeasurementSpecificationDetail, type MeasurementType,
  type SketchView, type SpecificationPom,
} from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

/** Front and Side only. Back is storable and has no reference workflow yet;
 * offering a tab that leads nowhere would be the stub this product refuses. */
const ACTOR_VIEWS: readonly SketchView[] = ['front', 'side'];
const VIEW_LABEL: Record<string, string> = { front: 'Front', side: 'Side', back: 'Back' };

type ActorTool = 'select' | 'measure' | 'calibrate';

const BODY_REGIONS: readonly BodyRegion[] = [
  'neck', 'shoulder', 'chest', 'waist', 'hip', 'thigh', 'sleeve', 'inseam', 'length',
];
const REGION_LABELS: Record<BodyRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', waist: 'Waist', hip: 'Hip',
  thigh: 'Thigh', sleeve: 'Sleeve', inseam: 'Inseam', length: 'Length',
};
const TYPE_LABELS: Record<MeasurementType, string> = {
  point_to_point: 'Point-to-point', circumference: 'Circumference',
};

/** The type a region is usually measured as — a PROPOSAL shown in the control,
 * never a derivation. Same rule as the table's, and the same reason: a girth
 * around a bicep is a girth and no rule about regions could know that. */
function proposedTypeFor(region: BodyRegion | null): MeasurementType {
  return region !== null && CIRCUMFERENCE_BY_CONVENTION.has(region) ? 'circumference' : 'point_to_point';
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;

interface Point { x: number; y: number }

/** A measurement that has been marked on THIS view's photograph. */
interface Placed {
  pom: SpecificationPom;
  a: Point;
  b: Point;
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

export function ActorReferenceWorkspace({
  spec, unit, locked, selectedPomId, uploadBusy,
  onSpecChanged, onSelectPom, onUploadPhoto, onRemovePhoto,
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
}): React.ReactElement {
  const [view, setView] = useState<SketchView>('front');
  const [tool, setTool] = useState<ActorTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });

  const [pendingA, setPendingA] = useState<Point | null>(null);
  const [calibA, setCalibA] = useState<Point | null>(null);
  const [calibB, setCalibB] = useState<Point | null>(null);
  const [knownCmText, setKnownCmText] = useState('');

  const [region, setRegion] = useState<BodyRegion | null>(null);
  const [type, setType] = useState<MeasurementType>('point_to_point');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const imageUrl = view === 'front' ? spec.frontImageUrl : spec.sideImageUrl;
  const calibration = useMemo(
    () => spec.calibrations.find((c) => c.view === view) ?? null,
    [spec.calibrations, view],
  );
  const placed = useMemo(() => placedOn(spec.poms, view), [spec.poms, view]);
  const selected = useMemo(
    () => placed.find((p) => p.pom.id === selectedPomId) ?? null,
    [placed, selectedPomId],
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

  const valueOf = (pom: SpecificationPom): string =>
    `${toDisplay(pom.values[spec.baseSizeLabel]?.valueCm ?? pom.baseValueCm, unit, 'length')}${unit}`;

  const markerStyle = (p: Point): React.CSSProperties => ({
    left: `${p.x * 100}%`, top: `${p.y * 100}%`,
  });

  return (
    <div
      className={`actorws${busy ? ' is-busy' : ''}`}
      data-testid="actor-workspace"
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
        <div className="actorws__group" role="group" aria-label="Actor view">
          {ACTOR_VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              className={`button ${view === v ? 'button--primary' : 'button--ghost'}`}
              aria-pressed={view === v}
              data-testid={`actor-view-${v}`}
              onClick={() => { resetTool(); setTool('select'); setView(v); fitView(); }}
            >
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>

        <div className="actorws__group" role="group" aria-label="Actor tool">
          {(['select', 'measure', 'calibrate'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`button ${tool === t ? 'button--primary' : 'button--ghost'}`}
              aria-pressed={tool === t}
              data-testid={`actor-tool-${t}`}
              disabled={locked || (t !== 'select' && imageUrl === null)}
              onClick={() => chooseTool(t)}
            >
              {t === 'select' ? 'Select' : t === 'measure' ? 'Measure' : 'Calibrate'}
            </button>
          ))}
        </div>

        <div className="actorws__group actorws__group--end" role="group" aria-label="Actor zoom">
          <button
            type="button" className="button button--ghost" data-testid="actor-zoom-out"
            onClick={() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100))}
          >
            −
          </button>
          <span className="actorws__zoom" data-testid="actor-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button" className="button button--ghost" data-testid="actor-zoom-in"
            onClick={() => setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100))}
          >
            +
          </button>
          <button type="button" className="button button--ghost" data-testid="actor-pan-left"
            onClick={() => nudge(-4, 0)}>←</button>
          <button type="button" className="button button--ghost" data-testid="actor-pan-right"
            onClick={() => nudge(4, 0)}>→</button>
          <button type="button" className="button button--ghost" data-testid="actor-fit"
            onClick={fitView}>Fit</button>
        </div>
      </div>

      {/*
        The MEASURE bar carries the Phase 1 semantics — a mark made here is
        created with its type and region already set, exactly as one drawn on
        the sketch grid is. Nothing about the actor workspace reintroduces
        name inference.
      */}
      {tool === 'measure' ? (
        <div className="actorws__prompt" data-testid="actor-measure-bar">
          <label>
            <span className="visually-hidden">Body region</span>
            <select
              className="field__input actorws__select"
              data-testid="actor-region"
              value={region ?? ''}
              onChange={(e) => {
                const next = e.target.value === '' ? null : e.target.value as BodyRegion;
                setRegion(next);
                setType(proposedTypeFor(next));
              }}
            >
              <option value="">Untagged</option>
              {BODY_REGIONS.map((r) => <option key={r} value={r}>{REGION_LABELS[r]}</option>)}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Measurement type</span>
            <select
              className="field__input actorws__select"
              data-testid="actor-type"
              value={type}
              onChange={(e) => setType(e.target.value as MeasurementType)}
            >
              {(Object.keys(TYPE_LABELS) as MeasurementType[]).map((t) => (
                <option key={t} value={t}>{TYPE_LABELS[t]}</option>
              ))}
            </select>
          </label>
          <span className="actorws__hint" data-testid="actor-measure-hint">
            {pendingA === null ? 'Click point A on the actor' : 'Click point B'}
          </span>
        </div>
      ) : null}

      {tool === 'calibrate' ? (
        <div className="actorws__prompt" data-testid="actor-calibrate-bar">
          {calibA === null || calibB === null ? (
            <span className="actorws__hint" data-testid="actor-calibrate-hint">
              {calibA === null
                ? 'Click the first point of something you know the size of'
                : 'Click the second point'}
            </span>
          ) : (
            <>
              <label className="actorws__known">
                <span>Known distance</span>
                <input
                  className="field__input actorws__known-input"
                  data-testid="actor-known-cm"
                  inputMode="decimal"
                  value={knownCmText}
                  placeholder="cm"
                  onChange={(e) => setKnownCmText(e.target.value)}
                />
              </label>
              <button
                type="button" className="button button--primary"
                data-testid="actor-apply-calibration"
                disabled={busy}
                onClick={() => void applyCalibration()}
              >
                Apply calibration
              </button>
              <button type="button" className="button button--ghost" data-testid="actor-cancel-calibration"
                onClick={resetTool}>Start over</button>
            </>
          )}
        </div>
      ) : null}

      <div className="actorws__stage" data-testid="actor-stage">
        {imageUrl === null ? (
          <div className="actorws__empty" data-testid="actor-empty">
            <strong>No {VIEW_LABEL[view]?.toLowerCase()} reference yet</strong>
            <p>
              Upload a photograph of the actor to mark measurements on it. Nothing
              is marked on a reference that is not there.
            </p>
          </div>
        ) : (
          <div
            className={`actorws__frame${tool !== 'select' ? ' is-marking' : ''}`}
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
            />

            <svg
              className="actorws__lines"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {placed.map(({ pom, a, b }) => (
                <line
                  key={pom.id}
                  className={`actorws__line${pom.id === selectedPomId ? ' is-selected' : ''}${
                    pom.measurementType === 'circumference' ? ' is-girth' : ''}`}
                  x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {calibA !== null && calibB !== null ? (
                <line
                  className="actorws__line is-calibration"
                  x1={calibA.x * 100} y1={calibA.y * 100} x2={calibB.x * 100} y2={calibB.y * 100}
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>

            {placed.map(({ pom, a, b }) => {
              const key = pomKey(pom);
              const isSelected = pom.id === selectedPomId;
              return (
                <div key={pom.id} className="actorws__measurement">
                  <button
                    type="button"
                    className={`actorws__marker${isSelected ? ' is-selected' : ''}`}
                    style={markerStyle(a)}
                    data-testid={`actor-point-${key}-a`}
                    data-actor-x={a.x}
                    data-actor-y={a.y}
                    aria-label={`${pom.pomName ?? key} point A`}
                    onClick={(e) => { e.stopPropagation(); onSelectPom(pom.id); }}
                  >
                    <span aria-hidden="true">{pom.startLabel ?? 'A'}</span>
                  </button>
                  <button
                    type="button"
                    className={`actorws__marker${isSelected ? ' is-selected' : ''}`}
                    style={markerStyle(b)}
                    data-testid={`actor-point-${key}-b`}
                    data-actor-x={b.x}
                    data-actor-y={b.y}
                    aria-label={`${pom.pomName ?? key} point B`}
                    onClick={(e) => { e.stopPropagation(); onSelectPom(pom.id); }}
                  >
                    <span aria-hidden="true">{pom.endLabel ?? 'B'}</span>
                  </button>
                  <span
                    className={`actorws__label${isSelected ? ' is-selected' : ''}`}
                    style={markerStyle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })}
                    data-testid={`actor-label-${key}`}
                  >
                    {pom.pomName ?? key}
                    {' '}
                    {valueOf(pom)}
                    {/* A girth is not the distance between its two marks, so
                        the label says which it is rather than letting the line
                        imply a straight span. */}
                    {pom.measurementType === 'circumference'
                      ? <em className="actorws__girth-tag"> girth</em>
                      : null}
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

      <div className="actorws__foot">
        <div className="actorws__photo-actions">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid={`actor-photo-input-${view}`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file !== undefined) void onUploadPhoto(view, file);
            }}
          />
          <button
            type="button" className="button button--ghost"
            data-testid="actor-upload"
            disabled={locked || uploadBusy !== null}
            onClick={() => fileRef.current?.click()}
          >
            {uploadBusy === view
              ? 'Uploading…'
              : imageUrl === null ? `Upload ${VIEW_LABEL[view]?.toLowerCase()} photo` : 'Replace photo'}
          </button>
          {imageUrl !== null ? (
            <button
              type="button" className="button button--ghost"
              data-testid="actor-remove-photo"
              disabled={locked}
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
        <p className="actorws__calibration" data-testid="actor-calibration-state">
          {calibration === null
            ? `${VIEW_LABEL[view]} is not calibrated — marks are stored, but measure 0cm until it is.`
            : `${VIEW_LABEL[view]} calibrated: ${calibration.knownCm}cm reference.`}
        </p>
      </div>

      {error !== null ? (
        <p className="actorws__error" role="alert" data-testid="actor-error">{error}</p>
      ) : null}

      {/* §8 of the brief: what IS this, in one line, when something is chosen. */}
      {selected !== null ? (
        <div className="actorws__selected" data-testid="actor-selected">
          <strong>{selected.pom.pomName ?? pomKey(selected.pom)}</strong>
          <span>{TYPE_LABELS[selected.pom.measurementType]}</span>
          <span>
            {selected.pom.bodyRegion === null
              ? 'No region'
              : `${REGION_LABELS[selected.pom.bodyRegion]} region`}
          </span>
          <span className="actorws__selected-value">{valueOf(selected.pom)}</span>
        </div>
      ) : null}
    </div>
  );
}
