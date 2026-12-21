/**
 * THE STAND-IN PHOTOGRAPHS (lib/stand-ins.ts): which figure is chosen, and
 * that every figure has its three pictures, in the mannequin's frame, with
 * measured bands that describe a body rather than a typo.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BANDS, WARP_REGIONS } from '../lib/body-warp';
import {
  STAND_INS, STAND_IN_WHY, closestStandIn, standInBands, standInKind, standInMeasured, standInName, standInSrc,
  standInsOf,
} from '../lib/stand-ins';

const PUBLIC = join(__dirname, '..', 'public');
const VIEWS = ['front', 'side', 'back'] as const;

/** Width and height from a WebP's header: VP8 (lossy), VP8L (lossless) or VP8X (extended). */
function webpSize(path: string): { w: number; h: number } {
  const b = readFileSync(path);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`${path} is not a WebP`);
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`${path}: unknown WebP chunk ${chunk}`);
}

describe('the stand-in set', () => {
  it('has four women and four men, each id once', () => {
    expect(standInsOf('woman')).toHaveLength(4);
    expect(standInsOf('man')).toHaveLength(4);
    expect(new Set(STAND_INS.map((s) => s.id)).size).toBe(STAND_INS.length);
  });

  it('is shown only for a woman or a man — never for a child, never for an unchosen kind', () => {
    expect(standInKind('woman')).toBe('woman');
    expect(standInKind('man')).toBe('man');
    expect(standInKind('kid')).toBeNull();
    expect(standInKind(null)).toBeNull();
  });

  it('names every figure as a stand-in', () => {
    for (const s of STAND_INS) expect(standInName(s)).toMatch(/stand-in$/);
  });
});

describe('choosing the closest figure', () => {
  /* A figure's own numbers choose that figure, or the distance is measuring something else. */
  it('chooses each figure for its own measurements', () => {
    for (const s of STAND_INS) expect(closestStandIn(s.kind, s.roughCm).id).toBe(s.id);
  });

  it('chooses the regular figure when nothing is measured', () => {
    expect(closestStandIn('woman', {}).id).toBe('woman-regular');
    expect(closestStandIn('man', {}).id).toBe('man-regular');
  });

  it('reads the measurements a fitting has, even only one or two', () => {
    expect(closestStandIn('woman', { chest: 100, waist: 72, hip: 107 }).id).toBe('woman-curvy');
    expect(closestStandIn('woman', { waist: 98 }).id).toBe('woman-plus');
    expect(closestStandIn('man', { shoulder: 49, chest: 107, waist: 79 }).id).toBe('man-athletic');
    expect(closestStandIn('man', { chest: 87 }).id).toBe('man-slim');
  });

  it('never crosses kinds', () => {
    expect(closestStandIn('man', standInsOf('woman')[2]?.roughCm ?? {}).kind).toBe('man');
  });
  /* "Closest to these measurements" is a claim about numbers; with none, the screen says the regular figure instead. */
  it('says nothing is measured when nothing it matches on is', () => {
    expect(standInMeasured({})).toBe(false);
    expect(standInMeasured({ chest: 0, waist: Number.NaN })).toBe(false);
    expect(standInMeasured({ hip: 97 })).toBe(true);
    expect(STAND_IN_WHY.unmeasured).not.toContain('closest');
  });
});

describe('the pictures and their bands', () => {
  for (const s of STAND_INS) {
    for (const view of VIEWS) {
      it(`${s.id} ${view}: a 900 x 1200 picture with five ordered, plausible bands`, () => {
        const file = join(PUBLIC, standInSrc(s, view));
        expect(existsSync(file), `${file} is missing`).toBe(true);
        expect(webpSize(file)).toEqual({ w: 900, h: 1200 });

        const bands = standInBands(s, view);
        expect(Object.keys(bands).sort()).toEqual([...WARP_REGIONS].sort());
        let above = 0;
        for (const region of WARP_REGIONS) {
          const b = bands[region];
          if (b === undefined) throw new Error(`${s.id} ${view} has no ${region} band`);
          /* Down the body in order, and never far from where the mannequin has it:
             the frame is the mannequin's, so a band a tenth of the frame away is a
             mismeasured picture, not a different body. */
          expect(b.y, `${region} is above the band before it`).toBeGreaterThan(above);
          expect(Math.abs(b.y - DEFAULT_BANDS[region].y), `${region} height`).toBeLessThan(0.06);
          expect(b.halfWidth, `${region} half-width`).toBeGreaterThan(view === 'side' ? 0.025 : 0.05);
          expect(b.halfWidth, `${region} half-width`).toBeLessThan(0.2);
          above = b.y;
        }
      });
    }
  }
});
