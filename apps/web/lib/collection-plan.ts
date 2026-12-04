/**
 * PLAN A COLLECTION FOR A MOVIE — the words, money and download of the
 * teacher's 4 December page, as pure functions (unit/collection-plan.test.ts).
 * The rows and the totals are the API's (apps/api/src/routes/collection-plans.ts);
 * nothing here adds a look up.
 */

/** His six steps, in his order, under the keys the API stores. */
export const LOOK_STATUS: readonly { key: LookStatus; label: string }[] = [
  { key: 'idea', label: 'Idea' },
  { key: 'sketched', label: 'Sketched' },
  { key: 'sourcing', label: 'Sourcing' },
  { key: 'in_stitching', label: 'In stitching' },
  { key: 'fitted', label: 'Fitted' },
  { key: 'ready', label: 'Ready' },
];
export type LookStatus = 'idea' | 'sketched' | 'sourcing' | 'in_stitching' | 'fitted' | 'ready';

export interface PlanLook {
  id: string; characterId: string | null; characterName: string | null; scene: string | null; description: string | null;
  garments: number; costMinor: number; status: LookStatus; position: number;
}
export interface PlanTotals {
  looks: number; characters: number; ensemble: number; garments: number; plannedMinor: number;
  budgetMinor: number | null; leftMinor: number | null; ready: number;
}
export interface PlanAnswer {
  plan: { budgetMinor: number | null; shootStarts: string | null; notes: string | null };
  looks: PlanLook[]; characters: { id: string; name: string }[]; totals: PlanTotals;
}

/** What a look's character reads as: its name, or his "Ensemble" for a look nobody in particular wears. */
export const ENSEMBLE = 'Ensemble';
export function lookWho(l: Pick<PlanLook, 'characterName'>): string {
  return l.characterName ?? ENSEMBLE;
}

/**
 * Rupees as a person typed them, to paise for the API. Blank is "not set"
 * (null); anything that is not a non-negative amount with at most two decimal
 * places is refused (undefined) rather than guessed at. Commas and a ₹ are the
 * way people write rupees, so they are allowed.
 */
export function rupeesToMinor(typed: string): number | null | undefined {
  const t = typed.replace(/[₹,\s]/g, '');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  const [whole = '0', frac = ''] = t.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** Paise back to what goes in a rupee field: whole rupees without decimals, else two places. */
export function minorToRupees(minor: number | null): string {
  if (minor === null) return '';
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

/** Indian grouping, as his page writes money: ₹18,00,000. */
export function inr(minor: number): string {
  const rupees = minor / 100;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: rupees % 1 === 0 ? 0 : 2, minimumFractionDigits: rupees % 1 === 0 ? 0 : 2 })}`;
}

/** How full the budget bar is: planned cost over the budget, capped at 100; nothing to fill with no budget set. */
export function budgetFill(plannedMinor: number, budgetMinor: number | null): number {
  if (budgetMinor === null || budgetMinor <= 0) return 0;
  return Math.min(100, Math.round((plannedMinor / budgetMinor) * 100));
}

/** The download, as his page writes it: the production and budget, a blank line, then one row per look. */
export function planCsv(projectTitle: string, budgetMinor: number | null, looks: readonly PlanLook[]): string {
  const cell = (v: string | number | null): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const label = (k: LookStatus): string => LOOK_STATUS.find((s) => s.key === k)?.label ?? k;
  const rows: (string | number | null)[][] = [
    ['Project', projectTitle],
    ['Budget (₹)', budgetMinor === null ? '' : minorToRupees(budgetMinor)],
    [],
    ['Character', 'Scene', 'Look', 'Garments', 'Cost (₹)', 'Status'],
    ...looks.map((l) => [lookWho(l), l.scene, l.description, l.garments, minorToRupees(l.costMinor), label(l.status)]),
  ];
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}
