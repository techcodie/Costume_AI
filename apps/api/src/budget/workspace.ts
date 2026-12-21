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
import type { HeadingCorrection } from '../breakdown/types.js';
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

/** What budget_settings holds besides his settings: read only while there is no rate card, and the production's lock. */
export interface WsOwn { currency: string | null; targetMinor: number | null; lock: { lockedAt: string; lockedBy: string | null } | null }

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
  /** The heading and place as the script has them. */
  slug: string | null;
  location: string | null;
  /** A person's correction beside them (✎ Edit scene); null when none. */
  headingCorrection: HeadingCorrection | null;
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
  /** Target − total; null with no target, and null while a costume is unpriced unless the total is already over. */
  headroomMinor: number | null;
  /** False while any costume is unpriced: the total is then a floor. */
  projectionComplete: boolean;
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

/** What the months do not hold: total − the last month's cumulative, and why. */
export interface WsMonthsGap { minor: number; unphasedCostumes: boolean; teamOutsideMinor: number }

export interface WsComputed {
  prices: Record<string, WsCostumePrice>;
  totals: WsTotals;
  heads: WsHead[];
  months: WsMonth[] | null;
  unplaced: WsMonthsGap | null;
  suggestions: Suggestion[];
}

// ── the arithmetic ──────────────────────────────────────────────────────────

const zero = (): Record<Category, number> => ({ material: 0, tailoring: 0, sourcing: 0, overhead: 0 });

/**
 * round(product ÷ divisor), or floor, EXACTLY. Money here is integer paise times basis points, and that product
 * passes 2^53 — where a double stops holding every integer — on an ordinary budget: grossing ₹1 crore up by 10%
 * contingency and 18% tax multiplies 1e9 × 11,000 × 11,800 ≈ 1.3e17. Below 2^53 this returns exactly what
 * Math.round / Math.floor of the double division did (the quotient's fraction is a multiple of 1/divisor, far
 * coarser than a double's error there), so no figure that was right moves; above it, the paisa is the right one.
 * Every factor is a whole number by construction, and a result beyond a safe integer is not money anyone has:
 * either is a broken invariant, thrown rather than rounded into a figure.
 */
export function mulDiv(factors: readonly number[], divisor: number, mode: 'round' | 'floor' = 'round'): number {
  let product = 1n;
  for (const f of factors) {
    if (!Number.isSafeInteger(f)) throw new Error(`impossible: a money factor ${f} is not a whole number`);
    product *= BigInt(f);
  }
  if (!Number.isSafeInteger(divisor) || divisor <= 0) throw new Error(`impossible: a money divisor ${divisor}`);
  const d = BigInt(divisor);
  // BigInt division truncates toward zero; Math.floor and Math.round (= floor(x + 1/2)) floor.
  const floorDiv = (a: bigint, b: bigint): bigint => (a % b !== 0n && a < 0n ? a / b - 1n : a / b);
  const q = mode === 'floor' ? floorDiv(product, d) : floorDiv(2n * product + d, 2n * d);
  const n = Number(q);
  if (!Number.isSafeInteger(n)) throw new Error(`impossible: an amount of ${q} minor units`);
  return n;
}

const bps = (minor: number, basisPoints: number): number => mulDiv([minor, basisPoints], 10000);
const sum = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((n, x) => n + f(x), 0);

/** His teamCost: monthly × head count × allocation × months worked; or day rate × days × head count × allocation. */
export function teamCost(t: WsTeam): number {
  const share = [t.rateMinor, t.headCount, t.allocationBps];
  return t.pay === 'month'
    ? mulDiv([...share, Math.max(t.toMonth - t.fromMonth + 1, 0)], 10000)
    // Days are kept in tenths (0145: numeric(6,1)), so they are multiplied as whole tenths.
    : mulDiv([...share, Math.round((t.days ?? 0) * 10)], 100000);
}

/** His teamAt: what the role costs in month `m` (1-based). A day-rate role spreads evenly over its months. */
export function teamAt(t: WsTeam, m: number): number {
  if (m < t.fromMonth || m > t.toMonth) return 0;
  if (t.pay === 'month') return mulDiv([t.rateMinor, t.headCount, t.allocationBps], 10000);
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
    const at = (minor: number): number => mulDiv([minor, TIER_FACTOR_BPS[tier ?? 'standard'], c.quantity], 10000);
    const byCategory: Record<Category, number> = {
      material: at(garment.materialMinor),
      tailoring: at(garment.tailoringMinor),
      sourcing: at(garment.sourcingMinor),
      overhead: at(garment.overheadMinor),
    };
    return { source: 'garment', byCategory, totalMinor: sum(CATEGORIES, (k) => byCategory[k]), pieces };
  }
  // The standing figure as the estimator states it (budget/estimate.ts): one rule, in one place.
  if (c.tierEstimateMinor !== null) return { source: 'tier', byCategory: null, totalMinor: c.tierEstimateMinor, pieces };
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
  const split = sum(CATEGORIES, (k) => byCategory[k]);
  const costumes = split + unsplit;
  const teamMinor = sum(team, teamCost);
  const miscMinor = sum(misc, (m) => m.amountMinor);
  /*
   * His buffers, as budget_plans already applies them: wastage on materials, contingency on everything,
   * tax on all above. A standing-tier figure is NOT buffered here: it already carries its rate card's own
   * buffer (budget/estimate.ts), and the plan page adds it after its buffers too — buffering it again
   * would make this page and that one disagree about the same draft.
   */
  const buffered = split + teamMinor + miscMinor;
  const base = buffered + unsplit;
  const wastage = mulDiv([byCategory.material, w.buffers.wastageBps], 10000, 'floor');
  const contingency = mulDiv([buffered + wastage, w.buffers.contingencyBps], 10000, 'floor');
  const tax = mulDiv([buffered + wastage + contingency, w.buffers.taxBps], 10000, 'floor');
  const total = buffered + wastage + contingency + tax + unsplit;
  const grossUp = (minor: number): number =>
    mulDiv([minor, 10000 + w.buffers.contingencyBps, 10000 + w.buffers.taxBps], 100_000_000);
  const leverBase = (v: WsLever): number => (v.appliesTo === 'team' ? teamMinor : v.appliesTo === 'misc' ? miscMinor : byCategory[v.appliesTo]);
  const savings = grossUp(sum(w.levers.filter((v) => v.enabled), (v) => bps(leverBase(v), v.savingBps)));

  /*
   * HEADROOM ONLY FROM A COMPLETE PROJECTION. With a costume unpriced the total is a floor, not a
   * projection: "₹X before the target" would be a claim the plan cannot make. Over the target is
   * still true of a floor, so a negative headroom is kept and the page says "at least".
   */
  const headroom = w.targetMinor === null ? null
    : unpriced > 0 && total <= w.targetMinor ? null : w.targetMinor - total;

  const totals: WsTotals = {
    byCategory, unsplitMinor: unsplit, costumesMinor: costumes, teamMinor, miscMinor, baseMinor: base,
    wastageMinor: wastage, contingencyMinor: contingency, taxMinor: tax, totalMinor: total, paidMinor: w.paidMinor,
    headroomMinor: headroom, projectionComplete: unpriced === 0,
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

  /*
   * His monthly plan: costumes (with wastage) phased by his percentages, team by the months each role
   * works, misc by its month (clamped into the plan), contingency and tax on each month's subtotal; a
   * standing figure, already buffered, is phased with the costumes and not grossed up again.
   * WHAT THE MONTHS DO NOT HOLD IS SAID, NOT DROPPED: a role working past the plan's last month, and
   * every costume while no phasing is set, are `unplacedMinor` — so the months plus it are the total.
   */
  let months: WsMonth[] | null = null;
  let unplaced: WsMonthsGap | null = null;
  if (w.settings.months !== null && w.settings.startMonth !== null) {
    const n = w.settings.months;
    const phase = Array.from({ length: n }, (_, i) => w.settings.phaseBps[i] ?? 0);
    const phaseSum = sum(phase, (x) => x);
    let cumulative = 0;
    months = phase.map((ph, i) => {
      const costumesMinor = phaseSum === 0 ? 0 : mulDiv([split + wastage, ph], phaseSum);
      const standing = phaseSum === 0 ? 0 : mulDiv([unsplit, ph], phaseSum);
      const teamM = sum(team, (t) => teamAt(t, i + 1));
      const miscM = sum(misc.filter((m) => Math.min(Math.max(m.month, 1), n) === i + 1), (m) => m.amountMinor);
      const sub = costumesMinor + teamM + miscM;
      const grossed = grossUp(sub);
      const totalM = grossed + standing;
      cumulative += totalM;
      return {
        index: i, month: monthAfter(w.settings.startMonth as string, i), phaseBps: ph, costumesMinor: costumesMinor + standing, teamMinor: teamM,
        miscMinor: miscM, buffersMinor: grossed - sub, totalMinor: totalM, cumulativeMinor: cumulative,
      };
    });
    const teamOutside = sum(team, teamCost) - sum(months, (m) => m.teamMinor);
    unplaced = {
      minor: total - cumulative,
      unphasedCostumes: phaseSum === 0 && costumes > 0,
      teamOutsideMinor: teamOutside,
    };
  }

  return { prices, totals, heads, months, unplaced, suggestions: suggest(w, prices, totals, leverBase, grossUp) };
}

/**
 * His "cut group / background sets by 10%", as Apply will write it: each group costume priced from the
 * rate card, with more than one set, loses a tenth of its sets rounded, and at least one, never all
 * (a 2-set group loses one, a 15-set group two).
 *
 * THE SAVING IS THE COSTUME'S PRICE NOW MINUS ITS PRICE AT THE NEW SETS, by the one pricing function — so
 * the saving offered is exactly the saving applied. A per-set average × the sets cut is not: each category
 * is rounded at the tier separately, and the average was off by a paisa on about a third of the cases.
 */
export function groupCut(w: Pick<WsInputs, 'characters' | 'costumes' | 'garments' | 'currency' | 'settings'>, prices: Record<string, WsCostumePrice>):
  { id: string; budgetCostumeId: string | null; from: number; to: number; savingMinor: number }[] {
  const groups = new Set(w.characters.filter((c) => c.standing === 'group').map((c) => c.name));
  const garments = new Map(w.garments.map((g) => [g.id, g]));
  return w.costumes
    .filter((c) => groups.has(c.character) && c.quantity > 1 && prices[c.id]?.source === 'garment')
    .map((c) => {
      const to = c.quantity - Math.max(1, Math.round(c.quantity * 0.1));
      const now = prices[c.id]?.totalMinor ?? 0;
      const after = priceCostume({ ...c, quantity: to }, garments, w.currency, w.settings.priceTier);
      if (after.source !== 'garment') throw new Error(`impossible: group costume ${c.id} is priced from its garment at ${c.quantity} sets and not at ${to}`);
      return { id: c.id, budgetCostumeId: c.budgetCostumeId, from: c.quantity, to, savingMinor: now - after.totalMinor };
    });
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
      // On what contingency is charged on: the buffered base (a standing figure carries its own buffer) and wastage.
      savingMinor: mulDiv([t.baseMinor - t.unsplitMinor + t.wastageMinor, 300, 10000 + w.buffers.taxBps], 100_000_000) });
  }
  const cut = groupCut(w, prices);
  if (cut.length > 0) {
    const fewer = sum(cut, (c) => c.from - c.to);
    out.push({ key: 'groups', apply: { kind: 'groups' }, title: 'Cut group / background sets by 10%',
      detail: `${cut.length} group costume${cut.length > 1 ? 's' : ''}, ${fewer} set${fewer === 1 ? '' : 's'} fewer`,
      savingMinor: grossUp(sum(cut, (c) => c.savingMinor)) });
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
  currency: string | null; target_minor: string | null; locked_at: string | null; locked_by_email: string | null;
}

const EMPTY_SETTINGS: WsSettings = {
  priceTier: null, savingsGoalBps: null, startMonth: null, months: null, phaseBps: [],
  alloc: { costumes: null, team: null, misc: null, buffers: null },
  overrun: { status: null, approvedMinor: null, approver: null, reason: null },
};

export async function readSettings(tx: OrgTx, projectId: string): Promise<WsSettings & { own: WsOwn }> {
  const [r] = await tx<SettingsRow[]>`
    select s.price_tier, s.savings_goal_bps, to_char(s.start_month, 'YYYY-MM') as start_month, s.months, s.phase_bps,
           s.alloc_costumes_bps, s.alloc_team_bps, s.alloc_misc_bps, s.alloc_buffers_bps,
           s.overrun_status, s.overrun_approved_minor::text, s.overrun_approver, s.overrun_reason,
           s.currency, s.target_minor::text, s.locked_at::text, u.email as locked_by_email
    from budget_settings s left join users u on u.id = s.locked_by where s.project_id = ${projectId}::uuid`;
  if (r === undefined) return { ...EMPTY_SETTINGS, own: { currency: null, targetMinor: null, lock: null } };
  return {
    own: {
      currency: r.currency, targetMinor: r.target_minor === null ? null : Number(r.target_minor),
      lock: r.locked_at === null ? null : { lockedAt: r.locked_at, lockedBy: r.locked_by_email },
    },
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
  /** Garment and set choices on costumes the script no longer derives: kept, in no total, counted. */
  staleCostumes: number;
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
  const [{ own, ...settings }, garments] = await Promise.all([readSettings(tx, projectId), readGarments(tx)]);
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

  // While there is no script, and no rate card, the production's own currency and target (0145) are all there is.
  let currency: string | null = own.currency;
  let targetMinor: number | null = own.targetMinor;
  let rateCardVersion: number | null = null;
  let buffers: WsBuffers = { wastageBps: 0, contingencyBps: 0, taxBps: 0 };
  // His lock is the production's; a lock the per-draft plan page set on the current draft is honoured too.
  let lock: Workspace['lock'] = own.lock;
  let staleCostumes = 0;
  let costumes: WsCostumeInput[] = [];
  let characters: WsCharacter[] = [];
  let scenes: WsScene[] = [];
  let paidMinor = 0;
  let invoices = 0;
  let orphanLines = 0;

  if (prod.current !== null) {
    const scriptId = prod.current.id;
    const { view, scenes: breakdown, cast, costumes: spans } = await planViewWithBreakdown(tx, scriptId, projectId);
    // The plan's currency, else the rate card's (planView's own rule), else the production's own.
    currency = view.totals.currency ?? own.currency;
    // A rate card, once there, IS the target; the production's own target is read only while there is none.
    if (view.rateCard !== null) {
      targetMinor = view.totals.allocatedMinor;
      rateCardVersion = view.rateCard.version;
    }
    if (view.plan !== null) {
      buffers = { wastageBps: view.plan.wastageBps, contingencyBps: view.plan.contingencyBps, taxBps: view.plan.taxBps };
      if (lock === null && view.plan.lockedAt !== null) lock = { lockedAt: view.plan.lockedAt, lockedBy: view.plan.lockedBy };
    }
    orphanLines = view.orphanLines.length;
    scenes = breakdown.map((s) => ({
      key: breakdownKeyOf(s), displayNumber: s.displayNumber, index: s.index, slug: s.slug, location: s.location,
      headingCorrection: s.headingCorrection,
    }));
    const keyByRow = new Map(breakdown.map((s) => [s.id, breakdownKeyOf(s)]));

    const specRows = await tx<{ id: string; change_key: string | null; character_name: string | null; label: string | null; garment_id: string | null;
      quantity: number; scene_keys: string[] }[]>`
      select id, change_key, character_name, label, garment_id, quantity, scene_keys
      from budget_costumes where script_id = ${scriptId}::uuid order by created_at asc, id asc`;
    const specByKey = new Map(specRows.filter((r) => r.change_key !== null).map((r) => [r.change_key as string, r]));
    // A spec whose costume the script no longer derives (a span re-cut) is counted, never dropped silently.
    const liveKeys = new Set(view.costumes.map((c) => c.changeKey));
    staleCostumes = specRows.filter((r) => r.change_key !== null && !liveKeys.has(r.change_key)).length;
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
    invoices, computed, orphanLines, staleCostumes,
  };
}
