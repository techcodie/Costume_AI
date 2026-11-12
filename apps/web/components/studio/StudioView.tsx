/**
 * ONE VIEW OF THE GARMENT — front, back, or the single picture — with its pins.
 *
 * ── POSITIONS ARE THE IMAGE'S OWN, 0..1 ──
 *
 * Every pointer position is read against the IMAGE ELEMENT's box
 * (`getBoundingClientRect` of the <img>), never the canvas around it. The
 * prototype measured the canvas, so a letterboxed picture moved every pin;
 * this cannot. The frame that holds the image and its markers is the one
 * element zoom and pan transform, so a marker cannot drift off the point it
 * was placed on (ActorReferenceWorkspace's invariant, reused).
 *
 * ── A CLICK OR A DRAG ──
 *
 * Pointer Events with pointer capture, so mouse, pen and touch behave the
 * same. Under 3 CSS pixels of movement is a click (it opens the editor); more
 * is a drag, saved on drop.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

import type { MoodboardImage, MoodboardImageAnnotation } from '../../lib/api';
import { RefreshingImage } from './RefreshingImage';
import { round6, toolForType, type Tool } from './pins';

export interface ViewPin { pin: MoodboardImageAnnotation; number: number }

const DRAG_THRESHOLD_PX = 3;

export function StudioView({
  image, label, pins, selectedPinId, armedTool, draftPoint, zoom, pan, greyscale, instructionsId,
  onPlace, onSelect, onOpenEditor, onMoveEnd, onKeyMove, onDelete, onExpired, onWheel, overlay, pinThreadCounts,
}: {
  image: MoodboardImage;
  label: string | null;
  pins: readonly ViewPin[];
  selectedPinId: string | null;
  armedTool: Tool | null;
  draftPoint: { x: number; y: number } | null;
  zoom: number;
  pan: { x: number; y: number };
  greyscale: boolean;
  instructionsId: string;
  onPlace: (point: { x: number; y: number }) => void;
  onSelect: (pinId: string) => void;
  onOpenEditor: (pinId: string) => void;
  onMoveEnd: (pinId: string, from: { x: number; y: number }, to: { x: number; y: number }) => void;
  onKeyMove: (pinId: string, dx: number, dy: number) => void;
  onDelete: (pinId: string) => void;
  onExpired: () => Promise<void>;
  onWheel: (event: WheelEvent) => void;
  overlay?: React.ReactNode;
  /** Comment threads per pin id, shown as a small count on the marker. */
  pinThreadCounts?: ReadonlyMap<string, number>;
}): React.ReactElement {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [ghost, setGhost] = useState<{ left: number; top: number } | null>(null);
  // The picture's own aspect, read once it loads. The frame is sized from it
  // so the picture fills its viewport (contain) while the frame still hugs
  // the picture exactly — markers are in percent of the frame.
  const [aspect, setAspect] = useState<number | null>(null);
  const [drag, setDrag] = useState<{
    pinId: string; startX: number; startY: number; from: { x: number; y: number };
    at: { x: number; y: number }; moving: boolean;
  } | null>(null);

  // Wheel needs a non-passive listener to stop the page scrolling while it zooms.
  useEffect(() => {
    const el = viewportRef.current;
    if (el === null) return undefined;
    const handler = (e: WheelEvent): void => onWheel(e);
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [onWheel]);

  useEffect(() => { if (armedTool === null) setGhost(null); }, [armedTool]);

  // A server-rendered picture can finish loading before React attaches
  // `onLoad`; read its size from the element when that happened.
  useEffect(() => {
    const el = imgRef.current;
    if (el !== null && el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) {
      setAspect(el.naturalWidth / el.naturalHeight);
    }
  }, [image.url]);

  /** The only place a pixel becomes a stored number. */
  const toImage = (clientX: number, clientY: number): { x: number; y: number; inside: boolean } | null => {
    const rect = imgRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0 || rect.height === 0) return null;
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    // A click up to 1.5 CSS px past an edge is a click ON the edge: pointer
    // positions are whole pixels and the picture's box rarely is.
    const slack = 1.5;
    const inside = clientX >= rect.left - slack && clientX <= rect.right + slack
      && clientY >= rect.top - slack && clientY <= rect.bottom + slack;
    return { x: round6(x), y: round6(y), inside };
  };

  return (
    <figure className="studio__view" data-testid="studio-view" data-image-id={image.id} data-view={label?.toLowerCase() ?? 'single'}>
      {label !== null ? <figcaption className="studio__view-label">{label}</figcaption> : null}
      <div
        ref={viewportRef}
        className={`studio__viewport${armedTool !== null ? ' is-placing' : ''}`}
        data-testid="studio-viewport"
        tabIndex={armedTool !== null ? 0 : -1}
        aria-label={armedTool !== null ? `${label ?? 'Picture'}: press Enter to place a ${armedTool.label.toLowerCase()} pin in the centre` : undefined}
        onPointerMove={(e) => {
          if (armedTool === null || viewportRef.current === null) return;
          const box = viewportRef.current.getBoundingClientRect();
          setGhost({ left: e.clientX - box.left, top: e.clientY - box.top });
        }}
        onPointerLeave={() => setGhost(null)}
        onClick={(e) => {
          if (armedTool === null) return;
          const point = toImage(e.clientX, e.clientY);
          if (point === null || !point.inside) return;
          onPlace({ x: point.x, y: point.y });
        }}
        onKeyDown={(e) => {
          if (armedTool !== null && e.key === 'Enter' && e.target === e.currentTarget) {
            e.preventDefault();
            onPlace({ x: 0.5, y: 0.5 });
          }
        }}
      >
        <div
          className="studio__frame"
          data-testid="studio-frame"
          data-ready={aspect !== null}
          style={{
            transform: `scale(${zoom}) translate(${pan.x}%, ${pan.y}%)`,
            ...(aspect === null ? {} : { width: `min(100cqw, calc(100cqh * ${aspect}))` }),
          }}
        >
          <RefreshingImage
            src={image.available ? image.url : null}
            alt={`${label === null ? 'The reference picture' : `${label} view`} of ${image.sourceTitle ?? 'this reference'}`}
            className={`studio__image${greyscale ? ' is-greyscale' : ''}`}
            testId="studio-image"
            imgRef={(el) => { imgRef.current = el; }}
            onExpired={onExpired}
            onLoad={() => {
              const el = imgRef.current;
              if (el !== null && el.naturalWidth > 0 && el.naturalHeight > 0) setAspect(el.naturalWidth / el.naturalHeight);
            }}
          />
          {armedTool !== null ? <span className="studio__dim" aria-hidden="true" /> : null}
          {pins.map(({ pin, number }) => {
            const tool = toolForType(pin.type);
            const live = drag?.pinId === pin.id ? drag.at : { x: pin.x, y: pin.y };
            const selected = selectedPinId === pin.id;
            return (
              <span key={pin.id} className="studio__marker-wrap" style={{ left: `${live.x * 100}%`, top: `${live.y * 100}%` }}>
                <button
                  type="button"
                  className={`studio__marker${selected ? ' is-selected' : ''}`}
                  data-testid="studio-pin-marker"
                  data-annotation-id={pin.id}
                  style={{ background: tool.colourVar }}
                  aria-roledescription="draggable"
                  aria-describedby={instructionsId}
                  aria-pressed={selected}
                  aria-label={`Pin ${number}: ${pin.label} — ${pin.comment}`}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    if (armedTool !== null) return;
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag({ pinId: pin.id, startX: e.clientX, startY: e.clientY, from: { x: pin.x, y: pin.y }, at: { x: pin.x, y: pin.y }, moving: false });
                  }}
                  onPointerMove={(e) => {
                    if (drag?.pinId !== pin.id) return;
                    const moving = drag.moving
                      || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= DRAG_THRESHOLD_PX;
                    if (!moving) return;
                    const point = toImage(e.clientX, e.clientY);
                    if (point === null) return;
                    setDrag({ ...drag, moving: true, at: { x: point.x, y: point.y } });
                  }}
                  onPointerUp={(e) => {
                    if (drag?.pinId !== pin.id) return;
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    const done = drag;
                    setDrag(null);
                    if (done.moving) onMoveEnd(pin.id, done.from, done.at);
                    else { onSelect(pin.id); onOpenEditor(pin.id); }
                  }}
                  onPointerCancel={() => setDrag(null)}
                  onFocus={() => onSelect(pin.id)}
                  onKeyDown={(e) => {
                    const step = e.shiftKey ? 0.05 : 0.01;
                    const moves: Record<string, [number, number]> = {
                      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
                    };
                    const move = moves[e.key];
                    if (move !== undefined) { e.preventDefault(); onKeyMove(pin.id, move[0], move[1]); return; }
                    if (e.key === 'Enter') { e.preventDefault(); onOpenEditor(pin.id); return; }
                    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onDelete(pin.id); }
                  }}
                >
                  {number}
                </button>
                {(pinThreadCounts?.get(pin.id) ?? 0) > 0 ? (
                  <span className="studio__marker-count" data-testid="studio-pin-thread-count" aria-label={`${pinThreadCounts?.get(pin.id) ?? 0} comment threads`}>
                    {pinThreadCounts?.get(pin.id)}
                  </span>
                ) : null}
                <span className="studio__tip" aria-hidden="true">
                  <b>{pin.label}</b> {pin.comment}
                </span>
              </span>
            );
          })}
          {draftPoint !== null && armedTool === null ? (
            <span className="studio__marker-wrap" style={{ left: `${draftPoint.x * 100}%`, top: `${draftPoint.y * 100}%` }}>
              <span className="studio__marker is-draft" data-testid="studio-draft-marker" aria-hidden="true">+</span>
            </span>
          ) : null}
          {overlay}
        </div>
        {armedTool !== null && ghost !== null ? (
          <span
            className="studio__ghost"
            data-testid="studio-ghost"
            aria-hidden="true"
            style={{ left: ghost.left, top: ghost.top, background: armedTool.colourVar }}
          />
        ) : null}
      </div>
    </figure>
  );
}
