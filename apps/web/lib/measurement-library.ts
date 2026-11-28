/**
 * THE MEASUREMENT LIBRARY, AS THE TEACHER DREW IT (27 November 2026): the
 * design's vocabulary and arithmetic in one place — its thirty-four
 * measurements in four groups (thirty-two for men), its groups for filtering, its generic Indian
 * size chart, how a size is read off the chart, the guidance by garment, and
 * the Size universe's words.
 *
 * Measurements are centimetres (weight kilograms), keyed by the names the
 * measurement routes use (heightCm, chestCm, …). A measurement not taken is
 * null. A size is read only from what was measured and from the chart the
 * studio keeps — or, with none saved, the design's generic chart, which the
 * screen labels as generic.
 *
 * No React here.
 */

export type MeasureKey =
  | 'heightCm' | 'weightKg' | 'headCm' | 'neckCm' | 'bodyLengthCm'
  | 'shoulderWidthCm' | 'chestCm' | 'upperBustCm' | 'underBustCm' | 'waistCm' | 'backLengthCm' | 'napeToWaistCm' | 'frontWaistLengthCm' | 'armholeCm'
  | 'sleeveLengthCm' | 'armLengthCm' | 'bicepCm' | 'elbowCm' | 'wristCm'
  | 'hipsCm' | 'thighCm' | 'lowerThighCm' | 'kneeCm' | 'calfCm' | 'ankleCm' | 'crotchDepthCm' | 'inseamCm' | 'outseamCm' | 'trouserLengthCm'
  // 0144 — the folder card's five more.
  | 'shoulderToAnkleCm' | 'highWaistCm' | 'lowWaistCm' | 'neckDepthCm' | 'halfCrotchCm';

export type Gender = 'female' | 'male';
export type GroupName = 'Body' | 'Upper body' | 'Arms' | 'Lower body';

export interface FieldDef { key: MeasureKey; label: string; unit: 'cm' | 'kg'; womenOnly?: boolean }

/** The design's four groups, in its order, each with its colour. */
export const FIELD_GROUPS: readonly { name: GroupName; colour: string; fields: readonly FieldDef[] }[] = [
  { name: 'Body', colour: '#2f6fb0', fields: [
    { key: 'heightCm', label: 'Height', unit: 'cm' }, { key: 'weightKg', label: 'Weight', unit: 'kg' }, { key: 'headCm', label: 'Head', unit: 'cm' },
    { key: 'neckCm', label: 'Neck', unit: 'cm' }, { key: 'bodyLengthCm', label: 'Full body length (shoulder to floor)', unit: 'cm' },
    { key: 'shoulderToAnkleCm', label: 'High point shoulder to ankle', unit: 'cm' },
  ] },
  { name: 'Upper body', colour: '#c48a2c', fields: [
    { key: 'shoulderWidthCm', label: 'Shoulder width', unit: 'cm' }, { key: 'chestCm', label: 'Chest', unit: 'cm' },
    { key: 'upperBustCm', label: 'Upper bust', unit: 'cm', womenOnly: true }, { key: 'underBustCm', label: 'Under bust', unit: 'cm', womenOnly: true },
    { key: 'waistCm', label: 'Waist', unit: 'cm' }, { key: 'backLengthCm', label: 'Back length', unit: 'cm' },
    { key: 'napeToWaistCm', label: 'Nape to waist', unit: 'cm' }, { key: 'frontWaistLengthCm', label: 'Front waist length', unit: 'cm' },
    { key: 'armholeCm', label: 'Armhole (round)', unit: 'cm' }, { key: 'highWaistCm', label: 'High waist round', unit: 'cm' },
    { key: 'lowWaistCm', label: 'Low waist round', unit: 'cm' }, { key: 'neckDepthCm', label: 'Neck depth', unit: 'cm' },
  ] },
  { name: 'Arms', colour: '#2e8b6a', fields: [
    { key: 'sleeveLengthCm', label: 'Sleeve length (shoulder to wrist)', unit: 'cm' }, { key: 'armLengthCm', label: 'Arm length', unit: 'cm' },
    { key: 'bicepCm', label: 'Bicep', unit: 'cm' }, { key: 'elbowCm', label: 'Elbow', unit: 'cm' }, { key: 'wristCm', label: 'Wrist', unit: 'cm' },
  ] },
  { name: 'Lower body', colour: '#7b4fc2', fields: [
    { key: 'hipsCm', label: 'Hips', unit: 'cm' }, { key: 'thighCm', label: 'Upper thigh', unit: 'cm' }, { key: 'lowerThighCm', label: 'Lower thigh', unit: 'cm' },
    { key: 'kneeCm', label: 'Knee', unit: 'cm' }, { key: 'calfCm', label: 'Calf', unit: 'cm' }, { key: 'ankleCm', label: 'Round ankle', unit: 'cm' },
    { key: 'crotchDepthCm', label: 'Crotch depth', unit: 'cm' }, { key: 'inseamCm', label: 'Inseam', unit: 'cm' },
    { key: 'outseamCm', label: 'Outseam (waist to ankle)', unit: 'cm' }, { key: 'trouserLengthCm', label: 'Full trouser length', unit: 'cm' },
    { key: 'halfCrotchCm', label: 'Half crotch length', unit: 'cm' },
  ] },
];

/** The design's groups for filtering the library. */
export const LIBRARY_GROUPS: readonly string[] = ['Principal cast', 'Supporting cast', 'Uniforms', 'Period formal', 'Coat'];

/** The card colours: background pair and ink, by the person's place in the library (display only). */
export const CARD_PALETTES: readonly [string, string, string][] = [
  ['#ffe9a8', '#f7c96b', '#5a3d00'], ['#d8e6ff', '#a9c6f5', '#16345e'], ['#ffd9e4', '#f5a9c3', '#6b1f3d'], ['#dcd2ff', '#b9a6f2', '#35206b'],
  ['#cdeedd', '#94d6b3', '#12513a'], ['#ffe0cc', '#f7b48f', '#6b3012'], ['#d6f0f5', '#9cd5e0', '#124452'], ['#efe3cf', '#d8bf94', '#4d3a16'],
];

/** The fields a person is measured for: a woman's add the upper and under bust. */
export function fieldsFor(gender: Gender | null): FieldDef[] {
  return FIELD_GROUPS.flatMap((g) => g.fields.filter((f) => f.womenOnly !== true || gender === 'female'));
}

export type Measures = Partial<Record<MeasureKey, number | null>>;

/** How many of a person's fields are measured, of how many. */
export function measuredCount(m: Measures, gender: Gender | null): [number, number] {
  const fields = fieldsFor(gender);
  return [fields.filter((f) => (m[f.key] ?? 0) > 0).length, fields.length];
}

/* ── the size chart ── */

/**
 * A chart row: [size, EU, UK, US, IND, chest lo, chest hi, waist lo, waist hi,
 * hips lo, hips hi, neck (men) or under bust (women), shoulder, sleeve,
 * inseam, trouser length, body length, upper thigh, lower thigh, round ankle,
 * armhole] — twenty-one values, the design's own order.
 */
export type ChartRow = [string, string, string, string, string, ...number[]];
export interface Chart { label: string; rows: ChartRow[] }

const half = (x: number): number => Math.round(x * 2) / 2;

/** The design's generic chart, women's and men's. A studio edits its own; this is where it starts. */
export function genericCharts(): Record<Gender, Chart> {
  const men: [string, string, string, string, string, number, number, number, number, number, number][] = [
    ['XS', '44', '34', '34', '34', 82, 87, 68, 73, 87, 92], ['S', '46', '36', '36', '36', 88, 93, 74, 79, 93, 98], ['M', '48', '38', '38', '38', 94, 99, 80, 85, 99, 104],
    ['L', '50', '40', '40', '40', 100, 105, 86, 91, 105, 110], ['XL', '52', '42', '42', '42', 106, 111, 92, 97, 111, 116], ['XXL', '54', '44', '44', '44', 112, 117, 98, 103, 117, 122],
  ];
  const women: [string, string, string, string, string, number, number, number, number, number, number][] = [
    ['XS', '34', '6', '2', '32', 78, 82, 60, 64, 86, 90], ['S', '36', '8', '4', '34', 83, 87, 65, 69, 91, 95], ['M', '38', '10', '6', '36', 88, 92, 70, 74, 96, 100],
    ['L', '40', '12', '8', '38', 93, 98, 75, 80, 101, 106], ['XL', '42', '14', '10', '40', 99, 105, 81, 87, 107, 113], ['XXL', '44', '16', '12', '42', 106, 112, 88, 95, 114, 120],
  ];
  return {
    male: { label: 'Menswear', rows: men.map((r, i) => [...r, half(36 + i * 1.3), half(42 + i * 1.5), half(60 + i * 1.1), half(77 + i * 0.6), half(100 + i * 1.2), half(150 + i * 2), half(50 + i * 2), half(36 + i * 1.2), half(21 + i * 0.6), half(40 + i * 1.2)] as ChartRow) },
    female: { label: 'Womenswear', rows: women.map((r, i) => [...r, r[5] - 12, half(35 + i * 1.1), half(57 + i * 0.9), half(74 + i * 0.6), half(98 + i * 1.1), half(142 + i * 2), half(48 + i * 2.2), half(34 + i * 1.1), half(20 + i * 0.6), half(37 + i * 1.1)] as ChartRow) },
  };
}

const num = (row: ChartRow, col: number): number => Number(row[col] ?? 0);

/** The row a measured value falls in, by a low–high column pair: the first whose high it does not pass. */
export function rowIndex(rows: readonly ChartRow[], col: number, v: number | null | undefined): number {
  if (v === null || v === undefined || !(v > 0)) return -1;
  for (let i = 0; i < rows.length; i += 1) { const r = rows[i]; if (r !== undefined && v <= num(r, col + 1)) return i; }
  return rows.length - 1;
}

export interface Advice { k: string; size: string; sub: string; note: string }
export interface Recommendation { primary: number; chest: number; waist: number; hips: number; drop: number | null; items: Advice[] }

/** The size and the guidance by garment, as the design reads them off the chart. */
export function recommend(rows: readonly ChartRow[], m: Measures, gender: Gender): Recommendation {
  const ci = rowIndex(rows, 5, m.chestCm), wi = rowIndex(rows, 7, m.waistCm), hi = rowIndex(rows, 9, m.hipsCm);
  const label = (i: number): string => (i < 0 ? '—' : rows[i]?.[0] ?? '—');
  const names = (i: number): string => { const r = i < 0 ? undefined : rows[i]; return r === undefined ? 'Add the measurement' : `IND ${r[4]} · EU ${r[1]} · UK ${r[2]} · US ${r[3]}`; };
  const between = (a: number, an: string, b: number, bn: string): string => (a < 0 || b < 0 ? '' : a === b ? `In proportion with the ${bn}.` : `Between sizes: ${label(a)} on ${an}, ${label(b)} on ${bn}. Fit to the larger and let the workroom adjust.`);
  const lengths = [m.inseamCm != null ? `Inseam ${m.inseamCm} cm` : '', m.trouserLengthCm != null ? `Full length ${m.trouserLengthCm} cm` : ''].filter((x) => x !== '').join(' · ');
  const drop = m.chestCm != null && m.waistCm != null ? Math.round((m.chestCm - m.waistCm) * 10) / 10 : null;
  const primary = ci > -1 ? ci : wi > -1 ? wi : hi;
  let items: Advice[];
  if (gender === 'male') {
    const collar = m.neckCm != null ? half(m.neckCm + 2) : null;
    items = [
      { k: 'Jacket and coat', size: label(ci), sub: names(ci), note: ci < 0 ? 'Needs chest' : between(ci, 'chest', wi, 'waist') },
      { k: 'Shirt', size: collar === null ? '—' : `${collar} cm`, sub: m.sleeveLengthCm != null ? `Sleeve ${m.sleeveLengthCm} cm` : 'Add neck and sleeve', note: collar === null ? 'Needs neck' : 'Collar is neck plus 2 cm for comfort.' },
      { k: 'Trousers', size: label(wi), sub: lengths || names(wi), note: wi < 0 ? 'Needs waist' : between(wi, 'waist', hi, 'hips') },
      { k: 'Waistcoat', size: label(ci), sub: m.napeToWaistCm != null ? `Nape to waist ${m.napeToWaistCm} cm` : names(ci), note: ci < 0 ? 'Needs chest' : 'Cut one size down if worn close to the body.' },
    ];
  } else {
    const big = Math.max(ci, wi, hi);
    const lower = hi > -1 ? hi : wi;
    items = [
      { k: 'Jacket and top', size: label(ci), sub: m.sleeveLengthCm != null ? `Sleeve ${m.sleeveLengthCm} cm · ${names(ci)}` : names(ci), note: ci < 0 ? 'Needs bust' : between(ci, 'bust', wi, 'waist') },
      { k: 'Dress and gown', size: big < 0 ? '—' : label(big), sub: m.bodyLengthCm != null ? `Full length ${m.bodyLengthCm} cm` : names(big), note: big < 0 ? 'Needs bust, waist and hips' : 'Choose the largest zone, then take in the rest.' },
      { k: 'Skirt and trousers', size: label(lower), sub: lengths || names(lower), note: hi < 0 ? 'Needs hips' : between(hi, 'hips', wi, 'waist') },
      { k: 'Corset and bodice', size: label(ci), sub: m.underBustCm != null ? `Under bust ${m.underBustCm} cm` : 'Add under bust', note: ci < 0 ? 'Needs bust' : 'Use under bust as the base measure.' },
    ];
  }
  return { primary, chest: ci, waist: wi, hips: hi, drop, items };
}

/** Where a value sits on a low–high zone scale: each zone's width in percent, the lit zone, the pin. */
export function zoneScale(rows: readonly ChartRow[], col: number, v: number | null | undefined): { zones: { label: string; width: number; on: boolean }[]; pin: number | null } {
  const first = rows[0], last = rows[rows.length - 1];
  if (first === undefined || last === undefined) return { zones: [], pin: null };
  const min = num(first, col), max = num(last, col + 1) + 1, span = max - min || 1, idx = rowIndex(rows, col, v);
  return {
    zones: rows.map((r, i) => ({ label: r[0], width: (Math.max(1, num(r, col + 1) - num(r, col) + 1) / span) * 100, on: i === idx })),
    pin: v != null && v > 0 ? Math.max(0, Math.min(100, ((v - min) / span) * 100)) : null,
  };
}

/** Where a value sits among single-value sizes: equal zones, the nearest lit, the pin placed between them. */
export function nominalScale(rows: readonly ChartRow[], col: number, v: number | null | undefined): { zones: { label: string; on: boolean }[]; pin: number | null } {
  const n = rows.length, vals = rows.map((r) => num(r, col));
  let idx = -1, pos: number | null = null;
  if (v != null && v > 0 && n > 1) {
    let best = Infinity;
    vals.forEach((x, i) => { const d = Math.abs(x - v); if (d < best) { best = d; idx = i; } });
    const v0 = vals[0] ?? 0, v1 = vals[1] ?? 0, vl = vals[n - 1] ?? 0, vp = vals[n - 2] ?? 0;
    let f: number;
    if (v <= v0) f = (v - v0) / ((v1 - v0) || 1);
    else if (v >= vl) f = n - 1 + (v - vl) / ((vl - vp) || 1);
    else { let j = 0; while (j < n - 2 && v > (vals[j + 1] ?? 0)) j += 1; f = j + (v - (vals[j] ?? 0)) / (((vals[j + 1] ?? 0) - (vals[j] ?? 0)) || 1); }
    pos = Math.max(0, Math.min(100, ((f + 0.5) / n) * 100));
  }
  return { zones: rows.map((r, i) => ({ label: r[0], on: i === idx })), pin: pos };
}

/** The design's Size universe: each system in words. */
export const SIZE_UNIVERSE: Readonly<Record<'IND' | 'EU' | 'UK' | 'US', [string, string, string]>> = {
  EU: ['European sizes', 'Numbers rise in steps of 2 and follow the body. For women each step is roughly 4 cm of bust and hips. For men the number is about half the chest in cm, so a 96 cm chest is EU 48.', 'Used by most Continental brands, many luxury houses and costume workrooms in Europe.'],
  UK: ['British sizes', 'Women’s UK is the EU size minus 28, so EU 38 is UK 10. Men’s UK is simply the chest in inches, so a 38 in chest is a 38.', 'Used for tailoring, uniforms and most British costume houses. Savile Row cuts are always quoted in inches.'],
  US: ['American sizes', 'Women’s US is the UK size minus 4, so UK 10 is US 6. Men’s US matches the UK chest in inches. Letter sizes (S, M, L) are common for casual wear.', 'Check vanity sizing: US ready-to-wear often runs generous, so always compare the measurements, not the label.'],
  IND: ['Indian sizes', 'Letter sizes (S, M, L, XL) are the everyday reference. Numbered sizes follow the chest or bust in inches, for example women’s 36 or men’s 38. Brands vary a lot, and tailors in India usually work straight from inch measurements.', 'For a made-to-measure order, give the tailor the actual measurements and use the size only as a starting point.'],
};

/** A YouTube video's id from a link in any of its usual shapes; '' when there is none. */
export function youtubeId(link: string): string {
  const m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(link);
  return m?.[1] ?? '';
}

/** Centimetres in the unit shown, to a tenth. */
export const shown = (cm: number, unit: 'cm' | 'in'): number => (unit === 'in' ? Math.round((cm / 2.54) * 10) / 10 : Math.round(cm * 10) / 10);

/* ── the folder card (the teacher's design, 29 November 2026) ── */

export type FolderTab = 'fb' | 'tops' | 'bottoms';
export interface TabField { key: MeasureKey; label: string; womenOnly?: boolean }

/** The three measuring tabs, each its own short list in the design's order. */
export const FOLDER_TABS: Readonly<Record<FolderTab, { name: string; prefix: string; fields: readonly TabField[] }>> = {
  fb: { name: 'Front & back', prefix: 'FB', fields: [
    { key: 'shoulderWidthCm', label: 'Shoulder width' }, { key: 'sleeveLengthCm', label: 'Sleeve length' },
    { key: 'waistCm', label: 'Waist round' }, { key: 'lowWaistCm', label: 'Low waist round' },
  ] },
  tops: { name: 'Tops', prefix: 'T', fields: [
    { key: 'chestCm', label: 'Bust round' }, { key: 'underBustCm', label: 'Under bust round', womenOnly: true },
    { key: 'highWaistCm', label: 'High waist round' }, { key: 'lowWaistCm', label: 'Low waist round' },
    { key: 'sleeveLengthCm', label: 'Sleeve length' }, { key: 'neckCm', label: 'Neck round' },
    { key: 'neckDepthCm', label: 'Neck depth' }, { key: 'halfCrotchCm', label: 'Half crotch length' },
  ] },
  bottoms: { name: 'Bottoms', prefix: 'B', fields: [
    { key: 'hipsCm', label: 'Hip round' }, { key: 'inseamCm', label: 'Inseam length' },
    { key: 'trouserLengthCm', label: 'Full trouser length' }, { key: 'shoulderToAnkleCm', label: 'High point shoulder to ankle' },
    { key: 'ankleCm', label: 'Ankle round' },
  ] },
};

/**
 * The design's measurement codes: FB1–FB4, T1–T8 and B1–B5 by each tab's own
 * order (a code is kept even where a field is hidden, so it never shifts), and
 * M1… for every other measurement in the four groups' order. A measurement on
 * two tabs carries both codes.
 */
export function measurementCodes(): { byTab: Record<FolderTab, Record<string, string>>; byKey: Partial<Record<MeasureKey, string[]>> } {
  const byTab: Record<FolderTab, Record<string, string>> = { fb: {}, tops: {}, bottoms: {} };
  const byKey: Partial<Record<MeasureKey, string[]>> = {};
  for (const t of ['fb', 'tops', 'bottoms'] as const) {
    FOLDER_TABS[t].fields.forEach((f, i) => {
      const code = `${FOLDER_TABS[t].prefix}${i + 1}`;
      byTab[t][f.label] = code;
      (byKey[f.key] ??= []).push(code);
    });
  }
  let n = 0;
  for (const g of FIELD_GROUPS) for (const f of g.fields) if (byKey[f.key] === undefined) { n += 1; byKey[f.key] = [`M${n}`]; }
  return { byTab, byKey };
}

export type Photo = 'front' | 'back' | 'full';
/** The photographs the folder card is drawn on, 2:3, annotated in a 1024 × 1536 grid. */
export const PHOTO_SRC: Readonly<Record<Photo, string>> = { front: '/measure/front.webp', back: '/measure/back.webp', full: '/measure/full.webp' };

/** One annotation: its label (a bar splits the lines), the points it marks, which side its label sits, the label's place, and the point its leader meets. */
export interface Mark { label: string; points: readonly (readonly [number, number])[]; side: 'l' | 'r'; at: readonly [number, number]; leader: number }
export interface View { photo: Photo; viewBox: readonly [number, number, number, number]; fontSize: number; marks: readonly Mark[] }

const SLEEVE: readonly (readonly [number, number])[] = [[765, 505], [804, 700], [815, 900], [845, 1050], [866, 1200]];
const mk = (label: string, points: readonly (readonly [number, number])[], side: 'l' | 'r', x: number, y: number, leader: number): Mark => ({ label, points, side, at: [x, y], leader });

/** The design's annotations, point for point. */
export const VIEWS: Readonly<Record<'fbFront' | 'fbBack' | 'tops' | 'lower' | 'full', View>> = {
  fbFront: { photo: 'front', viewBox: [170, 180, 1180, 1170], fontSize: 50, marks: [
    mk('Waist|round', [[352, 865], [682, 865]], 'r', 800, 830, 1), mk('Low waist|round', [[318, 990], [712, 990]], 'r', 800, 1010, 1)] },
  fbBack: { photo: 'back', viewBox: [170, 180, 1180, 1170], fontSize: 50, marks: [
    mk('Shoulder|width', [[250, 492], [790, 492]], 'r', 850, 400, 1),
    mk('Sleeve|length', [[790, 500], [797, 700], [822, 900], [855, 1060], [872, 1160]], 'r', 900, 930, 2)] },
  tops: { photo: 'front', viewBox: [-190, 0, 1640, 1400], fontSize: 46, marks: [
    mk('Neck|round', [[438, 468], [604, 468]], 'l', 330, 392, 0), mk('Neck|depth', [[515, 462], [515, 508]], 'r', 790, 392, 1),
    mk('Bust|round', [[322, 700], [702, 700]], 'l', 300, 650, 0), mk('Under bust|round', [[340, 790], [690, 790]], 'l', 300, 790, 0),
    mk('High waist|round', [[350, 870], [682, 870]], 'l', 300, 930, 0), mk('Low waist|round', [[318, 990], [715, 990]], 'l', 300, 1075, 0),
    mk('Sleeve|length', SLEEVE, 'r', 900, 880, 2), mk('Half crotch|length', [[515, 512], [515, 1275]], 'r', 860, 1235, 1)] },
  lower: { photo: 'full', viewBox: [250, 400, 1060, 1136], fontSize: 48, marks: [
    mk('Hip|round', [[352, 742], [670, 742]], 'r', 770, 742, 1), mk('Full trouser|length', [[612, 582], [668, 745], [655, 1000], [628, 1385]], 'r', 760, 1000, 2),
    mk('Inseam|length', [[505, 815], [500, 1100], [497, 1385]], 'r', 760, 1230, 1)] },
  full: { photo: 'full', viewBox: [250, 130, 1080, 1406], fontSize: 50, marks: [
    mk('High point|shoulder to ankle', [[602, 302], [602, 1388]], 'r', 700, 240, 0), mk('Ankle|round', [[545, 1392], [625, 1392]], 'r', 700, 1290, 1)] },
};

/** The other unit's reading of a value, or — on the first row with nothing typed — a worked example, labelled as one. */
export function conversion(cm: number | null | undefined, unit: 'cm' | 'in', first: boolean): string {
  if (cm != null && cm > 0) return unit === 'in' ? `${cm.toFixed(2)} cm` : `${(cm / 2.54).toFixed(1)} in`;
  return first ? (unit === 'in' ? 'Example: 30 in = 76.20 cm' : 'Example: 76 cm = 29.9 in') : '';
}
