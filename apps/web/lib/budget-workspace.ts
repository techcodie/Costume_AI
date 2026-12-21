/**
 * The budget workspace as GET /v1/projects/:id/budget-workspace answers it
 * (apps/api/src/budget/workspace.ts). Types only: the page computes no money —
 * every figure it draws is one of these.
 */
import { headingLabel, placeLabel, type HeadingCorrection } from './heading-correction';

export type Category = 'material' | 'tailoring' | 'sourcing' | 'overhead';
export const CATEGORIES: readonly Category[] = ['material', 'tailoring', 'sourcing', 'overhead'];
/** His category names (`LCATN`). */
export const CATEGORY_LABEL: Record<Category, string> = { material: 'Materials', tailoring: 'Tailoring', sourcing: 'Sourcing & rental', overhead: 'Overhead' };
export type PriceTier = 'economy' | 'standard' | 'premium';
export const PRICE_TIERS: readonly (readonly [PriceTier, string, number])[] = [['economy', 'Economy', 0.85], ['standard', 'Standard', 1], ['premium', 'Premium', 1.4]];
export const MISC_CATEGORIES = [
  ['transport', 'Transport'], ['courier', 'Courier & freight'], ['fittings', 'Fittings & studio'], ['laundry', 'Laundry & care'],
  ['packaging', 'Packaging & storage'], ['permits', 'Permits & insurance'], ['crew', 'Crew food & stay'], ['other', 'Other'],
] as const;
export type MiscCategory = (typeof MISC_CATEGORIES)[number][0];
export const LEVER_HEADS = [['material', 'Materials'], ['tailoring', 'Tailoring'], ['sourcing', 'Sourcing'], ['overhead', 'Overhead'], ['team', 'Team'], ['misc', 'Misc']] as const;
export type LeverHead = (typeof LEVER_HEADS)[number][0];
export const OVERRUN_STATUSES = [['open', 'Open'], ['review', 'Under review'], ['approved', 'Approved'], ['revise', 'Revise plan']] as const;
export type OverrunStatus = (typeof OVERRUN_STATUSES)[number][0];
export const STANDING_LABEL: Record<string, string> = { principal: 'Principal', supporting: 'Supporting', incidental: 'Incidental', group: 'Group' };
/** His garment kinds and their icons. */
export const GARMENT_KINDS: readonly (readonly [string, string])[] = [
  ['Upper', '👚'], ['Lower', '👖'], ['Outer', '🧥'], ['Footwear', '🥾'], ['Headgear', '🎩'], ['Accessory', '🧣'], ['Full set', '🎽'],
];
export const HEADS = [['costumes', 'Costumes (incl. wastage)'], ['team', 'Team & salaries'], ['misc', 'Miscellaneous'], ['buffers', 'Contingency & tax']] as const;
export type Head = (typeof HEADS)[number][0];

export interface Line {
  id: string; category: Category; description: string; supplier: string | null; quantity: number; unit: string;
  unitRateMinor: number; totalMinor: number; currency: string; note: string | null;
}

export interface Price { source: 'lines' | 'garment' | 'tier' | 'unpriced'; byCategory: Record<Category, number> | null; totalMinor: number; pieces: number }

export interface Costume {
  id: string; kind: 'script' | 'added'; changeKey: string | null; budgetCostumeId: string | null; character: string; label: string | null;
  startsIn: string | null; sceneKeys: string[]; garmentId: string | null; quantity: number; lines: Line[]; tierEstimateMinor: number | null; price: Price;
}

export interface Garment {
  id: string; name: string; kind: string; currency: string; materialMinor: number; tailoringMinor: number; sourcingMinor: number; overheadMinor: number;
  pieces: number; position: number;
  /** The base price at the production's tier, computed by the API. */
  tierUnitMinor: number;
}

export interface TeamRow {
  id: string; role: string; headCount: number; pay: 'month' | 'day'; rateMinor: number; days: number | null; allocationBps: number;
  fromMonth: number; toMonth: number; currency: string; position: number;
  /** What the role costs over the plan, computed by the API. */
  costMinor: number;
}

export interface MiscRow { id: string; month: number; category: MiscCategory; description: string; vendor: string | null; amountMinor: number; currency: string }
export interface Lever { id: string; name: string; appliesTo: LeverHead; savingBps: number; enabled: boolean; position: number; savingMinor: number }

export interface Settings {
  priceTier: PriceTier | null; savingsGoalBps: number | null; startMonth: string | null; months: number | null; phaseBps: number[];
  alloc: Record<Head, number | null>;
  overrun: { status: OverrunStatus | null; approvedMinor: number | null; approver: string | null; reason: string | null };
}

export interface Suggestion {
  key: string; title: string; detail: string; savingMinor: number;
  apply: { kind: string } | null;
}

export interface Month {
  index: number; month: string; phaseBps: number; costumesMinor: number; teamMinor: number; miscMinor: number;
  buffersMinor: number; totalMinor: number; cumulativeMinor: number;
}

export interface Totals {
  byCategory: Record<Category, number>; unsplitMinor: number; costumesMinor: number; teamMinor: number; miscMinor: number; baseMinor: number;
  wastageMinor: number; contingencyMinor: number; taxMinor: number; totalMinor: number; paidMinor: number;
  /** Null with no target, and while a costume is unpriced unless the total is already over. */
  headroomMinor: number | null;
  /** False while any costume is unpriced: the total is then a floor. */
  projectionComplete: boolean;
  savingsMinor: number; costumesPlanned: number; costumesUnpriced: number; pieces: number; sets: number;
  otherCurrency: { team: number; misc: number; garments: number; lines: number };
}

export interface WsScene {
  key: string; displayNumber: string | null; index: number; slug: string | null; location: string | null;
  headingCorrection?: HeadingCorrection | null;
}

/** A scene's heading as a chart label: the corrected one says so (`headingLabel`); the place where no heading was read. */
export function wsHeadingText(sc: WsScene): string {
  return sc.slug === null ? (wsPlace(sc) ?? '') : headingLabel({ slug: sc.slug, headingCorrection: sc.headingCorrection });
}

/** The place as one line (`placeLabel`): a scene with no heading read has no slug, which the helper reads as empty. */
function wsPlace(sc: WsScene): string | null {
  return placeLabel({ slug: sc.slug ?? '', location: sc.location, headingCorrection: sc.headingCorrection });
}

/**
 * The place a scene's money is grouped under: the corrected place says so (`placeLabel`), so a corrected scene is
 * neither counted under the script's place unmarked nor folded into a place nobody corrected; then the heading.
 */
export function wsPlaceText(sc: WsScene): string {
  return wsPlace(sc) ?? (sc.slug === null || sc.slug === '' ? 'Location not read' : wsHeadingText(sc));
}

export interface Workspace {
  project: { id: string; title: string; status: string | null; contentLabel: string | null; house: { id: string; name: string } | null; archived: boolean };
  script: { id: string; filename: string | null } | null;
  drafts: number;
  currency: string | null;
  target: { minor: number | null; rateCardVersion: number | null };
  buffers: { wastageBps: number; contingencyBps: number; taxBps: number };
  lock: { lockedAt: string; lockedBy: string | null } | null;
  settings: Settings;
  characters: { name: string; standing: string }[];
  /** `slug`/`location` are the script's; a person's correction rides beside them (✎ Edit scene). */
  scenes: WsScene[];
  costumes: Costume[];
  garments: Garment[];
  team: TeamRow[];
  misc: MiscRow[];
  levers: Lever[];
  invoices: number;
  orphanLines: number;
  /** Garment and set choices on costumes the script no longer derives: in no total, counted. */
  staleCostumes: number;
  computed: {
    totals: Totals; heads: { head: Head; allocBps: number | null; allocatedMinor: number | null; projectedMinor: number }[]; months: Month[] | null;
    /** What the months do not hold, and why: months plus this are the total. */
    unplaced: { minor: number; unphasedCostumes: boolean; teamOutsideMinor: number } | null;
    suggestions: Suggestion[];
  };
}
