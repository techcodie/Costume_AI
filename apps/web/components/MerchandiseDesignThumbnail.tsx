/**
 * A saved design's gallery-card thumbnail, showing its REAL print — not
 * just the garment's base colour and shape `GarmentThumbnail` already
 * draws.
 *
 * ── THE GAP THIS CLOSES ──
 *
 * Before this, `MerchandiseDesignsIndex`'s own card used `GarmentThumbnail`
 * directly for every design, including one with a print applied. That
 * card's own status tag already reads "front: moodboard print" right next
 * to a thumbnail showing a plain, printless shirt — a visible
 * self-contradiction, confirmed by screenshotting a real saved design
 * next to its own live customiser preview (Phase 49's own investigation).
 * `GarmentThumbnail`'s own comment explains why it never drew a print:
 * deliberately synchronous and network-free, so a card renders instantly
 * with no per-card loading or failure state to get right. That reasoning
 * is still correct for garment colour — this component does not change
 * `GarmentThumbnail` at all — but it leaves exactly the gap above for any
 * design that actually has a print, which is the designs gallery's own
 * most common case: the entire point of saving a design is usually the
 * artwork on it.
 *
 * ── HOW THIS STAYS CHEAP FOR THE COMMON CASE ──
 *
 * When `printUrl` is `null` (no print for this view, an orphaned source,
 * or an unavailable concept — the caller already resolved all three), this
 * renders the exact same `GarmentThumbnail` as before: no canvas, no
 * network call, no behaviour change. Only a design with a REAL, resolvable
 * print pays for the extra image load and composite — and even then, the
 * flat `GarmentThumbnail` is the FIRST paint, swapped for the composited
 * canvas only once the print image has actually loaded. A failed load
 * (a deleted file, a slow network) leaves the honest flat thumbnail in
 * place rather than a broken image or an invented placeholder.
 *
 * ── WHY `composePrintOnGarment`, NOT A NEW RENDERER ──
 *
 * This calls the REAL production compositor (`MerchandiseCustomizer.tsx`'s
 * own `composePrintOnGarment`, exported for exactly this), at the real
 * saved placement for this design's view — the same shadow/lighting/
 * silhouette-clip treatment the live preview and export already use.
 * Reusing it here means a thumbnail can never show a print geometry or
 * colour treatment that disagrees with what the customiser itself would
 * produce; there is only ever one print compositor, wearing a smaller
 * canvas.
 *
 * ── EMBROIDERY IS DELIBERATELY NOT DRAWN HERE ──
 *
 * Unlike a print (one image load + one composite), embroidery needs the
 * full `sampleArtwork → dominantColours → buildRegions → buildPlan`
 * pipeline run on the source artwork before there is anything to draw —
 * real per-design compute, not a cheap addition, and disproportionate for
 * every card in a list. Left as a known, documented limitation (see the
 * Phase 49 checkpoint) rather than attempted here.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

import { composePrintOnGarment } from './MerchandiseCustomizer';
import { GarmentThumbnail } from './GarmentThumbnail';
import { merchGarmentDataUrl, MERCH_FRAME, type MerchProductType, type MerchView, type RegionColors } from '../lib/merch-garments';
import type { PlacementGeometry } from '../lib/embroidery';

const THUMB_SCALE = 300 / MERCH_FRAME.w;
const THUMB_W = Math.round(MERCH_FRAME.w * THUMB_SCALE);
const THUMB_H = Math.round(MERCH_FRAME.h * THUMB_SCALE);

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function MerchandiseDesignThumbnail({
  productType, hex, view, regionColors, printUrl, printPlacement, className, testId,
}: {
  productType: MerchProductType;
  hex: string;
  view: MerchView;
  regionColors?: RegionColors;
  printUrl: string | null;
  printPlacement: PlacementGeometry;
  className?: string;
  testId?: string;
}): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [composited, setComposited] = useState(false);

  useEffect(() => {
    setComposited(false);
    if (printUrl === null) return undefined;
    let cancelled = false;
    void (async () => {
      const garmentSrc = merchGarmentDataUrl(productType, hex, view, regionColors);
      const [garment, print] = await Promise.all([loadImage(garmentSrc), loadImage(printUrl)]);
      if (cancelled || garment === null || print === null) return;
      const canvas = canvasRef.current;
      if (canvas === null) return;
      const ctx = canvas.getContext('2d');
      if (ctx === null) return;
      ctx.clearRect(0, 0, THUMB_W, THUMB_H);
      ctx.drawImage(garment, 0, 0, THUMB_W, THUMB_H);
      composePrintOnGarment(ctx, garment, print, printPlacement, THUMB_W, THUMB_H);
      if (!cancelled) setComposited(true);
    })();
    return () => { cancelled = true; };
  }, [printUrl, productType, hex, view, regionColors, printPlacement]);

  if (printUrl === null) {
    return (
      <GarmentThumbnail
        productType={productType}
        hex={hex}
        view={view}
        regionColors={regionColors}
        className={className}
        testId={testId}
      />
    );
  }

  // The canvas is mounted from the start (so its ref exists when the effect
  // above runs) but stays visually hidden behind the flat SVG thumbnail
  // until `composited` is true — see the component's own header.
  return (
    <span className={`garment-thumb-overlay${className !== undefined ? ` ${className}` : ''}`}>
      <GarmentThumbnail
        productType={productType}
        hex={hex}
        view={view}
        regionColors={regionColors}
        testId={composited ? undefined : testId}
      />
      <canvas
        ref={canvasRef}
        width={THUMB_W}
        height={THUMB_H}
        className="garment-thumb-overlay__canvas"
        data-testid={composited ? testId : undefined}
        hidden={!composited}
        aria-hidden="true"
      />
    </span>
  );
}
