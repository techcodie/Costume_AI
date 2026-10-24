/**
 * ══ THE DESIGN, ON THE GARMENT ══
 *
 * ── WHAT MAKES IT SIT IN THE CLOTH INSTEAD OF ON TOP OF IT ──
 *
 * Pasting a picture onto a picture of a shirt looks exactly like what it is,
 * and no amount of care with position and scale fixes it — the giveaway is not
 * geometry, it is that the garment's own light stops at the edge of the pasted
 * rectangle. So the garment is drawn TWICE:
 *
 *   1. the garment;
 *   2. a shadow in the shape of the stitching, offset and softened, which is
 *      what gives the work thickness;
 *   3. the stitches;
 *   4. THE GARMENT AGAIN, in `multiply`, at low opacity.
 *
 * Step 4 is the one that matters. Every fold, every shadow under the sleeve
 * and the fall-off at the body's edge is re-applied OVER the thread, so the
 * cloth's light crosses the design instead of stopping at it. Drawn on a
 * curve, the motif darkens where the curve turns away — which is what a person
 * is reading when they say something looks stitched on.
 *
 * The placement is stored in FRACTIONS of the garment frame, so the same saved
 * design lands in the same place whether it is drawn here at 400px or exported
 * at 1600.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { renderStitchedLayer } from './EmbroideryCanvas';
import type { Placement, PlacementGeometry, StitchPlan } from '../lib/embroidery';
import {
  DEFAULT_GARMENT, garmentSrc, type GarmentAssetKey, type GarmentSide,
} from '../lib/garment-assets';

/**
 * WHICH SIDE OF THE GARMENT THE GUIDE SHOWS, and WHICH GARMENT.
 *
 * A placement is a production instruction, not decoration. Showing a motif on
 * the front while the saved instruction says "back" tells a costume
 * department something untrue about the garment they are about to make, so
 * the preset and the picture read from the same fact.
 *
 * The side type and the surface catalogue both live in `lib/garment-assets`
 * now — a component is the wrong place for a vocabulary the API and the tests
 * also have to agree with. Re-exported here so the existing importers keep
 * working unchanged.
 */
export type { GarmentSide } from '../lib/garment-assets';

/**
 * Paint one composed frame — garment, shadow, stitches, garment again.
 *
 * Exported and free of React on purpose: the export writes the SAME function
 * to an offscreen canvas at a larger size, so what downloads is what was on
 * screen rather than a second implementation that has to be kept in step.
 */
export function composeOnGarment(
  ctx: CanvasRenderingContext2D,
  garment: HTMLImageElement,
  plan: StitchPlan | null,
  placement: PlacementGeometry,
  w: number,
  h: number,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(garment, 0, 0, w, h);
  if (plan === null || plan.stitches.length === 0) return;

  /* The design's own box, scaled against the garment's WIDTH so a wide motif
     and a tall one at the same "scale" read as the same size across the
     chest — which is how a costume department talks about it. */
  const target = w * placement.scale;
  const scale = target / plan.width;
  const cx = w * placement.x;
  const cy = h * placement.y;

  /* RESTRUCTURED, PHASE 54 -- the design (shadow, stitches, and the
     cloth-light pass below) is now built on its own blank `layer` canvas,
     composited onto `ctx` once at the end. `ctx` already carries the
     finished, untouched garment (drawn above); nothing below ever draws
     into it directly, so garment colour and every region override stay
     byte-identical to before this design existed -- the separate layer
     alone is not what makes that true, though; see the mask below for the
     part that actually does.

     A FIRST VERSION OF THIS COMMENT CLAIMED `multiply` against a fully
     transparent destination produces a transparent result, so a separate
     blank layer alone would keep the multiply-shadow pass scoped to the
     design's own footprint. THAT IS WRONG, and it shipped briefly before
     being caught by this file's own regression test: measured directly
     (`ctx.globalCompositeOperation = 'multiply'` at alpha 0.3 over an
     EMPTY destination), the result is `rgba(126,126,126,77)`, not
     transparent -- the canvas spec's separable-blend-mode maths still
     produces a visible, if faint, result from an empty backdrop. Print's
     own fix (`composePrintOnGarment`) was never actually protected by
     "transparent produces nothing" either; it happened to be invisible
     there only because that faint wash composites the garment back onto
     an export that already shows the SAME garment underneath, so a
     low-alpha self-blend reads as noise. A hoodie's hood-colour override
     is a DIFFERENT colour from the body right next to it, so the same
     faint, blurred wash reads as a measurable colour shift there instead
     -- exactly the regression this file's own test caught a second time.

     THE ACTUAL FIX: capture the design's own shape (shadow + stitches,
     before the multiply pass touches anything) as a mask, run the multiply
     -shadow pass as before, then `destination-in` against that mask to
     discard whatever the multiply pass painted OUTSIDE the design's own
     footprint -- the faint wash included. This is a real clip, not an
     incidental one; the design's own shape is also the ONLY footprint the
     multiply pass needs, so nothing of intent is lost by removing
     everything else it unintentionally painted. */
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext('2d');
  if (lctx === null) return;

  /* Stitched ONCE, drawn twice. The shadow and the work are the same pixels
     at different offsets, so building the layer per pass would be doing the
     expensive half of the job for a blur nobody looks at directly. */
  const stitched = renderStitchedLayer(plan, scale);
  const paint = (): void => {
    lctx.save();
    lctx.translate(cx, cy);
    lctx.rotate((placement.rotation * Math.PI) / 180);
    lctx.drawImage(stitched, -stitched.width / 2, -stitched.height / 2);
    lctx.restore();
  };

  /* 2 · the work has thickness, so it throws a shadow onto the cloth */
  lctx.save();
  lctx.globalAlpha = 0.4;
  lctx.filter = 'blur(3px)';
  lctx.translate(2.5, 3);
  paint();
  lctx.restore();

  /* 3 · the stitches */
  paint();

  /* THE MASK -- a snapshot of the design's own shape (shadow + stitches)
     taken NOW, before the multiply pass below paints anything else onto
     `layer`. This is what the final `destination-in` clips back to. */
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (mctx === null) return;
  mctx.drawImage(layer, 0, 0);

  /* 4 · THE CLOTH'S LIGHT, BACK OVER THE TOP -- LUMINANCE ONLY, NEVER HUE.
     A straight multiply of the full-colour garment tints every thread
     toward the GARMENT'S OWN colour, not just its shading: measured on a
     real red garment photo, a white thread read back as rgb(211,156,156)
     -- a 55-point gap between the red channel and green/blue, a visible
     pink cast on what the artwork actually asked for as white. The same
     measurement on a near-neutral black garment showed no such gap (every
     channel moved together), which is why this went unnoticed there: the
     defect is specifically proportional to how SATURATED the garment's own
     colour is, invisible on white or black and worst on a strongly
     saturated colour.
     `grayscale(1)` desaturates the re-applied copy before the multiply, so
     folds/shadows/highlights still cross the design (the whole reason this
     pass exists) while the garment's own HUE never reaches the thread.
     Verified: the same white-thread sample on the same red garment now
     reads rgb(170,168,162) -- channels within 8 of each other, the near
     -neutral shift the black garment already showed, not a colour shift.

     SOFTENED, PHASE 54 -- the real-photo ghosting `composePrintOnGarment`
     found and fixed in Phase 53 reproduces here too, confirmed directly: a
     real embroidery pipeline (the actual `sampleArtwork`/`dominantColours`/
     `buildRegions`/`buildPlan`/`renderStitchedLayer` functions, not a
     stand-in) run against all five Phase 53 benchmark photos showed the
     same garment text/logos ghosting through the stitched design, with
     genuine stitch texture on top of the ghost. Same fix, now safe because
     of the restructuring above: a blur on this re-applied copy, scaled
     with `w` the same way `target` above already scales with it. */
  lctx.save();
  lctx.globalCompositeOperation = 'multiply';
  lctx.globalAlpha = 0.34;
  lctx.filter = `grayscale(1) blur(${w * 0.02}px)`;
  lctx.drawImage(garment, 0, 0, w, h);
  lctx.restore();

  /* THE CLIP -- discards whatever the multiply pass just painted outside
     the design's own footprint (the measured, non-zero wash over an empty
     backdrop described above), keeping only the shape `mask` captured
     before that pass ran. This is the step that actually makes the
     multiply-shadow pass local -- not the separate `layer` by itself. */
  lctx.save();
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(mask, 0, 0);
  lctx.restore();

  /* THE SILHOUETTE CLIP -- `composePrintOnGarment` (MerchandiseCustomizer.tsx)
     has had this since Phase 16/17; this function never did, which is
     exactly why a design dragged past a real photographed garment's own
     edge used to land on the photo's own background (documented as a known
     v1 gap in every Phase 56 checkpoint, closed here). Discards anything
     that spilled past wherever the garment image is actually opaque --
     the illustration's own transparent corners for the flat guide, the
     real silhouette for a photographed garment whose background has been
     alpha-matted out (`docs/embroidery-garment-photo-licenses.md`). A
     DIFFERENT, still-necessary constraint from the footprint clip above —
     neither substitutes for the other. */
  lctx.save();
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(garment, 0, 0, w, h);
  lctx.restore();

  ctx.drawImage(layer, 0, 0);
}

export interface EmbroideryPlacementProps {
  plan: StitchPlan | null;
  /**
   * THE PLACEMENT BEING EDITED. The marquee is drawn on this one and only this
   * one, because a selection that covered every placement would give the
   * handles nothing to act on.
   */
  placement: Placement;
  /**
   * EVERY PLACEMENT ON THIS SIDE, drawn in order. Defaults to the selected one
   * alone, so a caller that has not got a list behaves exactly as it did when
   * a design could only be worked in one place.
   *
   * `placement` is expected to be one of these. It is not asserted, because a
   * caller mid-update can legitimately hold a selection whose placement has
   * just been removed; the picture then shows the list and the marquee shows
   * the stale selection for one render, which is harmless and self-correcting.
   */
  placements?: Placement[];
  /** Dragging on the garment moves the design, which is how anybody expects a
   * placement to work — the numeric controls stay in step because they read
   * the same state. */
  onMove?: (x: number, y: number) => void;
  /**
   * THE DRAG IS OVER.
   *
   * Exists so the studio's undo stack can treat one drag as one step. A time
   * window would have made that true on a fast machine and false on a loaded
   * one; a pointer release is a fact about what the user did.
   */
  onMoveEnd?: () => void;
  onGarmentReady?: (img: HTMLImageElement | null) => void;
  /** Which side of the garment to draw. Defaults to the front, which is what
   * every placement except `back` sits on. */
  side?: GarmentSide;
  /** WHICH garment to draw it on. Defaults to the committed t-shirt, so every
   * caller that has not chosen a surface behaves exactly as it did before. */
  garment?: GarmentAssetKey;
  /** A real photographed garment to draw INSTEAD of the generated surface —
   * the studio's t-shirt photos, which are front views. Any image URL works:
   * `composeOnGarment` treats its `garment` as whatever image was loaded,
   * never as the generated drawing specifically. Absent, `garment`/`side`
   * decide what is drawn, exactly as before. */
  photoSrc?: string;
}

/**
 * ── THE SELECTION MARQUEE IS NOT ON THE CANVAS, AND THAT IS THE POINT ──
 *
 * A box and four corner handles drawn as ELEMENTS OVER the canvas, never into
 * it. The export re-runs `composeOnGarment` at a larger size, so anything
 * painted into the canvas for the benefit of the person looking at it would be
 * painted into the file as well — a design mockup with editor furniture baked
 * across it, which nobody would notice until it had been sent to somebody.
 *
 * Keeping it in the DOM makes that impossible rather than merely avoided, and
 * is the same separation the body projection makes between its surface and its
 * guides for the same reason.
 */
function Marquee({ plan, placement, fit }: {
  plan: StitchPlan; placement: Placement; fit: { w: number; h: number };
}): React.ReactElement {
  const w = fit.w * placement.scale;
  const h = (plan.height / plan.width) * w;
  return (
    <div
      className="emb__marquee"
      data-testid="emb-marquee"
      aria-hidden="true"
      style={{
        left: `${placement.x * 100}%`,
        top: `${placement.y * 100}%`,
        width: `${w}px`,
        height: `${h}px`,
        transform: `translate(-50%, -50%) rotate(${placement.rotation}deg)`,
      }}
    >
      <span className="emb__handle emb__handle--tl" />
      <span className="emb__handle emb__handle--tr" />
      <span className="emb__handle emb__handle--bl" />
      <span className="emb__handle emb__handle--br" />
    </div>
  );
}

export function EmbroideryPlacementView({
  plan, placement, placements, onMove, onMoveEnd, onGarmentReady,
  side = 'front', garment: garmentKey = DEFAULT_GARMENT, photoSrc,
}: EmbroideryPlacementProps): React.ReactElement {
  const drawn = placements ?? [placement];
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [garment, setGarment] = useState<HTMLImageElement | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const img = new Image();
    let live = true;
    img.onload = () => { if (live) setGarment(img); };
    img.onerror = () => { if (live) setGarment(null); };
    img.src = photoSrc ?? garmentSrc(garmentKey, side);
    return () => { live = false; };
  }, [side, garmentKey, photoSrc]);

  useEffect(() => { onGarmentReady?.(garment); }, [garment, onGarmentReady]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return undefined;
    /* THE CONTENT BOX, NOT THE CLIENT BOX. `clientWidth` includes padding, so
       fitting against it produced a frame wider than the space it sits in —
       which `max-width: 100%` then squeezed back, distorting the picture by
       exactly the padding. On a wide design that is a visible stretch, and it
       is invisible in the code because both halves look correct. */
    const read = (): void => {
      const pad = getComputedStyle(host);
      setBox({
        w: host.clientWidth - Number.parseFloat(pad.paddingLeft) - Number.parseFloat(pad.paddingRight),
        h: host.clientHeight - Number.parseFloat(pad.paddingTop) - Number.parseFloat(pad.paddingBottom),
      });
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(host);
    return () => { ro.disconnect(); };
  }, []);

  const fit = useMemo(() => {
    if (garment === null || box === null || box.w <= 0 || box.h <= 0) return null;
    const s = Math.min(box.w / garment.width, box.h / garment.height);
    return {
      w: Math.max(60, Math.round(garment.width * s)),
      h: Math.max(60, Math.round(garment.height * s)),
    };
  }, [garment, box]);

  /* Flattened so the effect below re-draws when any placement's numbers move.
     The array itself is a fresh object every render of the studio, so
     depending on it directly would redraw on every keystroke elsewhere. */
  const drawnKey = drawn
    .map((pl) => `${pl.id}:${pl.preset}:${pl.x}:${pl.y}:${pl.scale}:${pl.rotation}`)
    .join('|');

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas === null || garment === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    /* Every placement onto the one surface, in list order. `composeOnGarment`
       still draws exactly one — the loop is here so that function keeps
       knowing "how" and not "how many". */
    for (const pl of drawn) composeOnGarment(ctx, garment, plan, pl, canvas.width, canvas.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garment, plan, drawnKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || fit === null) return;
    const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
    const width = Math.round(fit.w * dpr);
    const height = Math.round(fit.h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    draw();
  }, [fit, draw]);

  const moveTo = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (onMove === undefined) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(0.96, Math.max(0.04, (event.clientX - rect.left) / rect.width));
    const y = Math.min(0.96, Math.max(0.04, (event.clientY - rect.top) / rect.height));
    onMove(Number(x.toFixed(4)), Number(y.toFixed(4)));
  }, [onMove]);

  return (
    <div className="emb__stage" ref={hostRef} data-testid="emb-garment-stage">
      {garment === null ? (
        <p className="emb__empty">Loading the garment…</p>
      ) : (
        <div
          className="emb__frame"
          style={fit === null ? undefined : { width: fit.w, height: fit.h }}
        >
          <canvas
            ref={canvasRef}
            className={`emb__canvas${onMove === undefined ? '' : ' is-draggable'}`}
            data-testid="emb-garment-canvas"
            data-placement={JSON.stringify({
              preset: placement.preset,
              x: placement.x,
              y: placement.y,
              scale: placement.scale,
              rotation: placement.rotation,
              placed: plan !== null && plan.stitches.length > 0,
            })}
            onPointerDown={(e) => {
              if (onMove === undefined) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              moveTo(e);
            }}
            onPointerMove={(e) => { if (dragging) moveTo(e); }}
            onPointerUp={(e) => {
              setDragging(false);
              e.currentTarget.releasePointerCapture(e.pointerId);
              /* Only when a drag was actually in progress. A bare click that
                 moved nothing must not close a gesture it never opened. */
              if (dragging) onMoveEnd?.();
            }}
            onPointerCancel={() => setDragging(false)}
          />
          {plan === null || plan.stitches.length === 0 ? (
            <p className="emb__frame-hint" data-testid="emb-garment-empty">
              Upload a design to place it here.
            </p>
          ) : fit === null ? null : (
            <Marquee plan={plan} placement={placement} fit={fit} />
          )}
        </div>
      )}
    </div>
  );
}
