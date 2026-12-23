/**
 * Product customisation — the most important part of the Movie Merchandise
 * workflow (the brief's own words). One canvas is the whole preview: garment
 * colour and shape come from `lib/merch-garments.ts` (a pure SVG template,
 * no AI spend), embroidery is composited onto it with `composeOnGarment` —
 * IMPORTED FROM EmbroideryPlacement.tsx, not reimplemented, same algorithm
 * Embroidery Studio uses on a costume. Print is an existing moodboard
 * reference or generated concept, positioned over the same frame.
 *
 * ── WHAT IS REAL HERE, NOW, AND WHY ──
 *
 * Colour, front/back, print and embroidery (source, placement, rotation)
 * are independently wired PER VIEW: they change the rendered preview and
 * are saved, and a saved design's embroidery artwork is actually restored
 * on reload — fetched from the presigned URL the server hands back, then
 * run through the SAME `sampleArtwork` -> `dominantColours` ->
 * `buildRegions` -> `buildPlan` pipeline the original upload used, so the
 * preview after a reload is pixel-for-pixel the preview before it, not an
 * approximation.
 *
 * Garment SILHOUETTE length (the "Sleeve" NOTE control) stays UI-only and
 * says so: `lib/merch-garments.ts` draws exactly one body shape per
 * product type per view, and no amount of care here can honestly make a
 * dropdown redraw a tee as a tank top. What IS real and new is PLACEMENT
 * at the sleeve — the existing `'sleeve'` preset in `PLACEMENT_PRESETS`,
 * geometrically sound against every product's silhouette except `bag`
 * (which has none), disabled there with an explanation rather than
 * silently drawing on the torso.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';

import { composeOnGarment } from './EmbroideryPlacement';
import { MerchProductionPanel } from './MerchProductionPanel';
import { sampleArtwork } from './EmbroideryCanvas';
import {
  buildPlan, buildRegions, dominantColours, DEFAULT_SETTINGS, DEFAULT_PLACEMENT,
  PLACEMENT_PRESETS, presetGeometry, nearestThreadKey,
  type PlacementGeometry, type StitchPlan, type EmbroiderySettings,
} from '../lib/embroidery';
import { COLOR_SWATCHES } from '../lib/costume-options';
import { COLOR } from '../lib/tokens';
import {
  merchGarmentDataUrl, garmentRegionPath, garmentRegionMaskDataUrl, garmentRegionDefaultPlacement,
  PRODUCT_TYPE_LABEL, MERCH_FRAME, GARMENT_REGIONS, HAS_NO_SLEEVES,
  type MerchProductType, type MerchView as GarmentView, type RegionColors, type GarmentRegionKey,
} from '../lib/merch-garments';
import { sha256 } from '../lib/api';
import { designUrlArrived, type DesignUrlIntents } from '../lib/design-url-intents';
import type {
  MerchandiseCollection, MerchandiseDesign, MerchandiseProduct, Moodboard, MerchView, MerchRegionPrintMap,
} from '../lib/api';
import { hrefFor } from '../lib/entities';

const SLEEVE_STYLES = ['Short', 'Long', 'Sleeveless', 'Raglan'] as const;
const VIEWS: readonly MerchView[] = ['front', 'back'];
const VIEW_LABEL: Record<MerchView, string> = { front: 'Front', back: 'Back' };

/** The same two real, bundled t-shirt photographs Embroidery Studio offers
 * (`EmbroideryStudio.tsx`'s own `GARMENT_CHOICES`) — not re-exported from
 * there, since the two files already keep their own garment-source lists
 * independently (this file's `src: ''` entry for the illustration is never
 * read as a URL; it only exists so `'illustration'` has a row in this list
 * to render a button for). */
type GarmentBase = 'illustration' | 'white-tee-photo' | 'grey-tee-photo';
const GARMENT_BASE_PHOTOS: { key: GarmentBase; label: string; src: string }[] = [
  { key: 'illustration', label: 'Illustration', src: '' },
  { key: 'white-tee-photo', label: 'White tee (real photo)', src: '/embroidery/garment-photo-white-tee.png' },
  { key: 'grey-tee-photo', label: 'Grey tee (real photo)', src: '/embroidery/garment-photo-grey-tee.png' },
];

const DEFAULT_PRINT_PLACEMENT: Record<MerchView, PlacementGeometry> = {
  front: { preset: 'centre-chest', x: 0.5, y: 0.42, scale: 0.4, rotation: 0 },
  back: { preset: 'back', x: 0.5, y: 0.36, scale: 0.44, rotation: 0 },
};

interface FlatImage { id: string; url: string; boardName: string; category: string }

function flattenReferenceImages(moodboards: Moodboard[]): FlatImage[] {
  const out: FlatImage[] = [];
  for (const board of moodboards) {
    for (const image of board.images) {
      if (!image.available || image.url === null) continue;
      out.push({ id: image.id, url: image.url, boardName: board.name, category: image.category });
    }
  }
  return out;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

/**
 * THE PRINT, GIVEN THE SAME LIGHT-INTERACTION TREATMENT `composeOnGarment`
 * (EmbroideryPlacement.tsx) ALREADY GIVES EMBROIDERY — garment, a soft
 * offset shadow (thickness), the print itself, the garment again in
 * `multiply` on top so the cloth's own fold-shadow crosses back over it.
 * EXPORT-ONLY: the LIVE on-screen print stays the existing flat `<img>` with
 * CSS `mix-blend-mode`, completely untouched — this is additive, not a
 * replacement, specifically so the already-tested drag/placement/visual
 * behaviour of the live customiser carries zero risk from adding an export.
 * Local to this file rather than added to the shared `composeOnGarment`
 * export, which Embroidery Studio also calls — a shared function's own
 * behaviour is not the thing to change for one caller's new need.
 *
 * EXPORTED (Phase 49) for one additional, read-only caller —
 * `MerchandiseDesignThumbnail.tsx`, which composites a saved design's real
 * print onto its gallery-card thumbnail. That caller never alters this
 * function's own behaviour, so the rationale above still holds: nothing
 * about what THIS function does changed to accommodate it.
 *
 * ── CLIPPED TO THE GARMENT'S OWN SILHOUETTE — a real defect this phase's
 *    own reproduction found, not assumed from the pattern of other fixes ──
 *
 * The placement sliders allow a scale/position combination whose box
 * extends past the garment's actual (non-rectangular) outline — a
 * plain `drawImage` paints there anyway, onto the transparent background
 * BEHIND the garment, which reads as the print floating off the edge of
 * the shirt rather than sitting on it. Confirmed by export: a print
 * scaled to 0.5 at the "Sleeve" preset painted its own colour starting at
 * the canvas's left EDGE (x=0), while the tee's own silhouette does not
 * begin until roughly x=120 of the same 1600px-wide export — 120 pixels
 * of print floating in empty space, not clipped to anything.
 *
 * Fixed the same way `renderStitchedLayer` (EmbroideryCanvas.tsx) already
 * clips the stitched layer to the ARTWORK's own shape: composed on a
 * separate offscreen layer first, then masked with `destination-in`
 * against the garment image's own alpha channel. The garment SVG is
 * already transparent outside its own outline (`merch-garments.ts` draws
 * nothing past its own path), so this mask is exact, not an
 * approximation — no new geometry, no second source of truth about where
 * the garment's edge is.
 */
export function composePrintOnGarment(
  ctx: CanvasRenderingContext2D, garment: HTMLImageElement, print: HTMLImageElement,
  placement: PlacementGeometry, w: number, h: number, regionPathD?: string,
): void {
  const targetW = w * placement.scale;
  const scale = targetW / print.width;
  const printW = print.width * scale;
  const printH = print.height * scale;
  const cx = w * placement.x;
  const cy = h * placement.y;

  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext('2d');
  if (lctx === null) return;

  // A PER-REGION PRINT CLIPS HERE FIRST, PHASE 25 — everything painted
  // below (shadow, print, multiply, the garment-alpha mask) then runs
  // inside this clip too, so a region print can never leak past its own
  // region OR past the garment's own edge: both constraints compound
  // rather than one replacing the other. `regionPathD` comes from
  // `garmentRegionPath`, the same source a region's own colour fill
  // already uses — never a second, independently-drawn shape. Omitted
  // (the whole-garment print's own call) this behaves exactly as before.
  if (regionPathD !== undefined) {
    const regionPath = new Path2D();
    regionPath.addPath(new Path2D(regionPathD), new DOMMatrix().scale(w / MERCH_FRAME.w, h / MERCH_FRAME.h));
    lctx.clip(regionPath);
  }

  const paint = (): void => {
    lctx.save();
    lctx.translate(cx, cy);
    lctx.rotate((placement.rotation * Math.PI) / 180);
    lctx.drawImage(print, -printW / 2, -printH / 2, printW, printH);
    lctx.restore();
  };

  lctx.save();
  lctx.globalAlpha = 0.28;
  lctx.filter = 'blur(3px)';
  lctx.translate(2, 2.5);
  paint();
  lctx.restore();

  paint();

  /* THE MASK -- a snapshot of the print's own footprint (shadow + print,
     painted above), taken NOW, before the multiply pass below paints
     anything else onto `layer`. Phase 55's own real-photo investigation
     (triggered by Phase 54 finding the identical issue in
     `EmbroideryPlacement.tsx`'s `composeOnGarment`) measured this pass
     directly: `multiply` against a region of `layer` that is still fully
     transparent at this point does NOT produce a transparent result --
     confirmed on a synthetic test (a garment with a sharp-coloured region
     far from the print: `rgb(217,79,79)` read back as `rgb(184,88,88)`
     after compositing a print elsewhere entirely) and independently on
     all five Phase 53 real-photo fixtures (a garment's own distant detail
     measurably shifted by a print placed nowhere near it). The existing
     garment-silhouette clip below does NOT catch this: it discards
     anything outside the garment's OUTLINE, but the wash this pass
     produces stays well inside that outline, just far from the print
     itself. `mask` is what the final clip below needs to discard it. */
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (mctx === null) return;
  mctx.drawImage(layer, 0, 0);

  /* LUMINANCE ONLY, NEVER HUE -- see EmbroideryPlacement.tsx's own
     composeOnGarment and its comment on this identical pass: a straight
     multiply of the full-colour garment tints the print's own colours
     toward the GARMENT'S colour, not just its shading. This function
     exists specifically to give print "the SAME multiply-shadow
     treatment embroidery's own compositing already has" (this file's own
     words, above) -- fixing one without the other would leave print
     colours wrong on a saturated garment while embroidery thread colours
     read correctly right next to it on the same page.

     SOFTENED, PHASE 53 -- a real-photo compositing benchmark (five real,
     licensed garment photographs, `apps/web/test-fixtures/garment-photos/`,
     not committed -- see the Phase 53 checkpoint) found that this pass, run
     against real photographic detail instead of this product's own smooth
     SVG gradients, re-projects anything sharp at full fidelity: a button,
     a seam, or -- confirmed directly, reproduced on all five benchmark
     photos -- another print already on the garment comes through as a
     legible ghosted duplicate under the new print, not as soft fabric
     shading. A blur on this COPY ONLY (the garment drawn everywhere else
     is untouched) removes exactly the high-frequency detail that reads as
     a ghost while leaving the broad, low-frequency fold/shadow gradient
     this pass exists for intact -- confirmed on the same five photos,
     comparing blurred against unblurred side by side. Scaled with `w`
     (2%), the same way `targetW` above already scales with it, so the
     effect looks identical at live-preview and export resolution rather
     than stronger or weaker depending which one is rendering. */
  lctx.save();
  lctx.globalCompositeOperation = 'multiply';
  lctx.globalAlpha = 0.3;
  lctx.filter = `grayscale(1) blur(${w * 0.02}px)`;
  lctx.drawImage(garment, 0, 0, w, h);
  lctx.restore();

  /* THE FOOTPRINT CLIP, PHASE 55 -- discards whatever the multiply pass
     just painted outside the print's own footprint (the measured,
     non-zero wash described above), keeping only the shape `mask`
     captured before that pass ran. This is what actually makes the
     multiply pass local to the print; the garment-silhouette clip below
     is a DIFFERENT, still-necessary constraint (keeping a print that is
     scaled or positioned to overlap the garment's own curved edge from
     painting past it) and does not substitute for this one. */
  lctx.save();
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(mask, 0, 0);
  lctx.restore();

  /* THE SILHOUETTE CLIP — keeps only the layer pixels where the garment
     itself is opaque, discarding anything that spilled past its
     silhouette. */
  lctx.save();
  lctx.globalCompositeOperation = 'destination-in';
  lctx.drawImage(garment, 0, 0, w, h);
  lctx.restore();

  ctx.drawImage(layer, 0, 0);
}

/** Same pattern `EmbroideryStudio.tsx`'s own `download()` already uses —
 * not reimplemented differently, copied because that one is a module-
 * private helper of a file this feature does not otherwise touch. */
function downloadCanvas(canvas: HTMLCanvasElement, name: string): void {
  canvas.toBlob((blob) => {
    if (blob === null) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}-preview.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

/** Triggers a download of an arbitrary in-memory file -- the same
 * object-URL-then-click mechanism `downloadCanvas` above already uses,
 * generalised to any blob rather than only a canvas-derived PNG, since
 * the product sheet (Phase 50) downloads a self-contained HTML file. */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── PREPARE FOR SALE helpers (Phase 50) -- pure, no component state, so
// they are exercised directly by this file's own future tests without a
// rendered component. ──

interface ListingDraft {
  name: string; description: string; mrp: string; price: string; hashtags: string[]; savedAt: string;
}

function listingStorageKey(designId: string): string {
  return `costumeai:merchandise-listing:${designId}`;
}

/** Reads a draft back from localStorage -- `null` for "nothing saved yet"
 * AND for "storage is unavailable or the stored value is not shaped like
 * a draft" alike, since both mean the same thing to a caller: there is no
 * trustworthy draft to show. */
function readListingDraft(designId: string): ListingDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(listingStorageKey(designId));
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Partial<ListingDraft>;
    if (typeof parsed.savedAt !== 'string') return null;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      mrp: typeof parsed.mrp === 'string' ? parsed.mrp : '',
      price: typeof parsed.price === 'string' ? parsed.price : '',
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.filter((h): h is string => typeof h === 'string') : [],
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

function writeListingDraft(designId: string, draft: ListingDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(listingStorageKey(designId), JSON.stringify(draft));
  } catch {
    // Storage unavailable (private browsing, quota) -- the draft simply
    // does not persist; the caller's own "saved" status reflects this by
    // never being set, not by claiming success anyway.
  }
}

function colourLabel(hex: string): string {
  return COLOR_SWATCHES.find((s) => s.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'Custom colour';
}

function slugHashtag(s: string): string {
  const cleaned = s.replace(/[^a-zA-Z0-9]+/g, '');
  return cleaned.length === 0 ? '' : `#${cleaned}`;
}

/**
 * LOCALLY-DERIVED, NOT AI-GENERATED AND NOT TREND-AWARE -- said so
 * everywhere this is surfaced in the UI. No text-generation endpoint is
 * reachable from the browser (the only LLM-backed route in `apps/api` is
 * `scripts.ts`'s screenplay analysis, a different shape entirely, and
 * `apps/api` is outside this phase's authority to extend) and no trend
 * -data source exists anywhere in this repo. Built from the product's own
 * real attributes only.
 */
function suggestHashtags(opts: {
  productTypeLabel: string; collectionName: string; colourName: string; hasPrint: boolean; hasEmbroidery: boolean;
}): string[] {
  const base = [
    slugHashtag(opts.productTypeLabel), slugHashtag(opts.colourName), slugHashtag(opts.collectionName),
    '#MovieMerch', '#CostumeAI',
  ];
  if (opts.hasPrint) base.push('#CustomPrint');
  if (opts.hasEmbroidery) base.push('#Embroidered');
  return Array.from(new Set(base.filter((t) => t.length > 1)));
}

/** Same honesty note as `suggestHashtags` above: a template filled with
 * this product's own real fields, never claimed to be AI-written. */
function suggestDescription(opts: {
  productName: string; productTypeLabel: string; collectionName: string; colourName: string;
  hasPrint: boolean; hasEmbroidery: boolean;
}): string {
  const sentences = [
    `${opts.productName} — a ${opts.colourName.toLowerCase()} ${opts.productTypeLabel.toLowerCase()} from the ${opts.collectionName} collection.`,
  ];
  if (opts.hasPrint && opts.hasEmbroidery) sentences.push('Finished with a custom print and embroidered detailing.');
  else if (opts.hasPrint) sentences.push('Finished with a custom print.');
  else if (opts.hasEmbroidery) sentences.push('Finished with embroidered detailing.');
  return sentences.join(' ');
}

const MAX_LISTING_PRICE = 999_999.99;

/** `null` means valid. A real, defensible business rule (selling price
 * cannot exceed MRP) rather than an arbitrary one, and the only pricing
 * rule this phase asserts -- margin/commission rules are explicitly a
 * business decision this phase's own brief says not to invent. */
function validateListingPrices(mrpRaw: string, priceRaw: string): string | null {
  if (mrpRaw.trim() === '' || priceRaw.trim() === '') return 'Enter both MRP and selling price.';
  const mrp = Number(mrpRaw);
  const price = Number(priceRaw);
  if (!Number.isFinite(mrp) || !Number.isFinite(price)) return 'MRP and selling price must be numbers.';
  if (mrp <= 0 || price <= 0) return 'MRP and selling price must be greater than zero.';
  if (mrp > MAX_LISTING_PRICE || price > MAX_LISTING_PRICE) return `MRP and selling price must be ${MAX_LISTING_PRICE.toLocaleString()} or less.`;
  const TWO_DECIMALS = /^\d+(\.\d{1,2})?$/;
  if (!TWO_DECIMALS.test(mrpRaw.trim()) || !TWO_DECIMALS.test(priceRaw.trim())) return 'Use at most two decimal places.';
  if (price > mrp) return 'Selling price cannot be greater than MRP.';
  return null;
}

/** A self-contained HTML product sheet -- the real exported garment image
 * (embedded as a data: URI, same PNG `buildExportCanvas` produces for the
 * export button) plus the listing's own real fields. No external
 * resources, so it opens correctly as a standalone downloaded file with
 * no network dependency -- the same "self-contained" discipline this
 * product's own artifact-facing work already follows elsewhere. Openable
 * in any browser and printable to PDF from there; not a typeset PDF
 * itself, and the UI never claims it is one. */
function buildProductSheetHtml(opts: {
  imageDataUrl: string; name: string; description: string; mrp: string; price: string;
  hashtags: string[]; collectionName: string; productTypeLabel: string; colourName: string;
}): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tagsHtml = opts.hashtags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(opts.name)} — product sheet</title>
<style>
  body { font-family: -apple-system, 'Segoe UI', sans-serif; margin: 0; background: ${COLOR.ground}; color: ${COLOR.ink}; }
  .sheet { max-width: 720px; margin: 40px auto; background: ${COLOR.surface}; border: 1px solid ${COLOR.ruleStrong}; border-radius: 8px; overflow: hidden; }
  .sheet img { width: 100%; display: block; background: ${COLOR.ground}; }
  .sheet__body { padding: 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { font-size: 13px; color: ${COLOR.inkTertiary}; margin: 0 0 20px; text-transform: uppercase; letter-spacing: .04em; }
  p.desc { font-size: 15px; line-height: 1.5; margin: 0 0 20px; }
  .prices { display: flex; gap: 24px; margin-bottom: 20px; }
  .prices div b { display: block; font-size: 11px; color: ${COLOR.inkTertiary}; text-transform: uppercase; }
  .prices div span { font-size: 20px; }
  .tags { margin-top: 8px; }
  .tag { display: inline-block; background: ${COLOR.inset}; border-radius: 999px; padding: 4px 12px; font-size: 12px; margin: 0 6px 6px 0; }
  footer { font-size: 11px; color: ${COLOR.inkTertiary}; padding: 0 32px 24px; }
</style>
</head>
<body>
  <div class="sheet">
    <img src="${opts.imageDataUrl}" alt="${esc(opts.name)}">
    <div class="sheet__body">
      <h1>${esc(opts.name)}</h1>
      <p class="meta">${esc(opts.productTypeLabel)} · ${esc(opts.colourName)} · ${esc(opts.collectionName)}</p>
      <p class="desc">${esc(opts.description)}</p>
      <div class="prices">
        <div><b>MRP</b><span>${esc(opts.mrp)}</span></div>
        <div><b>Selling price</b><span>${esc(opts.price)}</span></div>
      </div>
      <div class="tags">${tagsHtml}</div>
    </div>
    <footer>Generated by CostumeAI from a saved product design. Not a catalogue-grade typeset PDF -- print this page to produce one.</footer>
  </div>
</body>
</html>`;
}

/** From artwork pixels to a composable stitch plan — the one pipeline,
 * called from three places (a fresh upload, restoring a saved design, and
 * EmbroideryStudio's own equivalent elsewhere): sample, find the palette,
 * assign regions, lay stitches. */
function planFromImage(img: HTMLImageElement, settings: EmbroiderySettings): StitchPlan | 'unreadable' | 'no-colour' {
  const sample = sampleArtwork(img);
  if (sample === null) return 'unreadable';
  const palette = dominantColours(sample, 6);
  if (palette.length === 0) return 'no-colour';
  const regions = buildRegions(sample, palette, settings);
  return buildPlan(regions, palette, settings);
}

type ConcretePrintSource =
  | { kind: 'moodboard'; id: string }
  | { kind: 'concept'; id: string; url: string | null; available: boolean; designRequestId: string | null };
type PrintSource = ConcretePrintSource | null;

interface EmbroiderySlot {
  /** The digest the SERVER already has on file for this view, if any — a
   * save that does not touch the artwork resends this so the reference is
   * kept, never silently dropped. Cleared the moment a different file is
   * chosen, or `removeEmbroidery` is used. */
  sourceSha256: string | null;
  sourceName: string | null;
  settings: EmbroiderySettings;
  placement: PlacementGeometry;
  /** A freshly chosen file, not yet uploaded — uploaded only at save time,
   * same moment `EmbroideryStudio.tsx`'s own save does it. */
  pendingFile: File | null;
  /** The URL a SAVED artwork was last restored from (`loadDesign`'s own
   * `saved.sourceUrl`) — kept so a settings-only change (style, below) can
   * rebuild the plan without `pendingFile`, which is null for anything not
   * re-uploaded this session. Not part of the dirty-state snapshot: it is
   * a fact about where the bytes came from, not something a user edits. */
  sourceUrl: string | null;
  /** The composed plan for the preview — from `pendingFile`, from a
   * restored saved artwork, or null. */
  plan: StitchPlan | null;
  /** Whether the server could resolve the saved artwork last time this
   * view was loaded — honest, not assumed, from a real storage check. */
  available: boolean;
  loading: boolean;
  error: string | null;
}

/** One garment REGION's own independent print, for this view — moodboard
 * sources since Phase 25, generated-concept sources since Phase 26, the
 * SAME two-kind `ConcretePrintSource` shape the whole-garment print above
 * already uses (never a second, region-specific source vocabulary). Keyed
 * by `GarmentRegionKey` in state; the server accepts and returns any slug
 * matching its own `REGION_KEY` pattern, which is why the wire type
 * (`MerchRegionPrintMap`, lib/api.ts) is string-keyed rather than this. */
interface RegionPrintSlot {
  source: ConcretePrintSource;
  placement: PlacementGeometry;
}

interface ViewState {
  printSource: PrintSource;
  /** A print source WAS chosen (either kind) and the server reports its
   * target no longer resolves — set only by `loadDesign`, from the
   * server's own `printSourceOrphaned`/`backPrintSourceOrphaned`. Not part
   * of the dirty-state snapshot: it is a fact about history, not
   * something a user edits. */
  printSourceOrphaned: boolean;
  printPlacement: PlacementGeometry;
  embroidery: EmbroiderySlot;
  /** Independent of `printSource` above (the WHOLE-GARMENT print) and of
   * `regionColors` (not view-scoped; this is) — see `MerchRegionPrintMap`'s
   * own doc comment. Empty means "no part of this view has its own print",
   * which is exactly today's rendering when this field did not exist. */
  regionPrint: Partial<Record<GarmentRegionKey, RegionPrintSlot>>;
}

function emptyEmbroidery(): EmbroiderySlot {
  return {
    sourceSha256: null, sourceName: null, settings: DEFAULT_SETTINGS, placement: DEFAULT_PLACEMENT,
    pendingFile: null, sourceUrl: null, plan: null, available: false, loading: false, error: null,
  };
}

function emptyView(view: MerchView): ViewState {
  return {
    printSource: null, printSourceOrphaned: false,
    printPlacement: DEFAULT_PRINT_PLACEMENT[view], embroidery: emptyEmbroidery(),
    regionPrint: {},
  };
}

/** `'sleeve'` is a real, geometrically grounded placement on every product
 * EXCEPT those with no sleeve — a bag, and since 0135 a cap, a mug and a
 * poster (`HAS_NO_SLEEVES`). Offering it there would be exactly the
 * "silently places sleeve artwork on the torso" failure the brief warns
 * against, since the coordinate would land on the product's flat body. */
function placementPresetsFor(productType: MerchProductType): typeof PLACEMENT_PRESETS {
  if (!HAS_NO_SLEEVES.has(productType)) return PLACEMENT_PRESETS;
  return PLACEMENT_PRESETS.filter((p) => p.key !== 'sleeve');
}

/** The client's own richer per-region state (`source: {kind, id, url,
 * available, ...}`) reshaped into exactly what the server accepts for
 * `config.regionPrint` — a bare `moodboardImageId` or `conceptId` plus the
 * placement, the same pair `saveDesign`'s own top-level
 * `printSourceMoodboardImageId`/`printSourceDesignRequestConceptId` already
 * sends. `url`/`available`/`designRequestId` are read-side, resolved
 * conveniences for THIS client's own rendering — never sent back, the same
 * reason the top-level print source's own resolved fields never are. */
function regionPrintPayload(
  map: Partial<Record<GarmentRegionKey, { source: ConcretePrintSource; placement: PlacementGeometry }>>,
): Record<string, { moodboardImageId: string | null; conceptId: string | null; placement: PlacementGeometry }> {
  const out: Record<string, { moodboardImageId: string | null; conceptId: string | null; placement: PlacementGeometry }> = {};
  for (const [region, slot] of Object.entries(map)) {
    if (slot === undefined) continue;
    out[region] = {
      moodboardImageId: slot.source.kind === 'moodboard' ? slot.source.id : null,
      conceptId: slot.source.kind === 'concept' ? slot.source.id : null,
      placement: slot.placement,
    };
  }
  return out;
}

export function MerchandiseCustomizer({
  product, collection, project, initialDesigns, moodboards, initialPrintImageId, initialPrintConcept,
}: {
  product: MerchandiseProduct;
  collection: MerchandiseCollection;
  project: { id: string; title: string } | null;
  initialDesigns: MerchandiseDesign[];
  moodboards: Moodboard[];
  initialPrintImageId: string | null;
  /** A concept carried forward from its Design Request via `?printConcept=`
   * — resolved server-side, so `available`/`url` are already honest.
   * `designRequestId` is that same request's own id — carried through so
   * the "View design request" link below is live from the very first
   * render, not only after a reload. */
  initialPrintConcept: { id: string; url: string | null; available: boolean; designRequestId: string } | null;
  // `?design=` (Saved Merchandise Designs index, Phase 9) no longer comes
  // in as a prop (Phase 51) -- `useSearchParams()` reads it directly, the
  // same single source of truth the URL-reactive effect below keeps this
  // component's loaded design in sync with, on first render and on every
  // later change alike. See that effect's own comment.
}): React.ReactElement {
  const productType = product.productType as MerchProductType;
  const referenceImages = useMemo(() => flattenReferenceImages(moodboards), [moodboards]);
  const presets = useMemo(() => placementPresetsFor(productType), [productType]);

  const [view, setView] = useState<MerchView>('front');
  const viewTabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /**
   * Phase 44: the Front/Back `role="tab"` toggle had the same gap
   * WorkspaceSwitcher and StudentAssignments did -- `role="tab"` promising
   * arrow-key navigation that ArrowRight did not deliver, confirmed by real
   * keyboard testing before this fix. This one genuinely swaps an in-page
   * panel (the whole preview/controls column), so automatic activation
   * (arrow both moves focus and selects) matches a click's own effect.
   */
  const onViewTabKeyDown = (event: React.KeyboardEvent, index: number): void => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % VIEWS.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + VIEWS.length) % VIEWS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = VIEWS.length - 1;
    else return;
    event.preventDefault();
    const nextView = VIEWS[next];
    if (nextView === undefined) return;
    setView(nextView);
    viewTabRefs.current[next]?.focus();
  };
  const [colorHex, setColorHex] = useState<string>(COLOR_SWATCHES[11]?.hex ?? COLOR.surface);
  /**
   * GARMENT BASE — Phase 56 (Embroidery Studio) added the first two real,
   * properly-licensed photographed garments this product ships
   * (`docs/embroidery-garment-photo-licenses.md`); this is the same pair
   * wired into Movie Merchandise so print AND embroidery, not only
   * embroidery alone, can be checked against a real photo in the product
   * flow a costume department actually uses. Only offered for `tshirt` —
   * the two photos are t-shirts — and only one real view exists (both are
   * front-facing shots, no back photograph), so `effectiveGarmentBase`
   * below falls back to the illustration on the back view regardless of
   * this stored choice.
   */
  const [garmentBase, setGarmentBase] = useState<GarmentBase>('illustration');
  // PER-REGION OVERRIDES. Empty means "every region follows colorHex",
  // which is exactly today's rendering, unchanged — see
  // `lib/merch-garments.ts`'s own header on why this is additive, not a
  // second colour system. Keyed by region, not by view: a collar is the
  // same collar front and back, same as colorHex itself.
  const [regionColors, setRegionColors] = useState<RegionColors>({});
  const regions = useMemo(() => GARMENT_REGIONS[productType], [productType]);
  // WHICH PARTS CAN RELIABLY TAKE THEIR OWN PRINT, ON THIS VIEW — not every
  // region that can be recoloured (`regions`, above) also has a clippable
  // path on every view: the hoodie's pocket and cuffs are front-only, for
  // instance. `garmentRegionPath` is the one place that answers this, so
  // this is a filter against it, never a second, independently-guessed
  // capability list.
  const regionPrintEligible = useMemo(
    () => regions.filter((r) => garmentRegionPath(productType, r.key, view) !== null),
    [regions, productType, view],
  );
  const [regionPrintTarget, setRegionPrintTarget] = useState<GarmentRegionKey | null>(null);
  useEffect(() => {
    if (regionPrintTarget !== null && regionPrintEligible.some((r) => r.key === regionPrintTarget)) return;
    setRegionPrintTarget(regionPrintEligible[0]?.key ?? null);
  }, [regionPrintEligible, regionPrintTarget]);
  const [sleeve, setSleeve] = useState<(typeof SLEEVE_STYLES)[number]>('Short');
  const [legacyEmbroideryApplied, setLegacyEmbroideryApplied] = useState(false);

  const [views, setViews] = useState<Record<MerchView, ViewState>>(() => {
    const base: Record<MerchView, ViewState> = { front: emptyView('front'), back: emptyView('back') };
    if (initialPrintConcept !== null) {
      base.front.printSource = {
        kind: 'concept', id: initialPrintConcept.id, url: initialPrintConcept.url,
        available: initialPrintConcept.available, designRequestId: initialPrintConcept.designRequestId,
      };
    } else if (initialPrintImageId !== null) {
      base.front.printSource = { kind: 'moodboard', id: initialPrintImageId };
    }
    return base;
  });
  // Every generated concept the customiser has resolved a display for this
  // session — seeded from `initialPrintConcept`, grown by `loadDesign`.
  // Not a project-wide listing: only concepts actually carried forward or
  // already saved on some design.
  const [knownConcepts, setKnownConcepts] = useState<
    Record<string, { url: string | null; available: boolean; designRequestId: string | null }>
  >(
    () => (initialPrintConcept === null ? {} : {
      [initialPrintConcept.id]: {
        url: initialPrintConcept.url, available: initialPrintConcept.available,
        designRequestId: initialPrintConcept.designRequestId,
      },
    }),
  );

  const [dragTarget, setDragTarget] = useState<'print' | 'embroidery' | 'regionPrint'>('print');
  const [embroideryHydrated, setEmbroideryHydrated] = useState(false);
  useEffect(() => { setEmbroideryHydrated(true); }, []);
  const embroideryFileInput = useRef<HTMLInputElement | null>(null);

  const [garmentImage, setGarmentImage] = useState<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [designs, setDesigns] = useState(initialDesigns);
  const [loadedDesignId, setLoadedDesignId] = useState<string | null>(null);
  const [designName, setDesignName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  /** Phase 44: which row's Delete button to return focus to after Cancel --
   * NOT the same thing as confirmDeleteId being null, because that is also
   * true on the very first render, before any row has ever shown Confirm/
   * Cancel. Without this, a keyboard user who activates Delete loses focus
   * to document.body the instant React swaps Delete for Confirm/Cancel
   * (and again on Cancel swapping back) -- the row they were just on simply
   * vanishes from the DOM with nothing taking its place in the tab order. */
  const [justCancelledDeleteId, setJustCancelledDeleteId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  /** Bumped only when `saveDesign` actually confirms a write (Phase 50) --
   * the listing panel's own preview regenerates from this, not from
   * `saveSuccess`'s TEXT, which differs between "new" and "changes saved"
   * and would be a fragile thing to depend on. */
  const [designVersion, setDesignVersion] = useState(0);

  // ── PREPARE FOR SALE (Phase 50) ──────────────────────────────────────
  // A listing is prepared FROM a saved design, never a work-in-progress
  // one -- gated on `loadedDesignId !== null` in the JSX below. There is
  // no `merchandise_listings` table and no price/description/hashtag
  // column on `merchandise_products` or `.config` (that column is
  // strictly whitelisted server-side by `normalizeMerchandiseConfig` --
  // confirmed by reading it before writing any of this, an unknown key
  // sent in `config` is silently dropped, not stored). So this draft
  // persists to THIS BROWSER ONLY, via localStorage keyed on the
  // design's own real id, and says so honestly in the UI rather than
  // implying it is saved to the account. See this phase's own checkpoint
  // for the backend table this would need to become real, shared
  // persistence.
  const [listingName, setListingName] = useState('');
  const [listingDescription, setListingDescription] = useState('');
  const [listingMrp, setListingMrp] = useState('');
  const [listingPrice, setListingPrice] = useState('');
  const [listingHashtags, setListingHashtags] = useState<string[]>([]);
  const [listingPriceError, setListingPriceError] = useState<string | null>(null);
  const [listingSavedAt, setListingSavedAt] = useState<string | null>(null);
  const [listingPreviewUrl, setListingPreviewUrl] = useState<string | null>(null);
  const [listingPreviewError, setListingPreviewError] = useState<string | null>(null);
  const [sheetDownloading, setSheetDownloading] = useState(false);

  // DIRTY STATE: a single comparable snapshot of every editable field,
  // against the snapshot taken the moment a design was last loaded or
  // saved. Never claims "saved" until the server actually confirmed it
  // (see `saveDesign`); this only tracks "does the screen currently match
  // what the server last confirmed".
  const savedSnapshotRef = useRef<string>('');

  /** Bumped at the start of EVERY design-identity change (`loadDesign`,
   * `startNewDesign`) -- `buildPlanFor` captures the current value before
   * its own async artwork fetch and checks it again before applying the
   * result (Phase 51). A real, pre-existing race found while hardening
   * design-switch reliability: nothing previously stopped a SLOWER
   * in-flight embroidery fetch for the design the user just left from
   * overwriting the FASTER one for the design they switched to, if the
   * first happened to resolve second. */
  const loadGenerationRef = useRef(0);

  /**
   * `?design=` IS THE SOURCE OF TRUTH for which design is active (Phase
   * 51) -- the same discipline `MoodboardsWorkspace.tsx`'s own
   * `?category=` deep-linking already established ("the URL is the only
   * source of truth, so it cannot go stale against itself"). `router.
   * replace`, never `push`, for the identical reason that file states:
   * saving or switching a design is not a new place to go Back to, it is
   * the same place, refined. `loadedDesignId` and the rest of this
   * component's editable fields still need to be real `useState` --
   * loading a design is a complex multi-field side effect, not a pure
   * derivation the way a category filter is -- but they are kept IN SYNC
   * with the URL by the effect below, not by a second, independent path.
   *
   * `lastSyncedDesignIdRef`, NOT `loadedDesignId` itself, is what the
   * reactive effect below compares the URL against -- a REAL race found
   * by reproducing this feature end to end, not reasoned about in the
   * abstract: `setLoadedDesignId` (inside `saveDesign`) is synchronous,
   * but `router.replace` (Next's own App Router) applies the new
   * `searchParams` on a LATER tick. On the render in between, `loadedDesignId`
   * had already advanced to the newly-saved id while `urlDesignId` had
   * not caught up yet -- comparing against `loadedDesignId` read that gap
   * as "the URL disagrees with our state, revert to match it", which
   * wiped the just-saved design's own state back to blank on every
   * single save. The ref is written SYNCHRONOUSLY, at the moment of
   * INTENT, by whichever side initiates a change (`syncDesignUrl` when
   * this component decides the id, the effect itself when the URL does)
   * -- so the comparison never depends on when Next's router actually
   * finishes applying it.
   */
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlDesignId = useMemo(() => searchParams.get('design'), [searchParams]);
  const lastSyncedDesignIdRef = useRef<string | null>(null);
  /** Every `?design=` change this page has asked the router for, oldest
   * first, until the URL shows it. Two can be in flight at once ("New
   * design" and then a save straight after), and the older one can land
   * last. Without this list the effect below read that late arrival as
   * somebody else's change and reset the page to blank, so the design was
   * saved but the screen showed an empty, unsaved form
   * (lib/design-url-intents.ts). */
  const pendingDesignUrlsRef = useRef<DesignUrlIntents>([]);
  const syncDesignUrl = useCallback((id: string | null) => {
    lastSyncedDesignIdRef.current = id;
    pendingDesignUrlsRef.current = [...pendingDesignUrlsRef.current, id];
    const params = new URLSearchParams(searchParams.toString());
    if (id === null) params.delete('design'); else params.set('design', id);
    const qs = params.toString();
    router.replace(qs === '' ? pathname : `${pathname}?${qs}`, { scroll: false });
  }, [searchParams, pathname, router]);
  /** Set only when the URL names a design that does not resolve against
   * this product's own designs -- an HONEST, RECOVERABLE state (the
   * customiser still opens, blank, same as no `?design=` at all) rather
   * than a permanently stuck preview or a silently-wrong one. */
  const [designLoadError, setDesignLoadError] = useState<string | null>(null);
  const snapshot = useMemo(() => JSON.stringify({
    colorHex, regionColors, sleeve, designName,
    views: VIEWS.map((v) => ({
      printSource: views[v].printSource,
      printPlacement: views[v].printPlacement,
      embroidery: {
        sourceSha256: views[v].embroidery.sourceSha256,
        pendingFile: views[v].embroidery.pendingFile === null
          ? null : `${views[v].embroidery.pendingFile.name}:${views[v].embroidery.pendingFile.size}`,
        settings: views[v].embroidery.settings,
        placement: views[v].embroidery.placement,
      },
      regionPrint: views[v].regionPrint,
    })),
  }), [colorHex, sleeve, designName, views]);
  const dirty = snapshot !== savedSnapshotRef.current;

  /** THE SAME DATA URL THE CANVAS LOADS, reused as a CSS mask source for the
   * live print overlay (Phase 17) — identical inputs, so the mask and the
   * drawn garment can never drift out of sync with each other. Set inside
   * the SAME client-only effect as `garmentImage`, not computed inline
   * during render: `merchGarmentDataUrl` itself returns `''` when
   * `window` is undefined (its own SSR guard), so computing it directly in
   * the render body would return one value on the server and a different
   * one after client hydration — a real hydration mismatch on the `style`
   * attribute it feeds, not a hypothetical one. Starting as `''` and only
   * ever being set from inside an effect is exactly how `garmentImage`
   * itself already avoids the same trap. */
  const [printMaskUrl, setPrintMaskUrl] = useState('');

  /** A real photo only exists front-on, so a `back`-view request for one
   * silently falls back to the illustration rather than showing a photo
   * labelled "back" that is actually the same front shot — the picker
   * itself stays on the user's real choice; only what gets DRAWN changes. */
  const effectiveGarmentBase: GarmentBase = productType === 'tshirt' && view === 'front' ? garmentBase : 'illustration';

  useEffect(() => {
    let live = true;
    const photoSrc = GARMENT_BASE_PHOTOS.find((g) => g.key === effectiveGarmentBase)?.src ?? '';
    const url = photoSrc !== '' ? photoSrc : merchGarmentDataUrl(productType, colorHex, view as GarmentView, regionColors);
    setPrintMaskUrl(url);
    void loadImage(url).then((img) => {
      if (live) setGarmentImage(img);
    });
    return () => { live = false; };
  }, [productType, colorHex, view, regionColors, effectiveGarmentBase]);

  const currentEmbroidery = views[view].embroidery;
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas === null || garmentImage === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    composeOnGarment(ctx, garmentImage, currentEmbroidery.plan, currentEmbroidery.placement, canvas.width, canvas.height);
  }, [garmentImage, currentEmbroidery.plan, currentEmbroidery.placement]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
    const width = Math.round(MERCH_FRAME.w * dpr * 0.6);
    const height = Math.round(MERCH_FRAME.h * dpr * 0.6);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    draw();
  }, [draw]);

  const patchView = useCallback((v: MerchView, patch: Partial<ViewState>) => {
    setViews((prev) => ({ ...prev, [v]: { ...prev[v], ...patch } }));
  }, []);
  const patchEmbroidery = useCallback((v: MerchView, patch: Partial<EmbroiderySlot>) => {
    setViews((prev) => ({ ...prev, [v]: { ...prev[v], embroidery: { ...prev[v].embroidery, ...patch } } }));
  }, []);

  /** Assigns (or, with `null`, clears) ONE region's own print for the
   * CURRENT view only — the other view's assignment for the same region,
   * every other region, and the whole-garment print above are all
   * untouched by this, which is the independence the brief asks for, not
   * a label on a shared effect. */
  const setRegionPrintSource = useCallback((region: GarmentRegionKey, source: ConcretePrintSource | null) => {
    setViews((prev) => {
      const current = { ...prev[view].regionPrint };
      if (source === null) {
        delete current[region];
      } else {
        // A REGION'S OWN STARTING PLACEMENT, not the whole-garment print's
        // chest-centred default — `garmentRegionDefaultPlacement` centres
        // on THIS region's own drawn shape, so a newly-assigned print is
        // actually visible immediately rather than clipped away by sitting
        // outside the region entirely. Only used the FIRST time a region
        // gets a print; an existing assignment's own placement (already
        // adjusted) is always kept.
        const fallback = garmentRegionDefaultPlacement(productType, region, view) ?? DEFAULT_PRINT_PLACEMENT[view];
        current[region] = {
          source,
          placement: current[region]?.placement ?? { preset: 'custom', x: fallback.x, y: fallback.y, scale: fallback.scale, rotation: 0 },
        };
      }
      return { ...prev, [view]: { ...prev[view], regionPrint: current } };
    });
  }, [view, productType]);

  const patchRegionPrintPlacement = useCallback((region: GarmentRegionKey, patch: Partial<PlacementGeometry>) => {
    setViews((prev) => {
      const slot = prev[view].regionPrint[region];
      if (slot === undefined) return prev;
      return {
        ...prev,
        [view]: {
          ...prev[view],
          regionPrint: { ...prev[view].regionPrint, [region]: { ...slot, placement: { ...slot.placement, ...patch } } },
        },
      };
    });
  }, [view]);

  /** Rebuilds the stitch plan for a view from a REAL fetched image —
   * either a just-chosen local file or a saved design's own presigned
   * download URL. The one reconstruction path, used both ways, so the
   * preview after a reload and the preview at the moment of upload are
   * never two different renderers.
   *
   * `onDecoded`, called only once the file is CONFIRMED decodable, is how
   * `onEmbroideryFile` below commits a fresh upload as the view's new
   * source identity (`pendingFile`/`sourceSha256`/`sourceName`) — never
   * before this point. A real, reproduced defect: committing those fields
   * eagerly, before decoding, meant a corrupted or unreadable re-upload
   * replaced a PREVIOUSLY SAVED, WORKING artwork's source identity with
   * the bad file — the preview kept showing the old stitches (nothing
   * cleared `plan`), so nothing on screen warned that the next "Save
   * changes" would upload the corrupted bytes over the good ones,
   * permanently and silently. Reproduced end to end: save a good
   * artwork, upload a corrupted one over it (error shown, preview
   * unchanged), save again (succeeds, no warning), reload — the good
   * artwork is gone, replaced by an unreadable one. Gating the commit on
   * a confirmed decode means a failed upload now leaves the previous
   * source identity, and `plan`, untouched — consistent with each other
   * again, and with what "Save changes" will actually upload. */
  const buildPlanFor = useCallback(async (
    v: MerchView, source: { url: string } | { file: File }, settings: EmbroiderySettings,
    onDecoded?: () => void,
  ): Promise<void> => {
    // Phase 51: captured BEFORE the async work below -- if the user
    // switches to a different design (or starts fresh) while this is
    // still in flight, `loadGenerationRef.current` moves on and every
    // `patchEmbroidery` call past this point is silently discarded rather
    // than applied to whatever is on screen by the time it resolves. Not
    // an error -- the user moved on, same as any other stale response.
    const generation = loadGenerationRef.current;
    const stale = (): boolean => loadGenerationRef.current !== generation;
    patchEmbroidery(v, { loading: true, error: null });
    const objectUrl = 'file' in source ? URL.createObjectURL(source.file) : null;
    const imageSrc = objectUrl ?? ('url' in source ? source.url : '');
    try {
      const img = await loadImage(imageSrc);
      if (stale()) return;
      if (img === null) {
        patchEmbroidery(v, {
          loading: false,
          error: 'Could not read that artwork — the file may be corrupted or not actually an image. The previous artwork, if any, was kept.',
        });
        return;
      }
      onDecoded?.();
      const result = planFromImage(img, settings);
      if (stale()) return;
      if (result === 'unreadable') {
        patchEmbroidery(v, { loading: false, error: 'Could not sample that image for stitching.' });
        return;
      }
      if (result === 'no-colour') {
        patchEmbroidery(v, { loading: false, error: 'No colour could be read from that artwork.' });
        return;
      }
      const threadKeys = settings.threadKeys.length > 0 ? settings.threadKeys
        : Array.from({ length: Math.min(6, result.threads.length) }, (_, i) => nearestThreadKey(result.threads[i]?.rgb ?? [0, 0, 0]));
      patchEmbroidery(v, { plan: result, loading: false, settings: { ...settings, threadKeys } });
    } finally {
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    }
  }, [patchEmbroidery]);

  const onEmbroideryFile = useCallback((v: MerchView, file: File) => {
    // Committing `pendingFile`/`sourceSha256`/`sourceName` happens inside
    // `onDecoded`, i.e. only once `buildPlanFor` has confirmed the file
    // actually decodes as an image — see that function's own comment for
    // the reproduced defect this gate closes.
    //
    // A NEW DESIGN IS A NEW SET OF COLOURS (the same fix, and the same
    // words, as `EmbroideryStudio.tsx`'s own `openFile`) — a REAL,
    // REPRODUCED defect found this phase: carrying the PREVIOUS upload's
    // `threadKeys` into a fresh one makes `buildPlanFor`'s own
    // `settings.threadKeys[i] ?? nearestThreadKey(...)` (lib/embroidery.ts)
    // force the new artwork's palette onto the OLD thread assignments —
    // silently, with no error, because the new image decodes and stitches
    // fine, it is simply coloured wrong. Reproduced exactly: upload a red
    // crest, then a blue one over it — the canvas, the export, and a
    // save+reload all kept showing red, because `settings.threadKeys`
    // (one red thread, length 1) was reused for blue's own one-colour
    // palette instead of being recomputed. Embroidery Studio's own fix for
    // this exact failure mode was never carried to this second, separate
    // implementation of the same upload step.
    void buildPlanFor(v, { file }, { ...views[v].embroidery.settings, threadKeys: [] }, () => {
      patchEmbroidery(v, { pendingFile: file, sourceSha256: null, sourceName: file.name });
    });
  }, [buildPlanFor, patchEmbroidery, views]);

  const removeEmbroidery = useCallback((v: MerchView) => {
    patchEmbroidery(v, emptyEmbroidery());
  }, [patchEmbroidery]);

  /**
   * A SETTINGS-ONLY CHANGE (style, density, stitch length, thickness) MUST
   * REBUILD THE PLAN, NOT JUST PATCH THE RECORD OF WHAT WAS CHOSEN.
   *
   * `plan` is computed ONCE, baked with whatever `settings` existed at that
   * moment (`buildPlan`, `lib/embroidery.ts`, embeds `style` into the plan's
   * own stitch coordinates) — unlike `placement`, which `composeOnGarment`
   * reads separately at DRAW time and so changes live for free. A real,
   * reproduced, confirmed-by-pixel-hash defect: selecting "Puff" after
   * "Satin" left the canvas byte-identical (confirmed via `getImageData`
   * hashed before and after, with no re-upload in between) because the only
   * previous handler here (`patchEmbroidery(v, { settings })`) updated the
   * record of the choice without ever calling `buildPlanFor` again.
   * `EmbroideryCanvas.tsx`'s own `useMemo(() => buildPlan(...), [...,
   * settings])` already gets this right for Embroidery Studio's design view
   * — this component's separate, from-scratch-per-call pipeline
   * (`planFromImage`, async, re-samples the source image every time) never
   * had the equivalent reactive trigger, only two call sites that fire on
   * upload or on loading a saved design, neither on a settings edit alone.
   *
   * Rebuilds from whichever source actually produced the CURRENT plan:
   * `pendingFile` (a fresh upload still held in memory this session) first,
   * else `sourceUrl` (a previously SAVED design's artwork, re-fetched) —
   * covering both paths this control is reachable from, not only the one
   * this bug happened to be found on.
   */
  const rebuildEmbroiderySettings = useCallback((v: MerchView, patch: Partial<EmbroiderySettings>) => {
    const slot = views[v].embroidery;
    const nextSettings = { ...slot.settings, ...patch };
    if (slot.pendingFile !== null) {
      void buildPlanFor(v, { file: slot.pendingFile }, nextSettings);
      return;
    }
    if (slot.sourceUrl !== null) {
      void buildPlanFor(v, { url: slot.sourceUrl }, nextSettings);
      return;
    }
    // No source to rebuild from (there is no artwork loaded at all) —
    // nothing to redraw, so this only keeps the setting's own stored value
    // in sync for whenever artwork does arrive.
    patchEmbroidery(v, { settings: nextSettings });
  }, [views, buildPlanFor, patchEmbroidery]);

  const moodboardPrint = views[view].printSource?.kind === 'moodboard'
    ? referenceImages.find((i) => i.id === (views[view].printSource as { id: string }).id) ?? null : null;
  const printSource = views[view].printSource;
  const selectedPrintUrl = printSource === null ? null
    : printSource.kind === 'moodboard' ? (moodboardPrint?.url ?? null)
    : printSource.available ? printSource.url : null;
  const conceptUnavailable = printSource?.kind === 'concept' && !printSource.available;

  /** The SAME resolution `selectedPrintUrl` above does for the whole
   * -garment print, for ONE region's own source — moodboard against the
   * project's already-loaded references, concept against its own already
   * -resolved `available`/`url` (set at load time from the server's real
   * `resolveConceptPrintSource` check, or at selection time from
   * `knownConcepts`). `null` for an unresolvable source — never a stale or
   * substituted image. */
  const resolveRegionPrintUrl = useCallback((source: ConcretePrintSource): { url: string; alt: string } | null => {
    if (source.kind === 'moodboard') {
      const image = referenceImages.find((i) => i.id === source.id);
      if (image === undefined || image.url === null) return null;
      return { url: image.url, alt: `Print from ${image.boardName}` };
    }
    if (!source.available || source.url === null) return null;
    return { url: source.url, alt: 'Print from a generated concept' };
  }, [referenceImages]);

  // WHICH ONE OF POSSIBLY THREE KINDS DRAGGING ACTUALLY MOVES, PHASE 26 —
  // generalised from print-vs-embroidery to any number of simultaneous
  // targets, one of which is "the region currently selected in the
  // Independent part print panel, IF that region has its own print" (never
  // "every region with a print" — only one drag target is active at once,
  // same as print-vs-embroidery already was). `dragTarget` is the user's
  // explicit choice and is honoured only while it still names something
  // that exists; otherwise this falls back to whichever single target IS
  // available, exactly as the original two-way version already did — a
  // drag with only one thing present must move THAT thing regardless of a
  // stale selection, or it would silently edit a placement nothing renders.
  const regionPrintDragRegion: GarmentRegionKey | null = regionPrintTarget !== null
    && views[view].regionPrint[regionPrintTarget] !== undefined ? regionPrintTarget : null;
  const availableDragTargets = useMemo(() => {
    const out: ('print' | 'embroidery' | 'regionPrint')[] = [];
    if (printSource !== null) out.push('print');
    if (currentEmbroidery.plan !== null) out.push('embroidery');
    if (regionPrintDragRegion !== null) out.push('regionPrint');
    return out;
  }, [printSource, currentEmbroidery.plan, regionPrintDragRegion]);
  const effectiveDragChoice = availableDragTargets.includes(dragTarget) ? dragTarget : (availableDragTargets[0] ?? null);
  const effectiveDragTarget: { kind: 'print' } | { kind: 'embroidery' } | { kind: 'regionPrint'; region: GarmentRegionKey } | null =
    effectiveDragChoice === 'print' ? { kind: 'print' }
      : effectiveDragChoice === 'embroidery' ? { kind: 'embroidery' }
        : effectiveDragChoice === 'regionPrint' && regionPrintDragRegion !== null
          ? { kind: 'regionPrint', region: regionPrintDragRegion }
          : null;

  const frameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const moveTo = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (effectiveDragTarget === null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(0.96, Math.max(0.04, (e.clientX - rect.left) / rect.width));
    const y = Math.min(0.96, Math.max(0.04, (e.clientY - rect.top) / rect.height));
    if (effectiveDragTarget.kind === 'print') {
      patchView(view, { printPlacement: { ...views[view].printPlacement, preset: 'custom', x, y } });
    } else if (effectiveDragTarget.kind === 'embroidery') {
      patchEmbroidery(view, { placement: { ...views[view].embroidery.placement, preset: 'custom', x, y } });
    } else {
      patchRegionPrintPlacement(effectiveDragTarget.region, { preset: 'custom', x, y });
    }
  }, [effectiveDragTarget, view, views, patchView, patchEmbroidery, patchRegionPrintPlacement]);

  const saveDesign = useCallback(async () => {
    setSaveError(null);
    setSaveSuccess(null);
    const name = designName.trim();
    if (name === '') { setSaveError('Name this design before saving it.'); return; }
    setSaving(true);
    try {
      const embroideryPayload: Record<MerchView, unknown> = { front: null, back: null };
      for (const v of VIEWS) {
        const slot = views[v].embroidery;
        let sha = slot.sourceSha256;
        if (slot.pendingFile !== null) {
          const digest = await sha256(slot.pendingFile);
          const presign = await fetch('/api/uploads', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sha256: digest }),
          });
          if (!presign.ok) { setSaveError(`Could not get an upload URL for the ${v} embroidery artwork.`); return; }
          const { url } = await presign.json() as { url: string };
          const put = await fetch(url, { method: 'PUT', body: slot.pendingFile });
          if (!put.ok) { setSaveError(`The ${v} embroidery artwork did not finish uploading.`); return; }
          sha = digest;
        }
        embroideryPayload[v] = (sha === null && slot.sourceName === null) ? null : {
          sourceSha256: sha, sourceName: slot.sourceName, ...slot.settings, placement: slot.placement,
        };
      }

      const payload = {
        name, garmentColorHex: colorHex,
        printSourceMoodboardImageId: views.front.printSource?.kind === 'moodboard' ? views.front.printSource.id : null,
        printSourceDesignRequestConceptId: views.front.printSource?.kind === 'concept' ? views.front.printSource.id : null,
        backPrintSourceMoodboardImageId: views.back.printSource?.kind === 'moodboard' ? views.back.printSource.id : null,
        backPrintSourceDesignRequestConceptId: views.back.printSource?.kind === 'concept' ? views.back.printSource.id : null,
        config: {
          view, sleeve, regionColors,
          regionPrint: { front: regionPrintPayload(views.front.regionPrint), back: regionPrintPayload(views.back.regionPrint) },
          print: { front: views.front.printPlacement, back: views.back.printPlacement },
          embroidery: embroideryPayload,
        },
      };

      const url = loadedDesignId === null
        ? `/api/merchandise/products/${product.id}/designs`
        : `/api/merchandise/designs/${loadedDesignId}`;
      const response = await fetch(url, {
        method: loadedDesignId === null ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setSaveError(typeof body['error'] === 'string' ? body['error'] : 'Could not save this design.');
        return;
      }
      // THE SERVER CONFIRMED IT — only now is this "saved", and only now
      // does the dirty-state baseline move.
      savedSnapshotRef.current = snapshot;
      // NEVER MANUFACTURE AN ID (Phase 51): the URL is only ever updated
      // from the server's OWN confirmed id, never from a guess, and never
      // before this `response.ok` check above has already passed.
      const confirmedId = typeof body['id'] === 'string' ? body['id'] : null;
      setLoadedDesignId(confirmedId ?? loadedDesignId);
      setSaveSuccess(loadedDesignId === null ? 'Saved as a new design.' : 'Changes saved.');
      // The listing panel's own preview regenerates from this confirmed
      // write, not from a work-in-progress canvas -- see its own effect.
      setDesignVersion((v) => v + 1);
      if (confirmedId !== null) syncDesignUrl(confirmedId);
      const listed = await fetch(`/api/merchandise/products/${product.id}/designs`);
      if (listed.ok) {
        const listedBody = await listed.json() as { designs: MerchandiseDesign[] };
        setDesigns(listedBody.designs);
      }
    } finally {
      setSaving(false);
    }
  }, [product.id, designName, colorHex, regionColors, sleeve, view, views, loadedDesignId, snapshot, syncDesignUrl]);

  const loadDesign = useCallback(async (design: MerchandiseDesign) => {
    loadGenerationRef.current += 1;
    setDesignLoadError(null);
    setSaveError(null); setSaveSuccess(null); setConfirmDeleteId(null);
    setColorHex(design.garmentColorHex);
    setRegionColors(design.regionColors);
    setSleeve(design.sleeve);
    setDesignName(design.name);
    setLegacyEmbroideryApplied(design.legacyEmbroideryApplied);
    setLoadedDesignId(design.id);
    setView(design.view);

    const printSourceFor = (v: MerchView): PrintSource => {
      const conceptId = v === 'front' ? design.printSourceDesignRequestConceptId : design.backPrintSourceDesignRequestConceptId;
      const imageId = v === 'front' ? design.printSourceMoodboardImageId : design.backPrintSourceMoodboardImageId;
      const resolved = v === 'front' ? design.printSource : design.backPrintSource;
      if (conceptId !== null) {
        const available = resolved?.available ?? false;
        const conceptUrl = resolved?.url ?? null;
        const designRequestId = resolved?.designRequestId ?? null;
        setKnownConcepts((prev) => ({ ...prev, [conceptId]: { url: conceptUrl, available, designRequestId } }));
        return { kind: 'concept', id: conceptId, url: conceptUrl, available, designRequestId };
      }
      if (imageId !== null) return { kind: 'moodboard', id: imageId };
      return null;
    };

    // EACH REGION'S OWN SOURCE, the same two-kind resolution `printSourceFor`
    // above does for the whole-garment print — a concept-kind entry's
    // already-resolved `concept` (from the server's real `resolveConceptPrintSource`
    // check) is registered into `knownConcepts` too, so it shows correctly
    // in that region's own picker without a second round trip.
    const regionPrintFor = (v: MerchView): Partial<Record<GarmentRegionKey, RegionPrintSlot>> => {
      const out: Partial<Record<GarmentRegionKey, RegionPrintSlot>> = {};
      for (const [region, entry] of Object.entries(design.regionPrint[v])) {
        if (entry.kind === 'design_request_concept' && entry.conceptId !== null) {
          const available = entry.concept?.available ?? false;
          const url = entry.concept?.url ?? null;
          const designRequestId = entry.concept?.designRequestId ?? null;
          setKnownConcepts((prev) => ({ ...prev, [entry.conceptId as string]: { url, available, designRequestId } }));
          out[region as GarmentRegionKey] = {
            source: { kind: 'concept', id: entry.conceptId, url, available, designRequestId },
            placement: entry.placement,
          };
        } else if (entry.kind === 'moodboard_image' && entry.moodboardImageId !== null) {
          out[region as GarmentRegionKey] = {
            source: { kind: 'moodboard', id: entry.moodboardImageId },
            placement: entry.placement,
          };
        }
      }
      return out;
    };

    const next: Record<MerchView, ViewState> = { front: emptyView('front'), back: emptyView('back') };
    for (const v of VIEWS) {
      const saved = design.embroidery[v];
      next[v] = {
        printSource: printSourceFor(v),
        printSourceOrphaned: v === 'front' ? design.printSourceOrphaned : design.backPrintSourceOrphaned,
        printPlacement: design.print[v],
        regionPrint: regionPrintFor(v),
        embroidery: saved === null ? emptyEmbroidery() : {
          sourceSha256: saved.design.sourceSha256, sourceName: saved.design.sourceName,
          settings: {
            style: saved.design.style, density: saved.design.density, stitchLength: saved.design.stitchLength,
            thickness: saved.design.thickness, simplify: saved.design.simplify,
            removeBackground: saved.design.removeBackground, threadKeys: saved.design.threadKeys,
          },
          placement: saved.design.placement,
          pendingFile: null, sourceUrl: saved.available ? saved.sourceUrl : null, plan: null,
          available: saved.available,
          loading: saved.available && saved.sourceUrl !== null, error: null,
        },
      };
    }
    setViews(next);

    // THE BASELINE MOVES NOW — before the async artwork restore below,
    // which affects only the PREVIEW (`plan`), not any saved field; a
    // design that opens with nothing edited yet must not read as dirty.
    savedSnapshotRef.current = JSON.stringify({
      colorHex: design.garmentColorHex, regionColors: design.regionColors, sleeve: design.sleeve, designName: design.name,
      views: VIEWS.map((v) => ({
        printSource: next[v].printSource, printPlacement: next[v].printPlacement,
        embroidery: {
          sourceSha256: next[v].embroidery.sourceSha256, pendingFile: null,
          settings: next[v].embroidery.settings, placement: next[v].embroidery.placement,
        },
        regionPrint: next[v].regionPrint,
      })),
    });

    for (const v of VIEWS) {
      const saved = design.embroidery[v];
      if (saved !== null && saved.available && saved.sourceUrl !== null) {
        void buildPlanFor(v, { url: saved.sourceUrl }, next[v].embroidery.settings);
      }
    }
  }, [buildPlanFor]);

  /** The MANUAL "load" click, and the ONLY place that both loads a design
   * AND writes its id into the URL in the same action (Phase 51) — "Opening
   * a different design must update the URL and loaded state together." The
   * reactive effect below never calls `syncDesignUrl` itself; the URL is
   * already correct by the time that effect runs for a change THIS
   * function made. */
  const selectDesign = useCallback((design: MerchandiseDesign) => {
    void loadDesign(design);
    syncDesignUrl(design.id);
  }, [loadDesign, syncDesignUrl]);

  /** The actual field-clearing both `startNewDesign` and the URL-reactive
   * effect's "not found" branch need (Phase 51) -- factored out so the
   * two call sites cannot drift, while leaving each free to decide its
   * OWN answer to "does the URL change too", which is where they
   * deliberately differ (see each call site's own comment). */
  const resetToBlank = useCallback(() => {
    loadGenerationRef.current += 1;
    setLoadedDesignId(null);
    setDesignName('');
    setSaveError(null); setSaveSuccess(null); setConfirmDeleteId(null);
    setColorHex(COLOR_SWATCHES[11]?.hex ?? COLOR.surface);
    setRegionColors({});
    setSleeve('Short');
    setLegacyEmbroideryApplied(false);
    setViews({ front: emptyView('front'), back: emptyView('back') });
    savedSnapshotRef.current = '';
  }, []);

  const startNewDesign = useCallback(() => {
    setDesignLoadError(null);
    resetToBlank();
    // The URL must drop `?design=` together with the state -- otherwise
    // the reactive effect below sees a URL that still names the OLD
    // design and reloads it right back, undoing "start fresh" on its own
    // next run.
    syncDesignUrl(null);
  }, [resetToBlank, syncDesignUrl]);

  /**
   * `?design=` DRIVES THIS COMPONENT'S LOADED DESIGN, not the other way
   * around (Phase 51) — replaces the old "runs once on mount" effect.
   * Naturally covers the FIRST load too: `lastSyncedDesignIdRef` starts
   * `null`, so if the URL already names a design on first render, the
   * branches below fire exactly once, the same as the old mount-only
   * effect did.
   *
   * GUARDED ON `lastSyncedDesignIdRef`, NOT `loadedDesignId` — see that
   * ref's own declaration for the first race this avoids (comparing
   * against `loadedDesignId` wiped every just-saved design back to
   * blank, because `setState` is synchronous and `router.replace` is
   * not).
   *
   * DEPENDS ONLY ON `[urlDesignId]`, DELIBERATELY NOT ON `designs` OR THE
   * CALLBACKS BELOW, which IS an exhaustive-deps suppression, but a
   * justified one — found by reproducing a SECOND real race, not assumed:
   * `designs` updates (via `saveDesign`'s own post-save re-fetch)
   * slightly BEFORE Next's router finishes applying `syncDesignUrl`'s
   * `router.replace` and `searchParams` catches up. With `designs` in
   * the dependency list, that update alone re-ran this effect WHILE
   * `urlDesignId` was still its OLD (pre-replace) value — which no
   * longer equalled the ref `syncDesignUrl` had just set ahead of time,
   * so the effect read that gap as "the URL disagrees, revert" and
   * called `startNewDesign()` on every single save. The fix is for this
   * effect to react to ONE thing only — the URL's own design id actually
   * changing — and nothing else; `designs`/`loadDesign`/`startNewDesign`/
   * `resetToBlank` are still read FRESH via closure whenever the effect
   * does run, since the component re-renders (and this callback is
   * recreated) on every state change regardless of what the dependency
   * array says.
   */
  useEffect(() => {
    // The URL catching up with a change this page asked for, even a
    // superseded one, is never a reason to load or reset anything.
    const arrival = designUrlArrived(pendingDesignUrlsRef.current, urlDesignId);
    pendingDesignUrlsRef.current = arrival.pending;
    if (arrival.kind === 'ours') return;
    if (urlDesignId === lastSyncedDesignIdRef.current) return;
    lastSyncedDesignIdRef.current = urlDesignId;
    if (urlDesignId === null) {
      setDesignLoadError(null);
      startNewDesign();
      return;
    }
    const match = designs.find((d) => d.id === urlDesignId);
    if (match !== undefined) {
      setDesignLoadError(null);
      void loadDesign(match);
      return;
    }
    // HONEST AND RECOVERABLE: the URL names a design that does not
    // resolve against this product's own designs (deleted, wrong org, a
    // stale/mistyped link) — never a silently stale previous design left
    // on screen while the URL claims a different one, and never a
    // permanently stuck preview either. The customiser opens blank, with
    // a visible reason. Deliberately does NOT call `syncDesignUrl(null)`
    // here, unlike `startNewDesign` -- the bad id stays visible in the
    // address bar so a refresh reproduces the same honest message rather
    // than silently rewriting the URL out from under a link the user
    // actually followed.
    setDesignLoadError('This saved design could not be found. It may have been deleted, or the link may be out of date.');
    resetToBlank();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the comment above this effect for exactly why
  }, [urlDesignId]);

  const saveAsNewDesign = useCallback(() => {
    setLoadedDesignId(null);
    setSaveSuccess(null);
    syncDesignUrl(null);
    // THE BASELINE MOVES TOO — the on-screen state is no longer "the
    // loaded design, unedited"; it is "a fork of it that has not been
    // saved as its own design yet". Without this, `dirty` stayed false
    // (nothing in `views`/`colorHex` actually changed by clicking this),
    // so the indicator kept reading "Saved" even though no new row had
    // been created — a real finding from this phase's own audit, fixed
    // before it reached anyone relying on that indicator to know whether
    // navigating away was safe.
    savedSnapshotRef.current = '';
  }, []);

  /**
   * THE EXPORT CANVAS, SHARED (Phase 50) — same shape
   * `EmbroideryStudio.tsx`'s own `exportPng` already uses: an offscreen
   * canvas, larger than the live preview, drawn through the SAME compose
   * functions rather than a second implementation. "What downloads is
   * what was on screen" is Embroidery Studio's own stated principle for
   * its half of this; print is the one deliberate exception — it gets the
   * SAME multiply-shadow treatment embroidery's own compositing already
   * has (see `composePrintOnGarment`'s own comment), which is a strict
   * improvement over the live CSS-blended `<img>`, not a different look
   * invented for export alone.
   *
   * Extracted from `exportMerchandise` below so the "Prepare for sale"
   * panel's own preview/product-sheet image is the SAME pixels the
   * export button produces — one compositor, two consumers, not a second
   * one invented for the listing panel.
   */
  const buildExportCanvas = useCallback(async (): Promise<{ canvas: HTMLCanvasElement; errors: string[] } | null> => {
    if (garmentImage === null) return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx === null) return null;
    const errors: string[] = [];
    const scale = 1600 / MERCH_FRAME.w;
    canvas.width = 1600;
    canvas.height = Math.round(MERCH_FRAME.h * scale);
    composeOnGarment(ctx, garmentImage, currentEmbroidery.plan, currentEmbroidery.placement, canvas.width, canvas.height);

    if (selectedPrintUrl !== null) {
      const printImg = await loadImage(selectedPrintUrl);
      if (printImg === null) {
        errors.push('The print image could not be loaded for export, so it was left out.');
      } else {
        composePrintOnGarment(ctx, garmentImage, printImg, views[view].printPlacement, canvas.width, canvas.height);
      }
    }

    // EACH REGION'S OWN PRINT, AFTER THE WHOLE-GARMENT ONE — drawn with
    // the SAME compositor, given that region's own clip path, so what
    // downloads matches what the live preview's own region mask already
    // shows. A region whose source cannot be resolved (a moodboard image
    // no longer in the project's loaded list, or a concept that is not
    // currently available) is skipped with a reported error, never
    // silently treated as "no print on that part" when one was actually
    // assigned.
    for (const [regionKey, slot] of Object.entries(views[view].regionPrint)) {
      const regionPathD = garmentRegionPath(productType, regionKey as GarmentRegionKey, view);
      if (regionPathD === null) continue;
      const resolved = resolveRegionPrintUrl(slot.source);
      if (resolved === null) {
        errors.push(`The ${regionKey} print image could not be resolved for export, so it was left out.`);
        continue;
      }
      const regionImg = await loadImage(resolved.url);
      if (regionImg === null) {
        errors.push(`The ${regionKey} print image could not be loaded for export, so it was left out.`);
        continue;
      }
      composePrintOnGarment(ctx, garmentImage, regionImg, slot.placement, canvas.width, canvas.height, regionPathD);
    }

    return { canvas, errors };
  }, [
    garmentImage, currentEmbroidery.plan, currentEmbroidery.placement, selectedPrintUrl, views, view,
    productType, resolveRegionPrintUrl,
  ]);

  const exportMerchandise = useCallback(async () => {
    setExportError(null);
    setExporting(true);
    try {
      const result = await buildExportCanvas();
      if (result === null) { setExportError('Could not prepare the export canvas.'); return; }
      if (result.errors.length > 0) setExportError(result.errors[0] ?? null);
      downloadCanvas(result.canvas, `${product.name}-${view}`);
    } finally {
      setExporting(false);
    }
  }, [
    buildExportCanvas, product.name, view,
  ]);

  // ── PREPARE FOR SALE callbacks (Phase 50) ──────────────────────────────

  /** Loads this design's own local draft when a SAVED design becomes
   * active, or seeds fresh defaults from the design/product's own real
   * fields when it has none yet. Deliberately NOT re-run on every
   * `designName` edit -- it seeds once per design load, the same "seed
   * once, then let the user's own edits stand" rule `loadDesign` itself
   * already follows for every other field. */
  useEffect(() => {
    if (loadedDesignId === null) {
      setListingSavedAt(null);
      return;
    }
    const existing = readListingDraft(loadedDesignId);
    if (existing !== null) {
      setListingName(existing.name);
      setListingDescription(existing.description);
      setListingMrp(existing.mrp);
      setListingPrice(existing.price);
      setListingHashtags(existing.hashtags);
      setListingSavedAt(existing.savedAt);
    } else {
      setListingName(designName);
      setListingDescription('');
      setListingMrp('');
      setListingPrice('');
      setListingHashtags([]);
      setListingSavedAt(null);
    }
    setListingPriceError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed-once, see comment above
  }, [loadedDesignId]);

  /**
   * Regenerates the listing's own preview image from the REAL export
   * pipeline whenever a save is actually confirmed (`designVersion`) --
   * never from on-screen state that has not been saved, since a listing
   * is prepared from a FINALISED design.
   *
   * `garmentImage` is ALSO a dependency, deliberately, even though it is
   * not itself something a save changes: on a design opened via
   * `?design=` (server-resolved, not the in-page "load" click),
   * `loadedDesignId` is already set the moment this effect first runs,
   * but the garment's own `<img>` is still loading asynchronously --
   * without this, `buildExportCanvas` returns null exactly once (because
   * `garmentImage` was still null at that instant) and the panel is
   * stuck reporting "Could not render a preview" forever, since nothing
   * re-triggers the effect once the image actually arrives. Confirmed by
   * reproducing it via a real `?design=` deep link before writing this
   * fix. `buildExportCanvas` itself is NOT a dependency -- its identity
   * also changes on every live colour/print/embroidery edit, which would
   * defeat the "only on a confirmed save" intent this effect exists for.
   */
  useEffect(() => {
    if (loadedDesignId === null) { setListingPreviewUrl(null); return; }
    if (garmentImage === null) return;
    let cancelled = false;
    setListingPreviewError(null);
    void (async () => {
      const result = await buildExportCanvas();
      if (cancelled) return;
      if (result === null) { setListingPreviewError('Could not render a preview from this design.'); return; }
      if (result.errors.length > 0) setListingPreviewError(result.errors[0] ?? null);
      setListingPreviewUrl(result.canvas.toDataURL('image/png'));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately NOT depending on buildExportCanvas, see comment above
  }, [loadedDesignId, designVersion, garmentImage]);

  const hasPrint = selectedPrintUrl !== null;
  const hasEmbroidery = currentEmbroidery.plan !== null;

  const applySuggestedDescription = useCallback(() => {
    setListingDescription(suggestDescription({
      productName: listingName.trim() === '' ? product.name : listingName,
      productTypeLabel: PRODUCT_TYPE_LABEL[productType] ?? productType,
      collectionName: collection.name,
      colourName: colourLabel(colorHex),
      hasPrint, hasEmbroidery,
    }));
  }, [listingName, product.name, productType, collection.name, colorHex, hasPrint, hasEmbroidery]);

  const applySuggestedHashtags = useCallback(() => {
    setListingHashtags(suggestHashtags({
      productTypeLabel: PRODUCT_TYPE_LABEL[productType] ?? productType,
      collectionName: collection.name,
      colourName: colourLabel(colorHex),
      hasPrint, hasEmbroidery,
    }));
  }, [productType, collection.name, colorHex, hasPrint, hasEmbroidery]);

  const removeHashtag = useCallback((tag: string) => {
    setListingHashtags((prev) => prev.filter((t) => t !== tag));
  }, []);

  const saveListing = useCallback(() => {
    if (loadedDesignId === null) return;
    const error = validateListingPrices(listingMrp, listingPrice);
    setListingPriceError(error);
    if (error !== null) return;
    const draft: ListingDraft = {
      name: listingName.trim() === '' ? product.name : listingName,
      description: listingDescription, mrp: listingMrp, price: listingPrice,
      hashtags: listingHashtags, savedAt: new Date().toISOString(),
    };
    writeListingDraft(loadedDesignId, draft);
    setListingSavedAt(draft.savedAt);
  }, [loadedDesignId, listingMrp, listingPrice, listingName, product.name, listingDescription, listingHashtags]);

  const downloadProductSheet = useCallback(async () => {
    if (loadedDesignId === null) return;
    setSheetDownloading(true);
    try {
      const result = await buildExportCanvas();
      if (result === null) { setListingPreviewError('Could not render this design for the product sheet.'); return; }
      const html = buildProductSheetHtml({
        imageDataUrl: result.canvas.toDataURL('image/png'),
        name: listingName.trim() === '' ? product.name : listingName,
        description: listingDescription,
        mrp: listingMrp.trim() === '' ? '—' : listingMrp,
        price: listingPrice.trim() === '' ? '—' : listingPrice,
        hashtags: listingHashtags,
        collectionName: collection.name,
        productTypeLabel: PRODUCT_TYPE_LABEL[productType] ?? productType,
        colourName: colourLabel(colorHex),
      });
      downloadBlob(new Blob([html], { type: 'text/html' }), `${listingName.trim() === '' ? product.name : listingName}-product-sheet.html`);
    } finally {
      setSheetDownloading(false);
    }
  }, [
    loadedDesignId, buildExportCanvas, listingName, product.name, listingDescription, listingMrp, listingPrice,
    listingHashtags, collection.name, productType, colorHex,
  ]);

  const deleteDesign = useCallback(async (id: string) => {
    setDeleting(true);
    try {
      const response = await fetch(`/api/merchandise/designs/${id}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 204) {
        setSaveError('Could not delete this design.');
        return;
      }
      setDesigns((prev) => prev.filter((d) => d.id !== id));
      if (loadedDesignId === id) startNewDesign();
      setConfirmDeleteId(null);
    } finally {
      setDeleting(false);
    }
  }, [loadedDesignId, startNewDesign]);

  return (
    <div className="merch-customizer" data-testid="merchandise-customizer">
      {designLoadError !== null ? (
        <p className="field__problem" role="alert" data-testid="merchandise-design-load-error">{designLoadError}</p>
      ) : null}
      <div className="merch-customizer__layout">
        <section className="merch-customizer__preview" data-testid="merchandise-preview">
          <div className="merch-customizer__view-toggle" role="tablist" aria-label="Front or back">
            {VIEWS.map((v, i) => (
              <button
                key={v}
                ref={(el) => { viewTabRefs.current[i] = el; }}
                type="button"
                role="tab"
                aria-selected={view === v}
                className={`merch-customizer__view-tab${view === v ? ' is-active' : ''}`}
                data-testid={`merchandise-view-${v}`}
                onClick={() => setView(v)}
                onKeyDown={(e) => onViewTabKeyDown(e, i)}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>

          <div
            className="merch-customizer__frame"
            data-testid="merchandise-canvas-frame"
            ref={frameRef}
            onPointerDown={(e) => {
              if (effectiveDragTarget === null) return;
              draggingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              moveTo(e);
            }}
            onPointerMove={(e) => { if (draggingRef.current) moveTo(e); }}
            onPointerUp={(e) => { draggingRef.current = false; e.currentTarget.releasePointerCapture(e.pointerId); }}
            onPointerCancel={() => { draggingRef.current = false; }}
          >
            {garmentImage === null ? (
              <p className="merch-customizer__loading">Loading the garment…</p>
            ) : (
              <>
                <canvas
                  ref={canvasRef}
                  className="merch-customizer__canvas"
                  data-testid="merchandise-canvas"
                  style={{ width: '100%', height: '100%' }}
                />
                {selectedPrintUrl !== null ? (
                  /* THE MASK WRAPPER — never transformed, never rotated,
                   * always exactly the frame's own box (`inset: 0`, the
                   * same coordinate space the canvas fills via its own
                   * 100%/100% sizing). A real defect this phase found by
                   * reasoning through the CSS cascade before writing
                   * anything: masking the PRINT <img> ITSELF would have
                   * put the mask inside that element's own local box,
                   * which the SAME `transform: rotate(...)` that moves the
                   * print would then rotate right along with it — a mask
                   * meant to represent the garment's FIXED silhouette has
                   * no business rotating when the user spins the print.
                   * Putting the mask on an untransformed wrapper and the
                   * (still freely transformed) print `<img>` INSIDE it
                   * keeps the two concerns separate: the wrapper clips to
                   * where the garment actually is, the child still moves,
                   * scales and rotates exactly as it always did. */
                  <div
                    className="merch-customizer__print-mask"
                    data-testid="merchandise-print-mask"
                    style={{
                      maskImage: `url(${printMaskUrl})`,
                      WebkitMaskImage: `url(${printMaskUrl})`,
                    }}
                  >
                    <img
                      src={selectedPrintUrl}
                      alt={moodboardPrint !== null ? `Print from ${moodboardPrint.boardName}` : 'Print from a generated concept'}
                      data-testid="merchandise-print-overlay"
                      className={`merch-customizer__print-overlay${effectiveDragTarget?.kind === 'print' ? ' is-drag-target' : ''}`}
                      style={{
                        left: `${views[view].printPlacement.x * 100}%`,
                        top: `${views[view].printPlacement.y * 100}%`,
                        width: `${views[view].printPlacement.scale * 100}%`,
                        transform: `translate(-50%, -50%) rotate(${views[view].printPlacement.rotation}deg)`,
                      }}
                    />
                  </div>
                ) : null}
                {/* EACH REGION'S OWN PRINT — same mask technique as the
                 * whole-garment overlay above, scoped to ONE region's own
                 * path (`garmentRegionMaskDataUrl`) instead of the whole
                 * silhouette, so it can never visually spill onto a
                 * neighbouring region even before export-time clipping is
                 * involved. A region naming a reference the project's
                 * already-loaded moodboards no longer contain, or a concept
                 * that is not currently available (`resolveRegionPrintUrl`
                 * returns null either way), renders nothing for THAT
                 * region, same honest "collect, do not invent" rule the
                 * whole-garment print already follows for an unresolvable
                 * source — the assignment itself is untouched in state and
                 * survives a save; the "no longer available" message sits
                 * in the controls panel, not invented here as a second
                 * copy. */}
                {Object.entries(views[view].regionPrint).map(([regionKey, slot]) => {
                  const resolved = resolveRegionPrintUrl(slot.source);
                  if (resolved === null) return null;
                  const maskUrl = garmentRegionMaskDataUrl(productType, regionKey as GarmentRegionKey, view);
                  if (maskUrl === '') return null;
                  return (
                    <div
                      key={regionKey}
                      className="merch-customizer__print-mask"
                      data-testid={`merchandise-region-print-mask-${regionKey}`}
                      style={{ maskImage: `url(${maskUrl})`, WebkitMaskImage: `url(${maskUrl})` }}
                    >
                      <img
                        src={resolved.url}
                        alt={`${resolved.alt} on the ${regionKey}`}
                        data-testid={`merchandise-region-print-overlay-${regionKey}`}
                        className={`merch-customizer__print-overlay${
                          effectiveDragTarget?.kind === 'regionPrint' && effectiveDragTarget.region === regionKey ? ' is-drag-target' : ''
                        }`}
                        style={{
                          left: `${slot.placement.x * 100}%`,
                          top: `${slot.placement.y * 100}%`,
                          width: `${slot.placement.scale * 100}%`,
                          transform: `translate(-50%, -50%) rotate(${slot.placement.rotation}deg)`,
                        }}
                      />
                    </div>
                  );
                })}
                {conceptUnavailable ? (
                  <p className="merch-customizer__print-unavailable" data-testid="merchandise-print-unavailable">
                    The generated concept chosen as print is no longer available.
                  </p>
                ) : null}
                {views[view].printSourceOrphaned ? (
                  <p className="merch-customizer__print-unavailable" data-testid="merchandise-print-source-orphaned">
                    The reference once chosen as print here has been deleted.
                  </p>
                ) : null}
                {currentEmbroidery.loading ? (
                  <p className="merch-customizer__print-unavailable" data-testid="merchandise-embroidery-loading">
                    Restoring the saved embroidery artwork…
                  </p>
                ) : null}
                {currentEmbroidery.error !== null ? (
                  <p className="merch-customizer__print-unavailable" role="alert" data-testid="merchandise-embroidery-restore-error">
                    {currentEmbroidery.error}
                  </p>
                ) : null}
              </>
            )}
          </div>
          <div className="merch-customizer__export-row">
            <button
              type="button" className="button button--ghost" data-testid="merchandise-export"
              disabled={garmentImage === null || exporting} onClick={() => void exportMerchandise()}
            >
              {exporting ? 'Exporting…' : `Export ${VIEW_LABEL[view]} Preview PNG`}
            </button>
            {exportError !== null ? (
              <p className="field__problem" role="alert" data-testid="merchandise-export-error">{exportError}</p>
            ) : null}
          </div>
          <p className="merch-customizer__caption merch-customizer__caption--muted" data-testid="merchandise-export-caption">
            <b>Preview PNG, at four times the on-screen size</b> — not a manufacturer print-ready file or a DST/PES
            machine embroidery file. Print and embroidery are both drawn with the same light/shadow treatment so
            the exported image is not merely a larger screenshot.
          </p>
          {/* WHICH TARGET DRAGGING MOVES — shown whenever more than one is
           * on screen at once, generalised in Phase 26 from print-vs-
           * -embroidery to include "the region currently selected in the
           * Independent part print panel, IF it has its own print". The
           * CURRENTLY ACTIVE one is also highlighted directly on the
           * overlay it moves (`is-drag-target`, below) — the understandable
           * indication of which print is being manipulated the brief asks
           * for, not only the button state here. */}
          {availableDragTargets.length > 1 ? (
            <div className="merch-customizer__drag-target" role="radiogroup" aria-label="Dragging the preview moves">
              {availableDragTargets.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={effectiveDragChoice === t}
                  className={`button button--ghost${effectiveDragChoice === t ? ' is-active' : ''}`}
                  data-testid={`merchandise-drag-target-${t}`}
                  onClick={() => setDragTarget(t)}
                >
                  Move: {t === 'print' ? 'Print' : t === 'embroidery' ? 'Embroidery'
                    : (regionPrintDragRegion !== null
                      ? (GARMENT_REGIONS[productType].find((r) => r.key === regionPrintDragRegion)?.label ?? regionPrintDragRegion)
                      : 'this part')}
                </button>
              ))}
            </div>
          ) : null}
          <p className="merch-customizer__caption">
            {PRODUCT_TYPE_LABEL[productType]} · {collection.name}
            {project !== null ? ` · ${project.title}` : null}
          </p>
          {dirty ? (
            <p className="merch-customizer__dirty" data-testid="merchandise-dirty-indicator">Unsaved changes</p>
          ) : loadedDesignId !== null ? (
            <p className="merch-customizer__saved-indicator" data-testid="merchandise-saved-indicator">Saved</p>
          ) : null}
        </section>

        <aside className="merch-customizer__controls">
          {productType === 'tshirt' ? (
            <div className="merch-customizer__group" data-testid="merchandise-garment-base">
              <h4 className="merch-customizer__group-title">Garment base</h4>
              <div className="merch-customizer__placement-presets">
                {GARMENT_BASE_PHOTOS.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    className={`button button--ghost${garmentBase === g.key ? ' is-active' : ''}`}
                    aria-pressed={garmentBase === g.key}
                    data-testid={`merchandise-garment-base-${g.key}`}
                    onClick={() => setGarmentBase(g.key)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              {garmentBase !== 'illustration' ? (
                <p className="merch-customizer__hint" data-testid="merchandise-garment-base-note">
                  {view === 'back'
                    ? 'This real photograph only covers the front view — the illustration is shown here until you switch back to front.'
                    : 'A real photographed garment, shown for placement only: garment colour and per-part recolouring below only apply to the illustration, and this choice is not yet saved as part of the design.'}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Garment colour</h4>
            <div className="merch-customizer__swatch-row">
              {COLOR_SWATCHES.map((s) => (
                <button
                  key={s.hex}
                  type="button"
                  className={`merch-customizer__swatch${colorHex === s.hex ? ' is-active' : ''}`}
                  style={{ background: s.hex }}
                  title={s.name}
                  aria-label={`Garment colour ${s.name}`}
                  aria-pressed={colorHex === s.hex}
                  data-testid="merchandise-color-swatch"
                  onClick={() => setColorHex(s.hex)}
                />
              ))}
              <input
                type="color"
                className="merch-customizer__swatch-custom"
                aria-label="Custom garment colour"
                value={colorHex}
                data-testid="merchandise-color-custom"
                onChange={(e) => setColorHex(e.target.value)}
              />
            </div>
          </div>

          {/* COLOUR AND PRINT ARE TWO CONTROLS FOR THE SAME QUESTION — "what
           * does this one part look like" — and used to sit in two
           * identically-weighted boxes with nothing visually tying them
           * together (Phase 27's own visual audit named this explicitly).
           * This wrapper changes only the CONTAINER: both sections below
           * keep their own existing data-testid, their own state, and their
           * own conditional rendering exactly as before — this groups them,
           * it does not merge their selection logic. */}
          {regions.length > 0 || regionPrintEligible.length > 0 ? (
            <div className="merch-customizer__part-cluster" data-testid="merchandise-part-cluster">
            {regions.length > 0 ? (
              <div className="merch-customizer__group merch-customizer__group--clustered" data-testid="merchandise-region-colors">
                <h4 className="merch-customizer__group-title">Recolour a part</h4>
                <p className="merch-customizer__hint">
                  Each part below is drawn as its own shape on this {PRODUCT_TYPE_LABEL[productType].toLowerCase()},
                  so changing one leaves the rest — and any print or embroidery — untouched. A part left
                  unset here just follows the garment colour above.
                </p>
                {regions.map((region) => {
                  const overridden = regionColors[region.key] !== undefined;
                  // THE SAME PART SELECTED BELOW, HIGHLIGHTED HERE — the
                  // explicit visual link the audit asked for, reusing the
                  // existing `regionPrintTarget` state rather than inventing
                  // a second "which part" value to keep in sync.
                  const isPrintTarget = regionPrintTarget === region.key;
                  return (
                    <div
                      key={region.key}
                      className={`merch-customizer__region-row${isPrintTarget ? ' is-active' : ''}`}
                    >
                      <label className="field field--inline">
                        <span className="field__label">{region.label}</span>
                        {/* THE SAME WASHED-OUT-AGAINST-WHITE DEFECT Phase 31
                         * found and fixed on the garment-level custom-colour
                         * swatch, confirmed here by a real screenshot: an
                         * unstyled native `<input type="color">`, at this
                         * garment's starting near-white colour, renders as a
                         * barely-visible grey dash rather than a legible
                         * swatch. That fix was never carried to this second,
                         * structurally identical control — reusing its own
                         * class rather than a second, near-duplicate one. */}
                        <input
                          type="color"
                          className="merch-customizer__swatch-custom"
                          aria-label={`${region.label} colour`}
                          value={regionColors[region.key] ?? colorHex}
                          data-testid={`merchandise-region-color-${region.key}`}
                          onChange={(e) => setRegionColors((prev) => ({ ...prev, [region.key]: e.target.value }))}
                        />
                      </label>
                      {overridden ? (
                        <button
                          type="button"
                          className="button button--ghost"
                          data-testid={`merchandise-region-color-reset-${region.key}`}
                          onClick={() => setRegionColors((prev) => {
                            const next = { ...prev };
                            delete next[region.key];
                            return next;
                          })}
                        >
                          Match garment colour
                        </button>
                      ) : (
                        <span className="merch-customizer__hint" data-testid={`merchandise-region-color-following-${region.key}`}>
                          Following garment colour
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
  
            {regionPrintEligible.length > 0 ? (
              <div className="merch-customizer__group merch-customizer__group--clustered" data-testid="merchandise-region-print">
                <h4 className="merch-customizer__group-title">Independent part print — {VIEW_LABEL[view]}</h4>
                <p className="merch-customizer__hint">
                  Give ONE part of this {PRODUCT_TYPE_LABEL[productType].toLowerCase()} its own print —
                  independent of the whole-garment print below, and of every other part. Pulled from an
                  existing Moodboard reference, same as the print below; adjusting one part&apos;s
                  position, size or rotation never moves another part&apos;s.
                </p>
                <label className="field">
                  <span className="field__label">Part</span>
                  <select
                    className="field__input"
                    data-testid="merchandise-region-print-part-select"
                    value={regionPrintTarget ?? ''}
                    onChange={(e) => setRegionPrintTarget(e.target.value as GarmentRegionKey)}
                  >
                    {regionPrintEligible.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </label>
                {regionPrintTarget !== null ? (() => {
                  const slot = views[view].regionPrint[regionPrintTarget];
                  const conceptUnavailableHere = slot?.source.kind === 'concept' && !slot.source.available;
                  return (
                    <>
                      <select
                        className="field__input"
                        aria-label="Print on this part"
                        data-testid={`merchandise-region-print-select-${regionPrintTarget}`}
                        value={slot === undefined ? '' : slot.source.kind === 'moodboard' ? slot.source.id : `concept:${slot.source.id}`}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '') { setRegionPrintSource(regionPrintTarget, null); return; }
                          if (v.startsWith('concept:')) {
                            const id = v.slice('concept:'.length);
                            const known = knownConcepts[id];
                            setRegionPrintSource(regionPrintTarget, {
                              kind: 'concept', id, url: known?.url ?? null, available: known?.available ?? false,
                              designRequestId: known?.designRequestId ?? null,
                            });
                            return;
                          }
                          setRegionPrintSource(regionPrintTarget, { kind: 'moodboard', id: v });
                        }}
                      >
                        <option value="">No print on this part</option>
                        {referenceImages.length > 0 ? (
                          <optgroup label="Moodboard references">
                            {referenceImages.map((img) => (
                              <option key={img.id} value={img.id}>{img.boardName} — {img.category}</option>
                            ))}
                          </optgroup>
                        ) : null}
                        {Object.keys(knownConcepts).length > 0 ? (
                          <optgroup label="Generated concepts">
                            {Object.entries(knownConcepts).map(([id]) => (
                              <option key={id} value={`concept:${id}`}>Generated concept</option>
                            ))}
                          </optgroup>
                        ) : null}
                      </select>
                      {conceptUnavailableHere ? (
                        <p
                          className="field__problem"
                          role="alert"
                          data-testid={`merchandise-region-print-concept-unavailable-${regionPrintTarget}`}
                        >
                          The generated concept assigned to this part is no longer available. Choose a
                          different source — the rest of this design is untouched.
                        </p>
                      ) : null}
                      {slot !== undefined ? (
                        <>
                          <label className="field">
                            <span className="field__label">Size</span>
                            <input
                              type="range" min={0.05} max={0.9} step={0.01}
                              data-testid={`merchandise-region-print-scale-${regionPrintTarget}`}
                              value={slot.placement.scale}
                              onChange={(e) => patchRegionPrintPlacement(regionPrintTarget, { scale: Number(e.target.value) })}
                            />
                          </label>
                          <label className="field">
                            <span className="field__label">Rotation</span>
                            <input
                              type="range" min={-180} max={180} step={1}
                              data-testid={`merchandise-region-print-rotation-${regionPrintTarget}`}
                              value={slot.placement.rotation}
                              onChange={(e) => patchRegionPrintPlacement(regionPrintTarget, { rotation: Number(e.target.value) })}
                            />
                          </label>
                          <button
                            type="button" className="button button--ghost"
                            data-testid={`merchandise-region-print-remove-${regionPrintTarget}`}
                            onClick={() => setRegionPrintSource(regionPrintTarget, null)}
                          >
                            Remove print from this part
                          </button>
                        </>
                      ) : null}
                    </>
                  );
                })() : null}
              </div>
            ) : null}
            </div>
          ) : null}

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Print — {VIEW_LABEL[view]}</h4>
            <p className="merch-customizer__hint">
              Pulled from an existing Moodboard reference, or a generated Design Request concept —
              nothing uploaded here a second time. Independent per side.
            </p>
            <select
              className="field__input"
              aria-label={`Print — ${VIEW_LABEL[view]}`}
              data-testid="merchandise-print-select"
              value={printSource === null ? '' : printSource.kind === 'moodboard' ? printSource.id : `concept:${printSource.id}`}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '') { patchView(view, { printSource: null }); return; }
                if (v.startsWith('concept:')) {
                  const id = v.slice('concept:'.length);
                  const known = knownConcepts[id];
                  patchView(view, {
                    printSource: {
                      kind: 'concept', id, url: known?.url ?? null, available: known?.available ?? false,
                      designRequestId: known?.designRequestId ?? null,
                    },
                  });
                  return;
                }
                patchView(view, { printSource: { kind: 'moodboard', id: v } });
              }}
            >
              <option value="">No print</option>
              {referenceImages.length > 0 ? (
                <optgroup label="Moodboard references">
                  {referenceImages.map((img) => (
                    <option key={img.id} value={img.id}>{img.boardName} — {img.category}</option>
                  ))}
                </optgroup>
              ) : null}
              {Object.keys(knownConcepts).length > 0 ? (
                <optgroup label="Generated concepts">
                  {Object.entries(knownConcepts).map(([id]) => (
                    <option key={id} value={`concept:${id}`}>Generated concept</option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            {referenceImages.length === 0 && Object.keys(knownConcepts).length === 0 ? (
              <p className="merch-customizer__hint">No reference images yet. Add one on the Moodboards page, then come back.</p>
            ) : null}
            {printSource !== null ? (
              <>
                {HAS_NO_SLEEVES.has(productType) ? (
                  <p className="merch-customizer__hint" data-testid="merchandise-no-sleeve-note">
                    This product has no sleeves, so a sleeve placement is not offered here.
                  </p>
                ) : null}
                <div className="merch-customizer__placement-presets" data-testid="merchandise-print-placements">
                  {presets.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      className={`button button--ghost${views[view].printPlacement.preset === preset.key ? ' is-active' : ''}`}
                      onClick={() => patchView(view, { printPlacement: presetGeometry(preset.key) })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <label className="field">
                  <span className="field__label">Print size</span>
                  <input
                    type="range" min={0.1} max={0.9} step={0.01}
                    data-testid="merchandise-print-scale"
                    value={views[view].printPlacement.scale}
                    onChange={(e) => patchView(view, {
                      printPlacement: { ...views[view].printPlacement, scale: Number(e.target.value) },
                    })}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Print rotation</span>
                  <input
                    type="range" min={-180} max={180} step={1}
                    data-testid="merchandise-print-rotation"
                    value={views[view].printPlacement.rotation}
                    onChange={(e) => patchView(view, {
                      printPlacement: { ...views[view].printPlacement, rotation: Number(e.target.value) },
                    })}
                  />
                </label>
                <button
                  type="button" className="button button--ghost" data-testid="merchandise-print-remove"
                  onClick={() => patchView(view, { printSource: null })}
                >
                  Remove print from {VIEW_LABEL[view].toLowerCase()}
                </button>
                {printSource?.kind === 'concept' && printSource.designRequestId !== null ? (
                  <Link
                    className="merch-customizer__provenance-link"
                    data-testid="merchandise-print-provenance-link"
                    href={hrefFor('design-request', printSource.designRequestId)}
                  >
                    View the Design Request this concept came from
                  </Link>
                ) : null}
                {printSource?.kind === 'moodboard' && moodboardPrint !== null ? (
                  // The SAME reference identity already named in the print
                  // overlay's own alt text — shown here as VISIBLE text too,
                  // not only to assistive tech, with a path back to where it
                  // lives. Moodboards has no per-image deep link yet (an
                  // image is reached by opening its board's detail panel),
                  // so this names the board rather than linking straight to
                  // the one image — honest about what IS reachable today.
                  <p className="merch-customizer__provenance-note" data-testid="merchandise-print-reference-note">
                    From Moodboard reference: {moodboardPrint.boardName} — {moodboardPrint.category}
                    {' · '}
                    <Link href="/moodboards">Open Moodboards</Link>
                  </p>
                ) : null}
              </>
            ) : null}
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Embroidery — {VIEW_LABEL[view]}</h4>
            <p className="merch-customizer__hint">
              Reuses Embroidery Studio&apos;s own stitch-plan pipeline — the same compositor, a
              different garment. Independent per side; saved artwork is restored on reload.
            </p>
            <input
              ref={embroideryFileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              data-testid="merchandise-embroidery-file-input"
              disabled={!embroideryHydrated}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file !== undefined) onEmbroideryFile(view, file);
              }}
            />
            <button
              type="button" className="button button--ghost" data-testid="merchandise-embroidery-upload"
              disabled={!embroideryHydrated} onClick={() => embroideryFileInput.current?.click()}
            >
              Upload artwork to embroider
            </button>
            {currentEmbroidery.error !== null ? (
              <p className="field__problem" role="alert" data-testid="merchandise-embroidery-error">{currentEmbroidery.error}</p>
            ) : null}
            {legacyEmbroideryApplied && view === 'front' && currentEmbroidery.plan === null ? (
              <p className="merch-customizer__hint" data-testid="merchandise-legacy-embroidery-note">
                Embroidery was applied in an earlier version of this tool, before artwork was saved. Upload it again to restore it.
              </p>
            ) : null}
            {/* A PLAN EXISTS BUT NOTHING WAS LEFT TO STITCH — a real,
             * previously-silent gap this phase's own pixel-level evaluation
             * suite found: `removeBorderRegion` (background removal, on by
             * default, with no toggle anywhere in THIS panel — unlike
             * Embroidery Studio's own `emb-background-keep`/`-remove`
             * controls) can legitimately flood-fill an entire flat-coloured
             * image away as "border", leaving `plan.stitches.length === 0`.
             * The settings panel below only ever checked `plan !== null`,
             * which is true for this degenerate plan too — so the full
             * editing UI appeared as though embroidery had been applied,
             * while the garment showed nothing at all, with no error and no
             * explanation. Fixed with the smallest honest addition: say so,
             * without touching the shared pipeline or restructuring the
             * panel that already renders. */}
            {currentEmbroidery.plan !== null && currentEmbroidery.plan.stitches.length === 0 ? (
              <p className="merch-customizer__hint" data-testid="merchandise-embroidery-empty-plan">
                Nothing from this artwork is actually visible on the garment — background removal
                left no stitches. Try artwork with real transparency, or a design that contrasts
                against its own edges rather than filling the frame in one flat colour.
              </p>
            ) : null}
            {currentEmbroidery.plan !== null ? (
              <>
                <select
                  className="field__input"
                  data-testid="merchandise-embroidery-style"
                  value={currentEmbroidery.settings.style}
                  onChange={(e) => {
                    rebuildEmbroiderySettings(view, { style: e.target.value as EmbroiderySettings['style'] });
                  }}
                >
                  <option value="satin">Satin</option>
                  <option value="flat">Flat</option>
                  <option value="puff">Puff</option>
                </select>
                {HAS_NO_SLEEVES.has(productType) ? (
                  <p className="merch-customizer__hint" data-testid="merchandise-embroidery-no-sleeve-note">
                    This product has no sleeves, so a sleeve placement is not offered here.
                  </p>
                ) : null}
                <div className="merch-customizer__placement-presets" data-testid="merchandise-embroidery-placements">
                  {presets.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      className={`button button--ghost${currentEmbroidery.placement.preset === preset.key ? ' is-active' : ''}`}
                      onClick={() => patchEmbroidery(view, { placement: presetGeometry(preset.key) })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <label className="field">
                  <span className="field__label">Embroidery size</span>
                  <input
                    type="range" min={0.05} max={0.9} step={0.01}
                    data-testid="merchandise-embroidery-scale"
                    value={currentEmbroidery.placement.scale}
                    onChange={(e) => patchEmbroidery(view, {
                      placement: { ...currentEmbroidery.placement, preset: 'custom', scale: Number(e.target.value) },
                    })}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Embroidery rotation</span>
                  <input
                    type="range" min={-180} max={180} step={1}
                    data-testid="merchandise-embroidery-rotation"
                    value={currentEmbroidery.placement.rotation}
                    onChange={(e) => patchEmbroidery(view, {
                      placement: { ...currentEmbroidery.placement, rotation: Number(e.target.value) },
                    })}
                  />
                </label>
                <button
                  type="button" className="button button--ghost" data-testid="merchandise-embroidery-remove"
                  onClick={() => removeEmbroidery(view)}
                >
                  Remove embroidery from {VIEW_LABEL[view].toLowerCase()}
                </button>
              </>
            ) : null}
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Sleeve length</h4>
            <p className="merch-customizer__hint">
              A note for production, not a render — no template here draws a second silhouette per
              length yet, so this does not change the preview above.
            </p>
            <select
              className="field__input"
              aria-label="Sleeve length"
              data-testid="merchandise-sleeve-select"
              value={sleeve}
              onChange={(e) => setSleeve(e.target.value as (typeof SLEEVE_STYLES)[number])}
            >
              {SLEEVE_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">
              {loadedDesignId === null ? 'Save this design' : 'Editing a saved design'}
            </h4>
            <label className="field">
              <span className="field__label">Name</span>
              <input
                className="field__input"
                data-testid="merchandise-design-name"
                value={designName}
                onChange={(e) => setDesignName(e.target.value)}
                placeholder="First pass"
                maxLength={120}
              />
            </label>
            <button
              type="button" className="button" data-testid="merchandise-design-save"
              disabled={saving} onClick={() => void saveDesign()}
            >
              {saving ? 'Saving…' : loadedDesignId === null ? 'Save design' : 'Save changes'}
            </button>
            {loadedDesignId !== null ? (
              <div className="merch-customizer__secondary-actions">
                <button type="button" className="button button--ghost" data-testid="merchandise-design-save-as-new" onClick={saveAsNewDesign}>
                  Save as a new design
                </button>
                <button type="button" className="button button--ghost" data-testid="merchandise-design-new" onClick={startNewDesign}>
                  Discard and start fresh
                </button>
              </div>
            ) : null}
            {saveError !== null ? (
              <p className="field__problem" role="alert" data-testid="merchandise-design-save-error">{saveError}</p>
            ) : null}
            {saveSuccess !== null ? (
              <p className="merch-customizer__success" role="status" data-testid="merchandise-design-save-success">{saveSuccess}</p>
            ) : null}
          </div>

          <div className="merch-customizer__group" data-testid="merchandise-listing-panel">
            <h4 className="merch-customizer__group-title">Prepare for sale</h4>
            {loadedDesignId === null ? (
              <p className="merch-customizer__caption merch-customizer__caption--muted" data-testid="merchandise-listing-locked">
                Save this design first — a product listing is prepared from a finished, saved design, not a work-in-progress one.
              </p>
            ) : (
              <>
                <p className="merch-customizer__caption merch-customizer__caption--muted">
                  Part of: {collection.name} · {PRODUCT_TYPE_LABEL[productType] ?? productType}
                </p>

                {listingPreviewUrl !== null ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a data: URL from this session's own export canvas, not a remote image Next's optimiser can do anything useful with.
                  <img
                    src={listingPreviewUrl} alt={`${listingName === '' ? product.name : listingName} — final garment`}
                    className="merch-customizer__listing-preview" data-testid="merchandise-listing-preview"
                  />
                ) : null}
                {listingPreviewError !== null ? (
                  <p className="field__problem" role="alert" data-testid="merchandise-listing-preview-error">{listingPreviewError}</p>
                ) : null}

                <label className="field">
                  <span className="field__label">Product name</span>
                  <input
                    className="field__input" data-testid="merchandise-listing-name"
                    value={listingName} onChange={(e) => setListingName(e.target.value)} maxLength={120}
                  />
                </label>

                <label className="field">
                  <span className="field__label">Description</span>
                  <textarea
                    className="field__input" data-testid="merchandise-listing-description" rows={3} maxLength={600}
                    value={listingDescription} onChange={(e) => setListingDescription(e.target.value)}
                  />
                </label>
                <button type="button" className="button button--ghost" data-testid="merchandise-listing-suggest-description" onClick={applySuggestedDescription}>
                  Suggest a description
                </button>
                <p className="merch-customizer__caption merch-customizer__caption--muted">
                  Suggested text, built from this product&rsquo;s own details — not AI-generated. No text-generation endpoint is
                  configured in this environment; see this phase&rsquo;s own checkpoint for what that would take.
                </p>

                <div className="merch-customizer__price-row">
                  <label className="field">
                    <span className="field__label">MRP</span>
                    <input
                      className="field__input" data-testid="merchandise-listing-mrp" inputMode="decimal"
                      value={listingMrp} onChange={(e) => setListingMrp(e.target.value)} placeholder="0.00"
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Selling price</span>
                    <input
                      className="field__input" data-testid="merchandise-listing-price" inputMode="decimal"
                      value={listingPrice} onChange={(e) => setListingPrice(e.target.value)} placeholder="0.00"
                    />
                  </label>
                </div>
                {listingPriceError !== null ? (
                  <p className="field__problem" role="alert" data-testid="merchandise-listing-price-error">{listingPriceError}</p>
                ) : null}

                <span className="field__label">Hashtags</span>
                <div className="chip-row" data-testid="merchandise-listing-hashtags">
                  {listingHashtags.map((tag) => (
                    <button
                      key={tag} type="button" className="chip chip--removable"
                      onClick={() => removeHashtag(tag)} title={`Remove ${tag}`}
                    >
                      {tag} ×
                    </button>
                  ))}
                </div>
                <button type="button" className="button button--ghost" data-testid="merchandise-listing-suggest-hashtags" onClick={applySuggestedHashtags}>
                  Suggest hashtags
                </button>
                <p className="merch-customizer__caption merch-customizer__caption--muted">
                  Suggested locally from this product&rsquo;s own type, colour and collection — not trend-aware. No live
                  trend-data source is configured in this environment.
                </p>

                <button type="button" className="button" data-testid="merchandise-listing-save" onClick={saveListing}>
                  Save listing
                </button>
                <button
                  type="button" className="button button--ghost" data-testid="merchandise-listing-download-sheet"
                  disabled={sheetDownloading} onClick={() => void downloadProductSheet()}
                >
                  {sheetDownloading ? 'Preparing…' : 'Download product sheet'}
                </button>

                {listingSavedAt !== null ? (
                  <p className="merch-customizer__caption merch-customizer__caption--muted" data-testid="merchandise-listing-saved-status">
                    Draft saved on this device {new Date(listingSavedAt).toLocaleString()}. Not yet synced to your account — see
                    this phase&rsquo;s own checkpoint for the backend table that would make this shared, account-level persistence.
                  </p>
                ) : null}
              </>
            )}
          </div>

          {/* preview36 layer 32: print type, pieces, cost, the mockup sheet and
              "Add to planner". Keyed by the design, so opening another one
              reads that design's details rather than showing the last one's. */}
          <MerchProductionPanel
            key={loadedDesignId ?? 'unsaved'}
            designId={loadedDesignId}
            productName={listingName.trim() === '' ? product.name : listingName}
            productTypeLabel={PRODUCT_TYPE_LABEL[productType] ?? productType}
            colourName={colourLabel(colorHex)}
            hasEmbroidery={hasEmbroidery}
            project={project}
            previewUrl={listingPreviewUrl}
          />

          {designs.length > 0 ? (
            <div className="merch-customizer__group">
              <h4 className="merch-customizer__group-title">Saved designs</h4>
              <ul className="merch-customizer__design-list" data-testid="merchandise-design-list">
                {designs.map((design) => (
                  <li key={design.id} className="merch-customizer__design-row">
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="merchandise-design-load"
                      onClick={() => selectDesign(design)}
                    >
                      <span className="merch-customizer__design-swatch" style={{ background: design.garmentColorHex }} aria-hidden="true" />
                      {design.name}
                      {loadedDesignId === design.id ? ' (open)' : ''}
                    </button>
                    {confirmDeleteId === design.id ? (
                      <span className="merch-customizer__confirm-delete">
                        <button
                          type="button" className="button button--ghost" data-testid="merchandise-design-delete-confirm"
                          disabled={deleting} onClick={() => void deleteDesign(design.id)}
                          // Freshly mounted every time this row enters confirm mode
                          // (never present on first page load), so autoFocus here
                          // only ever moves focus TO this exact user-initiated state.
                          autoFocus
                        >
                          {deleting ? 'Deleting…' : 'Confirm delete'}
                        </button>
                        <button
                          type="button" className="button button--ghost"
                          onClick={() => { setConfirmDeleteId(null); setJustCancelledDeleteId(design.id); }}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button" className="button button--ghost" data-testid="merchandise-design-delete"
                        onClick={() => setConfirmDeleteId(design.id)}
                        // Only true on the remount Cancel causes, never on first
                        // mount -- see justCancelledDeleteId's own comment above.
                        autoFocus={justCancelledDeleteId === design.id}
                      >
                        Delete
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
