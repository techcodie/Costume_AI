/**
 * The body simulation panel — a SCHEMATIC placeholder silhouette, not a
 * mannequin asset. This repository ships no Three.js, no WebGL, no body
 * mesh, and no approved Man/Woman/Kid art (checked across the whole tree —
 * see the audit report). Building a fake one would satisfy the letter of
 * "there is a body simulation panel" while failing the actual requirement,
 * which is explicit: a NUMBER changing is not simulation, a picture that
 * never moves is not simulation. So this draws honest geometry instead —
 * a wireframe figure built from plain shapes, redrawn from the spec's own
 * measurement values every render — and says so on the panel itself.
 *
 * ── HOW A MEASUREMENT BECOMES A VISIBLE CHANGE ──
 *
 * Each schematic region (chest, waist, hip, shoulder, sleeve, inseam, neck,
 * thigh, garment length) has a BASELINE centimetre value per body kind
 * (`BASELINES` below — ordinary sizing-chart figures, not measured from
 * anyone real, clearly a placeholder default). A POM drives a region when
 * either `pom.pomBodyRegion` says so (tagged in the POM library) or, absent
 * a tag, its NAME contains that region's word — a convenience fallback, not
 * a claim of precision. The region's CURRENT value (the spec's base-size
 * cell) divided by its baseline is the scale factor; the SVG below computes
 * real coordinates from those factors on every render, so 36 → 48 measurably
 * widens the torso and 16 → 14 measurably narrows the shoulders, not just in
 * the table.
 *
 * ── WHAT THIS DELIBERATELY DOES NOT CLAIM ──
 *
 * Man/Woman/Kid differ here ONLY in baseline proportions (average build,
 * roughly), not in actual body shape, muscle, or any anatomical detail — a
 * real "kid" figure needs real reference proportions from someone who knows
 * them, which this codebase does not have. Garment deformation (the CLOTH
 * changing shape, as opposed to the body) is a separate, unimplemented
 * layer — see the audit report for why.
 */
'use client';

import { useMemo } from 'react';

import type { BodyRegion, SimulationBodyKind, SpecificationPom } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

const BODY_KINDS: readonly SimulationBodyKind[] = ['man', 'woman', 'kid'];

/** Ordinary sizing-chart figures for an "average" adult/child build, in
 * centimetres — NOT measured from any real person or asset. A placeholder
 * default exactly where the audit found none exists in this repository. */
const BASELINES: Record<SimulationBodyKind, Record<BodyRegion, number>> = {
  man: {
    neck: 39, shoulder: 46, chest: 100, waist: 86, hip: 100, sleeve: 63, inseam: 82, thigh: 58, length: 72,
  },
  woman: {
    neck: 34, shoulder: 38, chest: 90, waist: 72, hip: 98, sleeve: 58, inseam: 78, thigh: 56, length: 66,
  },
  kid: {
    neck: 28, shoulder: 30, chest: 64, waist: 58, hip: 66, sleeve: 42, inseam: 55, thigh: 38, length: 50,
  },
};

const REGION_WORDS: Record<BodyRegion, readonly string[]> = {
  neck: ['neck'],
  shoulder: ['shoulder'],
  chest: ['chest', 'bust'],
  waist: ['waist'],
  hip: ['hip'],
  sleeve: ['sleeve', 'arm'],
  inseam: ['inseam', 'leg'],
  thigh: ['thigh'],
  length: ['length', 'torso'],
};

/** Which region a POM drives: its own tag first, then a name-word fallback.
 * The fallback is explicitly a convenience, not a precision claim — see the
 * file header. */
function regionFor(pom: SpecificationPom): BodyRegion | null {
  if (pom.pomBodyRegion !== null) return pom.pomBodyRegion;
  const name = (pom.pomName ?? '').toLowerCase();
  if (name === '') return null;
  for (const [region, words] of Object.entries(REGION_WORDS) as [BodyRegion, readonly string[]][]) {
    if (words.some((w) => name.includes(w))) return region;
  }
  return null;
}

const MIN_SCALE = 0.65;
const MAX_SCALE = 1.6;

function computeScales(
  poms: SpecificationPom[], baseSizeLabel: string, baseline: Record<BodyRegion, number>,
): { scales: Record<BodyRegion, number>; driven: Set<BodyRegion> } {
  const sums: Partial<Record<BodyRegion, { total: number; count: number }>> = {};
  for (const pom of poms) {
    const region = regionFor(pom);
    if (region === null) continue;
    const valueCm = pom.values[baseSizeLabel]?.valueCm ?? pom.baseValueCm;
    const entry = sums[region] ?? { total: 0, count: 0 };
    entry.total += valueCm;
    entry.count += 1;
    sums[region] = entry;
  }
  const scales = {} as Record<BodyRegion, number>;
  const driven = new Set<BodyRegion>();
  for (const region of Object.keys(baseline) as BodyRegion[]) {
    const entry = sums[region];
    if (entry === undefined || entry.count === 0) {
      scales[region] = 1;
      continue;
    }
    driven.add(region);
    const avg = entry.total / entry.count;
    const raw = avg / baseline[region];
    scales[region] = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
  }
  return { scales, driven };
}

/**
 * Every coordinate below is COMPUTED from the current scale factors, not a
 * static drawing — this is what makes it geometry responding to a
 * measurement rather than a picture with a caption underneath it.
 *
 * `buildFactor` is the one place Man/Woman/Kid differ BEFORE any POM is
 * tagged — the ratio of that kind's own baseline chest to the adult man
 * baseline (kid ≈ 0.64, woman ≈ 0.9), applied to every base dimension. It is
 * a single crude size knob, not per-region body-shape differentiation —
 * real shoulder/hip proportion differences between an adult and a child
 * would need actual reference proportions this repository does not have.
 * Disclosed here rather than left for someone to discover by comparing
 * pixels: switching Kid with no measurements yet still shows a SMALLER
 * figure, not an identical one at a different label.
 */
function Silhouette(
  { scales, buildFactor }: { scales: Record<BodyRegion, number>; buildFactor: number },
): React.ReactElement {
  const cx = 60;
  const headR = 13 * Math.sqrt(buildFactor); // a head shrinks less than the body — it never scales to zero
  const headCy = 24;
  const neckTop = headCy + headR;
  const neckW = 10 * buildFactor * scales.neck;
  const neckH = 8;
  const shoulderY = neckTop + neckH;
  const shoulderW = 46 * buildFactor * scales.shoulder;
  const chestW = 42 * buildFactor * scales.chest;
  const torsoH = 60 * buildFactor * scales.length;
  const waistY = shoulderY + torsoH * 0.55;
  const waistW = 34 * buildFactor * scales.waist;
  const hipY = shoulderY + torsoH;
  const hipW = 42 * buildFactor * scales.hip;
  const legTopY = hipY + 6;
  const legH = 78 * buildFactor * scales.inseam;
  const legBottomY = legTopY + legH;
  const thighW = 15 * buildFactor * scales.thigh;
  const sleeveLen = 68 * buildFactor * scales.sleeve;

  const torsoPoints = [
    [cx - shoulderW / 2, shoulderY],
    [cx + shoulderW / 2, shoulderY],
    [cx + chestW / 2, shoulderY + torsoH * 0.28],
    [cx + waistW / 2, waistY],
    [cx + hipW / 2, hipY],
    [cx - hipW / 2, hipY],
    [cx - waistW / 2, waistY],
    [cx - chestW / 2, shoulderY + torsoH * 0.28],
  ].map((p) => p.join(',')).join(' ');

  const armPath = (side: 1 | -1): string => {
    const shoulderX = cx + side * (shoulderW / 2 - 3);
    const elbowX = shoulderX + side * 6;
    const elbowY = shoulderY + sleeveLen * 0.55;
    const wristX = elbowX + side * 4;
    const wristY = shoulderY + sleeveLen;
    return `M ${shoulderX} ${shoulderY + 4} L ${elbowX} ${elbowY} L ${wristX} ${wristY}`;
  };

  const legX = (side: 1 | -1): number => cx + side * (hipW / 4);

  return (
    <svg viewBox="0 0 120 230" className="bodysim__figure" role="img" aria-label="Schematic body silhouette">
      <circle cx={cx} cy={headCy} r={headR} className="bodysim__head" />
      <rect
        x={cx - neckW / 2} y={neckTop} width={neckW} height={neckH} className="bodysim__neck"
      />
      <polygon points={torsoPoints} className="bodysim__torso" />
      <path d={armPath(-1)} className="bodysim__arm" />
      <path d={armPath(1)} className="bodysim__arm" />
      <rect
        x={legX(-1) - thighW} y={legTopY} width={thighW} height={legH} rx={thighW / 3}
        className="bodysim__leg"
      />
      <rect
        x={legX(1)} y={legTopY} width={thighW} height={legH} rx={thighW / 3}
        className="bodysim__leg"
      />
      <line x1={10} y1={legBottomY + 4} x2={110} y2={legBottomY + 4} className="bodysim__ground" />
    </svg>
  );
}

const REGION_LABEL: Record<BodyRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', waist: 'Waist', hip: 'Hip',
  sleeve: 'Sleeve', inseam: 'Inseam', thigh: 'Thigh', length: 'Length',
};

export function BodySimulationPanel({
  bodyKind, onSelectBodyKind, poms, baseSizeLabel, unit,
}: {
  bodyKind: SimulationBodyKind | null;
  onSelectBodyKind: (kind: SimulationBodyKind) => void;
  poms: SpecificationPom[];
  baseSizeLabel: string;
  unit: MeasurementUnit;
}): React.ReactElement {
  const kind = bodyKind ?? 'man';
  const baseline = BASELINES[kind];
  const buildFactor = baseline.chest / BASELINES.man.chest;
  const { scales, driven } = useMemo(
    () => computeScales(poms, baseSizeLabel, baseline),
    [poms, baseSizeLabel, baseline],
  );

  return (
    <div className="bodysim" data-testid="body-simulation-panel">
      <div className="bodysim__head-row">
        <span className="field__label">Body simulation</span>
        <div className="chip-row" role="group" aria-label="Body kind">
          {BODY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={`chip${kind === k ? ' is-active' : ''}`}
              aria-pressed={kind === k}
              data-testid={`bodysim-kind-${k}`}
              onClick={() => onSelectBodyKind(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <Silhouette scales={scales} buildFactor={buildFactor} />

      <p className="bodysim__disclaimer">
        Schematic placeholder — proportions only, redrawn from this spec&rsquo;s own measurements.
        Not an approved body asset; see the audit report for what a real one would need.
      </p>

      <ul className="bodysim__legend" data-testid="bodysim-legend">
        {(Object.keys(baseline) as BodyRegion[]).map((region) => (
          <li key={region} className={driven.has(region) ? 'is-driven' : 'is-default'}>
            <span className="bodysim__legend-label">{REGION_LABEL[region]}</span>
            <span className="bodysim__legend-value">
              {driven.has(region)
                ? `${toDisplay(baseline[region] * scales[region], unit, 'length')}${unit}`
                : '— no POM tagged'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
