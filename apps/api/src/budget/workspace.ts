/**
 * THE BUDGET WORKSPACE — the teacher's Budgeting ("Production Houses, Budget &
 * Size Universe", 2 December 2026), computed on the server.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area.
 *
 * His page recomputes a production's whole budget on every keystroke. Here the
 * same arithmetic runs once per read, in MINOR UNITS (paise) as integers, and
 * every write answers with the recomputed workspace — so the page never does
 * money arithmetic of its own, and the house directory, the PDF and the page
 * cannot disagree.
 *
 * ── WHAT IS READ, NOT COPIED ──
 *
 *   costumes        the script's own (budget/costumes.ts), and a person's added ones
 *   lines           budget_lines (the script's by change key, an added one's by row)
 *   standing tier   the rate card's figure for a costume nobody has priced otherwise
 *   target          rate_cards.total_budget, the production's allocation
 *   buffers, lock   budget_plans, on the current draft
 *   paid            wardrobe_spend across every draft (routes/budget-plan.ts invoicedOn)
 *
 * ── A COSTUME'S PRICE, IN HIS ORDER ──
 *
 *   1. its own lines, when it has any — "planned line by line";
 *   2. else its garment from the rate card × his price tier × quantity — "rate card";
 *   3. else the standing tier figure the app already had, which has no split
 *      by category and is reported as such ("rate card, not split");
 *   4. else NOTHING: counted as unpriced and named, never priced at zero. A
 *      total that silently left a costume out would understate the projection
 *      and look complete (CLAUDE.md: count when the answer is true but partial).
 *
 * Money in another currency than the production's is never added: it is
 * counted, per kind, and the page says how many rows it left out.
 */
import type { OrgTx } from '../org-context.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import { CATEGORIES, invoicedOn, lineTotal, planViewWithBreakdown, type Category } from '../routes/budget-plan.js';

export const PRICE_TIERS = ['economy', 'standard', 'premium'] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];
/** His tier factors (`TIER` in his file). The rate card's prices are Standard. */
export const TIER_FACTOR_BPS: Readonly<Record<PriceTier, number>> = { economy: 8500, standard: 10000, premium: 14000 };
export const MISC_CATEGORIES = ['transport', 'courier', 'fittings', 'laundry', 'packaging', 'permits', 'crew', 'other'] as const;
export type MiscCategory = (typeof MISC_CATEGORIES)[number];
export const LEVER_HEADS = ['material', 'tailoring', 'sourcing', 'overhead', 'team', 'misc'] as const;
export type LeverHead = (typeof LEVER_HEADS)[number];
export const OVERRUN_STATUSES = ['open', 'review', 'approved', 'revise'] as const;
export type OverrunStatus = (typeof OVERRUN_STATUSES)[number];
export const HEADS = ['costumes', 'team', 'misc', 'buffers'] as const;
export type Head = (typeof HEADS)[number];

// ── inputs ──────────────────────────────────────────────────────────────────

export interface WsLine {
  id: string;
  category: Category;
  description: string;
  supplier: string | null;
  quantity: number;
  unit: string;
  unitRateMinor: number;
  totalMinor: number;
  currency: string;
  note: string | null;
}

export interface WsCostumeInput {
  /** The UI's identity: `k:<change key>` for the script's costume, `b:<row id>` for one a person added. */
  id: string;
  kind: 'script' | 'added';
  changeKey: string | null;
  budgetCostumeId: string | null;
  character: string;
  label: string | null;
  /** The heading of the scene a script costume starts in: a label, not an identity. */
  startsIn: string | null;
  sceneKeys: string[];
  garmentId: string | null;
  quantity: number;
  lines: WsLine[];
  /** The standing tier figure, in the plan's currency, for a script costume; null when there is none. */
  tierEstimateMinor: number | null;
}

export interface WsGarment {
  id: string;
  name: string;
  kind: string;
  currency: string;
  materialMinor: number;
  tailoringMinor: number;
  sourcingMinor: number;
  overheadMinor: number;
  pieces: number;
  position: number;
}

export interface WsTeam {
  id: string;
  role: string;
  headCount: number;
  pay: 'month' | 'day';
  rateMinor: number;
  days: number | null;
  allocationBps: number;
  fromMonth: number;
  toMonth: number;
  currency: string;
  position: number;
}

export interface WsMisc {
  id: string;
  month: number;
  category: MiscCategory;
  description: string;
  vendor: string | null;
  amountMinor: number;
  currency: string;
}

export interface WsLever {
  id: string;
  name: string;
  appliesTo: LeverHead;
  savingBps: number;
  enabled: boolean;
  position: number;
}

export interface WsSettings {
  priceTier: PriceTier | null;
  savingsGoalBps: number | null;
  /** `YYYY-MM`, or null. */
  startMonth: string | null;
  months: number | null;
  phaseBps: number[];
  alloc: Record<Head, number | null>;
  overrun: { status: OverrunStatus | null; approvedMinor: number | null; approver: string | null; reason: string | null };
}

export interface WsBuffers { wastageBps: number; contingencyBps: number; taxBps: number }

export interface WsCharacter {
  name: string;
  /** principal / supporting / incidental from the cast standing; `group` for a name only a person added. */
  standing: 'principal' | 'supporting' | 'incidental' | 'group';
}

export interface WsScene {
  key: string;
  displayNumber: string | null;
  index: number;
  slug: string | null;
  location: string | null;
}

export interface WsInputs {
  currency: string | null;
  targetMinor: number | null;
  settings: WsSettings;
  buffers: WsBuffers;
  costumes: WsCostumeInput[];
  garments: WsGarment[];
  team: WsTeam[];
  misc: WsMisc[];
  levers: WsLever[];
  characters: WsCharacter[];
  scenes: WsScene[];
  paidMinor: number;
}

// ── outputs ─────────────────────────────────────────────────────────────────

export type PriceSource = 'lines' | 'garment' | 'tier' | 'unpriced';

export interface WsCostumePrice {
  source: PriceSource;
  /** By category; null for a standing-tier figure, which has no split. */
  byCategory: Record<Category, number> | null;
  totalMinor: number;
  /** Sets × the garment's pieces (1 a set when it has no garment). */
  pieces: number;
}

export interface Suggestion {
  /** What applying it does, for the page's Apply button; null when it is advice only. */
  apply: { kind: 'lever'; leverId: string } | { kind: 'tier'; to: PriceTier } | { kind: 'contingency'; toBps: number } | { kind: 'groups' } | null;
  key: string;
  title: string;
  detail: string;
  savingMinor: number;
}

export interface WsMonth {
  index: number;
  /** `YYYY-MM`. */
  month: string;
  phaseBps: number;
  costumesMinor: number;
  teamMinor: number;
  miscMinor: number;
  buffersMinor: number;
  totalMinor: number;
  cumulativeMinor: number;
}

export interface WsTotals {
  byCategory: Record<Category, number>;
  /** Standing-tier figures, which have no category split. */
  unsplitMinor: number;
  costumesMinor: number;
  teamMinor: number;
  miscMinor: number;
  baseMinor: number;
  wastageMinor: number;
  contingencyMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  /** Target − total; null with no target. */
  headroomMinor: number | null;
  /** What the enabled levers would save, buffers included (his `sav`). */
  savingsMinor: number;
  costumesPlanned: number;
  costumesUnpriced: number;
  pieces: number;
  sets: number;
  /** Rows in another currency than the production's, left out of every total above. */
  otherCurrency: { team: number; misc: number; garments: number; lines: number };
}

export interface WsHead { head: Head; allocBps: number | null; allocatedMinor: number | null; projectedMinor: number }

export interface WsComputed {
  prices: Record<string, WsCostumePrice>;
  totals: WsTotals;
  heads: WsHead[];
  months: WsMonth[] | null;
  suggestions: Suggestion[];
}

// ── the arithmetic ──────────────────────────────────────────────────────────

const zero = (): Record<Category, number> => ({ material: 0, tailoring: 0, sourcing: 0, overhead: 0 });
const bps = (minor: number, basisPoints: number): number => Math.round((minor * basisPoints) / 10000);
const sum = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((n, x) => n + f(x), 0);

/** His teamCost: monthly × head count × allocation × months worked; or day rate × days × head count × allocation. */
export function teamCost(t: WsTeam): number {
  const share = t.rateMinor * t.headCount * t.allocationBps;
  return t.pay === 'month'
    ? Math.round((share * Math.max(t.toMonth - t.fromMonth + 1, 0)) / 10000)
    : Math.round((share * (t.days ?? 0)) / 10000);
}

/** His teamAt: what the role costs in month `m` (1-based). A day-rate role spreads evenly over its months. */
export function teamAt(t: WsTeam, m: number): number {
  if (m < t.fromMonth || m > t.toMonth) return 0;
  if (t.pay === 'month') return Math.round((t.rateMinor * t.headCount * t.allocationBps) / 10000);
  return Math.round(teamCost(t) / Math.max(t.toMonth - t.fromMonth + 1, 1));
}

/** `YYYY-MM` of the month `i` months after `start` (`YYYY-MM`). */
export function monthAfter(start: string, i: number): string {
  const [y, m] = start.split('-').map(Number) as [number, number];
  const d = m - 1 + i;
  return `${y + Math.floor(d / 12)}-${String((d % 12) + 1).padStart(2, '0')}`;
}

export function priceCostume(c: WsCostumeInput, garments: ReadonlyMap<string, WsGarment>, currency: string | null, tier: PriceTier | null): WsCostumePrice {
  const garment = c.garmentId === null ? undefined : garments.get(c.garmentId);
  const pieces = c.quantity * (garment?.pieces ?? 1);
  const own = currency === null ? [] : c.lines.filter((l) => l.currency === currency);
  if (own.length > 0) {
    const byCategory = zero();
    for (const l of own) byCategory[l.category] += l.totalMinor;
    return { source: 'lines', byCategory, totalMinor: sum(CATEGORIES, (k) => byCategory[k]), pieces };
  }
  if (garment !== undefined && garment.currency === currency) {
    const factor = TIER_FACTOR_BPS[tier ?? 'standard'] * c.quantity;
    const byCategory: Record<Category, number> = {
      material: bps(garment.materialMinor, factor),
      tailoring: bps(garment.tailoringMinor, factor),
      sourcing: bps(garment.sourcingMinor, factor),
      overhead: bps(garment.overheadMinor, factor),
    };
    return { source: 'garment', byCategory, totalMinor: sum(CATEGORIES, (k) => byCategory[k]), pieces };
  }
  // A standing figure of zero is a rate nobody entered (a rate card made only to hold a target has
  // zero rates), not a costume that costs nothing: it is unpriced, and counted as such.
  if (c.tierEstimateMinor !== null && c.tierEstimateMinor > 0) return { source: 'tier', byCategory: null, totalMinor: c.tierEstimateMinor, pieces };
  return { source: 'unpriced', byCategory: null, totalMinor: 0, pieces };
}

export function computeWorkspace(w: WsInputs): WsComputed {
  const garments = new Map(w.garments.map((g) => [g.id, g]));
  const cur = w.currency;
  const prices: Record<string, WsCostumePrice> = {};
  const byCategory = zero();
  let unsplit = 0;
  let unpriced = 0;
  let planned = 0;
  let pieces = 0;
  let sets = 0;
  let otherLines = 0;
  for (const c of w.costumes) {
    const p = priceCostume(c, garments, cur, w.settings.priceTier);
    prices[c.id] = p;
    otherLines += c.lines.filter((l) => l.currency !== cur).length;
    if (p.source === 'lines') planned += 1;
    if (p.source === 'unpriced') unpriced += 1;
    if (p.byCategory !== null) for (const k of CATEGORIES) byCategory[k] += p.byCategory[k];
    else unsplit += p.totalMinor;
    pieces += p.pieces;
    sets += c.quantity;
  }
  const team = w.team.filter((t) => t.currency === cur);
  const misc = w.misc.filter((m) => m.currency === cur);
  const costumes = sum(CATEGORIES, (k) => byCategory[k]) + unsplit;
  const teamMinor = sum(team, teamCost);
  const miscMinor = sum(misc, (m) => m.amountMinor);
  const base = costumes + teamMinor + miscMinor;
  // His buffers, as budget_plans already applies them: wastage on materials, contingency on everything, tax on all above.
  const wastage = Math.floor((byCategory.material * w.buffers.wastageBps) / 10000);
  const contingency = Math.floor(((base + wastage) * w.buffers.contingencyBps) / 10000);
  const tax = Math.floor(((base + wastage + contingency) * w.buffers.taxBps) / 10000);
  const total = base + wastage + contingency + tax;
  const grossUp = (minor: number): number =>
    Math.round((minor * (10000 + w.buffers.contingencyBps) * (10000 + w.buffers.taxBps)) / 1e8);
  const leverBase = (v: WsLever): number => (v.appliesTo === 'team' ? teamMinor : v.appliesTo === 'misc' ? miscMinor : byCategory[v.appliesTo]);
  const savings = grossUp(sum(w.levers.filter((v) => v.enabled), (v) => bps(leverBase(v), v.savingBps)));

  const totals: WsTotals = {
    byCategory, unsplitMinor: unsplit, costumesMinor: costumes, teamMinor, miscMinor, baseMinor: base,
    wastageMinor: wastage, contingencyMinor: contingency, taxMinor: tax, totalMinor: total, paidMinor: w.paidMinor,
    headroomMinor: w.targetMinor === null ? null : w.targetMinor - total,
    savingsMinor: savings, costumesPlanned: planned, costumesUnpriced: unpriced, pieces, sets,
    otherCurrency: {
      team: w.team.length - team.length, misc: w.misc.length - misc.length,
      garments: w.garments.filter((g) => g.currency !== cur).length, lines: otherLines,
    },
  };

  // His heads: costumes carry their wastage; contingency and tax are the buffers head.
  const projected: Record<Head, number> = { costumes: costumes + wastage, team: teamMinor, misc: miscMinor, buffers: contingency + tax };
  const heads = HEADS.map((head): WsHead => {
    const allocBps = w.settings.alloc[head];
    return {
      head, allocBps, projectedMinor: projected[head],
      allocatedMinor: allocBps === null || w.targetMinor === null ? null : bps(w.targetMinor, allocBps),
    };
  });

  // His monthly plan: costumes (with wastage) phased by his percentages, team by the months each role works,
  // misc by its month (clamped into the plan), and contingency and tax on each month's subtotal.
  let months: WsMonth[] | null = null;
  if (w.settings.months !== null && w.settings.startMonth !== null) {
    const n = w.settings.months;
    const phase = Array.from({ length: n }, (_, i) => w.settings.phaseBps[i] ?? 0);
    const phaseSum = sum(phase, (x) => x);
    let cumulative = 0;
    months = phase.map((ph, i) => {
      const costumesMinor = phaseSum === 0 ? 0 : Math.round(((costumes + wastage) * ph) / phaseSum);
      const teamM = sum(team, (t) => teamAt(t, i + 1));
      const miscM = sum(misc.filter((m) => Math.min(Math.max(m.month, 1), n) === i + 1), (m) => m.amountMinor);
      const sub = costumesMinor + teamM + miscM;
      const totalM = grossUp(sub);
      cumulative += totalM;
      return {
        index: i, month: monthAfter(w.settings.startMonth as string, i), phaseBps: ph, costumesMinor, teamMinor: teamM,
        miscMinor: miscM, buffersMinor: totalM - sub, totalMinor: totalM, cumulativeMinor: cumulative,
      };
    });
  }

  return { prices, totals, heads, months, suggestions: suggest(w, prices, totals, leverBase, grossUp) };
}

/**
 * His "ways to close the gap" (fixPlan), each with what it would save. The
 * three he marks applicable are applied by the page; the other two are advice.
 */
function suggest(
  w: WsInputs, prices: Record<string, WsCostumePrice>, t: WsTotals,
  leverBase: (v: WsLever) => number, grossUp: (minor: number) => number,
): Suggestion[] {
  const out: Suggestion[] = [];
  for (const v of w.levers.filter((x) => !x.enabled)) {
    out.push({ key: `lever:${v.id}`, apply: { kind: 'lever', leverId: v.id }, title: v.name,
      detail: `${v.savingBps / 100}% of ${v.appliesTo}`, savingMinor: grossUp(bps(leverBase(v), v.savingBps)) });
  }
  const tier = w.settings.priceTier ?? 'standard';
  const lower: PriceTier | null = tier === 'premium' ? 'standard' : tier === 'standard' ? 'economy' : null;
  if (lower !== null) {
    const onCard = sum(w.costumes.filter((c) => prices[c.id]?.source === 'garment'), (c) => prices[c.id]?.totalMinor ?? 0);
    const saving = Math.round(onCard * (1 - TIER_FACTOR_BPS[lower] / TIER_FACTOR_BPS[tier]));
    if (saving > 0) out.push({ key: 'tier', apply: { kind: 'tier', to: lower }, title: `Move rate-card pricing to ${lower[0]?.toUpperCase()}${lower.slice(1)}`,
      detail: 'costumes without lines only', savingMinor: grossUp(saving) });
  }
  if (w.buffers.contingencyBps > 500) {
    out.push({ key: 'contingency', apply: { kind: 'contingency', toBps: w.buffers.contingencyBps - 300 }, title: 'Trim contingency by 3 points',
      detail: `${w.buffers.contingencyBps / 100}% to ${(w.buffers.contingencyBps - 300) / 100}%`,
      savingMinor: Math.round(((t.baseMinor + t.wastageMinor) * 300 * (10000 + w.buffers.taxBps)) / 1e8) });
  }
  const groups = new Set(w.characters.filter((c) => c.standing === 'group').map((c) => c.name));
  const groupSets = w.costumes.filter((c) => groups.has(c.character) && c.quantity > 1 && prices[c.id]?.source === 'garment');
  if (groupSets.length > 0) {
    out.push({ key: 'groups', apply: { kind: 'groups' }, title: 'Cut group / background sets by 10%',
      detail: `${groupSets.length} group costume${groupSets.length > 1 ? 's' : ''}`,
      savingMinor: grossUp(Math.round(sum(groupSets, (c) => prices[c.id]?.totalMinor ?? 0) * 0.1)) });
  }
  const tailored = w.costumes
    .map((c) => ({ c, tailoring: prices[c.id]?.byCategory?.tailoring ?? 0 }))
    .filter((x) => x.tailoring > 0)
    .sort((a, b) => b.tailoring - a.tailoring || a.c.id.localeCompare(b.c.id))
    .slice(0, 3);
  if (tailored.length > 0) {
    out.push({ key: 'rent', apply: null, title: 'Rent instead of stitch for the top 3 tailoring costumes',
      detail: tailored.map((x) => x.c.label ?? x.c.character).join(', '),
      savingMinor: grossUp(Math.round(sum(tailored, (x) => x.tailoring) * 0.3)) });
  }
  const crew = sum(w.team.filter((r) => r.headCount > 1 && r.currency === w.currency), teamCost);
  if (crew > 0) out.push({ key: 'crew', apply: null, title: 'Shorten multi-person crew by 10%', detail: 'tailors, dressers, assistants', savingMinor: grossUp(Math.round(crew * 0.1)) });
  return out.filter((s) => s.savingMinor > 0).sort((a, b) => b.savingMinor - a.savingMinor || a.key.localeCompare(b.key));
}

// ── reading it ──────────────────────────────────────────────────────────────

interface SettingsRow {
  price_tier: PriceTier | null; savings_goal_bps: number | null; start_month: string | null; months: number | null; phase_bps: number[];
  alloc_costumes_bps: number | null; alloc_team_bps: number | null; alloc_misc_bps: number | null; alloc_buffers_bps: number | null;
  overrun_status: OverrunStatus | null; overrun_approved_minor: string | null; overrun_approver: string | null; overrun_reason: string | null;
}

const EMPTY_SETTINGS: WsSettings = {
  priceTier: null, savingsGoalBps: null, startMonth: null, months: null, phaseBps: [],
  alloc: { costumes: null, team: null, misc: null, buffers: null },
  overrun: { status: null, approvedMinor: null, approver: null, reason: null },
};

export async function readSettings(tx: OrgTx, projectId: string): Promise<WsSettings> {
  const [r] = await tx<SettingsRow[]>`
    select price_tier, savings_goal_bps, to_char(start_month, 'YYYY-MM') as start_month, months, phase_bps,
           alloc_costumes_bps, alloc_team_bps, alloc_misc_bps, alloc_buffers_bps,
           overrun_status, overrun_approved_minor::text, overrun_approver, overrun_reason
    from budget_settings where project_id = ${projectId}::uuid`;
  if (r === undefined) return EMPTY_SETTINGS;
  return {
    priceTier: r.price_tier, savingsGoalBps: r.savings_goal_bps, startMonth: r.start_month, months: r.months, phaseBps: r.phase_bps,
    alloc: { costumes: r.alloc_costumes_bps, team: r.alloc_team_bps, misc: r.alloc_misc_bps, buffers: r.alloc_buffers_bps },
    overrun: {
      status: r.overrun_status, approvedMinor: r.overrun_approved_minor === null ? null : Number(r.overrun_approved_minor),
      approver: r.overrun_approver, reason: r.overrun_reason,
    },
  };
}

export async function readGarments(tx: OrgTx): Promise<WsGarment[]> {
  const rows = await tx<{ id: string; name: string; kind: string; currency: string; material_minor: string; tailoring_minor: string;
    sourcing_minor: string; overhead_minor: string; pieces: number; position: number }[]>`
    select id, name, kind, currency, material_minor::text, tailoring_minor::text, sourcing_minor::text, overhead_minor::text, pieces, position
    from budget_garments order by position asc, lower(name) asc, id asc`;
  return rows.map((r) => ({
    id: r.id, name: r.name, kind: r.kind, currency: r.currency, materialMinor: Number(r.material_minor), tailoringMinor: Number(r.tailoring_minor),
    sourcingMinor: Number(r.sourcing_minor), overheadMinor: Number(r.overhead_minor), pieces: r.pieces, position: r.position,
  }));
}

/** The production and its current draft: the newest, as the Budgeting overview and Scene Studio take it. */
export async function productionOf(tx: OrgTx, projectId: string): Promise<{
  project: { id: string; title: string; status: string | null; contentLabel: string | null; house: { id: string; name: string } | null; archived: boolean };
  drafts: { id: string; filename: string | null }[];
  current: { id: string; filename: string | null } | null;
} | null> {
  const [p] = await tx<{ id: string; title: string; status: string | null; content_label: string | null; house_id: string | null; house_name: string | null; archived: boolean }[]>`
    select p.id, p.title, p.status, ct.label as content_label, h.id as house_id, h.name as house_name, p.archived_at is not null as archived
    from projects p left join production_houses h on h.id = p.production_house_id left join content_types ct on ct.key = p.content_type
    where p.id = ${projectId}::uuid`;
  if (p === undefined) return null;
  const drafts = await tx<{ id: string; filename: string | null }[]>`
    select id, filename from scripts where project_id = ${projectId}::uuid order by created_at desc, id desc`;
  return {
    project: { id: p.id, title: p.title, status: p.status, contentLabel: p.content_label,
      house: p.house_id === null || p.house_name === null ? null : { id: p.house_id, name: p.house_name }, archived: p.archived },
    // The query sorted them, newest first: the overview's `row_number() ... = 1`, read the same way.
    drafts, current: drafts[0] ?? null,
  };
}

export interface Workspace {
  project: NonNullable<Awaited<ReturnType<typeof productionOf>>>['project'];
  script: { id: string; filename: string | null } | null;
  drafts: number;
  currency: string | null;
  target: { minor: number | null; rateCardVersion: number | null };
  buffers: WsBuffers;
  lock: { lockedAt: string; lockedBy: string | null } | null;
  settings: WsSettings;
  characters: WsCharacter[];
  scenes: WsScene[];
  costumes: (WsCostumeInput & { price: WsCostumePrice })[];
  /** Each with its price per unit at the production's tier, so the page multiplies nothing. */
  garments: (WsGarment & { tierUnitMinor: number })[];
  /** Each with what the role costs over the plan (his teamCost). */
  team: (WsTeam & { costMinor: number })[];
  misc: WsMisc[];
  /** Each with what it saves on its head, before buffers, as his planner shows it. */
  levers: (WsLever & { savingMinor: number })[];
  invoices: number;
  computed: Omit<WsComputed, 'prices'>;
  /** Lines whose costume no longer begins anywhere: in no total, named so a person can move or delete them. */
  orphanLines: number;
}

interface LineRow {
  id: string; change_key: string | null; budget_costume_id: string | null; category: Category; description: string; supplier: string | null;
  quantity: string; unit: string; unit_rate_minor: string; currency: string; note: string | null;
}

const toLine = (r: LineRow): WsLine => {
  const quantity = Number(r.quantity);
  const unitRateMinor = Number(r.unit_rate_minor);
  return { id: r.id, category: r.category, description: r.description, supplier: r.supplier, quantity, unit: r.unit, unitRateMinor,
    totalMinor: lineTotal(quantity, unitRateMinor), currency: r.currency, note: r.note };
};

/** The whole workspace for one production. Null when the production is not this studio's. */
export async function readWorkspace(tx: OrgTx, projectId: string): Promise<Workspace | null> {
  const prod = await productionOf(tx, projectId);
  if (prod === null) return null;
  const [settings, garments] = await Promise.all([readSettings(tx, projectId), readGarments(tx)]);
  const [teamRows, miscRows, leverRows] = await Promise.all([
    tx<{ id: string; role: string; head_count: number; pay: 'month' | 'day'; rate_minor: string; days: string | null; allocation_bps: number;
      from_month: number; to_month: number; currency: string; position: number }[]>`
      select id, role, head_count, pay, rate_minor::text, days::text, allocation_bps, from_month, to_month, currency, position
      from budget_team where project_id = ${projectId}::uuid order by position asc, created_at asc, id asc`,
    tx<{ id: string; month: number; category: MiscCategory; description: string; vendor: string | null; amount_minor: string; currency: string }[]>`
      select id, month, category, description, vendor, amount_minor::text, currency
      from budget_misc where project_id = ${projectId}::uuid order by month asc, created_at asc, id asc`,
    tx<{ id: string; name: string; applies_to: LeverHead; saving_bps: number; enabled: boolean; position: number }[]>`
      select id, name, applies_to, saving_bps, enabled, position
      from budget_levers where project_id = ${projectId}::uuid order by position asc, created_at asc, id asc`,
  ]);
  const team: WsTeam[] = teamRows.map((r) => ({
    id: r.id, role: r.role, headCount: r.head_count, pay: r.pay, rateMinor: Number(r.rate_minor), days: r.days === null ? null : Number(r.days),
    allocationBps: r.allocation_bps, fromMonth: r.from_month, toMonth: r.to_month, currency: r.currency, position: r.position,
  }));
  const misc: WsMisc[] = miscRows.map((r) => ({ id: r.id, month: r.month, category: r.category, description: r.description,
    vendor: r.vendor, amountMinor: Number(r.amount_minor), currency: r.currency }));
  const levers: WsLever[] = leverRows.map((r) => ({ id: r.id, name: r.name, appliesTo: r.applies_to, savingBps: r.saving_bps,
    enabled: r.enabled, position: r.position }));

  let currency: string | null = null;
  let targetMinor: number | null = null;
  let rateCardVersion: number | null = null;
  let buffers: WsBuffers = { wastageBps: 0, contingencyBps: 0, taxBps: 0 };
  let lock: Workspace['lock'] = null;
  let costumes: WsCostumeInput[] = [];
  let characters: WsCharacter[] = [];
  let scenes: WsScene[] = [];
  let paidMinor = 0;
  let invoices = 0;
  let orphanLines = 0;

  if (prod.current !== null) {
    const scriptId = prod.current.id;
    const { view, scenes: breakdown, cast, costumes: spans } = await planViewWithBreakdown(tx, scriptId, projectId);
    currency = view.totals.currency;
    targetMinor = view.totals.allocatedMinor;
    rateCardVersion = view.rateCard?.version ?? null;
    if (view.plan !== null) {
      buffers = { wastageBps: view.plan.wastageBps, contingencyBps: view.plan.contingencyBps, taxBps: view.plan.taxBps };
      lock = view.plan.lockedAt === null ? null : { lockedAt: view.plan.lockedAt, lockedBy: view.plan.lockedBy };
    }
    orphanLines = view.orphanLines.length;
    scenes = breakdown.map((s) => ({ key: breakdownKeyOf(s), displayNumber: s.displayNumber, index: s.index, slug: s.slug, location: s.location }));
    const keyByRow = new Map(breakdown.map((s) => [s.id, breakdownKeyOf(s)]));

    const specRows = await tx<{ id: string; change_key: string | null; character_name: string | null; label: string | null; garment_id: string | null;
      quantity: number; scene_keys: string[] }[]>`
      select id, change_key, character_name, label, garment_id, quantity, scene_keys
      from budget_costumes where script_id = ${scriptId}::uuid order by created_at asc, id asc`;
    const specByKey = new Map(specRows.filter((r) => r.change_key !== null).map((r) => [r.change_key as string, r]));
    const added = specRows.filter((r) => r.change_key === null);
    const addedLines = added.length === 0 ? [] : await tx<LineRow[]>`
      select id, change_key, budget_costume_id, category, description, supplier, quantity::text, unit, unit_rate_minor::text, currency, note
      from budget_lines where budget_costume_id = any(${added.map((a) => a.id)}::uuid[]) order by created_at asc, id asc`;

    // A span's scenes, by DERIVED key, from the breakdown the plan was computed from. The row ids
    // are this request's only (budget/costumes.ts says why); every one resolves, or it is a broken invariant.
    const spanOf = new Map<string, string[]>();
    for (const s of spans) {
      spanOf.set(s.changeKey, s.sceneRowIds.map((id) => {
        const key = keyByRow.get(id);
        if (key === undefined) throw new Error(`impossible: costume ${s.changeKey} spans a scene not in its own breakdown`);
        return key;
      }));
    }

    costumes = [
      ...view.costumes.map((c): WsCostumeInput => {
        const spec = specByKey.get(c.changeKey);
        return {
          id: `k:${c.changeKey}`, kind: 'script', changeKey: c.changeKey, budgetCostumeId: spec?.id ?? null, character: c.character,
          label: spec?.label ?? null, startsIn: c.startsIn, sceneKeys: spanOf.get(c.changeKey) ?? [], garmentId: spec?.garment_id ?? null,
          quantity: spec?.quantity ?? 1,
          lines: c.lines.map((l): WsLine => ({ id: l.id, category: l.category, description: l.description, supplier: l.supplier,
            quantity: l.quantity, unit: l.unit, unitRateMinor: l.unitRateMinor, totalMinor: l.totalMinor, currency: l.currency, note: l.note })),
          tierEstimateMinor: c.rateCardEstimateMinor,
        };
      }),
      ...added.map((a): WsCostumeInput => ({
        id: `b:${a.id}`, kind: 'added', changeKey: null, budgetCostumeId: a.id, character: a.character_name ?? '', label: a.label,
        startsIn: null, sceneKeys: a.scene_keys, garmentId: a.garment_id, quantity: a.quantity,
        lines: addedLines.filter((l) => l.budget_costume_id === a.id).map(toLine), tierEstimateMinor: null,
      })),
    ];
    const standingOf = (name: string): WsCharacter['standing'] => cast.get(name)?.tier ?? 'group';
    const names = [...new Set(costumes.map((c) => c.character))];
    characters = names
      .map((name) => ({ name, standing: standingOf(name) }))
      .sort((a, b) => (cast.get(a.name)?.rank ?? 1e9) - (cast.get(b.name)?.rank ?? 1e9) || a.name.localeCompare(b.name));

    if (currency !== null) {
      const paid = await invoicedOn(tx, prod.drafts.map((d) => d.id), currency);
      paidMinor = paid.minor;
      invoices = paid.rows;
    }
  }

  const inputs: WsInputs = { currency, targetMinor, settings, buffers, costumes, garments, team, misc, levers, characters, scenes, paidMinor };
  const { prices, ...computed } = computeWorkspace(inputs);
  return {
    project: prod.project, script: prod.current, drafts: prod.drafts.length, currency,
    target: { minor: targetMinor, rateCardVersion }, buffers, lock, settings, characters, scenes,
    costumes: costumes.map((c) => ({ ...c, price: prices[c.id] ?? { source: 'unpriced', byCategory: null, totalMinor: 0, pieces: c.quantity } })),
    garments: garments.map((g) => ({ ...g, tierUnitMinor: bps(g.materialMinor + g.tailoringMinor + g.sourcingMinor + g.overheadMinor, TIER_FACTOR_BPS[settings.priceTier ?? 'standard']) })),
    team: team.map((t) => ({ ...t, costMinor: teamCost(t) })),
    misc,
    levers: levers.map((v) => {
      const t = computed.totals;
      const head = v.appliesTo === 'team' ? t.teamMinor : v.appliesTo === 'misc' ? t.miscMinor : t.byCategory[v.appliesTo];
      return { ...v, savingMinor: bps(head, v.savingBps) };
    }),
    invoices, computed, orphanLines,
  };
}
