/**
 * SIZE MATCH AND FIT CHECK (Update 5, Prompt 14e). Body-simulation work
 * requested by techcodie (Update 5, Prompt 14).
 *
 * Both are subtraction and comparison a person can redo on paper. No model,
 * no guess, and no "overall size" unless a table's own source publishes the
 * rule for one — the production's own size charts publish none.
 *
 * ── SIZE MATCH ──
 *
 * For each regioned measurement of a size chart, the graded size whose value
 * equals the person's, "between S and M", or "outside this chart". Sizes are
 * compared in the order of their values for that measurement, never by where
 * they sit in the chart's list.
 *
 * ── FIT CHECK ──
 *
 * For each region a garment covers: ease left = garment − the person's
 * measurement, where the garment is the specification's body value at its size
 * plus the garment's ease (`fitForPom`, the one calculation). The verdict is
 * read only from the specification's own planned ease and tolerance:
 *
 *   Too small to wear       ease left below zero
 *   Fits as planned         within planned ease ± tolerance (exactly the
 *                           planned ease when no tolerance is stated)
 *   Less ease than planned  below that band
 *   More ease than planned  above it
 */
import type { BodyRegion, MeasurementSpecificationDetail, SpecificationPom } from './api';
import { REGION_LABELS } from './api';
import type { BodyNumberField, BodyNumbers } from './body-figure';
import { fitForPom, regionForPom } from './fit';
import { garmentFit, resolveGarments } from './garment';

/** The person's own number for a specification region; `length` is a garment's, never a person's. */
export const REGION_PERSON_FIELD: Partial<Record<BodyRegion, BodyNumberField>> = {
  height: 'heightCm', neck: 'neckCm', shoulder: 'shoulderWidthCm', chest: 'chestCm',
  'upper-bust': 'upperBustCm', 'under-bust': 'underBustCm', waist: 'waistCm', hip: 'hipsCm',
  sleeve: 'sleeveLengthCm', thigh: 'thighCm', knee: 'kneeCm', ankle: 'ankleCm', inseam: 'inseamCm',
};

const n = (v: number): string => String(Number(v.toFixed(1)));
const EPS = 0.05;

/* ── size match ──────────────────────────────────────────────────────────── */

export type SizeAnswer =
  | { kind: 'size'; size: string }
  | { kind: 'between'; lower: string; upper: string }
  | { kind: 'outside'; below: boolean }
  | { kind: 'not-measured' };

export interface SizeMatchRow { pomId: string; region: BodyRegion; label: string; personCm: number | null; answer: SizeAnswer; text: string }

function answerText(a: SizeAnswer): string {
  if (a.kind === 'size') return a.size;
  if (a.kind === 'between') return `between ${a.lower} and ${a.upper}`;
  if (a.kind === 'outside') return 'outside this chart';
  return 'not measured';
}

/** Where one number falls among one measurement's graded sizes. */
export function placeAmongSizes(personCm: number, sizes: readonly { label: string; cm: number }[]): SizeAnswer {
  const sorted = [...sizes].sort((a, b) => a.cm - b.cm || a.label.localeCompare(b.label));
  const exact = sorted.find((s) => Math.abs(s.cm - personCm) < EPS);
  if (exact !== undefined) return { kind: 'size', size: exact.label };
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined || personCm < first.cm) return { kind: 'outside', below: true };
  if (personCm > last.cm) return { kind: 'outside', below: false };
  for (let i = 1; i < sorted.length; i += 1) {
    const lo = sorted[i - 1];
    const hi = sorted[i];
    if (lo !== undefined && hi !== undefined && personCm > lo.cm && personCm < hi.cm) {
      return { kind: 'between', lower: lo.label, upper: hi.label };
    }
  }
  /* Unreachable for a finite number inside [first, last]; said rather than hidden. */
  throw new Error(`impossible: ${personCm} is inside ${first.cm}–${last.cm} and between no two sizes`);
}

/** A size chart's answer for a person: one row per regioned measurement the person could be measured for. */
export function sizeMatch(spec: Pick<MeasurementSpecificationDetail, 'poms' | 'sizeLabels'>, person: BodyNumbers): SizeMatchRow[] {
  const rows: SizeMatchRow[] = [];
  for (const pom of spec.poms) {
    const region = regionForPom(pom);
    if (region === null) continue;
    const field = REGION_PERSON_FIELD[region];
    if (field === undefined) continue;
    const sizes = spec.sizeLabels
      .map((label) => ({ label, cm: pom.values[label]?.valueCm }))
      .filter((s): s is { label: string; cm: number } => typeof s.cm === 'number');
    if (sizes.length === 0) continue;
    const personCm = person[field] ?? null;
    const answer: SizeAnswer = personCm === null ? { kind: 'not-measured' } : placeAmongSizes(personCm, sizes);
    const label = REGION_LABELS[region].toLowerCase();
    rows.push({ pomId: pom.id, region, label, personCm, answer, text: `${label} ${answerText(answer)}` });
  }
  return rows;
}

/** "Chest M · Waist L · Hip between M and L" — per measurement, never one overall size. */
export function sizeLine(rows: readonly SizeMatchRow[]): string {
  return rows.map((r) => `${r.label[0]?.toUpperCase() ?? ''}${r.label.slice(1)} ${answerText(r.answer)}`).join(' · ');
}

/* ── fit check ───────────────────────────────────────────────────────────── */

export type FitVerdict = 'fits' | 'less' | 'more' | 'too-small';

export const VERDICT_LABEL: Record<FitVerdict, string> = {
  fits: 'Fits as planned', less: 'Less ease than planned', more: 'More ease than planned', 'too-small': 'Too small to wear',
};

export interface FitCheckRow {
  garmentId: string;
  garmentName: string;
  pomId: string;
  pomName: string;
  region: BodyRegion;
  garmentCm: number;
  personCm: number;
  plannedCm: number;
  toleranceCm: number | null;
  easeLeftCm: number;
  verdict: FitVerdict;
  /** The subtraction, as the panel shows it: "garment 104 − body 102 = 2 cm". */
  sum: string;
  /** The band: "planned 8 ± 1 cm", or "planned 8 cm · no tolerance stated". */
  band: string;
}

export function verdictOf(easeLeftCm: number, plannedCm: number, toleranceCm: number | null): FitVerdict {
  if (easeLeftCm < 0) return 'too-small';
  const t = toleranceCm ?? 0;
  if (easeLeftCm < plannedCm - t - 1e-9) return 'less';
  if (easeLeftCm > plannedCm + t + 1e-9) return 'more';
  return 'fits';
}

/**
 * Every garment of a specification against a person, region by region. A
 * region the person has no number for is listed separately — it is not a fit
 * and not a misfit.
 */
export function fitCheck(
  spec: Pick<MeasurementSpecificationDetail, 'poms' | 'baseSizeLabel' | 'garmentType' | 'fitProfile' | 'easeOverrides' | 'garments'>,
  person: BodyNumbers,
): { rows: FitCheckRow[]; unmeasured: { pomId: string; label: string }[] } {
  const rows: FitCheckRow[] = [];
  const unmeasured: { pomId: string; label: string }[] = [];
  const regions = [...new Set(spec.poms.map(regionForPom).filter((r): r is BodyRegion => r !== null))];
  for (const config of resolveGarments(spec)) {
    const g = garmentFit(config, regions);
    for (const pom of spec.poms) {
      const fit = fitForPom(pom, spec.baseSizeLabel, g);
      if (fit.status !== 'applied' || fit.region === null || fit.garmentCm === null || fit.easeCm === null) continue;
      const field = REGION_PERSON_FIELD[fit.region];
      if (field === undefined) continue;
      const personCm = person[field] ?? null;
      if (personCm === null) {
        if (!unmeasured.some((u) => u.pomId === pom.id)) unmeasured.push({ pomId: pom.id, label: pomLabel(pom) });
        continue;
      }
      const easeLeftCm = fit.garmentCm - personCm;
      const tolerance = pom.toleranceCm;
      rows.push({
        garmentId: config.id, garmentName: config.name, pomId: pom.id, pomName: pomLabel(pom), region: fit.region,
        garmentCm: fit.garmentCm, personCm, plannedCm: fit.easeCm, toleranceCm: tolerance, easeLeftCm,
        verdict: verdictOf(easeLeftCm, fit.easeCm, tolerance),
        sum: `garment ${n(fit.garmentCm)} − body ${n(personCm)} = ${n(easeLeftCm)} cm`,
        band: tolerance === null ? `planned ${n(fit.easeCm)} cm · no tolerance stated` : `planned ${n(fit.easeCm)} ± ${n(tolerance)} cm`,
      });
    }
  }
  return { rows, unmeasured };
}

function pomLabel(pom: SpecificationPom): string {
  const region = regionForPom(pom);
  return pom.pomName ?? (region === null ? 'Unnamed measurement' : REGION_LABELS[region]);
}
