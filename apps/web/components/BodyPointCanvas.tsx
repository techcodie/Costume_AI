/**
 * ══ THE ANATOMICAL POINTS, ON THE REFERENCE ══
 *
 * `lib/body-points.ts` is the model — the landmarks, the axis, the symmetry
 * relation and the skeleton. This file is the only thing that draws them and
 * the only thing that turns a pointer into a coordinate. It holds no geometry
 * of its own: every position on screen comes from `positions`, and every line
 * comes from `POINT_CONNECTIONS`, which is derived from the parents rather than
 * listed beside them.
 *
 * ── THE COORDINATE GUARANTEE IS THE WORKSPACE'S, REUSED ──
 *
 * Same construction as the photo frame next door, for the same reason: one
 * `position: relative` frame that shrink-wraps the image, markers at PERCENTAGE
 * offsets inside it, and the SVG on `viewBox="0 0 100 100"` with
 * `preserveAspectRatio="none"`. A percentage offset does not care how large the
 * frame is rendered, so a resize, a zoom or a different display cannot move a
 * landmark off the body it was placed on — and `data-point-x` keeps reading the
 * same normalised number while the pixel underneath it changes, which is the
 * property the model claims and the one worth testing.
 *
 * ── WHAT IT DOES NOT DO ──
 *
 * It does not deform anything. Phase 1 is the point state; the photograph
 * projection in `ActorBodySimulator` is untouched and unaware of this file.
 * Nothing here is persisted either — there is no API call, and the surface says
 * so rather than leaving a person to discover it after a reload. A save that
 * looks like it happened and did not is the failure this repo names in several
 * other places, and a Phase 1 that stays quiet about it would be the same
 * mistake with no code in it.
 */
'use client';

import { useCallback, useRef, useState } from 'react';

import {
  BODY_POINTS, POINT_CONNECTIONS, bodyPoint, centreLineX, movePoint, partnerOf,
  symmetryHolds, type BodyPointId, type BodyPointPositions, type Vec2,
} from '../lib/body-points';

/** One arrow-key press, in normalised units — the same nudge the actor
 * workspace's own markers use, so two sets of handles on one screen do not
 * move by different amounts. */
const NUDGE = 0.005;

function markerStyle(at: Vec2): React.CSSProperties {
  return { left: `${at.x * 100}%`, top: `${at.y * 100}%` };
}

export interface BodyPointCanvasProps {
  /** The reference the points are placed on. A photograph when one is
   * uploaded, the stand-in figure otherwise — and the caller says which, so
   * this surface can too rather than captioning a drawing as a photograph. */
  imageUrl: string;
  isPhotograph: boolean;
  viewLabel: string;
  positions: BodyPointPositions;
  onChange: (positions: BodyPointPositions) => void;
  selectedId: BodyPointId | null;
  onSelect: (id: BodyPointId | null) => void;
  readOnly?: boolean;
  zoom: number;
  pan: Vec2;
}

export function BodyPointCanvas({
  imageUrl, isPhotograph, viewLabel, positions, onChange,
  selectedId, onSelect, readOnly = false, zoom, pan,
}: BodyPointCanvasProps): React.ReactElement {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<BodyPointId | null>(null);
  /** Which point the pointer is over, so a name can appear without every name
   * being on screen at once. */
  const [hovered, setHovered] = useState<BodyPointId | null>(null);

  /**
   * Screen -> normalised. The only place a pixel becomes a model number.
   *
   * It divides by the frame's own live box, which already includes the zoom
   * transform, so the answer is the same at any magnification — there is no
   * scale factor to remember to apply and therefore none to forget.
   */
  const toFrameSpace = useCallback((clientX: number, clientY: number): Vec2 | null => {
    const frame = frameRef.current;
    if (frame === null) return null;
    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }, []);

  const startDrag = useCallback((e: React.PointerEvent<HTMLElement>, id: BodyPointId) => {
    if (readOnly || !bodyPoint(id).movable) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect(id);
    setDragging(id);
  }, [readOnly, onSelect]);

  const moveDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (dragging === null) return;
    const at = toFrameSpace(e.clientX, e.clientY);
    if (at === null) return;
    /* Committed on every move rather than held locally and written on release.
       The partner has to travel WITH the point being dragged — a symmetry that
       only appears when the mouse goes up is a symmetry a person cannot see
       themselves getting right. */
    onChange(movePoint(positions, dragging, at));
  }, [dragging, toFrameSpace, onChange, positions]);

  const endDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (dragging === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(null);
  }, [dragging]);

  const nudge = useCallback((e: React.KeyboardEvent<HTMLElement>, id: BodyPointId) => {
    if (readOnly) return;
    const step: Record<string, Vec2> = {
      ArrowLeft: { x: -NUDGE, y: 0 }, ArrowRight: { x: NUDGE, y: 0 },
      ArrowUp: { x: 0, y: -NUDGE }, ArrowDown: { x: 0, y: NUDGE },
    };
    const delta = step[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const at = positions[id];
    onChange(movePoint(positions, id, { x: at.x + delta.x, y: at.y + delta.y }));
  }, [readOnly, positions, onChange]);

  const centre = centreLineX(positions);

  /**
   * THE MODEL, PUBLISHED AS THE COMPONENT DECIDED IT.
   *
   * The same convention as `data-warp` and `data-metrics` elsewhere in this
   * workspace, and for the same reason: an assertion about the point state
   * should read the state, not re-derive it from rendered pixels and then be a
   * test of the renderer instead. The drawing is asserted separately, by
   * reading a marker's own box — the two answer different questions and a
   * surface that decided correctly and drew nothing would satisfy only this
   * one.
   */
  const model = JSON.stringify({
    centreX: centre,
    symmetric: symmetryHolds(positions),
    points: BODY_POINTS.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      region: p.region,
      side: p.side,
      origin: p.origin,
      movable: p.movable,
      symmetryGroup: p.symmetryGroup,
      partner: partnerOf(p.id),
      parent: p.parent,
      measurementRegion: p.measurementRegion,
      x: positions[p.id].x,
      y: positions[p.id].y,
    })),
    connections: POINT_CONNECTIONS,
  });

  return (
    <div className="bodypt" data-testid="body-point-canvas" data-points={model}>
      <div
        className={`actorws__frame bodypt__frame${dragging !== null ? ' is-dragging' : ''}`}
        data-testid="body-point-frame"
        ref={frameRef}
        style={{ transform: `scale(${zoom}) translate(${pan.x}%, ${pan.y}%)` }}
      >
        <img
          className="actorws__image"
          src={imageUrl}
          alt={`${isPhotograph ? 'Actor reference' : 'Stand-in figure'}, ${viewLabel.toLowerCase()} view`}
          draggable={false}
        />

        <svg
          className="actorws__lines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/*
            THE AXIS, DRAWN QUIETLY.
            It is the reference every symmetric edit is measured against, so it
            has to be visible; it is not the subject of the screen, so it is a
            hairline rather than a rule. Full height, because an axis that
            stopped at the topmost and bottommost landmark would move whenever
            somebody dragged one.
          */}
          <line
            className="bodypt__axis"
            data-testid="body-point-centre-line"
            data-centre-x={centre}
            x1={centre * 100} y1={0} x2={centre * 100} y2={100}
            vectorEffect="non-scaling-stroke"
          />
          {POINT_CONNECTIONS.map((c) => {
            const a = positions[c.from];
            const b = positions[c.to];
            return (
              <line
                key={`${c.from}->${c.to}`}
                className="bodypt__bone"
                data-testid={`body-point-link-${c.from}-${c.to}`}
                x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>

        {BODY_POINTS.map((p) => {
          const at = positions[p.id];
          const isSelected = p.id === selectedId;
          const partner = partnerOf(p.id);
          /* A partner is shown as related only while one of the pair is in
             play. Marking all eight pairs permanently would be sixteen
             highlighted markers, which says nothing about any of them. */
          const isPartner = partner !== null
            && (partner === selectedId || partner === hovered || partner === dragging);
          return (
            <button
              key={p.id}
              type="button"
              className={[
                'bodypt__point',
                `bodypt__point--${p.region}`,
                isSelected ? 'is-selected' : '',
                isPartner ? 'is-partner' : '',
                dragging === p.id ? 'is-dragging' : '',
              ].filter((c) => c !== '').join(' ')}
              style={markerStyle(at)}
              data-testid={`body-point-${p.id}`}
              data-point-id={p.id}
              data-point-x={at.x}
              data-point-y={at.y}
              data-point-side={p.side}
              aria-pressed={isSelected}
              /* The accessible name is the SAME name the label renders — two
                 spellings of one fact is what this repo bans everywhere else,
                 and an accessible name is the rendering nobody sighted checks. */
              aria-label={`${p.displayName}. Arrow keys move it.`}
              disabled={readOnly}
              onPointerDown={(e) => startDrag(e, p.id)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onPointerEnter={() => setHovered(p.id)}
              onPointerLeave={() => setHovered((h) => (h === p.id ? null : h))}
              onFocus={() => setHovered(p.id)}
              onBlur={() => setHovered((h) => (h === p.id ? null : h))}
              onKeyDown={(e) => nudge(e, p.id)}
              onClick={(e) => { e.stopPropagation(); onSelect(p.id); }}
            >
              {/* Named on selection, hover or focus — not permanently.
                  Twenty-two labels at once would cover the body they describe.

                  A sided landmark names itself OUTBOARD, away from the centre
                  line. Centred above the marker put "Left shoulder" across the
                  figure's head, which is the one place a label must not go —
                  found by looking at the surface, not by reading it. */}
              <span
                className={`bodypt__name bodypt__name--${p.side}`}
                data-testid={`body-point-name-${p.id}`}
                aria-hidden="true"
                hidden={!(isSelected || hovered === p.id)}
              >
                {p.displayName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
