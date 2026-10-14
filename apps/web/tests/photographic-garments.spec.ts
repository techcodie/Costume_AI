/**
 * THE PHOTOGRAPHIC GARMENT ASSET CONTRACT — validation regression tests.
 *
 * Most of these run as plain Node code (no `page` fixture, no browser) —
 * every validation function in `lib/photographic-garments.ts` is a pure
 * function over a structural `{data, width, height}` shape, not a real
 * browser `ImageData` instance, specifically so it can be exercised with a
 * literal fixture here instead of needing a live page for logic that has
 * nothing to do with rendering. The one browser-dependent test
 * (`recolourPhotographicGarment`'s own blend-mode behaviour) is isolated at
 * the bottom and uses `page` deliberately, because it is re-confirming a
 * BROWSER's OWN implementation of the W3C Compositing spec — an external
 * contract this code relies on but does not control.
 *
 * Every fixture mask below is built the same way: a flat RGBA buffer sized
 * `width * height * 4`, with alpha set per-pixel to mark "in" or "out" of
 * the region — the same shape a real `canvas.getImageData()` call returns,
 * just hand-built instead of rendered, so each test states exactly which
 * pixels are meant to be wrong rather than relying on a drawn shape to
 * happen to be wrong in the right way.
 */
import { expect, test } from '@playwright/test';
import {
  validateMaskGeometry, validateMaskCoverage, validateRegionWithinSilhouette,
  validateRegionsDoNotOverlap, validateAssetMasks, measureColourRange,
  isReadyForProduction, validateApprovalConsistency, buildPhotographicGarmentAsset,
  type ApprovalChecklist, type PhotographicGarmentAsset,
} from '../lib/photographic-garments';

function solidMask(width: number, height: number, opaque: boolean): { data: Uint8ClampedArray; width: number; height: number } {
  const data = new Uint8ClampedArray(width * height * 4);
  if (opaque) for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width, height };
}

/** Opaque only within `[x0,x1) x [y0,y1)` — lets a test state exactly which
 * rectangle of pixels is "the region" rather than describing it in prose. */
function rectMask(width: number, height: number, x0: number, y0: number, x1: number, y1: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { data, width, height };
}

test.describe('mask geometry validation', () => {
  test('accepts a mask with the same dimensions as the photograph', () => {
    const mask = solidMask(10, 10, true);
    expect(validateMaskGeometry(mask, { width: 10, height: 10 }, 'the mask')).toEqual([]);
  });

  test('rejects a mask built at the wrong resolution, naming both sizes', () => {
    const mask = solidMask(8, 8, true);
    const issues = validateMaskGeometry(mask, { width: 10, height: 10 }, 'the silhouette mask');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe('dimension-mismatch');
    expect(issues[0]?.message).toContain('8×8');
    expect(issues[0]?.message).toContain('10×10');
  });
});

test.describe('mask coverage validation', () => {
  test('rejects a fully empty mask -- the loudest possible failure, never silent', () => {
    const mask = solidMask(20, 20, false);
    const issues = validateMaskCoverage(mask, 'the silhouette mask');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe('empty-mask');
  });

  test(
    'rejects a NEARLY empty mask -- the exact shape of Phase 32\'s own flood-fill failure',
    () => {
      // 1 opaque pixel out of 10,000 -- 0.01%, the same order of magnitude
      // the bad threshold-18 flood fill left behind (0.3% survived there).
      const mask = rectMask(100, 100, 0, 0, 1, 1);
      const issues = validateMaskCoverage(mask, 'the silhouette mask');
      expect(issues).toHaveLength(1);
      expect(issues[0]?.code).toBe('nearly-empty-mask');
    },
  );

  test('rejects a mask covering nearly the whole frame -- background was likely never removed', () => {
    const mask = rectMask(100, 100, 0, 0, 98, 100); // 98% opaque
    const issues = validateMaskCoverage(mask, 'the silhouette mask');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe('excessive-mask');
  });

  test('accepts a plausible garment-sized silhouette (40% of the frame)', () => {
    const mask = rectMask(100, 100, 20, 10, 80, 90); // 60x80 = 48% -- a believable flat-lay silhouette
    expect(validateMaskCoverage(mask, 'the silhouette mask')).toEqual([]);
  });
});

test.describe('region containment', () => {
  test('rejects a region that extends past the garment silhouette', () => {
    const silhouette = rectMask(100, 100, 10, 10, 90, 90);
    // "hood" region reaches x=95, five pixels past the silhouette's own x=90 edge
    const hood = rectMask(100, 100, 10, 10, 95, 30);
    const issues = validateRegionWithinSilhouette(hood, 'the "hood" region mask', silhouette);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe('region-exceeds-silhouette');
    expect(issues[0]?.message).toContain('hood');
  });

  test('accepts a region fully inside the silhouette', () => {
    const silhouette = rectMask(100, 100, 10, 10, 90, 90);
    const hood = rectMask(100, 100, 20, 10, 80, 25);
    expect(validateRegionWithinSilhouette(hood, 'the "hood" region mask', silhouette)).toEqual([]);
  });
});

test.describe('region overlap', () => {
  test('rejects two regions sharing pixels', () => {
    const hood = rectMask(100, 100, 0, 0, 50, 50);
    const cuffs = rectMask(100, 100, 25, 25, 75, 75); // overlaps hood in [25,50)x[25,50)
    const issues = validateRegionsDoNotOverlap({ hood, cuffs });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe('region-overlap');
    expect(issues[0]?.message).toContain('hood');
    expect(issues[0]?.message).toContain('cuffs');
  });

  test('accepts disjoint regions', () => {
    const hood = rectMask(100, 100, 0, 0, 40, 40);
    const cuffs = rectMask(100, 100, 60, 60, 100, 100);
    expect(validateRegionsDoNotOverlap({ hood, cuffs })).toEqual([]);
  });

  test('a single region never overlaps itself -- no pairs to compare', () => {
    const hood = rectMask(100, 100, 0, 0, 50, 50);
    expect(validateRegionsDoNotOverlap({ hood })).toEqual([]);
  });
});

test.describe('validateAssetMasks -- the full batch, every issue reported at once', () => {
  test('a clean asset with two disjoint, contained regions reports nothing', () => {
    const silhouette = rectMask(100, 100, 10, 10, 90, 90);
    const hood = rectMask(100, 100, 20, 10, 80, 20);
    const cuffs = rectMask(100, 100, 15, 70, 25, 85);
    const issues = validateAssetMasks({
      photo: { width: 100, height: 100 }, silhouette, regions: { hood, cuffs },
    });
    expect(issues).toEqual([]);
  });

  test('reports EVERY problem in one pass, not just the first', () => {
    const silhouette = rectMask(100, 100, 10, 10, 90, 90);
    // hood: exceeds silhouette AND overlaps cuffs
    const hood = rectMask(100, 100, 85, 10, 95, 90);
    const cuffs = rectMask(100, 100, 80, 10, 90, 90);
    const issues = validateAssetMasks({
      photo: { width: 100, height: 100 }, silhouette, regions: { hood, cuffs },
    });
    const codes = issues.map((i) => i.code).sort();
    expect(codes).toContain('region-exceeds-silhouette');
    expect(codes).toContain('region-overlap');
    expect(issues.length).toBeGreaterThan(1);
  });
});

test.describe('colour range measurement', () => {
  test('a photo with real shadow-to-highlight range is approved', () => {
    // garment pixels (alpha>0 in BOTH photo and silhouette) span near-black to near-white
    const width = 10, height = 10;
    const photo = { data: new Uint8ClampedArray(width * height * 4), width, height };
    const silhouette = solidMask(width, height, true);
    for (let p = 0; p < width * height; p += 1) {
      const i = p * 4;
      const v = p < width * height / 2 ? 10 : 245; // half near-black, half near-white
      photo.data[i] = v; photo.data[i + 1] = v; photo.data[i + 2] = v; photo.data[i + 3] = 255;
    }
    const result = measureColourRange(photo, silhouette);
    expect(result.verdict).toBe('approved');
    expect(result.span).toBeGreaterThan(0.8);
  });

  test(
    'a flatly, evenly lit photo (Phase 32\'s own confirmed-unsuitable shape) is rejected',
    () => {
      const width = 10, height = 10;
      const photo = { data: new Uint8ClampedArray(width * height * 4), width, height };
      const silhouette = solidMask(width, height, true);
      // every garment pixel between 220 and 245 -- a flat catalogue shot's
      // own narrow highlight-only range, the exact shape Phase 32 measured
      for (let p = 0; p < width * height; p += 1) {
        const i = p * 4;
        const v = 220 + (p % 25);
        photo.data[i] = v; photo.data[i + 1] = v; photo.data[i + 2] = v; photo.data[i + 3] = 255;
      }
      const result = measureColourRange(photo, silhouette);
      expect(result.verdict).toBe('rejected');
    },
  );

  test('background pixels (silhouette alpha = 0) never affect the measurement', () => {
    const width = 4, height = 1;
    const photo = { data: new Uint8ClampedArray(width * height * 4), width, height };
    // pixel 0: background, pure black (would wreck the span if counted)
    // pixels 1-3: garment, a narrow light band
    photo.data.set([0, 0, 0, 255, 230, 230, 230, 255, 235, 235, 235, 255, 225, 225, 225, 255]);
    const silhouette = { data: new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]), width, height };
    const result = measureColourRange(photo, silhouette);
    // if the background pixel leaked in, span would be ~0.92 (black to light);
    // restricted to garment pixels only, it is a narrow band around 225-235.
    expect(result.span).toBeLessThan(0.1);
    expect(result.verdict).toBe('rejected');
  });
});

test.describe('the approval checklist -- automated checks are not sufficient alone (Phase 34)', () => {
  const allAutomatedGatesPass: Pick<
    ApprovalChecklist, 'loadable' | 'dimensionsValid' | 'masksValid' | 'colourRangeApproved'
  > = { loadable: true, dimensionsValid: true, masksValid: true, colourRangeApproved: true };

  test('every automated gate passing is NOT enough -- no human review recorded means not ready', () => {
    const checklist: ApprovalChecklist = {
      ...allAutomatedGatesPass,
      visuallyReviewed: false,
      licenseVerified: false,
    };
    expect(isReadyForProduction(checklist)).toBe(false);
  });

  test('a human visual review alone, with no licence verification, is still not enough', () => {
    const checklist: ApprovalChecklist = {
      ...allAutomatedGatesPass,
      visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
      licenseVerified: false,
    };
    expect(isReadyForProduction(checklist)).toBe(false);
  });

  test('only ready once every automated gate AND both human gates are recorded', () => {
    const checklist: ApprovalChecklist = {
      ...allAutomatedGatesPass,
      visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
      licenseVerified: { by: 'a reviewer', date: '2026-10-15' },
    };
    expect(isReadyForProduction(checklist)).toBe(true);
  });

  test('one failed automated gate still blocks readiness even with both human gates recorded', () => {
    const checklist: ApprovalChecklist = {
      ...allAutomatedGatesPass,
      colourRangeApproved: false,
      visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
      licenseVerified: { by: 'a reviewer', date: '2026-10-15' },
    };
    expect(isReadyForProduction(checklist)).toBe(false);
  });

  test('validateApprovalConsistency is silent for a non-approved asset, whatever its checklist says', () => {
    const checklist: ApprovalChecklist = {
      loadable: false, dimensionsValid: false, masksValid: false, colourRangeApproved: false,
      visuallyReviewed: false, licenseVerified: false,
    };
    expect(validateApprovalConsistency({ status: 'unvalidated', approval: checklist })).toBeNull();
    expect(validateApprovalConsistency({ status: 'rejected', approval: checklist })).toBeNull();
  });

  test(
    'validateApprovalConsistency catches status "approved" set without clearing every gate, '
    + 'naming exactly which gates are missing',
    () => {
      const checklist: ApprovalChecklist = {
        ...allAutomatedGatesPass,
        visuallyReviewed: false,
        licenseVerified: false,
      };
      const problem = validateApprovalConsistency({ status: 'approved', approval: checklist });
      expect(problem).not.toBeNull();
      expect(problem).toContain('no human visual review is recorded');
      expect(problem).toContain('no human licence verification is recorded');
    },
  );

  test('validateApprovalConsistency is satisfied once status "approved" matches a fully-cleared checklist', () => {
    const checklist: ApprovalChecklist = {
      ...allAutomatedGatesPass,
      visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
      licenseVerified: { by: 'a reviewer', date: '2026-10-15' },
    };
    expect(validateApprovalConsistency({ status: 'approved', approval: checklist })).toBeNull();
  });
});

test.describe('buildPhotographicGarmentAsset -- status cannot be hand-set inconsistently (Phase 35)', () => {
  const baseInput: Omit<PhotographicGarmentAsset, 'status' | 'approval' | 'rejectionReason'> = {
    id: 'probe', productType: 'tshirt', view: 'front',
    photo: { dataUrl: '', width: 1, height: 1 },
    silhouetteMask: { dataUrl: '', width: 1, height: 1 },
    regionMasks: {},
    frame: { w: 1, h: 1 },
    attribution: { sourceUrl: '', author: '', license: '', licenseUrl: '', obtainedDate: '' },
    colourRange: null,
  };

  test('a fully-cleared checklist produces status "approved"', () => {
    const asset = buildPhotographicGarmentAsset({
      ...baseInput,
      approval: {
        loadable: true, dimensionsValid: true, masksValid: true, colourRangeApproved: true,
        visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
        licenseVerified: { by: 'a reviewer', date: '2026-10-15' },
      },
    });
    expect(asset.status).toBe('approved');
    expect(validateApprovalConsistency(asset)).toBeNull();
  });

  test('a rejectionReason forces status "rejected" regardless of how far the checklist got', () => {
    const asset = buildPhotographicGarmentAsset({
      ...baseInput,
      rejectionReason: 'multiple garments overlap, no isolable silhouette',
      approval: {
        loadable: true, dimensionsValid: false, masksValid: false, colourRangeApproved: false,
        visuallyReviewed: false, licenseVerified: false,
      },
    });
    expect(asset.status).toBe('rejected');
  });

  test(
    'THE CLOSED GAP, exhaustively: every incomplete checklist combination produces '
    + '"unvalidated" or "rejected", NEVER "approved"',
    () => {
      // Every one of the 2^6 = 64 combinations of the four automated booleans
      // and the two human gates (present/absent) -- this is not a sample, it
      // is the complete space, so "never approved unless every gate clears"
      // is proven rather than spot-checked.
      const bools = [true, false];
      const humanGates: (false | { by: string; date: string })[] = [false, { by: 'x', date: '2026-10-15' }];
      let incompleteCombinationsChecked = 0;
      for (const loadable of bools) {
        for (const dimensionsValid of bools) {
          for (const masksValid of bools) {
            for (const colourRangeApproved of bools) {
              for (const visuallyReviewed of humanGates) {
                for (const licenseVerified of humanGates) {
                  const approval: ApprovalChecklist = {
                    loadable, dimensionsValid, masksValid, colourRangeApproved,
                    visuallyReviewed, licenseVerified,
                  };
                  const complete = loadable && dimensionsValid && masksValid && colourRangeApproved
                    && visuallyReviewed !== false && licenseVerified !== false;
                  if (complete) continue; // the one combination allowed to approve -- covered by the test above
                  incompleteCombinationsChecked += 1;
                  const asset = buildPhotographicGarmentAsset({ ...baseInput, approval });
                  expect(asset.status, JSON.stringify(approval)).not.toBe('approved');
                }
              }
            }
          }
        }
      }
      // 64 total combinations, 1 complete -- 63 incomplete ones must all have
      // been exercised, or this test proved nothing.
      expect(incompleteCombinationsChecked).toBe(63);
    },
  );

  test('every asset this constructor produces is already consistent -- validateApprovalConsistency never flags one', () => {
    const asset = buildPhotographicGarmentAsset({
      ...baseInput,
      approval: {
        loadable: true, dimensionsValid: true, masksValid: false, colourRangeApproved: true,
        visuallyReviewed: { by: 'a reviewer', date: '2026-10-15' },
        licenseVerified: false,
      },
    });
    expect(asset.status).toBe('unvalidated'); // not approved -- masksValid and licenseVerified are both missing
    expect(validateApprovalConsistency(asset)).toBeNull(); // and never flagged, because it was never mis-labelled
  });
});

/**
 * The one browser-dependent test: re-confirms, in THIS repo's own test
 * Chromium, the exact `SetLum` behaviour Phase 32's isolated check first
 * found -- a permanent guard against a future browser or spec change
 * silently altering what `recolourPhotographicGarment` depends on. Mirrors
 * the operations `recolourPhotographicGarment` performs; does not import
 * the function directly, since a Playwright test file runs in Node and the
 * function needs a real `document`/`HTMLCanvasElement`.
 */
test('the native \'color\' blend mode preserves backdrop luminance, not source colour', async ({ page }) => {
  const result = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 10; c.height = 10;
    const ctx = c.getContext('2d');
    if (ctx === null) throw new Error('no 2d context');
    ctx.fillStyle = '#808080'; // 50% grey backdrop
    ctx.fillRect(0, 0, 10, 10);
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = '#1c1814'; // near-black fill
    ctx.fillRect(0, 0, 10, 10);
    const d = ctx.getImageData(5, 5, 1, 1).data;
    return { r: d[0] ?? 0, g: d[1] ?? 0, b: d[2] ?? 0 };
  });
  // Lum(result) must equal Lum(backdrop) (~0.5), confirming the output is
  // NOT dark despite a near-black fill -- this IS the documented limitation
  // `measureColourRange`'s own approval bar exists to catch upstream.
  const resultLuminance = (0.3 * result.r + 0.59 * result.g + 0.11 * result.b) / 255;
  expect(resultLuminance).toBeGreaterThan(0.45);
  expect(resultLuminance).toBeLessThan(0.55);
});
