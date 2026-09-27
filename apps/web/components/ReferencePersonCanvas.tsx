'use client';

/**
 * ══ THE REFERENCE, WITH MARKS ON IT — PHASE 9 ══
 *
 * The reference image, the Phase 1 landmarks placed on it by hand, the two ends
 * of its stature, and the face region kept out of all of that.
 *
 * ── IT DRAWS AND IT READS A POINTER. IT DOES NOT ANALYSE ──
 *
 * There is no canvas here, no `getImageData`, no detector and no model: the
 * image is an `<img>`, and every mark is where a person put it. The only thing
 * read off the picture is its natural size, which is reported upward because a
 * horizontal span cannot be compared with a vertical one without it. A test
 * holds this file to that by reading its source.
 *
 * ── THE COORDINATE GUARANTEE IS THE WORKSPACE'S, REUSED ──
 *
 * Same construction as the photo surface and the body-point canvas next door:
 * ONE relative frame that shrink-wraps the image, markers at PERCENTAGE offsets
 * inside it, and the SVG on `viewBox="0 0 100 100"` with
 * `preserveAspectRatio="none"`. A percentage offset cannot be separated from the
 * image by a resize, so a mark stays on the shoulder it was placed on.
 *
 * ── AND IT IS NOT A SECOND BODY ──
 *
 * Nothing here is drawn from a measurement, and nothing it writes reaches the
 * body model. The marks describe the PICTURE; the body is drawn beside this,
 * from the measurements, by `BodyPointCanvas`. Dragging a mark here changes a
 * proportion a person may then apply — and until they do, it changes nothing.
 */
import { useCallback, useRef, useState } from 'react';

import {
  BODY_POINTS, bodyPoint, centreLineX, symmetryHolds,
  type BodyPointId, type Vec2,
} from '../lib/body-points';
import {
  markName, moveReferenceLevel, moveReferencePoint,
  type ReferenceLevel, type ReferenceMark, type ReferenceMarks,
} from '../lib/body-reference';
import { moveFaceRegion, type FaceRegion } from '../lib/reference-face';

/**
 * TWO OPERATIONS, AND THEY ARE ABOUT DIFFERENT THINGS.
 *
 *   mark  where this person's body is in the picture — what proportions are
 *         read from
 *   face  where this person's FACE is — what proportions are read from never,
 *         and what a later phase would mask
 *
 * Separate tools because the face sits on top of the head, where the crown mark
 * also is, and one handle would have to guess which of the two a drag meant.
 */
export type ReferenceTool = 'mark' | 'face';

/** One arrow-key press, in normalised units — the same nudge the landmarks and
 * the photograph's markers use, so no two sets of handles on one screen move by
 * different amounts. */
const NUDGE = 0.005;

const ARROW_STEP: Readonly<Record<string, Vec2>> = {
  ArrowLeft: { x: -NUDGE, y: 0 }, ArrowRight: { x: NUDGE, y: 0 },
  ArrowUp: { x: 0, y: -NUDGE }, ArrowDown: { x: 0, y: NUDGE },
};

function markerStyle(at: Vec2): React.CSSProperties {
  return { left: `${at.x * 100}%`, top: `${at.y * 100}%` };
}

type Carrying =
  | { kind: 'point'; id: BodyPointId }
  | { kind: 'level'; level: ReferenceLevel }
  | { kind: 'face' };

export interface ReferencePersonCanvasProps {
  imageUrl: string;
  /** What the image is, in the person's own words — so the alt text says
   * whose picture this is rather than implying it is the actor's. */
  alt: string;
  marks: ReferenceMarks;
  onMarks: (next: ReferenceMarks) => void;
  /** Null until the image's proportions are known, which is the only thing
   * that places a face by default. */
  face: FaceRegion | null;
  onFace: (next: FaceRegion) => void;
  tool: ReferenceTool;
  selected: ReferenceMark | null;
  onSelect: (mark: ReferenceMark | null) => void;
  readOnly: boolean;
  /** The image's natural width over its natural height. Reported up because
   * the proportions cannot be read without it. */
  onAspect: (aspect: number) => void;
  /** What the excluded region is called on this picture: the face from the
   * front, the back of the head from behind. Either way no measurement uses it. */
  faceLabel?: string;
  /** The picture failed to load — a stored picture's short-lived URL may have
   * expired while the tab sat elsewhere. The workspace decides what to do. */
  onImageError?: () => void;
}

export function ReferencePersonCanvas({
  imageUrl, alt, marks, onMarks, face, onFace, tool, selected, onSelect, readOnly, onAspect,
  faceLabel = 'Face', onImageError,
}: ReferencePersonCanvasProps): React.ReactElement {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [carrying, setCarrying] = useState<Carrying | null>(null);
  const [hovered, setHovered] = useState<ReferenceMark | null>(null);

  const centre = centreLineX(marks.points);
  const placed = new Set<ReferenceMark>(marks.placed);

  /** Screen -> normalised, against the frame's own live box. The only place a
   * pixel becomes a stored number, for a click and for every frame of a drag. */
  const toFrameSpace = useCallback((clientX: number, clientY: number): Vec2 | null => {
    const frame = frameRef.current;
    if (frame === null) return null;
    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }, []);

  const moveTo = useCallback((what: Carrying, at: Vec2) => {
    if (readOnly) return;
    if (what.kind === 'point') { onMarks(moveReferencePoint(marks, what.id, at)); return; }
    if (what.kind === 'level') { onMarks(moveReferenceLevel(marks, what.level, at.y)); return; }
    if (face !== null) onFace(moveFaceRegion(face, at));
  }, [readOnly, marks, onMarks, face, onFace]);

  const start = useCallback((e: React.PointerEvent<HTMLElement>, what: Carrying, mark: ReferenceMark | null) => {
    if (readOnly) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (mark !== null) onSelect(mark);
    setCarrying(what);
  }, [readOnly, onSelect]);

  const move = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (carrying === null) return;
    const at = toFrameSpace(e.clientX, e.clientY);
    if (at === null) return;
    /* Committed on every move, as the body canvas commits a landmark drag: a
       partner that only catches up on release is a symmetry nobody can see
       themselves getting right. */
    moveTo(carrying, at);
  }, [carrying, toFrameSpace, moveTo]);

  const end = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (carrying === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setCarrying(null);
  }, [carrying]);

  const nudge = useCallback((e: React.KeyboardEvent<HTMLElement>, what: Carrying, from: Vec2) => {
    if (readOnly) return;
    const step = ARROW_STEP[e.key];
    if (step === undefined) return;
    e.preventDefault();
    moveTo(what, { x: from.x + step.x, y: from.y + step.y });
  }, [readOnly, moveTo]);

  /**
   * THE MARKS, PUBLISHED AS THIS SURFACE HOLDS THEM.
   *
   * The same convention as `data-points` and `data-warp` elsewhere in this
   * workspace: an assertion about the state should read the state rather than
   * re-derive it from pixels and become a test of the renderer.
   */
  const model = JSON.stringify({
    centreX: centre,
    crownY: marks.crownY,
    floorY: marks.floorY,
    stature: Number((marks.floorY - marks.crownY).toFixed(6)),
    placed: marks.placed,
    symmetric: symmetryHolds(marks.points),
    points: BODY_POINTS.map((p) => ({
      id: p.id, name: p.displayName, side: p.side, origin: p.origin,
      placed: placed.has(p.id), x: marks.points[p.id].x, y: marks.points[p.id].y,
    })),
  });

  const levelHandle = (level: ReferenceLevel, y: number, label: string): React.ReactElement => (
    <button
      type="button"
      className={`bodyref__level-handle${selected === level ? ' is-selected' : ''}`
        + `${placed.has(level) ? ' is-placed' : ''}`}
      style={markerStyle({ x: centre, y })}
      data-testid={`reference-level-${level}`}
      data-level-y={y}
      data-placed={placed.has(level)}
      aria-pressed={selected === level}
      aria-label={`${label} on the reference. Arrow keys move it.`}
      disabled={readOnly || tool !== 'mark'}
      onPointerDown={(e) => start(e, { kind: 'level', level }, level)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => nudge(e, { kind: 'level', level }, { x: centre, y })}
      onClick={(e) => { e.stopPropagation(); onSelect(level); }}
    >
      <span className="bodyref__level-name" aria-hidden="true">{label}</span>
    </button>
  );

  return (
    <div
      className="bodyref__canvas"
      data-testid="reference-canvas"
      data-marks={model}
      data-face={face === null ? '' : JSON.stringify(face)}
      data-tool={tool}
    >
      <div
        className={`actorws__frame bodyref__frame${carrying !== null ? ' is-dragging' : ''}`}
        data-testid="reference-frame"
        ref={frameRef}
      >
        <img
          className="actorws__image"
          data-testid="reference-image"
          src={imageUrl}
          alt={alt}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalHeight > 0) onAspect(img.naturalWidth / img.naturalHeight);
          }}
          onError={onImageError}
        />

        <svg
          className="actorws__lines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* The axis the symmetry is measured against — the same hairline the
              body canvas draws, for the same reason. */}
          <line
            className="bodypt__axis"
            data-testid="reference-centre-line"
            x1={centre * 100} y1={0} x2={centre * 100} y2={100}
            vectorEffect="non-scaling-stroke"
          />
          {/* The stature: the two levels every proportion is divided by, drawn
              across the picture so it is obvious what they are ends OF. */}
          {(['crown', 'floor'] as const).map((level) => (
            <line
              key={level}
              className="bodyref__level"
              data-testid={`reference-level-line-${level}`}
              x1={0} y1={(level === 'crown' ? marks.crownY : marks.floorY) * 100}
              x2={100} y2={(level === 'crown' ? marks.crownY : marks.floorY) * 100}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* The face region: outlined, never filled over — this surface does
              not hide a face, it only says which part of the picture is one. */}
          {face !== null ? (
            <ellipse
              className="bodyref__face"
              data-testid="reference-face-outline"
              cx={face.cx * 100} cy={face.cy * 100} rx={face.rx * 100} ry={face.ry * 100}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        {levelHandle('crown', marks.crownY, 'Top of head')}
        {levelHandle('floor', marks.floorY, 'Floor')}

        {BODY_POINTS.map((p) => {
          const at = marks.points[p.id];
          const isPlaced = placed.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className={[
                'bodypt__point',
                `bodypt__point--${p.region}`,
                'bodyref__point',
                isPlaced ? 'is-placed' : '',
                selected === p.id ? 'is-selected' : '',
                carrying !== null && carrying.kind === 'point' && carrying.id === p.id ? 'is-dragging' : '',
              ].filter((c) => c !== '').join(' ')}
              style={markerStyle(at)}
              data-testid={`reference-point-${p.id}`}
              data-point-x={at.x}
              data-point-y={at.y}
              data-placed={isPlaced}
              aria-pressed={selected === p.id}
              /* The same name Body Points gives this landmark, said to be ON
                 THE REFERENCE — one vocabulary, and no doubt about which
                 picture a mark belongs to. And whether it has been placed:
                 an unplaced mark is not read, which a person who cannot see
                 the marker's fill has no other way to learn. */
              aria-label={`${markName(p.id)} on the reference`
                + `${isPlaced ? '' : ', not placed yet'}. Arrow keys move it.`}
              disabled={readOnly || tool !== 'mark' || !bodyPoint(p.id).movable}
              onPointerDown={(e) => start(e, { kind: 'point', id: p.id }, p.id)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              onPointerEnter={() => setHovered(p.id)}
              onPointerLeave={() => setHovered((h) => (h === p.id ? null : h))}
              onFocus={() => setHovered(p.id)}
              onBlur={() => setHovered((h) => (h === p.id ? null : h))}
              onKeyDown={(e) => nudge(e, { kind: 'point', id: p.id }, at)}
              onClick={(e) => { e.stopPropagation(); onSelect(p.id); }}
            >
              <span
                className={`bodypt__name bodypt__name--${p.side}`}
                aria-hidden="true"
                hidden={!(selected === p.id || hovered === p.id)}
              >
                {markName(p.id)}
              </span>
            </button>
          );
        })}

        {/* THE FACE HANDLE. A handle only under its own tool, so a drag across
            the head cannot mean two things at once. */}
        {face !== null ? (
          <button
            type="button"
            className={`bodyref__face-handle${carrying !== null && carrying.kind === 'face' ? ' is-dragging' : ''}`}
            style={markerStyle({ x: face.cx, y: face.cy })}
            data-testid="reference-face-handle"
            data-face-x={face.cx}
            data-face-y={face.cy}
            aria-label="Face region on the reference. Not used for any measurement. Arrow keys move it."
            disabled={readOnly || tool !== 'face'}
            onPointerDown={(e) => start(e, { kind: 'face' }, null)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => nudge(e, { kind: 'face' }, { x: face.cx, y: face.cy })}
          >
            <span className="bodyref__face-name" aria-hidden="true">{faceLabel}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
