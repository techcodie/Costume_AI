/**
 * THE TRY-ON, ON A PERSON: WHERE A GARMENT SITS ON THE DRAWN BODY (preview36
 * 8571–8600, "Virtual Try-On"; decision D45 — flat 2D, never 3D).
 *
 * The body is the croquis's own (`drawBody` in `lib/body-figure.ts`), reused
 * through its exports and never redrawn here. This file only answers: given
 * that drawn body, where does a flat garment template from
 * `lib/merch-garments.ts` go?
 *
 *   - A top hangs from the shoulders. Each template's two shoulder points —
 *     where its sleeve meets its body, read off its own path — are scaled to
 *     land on the drawn body's shoulder width, centred on the body. ONE
 *     uniform scale, so the drawing is never stretched to fit; the hem falls
 *     wherever the template's own proportions put it.
 *   - The bag hangs from the right hand, as wide as three quarters of the hip.
 *
 * Nothing here is a size or a fit: it places a drawing over a drawing. A size
 * grade would need a size chart, and Size Universe's tables are empty.
 */
import type { Figure } from './body-figure';
import { MERCH_FRAME, type WearableType } from './merch-garments';

/** Where each top's shoulders are in its 640×760 frame: `TEE_BODY`, `HOODIE_BODY`, `SWEATSHIRT_BODY`, `PYJAMA_BODY`. */
const SHOULDERS: Record<Exclude<WearableType, 'bag'>, { left: number; right: number; y: number }> = {
  tshirt: { left: 182, right: 458, y: 96 },
  hoodie: { left: 160, right: 480, y: 118 },
  sweatshirt: { left: 172, right: 468, y: 110 },
  pyjama: { left: 190, right: 450, y: 118 },
};

/** The bag's handle top and its body's width in its frame (`BAG_HANDLE`, `BAG_BODY`). */
const BAG = { handleX: 320, handleY: 70, width: 440 };

/** A box in the figure's own coordinates (its `viewBox`). */
export interface Box { x: number; y: number; w: number; h: number }

/** The garment template's box on the drawn body. Every input is the body's own geometry. */
export function garmentBox(garment: WearableType, f: Figure): Box {
  const { w: frameW, h: frameH } = MERCH_FRAME;
  if (garment === 'bag') {
    const s = (f.hipW * 0.75) / BAG.width;
    return { x: f.armWristX - BAG.handleX * s, y: f.wristY - BAG.handleY * s, w: frameW * s, h: frameH * s };
  }
  const t = SHOULDERS[garment];
  const s = f.shoulderW / (t.right - t.left);
  const mid = (t.left + t.right) / 2;
  return { x: f.cx - mid * s, y: f.shoulderY - t.y * s, w: frameW * s, h: frameH * s };
}

/** A box as CSS percentages of the figure's viewBox, for a layer over the figure's SVG. */
export function boxStyle(box: Box, viewBox: string): { left: string; top: string; width: string; height: string } {
  const [vx = 0, vy = 0, vw = 1, vh = 1] = viewBox.trim().split(/\s+/).map(Number);
  const pct = (n: number): string => `${(n * 100).toFixed(3)}%`;
  return { left: pct((box.x - vx) / vw), top: pct((box.y - vy) / vh), width: pct(box.w / vw), height: pct(box.h / vh) };
}
