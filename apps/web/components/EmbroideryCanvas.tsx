/**
 * ══ THE STITCHES, DRAWN ══
 *
 * `lib/embroidery.ts` decides WHAT is stitched — which threads, where, which
 * way. This file is only the drawing, and it is separated for the same reason
 * the projection surface separates its model from its canvas: a claim about
 * colour or direction is checkable without a browser, and a claim about
 * whether it LOOKS like thread can only be checked by looking.
 *
 * ── WHAT MAKES A LINE READ AS THREAD ──
 *
 * Three passes per stitch, and all three are needed:
 *
 *   1. a SHADOW, offset along the light's opposite, which is what seats the
 *      stitch into the cloth rather than laying it on top;
 *   2. the THREAD itself;
 *   3. a HIGHLIGHT, thinner, offset toward the light, which is what makes it
 *      round rather than flat.
 *
 * Drop the highlight and it is a coloured line. Drop the shadow and it floats.
 * The light is fixed at the top-left, as it is in every embroidery photograph
 * anybody has looked at, and it stays fixed so the three styles differ by
 * their own geometry rather than by lighting tricks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  buildPlan, buildRegions, dominantColours, WORKING_SIZE,
  type EmbroiderySettings, type PaletteEntry, type Placement, type StitchPlan,
} from '../lib/embroidery';

export type PreviewMode = 'original' | 'embroidery' | 'split';

/** How many thread colours a design is reduced to. Six is the working limit a
 * costume department would recognise — beyond that the setup cost on a real
 * machine stops being worth the fidelity, and the preview stops being a
 * decision anybody can act on. */
export const MAX_THREADS = 6;

/** Where the light comes from, in radians. Top-left, and constant. */
const LIGHT = -Math.PI * 0.75;

/**
 * HOW MANY DEVICE PIXELS TO BACK A CANVAS OF THIS SIZE WITH.
 *
 * Two per CSS pixel is right for a fitted preview and wrong for a zoomed one:
 * a design magnified three times on a retina display asks for a backing store
 * of tens of millions of pixels, which is over a hundred megabytes for a
 * picture nobody can see more of. Browsers also refuse past a limit and do it
 * by handing back a blank canvas rather than by throwing.
 *
 * So the ratio is capped by AREA. Eight megapixels is more than any screen
 * this is looked at on, and past it the extra device pixels are being spent on
 * detail that is already larger than a pixel.
 */
const MAX_BACKING = 8_000_000;

function backingScale(w: number, h: number): number {
  const want = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const area = Math.max(1, w * h);
  return Math.max(1, Math.min(want, Math.sqrt(MAX_BACKING / area)));
}

function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const mix = (c: number): number => Math.max(0, Math.min(255, Math.round(
    amount >= 0 ? c + (255 - c) * amount : c * (1 + amount),
  )));
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/**
 * The cloth the work sits on, drawn rather than photographed.
 *
 * A plain flat rectangle behind the stitches makes them look like a sticker;
 * a weave gives the eye something to read the thread's depth against. Two sets
 * of offset lines and a little noise is enough — this is a ground, not a
 * subject, and anything more competes with the design.
 */
export function drawFabric(
  ctx: CanvasRenderingContext2D, w: number, h: number, base: string,
): void {
  ctx.save();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.055;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 3) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.04;
  ctx.strokeStyle = '#fff';
  for (let y = 0; y < h; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * ── THE FILL ──
 *
 * Every stitch of the plan, in its own thread, at its own angle. The three
 * styles differ HERE and only here, in geometry a person can name:
 *
 *   flat   — one direction across the whole motif, short spans, laid close.
 *            The workhorse fill; reads as solid colour with a grain.
 *   satin  — long spans following the shape, laid so they touch, with a
 *            stronger highlight. This is the glossy look of a monogram.
 *   puff   — satin over a raised foam, so the shadow is thrown further and
 *            the highlight is tighter and brighter. It is the same thread;
 *            what changes is what is underneath it, which is why the
 *            difference here is lighting depth rather than a different stroke.
 */
export function drawStitches(
  ctx: CanvasRenderingContext2D, plan: StitchPlan, scale: number,
): void {
  const gauge = plan.gauge * scale;
  const lift = plan.style === 'puff' ? 2.1 : plan.style === 'satin' ? 1.2 : 0.85;
  const gloss = plan.style === 'puff' ? 0.62 : plan.style === 'satin' ? 0.5 : 0.34;

  const lx = Math.cos(LIGHT);
  const ly = Math.sin(LIGHT);

  ctx.save();
  ctx.lineCap = plan.style === 'flat' ? 'butt' : 'round';

  for (const stitch of plan.stitches) {
    const thread = plan.threads[stitch.thread];
    if (thread === undefined) continue;
    /* EVERY STITCH ITS OWN LENGTH. `plan.span` is only the nominal the
       settings ask for; what is drawn is what the shape had room for, which
       is why a fill's last row shortens into a corner instead of spilling out
       of it. */
    const half = (stitch.len * scale) / 2;
    const dx = Math.cos(stitch.angle) * half;
    const dy = Math.sin(stitch.angle) * half;
    const x = stitch.x * scale;
    const y = stitch.y * scale;

    /* 1 · seated in the cloth */
    ctx.strokeStyle = shade(thread.hex, -0.55);
    ctx.lineWidth = gauge * 1.15;
    ctx.beginPath();
    ctx.moveTo(x - dx - lx * lift, y - dy - ly * lift);
    ctx.lineTo(x + dx - lx * lift, y + dy - ly * lift);
    ctx.stroke();

    /* 2 · the thread */
    ctx.strokeStyle = thread.hex;
    ctx.lineWidth = gauge;
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();

    /* 3 · round, not flat */
    ctx.strokeStyle = shade(thread.hex, gloss);
    ctx.lineWidth = gauge * 0.26;
    ctx.beginPath();
    ctx.moveTo(x - dx + lx * gauge * 0.26, y - dy + ly * gauge * 0.26);
    ctx.lineTo(x + dx + lx * gauge * 0.26, y + dy + ly * gauge * 0.26);
    ctx.stroke();
  }

  /* ── THE EDGE ──
     A run of short stitches along every colour boundary. Without it a fill
     ends wherever its last stitch happened to fall, which is the one thing
     that still reads as "a picture of a shape" rather than as work. */
  /* The edge is a DARKER RUN OF THE SAME THREAD, deliberately light-handed.
     At the old weight — very nearly the full gauge — it stopped reading as an
     edge and became a black keyline around every shape, which is a printing
     effect rather than a stitching one. */
  ctx.lineCap = 'round';
  ctx.lineWidth = gauge * 0.5;
  for (const edge of plan.outline) {
    const thread = plan.threads[edge.thread];
    if (thread === undefined) continue;
    /* Only a little darker. At a quarter down it stopped reading as the same
       thread caught in shadow and became a second COLOUR — plainly a grey line
       around anything worked in white, which is a printing effect again. */
    ctx.strokeStyle = shade(thread.hex, -0.15);
    const x = edge.x * scale;
    const y = edge.y * scale;
    const ex = Math.cos(edge.angle) * gauge * 0.55;
    const ey = Math.sin(edge.angle) * gauge * 0.55;
    ctx.beginPath();
    ctx.moveTo(x - ex, y - ey);
    ctx.lineTo(x + ex, y + ey);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * THE FILL, CLIPPED TO THE ARTWORK, as one layer.
 *
 * Drawn to its own canvas and then masked with `destination-in`, rather than
 * clipped per stitch: a path clip per span would be thousands of clip
 * operations a frame, and clipping the LAYER is one. It is also the only place
 * the mask has to be applied, so the preview, the garment composite and the
 * export cannot disagree about where the design ends.
 *
 * Returning a canvas rather than painting into the caller's is what lets the
 * garment view draw the same pixels twice — once softened as a shadow, once
 * as the work — without stitching everything a second time.
 */
export function renderStitchedLayer(plan: StitchPlan, scale: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(plan.width * scale));
  const h = Math.max(1, Math.round(plan.height * scale));
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const ctx = layer.getContext('2d');
  if (ctx === null) return layer;

  drawStitches(ctx, plan, scale);

  const mask = document.createElement('canvas');
  mask.width = plan.width;
  mask.height = plan.height;
  const mctx = mask.getContext('2d');
  if (mctx === null) return layer;
  const bitmap = mctx.createImageData(plan.width, plan.height);
  for (let i = 0; i < plan.coverage.length; i += 1) {
    bitmap.data[i * 4 + 3] = plan.coverage[i] ?? 0;
  }
  mctx.putImageData(bitmap, 0, 0);

  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  /* Smoothing on, so the upscaled mask softens the cut by a pixel and the
     spans end rather than being sliced. */
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(mask, 0, 0, w, h);
  ctx.restore();
  return layer;
}

export interface EmbroideryPlanResult {
  palette: PaletteEntry[];
  plan: StitchPlan | null;
}

/**
 * THE SAME THREE STEPS THE CANVAS TAKES — sample, palette, regions, plan —
 * for a caller with no canvas on screen. The costume sheet composes a saved
 * design headlessly through this, so a sheet and the studio cannot plan the
 * same artwork two ways. The canvas keeps its own memoised copies of the
 * steps below so a thread change does not refilter the regions; the order
 * and the functions are these.
 */
export function planArtwork(image: HTMLImageElement, settings: EmbroiderySettings): EmbroideryPlanResult {
  const artwork = sampleArtwork(image);
  if (artwork === null) return { palette: [], plan: null };
  const palette = dominantColours(artwork, MAX_THREADS);
  const regions = buildRegions(artwork, palette, settings);
  return { palette, plan: buildPlan(regions, palette, settings) };
}

/**
 * Resample the artwork to the working size and read it back.
 *
 * `WORKING_SIZE` rather than the source's own dimensions so a 4000px logo and
 * a 200px one produce the same stitch count and the density setting means the
 * same thing for both — a density expressed in source pixels would be a
 * different fabric for every upload.
 */
export function sampleArtwork(img: HTMLImageElement): ImageData | null {
  const scale = Math.min(1, WORKING_SIZE / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (ctx === null) return null;
  ctx.drawImage(img, 0, 0, w, h);
  try {
    return ctx.getImageData(0, 0, w, h);
  } catch {
    /* A cross-origin image the browser refuses to read back. The caller shows
       this as a state rather than as an empty preview. */
    return null;
  }
}

export interface EmbroideryCanvasProps {
  image: HTMLImageElement | null;
  settings: EmbroiderySettings;
  mode: PreviewMode;
  split: number;
  /** Reported upward so the controls can offer the artwork's own colours. */
  onPalette?: (palette: PaletteEntry[]) => void;
  /** Handed the finished plan so the placement view and the export can draw
   * the same stitches rather than computing a second set. */
  onPlan?: (plan: StitchPlan | null) => void;
  /** Dragging the divider is how anybody compares two images. The slider it
   * replaced sat below the picture, so the eye had to leave the thing being
   * compared to move the thing doing the comparing. */
  onSplit?: (value: number) => void;
  /** A multiple of the fitted size. Fitting the whole design in the frame is
   * the right default and the wrong way to judge a stitch — a wordmark scaled
   * to fit draws its spans two pixels long, which is not enough to tell
   * needlework from a texture. */
  zoom?: number;
  placement?: Placement;
}

/**
 * The preview. Original, embroidery, or the two either side of a wipe.
 *
 * ── THE STAGES ARE MEMOISED SEPARATELY, AND THAT IS THE WHOLE PERFORMANCE
 * STORY ──
 *
 * Changing a thread colour must not re-run the majority filter over a quarter
 * of a million pixels. So the pipeline is split at its real seams: the sample
 * depends on the artwork, the region map on the artwork and the two controls
 * that reshape it, and the plan on everything else. Picking a different gold
 * touches only the last one, and the picture comes back in a frame.
 */
export function EmbroideryCanvas({
  image, settings, mode, split, onPalette, onPlan, onSplit, zoom = 1,
}: EmbroideryCanvasProps): React.ReactElement {
  const [wiping, setWiping] = useState(false);
  const ref = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  const artwork = useMemo(() => (image === null ? null : sampleArtwork(image)), [image]);
  const palette = useMemo(
    () => (artwork === null ? [] : dominantColours(artwork, MAX_THREADS)),
    [artwork],
  );
  const regions = useMemo(
    () => (artwork === null ? null : buildRegions(artwork, palette, settings)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the two
    // controls that reshape the map, so a thread change does not refilter.
    [artwork, palette, settings.simplify, settings.removeBackground],
  );
  const plan = useMemo(
    () => (regions === null ? null : buildPlan(regions, palette, settings)),
    [regions, palette, settings],
  );

  useEffect(() => { onPalette?.(palette); }, [palette, onPalette]);
  useEffect(() => { onPlan?.(plan); }, [plan, onPlan]);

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
    if (image === null || box === null || box.w <= 0 || box.h <= 0) return null;
    /* The FIT is measured against the frame and the zoom multiplies it, so
       "2×" means twice the size it would otherwise have been rather than twice
       the artwork's own pixels — the same word for a 4000px logo and a 200px
       one, which is the point. */
    const s = Math.min(box.w / image.width, box.h / image.height) * zoom;
    return { w: Math.max(40, Math.round(image.width * s)), h: Math.max(40, Math.round(image.height * s)) };
  }, [image, box, zoom]);

  const draw = useCallback(() => {
    const canvas = ref.current;
    if (canvas === null || image === null || plan === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const original = (): void => {
      ctx.drawImage(image, 0, 0, image.width, image.height, 0, 0, w, h);
    };
    const stitched = (): void => {
      /* NOT A DESIGN TOKEN, and checked rather than assumed: #e8e2d6 appears
         in neither lib/tokens.ts nor globals.css. It is the woven ground the
         stitch preview is drawn ON — a material being simulated, not a
         surface of the interface — so inventing a token for it would put a
         value in the design system that no screen should ever reuse. */
      drawFabric(ctx, w, h, '#e8e2d6');
      ctx.drawImage(renderStitchedLayer(plan, w / plan.width), 0, 0);
    };

    if (mode === 'original') { original(); return; }
    if (mode === 'embroidery') { stitched(); return; }

    stitched();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w * split, h);
    ctx.clip();
    original();
    ctx.restore();
  }, [image, plan, mode, split]);

  useEffect(() => {
    const canvas = ref.current;
    if (canvas === null || fit === null) return;
    const dpr = backingScale(fit.w, fit.h);
    const width = Math.round(fit.w * dpr);
    const height = Math.round(fit.h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    draw();
  }, [fit, draw]);

  /* What a test can check the drawing against without reading pixels: how many
     threads the artwork resolved to, how many stitches were planned, and how
     many of them the settings actually produced. */
  const probe = useMemo(() => JSON.stringify({
    threads: plan?.threads.map((t) => t.key) ?? [],
    stitches: plan?.stitches.length ?? 0,
    outline: plan?.outline.length ?? 0,
    span: Number((plan?.span ?? 0).toFixed(2)),
    gauge: plan?.gauge ?? 0,
    style: plan?.style ?? null,
    pieces: plan?.pieces ?? 0,
    /* The plan's own impossibility. See StitchPlan.unworked. */
    unworked: plan?.unworked ?? 0,
  }), [plan]);

  return (
    <div
      className={`emb__stage${zoom > 1 ? ' is-zoomed' : ''}`}
      ref={hostRef}
      data-testid="emb-stage"
      data-zoom={zoom}
    >
      {image === null ? (
        /* The studio does not mount this without an image — the welcome panel
           has the screen at that point — so this is the defensive arm rather
           than the empty state anybody sees. */
        <p className="emb__empty" data-testid="emb-canvas-no-image">
          Upload a design to see it worked in thread.
        </p>
      ) : plan === null ? (
        <p className="emb__empty" data-testid="emb-unreadable">
          That image could not be read back for stitching. Try a PNG or JPG.
        </p>
      ) : (
        <div
          className="emb__frame"
          style={fit === null ? undefined : { width: fit.w, height: fit.h }}
        >
          {/*
            THE CANVAS SAYS WHAT IT IS SHOWING, AND IT CHANGES WITH THE VIEW.

            A canvas with no accessible name is a blank to a screen reader, and
            this one carries the whole design. The name has to make the SAME
            claim as the picture — the merge checkbox once announced "Select
            scene 3" where the card rendered "#3", and the "#" was the
            character carrying the provenance.

            So it names the mode rather than saying "preview": "the original
            artwork" and "worked in thread" are different pictures, and in
            `split` the canvas holds both at once, which is the one a reader
            cannot otherwise guess. The thread count comes from the plan that
            was actually drawn, so it cannot describe a picture the canvas does
            not have.

            `img` rather than the default: this is a rendered picture, not a
            control, and nothing inside it is operable. The wipe handle beside
            it is separately a slider with its own name.
          */}
          <canvas
            ref={ref}
            className="emb__canvas"
            data-testid="emb-canvas"
            data-mode={mode}
            data-plan={probe}
            role="img"
            aria-label={
              mode === 'original'
                ? 'The original artwork, before any stitching is drawn'
                : mode === 'split'
                  ? `The original artwork beside the same design worked in ${
                    plan.threads.length} thread${plan.threads.length === 1 ? '' : 's'}`
                  : `The design worked in ${plan.threads.length} thread${
                    plan.threads.length === 1 ? '' : 's'}, drawn as a preview`
            }
          />
          {mode === 'split' ? (
            <>
              <span className="emb__wipe-label emb__wipe-label--left">Original artwork</span>
              <span className="emb__wipe-label emb__wipe-label--right">Worked in thread</span>
              <div
                className={`emb__wipe${wiping ? ' is-held' : ''}`}
                style={{ left: `${split * 100}%` }}
                data-testid="emb-wipe"
                role="slider"
                tabIndex={0}
                aria-label="Compare original with embroidery"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(split * 100)}
                aria-valuetext={`${Math.round(split * 100)}% original`}
                onPointerDown={(e) => {
                  if (onSplit === undefined) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setWiping(true);
                }}
                onPointerMove={(e) => {
                  if (!wiping || onSplit === undefined) return;
                  const box = e.currentTarget.parentElement?.getBoundingClientRect();
                  if (box === undefined || box.width === 0) return;
                  onSplit(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)));
                }}
                onPointerUp={(e) => {
                  setWiping(false);
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }}
                onPointerCancel={() => setWiping(false)}
                onKeyDown={(e) => {
                  if (onSplit === undefined) return;
                  const by = e.key === 'ArrowLeft' ? -0.04 : e.key === 'ArrowRight' ? 0.04 : 0;
                  if (by === 0) return;
                  e.preventDefault();
                  onSplit(Math.min(1, Math.max(0, split + by)));
                }}
              >
                <span className="emb__wipe-grip" aria-hidden="true" />
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
