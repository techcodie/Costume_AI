/**
 * MADE TO MEASURE, AS THE TEACHER DREW IT (26 November 2026): the design's
 * vocabulary and its arithmetic, in one place, so the board, the steps and the
 * review count "done" the same way. Values are the design's own: its steps,
 * its measurements with their hints and ranges, its garment suggestions, its
 * milestones and how far before delivery each falls, its cost lines.
 *
 * Measurements are kept in centimetres (as the server keeps them) and shown in
 * the client's unit. A measurement not taken is null — never its range's
 * default, which only places the slider.
 *
 * No React here.
 */

export type Unit = 'cm' | 'in';
export type Gender = 'female' | 'male';
export type Part = 'top' | 'bottom';
export type StepId = 'top' | 'bottom' | 'refs' | 'time' | 'budget' | 'design' | 'review';

export const STEPS: readonly { id: StepId; label: string }[] = [
  { id: 'top', label: 'Top' }, { id: 'bottom', label: 'Bottom' }, { id: 'refs', label: 'References' },
  { id: 'time', label: 'Timeline' }, { id: 'budget', label: 'Budget' }, { id: 'design', label: 'Design brief' }, { id: 'review', label: 'Review' },
];

export interface MeasureDef { k: string; label: string; hint: string; min: number; max: number; def: number; core: boolean }

export const MEAS: Readonly<Record<Part, readonly MeasureDef[]>> = {
  top: [
    { k: 'shoulder', label: 'Shoulders', hint: 'Across the back, shoulder point to shoulder point', min: 30, max: 60, def: 42, core: true },
    { k: 'chest', label: 'Chest', hint: 'Fullest part, tape level under the arms', min: 70, max: 150, def: 96, core: true },
    { k: 'waist', label: 'Waist', hint: 'Natural waist, narrowest point of the torso', min: 55, max: 140, def: 80, core: true },
    { k: 'sleeve', label: 'Sleeves', hint: 'Shoulder point to wrist, arm slightly bent', min: 45, max: 75, def: 60, core: true },
    { k: 'neck', label: 'Neck', hint: 'Around the base of the neck', min: 30, max: 50, def: 38, core: false },
    { k: 'toplen', label: 'Top length', hint: 'Nape of neck down to the hem you want', min: 50, max: 100, def: 70, core: false },
  ],
  bottom: [
    { k: 'waist', label: 'Waist', hint: 'Where the trouser or skirt will sit', min: 55, max: 140, def: 82, core: true },
    { k: 'hip', label: 'Hip', hint: 'Fullest part of the hip', min: 70, max: 150, def: 98, core: false },
    { k: 'inseam', label: 'Inseam', hint: 'Crotch to ankle, inside leg', min: 55, max: 100, def: 78, core: false },
    { k: 'outseam', label: 'Outseam', hint: 'Waist to ankle, outside leg', min: 80, max: 125, def: 104, core: false },
    { k: 'thigh', label: 'Thigh', hint: 'Fullest part of the upper leg', min: 40, max: 85, def: 58, core: false },
    { k: 'rise', label: 'Rise', hint: 'Crotch seam up to the waist', min: 20, max: 40, def: 28, core: false },
  ],
};

/** The design's garment suggestions: for everyone, and more by gender. */
export const GARMENTS: Readonly<Record<Part, { base: readonly string[]; female: readonly string[]; male: readonly string[] }>> = {
  top: {
    base: ['Shirt', 'T-shirt', 'Sweatshirt', 'Hoodie', 'Sweater', 'Waistcoat', 'Blazer', 'Jacket', 'Leather jacket', 'Overcoat', 'Kurta'],
    female: ['Blouse', 'Crop top', 'Corset', 'Dress', 'Gown'],
    male: ['Sherwani', 'Bandhgala'],
  },
  bottom: {
    base: ['Trousers', 'Jeans', 'Shorts', 'Joggers', 'Leather pants', 'Chinos', 'Dhoti'],
    female: ['Skirt', 'Palazzo', 'Leggings'],
    male: [],
  },
};

export type Milestone = 'measure' | 'approve' | 'fabric' | 'fit1' | 'fit2' | 'deliver';
export const MILESTONES: readonly { k: Milestone; label: string; daysBefore: number }[] = [
  { k: 'measure', label: 'Measurements taken', daysBefore: 30 }, { k: 'approve', label: 'Design approved', daysBefore: 26 },
  { k: 'fabric', label: 'Fabric sourced', daysBefore: 20 }, { k: 'fit1', label: 'First fitting', daysBefore: 12 },
  { k: 'fit2', label: 'Final fitting', daysBefore: 4 }, { k: 'deliver', label: 'Delivery', daysBefore: 0 },
];

export type CostLine = 'fabric' | 'labour' | 'trims' | 'fit' | 'other';
export const COST_LINES: readonly { k: CostLine; label: string }[] = [
  { k: 'fabric', label: 'Fabric' }, { k: 'labour', label: 'Stitching & labour' }, { k: 'trims', label: 'Lining, trims & buttons' },
  { k: 'fit', label: 'Fittings & alterations' }, { k: 'other', label: 'Other / rush charges' },
];

export type Fit = 'slim' | 'regular' | 'relaxed' | 'period';
export const FITS: readonly { k: Fit; label: string }[] = [
  { k: 'slim', label: 'Slim' }, { k: 'regular', label: 'Regular' }, { k: 'relaxed', label: 'Relaxed' }, { k: 'period', label: 'Period-accurate' },
];

/** The client cards' colours, by the client's place on the board (display only). */
export const CARD_COLOURS: readonly [string, string][] = [['#ffec82', '#e9c93a'], ['#e3dccf', '#c9bda6'], ['#b8cade', '#8fa9c7'], ['#f3d7e6', '#e2aecb'], ['#bfd6c4', '#93b99d']];
/** The garment chips' pastel pairs, by the garment's name. */
const PASTELS: readonly [string, string][] = [['#fff4c2', '#ffe19a'], ['#ffe3d0', '#ffc9ad'], ['#fde0ec', '#f6bdd6'], ['#ece3fb', '#d4c2f3'], ['#dbe9fb', '#b9d3f5'], ['#d9f3e6', '#b4e3cc'], ['#e8f2d6', '#cfe4a8'], ['#f5ead9', '#e6cfa9']];

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** A chip's pastel pair, the same for the same word every time. */
export function pastel(label: string): { '--a': string; '--b': string } {
  const p = PASTELS[hash(label.toLowerCase()) % PASTELS.length] ?? ['#eef1f6', '#e0e6ef'];
  return { '--a': p[0], '--b': p[1] };
}

export interface Profile {
  gender: Gender | null; role: string | null; photoFileId: string | null; unit: Unit;
  garments: Record<Part, string[]>; custom: Record<Part, string[]>;
  measurements: Record<Part, Record<string, number | null>>;
  timeline: Record<Milestone, string | null>;
  budget: { cap: number | null; advancePct: number; items: Record<CostLine, number | null> };
  design: { fit: Fit | null; fabric: string | null; colour: string | null; scene: string | null; notes: string | null };
}

export interface Client { id: string; name: string; note: string | null; refCount: number; profile: Profile | null }

/** A client with nothing taken yet: the design's starting point (50% advance, centimetres). */
export function emptyProfile(): Profile {
  const blank = (part: Part): Record<string, number | null> => Object.fromEntries(MEAS[part].map((d) => [d.k, null]));
  return {
    gender: null, role: null, photoFileId: null, unit: 'cm',
    garments: { top: [], bottom: [] }, custom: { top: [], bottom: [] },
    measurements: { top: blank('top'), bottom: blank('bottom') },
    timeline: { measure: null, approve: null, fabric: null, fit1: null, fit2: null, deliver: null },
    budget: { cap: null, advancePct: 50, items: { fabric: null, labour: null, trims: null, fit: null, other: null } },
    design: { fit: null, fabric: null, colour: null, scene: null, notes: null },
  };
}

/** Centimetres in the client's unit, to a tenth. */
export function toUnit(cm: number, unit: Unit): number {
  return unit === 'in' ? Math.round((cm / 2.54) * 10) / 10 : Math.round(cm * 10) / 10;
}
/** A value typed in the client's unit, in centimetres. */
export function fromUnit(v: number, unit: Unit): number {
  return unit === 'in' ? v * 2.54 : v;
}
/** Rupees as written in India: 25,000; 1,25,000. */
export function inr(n: number | null): string {
  return Number(n ?? 0).toLocaleString('en-IN');
}

export function costTotal(p: Profile): number {
  return COST_LINES.reduce((t, l) => t + (p.budget.items[l.k] ?? 0), 0);
}
export function garmentsOf(p: Profile): string[] {
  return [...p.garments.top, ...p.garments.bottom];
}

/** Whether a step is done, as the design counts it. Review is done when the six before it are. */
export function stepDone(p: Profile, refCount: number, id: StepId): boolean {
  if (id === 'top') return MEAS.top.every((d) => !d.core || p.measurements.top[d.k] != null);
  if (id === 'bottom') return p.measurements.bottom['waist'] != null;
  if (id === 'refs') return refCount > 0;
  if (id === 'time') return p.timeline.deliver !== null;
  if (id === 'budget') return costTotal(p) > 0 || (p.budget.cap ?? 0) > 0;
  if (id === 'design') {
    const d = p.design;
    return garmentsOf(p).length > 0 || d.fit !== null || [d.fabric, d.colour, d.scene, d.notes].some((x) => x !== null && x !== '');
  }
  return progress(p, refCount) === 6;
}
export function progress(p: Profile, refCount: number): number {
  return STEPS.slice(0, 6).filter((s) => stepDone(p, refCount, s.id)).length;
}

const fitLabel = (f: Fit | null): string => FITS.find((x) => x.k === f)?.label ?? '';
const cap1 = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

/** "26 Dec": a day as the design writes it. */
export function shortDay(iso: string | null): string {
  if (iso === null) return '';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
/** Today in the reader's calendar, YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** "today", "in 3 days", "2 days ago", from the reader's today. */
export function relative(iso: string | null): string {
  if (iso === null) return '';
  const n = Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${today()}T00:00:00`).getTime()) / 86_400_000);
  if (n === 0) return 'today';
  return n > 0 ? `in ${n} day${n === 1 ? '' : 's'}` : `${-n} day${n === -1 ? '' : 's'} ago`;
}

/** Each milestone planned back from delivery (or 30 days from today when none is set). */
export function planBack(p: Profile): Profile['timeline'] {
  const base = p.timeline.deliver ?? addDays(today(), 30);
  return Object.fromEntries(MILESTONES.map((m) => [m.k, addDays(base, -m.daysBefore)])) as Profile['timeline'];
}

/** The line under each step in the stepper. */
export function stepLine(p: Profile, refCount: number, id: StepId): string {
  if (id === 'top' || id === 'bottom') return `${MEAS[id].filter((d) => p.measurements[id][d.k] != null).length} / ${MEAS[id].length}`;
  if (id === 'refs') return `${refCount} image${refCount === 1 ? '' : 's'}`;
  if (id === 'time') return p.timeline.deliver === null ? 'no date' : shortDay(p.timeline.deliver);
  if (id === 'budget') {
    const t = costTotal(p);
    return t > 0 ? `₹${inr(t)}` : (p.budget.cap ?? 0) > 0 ? `cap ₹${inr(p.budget.cap)}` : 'not set';
  }
  if (id === 'design') return fitLabel(p.design.fit) || p.design.colour || 'not set';
  return `${progress(p, refCount)} / 6 done`;
}

/** The review's headline: "Charcoal Blazer + Waistcoat + Trousers". */
export function headline(p: Profile): string {
  const g = garmentsOf(p);
  const colour = p.design.colour ?? '';
  if (g.length === 0) return colour !== '' ? `${cap1(colour)} look` : 'Garment not chosen yet';
  return `${colour !== '' ? `${cap1(colour)} ` : ''}${g.join(' + ')}`;
}

/** The six rows on a client's card: what, what was taken, and whether it is done. */
export function cardRows(p: Profile, refCount: number): { label: string; value: string; done: boolean }[] {
  const u = p.unit;
  const chest = p.measurements.top['chest'] ?? null;
  const waist = p.measurements.bottom['waist'] ?? null;
  const total = costTotal(p);
  return [
    { label: 'Top', value: chest === null ? '' : `${toUnit(chest, u)} ${u} chest`, done: stepDone(p, refCount, 'top') },
    { label: 'Bottom', value: waist === null ? '' : `${toUnit(waist, u)} ${u} waist`, done: stepDone(p, refCount, 'bottom') },
    { label: 'References', value: refCount > 0 ? `${refCount} pinned` : '', done: stepDone(p, refCount, 'refs') },
    { label: 'Timeline', value: p.timeline.deliver === null ? '' : `due ${shortDay(p.timeline.deliver)}`, done: stepDone(p, refCount, 'time') },
    { label: 'Budget', value: total > 0 ? `₹${inr(total)}` : (p.budget.cap ?? 0) > 0 ? `₹${inr(p.budget.cap)}` : '', done: stepDone(p, refCount, 'budget') },
    { label: 'Design', value: garmentsOf(p).slice(0, 2).join(', ') || fitLabel(p.design.fit), done: stepDone(p, refCount, 'design') },
  ];
}

/** The garments a part offers this client: the design's, more by gender, the client's own, and anything chosen. */
export function garmentChoices(p: Profile, part: Part): string[] {
  const extra = p.gender === 'female' ? GARMENTS[part].female : p.gender === 'male' ? GARMENTS[part].male : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of [...GARMENTS[part].base, ...extra, ...p.custom[part], ...p.garments[part]]) {
    const k = g.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(g); }
  }
  return out;
}

/** The measurement sheet, as text to paste into a message to a tailor. */
export function sheetText(name: string, p: Profile, refCount: number): string {
  const u = p.unit;
  const d = p.design;
  const lines: string[] = [`MADE TO MEASURE: ${name}${p.gender === null ? '' : ` (${p.gender})`}${p.role === null ? '' : ` - ${p.role}`}`, `DESIGN: ${headline(p)}`];
  const brief = [fitLabel(d.fit), d.fabric, d.colour, d.scene].filter((x): x is string => x !== null && x !== '').join(' / ');
  if (brief !== '') lines.push(`  ${brief}`);
  if (d.notes !== null && d.notes !== '') lines.push(`  Notes: ${d.notes}`);
  for (const part of ['top', 'bottom'] as const) {
    lines.push('', `${part.toUpperCase()} (${u})${p.garments[part].length > 0 ? ` - ${p.garments[part].join(', ')}` : ''}`);
    for (const m of MEAS[part]) {
      const v = p.measurements[part][m.k] ?? null;
      lines.push(`  ${m.label}: ${v === null ? '-' : toUnit(v, u)}`);
    }
  }
  lines.push('', 'TIMELINE', ...MILESTONES.map((m) => `  ${m.label}: ${p.timeline[m.k] ?? '-'}`));
  lines.push('', 'BUDGET', ...COST_LINES.map((l) => `  ${l.label}: Rs ${inr(p.budget.items[l.k])}`));
  lines.push(`  Total: Rs ${inr(costTotal(p))} | Advance ${p.budget.advancePct}%`, '', `References: ${refCount} image(s)`);
  return lines.join('\n');
}
