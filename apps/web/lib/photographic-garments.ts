/**
 * ═══ THE PHOTOGRAPHIC GARMENT ASSET CONTRACT (Phase 33) ═══
 *
 * `merch-garments.ts` renders every garment as a deterministic flat SVG —
 * see that file's own header for why. Phase 32 proved the production
 * compositors (`composeOnGarment`, `composePrintOnGarment`) already accept
 * any `HTMLImageElement` and already do a garment-multiply relight pass, so
 * a REAL PHOTOGRAPH is architecturally compatible with zero changes to
 * either function — the missing piece was never the compositor, it is a
 * trustworthy SOURCE ASSET.
 *
 * This file is that asset's contract: what a photographic garment needs to
 * supply before it is allowed to render in place of an SVG template, how
 * its masks are validated, and the one proven colour technique
 * (`recolourPhotographicGarment`) Phase 32's own corrected finding governs.
 *
 * ── NO PRODUCTION ASSET EXISTS YET — THIS FILE DEFINES THE BAR, NOT A
 *    SHIPPED GARMENT ──
 *
 * Phase 33's own search for a properly-licensed source photo (continuing
 * Phase 32's) tried three further candidates and rejected all three on
 * direct visual inspection: a flat, evenly-lit catalogue shot (CC BY 2.0,
 * confirmed in Phase 32 to lack the luminance range the recolour technique
 * needs), a CC0 documentary photo of several garments overlapping on one
 * rack (clean licence, unusable content — no single isolated silhouette),
 * and a CC0 "apparel mockup" stock photo explicitly described, on its own
 * listing, as FLAT-LIT — which is the exact failure mode Phase 32 already
 * diagnosed, confirming it rather than finding a way around it. See the
 * Phase 33 checkpoint for the full search record. No photographic garment
 * is registered below; `PHOTOGRAPHIC_GARMENTS` is an empty, typed registry
 * a future phase fills in once a suitably-lit asset exists, exactly the
 * way `GARMENT_REGIONS` in `merch-garments.ts` is the single source of
 * truth for which SVG regions are real.
 */

import type { GarmentRegionKey, MerchProductType, MerchView } from './merch-garments';

/** Where the base photograph and every mask for it actually came from —
 * required on every asset, never optional, so a garment can never render
 * without a recorded, auditable source. Mirrors the provenance record kept
 * in this phase's own checkpoint, not a new format invented for this file
 * alone. */
export interface AssetAttribution {
  sourceUrl: string;
  author: string;
  license: string;
  /** A URL to the licence's own text, not a restatement of it — the same
   * reason a costume record cites its source rather than paraphrasing it. */
  licenseUrl: string;
  obtainedDate: string;
}

/**
 * A single region's mask: an alpha-channel image in the SAME pixel frame as
 * the base photograph (never a separately-scaled image — see
 * `validateMaskGeometry`), where an opaque pixel means "this pixel belongs
 * to this region" and a transparent pixel means it does not.
 *
 * Deliberately NOT a vector path the way `merch-garments.ts`'s SVG regions
 * are (`garmentRegionPath` returns a `d` string) — a photograph has no
 * element boundaries to draw a path from, so a region here is PIXELS, not
 * geometry. `sourceDataUrl` is kept alongside the validated dimensions
 * rather than re-derived every read, the same reason a saved design stores
 * its own `width`/`height` instead of re-measuring its image on every load.
 */
export interface RegionMaskAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export type AssetValidationStatus = 'unvalidated' | 'approved' | 'rejected';

/**
 * ── WHY `status` ALONE IS NOT THE APPROVAL GATE (Phase 34) ──
 *
 * Phase 33's own `status` field could be set to `'approved'` by anything
 * that happened to run every automated check and like the result — nothing
 * stopped an "approved" asset from being one nobody had ever actually
 * LOOKED at, or one whose licence string was typed in but never
 * independently checked against the product's real use. That is exactly
 * the gap this phase's own brief names explicitly: "an image must not
 * become approved merely because it passes the automated checks."
 *
 * This checklist is the fix: FOUR fields are things CODE can determine
 * (`loadable`, `dimensionsValid`, `masksValid`, `colourRangeApproved` —
 * every one of them is set by calling an existing validator in this file
 * and nothing else). The remaining TWO are typed so that **no function in
 * this file, or any caller, can set them to a truthy value by
 * computation** — `visuallyReviewed` and `licenseVerified` are `false` or
 * a real `{ by, date }` record naming the HUMAN who did the review, never
 * a boolean a validator can flip. `isReadyForProduction` is the one
 * function allowed to combine all six into a single yes/no, and it is the
 * only legitimate gate for `status: 'approved'` — see
 * `validateApprovalConsistency` below, which exists specifically to catch
 * an asset marked `'approved'` without having actually cleared every gate.
 */
export interface ApprovalChecklist {
  /** The photograph decoded successfully — automated, by attempting to
   * load it. */
  loadable: boolean;
  /** Every mask shares the photograph's exact pixel dimensions —
   * automated, via `validateMaskGeometry`. */
  dimensionsValid: boolean;
  /** `validateAssetMasks` returned zero issues — automated. */
  masksValid: boolean;
  /** `measureColourRange`'s own verdict is `'approved'`, not `'marginal'`
   * or `'rejected'` — automated, and the one gate Phase 33's own measured
   * CC BY 2.0 candidate (span 0.404) failed to clear. */
  colourRangeApproved: boolean;
  /** A human opened the full-resolution photograph AND every mask overlay
   * together and confirmed they genuinely look right — not inferable from
   * any pixel measurement above. `false` until a real reviewer is
   * recorded. */
  visuallyReviewed: false | { by: string; date: string };
  /** A human independently confirmed the recorded licence actually permits
   * this product's real, commercial use — NOT the same claim as
   * `AssetAttribution.license` being a filled-in string, which only
   * RECORDS what is claimed, never verifies it. `false` until a real
   * reviewer is recorded. */
  licenseVerified: false | { by: string; date: string };
}

/** The ONLY function in this file permitted to decide production
 * readiness — every other function here answers a narrower question
 * (does this mask overlap, what is this photo's luminance span) and
 * leaves the COMBINING to this one place, so there is exactly one
 * definition of "ready" to audit rather than the same logic re-derived
 * (and possibly drifting) at every call site. */
export function isReadyForProduction(checklist: ApprovalChecklist): boolean {
  return checklist.loadable && checklist.dimensionsValid && checklist.masksValid
    && checklist.colourRangeApproved
    && checklist.visuallyReviewed !== false
    && checklist.licenseVerified !== false;
}

/** Catches the exact mistake this phase's own brief warns against: an
 * asset whose `status` says `'approved'` without its `approval` checklist
 * actually clearing `isReadyForProduction`. Returns a human-readable
 * reason rather than a boolean, so a caught inconsistency says WHICH gate
 * was skipped, not merely that one was.
 *
 * ── THIS FUNCTION ONLY DETECTS THE MISTAKE. IT DOES NOT PREVENT IT ──
 *
 * Phase 35's own audit found that nothing actually stops `status:
 * 'approved'` being written directly, with no call to this function ever
 * made — confirmed by constructing exactly that object and type-checking
 * it: it compiles with zero errors (see the Phase 35 checkpoint for the
 * literal probe). `validateApprovalConsistency` only catches the mistake
 * if something remembers to call it; it cannot be relied on as the actual
 * gate. `buildPhotographicGarmentAsset` below is the real fix — it is the
 * ONLY function in this module that produces a `status`, by DERIVING it
 * from the checklist rather than accepting it as independent input, so
 * there is no longer a second, hand-settable value that can disagree with
 * the checklist in the first place. This function is kept for auditing
 * any asset NOT built through that constructor (an external data source,
 * a future persistence layer, a manual test fixture) — defence in depth,
 * not the primary guarantee.
 */
export function validateApprovalConsistency(
  asset: { status: AssetValidationStatus; approval: ApprovalChecklist },
): string | null {
  if (asset.status !== 'approved') return null;
  if (isReadyForProduction(asset.approval)) return null;
  const gaps: string[] = [];
  if (!asset.approval.loadable) gaps.push('the photograph is not confirmed loadable');
  if (!asset.approval.dimensionsValid) gaps.push('mask dimensions are not confirmed valid');
  if (!asset.approval.masksValid) gaps.push('masks have not passed validateAssetMasks');
  if (!asset.approval.colourRangeApproved) gaps.push('colour range is not at the approved verdict');
  if (asset.approval.visuallyReviewed === false) gaps.push('no human visual review is recorded');
  if (asset.approval.licenseVerified === false) gaps.push('no human licence verification is recorded');
  return `status is 'approved' but ${gaps.join('; ')} — an asset must clear every gate in `
    + 'ApprovalChecklist before status may say approved, automated checks are not sufficient alone.';
}

/**
 * THE SANCTIONED CONSTRUCTOR, and after Phase 35's audit, the ONLY correct
 * way to produce a `PhotographicGarmentAsset`. Takes everything EXCEPT
 * `status` and derives it: `'approved'` only when `isReadyForProduction`
 * is genuinely true of the given `approval`; `'rejected'` when a
 * `rejectionReason` is given (an asset can be actively rejected long
 * before every gate has even been attempted — a terrible photo does not
 * need its colour range measured to be rejected on content alone, the
 * same shape as four of this programme's own five rejected candidates);
 * `'unvalidated'` otherwise. There is no code path through this function
 * that can produce a `status` disagreeing with its own `approval` —
 * closing the exact gap `validateApprovalConsistency` could previously
 * only report on after the fact.
 */
export function buildPhotographicGarmentAsset(
  input: Omit<PhotographicGarmentAsset, 'status'>,
): PhotographicGarmentAsset {
  const status: AssetValidationStatus = input.rejectionReason !== undefined
    ? 'rejected'
    : isReadyForProduction(input.approval) ? 'approved' : 'unvalidated';
  return { ...input, status };
}

/**
 * THE FULL CONTRACT. Every field here is either required to render safely
 * at all (the photograph, its dimensions, the silhouette) or required
 * before the asset is trusted for PRODUCTION use (attribution, validation
 * status) — `status` names which bar an asset has actually cleared, so
 * "this loads" and "this is approved for production recolouring" can never
 * be confused with each other (Section 2's own explicit distinction).
 */
export interface PhotographicGarmentAsset {
  id: string;
  productType: MerchProductType;
  view: MerchView;

  /** The untouched base photograph — never pre-recoloured, never
   * pre-cropped to a region. Every recolour and every region mask is
   * applied against this ONE source, so preview and export can never
   * silently diverge onto two different base images. */
  photo: { dataUrl: string; width: number; height: number };

  /** Required on every asset. Opaque = garment, transparent = everything
   * else (background, any other object in frame, a visible model if the
   * photo has one). No photographic garment may render without one —
   * unlike the SVG path, there is no implicit "outside the drawn shape is
   * transparent" guarantee for a raster photograph. */
  silhouetteMask: RegionMaskAsset;

  /** Keyed the SAME way `merch-garments.ts`'s own `GarmentRegionKey` already
   * is — never a second, incompatible region vocabulary. Omitted keys mean
   * "this asset does not support independently recolouring that region",
   * the identical honesty rule `GARMENT_REGIONS` already follows for SVG
   * products (a region only appears there if the template genuinely draws
   * it as its own shape). */
  regionMasks: Partial<Record<GarmentRegionKey, RegionMaskAsset>>;

  /** The frame every placement fraction (print/embroidery `{x, y, scale,
   * rotation}`) is relative to — REUSES the existing convention
   * `MERCH_FRAME`/`Placement` already use for SVG garments, never a second
   * coordinate system. Normally equal to `photo.width`/`photo.height`
   * directly; kept distinct in case a future asset's placement frame is
   * intentionally cropped tighter than its full photograph. */
  frame: { w: number; h: number };

  attribution: AssetAttribution;

  /** Set only by `measureColourRange` against the asset's OWN photograph —
   * never hand-entered, so a claimed range always traces back to a real
   * measurement of this exact asset. */
  colourRange: ColourRangeAssessment | null;

  /** Never set this field by hand — build every asset through
   * `buildPhotographicGarmentAsset`, which DERIVES `status` from
   * `approval`/`rejectionReason` so it cannot disagree with them (Phase 35:
   * a hand-set `status: 'approved'` paired with an incomplete `approval`
   * was confirmed to type-check with zero errors before this constructor
   * existed). `validateApprovalConsistency` remains as an audit for any
   * asset that somehow bypassed the constructor. */
  status: AssetValidationStatus;
  /** Populated whenever `status` is `'rejected'` — required, not optional,
   * on that branch: a rejection with no reason recorded is indistinguishable
   * from a bug that forgot to set a reason at all. */
  rejectionReason?: string;

  /** The six-gate record `status: 'approved'` must actually satisfy — see
   * `isReadyForProduction`/`validateApprovalConsistency` above for why
   * `status` alone was not enough. */
  approval: ApprovalChecklist;
}

/** No photographic garment has cleared validation yet — see this file's own
 * header for the three candidates Phase 33 tried and rejected. Typed and
 * exported now so the first approved asset is an ADDITION to a registry
 * that already has the right shape, not a new structure invented under
 * time pressure once a usable photograph finally exists. */
export const PHOTOGRAPHIC_GARMENTS: readonly PhotographicGarmentAsset[] = [];

// ─────────────────────────────────────────────────────────────────────────
// MASK VALIDATION
//
// Phase 32's own flood-fill experiment is the reason every check below
// exists: a background-removal tolerance of 18 silently ate 99.7% of the
// photograph, and the only reason that was caught was a human opening the
// output image and looking at it. These functions exist so the NEXT bad
// mask is caught by a loud, specific, automated failure — never by a
// silent recolour that happens to look a little strange.
// ─────────────────────────────────────────────────────────────────────────

export interface MaskValidationIssue {
  code:
    | 'dimension-mismatch' | 'empty-mask' | 'nearly-empty-mask' | 'excessive-mask'
    | 'region-exceeds-silhouette' | 'region-overlap';
  message: string;
}

/** A mask's own opaque-pixel fraction — the single number every check below
 * is built from. Alpha > 0 counts as "in the mask"; this file never treats
 * a partially-transparent edge pixel as fully in or fully out (see
 * `regionExceedsSilhouette`, which needs the SAME threshold on both masks
 * it compares, not two different roundings). */
function opaqueFraction(mask: { data: Uint8ClampedArray; width: number; height: number }): number {
  let opaque = 0;
  const total = mask.width * mask.height;
  for (let i = 3; i < mask.data.length; i += 4) if ((mask.data[i] ?? 0) > 0) opaque += 1;
  return total > 0 ? opaque / total : 0;
}

/**
 * Dimension check — a mask built against the wrong crop or the wrong
 * garment entirely is the single most likely authoring mistake, and it is
 * silent until something reads row/column `i` of one image and row/column
 * `i` of another expecting them to describe the same pixel.
 */
export function validateMaskGeometry(
  mask: { width: number; height: number }, photo: { width: number; height: number }, name: string,
): MaskValidationIssue[] {
  if (mask.width !== photo.width || mask.height !== photo.height) {
    return [{
      code: 'dimension-mismatch',
      message: `${name} is ${mask.width}×${mask.height}, but the photograph is ${photo.width}×${photo.height} — `
        + 'a mask must be pixel-for-pixel the same frame as its photograph, never independently scaled.',
    }];
  }
  return [];
}

/**
 * Empty / near-empty / excessive — the three shapes a badly-prepared mask
 * actually takes in practice. An EMPTY silhouette (0% opaque) renders
 * nothing and is easy to notice; a NEARLY empty one (Phase 32's own
 * failure: 0.3% after a bad flood fill) renders a tiny, wrong fragment that
 * can look like a rendering bug rather than a bad asset. An EXCESSIVE mask
 * (close to 100% opaque) usually means the background was never actually
 * removed — the single check that would have caught Phase 32's threshold
 * of 18 before a human had to notice the picture looked wrong.
 */
export function validateMaskCoverage(
  mask: { data: Uint8ClampedArray; width: number; height: number }, name: string,
  bounds: { minFraction: number; maxFraction: number } = { minFraction: 0.03, maxFraction: 0.85 },
): MaskValidationIssue[] {
  const fraction = opaqueFraction(mask);
  if (fraction === 0) {
    return [{ code: 'empty-mask', message: `${name} has no opaque pixels at all.` }];
  }
  if (fraction < bounds.minFraction) {
    return [{
      code: 'nearly-empty-mask',
      message: `${name} is only ${(fraction * 100).toFixed(2)}% opaque — below the `
        + `${(bounds.minFraction * 100).toFixed(0)}% floor a real garment region is expected to clear. `
        + 'This is the exact shape of Phase 32\'s own background-removal failure (0.3% survived a bad threshold).',
    }];
  }
  if (fraction > bounds.maxFraction) {
    return [{
      code: 'excessive-mask',
      message: `${name} is ${(fraction * 100).toFixed(1)}% opaque — above the `
        + `${(bounds.maxFraction * 100).toFixed(0)}% ceiling a garment silhouette (which must leave real background `
        + 'visible around it) is expected to stay under. Likely the background was never actually removed.',
    }];
  }
  return [];
}

/**
 * A region mask may not claim pixels the silhouette itself does not — a
 * "hood" region extending onto the background (or past the garment's own
 * edge) would recolour pixels no garment occupies. Compared at EVERY pixel
 * rather than by bounding box, since a region can be concave (a hood's own
 * curved opening) in a way a box check would miss.
 */
export function validateRegionWithinSilhouette(
  region: { data: Uint8ClampedArray; width: number; height: number }, regionName: string,
  silhouette: { data: Uint8ClampedArray; width: number; height: number },
): MaskValidationIssue[] {
  if (region.width !== silhouette.width || region.height !== silhouette.height) {
    // A dimension mismatch here is already reported by validateMaskGeometry
    // against the photograph directly; this function assumes that check
    // has already passed and both masks share one frame.
    return [];
  }
  let offending = 0;
  for (let i = 3; i < region.data.length; i += 4) {
    if ((region.data[i] ?? 0) > 0 && (silhouette.data[i] ?? 0) === 0) offending += 1;
  }
  if (offending > 0) {
    return [{
      code: 'region-exceeds-silhouette',
      message: `${regionName} has ${offending} pixel(s) outside the garment's own silhouette mask — `
        + 'a region can never claim more than the garment itself occupies.',
    }];
  }
  return [];
}

/**
 * Two regions are expected to be DISJOINT — a pixel belonging to both
 * "hood" and "cuffs" at once has no honest answer for which colour it
 * should take when a user sets them independently. Unlike
 * `validateRegionWithinSilhouette`, this is pairwise across every region an
 * asset defines, since a three-way overlap is still wrong even if every
 * PAIR individually looked fine.
 */
export function validateRegionsDoNotOverlap(
  regions: Record<string, { data: Uint8ClampedArray; width: number; height: number }>,
): MaskValidationIssue[] {
  const entries = Object.entries(regions);
  const issues: MaskValidationIssue[] = [];
  for (let a = 0; a < entries.length; a += 1) {
    for (let b = a + 1; b < entries.length; b += 1) {
      const [nameA, maskA] = entries[a] as [string, { data: Uint8ClampedArray; width: number; height: number }];
      const [nameB, maskB] = entries[b] as [string, { data: Uint8ClampedArray; width: number; height: number }];
      if (maskA.width !== maskB.width || maskA.height !== maskB.height) continue;
      let overlap = 0;
      for (let i = 3; i < maskA.data.length; i += 4) {
        if ((maskA.data[i] ?? 0) > 0 && (maskB.data[i] ?? 0) > 0) overlap += 1;
      }
      if (overlap > 0) {
        issues.push({
          code: 'region-overlap',
          message: `"${nameA}" and "${nameB}" share ${overlap} pixel(s) — regions must be disjoint so an `
            + 'independent colour or print on one never ambiguously applies to the other.',
        });
      }
    }
  }
  return issues;
}

/** Runs every structural check above against one complete asset-in
 * -progress (not yet a `PhotographicGarmentAsset` — those fields require a
 * `status`, which this function's own result is what DECIDES). Returns
 * every issue found, never stopping at the first — an asset author fixing
 * masks one at a time off a single reported issue is exactly the slow,
 * re-run-per-fix loop a batch report avoids. */
export function validateAssetMasks(asset: {
  photo: { width: number; height: number };
  silhouette: { data: Uint8ClampedArray; width: number; height: number };
  regions: Record<string, { data: Uint8ClampedArray; width: number; height: number }>;
}): MaskValidationIssue[] {
  const issues: MaskValidationIssue[] = [
    ...validateMaskGeometry(asset.silhouette, asset.photo, 'the silhouette mask'),
    ...validateMaskCoverage(asset.silhouette, 'the silhouette mask'),
  ];
  for (const [name, region] of Object.entries(asset.regions)) {
    issues.push(...validateMaskGeometry(region, asset.photo, `the "${name}" region mask`));
    issues.push(...validateMaskCoverage(
      region, `the "${name}" region mask`, { minFraction: 0.001, maxFraction: 0.5 },
    ));
    issues.push(...validateRegionWithinSilhouette(region, `the "${name}" region mask`, asset.silhouette));
  }
  issues.push(...validateRegionsDoNotOverlap(asset.regions));
  return issues;
}

// ─────────────────────────────────────────────────────────────────────────
// COLOUR RANGE MEASUREMENT
//
// Phase 32's own corrected finding: Canvas's `'color'` blend mode sets the
// OUTPUT luminance to EXACTLY the backdrop's own per-pixel luminance
// (confirmed against the W3C Compositing spec, not assumed) — so a source
// photograph's own luminance SPAN, not its average brightness, is what
// determines whether dark and saturated target colours can render
// convincingly. These functions MEASURE that span; they do not assume it.
// ─────────────────────────────────────────────────────────────────────────

export interface ColourRangeAssessment {
  /** 0-1, the darkest garment pixel's luminance. */
  minLuminance: number;
  /** 0-1, the brightest garment pixel's luminance. */
  maxLuminance: number;
  /** maxLuminance - minLuminance — the single number this file's own
   * approval bar is set against. */
  span: number;
  verdict: 'approved' | 'marginal' | 'rejected';
}

/**
 * THE APPROVAL BAR, stated as one measurable number. Phase 32's flatly-lit
 * test photo (confirmed on inspection to produce no visible dark result
 * even after an aggressive contrast stretch) is the known-bad reference
 * this threshold is set against — a future phase tightening or loosening
 * it should re-measure that same photo's own span first, not change the
 * number from theory alone.
 */
const MIN_APPROVED_LUMINANCE_SPAN = 0.55;
const MIN_MARGINAL_LUMINANCE_SPAN = 0.35;

/** Luminance span over GARMENT pixels only (silhouette alpha > 0) — the
 * background and any non-garment object in frame must never pull this
 * measurement in either direction, the same reason `contrastStretch` in
 * Phase 32's own prototype computed its mean over garment pixels alone. */
export function measureColourRange(
  photo: { data: Uint8ClampedArray; width: number; height: number },
  silhouette: { data: Uint8ClampedArray; width: number; height: number },
): ColourRangeAssessment {
  let min = 1;
  let max = 0;
  for (let i = 0; i < photo.data.length; i += 4) {
    if ((silhouette.data[i + 3] ?? 0) === 0) continue;
    const r = photo.data[i] ?? 0;
    const g = photo.data[i + 1] ?? 0;
    const b = photo.data[i + 2] ?? 0;
    const luminance = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    if (luminance < min) min = luminance;
    if (luminance > max) max = luminance;
  }
  const span = Math.max(0, max - min);
  const verdict: ColourRangeAssessment['verdict'] = span >= MIN_APPROVED_LUMINANCE_SPAN
    ? 'approved'
    : span >= MIN_MARGINAL_LUMINANCE_SPAN ? 'marginal' : 'rejected';
  return { minLuminance: min, maxLuminance: max, span, verdict };
}

// ─────────────────────────────────────────────────────────────────────────
// RECOLOUR — the one technique Phase 32 proved correct, reused verbatim
// ─────────────────────────────────────────────────────────────────────────

/**
 * Recolours a garment-only (alpha-masked) canvas via the native `'color'`
 * blend mode — Chromium's own implementation of the W3C Compositing spec's
 * `SetLum(source, Lum(backdrop))`. Proven in Phase 32's isolated test (a
 * 50%-grey backdrop recoloured with a near-black fill measured
 * (131,127,123) — exactly what `SetLum` predicts, not a surprise) and
 * reused here rather than reimplemented differently a second time.
 *
 * Takes and returns a `CanvasRenderingContext2D`-compatible drawing
 * surface rather than raw pixels — this file has no DOM dependency beyond
 * the `Canvas`/`ImageData`-shaped types already used throughout
 * `embroidery.ts`, so it type-checks the same way whether the eventual
 * caller is a React component or a test running inside `page.evaluate`.
 */
export function recolourPhotographicGarment(
  garmentOnly: CanvasImageSource & { width: number; height: number },
  hex: string,
  makeCanvas: () => HTMLCanvasElement,
): HTMLCanvasElement {
  const out = makeCanvas();
  out.width = garmentOnly.width;
  out.height = garmentOnly.height;
  const ctx = out.getContext('2d');
  if (ctx === null) return out;
  ctx.drawImage(garmentOnly, 0, 0);
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, out.width, out.height);
  // Re-clip to the garment's own alpha: 'color' blend mode still paints a
  // fully-transparent backdrop pixel as a fully-transparent RESULT pixel in
  // every tested case, but this is belt-and-braces against any future
  // browser or spec edge case silently leaking the fill into the
  // background — cheap insurance, not a known defect being worked around.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(garmentOnly, 0, 0);
  return out;
}
